# Proposal: inline Reference Range Authoring With Audit (Story 2.4, Slice 2/2)

> Change `configuracion-analyte-ranges` — admin authoring surface for
> `AnalyteRef` ranges inline from the analyte list. Slice 1/2
> (`analyte-range-schema`) ships the table, enums, RLS, pure range helpers, and
> age/sex resolution queries. No schema/migration in this slice.

## Intent

FR-7 requires referenced-type analytes to support multiple reference ranges
segmented by age (days/weeks/years) and sex. FR-10 requires the Admin to edit
those ranges inline from the analyte list and every change to be recorded in
the audit log with author, timestamp, and before/after values. This slice adds
the admin-only actions, FormData wrappers, serialization/list queries, inline
editor in the existing `/configuracion/analitos` table, and atomic
`ANALYTE_RANGE_*` audit entries.

## Scope

### In Scope

- Client-safe range schemas/labels (`analyte-range-schemas.ts`): `AgeUnit`
  (`DAYS`/`WEEKS`/`YEARS`) and `Sex` (`M`/`F`) values with Spanish labels
  (`Días`/`Semanas`/`Años`, `Masculino`/`Femenino`, `Ambos` for null), create/
  update/delete/id Zod schemas, FormData coercion, decimal-string validation
  (up to 8 integer + 6 fractional digits), age bounds (`0 <= ageMin <= ageMax`),
  value bounds (`vrLow <= vrHigh`).
- Tenant-scoped list query `listAnalyteRangeRows(ctx)` returning serialized
  ranges (Decimal → normalized string) for all analytes in the tenant, sorted
  deterministically.
- Three audited plain actions (`createAnalyteRange`, `updateAnalyteRange`,
  `deleteAnalyteRange`): `requireCatalogAdmin` with entity `"Analyte"` and
  attempted actions `ANALYTE_RANGE_CREATE`/`ANALYTE_RANGE_UPDATE`/
  `ANALYTE_RANGE_DELETE`; target analyte must be `REFERENCED`; overlap check
  inside the same transaction via `rangesOverlap`; 404 on unknown/cross-tenant
  ids; 400 field errors; 409 `RANGE_OVERLAP`; atomic audit with before/after
  snapshots.
- Guard in existing `updateAnalyte`: reject changing an analyte's type away
  from `REFERENCED` while it has ranges (409 `ANALYTE_HAS_RANGES`), preserving
  the referenced-only invariant.
- Three `"use server"` FormData wrappers + `revalidatePath("/configuracion/analitos")`.
- Inline range UI: "Rangos (N)" toggle only on `REFERENCED` rows, expanding a
  row inside the analyte table with the analyte's ranges (Spanish-labeled
  inputs for Edad mínima/máxima, Unidad de edad, Sexo, VR bajo/alto) and
  Add/Save/Delete actions with error/success feedback; page loads ranges once.
- Unit tests for schemas; integration tests for range actions/audit/overlap/
  type-change guard; e2e coverage in `analitos.spec.ts`; existing e2e unchanged
  otherwise (hub still 7 cards).

### Out of Scope

- Schema/migration/enums/RLS/pure helpers/resolution queries — slice 1/2
  (`analyte-range-schema`).
- Altitude dimension (FR-78, Phase 2), bulk import/library, source/justification
  notes, results-capture resolution UI (Epic 7).
- New route or navigation entry — the editor lives inside `/configuracion/analitos`.
- `CATALOGS` five-key contract and existing analyte CRUD behavior unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `analyte-administration`: adds admin-only range authoring restricted to
  referenced analytes, validation/overlap rules, audited range mutations with
  before/after (FR-10), the inline range editor UI, and modifies the analyte
  update requirement so a referenced analyte with ranges cannot switch to
  another type.

## Approach

