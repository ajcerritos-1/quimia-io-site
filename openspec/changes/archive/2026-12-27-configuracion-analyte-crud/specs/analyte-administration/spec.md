# analyte-administration Specification

## Purpose

Defines the admin-only authoring surface for `Analyte` inside the Configuración
hub: registry/route contract, create/update/lifecycle, type-aware field
contract, save-time formula validation against existing analyte codes, atomic
`ANALYTE_*` audit, and tenant isolation (AD-2/AD-3). The schema, migration,
RLS, and enum are shipped by `analyte-schema`; this capability adds no schema
change. Out of scope: reference ranges (Story 2.4), `Study` ↔ `Analyte` links,
formula evaluation (Epic 7), packages, and PDF header customization.

## Requirements

### Requirement: Analyte Administration Surface Is Admin-Only

The system MUST expose a static `/configuracion/analitos` route gated by the
catalog admin guard. An authenticated non-admin MUST receive 404, an
unauthenticated request MUST redirect to sign-in, and the existing
`/configuracion/[catalog]` catch-all MUST continue to 404 unknown slugs. No
navigation-item change is required (the Configuración entry already exists).

#### Scenario: Admin opens the Analytes page

- GIVEN an authenticated user with role `admin`
- WHEN the user requests `/configuracion/analitos`
- THEN the Analytes administration page renders

#### Scenario: Non-admin is denied

- GIVEN an authenticated user with role `quimico` or `recepcionista`
- WHEN the user requests `/configuracion/analitos`
- THEN the system returns 404

#### Scenario: Unauthenticated user is redirected

- GIVEN no authenticated session
- WHEN the user requests `/configuracion/analitos`
- THEN the system redirects to sign-in

#### Scenario: Unknown slug still 404s

- GIVEN an admin
- WHEN the user requests `/configuracion/inexistente`
- THEN the system returns 404 through the dynamic route

### Requirement: Analyte Registry Is Separate From The Five-Catalog Registry

The system MUST define a separate `ANALYTE` registry entry with slug `analitos`,
label "Analitos", entity `Analyte`, action prefix `ANALYTE`, and href
`/configuracion/analitos`. `CATALOGS` MUST remain exactly the five catalog keys
and `catalogHref` MUST be unchanged. The hub MUST render a seventh "Analitos"
card with its active count.

#### Scenario: Analyte registry has the locked shape

- GIVEN the registry module is inspected
- WHEN `ANALYTE` is read
- THEN slug is `analitos`, label is "Analitos", entity is `Analyte`, action prefix is `ANALYTE`, and href is `/configuracion/analitos`

#### Scenario: Catalog registry stays at five keys

- GIVEN the registry module is inspected
- WHEN `CATALOGS` is read
- THEN it has exactly `metodos`, `tecnicas`, `equipos`, `recipientes`, and `tipos-de-muestra`

#### Scenario: Hub shows the Analitos card

- GIVEN an admin on `/configuracion` with 3 active analytes and 1 inactive
- WHEN the hub is rendered
- THEN an "Analitos" card links to `/configuracion/analitos` and shows 3 active items

### Requirement: Create Persists An Analyte With Type, Unit, And Decimal Precision

Creating an Analyte MUST require `code`, `name`, and `type` (one of `NUMERIC`,
`TEXT`, `CALCULATION`, `IMAGE`, `DOCUMENT`, `REFERENCED`). `description`, `unit`,
`defaultValue`, and `formula` MUST be optional and empty strings MUST normalize
to NULL. `decimals` MUST default to 2. For a `NUMERIC` analyte the system MUST
persist the submitted `unit` and `decimals` precision. The row and an
`ANALYTE_CREATED` audit entry (entity `Analyte`, `before: null`, `after` snapshot
of all fields, actor and timestamp) MUST commit in one `transaction()` through
`src/shared/db` (AD-2/AD-3/AD-4/AD-10).

#### Scenario: Numeric analyte stores unit and decimal precision

- GIVEN an admin submits a `NUMERIC` analyte with `unit` "mg/dL" and `decimals` 1
- WHEN the create commits
- THEN the row stores `type = NUMERIC`, `unit = "mg/dL"`, and `decimals = 1`
- AND an `ANALYTE_CREATED` audit entry exists with the same values

#### Scenario: Defaults apply

- GIVEN an admin submits a valid analyte without `decimals`
- WHEN validation runs
- THEN `decimals` defaults to 2 and `isActive` is true

#### Scenario: Empty optional fields become NULL

- GIVEN an admin submits empty strings for `description`, `unit`, `defaultValue`, and `formula` on a non-calculated analyte
- WHEN the create commits
- THEN those four columns are NULL

#### Scenario: Non-calculated analyte cannot carry a formula

