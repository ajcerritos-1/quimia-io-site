# Package Administration Specification

## Purpose

Defines the admin-only authoring surface for `Package` (Story 2.5, FR-8) inside
the Configuración hub: registry/route contract, create/update/lifecycle,
validation, active-only study selects with current-reference retention, the
Package↔Study M2M (at least two distinct studies), atomic `PACKAGE_*` audit,
and tenant isolation (AD-2/AD-3). The schema, migration, RLS, and composite FKs
are shipped by `package-schema`; this capability adds no schema change. Out of
scope: orders/line items, package pricing/discount/tax semantics (Epic 6), and
PDF header customization (Story 2.6).

## Requirements

### Requirement: Package Administration Surface Is Admin-Only

The system MUST expose a static `/configuracion/paquetes` route gated by the
catalog admin guard. An authenticated non-admin MUST receive 404, an
unauthenticated request MUST redirect to sign-in, and the existing
`/configuracion/[catalog]` catch-all MUST continue to 404 unknown slugs. The
gate MUST run before data loading so non-admin access is a real HTTP 404 (no
route-level `loading.tsx`).

#### Scenario: Admin opens the Packages page

- GIVEN an authenticated user with role `admin`
- WHEN the user requests `/configuracion/paquetes`
- THEN the Packages administration page renders

#### Scenario: Non-admin is denied

- GIVEN an authenticated user with role `quimico` or `recepcionista`
- WHEN the user requests `/configuracion/paquetes`
- THEN the system returns 404

#### Scenario: Unauthenticated user is redirected

- GIVEN no authenticated session
- WHEN the user requests `/configuracion/paquetes`
- THEN the system redirects to sign-in

#### Scenario: Unknown slug still 404s

- GIVEN an admin
- WHEN the user requests `/configuracion/inexistente`
- THEN the system returns 404 through the dynamic route

### Requirement: Package Registry Is Separate From The Five-Catalog Registry

The system MUST define a separate `PACKAGE` registry entry with slug `paquetes`,
label "Paquetes", entity `Package`, action prefix `PACKAGE`, and href
`/configuracion/paquetes`. `CATALOGS` MUST remain exactly the five catalog keys
and `catalogHref` MUST be unchanged. The hub MUST render an eighth "Paquetes"
card with its active count.

#### Scenario: Package registry has the locked shape

- GIVEN the registry module is inspected
- WHEN `PACKAGE` is read
- THEN slug is `paquetes`, label is "Paquetes", entity is `Package`, action prefix is `PACKAGE`, and href is `/configuracion/paquetes`

#### Scenario: Catalog registry stays at five keys

- GIVEN the registry module is inspected
- WHEN `CATALOGS` is read
- THEN it has exactly `metodos`, `tecnicas`, `equipos`, `recipientes`, and `tipos-de-muestra`

#### Scenario: Hub shows the Paquetes card

- GIVEN an admin on `/configuracion` with 3 active packages and 1 inactive
- WHEN the hub is rendered
- THEN a "Paquetes" card links to `/configuracion/paquetes` and shows 3 active items

### Requirement: Create Persists A Complete Package Atomically

Creating a Package MUST require `code`, `name`, `price` (decimal 10,2), and
`studyIds` containing at least two distinct study ids. `patientConditions` MUST
be optional; `processDays` MUST be an integer >= 0 defaulting to 1. The Package
row, its deduplicated `PackageStudy` links, and a `PACKAGE_CREATED` audit entry
MUST commit in one `transaction()` through `src/shared/db` (AD-2/AD-3/AD-4/
AD-10); the audit `after` snapshot MUST include `code`, `name`,
`patientConditions`, `processDays`, `price` (fixed-2 string), and sorted
`studyIds`. `before` MUST be null.

#### Scenario: Valid create persists scalars, links, and audit

- GIVEN an admin submits a valid Package with two distinct studies
- WHEN the create commits
- THEN the Package and two join rows exist
- AND a `PACKAGE_CREATED` audit entry exists in the same transaction with sorted `studyIds`, `before` null, and the acting admin as author

#### Scenario: Defaults apply

- GIVEN an admin omits `processDays` and `patientConditions`
- WHEN the Package is created
- THEN `processDays` is 1 and `patientConditions` is NULL

#### Scenario: At least two distinct studies are required

- GIVEN an admin submits a Package with zero studies, one study, or the same study repeated once
- WHEN validation runs
- THEN the request is rejected with a `studyIds` field error and no row or audit is created

#### Scenario: A failed link rolls back the whole create

