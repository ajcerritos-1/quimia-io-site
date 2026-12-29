# Proposal: PDF Header Schema (Story 2.6, Slice 1/2)

> Change `pdf-header-schema` — the tenant-owned `PdfHeader` table, its logo
> bytes columns, one migration with RLS/FORCE and grants, and real-Postgres
> integration tests only. The admin editor, preview, validation, audit, route,
> and hub card ship in `configuracion-pdf-header` (slice 2/2).

## Intent

Story 2.6 (FR-11) requires the admin to customize the results PDF header —
lab logo, lab name, address, phone, legal captions, and responsible-chemist
signature — so every printed report carries the lab's own branding and legal
text (Epic 7 consumes it when generating results PDFs). No table stores this
configuration today. This slice adds a single-row-per-tenant `PdfHeader` table
with the logo bytes stored in Postgres (Neon), RLS/FORCE + `quimia_app` grants,
and integration tests. Logo uploads are small (≤ 512 KB) and no object/blob
storage is configured in Phase 1, so storing the logo bytes in the tenant row
keeps everything tenant-isolated, backed up via Neon (AD-12), and free of new
infrastructure or credentials.

## Scope

### In Scope

- `PdfHeader` model in `prisma/schema.prisma` (`@@map("pdf_header")`):
  `id`, bare `tenantId` with `@unique` (one header per tenant), `labName`
  (required), nullable `address`, `phone`, `legalCaptions`, `responsibleName`,
  `responsibleLicense`, nullable logo columns `logoData Bytes?`,
  `logoMimeType String?`, `logoFileName String?`, `createdAt`, `updatedAt`.
- ONE migration `prisma/migrations/<ts>_pdf_header/migration.sql`: `CREATE
  TABLE`, unique index on `tenantId`, and hand-appended `GRANT SELECT, INSERT,
  UPDATE, DELETE ... TO quimia_app` + `ENABLE`/`FORCE ROW LEVEL SECURITY` +
  `tenant_isolation` policy. No seed data.
- Integration fixtures + tests against real Postgres:
  `pdf-header-fixtures.ts`, `pdf-header-schema.test.ts`,
  `pdf-header-rls.test.ts`.

### Out of Scope

- Admin actions, Zod schemas, logo magic-byte validation, view-model/layout,
  preview UI, editor page, route, hub card, audit writes — slice 2/2
  (`configuracion-pdf-header`).
- PDF generation engine / `@react-pdf/renderer` integration (Epic 7 owns
  results PDF generation and FR-33 PDF preview).
- Legal-copy authoring workflow beyond the configured text fields.
- Seed data; changes to existing tables.

## Capabilities

### New Capabilities

- `pdf-header`: the `PdfHeader` model contract (one row per tenant, text
  fields, logo bytea + metadata, no seed data, RLS/FORCE/grants).

### Modified Capabilities

None.

## Approach

Mirror the schema slices of Stories 2.2–2.5. `PdfHeader` is tenant-owned
(bare `tenantId`, no FK to `Tenant` — AuditLog precedent, AD-2/AD-3) with RLS
`ENABLE` + `FORCE`, a `tenant_isolation` policy on
`current_setting('app.tenant_id', true)`, and full CRUD grants to
`quimia_app`. `tenantId @unique` enforces one header per tenant. The logo is
stored as `bytea` (`Bytes`) with `logoMimeType`/`logoFileName`; slice 2/2
validates PNG/JPEG/WebP by magic bytes and caps size at 512 KB before storing.
All runtime access goes through `src/shared/db` `scoped()`/`transaction()`
(AD-3); the wrapper needs no change. No existing tables are touched.

## Affected Areas

| Area | Impact |
|---|---|
| `prisma/schema.prisma` | Modified — add `PdfHeader` model |
| `prisma/migrations/<ts>_pdf_header/migration.sql` | New — DDL + unique index + RLS/GRANT |
| `tests/integration/catalog/pdf-header-fixtures.ts` + `pdf-header-{schema,rls}.test.ts` | New — real-DB evidence |
| `openspec/specs/pdf-header/spec.md` | Canonical after archive |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy the `package`/`study` migration block verbatim |
| Cross-tenant read of another lab's logo | Med | RLS `tenant_isolation` + `tenantId @unique`; integration tests prove isolation and WITH CHECK rejection |
| Binary data in audit logs | Low (this slice has no audit) | Slice 2 snapshots exclude bytes and record only `hasLogo`, `logoMimeType`, `logoFileName` |
| Large logo bloat | Med | Slice 2 validates max 512 KB PNG/JPEG/WebP; DB column is bytea; `getPdfHeader` serializes a data URL only for the admin preview |
| Migration drift | Med | Hand-check DDL against Prisma model; verify with `prisma validate`/`generate`, `migrate deploy` on fresh DB and dev DB |

## Rollback Plan

Greenfield table with no consumers: `git revert` the slice and, on a shared
DB, `DROP TABLE "pdf_header"` as owner. No enums, no existing table columns
change; disposable test databases are dropped by the harness.

## Dependencies

- Owner-role `DIRECT_DATABASE_URL` for the migration; real-Postgres integration
  harness (disposable DB + temp `quimia_app`-granted role when Neon API branch
  creds are absent).
- No dependency on PDF generation engine (Epic 7).

## Success Criteria

- [ ] `PdfHeader` exists with the locked contract and `tenantId` unique.
- [ ] RLS ENABLE+FORCE, `tenant_isolation` policy, `quimia_app` CRUD proven on
      real Postgres; logo bytea round-trips exactly; no seed data in migration.
- [ ] `prisma migrate deploy` applies cleanly on a fresh database and the dev
      DB; unit + integration tests, `tsc`, `eslint`, `next build` green.
