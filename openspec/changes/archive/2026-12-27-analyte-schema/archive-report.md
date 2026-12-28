# Archive Report: analyte-schema (Story 2.3, Slice 1/2)

## Change Identity

- **Change**: `analyte-schema`
- **Archived to**: `openspec/changes/archive/2026-12-27-analyte-schema/`
- **Archived on**: 2026-12-27 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `cb3e9f7` (`feat(catalog): add analyte catalog schema, CRUD and hub card (Story 2.3)`)
- **Task completion gate**: `tasks.md` has 12 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (live Neon `dev` schema/RLS check + local gates; integration suites authored, execution blocked by missing Neon API env)

## Change Summary

Ship the `Analyte` catalog schema substrate (Story 2.3, slice 1/2):

- Prisma `enum AnalyteType { NUMERIC TEXT CALCULATION IMAGE DOCUMENT REFERENCED }` and `model Analyte` (`id` cuid2, bare `tenantId`, `code`, `name`, `description?`, `type`, `unit?`, `decimals` default 2, `defaultValue?`, `formula?`, `isActive` default true, timestamps; `@@unique([tenantId, code])`, `@@unique([id, tenantId])`, `@@index([tenantId])`, `@@map("analyte")`; `name` not unique).
- Migration `prisma/migrations/20261227120000_analyte/migration.sql`: enum + table + indexes, hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy on `current_setting('app.tenant_id', true)` for USING and WITH CHECK; LF; no seed data.
- Applied to Neon `dev` (`migrate deploy`; `migrate status` reports 7 migrations, schema up to date). Live inspection confirms `relrowsecurity=true`, `relforcerowsecurity=true`, policy with USING/WITH CHECK on `app.tenant_id`, and four `quimia_app` grants.
- Integration tests authored: `tests/integration/catalog/analyte-fixtures.ts`, `analyte-schema.test.ts`, `analyte-rls.test.ts`.
- Deferred out of Story 2.3: reference ranges (`vrLow`/`vrHigh`/`AnalyteRef`, Story 2.4), `Study` ↔ `Analyte` link, formula evaluation (Epic 7), seed data.

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `cb3e9f7`.

- **Verdict**: PASS.
- **Fresh gates in verify**: `npx prisma validate` 0; `npx prisma migrate status` 0 (up to date); live Neon check passed; migration static check passed (LF, 0 INSERT/COPY); `npx tsc --noEmit` 0; `npm run lint` 0; unit 17 files / 134 tests passed; `next build` 0; integration command fails at globalSetup with `Missing required env var NEON_API_KEY` (ENVIRONMENT).
- **CRITICAL issues**: none.
- **Full evidence**: `openspec/changes/archive/2026-12-27-analyte-schema/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`specs/analyte-catalog/spec.md` is a full spec with no ADDED/MODIFIED/REMOVED/RENAMED sections). `openspec/config.yaml`'s destructive-delta warning was not triggered.

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `analyte-catalog` | `openspec/specs/analyte-catalog/spec.md` | Created | 7 requirements / 17 scenarios | Canonical did not exist; full-spec delta copied mechanically. Source and destination SHA256 both `CE2D7EE72DD7B4F51FD82B5B42CEA7BDF76606DF5B31E1C1E64D22F9F59783A3`. |

Post-merge check: `openspec/specs/analyte-catalog/spec.md` has no `# Delta for` or `## ADDED/MODIFIED/REMOVED/RENAMED Requirements` markers.

## Archive Contents

- `proposal.md`: present
- `specs/analyte-catalog/spec.md`: present (delta preserved verbatim)
- `design.md`: present
- `tasks.md`: present — 12/12 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **W1 (ENVIRONMENT)**: Run `npm run test:integration -- tests/integration/catalog/analyte-schema.test.ts tests/integration/catalog/analyte-rls.test.ts tests/integration/catalog/analyte-crud.test.ts` in an environment with `NEON_API_KEY`, `NEON_PROJECT_ID`, and `NEON_PARENT_BRANCH_ID` to execute the authored integration suites.
- **S1**: Confirm the migration applies cleanly on a fresh branch off `NEON_PARENT_BRANCH_ID` in CI (the persistent `dev` branch already has it applied).

## SDD Cycle Complete

The change is archived. Implementation: complete (12/12 tasks, commit `cb3e9f7`). Verification: PASS (schema/migration live-verified on Neon `dev`; integration execution pending Neon API credentials, recorded transparently).

## Addendum — Follow-up Verification (2026-12-27/28)

- **W1 closed**: the three Story 2.3 integration suites (`analyte-schema`, `analyte-rls`, `analyte-crud`) executed against a real disposable Postgres database on Neon `dev` via a temporary `quimia_app`-granted role with `options=-c role=quimia_app`; fresh `prisma migrate deploy` applied all 7 migrations. Result: **3 files / 38 tests passed**. See `verify-report.md` Addendum.
- Fix: `analyte-schema.test.ts` last test now counts via `scoped()` as the app role (owner bypasses RLS) and is renamed accordingly.
- Disposable DB/role were dropped after the run.
