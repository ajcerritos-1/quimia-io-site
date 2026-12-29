# Design: Package/Profile Catalog Schema (Story 2.5, Slice 1/2)

> Technical design for `Package`, `PackageStudy`, and the relation-only
> `Study.packages` back-reference. Schema + one migration + integration tests
> only — no admin actions, UI, registry, or audit writes (slice 2/2
> `configuracion-package-crud`). Every structural decision traces to a bound AD
> in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Add one tenant-owned header table (`package`) plus one explicit tenant-scoped
join table (`package_study`). `Package` mirrors the `Study` money/lifecycle
shape from Story 2.2 (`Decimal(10,2)` MXN price, `processDays` default 1,
`isActive` default true, `@@unique([tenantId, code])` per AD-8).
`PackageStudy` references `Package` and `Study` through composite FKs
`(fk, tenantId) -> (id, tenantId)` with `onDelete: Restrict` (ADR-3, ADR-6),
because PostgreSQL referential-integrity checks bypass RLS. One owner-role
migration carries DDL, indexes, FKs, and hand-appended `GRANT` + `ENABLE`/
`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy for both new tables.
All runtime access in slice 2/2 goes through `src/shared/db`
`scoped()`/`transaction()` (AD-3); the wrapper needs no change.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Package header fields | `code`, `name`, `patientConditions?`, `processDays @default(1)`, `price Decimal(10,2)`, `isActive`, timestamps | separate `description` + `name`; tax flag; open-ended fields | Matches maestro §9.3 (clave, descripción, condiciones del paciente, días de proceso, estudios incluidos, precio del paquete) and Story 2.5 AC; `name` carries the display description; `tax` not specified for packages and stays an Epic 6 pricing decision |
| Code uniqueness | `@@unique([tenantId, code])`; `name` not unique | global unique code | AD-8 per-tenant uniqueness; mirrors `Study` |
| Join modeling | Explicit `PackageStudy` (`@@map("package_study")`) with `id`, `tenantId`, `packageId`, `studyId`, `@@unique([packageId, studyId])`, `@@index([tenantId])` | Prisma implicit M2M | Implicit join has no `tenantId` and cannot carry RLS (AD-2/AD-3); mirrors `StudyContainer` (AD-21 pattern) |
| Join FKs | Composite `(packageId, tenantId) -> package(id, tenantId)` and `(studyId, tenantId) -> study(id, tenantId)`, both `onDelete: Restrict`, named `package_study_package_fkey` / `package_study_study_fkey` | single-column FKs | PostgreSQL RI bypasses RLS (ADR-3); `Restrict` keeps history and blocks hard delete (ADR-6) |
| Package composite target | `@@unique([id, tenantId])` on `Package` | none | Required composite FK target (index-only, no column) |
| Minimum studies rule | App-layer (slice 2/2): at least 2 distinct studies per package | DB CHECK / trigger counting rows | A DB constraint cannot count rows across a join table without triggers; mirrors the StudyContainer "at least one container" app rule; documented in slice 2/2 spec |
| Price representation | `Decimal @db.Decimal(10,2)`; slice 2 serializes with `toFixed(2)` out and validated decimal string in | float/int cents | Exact MXN money (NFR-9); mirrors `Study.price` |
| Lifecycle | `isActive Boolean @default(true)`, deactivate-not-delete | hard delete packages | ADR-6; mirrors Study; FK `Restrict` keeps links on deactivate |
| RLS posture | `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy on `current_setting('app.tenant_id', true)`, full CRUD `GRANT` to `quimia_app` on both new tables | RLS disabled/owner bypass | AD-2/AD-3; copies the `study` migration block verbatim; join rows are deleted+recreated by app role so DELETE grant is required |
| `Study` schema change | Only `packages PackageStudy[]` relation back-reference | adding package fields on `Study` | No column/constraint change on `study`; Story 2.2 contract unchanged |
| Seed data | None; migration contains no INSERT/COPY | demo packages | 2.1 contract; every lab configures its own catalog |

## Interfaces / Contracts

