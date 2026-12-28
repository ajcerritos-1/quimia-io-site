# Analyte Reference Ranges Specification

## Purpose

Schema substrate and age/sex resolution contract for `AnalyteRef` — the
per-analyte reference intervals segmented by age range (days/weeks/years) and
sex (FR-7, FR-10, FR-28). This capability ships the model, enums, migration,
RLS/FORCE policies, composite tenant FK, pure interval helpers, and scoped
queries. Admin authoring, inline editing, validation messages, and audit writes
ship in the sibling slice `configuracion-analyte-ranges`. The altitude dimension
(FR-78) is Phase 2 and MUST NOT be modelled here.

## Requirements

### Requirement: AnalyteRef Model Follows the Locked Field Contract

The system MUST define model `AnalyteRef` with `id String @id @default(cuid(2))`,
bare `tenantId String` (no FK to `Tenant`, AuditLog precedent, AD-2/AD-3),
`analyteId String`, `ageMin Int`, `ageMax Int`, `ageUnit AgeUnit`, `sex Sex?`,
`vrLow Decimal @db.Decimal(14, 6)`, `vrHigh Decimal @db.Decimal(14, 6)`,
`createdAt DateTime @default(now())`, and `updatedAt DateTime @updatedAt`. The
model MUST declare `@@map("analyte_ref")`, `@@index([tenantId])`,
`@@index([analyteId])`, and the composite relation
`analyte Analyte @relation(fields: [analyteId, tenantId], references: [id, tenantId], onDelete: Restrict, map: "analyte_ref_analyte_fkey")`.
`ageMin`, `ageMax`, `ageUnit`, `vrLow`, and `vrHigh` MUST be required; `sex`
MUST be nullable (NULL = both sexes). The `analyte` table MUST NOT gain
`vrLow`/`vrHigh` columns and `AnalyteRef` MUST NOT carry an `altitude` column
(FR-78 is Phase 2).

#### Scenario: All columns match the locked schema

- GIVEN the migration for this change is applied
- WHEN the `analyte_ref` table is inspected
- THEN it has exactly `id`, `tenantId`, `analyteId`, `ageMin`, `ageMax`, `ageUnit`, `sex`, `vrLow`, `vrHigh`, `createdAt`, `updatedAt`, in contract order
- AND `sex` is the only nullable data column besides timestamps

#### Scenario: Null sex means both sexes

- GIVEN a range inserted with `sex` NULL
- WHEN it is read back
- THEN `sex` is NULL and the row is stored

#### Scenario: Database CHECK constraints reject invalid bounds

- GIVEN an insert with negative `ageMin`, `ageMax < ageMin`, or `vrLow > vrHigh`
- WHEN the insert is executed
- THEN Postgres rejects it with a check-constraint violation (`23514`)
- AND no row is stored

### Requirement: AgeUnit and Sex Enums Match the Contract

The system MUST define enum `AgeUnit` with exactly `DAYS`, `WEEKS`, and `YEARS`,
and enum `Sex` with exactly `M` and `F`. `analyte_ref.ageUnit` MUST use
`AgeUnit` and `analyte_ref.sex` MUST use `Sex`, so unknown values are rejected
by Postgres.

#### Scenario: All age units and sexes are accepted

- GIVEN a scoped insert for each combination of `AgeUnit` (`DAYS`, `WEEKS`, `YEARS`) and `Sex` (`M`, `F`, NULL)
- WHEN each insert commits
- THEN all rows exist with the requested `ageUnit` and `sex`

#### Scenario: Unknown age unit or sex is rejected

- GIVEN an insert attempting an `ageUnit` or `sex` outside the enum values
- WHEN it is executed
- THEN Postgres rejects it (`22P02`)

### Requirement: Composite Tenant-Scoped FK Prevents Cross-Tenant Ranges (ADR-3)

`AnalyteRef` MUST reference its parent through the composite FK
`(analyteId, tenantId) -> Analyte(id, tenantId)` with `ON DELETE RESTRICT`,
because PostgreSQL RI checks bypass RLS. A range MUST NOT be able to reference
an `Analyte` owned by another tenant, even via the owner role, and an `Analyte`
with ranges MUST NOT be hard-deleted.

#### Scenario: Same-tenant parent is accepted

- GIVEN tenant A has an `Analyte`
- WHEN a range is inserted with that `analyteId` and tenant A's `tenantId`
- THEN the insert succeeds

#### Scenario: Cross-tenant composite FK is rejected

- GIVEN tenant B has an `Analyte` and tenant A does not own it
- WHEN a row is inserted into `analyte_ref` with tenant A's `tenantId` and tenant B's `analyteId`
- THEN the insert fails with a foreign-key violation (`23503`)

#### Scenario: Referenced analyte cannot be hard-deleted

- GIVEN an `Analyte` with at least one `AnalyteRef`
- WHEN a delete of the `Analyte` row is attempted
- THEN Postgres rejects it with a restrict violation (`23001`) and the analyte and range remain

### Requirement: RLS Is Enforced on AnalyteRef (AD-2/AD-3)