Mirror the Story 2.3 analyte CRUD layering: pure Zod contract + labels in
`analyte-range-schemas.ts` (client-safe), server queries/actions in
`src/modules/catalog/server/`, thin `"use server"` wrappers translating
FormData/AppError to `SubmitAnalyteRangeResult`, and a client
`analyte-ranges-inline.tsx` rendered inside an expanded table row for
`REFERENCED` analytes. Every mutation runs in one `transaction()` that reads the
parent analyte (RLS hides cross-tenant ids → 404), validates type and overlap,
mutates `analyteRef`, and calls `writeAuditLog` with `entity: "Analyte"`,
`entityId: analyteId`, and a snapshot containing the range id — giving a single
per-analyte change history. Audit actions:
`ANALYTE_RANGE_CREATED`, `ANALYTE_RANGE_UPDATED`, `ANALYTE_RANGE_DELETED`.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/modules/catalog/analyte-range-schemas.ts` + `.test.ts` | New — client-safe labels, Zod create/update/delete contracts |
| `src/modules/catalog/server/analyte-range-queries.ts` | Modified — add `listAnalyteRangeRows(ctx)` serialized read |
| `src/modules/catalog/server/{create,update,delete}-analyte-range.action.ts` | New — audited actions |
| `src/modules/catalog/server/submit-{create,update,delete}-analyte-range.action.ts` | New — FormData wrappers |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modified — add `ANALYTE_RANGE_*` attempted actions |
| `src/modules/catalog/server/update-analyte.action.ts` | Modified — block type change away from `REFERENCED` with ranges |
| `src/modules/catalog/ui/analyte-ranges-inline.tsx` | New — inline range editor |
| `src/modules/catalog/ui/analyte-table.tsx` | Modified — `Rangos (N)` toggle + expanded row |
| `src/app/(app)/configuracion/analitos/page.tsx` | Modified — load ranges, pass serialized ranges |
| `tests/integration/catalog/analyte-range-crud.test.ts` | New — action/audit/overlap/type-guard integration tests |
| `tests/e2e/analitos.spec.ts` | Modified — inline add/edit/delete + audit check |
| `openspec/specs/analyte-administration/spec.md` | Modified after archive |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Overlapping ranges (mixed units, null sex) | Med | Pure `rangesOverlap` unit-tested in slice 1; actions check inside transaction; 409 `RANGE_OVERLAP`; tests for both-vs-M and M-vs-F |
| Decimal serialization crossing Server→Client | Med | Normalize `Decimal` to string in queries/audit snapshots via pure helper; tests assert stored strings; UI uses text inputs (`inputMode="decimal"`) |
| Existing analyte table/e2e regressions | Med | Only add toggle/expanded row for `REFERENCED`; keep columns/actions/labels intact; rerun existing `analitos.spec.ts` and `configuracion.spec.ts` |
| Type change leaves orphan ranges | Med | `updateAnalyte` blocks switching away from `REFERENCED` when ranges exist (409 `ANALYTE_HAS_RANGES`); integration test + unchanged-without-ranges test |
| Inline editor rows lose state after revalidate | Low | Use uncontrolled inputs with row `key` derived from snapshot + `useActionState`; key changes on successful save so inputs remount with fresh values; errors preserve inputs |
| Audit history hard to query per analyte | Low | Use `entity: "Analyte"`, `entityId: analyteId` for every range mutation (per-analyte history); range id and fields live in before/after JSON |

## Rollback Plan

`git revert` this slice; the `AnalyteRef` table and slice 1 helpers remain
unused. Optional cleanup: delete `entity: "Analyte"` audit rows with actions
`ANALYTE_RANGE_*` (audit history is append-only via app role; owner-only
maintenance if required). No schema or data migration rollback needed.

## Dependencies

- `analyte-range-schema` (slice 1/2) applied: `AnalyteRef`, `AgeUnit`, `Sex`,
  migration/RLS, `analyte-range-utils.ts`, scoped query module.
- Story 2.3 `configuracion-analyte-crud` surface: `/configuracion/analitos`,
  `AnalyteTable`, `updateAnalyte`, `requireCatalogAdmin`, wrappers pattern.
- Reused UI primitives (`Button`, `Input`, `Select`, `Field*`, `Card*`,
  `ModalDialog` only if needed), integration/e2e harness.

## Success Criteria

- [ ] Admin adds ranges for a `REFERENCED` analyte across age brackets/sexes
      inline from the analyte list; stored and visible immediately.
- [ ] Inline edit and delete persist, with 409 overlap / 400 validation errors
      displayed and no partial writes.
- [ ] Every create/update/delete writes an `AuditLog` entry with author,
      timestamp, and before/after values (FR-10) in the same transaction.
- [ ] Non-`REFERENCED` analytes cannot have ranges; referenced analytes with
      ranges cannot change type; non-admin range mutations are 403 + audited;
      unknown/cross-tenant ids return 404.
- [ ] Existing analyte CRUD and e2e suites stay green; `vitest`, `tsc --noEmit`,
      `eslint`, `next build` green.
