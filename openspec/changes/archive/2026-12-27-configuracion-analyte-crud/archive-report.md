# Archive Report: configuracion-analyte-crud (Story 2.3, Slice 2/2)

## Change Identity

- **Change**: `configuracion-analyte-crud`
- **Archived to**: `openspec/changes/archive/2026-12-27-configuracion-analyte-crud/`
- **Archived on**: 2026-12-27 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `cb3e9f7` (`feat(catalog): add analyte catalog schema, CRUD and hub card (Story 2.3)`)
- **Task completion gate**: `tasks.md` has 21 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (local gates + static verification); integration/e2e authored but execution blocked by missing Neon API/auth env (ENVIRONMENT)

## Change Summary

Ship the admin-only Analyte catalog authoring surface (Story 2.3, slice 2/2):

- Separate `ANALYTE` registry (`analyte-registry.ts`: slug `analitos`, label "Analitos", entity `Analyte`, action prefix `ANALYTE`, href `/configuracion/analitos`); `CATALOGS` stays 5 keys.
- Pure formula validator/parser (`formula.ts`): whitelist arithmetic (`+ - * /`, unary `+/-`, parentheses, numeric literals, identifiers `[A-Za-z_][A-Za-z0-9_]*`), recursive descent, deduped references, Spanish errors, no `eval`/`Function`.
- Zod schemas (`analyte-schemas.ts`): six-value type enum + Spanish labels, optional text trim/empty→null with length limits, `decimals` coerced int 0..6 with default 2 (empty/omitted → 2), `CALCULATION` requires formula, non-`CALCULATION` rejects formula.
- Server layer: `analyte-queries.ts` (`listAnalyteRows` name-ordered, `countActiveAnalytes`), `analyte-formula-guard.ts` (syntax → self-reference → tenant-scoped existence excluding own id on update, no evaluation), four audited actions (`create/update/deactivate/reactivate`), four `"use server"` FormData wrappers with double `revalidatePath`, `ANALYTE_*` added to `CatalogAttemptedAction`.
- UI: `analyte-form.tsx` (uncontrolled defaults, controlled type select, conditional Fórmula field only for `Calculado`, module-scope `FieldErrorFor`), create/edit dialogs, compact table (Código · Nombre · Tipo · Unidad · Decimales · Valor por defecto · Fórmula · Estado · Acciones) with empty state and lifecycle actions.
- Route `/configuracion/analitos` (static, admin-gated) + `loading.tsx`; seventh "Analitos" hub card (`Atom` icon, active count) on `/configuracion`.
- Tests: unit (`analyte-registry` 3, `formula` 19, `analyte-schemas` 19 = 41 new tests), integration (`analyte-crud.test.ts`), e2e (`analitos.spec.ts`), updated `e2e/configuracion.spec.ts` hub count 6 → 7.
- No schema/migration in this slice (`analyte-schema` owns it).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration/e2e command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `cb3e9f7`.

- **Verdict**: PASS (local gates and static verification) with declared ENVIRONMENT gap.
- **Fresh gates in verify**: unit 17 files / 134 tests passed (41 new); `npx tsc --noEmit` 0; `npm run lint` 0; `npx next build` 0 (route table includes `/configuracion/analitos`); static checks 0 forbidden client imports, 0 bare `prisma.analyte`, 0 `eval`/`new Function`.
- **Integration/e2e**: authored and type-checked, not executed locally — `npm run test:integration` fails at globalSetup with `Missing required env var NEON_API_KEY`; local `.env` has only `DIRECT_DATABASE_URL` (no Neon API or Better Auth env).
- **Spec compliance**: 10 requirements / 34 scenarios (`analyte-administration`) + 1 MODIFIED requirement / 5 scenarios (`catalog-administration`); unit/static-proven and authored coverage mapped in `verify-report.md`.
- **CRITICAL issues**: none.
- **Full evidence**: `openspec/changes/archive/2026-12-27-configuracion-analyte-crud/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`catalog-administration` delta has 1 MODIFIED requirement, 0 ADDED/REMOVED/RENAMED; `analyte-administration` is a full spec).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `analyte-administration` | `openspec/specs/analyte-administration/spec.md` | Created | 10 requirements / 34 scenarios | Canonical did not exist; full spec copied mechanically. Source and destination SHA256 both `F02FFACBF4DCCDF5BC529B00261BD77013C5605F78C62D3B2C3B27E01820854D`. |
| `catalog-administration` | `openspec/specs/catalog-administration/spec.md` | Updated | 13 req / 46 scenarios (count unchanged; hub requirement updated in place) | MODIFIED `Hub Page Lists All Five Catalog Kinds With Active Counts` replaced in full: adds "Analitos" card coexistence clause (Estudios + Analitos definitions) and renames the coexistence scenario to `Estudios and Analitos cards coexist with the five catalog cards`. `(Previously: ...)` note updated. Other requirements untouched. |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`# Delta for` or `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`).

### Sources of truth updated

- `openspec/specs/analyte-administration/spec.md` (new)
- `openspec/specs/catalog-administration/spec.md` (updated)

## Archive Contents

- `proposal.md`: present
- `specs/analyte-administration/spec.md`, `specs/catalog-administration/spec.md`: present (delta copies preserved verbatim)
- `design.md`: present
- `tasks.md`: present — 21/21 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **W1 (ENVIRONMENT)**: Execute the authored integration suite (`tests/integration/catalog/analyte-crud.test.ts` plus slice 1 suites) and e2e (`tests/e2e/analitos.spec.ts`, updated `tests/e2e/configuracion.spec.ts`) in an environment with Neon API and Better Auth credentials.
- **W3 (deferred by design)**: Transitive formula cycle detection beyond direct self-reference is intentionally deferred (design D3).

## SDD Cycle Complete

The change is archived. Implementation: complete (21/21 tasks, commit `cb3e9f7`). Verification: PASS on local gates/static checks; integration/e2e execution is a recorded ENVIRONMENT follow-up. No active changes remain under `openspec/changes/` (only `archive/`).

## Addendum — Follow-up Verification (2026-12-27/28)

- **W1 closed**: integration suites passed `3 files / 38 tests` on a disposable Neon `dev` database with a temporary `quimia_app` role; full Playwright e2e suite passed `35 passed (7.5m)` against a built Next server on `:3100` (including all 7 `analitos.spec.ts` tests and the 7-card `configuracion.spec.ts`).
- **Soft-404 fix**: route-level `loading.tsx` files were removed from the five admin-gated routes and each page now runs its auth/role gate before an explicit `<Suspense>` boundary for data loading, so non-admin access is a real HTTP 404 instead of a streamed 200. See `verify-report.md` Addendum.
- **Test fix**: `analyte-schema.test.ts` last test counts via `scoped()` (app role) instead of the RLS-bypassing owner connection.
- All disposable databases/roles and the temp server were torn down; temp harness scripts removed.