The `analyte_ref` table MUST have `ENABLE` + `FORCE ROW LEVEL SECURITY` and a
`tenant_isolation` policy on `current_setting('app.tenant_id', true)`, applied
by the owner/migration role via `DIRECT_DATABASE_URL` (never `quimia_app`).
`quimia_app` MUST receive `GRANT SELECT, INSERT, UPDATE, DELETE` on
`analyte_ref`. `AnalyteRef` is a tenant-owned table (bare `tenantId`): every
runtime query MUST go through `src/shared/db` (`scoped()`/`transaction()`), with
no bare `prisma.analyteRef` call outside that boundary (AD-3). An unscoped query
MUST be fail-closed (zero rows); cross-tenant reads MUST return zero rows;
`FORCE ROW LEVEL SECURITY` MUST subject the owner role to the policy.

#### Scenario: Migration enables FORCE RLS and tenant_isolation policy

- GIVEN the migration applied via the owner role
- WHEN `pg_class` and `pg_policies` are inspected for `analyte_ref`
- THEN RLS is ENABLED + FORCED and a `tenant_isolation` policy exists whose USING and WITH CHECK read `app.tenant_id`

#### Scenario: Unscoped app-role query is fail-closed

- GIVEN `analyte_ref` rows exist and no `app.tenant_id` is set
- WHEN `quimia_app` selects from `analyte_ref`
- THEN zero rows return

#### Scenario: Cross-tenant isolation holds

- GIVEN tenant A and tenant B each have ranges on their own analytes
- WHEN a tenant-A scoped app-role session selects from `analyte_ref`
- THEN only tenant-A rows are returned

#### Scenario: WITH CHECK rejects a cross-tenant insert

- GIVEN a tenant-A scoped app-role session and a valid tenant-A analyte
- WHEN it inserts an `analyte_ref` row whose `tenantId` is tenant B
- THEN the insert fails with `42501`

#### Scenario: quimia_app has full CRUD within its tenant

- GIVEN a scoped `quimia_app` connection
- WHEN SELECT/INSERT/UPDATE/DELETE run against its own tenant's `analyte_ref` rows
- THEN each succeeds

### Requirement: Ranges Are Queryable By Age And Sex (FR-7)

The system MUST expose tenant-scoped read helpers that let callers (admin UI in
slice 2/2 and results-capture in Epic 7) list an analyte's ranges and resolve
the range matching a patient's age and sex. Interval bounds MUST be inclusive
and normalized to days with fixed constants (`DAYS = 1`, `WEEKS = 7`,
`YEARS = 365`): a range matches when
`ageMinDays <= patientAgeDays <= ageMaxDays` and
(`range.sex === NULL` or `range.sex === patientSex`). `listAnalyteRanges` MUST
return only the requested analyte's rows within the actor's tenant and MUST NOT
return rows for another tenant. `resolveAnalyteRange` MUST return the single
matching range or `null` when none matches; if overlapping data exists, a
sex-specific match SHOULD take precedence over a `NULL`-sex match.

#### Scenario: Matching range across age units

- GIVEN a `REFERENCED` analyte with a range `0..30 DAYS` and another `1..15 YEARS`
- WHEN `resolveAnalyteRange` is called with age 10 DAYS and with age 5 YEARS
- THEN the 10-days call returns the `0..30 DAYS` range and the 5-years call returns the `1..15 YEARS` range

#### Scenario: Boundaries are inclusive

- GIVEN a range `0..30 DAYS`
- WHEN resolution is called at 0 DAYS and at 30 DAYS
- THEN both calls return the range

#### Scenario: Sex filtering honors NULL as both

- GIVEN the same analyte has a `NULL`-sex range for `0..30 DAYS` and a `M` range for `1..5 YEARS`
- WHEN resolution is called with sex `F` and age 3 YEARS, and with sex `M` and age 3 YEARS
- THEN the `F` call returns `null` and the `M` call returns the `1..5 YEARS` range

#### Scenario: No matching range returns null

- GIVEN a `REFERENCED` analyte whose only range is `0..30 DAYS`
- WHEN resolution is called with age 5 YEARS
- THEN it returns `null`

#### Scenario: Query is tenant-scoped

- GIVEN tenant B has ranges for tenant B's analyte
- WHEN a tenant-A scoped actor calls `listAnalyteRanges` or `resolveAnalyteRange` with tenant B's `analyteId`
- THEN the list is empty and resolution returns `null`

### Requirement: Integration Tests Verify AnalyteRef Schema, RLS, And Resolution On A Real Database

Integration tests (`vitest.integration.config.ts`, `fileParallelism: false`)
MUST run against a real ephemeral Neon database with no mocked Prisma client
and MUST prove the column contract, CHECK constraints, enum values, composite
tenant FK, RLS/FORCE, fail-closed reads, cross-tenant isolation, `quimia_app`
CRUD, and age/sex resolution (including mixed units and inclusive bounds).

#### Scenario: Mocked Prisma client is not accepted as RLS evidence

- GIVEN an RLS assertion backed only by a mocked Prisma client
- WHEN the evidence is reviewed
- THEN it is rejected — RLS MUST be proven against a real database

### Requirement: No Seed Data

The migration SHOULD NOT insert seed rows; each lab configures its own
reference ranges. A freshly migrated database MUST start with zero
`analyte_ref` rows.

#### Scenario: Migration contains no data statements

- GIVEN the `analyte_ref` migration SQL file
- WHEN it is inspected
- THEN it contains no `INSERT INTO` or `COPY` statement and a fresh tenant starts with zero ranges
