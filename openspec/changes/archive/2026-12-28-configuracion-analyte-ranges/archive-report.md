# Archive Report: configuracion-analyte-ranges (Story 2.4, Slice 2/2)

## Change Identity

- **Change**: `configuracion-analyte-ranges`
- **Archived to**: `openspec/changes/archive/2026-12-28-configuracion-analyte-ranges/`
- **Archived on**: 2026-12-28 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `8262b02` (`feat(catalog): add analyte reference ranges with inline audited editor (Story 2.4)`)
- **Task completion gate**: `tasks.md` has 20 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, `next build`)

## Change Summary

Ship the admin authoring surface for `AnalyteRef` inline on `/configuracion/analitos` (Story 2.4, slice 2/2 — FR-7/FR-10/FR-52):

- Client-safe Zod contracts/labels `src/modules/catalog/analyte-range-schemas.ts` (imports only `zod` + slice 1 pure utils): `AGE_UNIT_VALUES`/`AGE_UNIT_LABELS` (`Días`/`Semanas`/`Años`), `SEX_VALUES`/`SEX_LABELS`/`SEX_FILTER_OPTIONS` (`Ambos`/`Masculino`/`Femenino`, `""` → `null`), decimal regex within `Decimal(14, 6)` (≤8 integer, ≤6 fractional digits), integer age coercion with `>= 0`, `ageMax >= ageMin`, `vrLow <= vrHigh` via `compareDecimalStrings`, `analyteRangeCreateSchema`, `analyteRangeUpdateSchema`, `analyteRangeIdSchema`, `AnalyteRangeRow`/`SubmitAnalyteRangeResult` types.
- Query layer `src/modules/catalog/server/analyte-range-queries.ts`: added `listAnalyteRangeRows(ctx)` (single tenant-scoped read, decimal strings normalized, deterministic sort by analyte id → normalized age start → normalized age end → sex `null`→`M`→`F` → id).
- Audited actions (`create/update/delete-analyte-range.action.ts`): Zod parse → 400 `VALIDATION_ERROR`; `requireCatalogAdmin` with entity `"Analyte"` and attempted actions `ANALYTE_RANGE_CREATE`/`ANALYTE_RANGE_UPDATE`/`ANALYTE_RANGE_DELETE` (403 + `CATALOG_ADMIN_ACTION_DENIED`); one `transaction()` per mutation; missing/cross-tenant ids → 404; target analyte must be `REFERENCED` on create/update (400 `analyteId` field error); overlap check via `rangesOverlap` inside the transaction (self excluded on update) → 409 `RANGE_OVERLAP` "Ya existe un rango de referencia traslapado para este analito y sexo."; atomic `writeAuditLog` with `entity: "Analyte"`, `entityId` = parent analyte id, actions `ANALYTE_RANGE_CREATED` (`before: null`), `ANALYTE_RANGE_UPDATED` (before/after), `ANALYTE_RANGE_DELETED` (`after: null`), snapshots `{ id, analyteId, ageMin, ageMax, ageUnit, sex, vrLow, vrHigh }` with normalized decimal strings.
- `updateAnalyte` type-change guard: inside the existing transaction, changing away from `REFERENCED` while `AnalyteRef` rows exist → 409 `ANALYTE_HAS_RANGES` "No puedes cambiar el tipo de un analito que tiene rangos de referencia." with no update/audit; allowed when the referenced analyte has zero ranges.
- `"use server"` wrappers `submit-{create,update,delete}-analyte-range.action.ts`: headers → tenant/requestId, raw FormData → shared schema, `AppError` → `SubmitAnalyteRangeResult`, `revalidatePath("/configuracion/analitos")`.
- UI: `src/modules/catalog/ui/analyte-ranges-inline.tsx` client editor (per-range edit forms + add form, Spanish labels, `useActionState`/`useTransition`, inline success/error feedback, snapshot-derived keys); `analyte-table.tsx` renders `Rangos (N)` toggle (`aria-expanded`/`aria-controls`) only on `REFERENCED` rows and expands an inline `<tr><td colSpan={9}>`; `src/app/(app)/configuracion/analitos/page.tsx` loads analytes + ranges in `Promise.all` inside the existing guarded `Suspense` (no route-level `loading.tsx`; hub stays 7 cards; `CATALOGS` stays 5 keys).
- Tests: unit `analyte-range-schemas.test.ts` (47 tests); integration `tests/integration/catalog/analyte-range-crud.test.ts` (19 tests); e2e `tests/e2e/analitos.spec.ts` extended with the inline range add/edit/overlap/delete + owner-client audit test (8 tests in file).
- No schema/migration in this slice (slice 1 shipped it).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration/e2e command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `8262b02`.