- GIVEN one submitted study id cannot be inserted (e.g. cross-tenant tampering)
- WHEN the transaction fails
- THEN no Package row and no `PACKAGE_CREATED` audit entry remain and the system returns 400

### Requirement: Update Replaces Package Data And Links Atomically

The edit form MUST be pre-filled with the current Package values and studies.
Study options MUST offer active studies plus the Package's current studies even
when they have been deactivated, labeled as inactive. The study set MUST be
replaced atomically with duplicate ids removed, requiring at least two distinct
studies. A `PACKAGE_UPDATED` audit entry MUST be written in the same
transaction with `before`/`after` snapshots including sorted `studyIds`. A
missing or cross-tenant Package id MUST return 404 and change nothing.

#### Scenario: Edit pre-fills current values

- GIVEN an existing Package with two studies and patient conditions
- WHEN an admin opens its edit form
- THEN every scalar and both studies are pre-selected

#### Scenario: Deactivated current studies remain selectable

- GIVEN the Package references a study that has been deactivated
- WHEN the edit form loads
- THEN that study appears in the select labeled `(inactivo)` and remains selected

#### Scenario: Study links are replaced and deduped

- GIVEN a Package linked to studies A and B
- WHEN an admin saves it with studies B, B, and C (distinct B and C)
- THEN the Package is linked to exactly B and C

#### Scenario: Update audits before and after

- GIVEN a valid edit changes price and studies
- WHEN the update commits
- THEN a `PACKAGE_UPDATED` entry records the previous and new values, including sorted `studyIds`

#### Scenario: Unknown or cross-tenant Package returns 404

- GIVEN a Package id that is absent or belongs to another tenant
- WHEN an admin attempts an update
- THEN the system returns 404 and changes nothing

### Requirement: Package Code Is Unique Per Tenant

The system MUST return 409 with a user-visible message when `(tenantId, code)`
already exists, creating no row and no audit entry. The same code MUST be
allowed in another tenant, and `name` MUST NOT be constrained unique.

#### Scenario: Duplicate code within a tenant is rejected

- GIVEN tenant A has Package code `PKG-LIP`
- WHEN an admin in tenant A creates another `PKG-LIP`
- THEN the system returns 409 with a user-visible error and writes no row or audit entry

#### Scenario: Same code across tenants is allowed

- GIVEN tenant A has Package code `PKG-LIP`
- WHEN an admin in tenant B creates `PKG-LIP`
- THEN the Package is created for tenant B

#### Scenario: Duplicate name is allowed

- GIVEN tenant A has a Package named "PERFIL LIPIDICO"
- WHEN tenant A creates another Package with the same name and a different code
- THEN the Package is created

### Requirement: Package Input Validation Is Explicit And Field-Level

Invalid `price`, `processDays`, missing required fields, or an insufficient
study set MUST return 400 with field errors. `patientConditions` `""`/null
MUST normalize to null. `price` MUST stay a validated decimal string at the
form boundary and conform to `Decimal(10,2)` (at most 8 integer digits and 2
fractional digits). FormData string values MUST be coerced by the shared
schema.

#### Scenario: Invalid price is rejected

- GIVEN an admin submits price `12.345` or `-1`
- WHEN validation runs
- THEN the system returns 400 with a `price` field error and writes nothing

#### Scenario: Negative process days are rejected

- GIVEN an admin submits `processDays` `-1` or `1.5`
- WHEN validation runs
- THEN the system returns 400 with a `processDays` field error and writes nothing

#### Scenario: Empty patient conditions becomes null

- GIVEN an admin submits `patientConditions` as `""`
- WHEN the Package is created
- THEN `patientConditions` is stored as NULL

### Requirement: Deactivate And Reactivate Without Hard Delete

Deactivation MUST set only `isActive = false`; reactivation MUST set only
`isActive = true`. Neither MUST hard-delete the row or its study links. Each
real transition MUST write `PACKAGE_DEACTIVATED` or `PACKAGE_REACTIVATED`
atomically with `before`/`after` `{ isActive }`. A no-op transition MUST skip
both the mutation and the audit entry. A cross-tenant target MUST return 404.

#### Scenario: Deactivate flips the flag and audits

- GIVEN an active Package
- WHEN an admin deactivates it
- THEN `isActive` is false, the row and links remain, and `PACKAGE_DEACTIVATED` is written

#### Scenario: Reactivate flips the flag and audits

- GIVEN an inactive Package
- WHEN an admin reactivates it
- THEN `isActive` is true and `PACKAGE_REACTIVATED` is written

#### Scenario: No-op writes nothing

- GIVEN an already inactive Package
- WHEN an admin deactivates it again
- THEN no mutation and no audit entry occur

