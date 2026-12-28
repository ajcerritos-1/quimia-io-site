# analyte-administration Specification

## Purpose

Defines the admin-only authoring surface for `Analyte` inside the Configuración
hub: registry/route contract, create/update/lifecycle, type-aware field
contract, save-time formula validation against existing analyte codes, atomic
`ANALYTE_*` audit, tenant isolation (AD-2/AD-3), and inline reference-range
authoring for `REFERENCED` analytes (Story 2.4: range validation, overlap
prevention, atomic `ANALYTE_RANGE_*` audit). `analyte-schema` ships the
`Analyte` schema/migration/RLS; `analyte-range-schema` ships the `AnalyteRef`
schema, enums, RLS, pure helpers, and resolution queries (capability
`analyte-reference-ranges`). Out of scope: `Study` ↔ `Analyte` links, formula
evaluation (Epic 7), reference-range altitude (FR-78, Phase 2), results-capture
resolution UI (Epic 7), packages, and PDF header customization.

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
requires a valid formula). Changing an analyte's type away from `REFERENCED`
MUST be rejected with 409 and a user-visible message when the analyte still has
`AnalyteRef` rows; the analyte and its ranges remain unchanged and no
`ANALYTE_UPDATED` audit entry is written. A `REFERENCED` analyte with no ranges
MAY change type normally.
(Previously: the update requirement did not restrict changing an analyte's type
based on existing reference ranges.)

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

#### Scenario: Type change away from referenced is blocked while ranges exist

- GIVEN a `REFERENCED` analyte with at least one reference range
- WHEN an admin updates its type to `NUMERIC`
- THEN the system returns 409 with a user-visible message, leaves the analyte and ranges unchanged, and writes no `ANALYTE_UPDATED` audit entry

#### Scenario: Type change is allowed when referenced analyte has no ranges

- GIVEN a `REFERENCED` analyte with no reference ranges
- WHEN an admin updates its type to `NUMERIC` with an otherwise valid payload
- THEN the update succeeds and writes `ANALYTE_UPDATED` before/after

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

### Requirement: Analyte Range Authoring Is Admin-Only And Restricted To Referenced Analytes

The system MUST expose range mutations (`createAnalyteRange`,
`updateAnalyteRange`, `deleteAnalyteRange`) only through the catalog admin
guard (`requireCatalogAdmin`) with entity `"Analyte"` and attempted actions
`ANALYTE_RANGE_CREATE`, `ANALYTE_RANGE_UPDATE`, and `ANALYTE_RANGE_DELETE`. A
non-admin caller MUST receive 403 and a `CATALOG_ADMIN_ACTION_DENIED` audit
entry with that attempted action, changing no rows. Creating or updating a
range MUST require the target `Analyte` to exist in the caller's tenant and to
have `type = REFERENCED`; a missing or cross-tenant analyte or range id MUST
return 404 and change nothing, and a non-`REFERENCED` target MUST return 400
with an `analyteId` field error and change nothing. Every tenant-owned read and
write MUST run through `src/shared/db` `scoped()`/`transaction()` (AD-2/AD-3).

#### Scenario: Non-admin range mutations are denied and audited

- GIVEN a `quimico` authenticated user and a valid range payload
- WHEN they invoke create, update, or delete for a range
- THEN each action rejects with 403 and logs `CATALOG_ADMIN_ACTION_DENIED` for entity `Analyte` with `attemptedAction` `ANALYTE_RANGE_CREATE`/`ANALYTE_RANGE_UPDATE`/`ANALYTE_RANGE_DELETE`

#### Scenario: Range on a non-referenced analyte is rejected

- GIVEN tenant A has a `NUMERIC` analyte
- WHEN an admin creates a range for that analyte
- THEN the system returns 400 with an `analyteId` field error and writes no range or audit entry

#### Scenario: Unknown or cross-tenant analyte returns 404

- GIVEN an analyte id that is absent or belongs to tenant B while the caller is in tenant A
- WHEN an admin creates a range for that id
- THEN the system returns 404 and writes no range or audit entry

#### Scenario: Unknown or cross-tenant range returns 404

- GIVEN a range id that is absent or belongs to tenant B
- WHEN an admin in tenant A updates or deletes it
- THEN the system returns 404 and leaves all rows and audit entries unchanged

