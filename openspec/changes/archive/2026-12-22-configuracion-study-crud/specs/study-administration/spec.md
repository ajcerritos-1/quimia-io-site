# study-administration Specification

## Purpose

Defines the admin-only authoring surface for `Study` — the lab's billable test
definition (AD-4) — inside the Configuración hub. Covers the registry/route
contract, create/update/lifecycle, validation, active-only selects with
current-reference retention, the Study↔Container M2M, atomic `STUDY_*` audit,
and tenant isolation (AD-2/AD-3). The schema, migration, RLS, and composite FKs
are shipped by `study-schema`; this capability adds no schema change. Out of
scope: Study↔Analyte links, packages, orders, and label printing.

## Requirements

### Requirement: Study Administration Surface Is Admin-Only

The system MUST expose a static `/configuracion/estudios` route gated by the
catalog admin guard. An authenticated non-admin MUST receive 404, an
unauthenticated request MUST redirect to sign-in, and the existing
`/configuracion/[catalog]` catch-all MUST continue to 404 unknown slugs. No
navigation-item change is required (the Configuración entry already exists).

#### Scenario: Admin opens the Study page

- GIVEN an authenticated user with role `admin`
- WHEN the user requests `/configuracion/estudios`
- THEN the Study administration page renders

#### Scenario: Non-admin is denied

- GIVEN an authenticated user with role `quimico`
- WHEN the user requests `/configuracion/estudios`
- THEN the system returns 404

#### Scenario: Unauthenticated user is redirected

- GIVEN no authenticated session
- WHEN the user requests `/configuracion/estudios`
- THEN the system redirects to sign-in

#### Scenario: Unknown slug still 404s

- GIVEN an admin
- WHEN the user requests `/configuracion/inexistente`
- THEN the system returns 404 through the dynamic route

### Requirement: Study Registry Is Separate From The Five-Catalog Registry

The system MUST define a separate `STUDY` registry entry with slug `estudios`,
label "Estudios", entity `Study`, action prefix `STUDY`, and href
`/configuracion/estudios`. `CATALOGS` MUST remain exactly the five catalog keys
and `catalogHref` MUST be unchanged. The hub MUST render a sixth "Estudios"
card with its active count.

#### Scenario: Study registry has the locked shape

- GIVEN the registry module is inspected
- WHEN `STUDY` is read
- THEN slug is `estudios`, label is "Estudios", entity is `Study`, action prefix is `STUDY`, and href is `/configuracion/estudios`

#### Scenario: Catalog registry stays at five keys

- GIVEN the registry module is inspected
- WHEN `CATALOGS` is read
- THEN it has exactly `metodos`, `tecnicas`, `equipos`, `recipientes`, and `tipos-de-muestra`
- AND `catalogHref` still resolves only those five slugs

#### Scenario: Hub shows the Estudios card

- GIVEN an admin on `/configuracion` with 4 active studies
- WHEN the hub is rendered
- THEN an "Estudios" card links to `/configuracion/estudios` and shows 4 active items

### Requirement: Create Persists A Complete Study Atomically

Creating a Study MUST require `code`, `name`, `area`, `sampleTypeId`,
`methodId`, `techniqueId`, and `price` (decimal 10,2). `equipmentId` and
`patientConditions` MUST be optional; `processDays` MUST be an integer >= 0
defaulting to 1; `tax`, `printMethod`, `printTechnique`, `printEquipment`, and
`printSample` MUST default to false. The request MUST provide at least one
container. The Study row, its deduplicated `StudyContainer` links, and a
`STUDY_CREATED` audit entry MUST commit in one transaction; the audit `after`
snapshot MUST include the sorted `containerIds`. All writes MUST use the
tenant-scoped wrapper (AD-2/AD-3).

#### Scenario: Valid create persists scalars, links, and audit

- GIVEN an admin submits a valid Study with two distinct containers
- WHEN the create commits
- THEN the Study and two join rows exist
- AND a `STUDY_CREATED` audit entry exists in the same transaction with sorted `containerIds`

#### Scenario: Defaults apply

- GIVEN an admin omits `processDays` and the five booleans
- WHEN the Study is created
- THEN `processDays` is 1 and `tax` and the four print flags are false

#### Scenario: Container links are required

- GIVEN an admin submits a Study with zero containers
- WHEN validation runs
- THEN the request is rejected with a container field error and no row or audit is created

#### Scenario: A failed link rolls back the whole create

- GIVEN one submitted container link cannot be inserted
- WHEN the transaction fails
- THEN no Study row and no `STUDY_CREATED` audit entry remain

### Requirement: Update Replaces Study Data And Links Atomically

The edit form MUST be pre-filled with the current Study values and containers.
Catalog selects MUST offer active rows plus the Study's current references even
when those references are deactivated, labeled as inactive. The container set
MUST be replaced atomically with duplicate ids removed. A `STUDY_UPDATED` audit
entry MUST be written in the same transaction with `before`/`after` snapshots
including `containerIds`. A missing or cross-tenant Study MUST return 404.

#### Scenario: Edit pre-fills current values

- GIVEN an existing Study with equipment
- WHEN an admin opens its edit form
- THEN every scalar, catalog reference, and container is pre-selected

#### Scenario: Deactivated current references remain selectable

- GIVEN the Study references an inactive Method
- WHEN the edit form loads
- THEN that Method appears in the select labeled inactive and remains selected

#### Scenario: Container links are replaced and deduped

- GIVEN a Study linked to containers A and B
- WHEN an admin saves it with containers B and B and C
- THEN the Study is linked to exactly B and C

#### Scenario: Update audits before and after

- GIVEN a valid edit changes price and containers
- WHEN the update commits
- THEN a `STUDY_UPDATED` entry records the previous and new values, including `containerIds`