#### Scenario: Cross-tenant target is hidden

- GIVEN a Package owned by another tenant
- WHEN an admin attempts to deactivate or reactivate it
- THEN the system returns 404 and changes nothing

### Requirement: Package Reads Are Tenant-Scoped And Client-Safe

Every read MUST go through the tenant-scoped wrapper (`scoped()` /
`transaction()`), and no bare `prisma.package` or `prisma.packageStudy` access
path MAY exist (AD-3). The list MUST be ordered by name and include linked
study labels and active status. Form options MUST include active studies only,
ordered by name, plus current studies on edit labeled `(inactivo)`. `price`
MUST cross the client boundary as a string, never as a Decimal object.

#### Scenario: List is tenant-scoped and ordered

- GIVEN tenant A has packages `B` and `A` while tenant B has package `C`
- WHEN tenant A's admin lists packages
- THEN the rows are `A` then `B` with linked study labels and status
- AND no tenant-B row appears

#### Scenario: Form options are active-only and ordered

- GIVEN two active studies and one inactive study
- WHEN the create form loads its options
- THEN only the two active studies appear, ordered by name

#### Scenario: Price is serialized as a string

- GIVEN a Package priced `1234.50`
- WHEN the row is sent to the client
- THEN `price` is the string `1234.50`

### Requirement: Cross-Tenant Study References Are Rejected At The Database Boundary

A tampered `studyId` from another tenant MUST be rejected by the shipped
composite foreign key and surfaced as a 400 validation error, not a 500. RLS
remains the tenant-isolation guarantee for all reads and writes (AD-2/AD-3).

#### Scenario: Tampered study reference returns 400

- GIVEN tenant A submits a `studyId` owned by tenant B
- WHEN the create or update runs
- THEN the composite FK rejects it and the system returns 400 with no row or audit change

### Requirement: Non-Admin Package Mutations Are Denied And Audited

Every create/update/deactivate/reactivate action MUST guard with
`requireCatalogAdmin` (entity `"Package"`), deny non-admin roles with 403,
write a `CATALOG_ADMIN_ACTION_DENIED` audit entry with the attempted
`PACKAGE_CREATE`/`PACKAGE_UPDATE`/`PACKAGE_DEACTIVATE`/`PACKAGE_REACTIVATE`
action, and change no rows.

#### Scenario: Non-admin package mutations are denied and audited

- GIVEN a `quimico` authenticated user and a valid package payload
- WHEN they invoke create, update, deactivate, or reactivate
- THEN each action rejects with 403 and logs `CATALOG_ADMIN_ACTION_DENIED` for entity `Package` with the corresponding `attemptedAction`

### Requirement: Package Admin UI Renders Package Controls

The `/configuracion/paquetes` page MUST show a compact table (Código, Nombre,
Estudios, Días de proceso, Precio, Estado, Acciones) ordered by name, an empty
state when no packages exist, a "Crear paquete" dialog, and per-row
"Editar"/"Desactivar"/"Reactivar" actions. The form MUST render
Spanish-labeled controls for Código, Nombre, Condiciones del paciente, Días de
proceso, Precio, and a multi-select "Estudios incluidos" with Spanish labels
for all actions ("Crear paquete", "Guardar cambios", "Cancelar").

#### Scenario: Admin creates a package through the UI

- GIVEN an admin on `/configuracion/paquetes` with two active studies
- WHEN they fill Código, Nombre, Condiciones del paciente, Días de proceso, Precio, and select both studies, then choose "Crear paquete"
- THEN the dialog closes and the row appears in the table with its studies and price

#### Scenario: Admin edits and toggles lifecycle through the UI

- GIVEN an existing Package row
- WHEN the admin edits its name and price, then deactivates and reactivates it
- THEN the table shows the updated values and the Activo/Inactivo badge flips without removing the row

#### Scenario: Duplicate code shows an inline error

- GIVEN tenant A already has a Package with code `PKG-LIP`
- WHEN the admin submits the create dialog with `PKG-LIP`
- THEN the dialog stays open showing a user-visible error and no second row is created

### Requirement: Hub Shows The Active Package Count

The Configuración hub MUST show the tenant-scoped count of active packages and
MUST show `0 elementos` when none are active. The count MUST NOT include other
tenants' packages or inactive packages.

#### Scenario: Active package count is shown

- GIVEN tenant A has 3 active and 1 inactive Package
- WHEN the hub renders
- THEN the "Paquetes" card shows 3 active items

#### Scenario: Empty tenant shows zero

- GIVEN no active packages in the tenant
- WHEN the hub renders
- THEN the "Paquetes" card shows `0 elementos`
