# Tasks: Analyte Catalog Schema (Story 2.3, Slice 1/2)

Change: `analyte-schema` Â· Delivery strategy: auto-chain Â· Test runner: `vitest run`

Scope: Prisma schema + one migration + integration tests only. No UI, actions,
route, registry, audit writes, reference ranges, or seed data.

## Phase 1 â€” OpenSpec artifacts

- [x] 1.1 Write `proposal.md` with scope, field contract, affected areas, rollback.
- [x] 1.2 Write `specs/analyte-catalog/spec.md` (Given/When/Then, RFC 2119, RLS/AD-2/AD-3 implications).
- [x] 1.3 Write `design.md` (decisions traced to AD-2/AD-3/ADR-3/ADR-8) and this `tasks.md`.

## Phase 2 â€” Tests first (RED)

- [x] 2.1 Create `tests/integration/catalog/analyte-schema.test.ts`: exact column
      contract/order, required/nullable split, defaults (`decimals` 2,
      `isActive` true), all six `AnalyteType` values + invalid enum rejected,
      per-tenant `(tenantId, code)` uniqueness + same code across tenants,
      duplicate `name` allowed, cuid2 ids via `scoped()`, migration contains no
      INSERT/COPY.
- [x] 2.2 Create `tests/integration/catalog/analyte-rls.test.ts`: ENABLE + FORCE
      RLS, `tenant_isolation` policy, unscoped `quimia_app` read fail-closed,
      cross-tenant isolation, WITH CHECK rejects foreign-tenant insert,
      `quimia_app` full CRUD within tenant.

## Phase 3 â€” Schema + migration (GREEN)

- [x] 3.1 Add `AnalyteType` enum and `Analyte` model to `prisma/schema.prisma`.
- [x] 3.2 Create `prisma/migrations/<ts>_analyte/migration.sql` with
      `CREATE TYPE`, `CREATE TABLE`, unique/indexes, and hand-appended
      `GRANT SELECT, INSERT, UPDATE, DELETE` + `ENABLE/FORCE ROW LEVEL SECURITY`
      + `CREATE POLICY tenant_isolation` on `analyte`.
- [x] 3.3 Run `npx prisma generate` and apply the migration with
      `npx prisma migrate deploy` using `DIRECT_DATABASE_URL`; confirm
      `npx prisma migrate status` reports schema up to date.
- [x] 3.4 Verify the migration against Neon `dev` (table + RLS/GRANT) and run
      unit tests (`vitest run`) green.

## Phase 4 â€” Verification

- [x] 4.1 `tsc --noEmit`, `npm run lint`, `npm test` green.
- [x] 4.2 If ephemeral-branch env vars are available, run the new integration
      tests; otherwise record the environment gap in `verify-report.md`.
- [x] 4.3 Write `verify-report.md` + `archive-report.md` and archive this change.
