# Archive Report: package-schema (Story 2.5, Slice 1/2)

## Change Identity

- **Change**: `package-schema`
- **Archived to**: `openspec/changes/archive/2026-12-29-package-schema/`
- **Archived on**: 2026-12-29 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `6906d1d` (`feat(catalog): add package/profile catalog schema and admin CRUD (Story 2.5)`)
- **Task completion gate**: `tasks.md` has 15 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (real-Postgres integration, `tsc`, `eslint`, `next build`, migration applied to dev DB)

## Change Summary

Ship the `Package`/`PackageStudy` schema substrate for Story 2.5 (FR-8):

- Prisma model `Package` (`@@map("package")`): `id`, bare `tenantId`, `code`, `name`, `patientConditions?`, `processDays Int @default(1)`, `price Decimal @db.Decimal(10,2)`, `isActive Boolean @default(true)`, `createdAt`, `updatedAt`; `@@unique([tenantId, code])` (AD-8), `@@unique([id, tenantId])` (composite FK target), `@@index([tenantId])`, `studies PackageStudy[]`.
- Explicit join model `PackageStudy` (`@@map("package_study")`): `id`, `tenantId`, `packageId`, `studyId`, `@@unique([packageId, studyId])`, `@@index([tenantId])`; composite FKs `(packageId, tenantId) -> package(id, tenantId)` (`package_study_package_fkey`) and `(studyId, tenantId) -> study(id, tenantId)` (`package_study_study_fkey`), both `onDelete: Restrict` (ADR-3/ADR-6).
- `Study.packages PackageStudy[]` relation-only back-reference — no column or constraint change on `study`.
- One migration `prisma/migrations/20261229100000_package/migration.sql`: DDL, indexes/unique keys, composite FKs, and hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app` + `ENABLE`/`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy for both tables; no seed data.
- Tests: `package-fixtures.ts` (tenant/study/package/link helpers reusing `study-fixtures.ts`); integration `package-schema.test.ts` (12), `package-fk.test.ts` (7), `package-m2m.test.ts` (2), `package-rls.test.ts` (6).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `6906d1d`.

- **Verdict**: PASS.
- **Gates**: `prisma validate`/`prisma generate` exit 0; integration RED 12/12 failed on missing relation before migration; dedicated GREEN run `4 files / 27 tests passed` (47.85s) on a fresh disposable Neon dev DB with all 9 migrations and the real `quimia_app` role; `npx prisma migrate deploy` applied `20261229100000_package` on the dev target DB and `prisma migrate status` reports `9 migrations found` / `Database schema is up to date!`; `npx vitest run` 21 files / 213 tests; `tsc --noEmit`, `npm run lint`, `npx next build` exit 0 (11/11 static pages; `/configuracion/paquetes` in route table).
- **Regression**: Story 2.2 Study integration suites (`study-schema`, `study-fk`, `study-m2m`, `study-rls`, `study-crud`) 5 files / 47 tests passed.
- **Spec compliance**: 7 requirements / 20 scenarios (`package-catalog`), all executed PASS; mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect; one test-side fix (RLS test uses one transaction per rejected WITH CHECK attempt).
- **Full evidence**: `openspec/changes/archive/2026-12-29-package-schema/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`package-catalog` is a full new capability spec; 0 MODIFIED/REMOVED/RENAMED requirements on existing specs).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `package-catalog` | `openspec/specs/package-catalog/spec.md` | Created | 7 requirements / 20 scenarios | Canonical did not exist; full spec copied mechanically from the delta. Source and destination SHA256 both `4D5A964AE142AE62890852A0230FC8BBE8330E9088796DB1345195B74F7C0F53`. |

Post-merge check: `openspec/specs/` contains no leftover delta headers for `package-catalog`.

### Sources of truth updated

- `openspec/specs/package-catalog/spec.md` (new)
- `openspec/specs/catalog-administration/spec.md` and `openspec/specs/package-administration/spec.md` (updated/created by the sibling slice `configuracion-package-crud` archive)

## Archive Contents

- `proposal.md`: present
- `specs/package-catalog/spec.md`: present (delta copy preserved)
- `design.md`: present
- `tasks.md`: present — 15/15 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1**: The "at least two distinct studies" rule is enforced in slice 2's shared schema/actions (not a DB trigger); the DB enforces FK integrity and duplicate-link uniqueness.
- **S2**: Package tax semantics are not modelled in Phase 1 (not in maestro §9.3/Story 2.5 AC); Epic 6/owner decision when packages are sold.

## SDD Cycle Complete

The change is archived. Implementation: complete (15/15 tasks, commit `6906d1d`). Verification: PASS across all gates including real-Postgres integration. Sibling slice `configuracion-package-crud` is archived alongside it (2026-12-29); no active changes remain under `openspec/changes/` (only `archive/`).