```prisma
model Package {
  id                String         @id @default(cuid(2))
  tenantId          String
  code              String
  name              String
  patientConditions String?
  processDays       Int            @default(1)
  price             Decimal        @db.Decimal(10, 2)
  isActive          Boolean        @default(true)
  createdAt         DateTime       @default(now())
  updatedAt         DateTime       @updatedAt

  studies PackageStudy[]

  @@unique([tenantId, code])
  @@unique([id, tenantId])
  @@index([tenantId])
  @@map("package")
}

model PackageStudy {
  id        String  @id @default(cuid(2))
  tenantId  String
  packageId String
  studyId   String

  package Package @relation(fields: [packageId, tenantId], references: [id, tenantId], onDelete: Restrict, map: "package_study_package_fkey")
  study   Study   @relation(fields: [studyId, tenantId], references: [id, tenantId], onDelete: Restrict, map: "package_study_study_fkey")

  @@unique([packageId, studyId])
  @@index([tenantId])
  @@map("package_study")
}

model Study {
  // ...existing fields unchanged...
  packages PackageStudy[]
}
```

Migration (`prisma/migrations/<ts>_package/migration.sql`): `CREATE TABLE
"package"`, `CREATE TABLE "package_study"`, indexes/unique keys
(`package_tenantId_idx`, `package_tenantId_code_key`, `package_id_tenantId_key`,
`package_study_tenantId_idx`, `package_study_packageId_studyId_key`), both
composite FKs, then the hand-appended RLS/GRANT block for both tables:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON "package" TO quimia_app;
ALTER TABLE "package" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "package" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "package"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
-- same block for package_study
```

## Data Flow

```
Slice 2/2 admin action (transaction)
  ├─ authorize (requireCatalogAdmin entity "Package")
  ├─ create/update Package + replace PackageStudy links (deduped, >=2)
  └─ writeAuditLog PACKAGE_* in same transaction (AD-4/AD-10)

Epic 6 Orders
  └─ read Package + PackageStudy→Study links (scoped) to sell as one line item
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add `Package`, `PackageStudy`, `Study.packages` |
| `prisma/migrations/<ts>_package/migration.sql` | Create | DDL + indexes + FKs + RLS/GRANT block |
| `tests/integration/catalog/package-fixtures.ts` | Create | Tenant/study/package/link fixtures for integration + e2e |
| `tests/integration/catalog/package-schema.test.ts` | Create | Columns, defaults, Decimal, uniqueness, no implicit join, no seed |
| `tests/integration/catalog/package-fk.test.ts` | Create | FK resolution, missing/cross-tenant 23503, `ON DELETE RESTRICT` 23001, inactive study linkable |
| `tests/integration/catalog/package-m2m.test.ts` | Create | Two links, duplicate 23505 |
| `tests/integration/catalog/package-rls.test.ts` | Create | ENABLE/FORCE, policy, fail-closed, isolation, WITH CHECK, `quimia_app` CRUD |

## Testing Strategy (strict TDD: RED first)

- Author integration tests before the migration exists so they fail on missing
  relations/tables, then add the schema + migration and run against a fresh
  disposable database with all migrations applied via `prisma migrate deploy`
  (real `quimia_app` role, `fileParallelism: false`). No Prisma mocks.
- Unit/e2e are N/A in this slice (no logic or UI).

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy `study` migration block |
| Cross-tenant link leak | Med | Composite FKs + integration tests through scoped app-role and owner |
| `package` quoted identifier | Low | Always quote `"package"` in SQL/migrations; Prisma handles model mapping |
| Migration drift | Med | Hand-check DDL against `prisma migrate diff` output shape and verify with Prisma client round-trip in schema tests |
| Scope creep into CRUD/UI | Med | Explicit non-goals in proposal/spec |

## Rollback Plan

Greenfield tables with no consumers: `git revert` the slice and, on a shared
database, `DROP TABLE "package_study"` then `DROP TABLE "package"` as owner. No
enums, no existing table columns change. Disposable test databases are dropped
by the harness.
