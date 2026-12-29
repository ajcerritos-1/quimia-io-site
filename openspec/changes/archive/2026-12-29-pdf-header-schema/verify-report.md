# Verification Report: pdf-header-schema (Story 2.6, Slice 1/2)

## Verdict

**PASS** — `PdfHeader` (`pdf_header`) ships with the locked contract
(singleton per tenant, text fields, nullable logo bytea + metadata), one
migration with `ENABLE` + `FORCE` RLS + `tenant_isolation` policy + `quimia_app`
grants, no seed data, and real-Postgres integration tests. `prisma validate`/
`generate`, `migrate deploy` on the dev DB, `tsc --noEmit`, `eslint`, and
`next build` all pass.

## Metadata

| Field | Value |
|---|---|
| Change | `pdf-header-schema` (Story 2.6, slice 1/2 — schema, migration, RLS, integration tests) |
| Mode | Strict TDD (`vitest run`); integration RED→GREEN against real PostgreSQL |
| Repo / branch | `C:\QuimiaIO`, `dev` |
| Pre-change HEAD | `d52cadb` |
| Verification date | 2026-12-29 |

## Completeness

| Metric | Value |
|---|---|
| Tasks total | 13 |
| Tasks complete | 13 (`- [x]`) |
| Tasks remaining | 0 |
| Requirements (`pdf-header`) | 5 |
| Scenarios (`pdf-header`) | 13 |
| Scenarios executed PASS | 13 / 13 (real-DB integration + static checks) |

## Evidence (fresh runs)

| # | Command / Check | Exit / Result | Observed output |
|---|---|---|---|
| 1 | `npx prisma validate` / `npx prisma generate` | 0 | `The schema at prisma\schema.prisma is valid 🚀`; Prisma Client regenerated with `PdfHeader` (including `Bytes` logo field) |
| 2 | RED — `pdf-header-schema.test.ts` on fresh disposable DB with the `_pdf_header` migration withheld | 1 (expected) | `Tests 11 failed (11)`: `relation "public.pdf_header" does not exist` / `The table public.pdf_header does not exist` (Prisma `P2021`), `the _pdf_header migration exists: expected undefined to be defined` |
| 3 | GREEN — `pdf-header-schema.test.ts` (11) + `pdf-header-rls.test.ts` (6) on fresh disposable Neon dev DB/role (`prisma migrate deploy` applies 10 migrations, all runtime SQL via `quimia_app`) | 0 | `Test Files 2 passed (2)`, `Tests 17 passed (17)` (17.79s). First GREEN run was 16/17: the RLS CRUD test reused a tenant that already had a header row, hitting `pdf_header_tenantId_key`; test fixed to use a fresh tenant for its CRUD row → 17/17 |
| 4 | `npx prisma migrate deploy` (dev target via `DIRECT_DATABASE_URL`) | 0 | Applied `20261229150000_pdf_header/migration.sql`; `npx prisma migrate status` → `10 migrations found`, `Database schema is up to date!` |
| 5 | `npx vitest run` (full unit suite, after slice 2) | 0 | `Test Files 25 passed (25)`, `Tests 232 passed (232)` (Story 2.5 baseline 21 files / 213 tests + 19 new PDF-header pure tests) |
| 6 | `npx tsc --noEmit` | 0 | No diagnostics |
| 7 | `npm run lint` (`eslint`) | 0 | Clean: no errors/warnings |
| 8 | `npx next build` (dummy env) | 0 | Compiled successfully, 12/12 static pages; route table includes `ƒ /configuracion/plantilla-pdf` |
| 9 | Regression integration — Story 2.5 Package suites (`package-crud.test.ts`) on fresh disposable DB | 0 | `Test Files 1 passed (1)`, `Tests 16 passed (16)` (see `configuracion-pdf-header` verify report) |
| 10 | Static checks | pass | 0 bare `prisma.pdfHeader` in `src/`; migration contains no `INSERT INTO`/`COPY`; no existing table altered |

> Integration harness note: Neon API branch credentials are absent locally, so a disposable database + temporary login role granted `quimia_app` was created on Neon `dev` (`options=-c role=quimia_app`), migrations were applied fresh with `prisma migrate deploy` by the owner URL, and all temporary databases/roles were dropped afterwards.

## Requirement → Scenario → Test Map

### `pdf-header` (5 requirements, 13 scenarios)

