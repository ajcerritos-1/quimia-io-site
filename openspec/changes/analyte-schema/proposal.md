# Proposal: Analyte Catalog Schema (Story 2.3, Slice 1/2)

> Change `analyte-schema` — the schema substrate only. The Analyte CRUD
> experience ships separately as `configuracion-analyte-crud` (slice 2/2),
> mirroring the Story 2.2 split (`study-schema` + `configuracion-study-crud`).

## Intent

Story 2.3 requires an Admin to define analytes with a result type (`numeric`,
`text`, `calculated`, `image`, `document`, `referenced`), unit, decimal
precision, default value, and a formula for calculated analytes so that
results-capture (Epic 7, FR-28) can render the right input control per analyte.
No `Analyte` model exists today.

## Scope

### In Scope

- `AnalyteType` enum with the six result types.
- `Analyte` model in `prisma/schema.prisma`: `id`, `tenantId`, `code`, `name`,
  `description?`, `type`, `unit?`, `decimals` (default 2), `defaultValue?`,
  `formula?`, `isActive` (default true), timestamps.
- `@@unique([tenantId, code])`, `@@unique([id, tenantId])`, `@@index([tenantId])`,
  `@@map("analyte")`.
- ONE migration: `CREATE TYPE`, `CREATE TABLE`, indexes, hand-appended
  `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`, `ENABLE` + `FORCE
  ROW LEVEL SECURITY`, `CREATE POLICY tenant_isolation` on `current_setting('app.tenant_id', true)`.
- Integration tests proving structure, defaults, per-tenant uniqueness, RLS and
  `quimia_app` CRUD on a real ephemeral Neon branch.

### Out of Scope

- No UI, route, registry, Zod schemas, actions, wrappers, or audit writes
  (slice 2/2).
- No reference ranges (`AnalyteRef`) and no simple `vrLow`/`vrHigh` columns —
  Story 2.4 owns all reference ranges (FR-7, FR-10).
- No `Study` ↔ `Analyte` join — not in Story 2.3 acceptance criteria; deferred.
- No formula evaluation (Epic 7 capture) and no seed data.

## Capabilities

### New Capabilities

- `analyte-catalog`: schema contract for `Analyte` and `AnalyteType` — tenant
  isolation (RLS/FORCE), per-tenant `code` uniqueness, locked field contract,
  defaults, and the `isActive` lifecycle.

## Field Contract

| Epic attribute | Column | Type | Nullability / default | Trace |
|---|---|---|---|---|
| code | `code` | `String` | required, `@@unique([tenantId, code])` | FR-6; AD-8 |
| name | `name` | `String` | required; not unique | FR-6 |
| description | `description` | `String?` | optional | FR-6 (catalog metadata) |
| result type | `type` | `AnalyteType` | required enum | FR-6; FR-28 |
| unit | `unit` | `String?` | optional | FR-6; AC "stores unit" |
| decimals | `decimals` | `Int` | `@default(2)` | FR-6; AC "decimal precision" |
| default value | `defaultValue` | `String?` | optional | FR-6 |
| formula | `formula` | `String?` | optional (required for `CALCULATION` at app layer) | FR-6; Story 2.3 AC |
| lifecycle | `isActive` | `Boolean` | `@default(true)` | deactivate-not-delete |
| timestamps | `createdAt`/`updatedAt` | `DateTime` | `@default(now())`/`@updatedAt` | convention |

Tenant/RLS posture (AD-2/AD-3): bare `tenantId` (AuditLog precedent), RLS +
FORCE, `tenant_isolation` policy, full CRUD `GRANT` to `quimia_app`. Every
runtime query must use `src/shared/db` (`scoped()`/`transaction()`).

## Affected Areas

| Area | Impact | Description |
|---|---|---|
| `prisma/schema.prisma` | Modified | Add `AnalyteType` enum + `Analyte` model |
| `prisma/migrations/<ts>_analyte/migration.sql` | New | DDL + hand-appended RLS/GRANT |
| `tests/integration/catalog/analyte-{schema,rls}.test.ts`, `analyte-fixtures.ts` | New | Structure/defaults/RLS tests |

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~450–600 |
| 400-line budget risk | Medium |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 schema + migration; PR 2 integration tests |

## Rollback Plan

Greenfield: `DROP TABLE "analyte"` then `DROP TYPE "AnalyteType"` with the
owner role (or delete the ephemeral branch). No existing table or data is
touched. No consumers exist at this slice.

## Dependencies

- Existing migrations applied (`quimia_app` role + `tenant`/`audit_log` tables).
- `DIRECT_DATABASE_URL` owner role for `prisma migrate deploy`.

## Success Criteria

- [ ] `Analyte` + `AnalyteType` exist in schema and migration with RLS/GRANT.
- [ ] Integration tests cover structure, defaults, per-tenant uniqueness, RLS,
      fail-closed unscoped reads, cross-tenant isolation, and `quimia_app` CRUD.
- [ ] No UI, actions, audit writes, or reference ranges leak into this slice.
