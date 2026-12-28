# Delta for Analyte Administration

## MODIFIED Requirements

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

## ADDED Requirements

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
