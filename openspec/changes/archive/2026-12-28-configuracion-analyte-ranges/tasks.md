# Tasks: Inline Reference Range Authoring With Audit (Story 2.4, Slice 2/2)

Change: `configuracion-analyte-ranges` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: range schemas, list query, audited create/update/delete actions +
wrappers, analyte type-change guard, inline editor in `/configuracion/analitos`,
unit/integration/e2e tests. No schema/migration (`analyte-range-schema` shipped
them). Altitude, results-capture UI, and hub changes are out.

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, capabilities, risks, rollback).
- [x] 1.2 Write `specs/analyte-administration/spec.md` (MODIFIED update
      requirement + ADDED range authoring/validation/audit/UI requirements).
- [x] 1.3 Write `design.md` (decisions traced to AD-1/AD-2/AD-3/AD-4/AD-10/
      ADR-3/ADR-6) and this `tasks.md`.

## Phase 2 — Schemas + pure validation (unit TDD, RED first)

- [x] 2.1 Create `analyte-range-schemas.test.ts`: enum values/Spanish labels
      (Días/Semanas/Años, Ambos/Masculino/Femenino), FormData coercion
      (`""` sex→null, numeric strings), invalid `ageMin`/`ageMax`/non-integer/
      `ageMax < ageMin`, unknown `ageUnit`/`sex`, decimal format/precision/empty,
      `vrLow > vrHigh`, `analyteId` required, id schema.
- [x] 2.2 Implement `src/modules/catalog/analyte-range-schemas.ts` (client-safe:
      labels/options, decimal regex/compare via slice 1 utils, create/update/
      delete schemas, `AnalyteRangeRow`/`SubmitAnalyteRangeResult` types).

## Phase 3 — Queries + audited actions (integration tests first)

- [x] 3.1 Extend `server/analyte-range-queries.ts` with
      `listAnalyteRangeRows(ctx)` (scoped, serialized decimals, deterministic
      ordering) — verify in query integration tests.
- [x] 3.2 Extend `require-catalog-admin.ts` `CatalogAttemptedAction` with
      `ANALYTE_RANGE_CREATE`, `ANALYTE_RANGE_UPDATE`, `ANALYTE_RANGE_DELETE`.
- [x] 3.3 `server/create-analyte-range.action.ts`: parse → guard → transaction →
      404 missing/cross-tenant analyte → 400 non-`REFERENCED` (`analyteId` error)
      → overlap check via `rangesOverlap` → 409 `RANGE_OVERLAP` → create +
      `ANALYTE_RANGE_CREATED` audit (`entity:"Analyte"`, `entityId: analyteId`,
      before null, after snapshot).
- [x] 3.4 `server/update-analyte-range.action.ts`: parse → guard → transaction →
      404 missing/cross-tenant range → parent `REFERENCED` → overlap excluding
      self → update + `ANALYTE_RANGE_UPDATED` before/after snapshots.
- [x] 3.5 `server/delete-analyte-range.action.ts`: parse id → guard →
      transaction → 404 missing/cross-tenant range → delete +
      `ANALYTE_RANGE_DELETED` before snapshot / after null.
- [x] 3.6 Modify `server/update-analyte.action.ts`: inside transaction, reject
      changing away from `REFERENCED` when ranges exist with 409
      `ANALYTE_HAS_RANGES`, no update/audit; allow when no ranges.
- [x] 3.7 Create `tests/integration/catalog/analyte-range-crud.test.ts`:
      create/update/delete audit before/after/actor/timestamp, overlap cases
      (same sex, null-vs-M, mixed units, self-update allowed, M/F same bracket
      allowed, disjoint allowed), validation 400s, non-referenced 400, unknown/
      cross-tenant 404, non-admin 403 + denial audit `ANALYTE_RANGE_*`,
      type-change guard 409 + allowed without ranges, `listAnalyteRangeRows`
      scope/order/serialization.

## Phase 4 — `"use server"` wrappers

- [x] 4.1 `submit-create-analyte-range.action.ts`,
      `submit-update-analyte-range.action.ts`,
      `submit-delete-analyte-range.action.ts`: headers→tenant/requestId,
      FormData mapping (`""` sex→null, raw strings for schema coercion),
      `SubmitAnalyteRangeResult`, `revalidatePath("/configuracion/analitos")`.

## Phase 5 — Inline UI on analyte list

- [x] 5.1 `ui/analyte-ranges-inline.tsx`: client editor rendered in expanded
      row; existing ranges ordered by normalized age/sex with Spanish-labeled
      inputs (Edad mínima/máxima, Unidad de edad, Sexo, VR bajo/alto),
      "Agregar rango", per-range "Guardar"/"Eliminar", visible success/error
      feedback, `useActionState`/`useTransition` + revalidate refresh, row keys
      from snapshot; accessible input names/labels.
- [x] 5.2 `ui/analyte-table.tsx`: accept serialized `ranges`, `Rangos (N)`
      toggle only for `REFERENCED` rows (`aria-expanded`), expanded `<tr>` with
      `colSpan={9}` containing the inline editor; all existing columns/actions
      unchanged.
- [x] 5.3 `src/app/(app)/configuracion/analitos/page.tsx`: load ranges once in
      the existing guarded `Promise.all`, serialize, pass to `AnalyteTable`;
      keep guard before `Suspense` (real 404 status) and skeleton fallback.
- [x] 5.4 Unit test schemas green; rerun existing unit suite.

## Phase 6 — E2E + verification

- [x] 6.1 Extend `tests/e2e/analitos.spec.ts`: create `Referenciado` analyte,
      expand `Rangos`, add range inline, edit VR inline, overlap error visible
      with row preserved, delete range, verify audit rows (author/timestamp/
      before-after) via owner client; numeric row has no `Rangos` control.
- [x] 6.2 Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
      `npx next build`; integration suite against real DB (disposable DB/role
      workaround if branch API creds absent); full Playwright e2e suite green.
- [x] 6.3 Update archived Story 2.3 reports/sprint note if pending from prior
      work as needed; write `verify-report.md` + `archive-report.md`; archive
      this change; merge spec delta into
      `openspec/specs/analyte-administration/spec.md`; update
      `sprint-status.yaml` 2.4 → done.
