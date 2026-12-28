# Analyte Catalog Specification

## Purpose

Schema substrate for the `Analyte` model and its `AnalyteType` enum — the
laboratory's analyte catalog that results-capture consumes to render the right
input control per analyte (FR-6, FR-28). This capability ships the model, its
migration, RLS/FORCE policies, and integration tests only; CRUD authoring ships
in the sibling slice `configuracion-analyte-crud`. Reference ranges (age/sex)
are owned by Story 2.4; `Study` ↔ `Analyte` links are out of scope.

## Requirements

### Requirement: Analyte Model Follows the Locked Field Contract

The system MUST define model `Analyte` with `id String @id @default(cuid(2))`,
bare `tenantId String` (no FK to `Tenant`, AuditLog precedent, AD-2/AD-3),
`code String`, `name String`, `description String?`, `type AnalyteType`,
`unit String?`, `decimals Int @default(2)`, `defaultValue String?`,
`formula String?`, `isActive Boolean @default(true)`, `createdAt DateTime
@default(now())`, and `updatedAt DateTime @updatedAt`. The model MUST declare
`@@map("analyte")`, `@@index([tenantId])`, `@@unique([tenantId, code])`, and
`@@unique([id, tenantId])`. `code`, `name`, and `type` MUST be required;
`description`, `unit`, `defaultValue`, and `formula` MUST be nullable. `name`
MUST NOT be unique. Reference-range columns (`vrLow`, `vrHigh`, `AnalyteRef`)
MUST NOT be added by this capability — Story 2.4 owns them.

#### Scenario: All columns match the locked schema

- GIVEN the migration for this change is applied
- WHEN the `analyte` table is inspected
- THEN it has exactly the fields above, in contract order
- AND the required/nullable split matches the contract (`description`, `unit`, `defaultValue`, `formula` nullable; the rest required)

#### Scenario: Defaults apply on create

- GIVEN an `Analyte` inserted with only required values
- WHEN the row is read back
- THEN `decimals` is 2 and `isActive` is true

#### Scenario: Nullable optional fields are accepted

- GIVEN an `Analyte` without description, unit, default value, or formula
- WHEN it is inserted
- THEN those four columns are NULL

#### Scenario: Same name within a tenant is allowed

- GIVEN tenant A has an `Analyte` named "GLUCOSA"
- WHEN tenant A creates another `Analyte` with the same `name` and a different `code`
- THEN the row is created — `name` is not unique

### Requirement: AnalyteType Enum Matches the Result-Type Set

The system MUST define enum `AnalyteType` with exactly the values `NUMERIC`,
`TEXT`, `CALCULATION`, `IMAGE`, `DOCUMENT`, and `REFERENCED`. The `analyte.type`
column MUST use that enum so an unknown type is rejected by Postgres.

#### Scenario: All six result types are accepted

- GIVEN a scoped analyte insert for each of the six enum values
- WHEN each insert commits
- THEN all six rows exist with their requested `type`

#### Scenario: Unknown result type is rejected

- GIVEN an insert attempting a value outside the enum
- WHEN it is executed
- THEN Postgres rejects it (`22P02`)

### Requirement: code Uniqueness Is Per Tenant (AD-8)

The system MUST enforce `@@unique([tenantId, code])` on `Analyte`: `code` MUST
be unique within one tenant and MUST NOT be globally unique. The same `code`
MAY exist in different tenants.

#### Scenario: Duplicate code within a tenant is rejected

- GIVEN tenant A has an `Analyte` with `code` "GLU"
- WHEN tenant A inserts another `Analyte` with `code` "GLU"
- THEN the insert fails with a uniqueness violation (`23505`)

#### Scenario: Same code across tenants is allowed

- GIVEN tenant A has an `Analyte` with `code` "GLU"
- WHEN tenant B inserts an `Analyte` with `code` "GLU"
- THEN tenant B's row is created

### Requirement: Analyte Lifecycle Uses Active Deactivate-Not-Delete

`Analyte` MUST default `isActive` to `true`. Deactivation MUST set `isActive =
false` without deleting the row, and reactivation MUST set it back to `true`.
Hard delete of referenced analytes MUST NOT be used by the application.

#### Scenario: isActive defaults true

- GIVEN a newly inserted `Analyte`
- WHEN the row is read back
- THEN `isActive` is `true`

#### Scenario: Deactivate keeps the row

- GIVEN an active `Analyte`
- WHEN its `isActive` is set to `false`
- THEN the row still exists and `isActive` is `false`

### Requirement: RLS Is Enforced on Analyte (AD-2/AD-3)

The `analyte` table MUST have `ENABLE` + `FORCE ROW LEVEL SECURITY` and a
`tenant_isolation` policy on `current_setting('app.tenant_id', true)`, applied
by the owner/migration role via `DIRECT_DATABASE_URL` (never `quimia_app`).
`quimia_app` MUST receive `GRANT SELECT, INSERT, UPDATE, DELETE` on `analyte`.
`Analyte` is a tenant-owned table (bare `tenantId`): every runtime query MUST
be scoped through `src/shared/db` (`scoped()`/`transaction()`), with no bare
`prisma.analyte` call outside that boundary (AD-3). An unscoped query MUST be
fail-closed (zero rows); cross-tenant reads MUST return zero rows; `FORCE ROW
LEVEL SECURITY` MUST subject the owner role to the policy.

#### Scenario: Migration enables FORCE RLS and tenant_isolation policy

- GIVEN the migration applied via the owner role
- WHEN `pg_class` and `pg_policies` are inspected for `analyte`
- THEN RLS is ENABLED + FORCED and a `tenant_isolation` policy exists whose USING and WITH CHECK read `app.tenant_id`

#### Scenario: Unscoped app-role query is fail-closed

- GIVEN `analyte` rows exist and no `app.tenant_id` is set
- WHEN `quimia_app` selects from `analyte`
- THEN zero rows return

#### Scenario: Cross-tenant isolation holds

- GIVEN tenant A and tenant B each have analytes
- WHEN a tenant-A scoped app-role session selects from `analyte`
- THEN only tenant-A rows are returned

#### Scenario: WITH CHECK rejects a cross-tenant insert

- GIVEN a tenant-A scoped app-role session
- WHEN it inserts an `analyte` row whose `tenantId` is tenant B
- THEN the insert fails with `42501`

#### Scenario: quimia_app has full CRUD within its tenant

- GIVEN a scoped `quimia_app` connection
- WHEN SELECT/INSERT/UPDATE/DELETE run against its own tenant's `analyte` rows
- THEN each succeeds

### Requirement: Integration Tests Verify Analyte Schema and RLS on a Real Neon Branch

Integration tests (`vitest.integration.config.ts`, `fileParallelism: false`)
MUST run against a real ephemeral Neon branch with no mocked Prisma client and
MUST prove the column contract, defaults, enum values, per-tenant `code`
uniqueness, cuid2 uniqueness through `scoped()`, RLS/FORCE, fail-closed reads,
cross-tenant isolation, and `quimia_app` CRUD.

#### Scenario: Mocked Prisma client is not accepted as RLS evidence

- GIVEN an RLS assertion backed only by a mocked Prisma client
- WHEN the evidence is reviewed
- THEN it is rejected — RLS MUST be proven against a real branch

### Requirement: No Seed Data

The migration SHOULD NOT insert seed rows; each lab configures its own
analytes.

#### Scenario: Migration contains no data statements

- GIVEN the `analyte` migration SQL file
- WHEN it is inspected
- THEN it contains no `INSERT INTO` or `COPY` statement and a fresh branch starts with zero analytes
