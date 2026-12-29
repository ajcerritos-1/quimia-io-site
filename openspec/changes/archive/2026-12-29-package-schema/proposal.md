# Proposal: Package/Profile Catalog Schema (Story 2.5, Slice 1/2)

> Change `package-schema` — schema, migration, RLS, composite FKs, and the
> explicit `Package` ↔ `Study` join only. The admin CRUD surface ships
> separately as `configuracion-package-crud` (slice 2/2), mirroring Stories
> 2.2/2.3/2.4.

## Intent

Story 2.5 (FR-8) requires admins to bundle existing studies into a named
package/profile sold at its own price, with its own patient preconditions and
processing days, so common study combinations can be sold as one line item in
Orders (Epic 6). Nothing in the schema models that bundle today. This slice
adds the `Package` model, the explicit tenant-scoped `PackageStudy` join onto
the shipped `Study` model, one owner-role migration with RLS/FORCE and grants,
and real-Postgres integration tests. `Study` rows are already tenant-owned with
`@@unique([id, tenantId])`, so the composite FK target exists.

## Scope

### In Scope

- `Package` model in `prisma/schema.prisma`: `id`, bare `tenantId`, `code`,
  `name`, `patientConditions?`, `processDays` (default 1), `price`
  `Decimal(10,2)`, `isActive` (default true), timestamps; `@@map("package")`,
  `@@index([tenantId])`, `@@unique([tenantId, code])`, `@@unique([id, tenantId])`,
  and `studies PackageStudy[]`.
- Explicit `PackageStudy` join (`@@map("package_study")`): `id`, `tenantId`,
  `packageId`, `studyId`, composite FKs `(packageId, tenantId) -> Package(id, tenantId)`
  and `(studyId, tenantId) -> Study(id, tenantId)` both `onDelete: Restrict`
  (`package_study_package_fkey`, `package_study_study_fkey`),
  `@@unique([packageId, studyId])`, `@@index([tenantId])`.
- `Study.packages PackageStudy[]` relation-only back-reference (no column
  change on `study`).
- ONE migration `prisma/migrations/<ts>_package/migration.sql`: DDL, indexes,
  FKs, and hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`
  + `ENABLE`/`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy for both
  new tables. No seed data.
- Integration fixtures + tests against a real Postgres database:
  `package-schema.test.ts`, `package-fk.test.ts`, `package-m2m.test.ts`,
  `package-rls.test.ts`.

### Out of Scope

- Admin CRUD actions, Zod schemas, registry, UI, route, hub card, audit writes
  — slice 2/2 (`configuracion-package-crud`).
- Orders/line items, package pricing logic, discounts, tax semantics (Epic 6).
- Changing `Study` columns or existing Study CRUD behavior.
- Altitude/PDF header customization (Story 2.6), seed data.

## Capabilities

### New Capabilities

- `package-catalog`: the `Package` model (`code`, `name`, `patientConditions?`,
  `processDays`, `price Decimal(10,2)`, `isActive`, timestamps), explicit
  tenant-scoped `PackageStudy` M2M onto `Study`, composite tenant FKs,
  per-tenant `code` uniqueness, RLS/FORCE/grants, and no-seed rule.

### Modified Capabilities

None (the `study` table gains only a relation back-reference, no column or
constraint change).

## Approach

Mirror `study-schema` (Story 2.2, slice 1/2). `Package` mirrors the `Study`
money/lifecycle pattern (`Decimal(10,2)` MXN price, `processDays` default 1,
`isActive` deactivate-not-delete, `@@unique([tenantId, code])` per AD-8).
`PackageStudy` is an explicit model with its own `tenantId` so it can carry
RLS (AD-2/AD-3) and composite tenant FKs (ADR-3) — Prisma's implicit M2M join
has no tenant column. Both FKs use `onDelete: Restrict` (ADR-6): a package
cannot be deleted while it has links, and a study referenced by a package
cannot be hard-deleted. All runtime access flows through `src/shared/db`
`scoped()`/`transaction()` (AD-3); the wrapper needs no change. Application
layer (slice 2/2) requires at least two distinct studies per package; that is
an app rule, not a DB constraint.

## Affected Areas

| Area | Impact |
|---|---|
| `prisma/schema.prisma` | Modified — add `Package`, `PackageStudy`, `Study.packages` |
| `prisma/migrations/<ts>_package/migration.sql` | New — DDL + indexes + FKs + RLS/GRANT for both new tables |
| `tests/integration/catalog/package-fixtures.ts` + `package-{schema,fk,m2m,rls}.test.ts` | New — real-DB evidence |
| `openspec/specs/package-catalog/spec.md` | Canonical after archive |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy the `study` migration block verbatim |
| Cross-tenant `PackageStudy` link | Med | Composite FKs on both join relations + integration tests through a scoped session and owner role |
| Implicit M2M join has no `tenantId` | Low if caught | Explicit `PackageStudy` model with `tenantId`, RLS, and composite FKs (AD-21 pattern) |
| `package` identifier clashes with SQL | Low | Quoted `"package"` everywhere; confirmed valid PostgreSQL identifier |
| Hard-delete of a study used by a package | Low | `onDelete: Restrict` on `studyId`; integration test proves `23001` |

## Rollback Plan

Greenfield tables with no consumers yet: `git revert` the slice and, on a
shared DB, drop `package_study` then `package` and the two enums-free tables as
owner (no enums added); delete the disposable test database. No existing table
columns change.

## Dependencies

- Story 2.2 `study` table + `study_container` migration applied (`Study` has
  `@@unique([id, tenantId])`).
- Owner-role `DIRECT_DATABASE_URL` for the migration; real-Postgres
  integration harness (disposable DB + temp `quimia_app`-granted role when Neon
  API branch creds are absent).

## Success Criteria

- [ ] `Package` and `PackageStudy` exist with the locked contract; `Study`
      carries only the `packages` back-relation.
- [ ] Composite FKs block cross-tenant links; `onDelete: Restrict` prevents
      hard-deletes of referenced packages/studies.
- [ ] RLS ENABLE+FORCE, `tenant_isolation` policy, `quimia_app` CRUD proven on
      real Postgres; no seed data in the migration.
- [ ] `prisma migrate deploy` applies cleanly on a fresh database; unit +
      integration tests, `tsc`, `eslint`, `next build` green.