- GIVEN an admin submits a `NUMERIC` analyte with a non-empty `formula`
- WHEN validation runs
- THEN the request is rejected with 400 and a `formula` field error, and no row or audit entry is created

### Requirement: Calculated Analyte Formula Is Validated Against Existing Analyte Codes At Save Time

A `CALCULATION` analyte MUST require a non-empty `formula`. At create and update
time the formula MUST be parsed with a whitelist arithmetic grammar — analyte
code identifiers (`[A-Za-z_][A-Za-z0-9_]*`), numeric literals, `+`, `-`, `*`, `/`,
and parentheses; no function calls and no `eval`/`Function` — and every
referenced identifier MUST match an existing `Analyte.code` in the same tenant.
The formula MUST NOT reference the analyte's own code. Validation MUST NOT
evaluate the formula to a numeric result — evaluation happens in Epic 7's
capture screen. A syntax error, a self-reference, or an unknown code MUST
return 400 `VALIDATION_ERROR` with a `formula` field error, write no row/audit
(on update, change nothing and write no audit).

#### Scenario: Formula referencing existing codes is accepted

- GIVEN tenant A has analytes `GLU` and `CREA`
- WHEN an admin creates a `CALCULATION` analyte `FG` with formula `(GLU * 175) / CREA`
- THEN validation succeeds and the trimmed formula is stored

#### Scenario: Unknown referenced code is rejected

- GIVEN tenant A has analyte `GLU` but no `NOEXISTE`
- WHEN an admin creates a `CALCULATION` analyte with formula `GLU + NOEXISTE`
- THEN the system returns 400 with a `formula` field error naming `NOEXISTE`
- AND no analyte row or `ANALYTE_CREATED` audit entry exists

#### Scenario: Formula referencing another tenant's code is rejected

- GIVEN tenant B has analyte `XTB` and tenant A has no `XTB`
- WHEN an admin in tenant A creates a `CALCULATION` analyte with formula `XTB * 2`
- THEN the system returns 400 with a `formula` field error — code lookup is tenant-scoped (RLS)

#### Scenario: Self-reference is rejected

- GIVEN an admin creates a `CALCULATION` analyte with code `AUTO` and formula `AUTO + 1`
- WHEN validation runs
- THEN the system returns 400 with a `formula` field error and writes no row

#### Scenario: Malformed formula is rejected

- GIVEN a `CALCULATION` analyte with formula `GLU + * 2` (or an unknown character, or a function call `ROUND(GLUB)`)
- WHEN validation runs
- THEN the system returns 400 with a `formula` field error

#### Scenario: Missing formula on a calculated analyte is rejected

- GIVEN an admin submits a `CALCULATION` analyte with an empty formula
- WHEN schema validation runs
- THEN the system returns 400 with a `formula` field error

#### Scenario: Save-time validation does not evaluate the formula

- GIVEN a formula whose referenced codes exist but which would evaluate to a non-numeric/zero-division result
- WHEN the analyte is saved
- THEN saving succeeds — only syntax and reference existence are checked here

#### Scenario: Formula is revalidated on update

- GIVEN an existing `CALCULATION` analyte `FG` with formula `GLU / CREA`
- WHEN an admin updates it to reference an unknown code `NOPE`
- THEN the update is rejected with a `formula` field error and the stored row is unchanged

### Requirement: Update Replaces Analyte Data Atomically

The edit form MUST be pre-filled with the current Analyte values. An admin
update MUST validate the same contract as create (including formula rules and
self-reference against the new code) and write an `ANALYTE_UPDATED` audit entry
with `before`/`after` snapshots in the same transaction. A missing or
cross-tenant Analyte id MUST return 404 and change nothing. Changing an
analyte's type MUST apply the matching formula rule (e.g. switching
`CALCULATION` → `NUMERIC` requires/clears formula; `NUMERIC` → `CALCULATION`
requires a valid formula).

#### Scenario: Edit pre-fills current values

- GIVEN an existing Analyte
- WHEN an admin opens its edit form
- THEN every field is pre-filled, and the formula field is shown only for `CALCULATION`

#### Scenario: Update audits before and after

- GIVEN an existing numeric analyte with `unit` "mg/dL" and `decimals` 2
- WHEN an admin changes unit to "g/dL" and decimals to 3
- THEN an `ANALYTE_UPDATED` entry records both the previous and new values

#### Scenario: Unknown or cross-tenant Analyte returns 404

- GIVEN an Analyte id that is absent or belongs to another tenant
- WHEN an admin attempts an update
- THEN the system returns 404 and changes nothing

### Requirement: Analyte Code Is Unique Per Tenant

