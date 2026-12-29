# PDF Header Specification

## Purpose

Schema substrate for `PdfHeader` (Story 2.6, FR-11) — the tenant-owned results
PDF header configuration: lab logo (bytes stored in Postgres), lab name,
address, phone, legal captions, and responsible-chemist signature fields. One
row per tenant. This capability ships the model, one migration, RLS/FORCE,
grants, and integration tests only: no admin actions, validation, preview UI,
route, hub card, audit writes, or seed data (those ship in the sibling slice
`configuracion-pdf-header`). Traces to: BMad Story 2.6 ACs; FR-11; AD-2,
AD-3, AD-4, AD-10, AD-12; NFR-1, NFR-3.

## Requirements

### Requirement: PdfHeader Model Follows The Locked Field Contract

The system MUST define model `PdfHeader` (`@@map("pdf_header")`) with:
`id String @id @default(cuid(2))`; bare `tenantId String @unique` (no FK
relation to `Tenant` — `AuditLog` precedent, AD-2/AD-3; unique because a tenant
has exactly one PDF header configuration); `labName String`; `address String?`;
`phone String?`; `legalCaptions String?`; `responsibleName String?`;
`responsibleLicense String?`; `logoData Bytes?`; `logoMimeType String?`;
`logoFileName String?`; `createdAt DateTime @default(now())`;
`updatedAt DateTime @updatedAt`. `labName` MUST be required and `address`,
`phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, `logoData`,
`logoMimeType`, and `logoFileName` MUST be nullable. No existing table is
altered.

#### Scenario: All columns match the locked schema

- GIVEN the migration for this change is applied
- WHEN the `pdf_header` table is inspected
- THEN it has exactly `id`, `tenantId`, `labName`, `address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, `logoData`, `logoMimeType`, `logoFileName`, `createdAt`, `updatedAt` in contract order
- AND `address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, `logoData`, `logoMimeType`, and `logoFileName` are the only nullable data columns

#### Scenario: Logo bytes round-trip exactly

- GIVEN a `PdfHeader` row with PNG bytes in `logoData`, `logoMimeType` "image/png", and `logoFileName` "logo.png"
- WHEN the row is read back
- THEN the stored bytes equal the inserted bytes exactly and the metadata matches

#### Scenario: Header without a logo is valid

- GIVEN a `PdfHeader` created with only `id`, `tenantId`, and `labName`
- WHEN the row is read back
- THEN `address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense`, `logoData`, `logoMimeType`, and `logoFileName` are NULL

#### Scenario: Defaults apply on create

- GIVEN a `PdfHeader` created without explicit timestamps
- WHEN the row is read back
- THEN `createdAt` and `updatedAt` are populated timestamps

### Requirement: One PdfHeader Per Tenant

The system MUST enforce one `PdfHeader` per `tenantId` via a unique constraint.
A second insert for the same tenant MUST fail with a uniqueness violation
(`23505`); different tenants MAY each have their own row and MUST NOT collide.

#### Scenario: Second row for the same tenant is rejected

- GIVEN tenant A already has a `PdfHeader`
- WHEN another `PdfHeader` is inserted for tenant A
- THEN the insert fails with a uniqueness violation (`23505`) and the original row remains

#### Scenario: Different tenants each have their own header

- GIVEN tenant A and tenant B have no headers
- WHEN each inserts its own `PdfHeader`
- THEN both rows exist with their own `tenantId`

### Requirement: RLS Is Enforced On PdfHeader (AD-2/AD-3)

The `pdf_header` table MUST have `ENABLE` + `FORCE ROW LEVEL SECURITY` and a
`tenant_isolation` policy on `current_setting('app.tenant_id', true)`, applied
by the owner/migration role via `DIRECT_DATABASE_URL` (never `quimia_app`).
`quimia_app` MUST receive `GRANT SELECT, INSERT, UPDATE, DELETE` on
`pdf_header`. Every runtime query MUST go through `src/shared/db`
(`scoped()`/`transaction()`), with no bare `prisma.pdfHeader` call outside that
boundary (AD-3). An unscoped query MUST be fail-closed (zero rows); cross-tenant
reads MUST return zero rows; `FORCE ROW LEVEL SECURITY` MUST subject the owner
role to the policy as well.

#### Scenario: Migration enables FORCE RLS and tenant_isolation policy

- GIVEN the migration applied via the owner role
- WHEN `pg_class` and `pg_policies` are inspected for `pdf_header`
- THEN RLS is ENABLED + FORCED and a `tenant_isolation` policy exists whose USING and WITH CHECK read `app.tenant_id`

#### Scenario: Unscoped app-role query is fail-closed

- GIVEN `pdf_header` rows exist and no `app.tenant_id` is set
- WHEN `quimia_app` selects from `pdf_header`
- THEN zero rows return

#### Scenario: Cross-tenant isolation holds

- GIVEN tenant A and tenant B each have a `pdf_header` row
- WHEN a tenant-A scoped app-role session selects from `pdf_header`
- THEN only tenant A's row is returned

#### Scenario: WITH CHECK rejects a cross-tenant insert

- GIVEN a tenant-A scoped app-role session
- WHEN it inserts a `pdf_header` row with `tenantId` = tenant B
- THEN the insert fails with `42501`

#### Scenario: quimia_app has full CRUD within its tenant

- GIVEN a scoped `quimia_app` connection
- WHEN SELECT/INSERT/UPDATE/DELETE run against its own tenant's `pdf_header` row (including updating `logoData`)
- THEN each succeeds

### Requirement: Integration Tests Verify PdfHeader Schema And RLS On Real Postgres

Integration tests (`vitest.integration.config.ts`, `fileParallelism: false`)
MUST run against a real PostgreSQL database with no mocked Prisma client and
MUST prove the column contract, required/nullable split, one-row-per-tenant
uniqueness, logo bytea round-trip, RLS/FORCE, fail-closed reads, cross-tenant
isolation, `quimia_app` CRUD, and that the migration contains no seed data. A
mocked Prisma client MUST NOT be accepted as RLS evidence.

#### Scenario: Mocked Prisma client is not accepted as RLS evidence

- GIVEN an RLS assertion backed only by a mocked Prisma client
- WHEN the evidence is reviewed
- THEN it is rejected — RLS MUST be proven against a real database

### Requirement: No Seed Data

The migration SHOULD NOT insert seed rows; each lab configures its own header.
A freshly migrated database MUST start with zero `pdf_header` rows, and the
migration SQL file MUST contain no `INSERT INTO` or `COPY` statement.

#### Scenario: Migration contains no data statements

- GIVEN the `pdf_header` migration SQL file is inspected
- WHEN it is searched for data statements
- THEN it contains no `INSERT INTO` or `COPY` statement and a new tenant starts with no `pdf_header` row
