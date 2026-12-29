# Design: PDF Header Schema (Story 2.6, Slice 1/2)

> Technical design for `PdfHeader` — one tenant-owned row holding the results
> PDF header text fields and logo bytes. Schema + one migration + integration
> tests only — no admin actions, validation, preview UI, route, hub card, or
> audit writes (slice 2/2 `configuracion-pdf-header`). Traces to AD-2/AD-3/
> AD-4/AD-12.

## Technical Approach

Add one tenant-owned singleton-per-tenant table `pdf_header` with a unique
`tenantId`. Text fields hold the lab identity, legal captions, and responsible
chemist signature data; logo bytes live in `logoData Bytes?` (PostgreSQL
`bytea`) with `logoMimeType` and `logoFileName`. One owner-role migration
carries DDL, the unique index, and the hand-appended `GRANT` + `ENABLE`/
`FORCE ROW LEVEL SECURITY` + `tenant_isolation` policy. All runtime access in
slice 2/2 goes through `src/shared/db` `scoped()`/`transaction()` (AD-3); the
wrapper needs no change. No existing tables are touched.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Storage location for the logo | `logoData Bytes?` in `pdf_header` (Postgres/Neon) | S3/Vercel Blob; local filesystem on serverless; base64 text column | No object/blob storage or credentials configured in Phase 1 (architecture open question); a small logo (≤ 512 KB in slice 2) stored in the tenant row is tenant-isolated by RLS, backed up by Neon PITR (AD-12), and requires no new infrastructure. Bytea avoids base64 bloat in the DB |
| Logo metadata | `logoMimeType String?` + `logoFileName String?` | sniffing at read time only | Stored alongside bytes so future PDF/response serving knows the content type without re-sniffing; slice 2 validates PNG/JPEG/WebP magic bytes server-side |
| One row per tenant | `tenantId String @unique` | `@@unique([tenantId])` composite / id lookup then upsert | Enforces the singleton header at DB level; RLS still scopes by `tenantId`; no child rows reference `pdf_header` so no `@@unique([id, tenantId])` target is needed |
| Text field shape | `labName String` required; `address`, `phone`, `legalCaptions`, `responsibleName`, `responsibleLicense` nullable | all required; separate `PdfHeaderLine` child table | Empty optional strings normalize to NULL in slice 2; legal captions stay one text column split into lines by the pure view-model; signature is represented by responsible chemist name + professional license (the only upload in Story 2.6 is the logo) |
| Lifecycle | Single mutable row, no `isActive` | deactivate-not-delete | Header is configuration, not a catalog entry; "not configured" = no row, and saving is an upsert in slice 2 |
| RLS posture | `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy on `current_setting('app.tenant_id', true)`, full CRUD `GRANT` to `quimia_app` | RLS disabled/owner bypass | AD-2/AD-3; copies the `package`/`study` migration RLS block verbatim |
| Seed data | None; migration contains no INSERT/COPY | default header row | 2.1 contract; each lab configures its own branding/legal text |

## Interfaces / Contracts

```prisma
model PdfHeader {
  id                 String   @id @default(cuid(2))
  tenantId           String   @unique
  labName            String
  address            String?
  phone              String?
  legalCaptions      String?
  responsibleName    String?
  responsibleLicense String?
  logoData           Bytes?
  logoMimeType       String?
  logoFileName       String?
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt

  @@map("pdf_header")
}
```

Migration (`prisma/migrations/<ts>_pdf_header/migration.sql`):

```sql
CREATE TABLE "pdf_header" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "labName" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "legalCaptions" TEXT,
    "responsibleName" TEXT,
    "responsibleLicense" TEXT,
    "logoData" BYTEA,
    "logoMimeType" TEXT,
    "logoFileName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pdf_header_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pdf_header_tenantId_key" ON "pdf_header"("tenantId");

-- Hand-appended (AD-2/AD-3). Owner/migration role only.
GRANT SELECT, INSERT, UPDATE, DELETE ON "pdf_header" TO quimia_app;
ALTER TABLE "pdf_header" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pdf_header" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "pdf_header"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
```

## Data Flow

```
Slice 2/2 save action (transaction, scoped)
  ├─ validate text fields + logo bytes (magic-byte sniff, <= 512 KB)
  ├─ find unique by tenantId -> create or update PdfHeader
  └─ writeAuditLog PDF_HEADER_CREATED/UPDATED in same transaction (no binary in JSON)

Slice 2/2 preview / Epic 7 PDF generation
  └─ getPdfHeader(ctx) -> serialized fields + logo data URL (admin preview) / bytes (future PDF)
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add `PdfHeader` |
| `prisma/migrations/<ts>_pdf_header/migration.sql` | Create | DDL + unique index + RLS/GRANT block |
| `tests/integration/catalog/pdf-header-fixtures.ts` | Create | Tenant/header fixtures for integration + e2e |
| `tests/integration/catalog/pdf-header-schema.test.ts` | Create | Columns, nullable split, uniqueness, bytea round-trip, no seed |
| `tests/integration/catalog/pdf-header-rls.test.ts` | Create | ENABLE/FORCE, policy, fail-closed, isolation, WITH CHECK, `quimia_app` CRUD |

## Testing Strategy (strict TDD: RED first)

- Author integration tests before the migration exists so they fail on the
  missing relation, then add the schema + migration and run against a fresh
  disposable database with all migrations applied via `prisma migrate deploy`
  (real `quimia_app` role, `fileParallelism: false`). No Prisma mocks.
- Unit/e2e are N/A in this slice (no logic or UI).

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy `package` migration block |
| Cross-tenant logo leak | Med | RLS `tenant_isolation` + unique tenantId; integration tests through scoped app-role |
| Migration drift | Med | Hand-check DDL against Prisma model; verify with Prisma client round-trip in schema tests |
| Scope creep into editor/preview | Med | Explicit non-goals in proposal/spec |

## Rollback Plan

Greenfield table with no consumers: `git revert` the slice and, on a shared
database, `DROP TABLE "pdf_header"` as owner. No enums, no existing table
columns change. Disposable test databases are dropped by the harness.
