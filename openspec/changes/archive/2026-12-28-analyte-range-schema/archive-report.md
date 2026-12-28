# Archive Report: analyte-range-schema (Story 2.4, Slice 1/2)

## Change Identity

- **Change**: `analyte-range-schema`
- **Archived to**: `openspec/changes/archive/2026-12-28-analyte-range-schema/`
- **Archived on**: 2026-12-28 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `8262b02` (`feat(catalog): add analyte reference ranges with inline audited editor (Story 2.4)`)
- **Task completion gate**: `tasks.md` has 15 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (unit, real-Postgres integration, `tsc`, `eslint`, `next build`, migration applied to dev DB)

## Change Summary

Ship the `AnalyteRef` schema substrate and age/sex resolution contract (Story 2.4, slice 1/2):

- Prisma enums `AgeUnit { DAYS, WEEKS, YEARS }` and `Sex { M, F }`; model `AnalyteRef` mapped to `analyte_ref` with 11 columns in contract order (`id`, `tenantId`, `analyteId`, `ageMin`, `ageMax`, `ageUnit`, `sex` nullable, `vrLow`/`vrHigh` `Decimal(14, 6)`, `createdAt`, `updatedAt`), indexes on `tenantId` and `analyteId`, composite FK `(analyteId, tenantId) -> Analyte(id, tenantId)` `ON DELETE RESTRICT` named `analyte_ref_analyte_fkey`; `Analyte.ranges` back-relation. No `altitude` column (FR-78 Phase 2), no `vrLow`/`vrHigh` on `Analyte`.
- One migration `prisma/migrations/20261228090000_analyte_ref/migration.sql`: `CREATE TYPE`, `CREATE TABLE`, three CHECK constraints (`ageMin >= 0`, `ageMax >= ageMin`, `vrLow <= vrHigh`), composite FK, indexes, and hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app` + `ENABLE`/`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy (`USING` + `WITH CHECK` on `current_setting('app.tenant_id', true)`). No seed data.
- Pure, client-safe helpers `src/modules/catalog/analyte-range-utils.ts`: `AGE_UNIT_DAYS`, `ageToDays`, `rangesOverlap` (inclusive day-normalized intervals, compatible sex scopes), `matchesRange`, `compareDecimalStrings`, `formatDecimalString`, and `compareRangesByAgeAndSex` (normalized start/end asc, sex `null`→`M`→`F`).
- Tenant-scoped query module `src/modules/catalog/server/analyte-range-queries.ts` via `scoped()` only (AD-2/AD-3): `toAnalyteRangeSnapshot`, `listAnalyteRanges`, `resolveAnalyteRange` (sex-specific match preferred over `null`-sex on overlapping data); slice 2 added `listAnalyteRangeRows`.
- Tests: unit `analyte-range-utils.test.ts` (17 tests); integration `analyte-range-schema.test.ts` (20), `analyte-range-rls.test.ts` (7), `analyte-range-query.test.ts` (7); integration fixtures extended with `insertAnalyteRange`.

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `8262b02`.

- **Verdict**: PASS.
- **Gates**: `npx vitest run` 19 files / 198 tests passed (includes 17 new pure-helper tests); integration `analyte-range-{schema,rls,query}.test.ts` 3 files / 34 tests passed on a fresh disposable Neon dev DB with all 8 migrations and the real `quimia_app` role (52.95s); `npx tsc --noEmit`, `npm run lint`, `npx next build` all exit 0; `prisma validate`/`prisma generate` succeeded; `prisma migrate deploy` applied `20261228090000_analyte_ref` on the dev target DB and `prisma migrate status` reports `8 migrations found` / `Database schema is up to date!`.
- **Spec compliance**: 7 requirements / 20 scenarios (`analyte-reference-ranges`), all executed PASS; mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect; W1 (resolved) — the parent-delete `ON DELETE RESTRICT` scenario was corrected from `23503` to PostgreSQL's actual `23001` (`restrict_violation`).
- **Full evidence**: `openspec/changes/archive/2026-12-28-analyte-range-schema/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`analyte-reference-ranges` is a full new capability spec; 0 MODIFIED/REMOVED/RENAMED requirements on existing specs).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `analyte-reference-ranges` | `openspec/specs/analyte-reference-ranges/spec.md` | Created | 7 requirements / 20 scenarios | Canonical did not exist; full spec copied mechanically from the delta after syncing the `23001` scenario wording. Source and destination SHA256 both `B69C349EA2E3B1F20AAF5E9B37286A341A8E3D9F26B59A3C8AEF48E01E20BCFE`. |

Post-merge check: `openspec/specs/` contains no leftover delta headers for `analyte-reference-ranges`.

### Sources of truth updated

- `openspec/specs/analyte-reference-ranges/spec.md` (new)
- `openspec/specs/analyte-administration/spec.md` (updated by the sibling slice `configuracion-analyte-ranges` archive)

## Archive Contents

- `proposal.md`: present
- `specs/analyte-reference-ranges/spec.md`: present (delta copy preserved)
- `design.md`: present
- `tasks.md`: present — 15/15 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1**: Overlap prevention is intentionally an application-layer rule in slice 2 (`rangesOverlap` inside the mutation transaction); no DB exclusion constraint (mixed age units + nullable sex scope).
- **S2**: Age normalization uses fixed constants (`WEEKS = 7`, `YEARS = 365`); calendar-accurate pediatric ranges would be a separate spec change/migration.

## SDD Cycle Complete

The change is archived. Implementation: complete (15/15 tasks, commit `8262b02`). Verification: PASS across all gates including real-Postgres integration. The sibling slice `configuracion-analyte-ranges` is archived alongside it (2026-12-28), and no active changes remain under `openspec/changes/` (only `archive/`).