The system MUST return 409 with a user-visible message when `(tenantId, code)`
already exists, creating no row and no audit entry. The same code MUST be
allowed in another tenant, and `name` MUST NOT be constrained unique.

#### Scenario: Duplicate code within a tenant is rejected

- GIVEN tenant A has analyte code `GLU`
- WHEN an admin in tenant A creates another analyte with code `GLU`
- THEN the system returns 409 with a user-visible error and writes no row or audit entry

#### Scenario: Same code across tenants is allowed

- GIVEN tenant A has analyte code `GLU`
- WHEN an admin in tenant B creates code `GLU`
- THEN the analyte is created for tenant B

#### Scenario: Duplicate name is allowed

- GIVEN tenant A has an analyte named "GLUCOSA"
- WHEN tenant A creates another analyte with the same name and a different code
- THEN the analyte is created

### Requirement: Analyte Input Validation Is Explicit And Field-Level

Invalid `type`, `decimals` (non-integer, < 0, or > 6), missing required fields,
or a formula rule violation MUST return 400 with field errors. `decimals` MUST
accept `"2"` from `FormData` via coercion and default to 2 when omitted. The
form contract MUST keep formula conditional on type.

#### Scenario: Unknown type is rejected

- GIVEN an admin submits type `FLOAT`
- WHEN validation runs
- THEN the system returns 400 with a `type` field error

#### Scenario: Out-of-range decimals is rejected

- GIVEN an admin submits `decimals` 9 (or -1 or 1.5)
- WHEN validation runs
- THEN the system returns 400 with a `decimals` field error

#### Scenario: Required code and name are enforced

- GIVEN an admin submits an empty code or name
- WHEN validation runs
- THEN the system returns 400 with the corresponding field error

### Requirement: Analyte Lifecycle Is Audited And Non-Destructive

Deactivation MUST set `isActive = false` (never delete) and write an
`ANALYTE_DEACTIVATED` audit entry (`before: { isActive: true }`, `after: {
isActive: false }`) in the same transaction. Reactivation MUST mirror it with
`ANALYTE_REACTIVATED`. Deactivating an already-inactive analyte (or reactivating
an already-active one) MUST be a no-op that writes no audit entry. Unknown or
cross-tenant ids MUST return 404.

#### Scenario: Deactivate flips the flag and audits

- GIVEN an active Analyte
- WHEN an admin deactivates it
- THEN `isActive` becomes false, the row remains, and `ANALYTE_DEACTIVATED` records before/after

#### Scenario: Reactivate restores the flag and audits

- GIVEN an inactive Analyte
- WHEN an admin reactivates it
- THEN `isActive` becomes true and `ANALYTE_REACTIVATED` records before/after

#### Scenario: Already-in-state lifecycle call is a no-op

- GIVEN an already-inactive Analyte
- WHEN an admin calls deactivate
- THEN the row is unchanged and no audit entry is written

### Requirement: Non-Admin Mutations Are Denied And Audited

Every create/update/deactivate/reactivate action MUST guard with
`requireCatalogAdmin`, deny non-admin roles with 403, write a
`CATALOG_ADMIN_ACTION_DENIED` audit entry with `entity: "Analyte"` and the
attempted `ANALYTE_CREATE`/`ANALYTE_UPDATE`/`ANALYTE_DEACTIVATE`/
`ANALYTE_REACTIVATE` action, and change no rows.

#### Scenario: Quimico create attempt is denied and logged

- GIVEN a `quimico` authenticated user
- WHEN they invoke create with a valid payload
- THEN the action rejects with 403 and logs `CATALOG_ADMIN_ACTION_DENIED` for entity `Analyte` with `attemptedAction: "ANALYTE_CREATE"`

### Requirement: Analyte Admin UI Renders Type-Aware Controls

The `/configuracion/analitos` page MUST show a compact table (Código, Nombre,
Tipo, Unidad, Decimales, Valor por defecto, Fórmula, Estado, Acciones) ordered
by name, an empty state when no analytes exist, a "Crear analito" dialog, and
per-row "Editar"/"Desactivar"/"Reactivar" actions. The form MUST render a
Spanish-labeled type select (`Numérico`, `Texto`, `Calculado`, `Imagen`,
`Documento`, `Referenciado`) and MUST show the Fórmula field only when the
selected type is `Calculado`.

#### Scenario: Admin creates a numeric analyte through the UI

- GIVEN an admin on `/configuracion/analitos`
- WHEN they create a Numeric analyte with unit "mg/dL" and decimals 1
- THEN the row appears in the table with Activo badge and stored unit/decimals

#### Scenario: Formula field appears only for calculated type

- GIVEN the create dialog is open with type `Numérico`
- WHEN the admin changes the type to `Calculado`
- THEN the Fórmula field appears; switching to a non-calculated type hides it