- **Verdict**: PASS.
- **Unit**: `npx vitest run` — `Test Files 19 passed (19)`, `Tests 198 passed (198)` (47 new schema tests).
- **Integration** (disposable Neon dev DB/role, fresh `prisma migrate deploy` of 8 migrations, real `quimia_app` role): `analyte-range-crud.test.ts` 1 file / 19 tests passed (133.26s); Story 2.3 regression (`analyte-schema`, `analyte-rls`, `analyte-crud`) 3 files / 38 tests passed (144.55s); slice 1 suites 3 files / 34 tests passed (52.95s).
- **E2E** (built server on `:3100`, disposable e2e DB with all 8 migrations, `E2E_REUSE_SERVER=1`): `tests/e2e/analitos.spec.ts` 8/8 passed (2.2m); full Playwright suite `36 passed (7.3m)` across all specs.
- **Gates**: `npx tsc --noEmit` 0, `npm run lint` 0, `npx next build` 0 (10/10 static pages; route table includes `ƒ /configuracion/analitos`).
- **Spec compliance**: 5 requirements / 26 scenarios of the `analyte-administration` delta executed PASS (1 MODIFIED + 4 ADDED); mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect. One test-side fix during TDD: JSONB does not preserve audit snapshot key order, so the integration assertion compares the exact key set sorted instead of insertion order.
- **Full evidence**: `openspec/changes/archive/2026-12-28-configuracion-analyte-ranges/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`analyte-administration` delta has 1 MODIFIED requirement and 4 ADDED requirements; 0 REMOVED/RENAMED).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `analyte-administration` | `openspec/specs/analyte-administration/spec.md` | Updated | 14 requirements / 57 scenarios (from 10 / 34; +1 modified requirement with 2 added scenarios, +4 ADDED requirements with 21 scenarios) | MODIFIED `Update Replaces Analyte Data Atomically` replaced in full (adds the `REFERENCED`→other type 409 `ANALYTE_HAS_RANGES` clause, the two range/type-change scenarios, and a `(Previously: ...)` note). ADDED `Analyte Range Authoring Is Admin-Only And Restricted To Referenced Analytes`, `Reference Range Input Validation Rejects Invalid Bounds And Overlaps`, `Reference Range Mutations Are Atomic And Audited With Before/After (FR-10)`, and `Inline Reference Range Editor On The Analyte List (FR-10)` appended verbatim. Purpose updated to include inline reference-range authoring and point to `analyte-reference-ranges`; out-of-scope list now defers FR-78 altitude and Epic 7 capture UI. All other requirements untouched. |
| `analyte-reference-ranges` | `openspec/specs/analyte-reference-ranges/spec.md` | Created (sibling slice) | 7 requirements / 20 scenarios | Created from the `analyte-range-schema` delta archive (same date). |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`# Delta for`, `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`); the only `(Previously: ...)` notes are intentional historical clauses carried in canonical specs.

### Sources of truth updated

- `openspec/specs/analyte-administration/spec.md` (updated)
- `openspec/specs/analyte-reference-ranges/spec.md` (created by sibling archive)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (2.4 → done)

## Archive Contents

- `proposal.md`: present
- `specs/analyte-administration/spec.md`: present (delta copy preserved)
- `design.md`: present
- `tasks.md`: present — 20/20 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1**: Overlap enforcement is transactional application logic (no DB exclusion constraint) due to mixed age units and nullable sex scope.
- **S2**: `analyte-range-schemas.ts` decimal regex rejects `+1`/`.5` (requires a leading digit); the UI uses `inputMode="decimal"` text inputs to preserve decimals end-to-end.
- **S3**: Range mutations revalidate `/configuracion/analitos` only (hub counts exclude ranges).
- **Deferred by scope**: altitude dimension (FR-78, Phase 2), results-capture resolution UI/out-of-range highlighting (Epic 7).

## SDD Cycle Complete

The change is archived. Implementation: complete (20/20 tasks, commit `8262b02`). Verification: PASS across unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, and `next build`. Sibling slice `analyte-range-schema` is archived alongside it; Story 2.4 is marked `done` in `sprint-status.yaml`. No active changes remain under `openspec/changes/` (only `archive/`).
