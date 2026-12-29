# Tasks: PDF Header Schema (Story 2.6, Slice 1/2)

Change: `pdf-header-schema` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: Prisma `PdfHeader` model + one migration + RLS/FORCE/grants +
real-Postgres integration tests. No admin actions, validation, preview UI,
route, hub card, audit writes, or seed data (slice 2/2).

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, field contract, affected areas, rollback).
- [x] 1.2 Write `specs/pdf-header/spec.md` (Given/When/Then, RFC 2119, RLS/AD-2/AD-3 implications).
- [x] 1.3 Write `design.md` and this `tasks.md`.

## Phase 2 — Integration tests first (RED)

- [x] 2.1 Create `tests/integration/catalog/pdf-header-fixtures.ts`:
      `asTenant`, `createTenant` reuse from `study-fixtures.ts`, `insertPdfHeader`,
      `PNG_BYTES` fixture, `readPdfHeader`.
- [x] 2.2 Create `pdf-header-schema.test.ts`: exact column contract/order,
      nullable split, defaults/timestamps, one row per tenant (`23505` on
      second row, other tenant allowed), PNG bytea round-trip, logo-less row
      valid, no `INSERT`/`COPY` in migration, fresh tenant has no row.
- [x] 2.3 Create `pdf-header-rls.test.ts`: ENABLE + FORCE + `tenant_isolation`
      policy, `quimia_app` grants, unscoped fail-closed, cross-tenant isolation,
      WITH CHECK rejects cross-tenant insert (`42501`), `quimia_app` full CRUD
      within tenant incl. `logoData` update.
- [x] 2.4 Run integration tests on fresh disposable DB/role with migration
      withheld and record RED (missing relation).

## Phase 3 — Schema + migration (GREEN)

- [x] 3.1 Add `PdfHeader` to `prisma/schema.prisma` (`@@map("pdf_header")`,
      `tenantId @unique`, `logoData Bytes?`, `logoMimeType`, `logoFileName`).
- [x] 3.2 Create `prisma/migrations/<ts>_pdf_header/migration.sql` with
      `CREATE TABLE`, unique index on `tenantId`, and hand-appended `GRANT`,
      `ENABLE`/`FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy. No seed.
- [x] 3.3 `npx prisma validate` + `npx prisma generate`; apply migration via
      `DIRECT_DATABASE_URL` on dev DB; confirm `npx prisma migrate status`.
- [x] 3.4 Run both integration test files on fresh disposable DB; confirm green.

## Phase 4 — Verification + archive

- [x] 4.1 Run `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
      `npx next build`; run targeted regression integration (slice 2 suite +
      prior Story 2.5 package regression).
- [x] 4.2 Write `verify-report.md` + `archive-report.md`; archive this change
      and create canonical `openspec/specs/pdf-header/spec.md`.