### Requirement: Reference Range Input Validation Rejects Invalid Bounds And Overlaps

Range mutations MUST validate the range contract explicitly and return 400
with field errors for invalid input: `ageMin` and `ageMax` MUST be integers
with `ageMin >= 0` and `ageMax >= ageMin`; `ageUnit` MUST be one of `DAYS`,
`WEEKS`, `YEARS`; `sex` MUST be `M`, `F`, or empty/null (`Ambos`); `vrLow` and
`vrHigh` MUST be decimal strings within `Decimal(14, 6)` (at most 8 integer
digits and up to 6 fractional digits) with `vrLow <= vrHigh`. FormData string
values (e.g. `"30"`, `"12.50"`, `""` for sex) MUST be coerced by the shared
schema. Ranges MUST NOT overlap for the same analyte when their sex scopes are
compatible (same sex, or either range is `null`/both) after normalizing age
bounds to days (`DAYS = 1`, `WEEKS = 7`, `YEARS = 365`, inclusive intervals); an
overlap MUST return 409 `RANGE_OVERLAP` with a user-visible message and change
nothing. An update MUST exclude the range being edited from the overlap check.
Ranges for `M` and `F` MAY share the same age interval; disjoint age brackets
(including across different units) MAY coexist. No range row or audit entry
MUST be written on validation failure or overlap.

#### Scenario: Invalid age bounds are rejected

- GIVEN an admin submits `ageMin` -1, or `ageMax` less than `ageMin`, or a non-integer age
- WHEN validation runs
- THEN the system returns 400 with a field error on `ageMin`/`ageMax` and writes nothing

#### Scenario: Invalid decimal values are rejected

- GIVEN an admin submits an empty, non-numeric, over-precision, or `vrLow > vrHigh` value pair
- WHEN validation runs
- THEN the system returns 400 with a field error on `vrLow`/`vrHigh` and writes nothing

#### Scenario: Overlapping range for the same sex is rejected

- GIVEN a referenced analyte already has a `0..30 DAYS` range for `null`/both
- WHEN an admin adds a `2..4 WEEKS` range for `M`
- THEN the system returns 409 `RANGE_OVERLAP`, writes no range or audit entry, and leaves the existing range unchanged

#### Scenario: Male and female ranges may share the same interval

- GIVEN a referenced analyte has a `1..5 YEARS` range for `M`
- WHEN an admin adds a `1..5 YEARS` range for `F`
- THEN the range is created

#### Scenario: Disjoint brackets across units are accepted

- GIVEN a referenced analyte has a `0..30 DAYS` range for `null`/both
- WHEN an admin adds a `2..5 YEARS` range for `null`/both
- THEN the range is created

#### Scenario: Updating a range does not conflict with itself

- GIVEN a referenced analyte has a `0..30 DAYS` range
- WHEN an admin updates that same range's `vrHigh` without changing its age interval or sex
- THEN the update succeeds

### Requirement: Reference Range Mutations Are Atomic And Audited With Before/After (FR-10)

Every reference-range creation, update, and deletion MUST write an `AuditLog`
entry in the same transaction as the range mutation (AD-4/AD-10) using
`writeAuditLog`, with `entity: "Analyte"`, `entityId` = the parent analyte id,
`actorUserId` = the acting admin, and the database-recorded `createdAt`
timestamp. The audit `action` MUST be `ANALYTE_RANGE_CREATED`,
`ANALYTE_RANGE_UPDATED`, or `ANALYTE_RANGE_DELETED`. The `before`/`after` JSON
snapshots MUST contain the range fields `{ id, analyteId, ageMin, ageMax,
ageUnit, sex, vrLow, vrHigh }` with decimal values serialized as normalized
strings: create writes `before: null` and `after: <snapshot>`; update writes the
previous snapshot in `before` and the new snapshot in `after`; delete writes
`before: <snapshot>` and `after: null`. If the mutation fails validation,
overlap, or authorization, no `ANALYTE_RANGE_*` audit entry and no row change
MUST occur.

#### Scenario: Creating a range writes author, timestamp, and after snapshot

- GIVEN an admin creates a `0..30 DAYS` both-sexes range with `vrLow` "10" and `vrHigh` "20" for a referenced analyte
- WHEN the action succeeds
- THEN an `ANALYTE_RANGE_CREATED` entry exists for entity `Analyte` and that analyte id with `before = null`, `after` matching the stored range fields, `actorUserId` = the admin's id, and a non-null `createdAt`

