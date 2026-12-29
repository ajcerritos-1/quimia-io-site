# Package Catalog Specification

## Purpose

Schema substrate for `Package` (Story 2.5, FR-8) — the lab's bundle of existing
`Study` rows sold at its own package price with its own patient preconditions
and processing days — and for the explicit `Package` ↔ `Study` many-to-many
join (`PackageStudy`). This capability ships models, one migration, RLS/FORCE,
composite tenant FKs, and integration tests only: no admin actions, UI, route,
registry wiring, audit writes, or seed data (those ship in the sibling slice
`configuracion-package-crud`). Traces to: BMad Story 2.5 ACs; FR-8; AD-2,
AD-3, AD-4, AD-6, AD-8, AD-21; ADR-3; ADR-6; NFR-9.

## Requirements

### Requirement: Package Model Follows The Locked Field Contract

The system MUST define model `Package` with: `id String @id @default(cuid(2))`;
bare `tenantId String` (no FK relation to `Tenant` — `AuditLog` precedent,
AD-2/AD-3); `code String`; `name String`; `patientConditions String?`;
`processDays Int @default(1)`; `price Decimal @db.Decimal(10,2)`;
`isActive Boolean @default(true)`; `createdAt DateTime @default(now())`;
`updatedAt DateTime @updatedAt`. The model MUST declare `@@map("package")`,
`@@index([tenantId])`, `@@unique([tenantId, code])`, `@@unique([id, tenantId])`
(composite FK target, index only), and a `studies PackageStudy[]` relation.
`code`, `name`, and `price` MUST be required; `patientConditions` MUST be
nullable; `processDays` MUST default to 1 and `isActive` to true. `name` MUST
NOT be unique. No `altitude`, tax, or per-study pricing column is added here.

#### Scenario: All columns match the locked schema

- GIVEN the migration for this change is applied
- WHEN the `package` table is inspected
- THEN it has exactly `id`, `tenantId`, `code`, `name`, `patientConditions`, `processDays`, `price`, `isActive`, `createdAt`, `updatedAt` in contract order
- AND `patientConditions` is the only nullable data column

#### Scenario: Defaults apply on create

- GIVEN a `Package` created with only `id`, `tenantId`, `code`, `name`, and `price`
- WHEN the row is read back
- THEN `processDays` is 1, `patientConditions` is NULL, and `isActive` is true

#### Scenario: Duplicate name is allowed

- GIVEN tenant A has a `Package` named "PERFIL LIPIDICO"
- WHEN tenant A creates another `Package` with the same `name` and a different `code`
- THEN the row is created — `name` carries no uniqueness constraint

#### Scenario: Decimal(10,2) round-trips a price

- GIVEN a `Package` created with `price` `1234.56`
- WHEN the row is read back
- THEN `price` equals `1234.56` with two-decimal `Decimal(10,2)` fidelity (NFR-9, MXN)

### Requirement: Package Code Uniqueness Is Per Tenant (AD-8)

The system MUST enforce `@@unique([tenantId, code])` on `Package`: `code` MUST
be unique within a tenant and MUST NOT be globally unique. The same `code` MAY
exist in different tenants. `name` MUST NOT be constrained unique.

#### Scenario: Duplicate code within a tenant is rejected

- GIVEN tenant A has a `Package` with `code` "PKG-LIP"
- WHEN tenant A inserts another `Package` with `code` "PKG-LIP"
- THEN the insert fails with a uniqueness violation (`23505`)

#### Scenario: Same code across tenants is allowed

- GIVEN tenant A has a `Package` with `code` "PKG-LIP"
- WHEN tenant B inserts a `Package` with `code` "PKG-LIP"
- THEN tenant B's row is created — uniqueness is per tenant (AD-8)

### Requirement: Package Study Is An Explicit Tenant-Scoped Many-To-Many (AD-21 Pattern)

The `Package` ↔ `Study` relation MUST be an explicit join model `PackageStudy`
(`@@map("package_study")`), NOT Prisma's implicit many-to-many. `PackageStudy`
MUST own `id String @id @default(cuid(2))`, `tenantId String`, `packageId String`,
`studyId String`, `@@unique([packageId, studyId])`, and `@@index([tenantId])`.
A Prisma implicit join table has no `tenantId` column and therefore cannot
carry RLS; the explicit model is required so join rows are tenant-scoped and
RLS-protectable (AD-2/AD-3). Each distinct study MUST be linked at most once per
package. Linking a package in one tenant to a study in another tenant MUST be
structurally impossible via composite tenant-scoped foreign keys:
`(packageId, tenantId) → package(id, tenantId)` named
`package_study_package_fkey` and `(studyId, tenantId) → study(id, tenantId)`
named `package_study_study_fkey`, both `ON DELETE RESTRICT ON UPDATE CASCADE`.
RLS MUST NOT be relied on for cross-tenant integrity: PostgreSQL referential
integrity bypasses row security. Both new tables MUST be RLS-protected
(`tenant_isolation` on `current_setting('app.tenant_id', true)`), and every
runtime query MUST be scoped through `src/shared/db` (`scoped()`/
`transaction()`), never a bare `prisma.package`/`prisma.packageStudy` call
(AD-3). The application layer (slice 2/2) SHOULD require at least two distinct
studies per package; that minimum is an app-level rule, not a database
constraint. `Study` MUST gain only a relation-only `packages PackageStudy[]`
back-reference — no column or constraint on `study` changes.