#### Scenario: Unknown or cross-tenant Study returns 404

- GIVEN a Study id that is absent or belongs to another tenant
- WHEN an admin attempts an update
- THEN the system returns 404 and changes nothing

### Requirement: Study Code Is Unique Per Tenant

The system MUST return 409 with a user-visible message when `(tenantId, code)`
already exists, creating no row and no audit entry. The same code MUST be
allowed in another tenant, and `name` MUST NOT be constrained unique.

#### Scenario: Duplicate code within a tenant is rejected

- GIVEN tenant A has Study code `QS6`
- WHEN an admin in tenant A creates another `QS6`
- THEN the system returns a 409 user-visible error and writes no row or audit entry

#### Scenario: Same code across tenants is allowed

- GIVEN tenant A has Study code `QS6`
- WHEN an admin in tenant B creates `QS6`
- THEN the Study is created for tenant B

#### Scenario: Duplicate name is allowed

- GIVEN tenant A has a Study named `PERFIL LIPIDICO`
- WHEN tenant A creates another Study with the same name and a different code
- THEN the Study is created

### Requirement: Study Input Validation Is Explicit And Field-Level

Invalid `price`, `processDays`, required fields, or a missing container set MUST
return 400 with field errors. An empty `equipmentId` MUST normalize to null.
Booleans MUST be parsed explicitly from `"on"` or absence and MUST NOT use
`z.coerce.boolean()` (which treats `"false"` as true). `price` MUST stay a
validated decimal string at the form boundary.

#### Scenario: Invalid price is rejected

- GIVEN an admin submits price `12.345`
- WHEN the server validates
- THEN the system returns 400 with a price field error

#### Scenario: Negative process days are rejected

- GIVEN an admin submits `processDays` `-1`
- WHEN the server validates
- THEN the system returns 400 with a processDays field error

#### Scenario: Empty equipment becomes null

- GIVEN an admin submits `equipmentId` as `""`
- WHEN the Study is created
- THEN `equipmentId` is stored as NULL

#### Scenario: Booleans use explicit parsing

- GIVEN a flag is submitted as `"on"` and another is absent
- WHEN the Study is created
- THEN the first flag is true and the second is false

### Requirement: Deactivate And Reactivate Without Hard Delete

Deactivation MUST set only `isActive = false`; reactivation MUST set only
`isActive = true`. Neither MUST hard-delete the row. Each real transition MUST
write `STUDY_DEACTIVATED` or `STUDY_REACTIVATED` atomically. A no-op transition
MUST skip both the mutation and the audit entry. A cross-tenant target MUST
return 404.

#### Scenario: Deactivate flips the flag and audits

- GIVEN an active Study
- WHEN an admin deactivates it
- THEN `isActive` is false, the row remains, and `STUDY_DEACTIVATED` is written

#### Scenario: Reactivate flips the flag and audits

- GIVEN an inactive Study
- WHEN an admin reactivates it
- THEN `isActive` is true and `STUDY_REACTIVATED` is written

#### Scenario: No-op writes nothing

- GIVEN an already inactive Study
- WHEN an admin deactivates it again
- THEN no mutation and no audit entry occur

#### Scenario: Cross-tenant target is hidden

- GIVEN a Study owned by another tenant
- WHEN an admin attempts to deactivate it
- THEN the system returns 404 and changes nothing

### Requirement: Study Reads Are Tenant-Scoped And Client-Safe

Every read MUST go through the tenant-scoped wrapper (`scoped()` /
`transaction()`), and no bare `prisma.study` or `prisma.studyContainer` access
path MAY exist (AD-3). The list MUST be ordered by name and include catalog
labels, container names and colors, and active status. Form options MUST include
active rows only, ordered by name, plus current references on edit. `price` MUST
cross the client boundary as a string, never as a Decimal object.

#### Scenario: List is tenant-scoped and ordered

- GIVEN tenant A has studies `B` and `A` while tenant B has study `C`
- WHEN tenant A's admin lists studies
- THEN the rows are `A` then `B` with catalog labels, container names/colors, and status
- AND no tenant-B row appears

#### Scenario: Form options are active-only and ordered

- GIVEN two active Methods and one inactive Method
- WHEN the create form loads its options
- THEN only the two active Methods appear, ordered by name

#### Scenario: Price is serialized as a string

- GIVEN a Study priced `1234.50`
- WHEN the row is sent to the client
- THEN `price` is the string `1234.50`

### Requirement: Cross-Tenant References Are Rejected At The Database Boundary

A tampered `sampleTypeId`, `methodId`, `techniqueId`, `equipmentId`, or
`containerId` from another tenant MUST be rejected by the shipped composite
foreign keys and surfaced as a 400 validation error, not a 500. RLS remains the
tenant-isolation guarantee for all reads and writes (AD-2/AD-3).

#### Scenario: Tampered catalog reference returns 400

- GIVEN tenant A submits a `methodId` owned by tenant B
- WHEN the create or update runs
- THEN the composite FK rejects it and the system returns 400

#### Scenario: Tampered container reference returns 400

- GIVEN tenant A submits a `containerId` owned by tenant B
- WHEN the create or update runs
- THEN the composite FK rejects it and the system returns 400

### Requirement: Hub Shows The Active Study Count

The Configuración hub MUST show the tenant-scoped count of active studies and
MUST show `0 elementos` when none are active. The count MUST NOT include other
tenants' studies.

#### Scenario: Active study count is shown

- GIVEN tenant A has 3 active and 1 inactive Study
- WHEN the hub renders
- THEN the "Estudios" card shows 3 active items

#### Scenario: Empty tenant shows zero

- GIVEN no active studies in the tenant
- WHEN the hub renders
- THEN the "Estudios" card shows `0 elementos`