#### Scenario: Updating a range audits before and after values

- GIVEN an existing range with `vrHigh` "20"
- WHEN an admin edits it inline and saves `vrHigh` "25" (or changes age/sex bounds)
- THEN the range row has the new values and an `ANALYTE_RANGE_UPDATED` entry records the old snapshot in `before` and the new snapshot in `after` with the acting admin as author

#### Scenario: Deleting a range audits the removed snapshot

- GIVEN an existing range
- WHEN an admin deletes it
- THEN the row is removed and an `ANALYTE_RANGE_DELETED` entry records the removed range in `before`, `after = null`, the acting admin, and a timestamp

#### Scenario: Failed mutation writes no audit entry

- GIVEN an admin attempts an overlapping range creation
- WHEN the action rejects with 409 `RANGE_OVERLAP`
- THEN no range row and no `ANALYTE_RANGE_CREATED` audit entry exist

### Requirement: Inline Reference Range Editor On The Analyte List (FR-10)

The `/configuracion/analitos` page MUST keep its existing admin gate, columns,
and actions, and MUST additionally render a "Rangos" control (with the range
count) ONLY on rows whose type is `REFERENCED`. Activating it MUST expand an
inline editor inside the analyte table — no navigation to another route and no
modal required — listing that analyte's ranges ordered by normalized age start
ascending, then normalized age end ascending, then sex (`null` first, then `M`,
`F`). The inline editor MUST use Spanish labels for age units (`Días`,
`Semanas`, `Años`) and sex (`Ambos`, `Masculino`, `Femenino`), MUST render
inputs for Edad mínima, Edad máxima, Unidad de edad, Sexo, VR bajo, and VR alto,
and MUST expose "Agregar rango", per-range "Guardar", and per-range "Eliminar"
actions with visible success or error feedback. Non-`REFERENCED` rows MUST NOT
render the "Rangos" control. The page MUST load all tenant ranges in one
tenant-scoped read (no per-row query loop) and MUST serialize decimals to
strings before passing data to the client component. A successful inline save
MUST keep the admin on `/configuracion/analitos` and display the persisted
values.

#### Scenario: Admin expands ranges and sees existing ranges

- GIVEN a referenced analyte has a `0..30 DAYS` both-sexes range
- WHEN an admin opens `/configuracion/analitos` and activates its "Rangos" control
- THEN the inline editor shows the range with Spanish unit/sex labels and its VR under/over values

#### Scenario: Admin adds a range inline

- GIVEN an admin has expanded the ranges for a referenced analyte
- WHEN they choose "Agregar rango", fill Edad mínima 0, Edad máxima 30, Unidad `Días`, Sexo `Ambos`, VR bajo 10, VR alto 20, and save
- THEN the range appears in the inline editor without leaving the page and an `ANALYTE_RANGE_CREATED` audit entry exists

#### Scenario: Admin edits a range inline

- GIVEN an expanded range shows VR alto 20
- WHEN the admin changes VR alto to 25 and chooses "Guardar"
- THEN the inline editor shows 25 and an `ANALYTE_RANGE_UPDATED` entry records before 20 and after 25

#### Scenario: Admin deletes a range inline

- GIVEN an expanded range is visible
- WHEN the admin chooses "Eliminar"
- THEN the range disappears from the inline editor and an `ANALYTE_RANGE_DELETED` audit entry exists

#### Scenario: Inline validation error keeps the row and shows feedback

- GIVEN a referenced analyte already has a `0..30 DAYS` range for `Ambos`
- WHEN the admin tries to add an overlapping `1..2 WEEKS` range for `Ambos` and saves
- THEN the editor shows a visible error, the existing range remains, and no new range or audit entry is created

#### Scenario: Non-referenced rows have no range control

- GIVEN an analyte of type `NUMERIC` is listed on `/configuracion/analitos`
- WHEN the row is rendered
- THEN no "Rangos" control appears on that row

#### Scenario: Non-admin and unauthenticated access remain gated

- GIVEN the inline range editor exists on `/configuracion/analitos`
- WHEN a non-admin visits the route directly, or an unauthenticated visitor visits it
- THEN the non-admin receives 404 and the unauthenticated visitor is redirected to `/sign-in`
