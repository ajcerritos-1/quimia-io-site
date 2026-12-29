# Archive Report: pdf-header-schema (Story 2.6, Slice 1/2)

## Change Identity

- **Change**: `pdf-header-schema`
- **Archived to**: `openspec/changes/archive/2026-12-29-pdf-header-schema/`
- **Archived on**: 2026-12-29 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `e43fb00` (`feat(catalog): add results PDF header schema and admin editor (Story 2.6)`)
- **Task completion gate**: `tasks.md` has 13 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (real-Postgres integration, `tsc`, `eslint`, `next build`, migration applied to dev DB)

## Change Summary

Ship the `PdfHeader` schema substrate for Story 2.6 (FR-11):

- Prisma model `PdfHeader` (`@@map("pdf_header")`): `id`, bare `tenantId @unique` (one header per tenant), `labName` required, nullable `address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, nullable logo columns `logoData Bytes?` (`BYTEA`), `logoMimeType`, `logoFileName`, `createdAt`, `updatedAt`.
- One migration `prisma/migrations/20261229150000_pdf_header/migration.sql`: `CREATE TABLE`, unique index `pdf_header_tenantId_key`, and hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app` + `ENABLE`/`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy (`USING` + `WITH CHECK` on `current_setting('app.tenant_id', true)`); no seed data; no existing table altered.
- Tests: `pdf-header-fixtures.ts` (tenant helper reuse + valid 1×1 PNG fixture + `insertPdfHeader`/`readPdfHeader`), integration `pdf-header-schema.test.ts` (11), `pdf-header-rls.test.ts` (6).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `e43fb00`.

- **Verdict**: PASS.
- **Gates**: `prisma validate`/`prisma generate` exit 0; integration RED 11/11 failed on missing relation before migration; dedicated GREEN run `2 files / 17 tests passed` (17.79s) on a fresh disposable Neon dev DB with all 10 migrations and the real `quimia_app` role; `npx prisma migrate deploy` applied `20261229150000_pdf_header` on the dev target DB and `prisma migrate status` reports `10 migrations found` / `Database schema is up to date!`; `npx vitest run` 25 files / 232 tests; `tsc --noEmit`, `npm run lint`, `npx next build` exit 0 (12/12 static pages; `/configuracion/plantilla-pdf` in route table).
- **Regression**: Story 2.5 Package CRUD integration (`package-crud.test.ts`) 1 file / 16 tests passed (111.98s).
- **Spec compliance**: 5 requirements / 13 scenarios (`pdf-header`), all executed PASS; mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect; one test-side fix (RLS CRUD test uses its own fresh tenant since `pdf_header.tenantId` is unique).
- **Full evidence**: `openspec/changes/archive/2026-12-29-pdf-header-schema/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`pdf-header` is a full new capability spec; 0 MODIFIED/REMOVED/RENAMED requirements on existing specs).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `pdf-header` | `openspec/specs/pdf-header/spec.md` | Created | 5 requirements / 13 scenarios | Canonical did not exist; full spec copied mechanically from the delta. Source and destination SHA256 both `1AEEDDD70E7F93395BC80D08E537A7E11609ABF0CFDAC22371BE5BCB37DAC8A6`. |

Post-merge check: `openspec/specs/` contains no leftover delta headers for `pdf-header`.

### Sources of truth updated

- `openspec/specs/pdf-header/spec.md` (new)
- `openspec/specs/catalog-administration/spec.md` and `openspec/specs/pdf-header-administration/spec.md` (updated/created by the sibling slice `configuracion-pdf-header` archive)

## Archive Contents

- `proposal.md`: present
- `specs/pdf-header/spec.md`: present (delta copy preserved)
- `design.md`: present
- `tasks.md`: present — 13/13 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1**: Logo bytes live in Postgres (Neon) because Phase 1 has no object storage configured; the 512 KB cap + PNG/JPEG/WebP magic-byte validation ship in slice 2. Revisit object storage only if larger assets are needed later.
- **S2**: Results PDF generation (`@react-pdf/renderer`) and FR-33 PDF preview remain Epic 7; slice 2 exports the shared layout/view-model contract for the admin preview and the future PDF template.

## SDD Cycle Complete

The change is archived. Implementation: complete (13/13 tasks, commit `e43fb00`). Verification: PASS across all gates including real-Postgres integration. Sibling slice `configuracion-pdf-header` is archived alongside it (2026-12-29); no active changes remain under `openspec/changes/` (only `archive/`).