| Requirement | Scenario | Covering test | Result |
|---|---|---|---|
| R1 Locked field contract | All columns match the locked schema | `pdf-header-schema > pdf_header has exactly the 13 locked columns, in contract order`, `only address, phone, legalCaptions, responsible fields, and logo columns are nullable`, `logoData is stored as bytea` | PASS |
| R1 | Logo bytes round-trip exactly | `PNG logo bytes and metadata round-trip exactly` (Buffer.compare === 0, MIME + filename); `creates a cuid2 id and round-trips Bytes through the scoped() Prisma wrapper` | PASS |
| R1 | Header without a logo is valid | `a header with only id, tenantId and labName is valid and leaves optional columns NULL` | PASS |
| R1 | Defaults apply on create | `createdAt and updatedAt are populated on insert` | PASS |
| R2 One header per tenant | Second row for the same tenant is rejected | `a second row for the same tenant is rejected with 23505 and keeps the original` | PASS |
| R2 | Different tenants each have their own header | `different tenants each have their own header` | PASS |
| R3 RLS on PdfHeader | Migration enables FORCE RLS and tenant_isolation policy | `pdf-header-rls > has ENABLE + FORCE RLS and a tenant_isolation policy reading app.tenant_id`; `quimia_app has SELECT/INSERT/UPDATE/DELETE grants on pdf_header` | PASS |
| R3 | Unscoped app-role query is fail-closed | `an unscoped app-role SELECT is fail-closed` | PASS |
| R3 | Cross-tenant isolation holds | `tenant A's scoped session never sees tenant B's row` | PASS |
| R3 | WITH CHECK rejects a cross-tenant insert | `tenant A's scoped session cannot insert a tenant-B row (WITH CHECK 42501)` | PASS |
| R3 | quimia_app has full CRUD within its tenant | `quimia_app has full CRUD within its tenant including updating logoData`; no bare `prisma.pdfHeader` under `src/` | PASS |
| R4 Real-Postgres integration evidence | Mocked Prisma client is not accepted as RLS evidence | All 17 integration assertions run against real Postgres with no Prisma mocks (`fileParallelism: false`) | PASS |
| R5 No seed data | Migration contains no data statements | `the _pdf_header migration contains no INSERT or COPY statements`, `a fresh tenant starts with no pdf_header row through the scoped app role`; static grep confirms no `INSERT INTO`/`COPY` | PASS |

## Correctness (Static Evidence)

| Area | Status | Notes |
|---|---|---|
| Prisma model | ✅ | `PdfHeader` mapped to `pdf_header`: 13 columns in contract order, `tenantId @unique`, `labName` required, 8 nullable data columns (`address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, `logoData Bytes?`, `logoMimeType`, `logoFileName`), timestamps. |
| Migration | ✅ | `prisma/migrations/20261229150000_pdf_header/migration.sql`: `CREATE TABLE`, unique index `pdf_header_tenantId_key`, hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy (`USING` + `WITH CHECK`); no seed statements; no existing table altered. |
| RLS/tenancy | ✅ | `quimia_app` full CRUD proven within tenant incl. `logoData`; unscoped reads fail closed; `FORCE RLS` subjects the owner too; cross-tenant insert rejected `42501`. |
| Bytea handling | ✅ | Exact bytes verified via raw pg and through `scoped()` Prisma `Bytes` client; no text/base64 conversion in the DB. |

## TDD Compliance (Strict TDD mode)

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | ✅ | Integration tests authored first; RED run with the migration withheld produced 11/11 failures on missing `public.pdf_header` relation/migration; GREEN after adding schema + migration. |
| All tasks have tests | ✅ | Columns/defaults/uniqueness/bytea/no-seed → `pdf-header-schema`; RLS/grants/CRUD → `pdf-header-rls`. |
| RED confirmed | ✅ | `relation "public.pdf_header" does not exist` / `The table public.pdf_header does not exist` (P2021) before migration; `_pdf_header migration exists` failed as expected. |
| GREEN confirmed | ✅ | 17/17 integration (2 files); unit 232/232; `tsc`, `eslint`, `next build` green. |
| Safety net | ✅ | Story 2.5 Package integration regression (`package-crud.test.ts` 16/16) still passes; no existing table touched. |

## Issues Found

### CRITICAL
None.

### WARNING
None (one test-side fix: the RLS CRUD test now uses its own fresh tenant because `pdf_header` is unique per tenant; the earlier shared tenant already had a row from the fail-closed test).

### SUGGESTION
- S1 — Logo bytes live in `pdf_header` (Neon/Postgres) because Phase 1 has no object storage configured; the 512 KB cap + PNG/JPEG/WebP magic-byte validation ship in slice 2. If a future logo needs larger assets, revisit object storage (architecture open question).
- S2 — Header generation engine (`@react-pdf/renderer`) remains Epic 7; slice 2 exports the shared layout/view-model contract for the preview and future PDF template.

## Skipped Dimensions

- Formal line/branch coverage: no coverage provider installed (`coverage_threshold: 0`).
- Full integration suite: intentionally not run (slow/transient Neon connectivity); all PDF-header and Package catalog suites were run targeted.

## Final Verdict

**PASS** — Slice 1 satisfies all 5 `pdf-header` requirements (13/13 scenarios executed). Ready to archive.
