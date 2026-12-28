# Proposal: Analyte Catalog CRUD (Story 2.3, Slice 2/2)

## Intent

Labs need to author their analyte catalog — the result type (`numeric`, `text`,
`calculated`, `image`, `document`, `referenced`), unit, decimals, default
value, and calculated-analyte formula — so results-capture (Epic 7) can render
the correct input per analyte. Slice 1/2 (`analyte-schema`) ships the schema;
this slice ships the admin-only authoring surface.

## Scope

### In Scope

- Separate `ANALYTE` registry (`analyte-registry.ts`) + `analyteHref()`;
  `CATALOGS` stays at five keys.
- Pure formula parser/validator (`formula.ts`): arithmetic grammar (`+ - * / ( )`,
  numeric literals, analyte-code identifiers), no `eval`.
- Zod schemas (`analyte-schemas.ts`): create/update/id, type enum, decimals
  range, optional text normalization, calculated-vs-non-calculated formula rule.
- Typed tenant-scoped queries (`analyte-queries.ts`): list rows, active count.
- Four audited actions (create, update, deactivate, reactivate) + four
  `"use server"` FormData wrappers, with atomic `ANALYTE_*` audit entries.
- Save-time formula validation against existing analyte codes in the tenant:
  syntax, references exist, no self-reference. No formula evaluation here.
- UI: analyte form (type select, conditional formula field), create/edit
  dialogs, compact table, `/configuracion/analitos` static route, hub card.
- Unit + integration + e2e tests; update hub count expectation in existing
  `configuracion.spec.ts` (6 → 7 cards).

### Out of Scope

- Reference ranges by age/sex and inline editing (Story 2.4).
- `Study` ↔ `Analyte` links (not in Story 2.3 ACs; deferred).
- Packages (2.5), PDF header (2.6), formula evaluation (Epic 7).
- Schema/migration changes — slice 1/2 shipped them.

## Capabilities

### New Capabilities

- `analyte-administration`: admin-only CRUD for `Analyte` (registry, validation,
  formula validation, queries, atomic audit, route, hub card).

### Modified Capabilities

- `catalog-administration`: the hub requirement now also allows/requires the
  "Analitos" card defined by `analyte-administration`, coexisting with the five
  catalog cards and "Estudios".

## Approach

Mirror `configuracion-study-crud`: `Analyte`-specific files in
`src/modules/catalog/` with a separate `ANALYTE` definition + static
`/configuracion/analitos` route; `CATALOGS`/`CatalogSlug`/2.1 tests untouched.
Formula syntax and code existence are validated inside the same scoped
transaction as the create/update, returning a 400 `VALIDATION_ERROR` with a
`formula` field error. Duplicate code → 409 `CODE_IN_USE`. Non-admin → 404 on
the route / 403 + `CATALOG_ADMIN_ACTION_DENIED` on actions.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/modules/catalog/analyte-registry.ts`, `formula.ts`, `analyte-schemas.ts` + unit tests | New |
| `src/modules/catalog/server/analyte-queries.ts`, `{create,update,deactivate,reactivate}-analyte.action.ts`, `submit-*-analyte.action.ts` | New |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modified (`ANALYTE_*`) |
| `src/modules/catalog/ui/analyte-{form,table,create-dialog,edit-dialog}.tsx` | New |
| `src/app/(app)/configuracion/analitos/{page,loading}.tsx` | New |
| `src/app/(app)/configuracion/page.tsx` | Modified (seventh hub card) |
| `tests/integration/catalog/analyte-crud.test.ts`, `tests/e2e/analitos.spec.ts` | New |
| `tests/e2e/configuracion.spec.ts` | Modified (hub count 6 → 7) |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Formula grammar over/under-validated | Med | Small tokenizer + recursive-descent parser (no `eval`), unit tests for syntax, refs, missing codes, self-reference |
| Non-calculated analytes keep stale formulas | Low | Zod rejects formula on non-`CALCULATION`; UI unmounts formula field |
| Wide form/table | Med | Compact table; optional fields shown with "—" |
| `Decimal`/serialization | Low | Analyte has no Decimal columns; all row values are strings/numbers/booleans |
| e2e hub count regression | Certain if missed | Update `configuracion.spec.ts` 6 → 7 and add `analitos.spec.ts` |

## Rollback Plan

`git revert` — pure addition, no schema/migration here (slice 1/2 shipped the
table). Optionally remove `entity: "Analyte"` audit rows.

## Dependencies

- `analyte-schema` (slice 1/2) complete: `Analyte`, `AnalyteType` + migration.
- Reused: `scoped()`/`transaction()`, `writeAuditLog`, `requireCatalogAdmin`,
  `AppError`, UI primitives (`ModalDialog`, `Select`, `Input`, `StatusBadge`,
  `PageContainer`, `PageHeader`), integration/e2e harness.

## Success Criteria

- [ ] Numeric analyte persists unit and decimal precision.
- [ ] Calculated analyte formula is syntax-validated and every referenced code
      exists in the tenant at save time; missing codes/self-reference yield a
      `formula` field error; no evaluation at save.
- [ ] CRUD works on `/configuracion/analitos` with atomic `ANALYTE_*` audit.
- [ ] Duplicate code → 409; non-admin → 404; unknown slug still 404.
- [ ] `vitest`, `tsc --noEmit`, `next build` green; e2e specs authored/updated.
