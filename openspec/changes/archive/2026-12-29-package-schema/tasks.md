# Tasks: Package/Profile Catalog Schema (Story 2.5, Slice 1/2)

Change: `package-schema` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: Prisma schema + one migration + composite FKs + RLS/FORCE/grants +
real-Postgres integration tests. No admin actions, Zod schemas, registry, UI,
route, hub card, audit writes, or seed data (slice 2/2).

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, field contract, affected areas, rollback).
- [x] 1.2 Write `specs/package-catalog/spec.md` (Given/When/Then, RFC 2119, RLS/AD-2/AD-3 implications).
- [x] 1.3 Write `design.md` (decisions traced to AD-2/AD-3/AD-4/AD-8/AD-21, ADR-3/ADR-6) and this `tasks.md`.

## Phase 2 — Integration tests first (RED)

- [x] 2.1 Create `tests/integration/catalog/package-fixtures.ts`:
      `asTenant`, `createTenant`, `seedCatalogs`/`insertStudy` reuse from
      `study-fixtures.ts`, `insertPackage`, `linkStudy`, `packageStudyIds`.
- [x] 2.2 Create `package-schema.test.ts`: exact column contract/order,
      nullable split (`patientConditions` only), defaults (`processDays=1`,
      `isActive=true`), `Decimal(10,2)` round-trip, per-tenant `code`
      uniqueness (`23505`) and cross-tenant same-code allowed, duplicate name
      allowed, explicit `package_study` table (no implicit
      `_PackageToStudy`), no `INSERT`/`COPY` in migration, zero rows for a
      fresh tenant.
- [x] 2.3 Create `package-fk.test.ts`: FK resolution through join to `Study`,
      missing study `23503`, cross-tenant study link `23503`, deleting a
      package with links `23001`, deleting a study linked from a package
      `23001`, deactivated study remains linkable.
- [x] 2.4 Create `package-m2m.test.ts`: two distinct studies yield exactly two
      rows; duplicate `(packageId, studyId)` rejected `23505`.
- [x] 2.5 Create `package-rls.test.ts`: ENABLE + FORCE + `tenant_isolation`
      policy on both tables, `quimia_app` grants, unscoped fail-closed,
      cross-tenant isolation, WITH CHECK rejects cross-tenant insert for both
      tables, `quimia_app` full CRUD within tenant.
- [x] 2.6 Run integration tests against a fresh disposable DB/role and record
      RED (missing table/relation) before adding the migration.

## Phase 3 — Schema + migration (GREEN)

- [x] 3.1 Add `Package`, `PackageStudy`, and `Study.packages` back-relation to
      `prisma/schema.prisma` with composite FKs `onDelete: Restrict`, indexes,
      and per-tenant unique code.
- [x] 3.2 Create `prisma/migrations/<ts>_package/migration.sql` with
      `CREATE TABLE` for both tables, indexes/unique keys, composite FKs, and
      hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE` + `ENABLE`/`FORCE
      ROW LEVEL SECURITY` + `CREATE POLICY tenant_isolation` for both tables.
      No seed data.
- [x] 3.3 Run `npx prisma validate` and `npx prisma generate`; apply the
      migration via `DIRECT_DATABASE_URL` on the dev DB (owner role) and
      confirm `npx prisma migrate status` is up to date.
- [x] 3.4 Run the four new integration test files on a fresh disposable DB and
      confirm all green.

## Phase 4 — Verification + archive

- [x] 4.1 Run `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
      `npx next build`; run Story 2.2/2.3/2.4 catalog regression integration
      tests targeted.
- [x] 4.2 Write `verify-report.md` + `archive-report.md`; archive this change
      and create canonical `openspec/specs/package-catalog/spec.md`.
