# Design: Analyte Catalog Schema (Story 2.3, Slice 1/2)

> Technical design for the `Analyte` + `AnalyteType` schema substrate and its
> migration. Schema + one migration + integration tests only — no UI, actions,
> route, registry, audit write path, or seed data (slice 2/2
> `configuracion-analyte-crud`). Every structural decision traces to the
> bound AD in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Add one tenant-owned table (`analyte`) and one Postgres enum (`AnalyteType`),
then hand-append the RLS/GRANT block to the generated migration. All DDL flows
through **one** owner-role migration; all runtime access keeps flowing through
`src/shared/db` (`scoped()`/`transaction()`), whose model-agnostic wrapper
needs zero changes.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Naming / type enum | Prisma enum `AnalyteType { NUMERIC TEXT CALCULATION IMAGE DOCUMENT REFERENCED }` | free-text `String` type; Spanish values | Matches maestro §9.2 and Story 2.3 result-type list; DB rejects typos. Integer codes hurt readability and audit snapshots |
| Unique key | `@@unique([tenantId, code])`; `name` not unique | unique `(tenantId, name)` | `code` is the formula reference identifier (ADR-8 per-tenant uniqueness, Study precedent D7). Labs may share display names across methods |
| Composite target | `@@unique([id, tenantId])` | omit until Story 2.4 | Index-only, zero column cost; prepares the ADR-3 composite FK target that Story 2.4's `AnalyteRef` needs |
| Reference ranges | Deferred — no `vrLow`/`vrHigh` columns, no `AnalyteRef` table | include simple `vrLow`/`vrHigh` now | Story 2.4 (FR-7/FR-10) owns age/sex-segmented reference ranges and inline editing; adding ad-hoc columns now would duplicate/conflict with 2.4. `formula`/`defaultValue` are modelled as `String?` |
| Formula storage | `formula String?` (free text at DB level) | expression type / JSON AST column | Syntax and code-existence validation happen in the application at save time (slice 2/2) so the grammar can evolve without migrations; evaluation is Epic 7 (FR-28) |
| RLS posture | `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy on `current_setting('app.tenant_id', true)`, full CRUD `GRANT` to `quimia_app` | RLS disabled / owner bypass | AD-2/AD-3; Fail-closed `current_setting(..., true)` returns NULL when unset, matching `study`/catalog tables. `tenant` is RLS-exempt (D3) — analyte is tenant-owned, so it MUST be RLS-protected |
| FK to `Tenant` | None (bare `tenantId`) | `@relation` to `Tenant` | AuditLog / Study / supporting-catalog precedent (AD-2/AD-3, D3) — avoids cross-table RI bypassing RLS and avoids cascade semantics tied to `tenant` |
| Lifecycle | `isActive Boolean @default(true)`, no hard delete | deletedAt / hard delete | Deactivate-not-delete contract shared with supporting catalogs/Study |
| `decimals` column | `Int @default(2)` (0..6 enforced at app layer in slice 2/2) | Postgres check constraint | Matches Study `processDays` precedent; validation is owned by Zod so user sees a field error, not a 500 |

## Interfaces / Contracts

```prisma
enum AnalyteType {
  NUMERIC
  TEXT
  CALCULATION
  IMAGE
  DOCUMENT
  REFERENCED
}

model Analyte {
  id           String      @id @default(cuid(2))
  tenantId     String
  code         String
  name         String
  description  String?
  type         AnalyteType
  unit         String?
  decimals     Int         @default(2)
  defaultValue String?
  formula      String?
  isActive     Boolean     @default(true)
  createdAt    DateTime    @default(now())
  updatedAt    DateTime    @updatedAt

  @@unique([tenantId, code])
  @@unique([id, tenantId])
  @@index([tenantId])
  @@map("analyte")
}
```

Migration (`prisma/migrations/<ts>_analyte/migration.sql`):
`CREATE TYPE "AnalyteType" AS ENUM (...)`, `CREATE TABLE "analyte" (...)` with
`DEFAULT 2` / `DEFAULT true` / `DEFAULT CURRENT_TIMESTAMP`, unique + tenant
indexes, then hand-appended:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON "analyte" TO quimia_app;
ALTER TABLE "analyte" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analyte" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "analyte"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
```

## Data Flow

```
Slice 2/2 action (scoped transaction)
  ├─ create: INSERT analyte (tenantId from actor; RLS WITH CHECK) + ANALYTE_CREATED audit
  └─ update: SELECT/UPDATE within RLS (+ ANALYTE_UPDATED audit)
Epic 7 capture: reads analyte by tenant (scoped) and evaluates formula client-side/server-side
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add `AnalyteType` enum + `Analyte` model |
| `prisma/migrations/<ts>_analyte/migration.sql` | Create | DDL + RLS/GRANT block |
| `tests/integration/catalog/analyte-schema.test.ts` | Create | Column contract, enum, defaults, uniqueness, migration static check |
| `tests/integration/catalog/analyte-rls.test.ts` | Create | FORCE RLS, fail-closed, isolation, WITH CHECK, quimia_app CRUD |

## Testing Strategy (strict TDD: RED first)

- Author integration tests before applying the migration (table absent → RED),
  then add schema/migration and apply to an ephemeral branch (or the configured
  dev branch) to go GREEN. A mocked Prisma client is never accepted as RLS
  evidence. Integration suite requires `NEON_API_KEY`, `NEON_PROJECT_ID`, and
  `NEON_PARENT_BRANCH_ID` for the ephemeral harness; the migration itself is
  verified on Neon `dev` via `DIRECT_DATABASE_URL`.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy the `study` block shape verbatim |
| Enum value mismatch with downstream Epic 7 | Low | Values locked to maestro §9.2 / FR-28 |
| Scope creep into Story 2.4 ranges | Med | Explicit non-goal in proposal/spec; no `AnalyteRef`/range columns here |

## Rollback Plan

Greenfield: owner drops `analyte` then `AnalyteType` (or deletes the ephemeral
branch). No existing table/data touched; no consumers exist yet.