#### Scenario: Two distinct studies yield two join rows

- GIVEN a package bundles studies S1 and S2
- WHEN both are linked through `package_study`
- THEN `package_study` holds exactly two rows for that package
- AND the join is the explicit `package_study` table with no implicit `_PackageToStudy` table

#### Scenario: Duplicate link is rejected

- GIVEN a package is already linked to study S1
- WHEN the same `(packageId, studyId)` pair is inserted again
- THEN the insert fails with a uniqueness violation (`23505`)

#### Scenario: Cross-tenant link is impossible

- GIVEN a package owned by tenant A and a study owned by tenant B
- WHEN a `package_study` row scoped to tenant A attempts to link them
- THEN the insert is rejected with a foreign-key violation (`23503`)

#### Scenario: Package cannot reference a non-existent study

- GIVEN no `Study` row with id `study_missing`
- WHEN a `package_study` row references it with a valid same-tenant package
- THEN the insert fails with a foreign-key violation (`23503`)

### Requirement: FK OnDelete Restrict Enforces Deactivate-Not-Delete (ADR-6)

Both `package_study` foreign keys MUST declare `onDelete: Restrict`, so a
package with linked studies cannot be hard-deleted and a study referenced by a
package cannot be hard-deleted. Lifecycle changes MUST use `isActive = false`
(deactivate-not-delete); a deactivated study MUST remain linkable.

#### Scenario: Deleting a package with links fails

- GIVEN a package has at least one `package_study` row
- WHEN the package row is deleted
- THEN PostgreSQL rejects the delete with a restrict violation (`23001`) and the package and link remain

#### Scenario: Deleting a study referenced by a package fails

- GIVEN a study is linked from a package
- WHEN the study row is deleted
- THEN PostgreSQL rejects the delete with a restrict violation (`23001`) and the study and link remain

#### Scenario: A deactivated study remains linkable

- GIVEN a `Study` with `isActive = false`
- WHEN a `package_study` row links it to a package in the same tenant
- THEN the link is created and resolves

### Requirement: RLS Is Enforced On Package And PackageStudy (AD-2/AD-3)

Both `package` and `package_study` MUST have `ENABLE` + `FORCE ROW LEVEL
SECURITY` and a `tenant_isolation` policy on
`current_setting('app.tenant_id', true)`, applied by the owner/migration role
via `DIRECT_DATABASE_URL` (never `quimia_app`). `quimia_app` MUST receive
`GRANT SELECT, INSERT, UPDATE, DELETE` on both new tables. An unscoped query
MUST be fail-closed (zero rows); cross-tenant reads MUST return zero rows;
`FORCE ROW LEVEL SECURITY` MUST subject the owner role to the policy as well.

#### Scenario: Migration enables FORCE RLS and tenant_isolation policy

- GIVEN the migration applied via the owner role
- WHEN `pg_class` and `pg_policies` are inspected for `package` and `package_study`
- THEN RLS is ENABLED + FORCED on both and each has a `tenant_isolation` policy whose USING and WITH CHECK read `app.tenant_id`

#### Scenario: Unscoped app-role query is fail-closed

- GIVEN package and `package_study` rows exist and no `app.tenant_id` is set
- WHEN `quimia_app` selects from either table
- THEN zero rows return

#### Scenario: Cross-tenant isolation holds

- GIVEN tenant A and tenant B each have packages and links
- WHEN a tenant-A scoped app-role session selects from `package` or `package_study`
- THEN only tenant-A rows are returned

#### Scenario: WITH CHECK rejects a cross-tenant insert

- GIVEN a tenant-A scoped app-role session
- WHEN it inserts a `package` or `package_study` row with `tenantId` = tenant B
- THEN the insert fails with `42501`

#### Scenario: quimia_app has full CRUD within its tenant

- GIVEN a scoped `quimia_app` connection
- WHEN SELECT/INSERT/UPDATE/DELETE run against its own tenant's `package` and `package_study` rows
- THEN each succeeds

### Requirement: Integration Tests Verify Schema, FKs, M2M, And RLS On Real Postgres

Integration tests (`vitest.integration.config.ts`, `fileParallelism: false`)
MUST run against a real PostgreSQL database with no mocked Prisma client and
MUST prove the column contract, defaults, `Decimal(10,2)` fidelity, per-tenant
code uniqueness, explicit join table, M2M cardinality and duplicate rejection,
composite tenant FK rejection, `ON DELETE RESTRICT`, RLS/FORCE, fail-closed
reads, cross-tenant isolation, `quimia_app` CRUD, and that the migration
contains no seed data. A mocked Prisma client MUST NOT be accepted as RLS
evidence.

#### Scenario: Mocked Prisma client is not accepted as RLS evidence

- GIVEN an RLS assertion backed only by a mocked Prisma client
- WHEN the evidence is reviewed
- THEN it is rejected — RLS MUST be proven against a real database

### Requirement: No Seed Data

The migration SHOULD NOT insert seed rows; each lab configures its own
packages. A freshly migrated database MUST start with zero `package` and
`package_study` rows, and the migration SQL file MUST contain no `INSERT INTO`
or `COPY` statement.

#### Scenario: Migration contains no data statements

- GIVEN the `package` migration SQL file is inspected
- WHEN it is searched for data statements
- THEN it contains no `INSERT INTO` or `COPY` statement and a new tenant starts with zero packages
