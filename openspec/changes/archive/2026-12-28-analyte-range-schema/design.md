# Design: Analyte Reference Range Schema (Story 2.4, Slice 1/2)

> Technical design for `AnalyteRef`, `AgeUnit`, and `Sex` schema substrate,
> migration, pure interval helpers, and tenant-scoped resolution queries.
> Schema + one migration + helpers/queries + tests only — no admin actions,
> inline UI, or audit write path (slice 2/2 `configuracion-analyte-ranges`).
> Every structural decision traces to a bound AD in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Add one tenant-owned child table (`analyte_ref`) plus two Postgres enums
(`AgeUnit`, `Sex`). `AnalyteRef` references `Analyte` through the existing
`@@unique([id, tenantId])` composite target via `(analyteId, tenantId)` with
`onDelete: Restrict` (ADR-3). One owner-role migration carries DDL, CHECK
constraints, and the hand-appended RLS/GRANT block. All runtime access flows
through `src/shared/db` `scoped()`/`transaction()` (AD-3), so the wrapper needs
no changes.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Age unit representation | Prisma enum `AgeUnit { DAYS WEEKS YEARS }` | free-text `String` (`"days"`, `"weeks"`, `"years"`) | DB rejects typos; matches `AnalyteType` enum precedent; Spanish labels live in client-safe schema module (slice 2/2) |
| Sex representation | Prisma enum `Sex { M F }`, nullable `sex` on `AnalyteRef` | `MALE`/`FEMALE`; `"both"` sentinel value; non-null default | Matches maestro §9 `Sex { M F }`; NULL = both sexes keeps a single row for shared ranges; slice 2 maps "Ambos" → `null` |
| Tenant ownership | Bare `tenantId` (no FK to `Tenant`), `@@index([tenantId])` | relation to `Tenant` | AuditLog/Study/Analyte precedent (AD-2/AD-3) — avoids tenant cascade semantics; RLS is isolation boundary |
| Parent FK | Composite `(analyteId, tenantId) -> Analyte(id, tenantId)`, `onDelete: Restrict` | single-column `analyteId -> Analyte(id)` | PostgreSQL RI bypasses RLS, so composite FK is required to stop cross-tenant references (ADR-3); Restrict mirrors deactivate-not-delete (ADR-6) — `Analyte` is never hard-deleted while ranges exist |
| Bounds storage | `ageMin Int`, `ageMax Int`, `ageUnit AgeUnit`, both required | nullable `ageMax` for open-ended; storing normalized days only | Matches maestro §9 `AnalyteRef` draft (AD-4 ratified base ERD); inclusive bounds; open-ended ranges can use a practical max or `ageMin == ageMax` style; Phase 1 keeps the ratified shape |
| Range decimals | `vrLow`/`vrHigh` `Decimal @db.Decimal(14, 6)`, required | float/double; `Decimal(10,2)`; nullable bounds | Numeric clinical intervals need exact decimal; `Analyte.decimals` accepts up to 6 fractional digits, so 6 fractional digits align; 8 integer digits cover any plausible lab value |
| DB CHECK constraints | Hand-appended `CHECK ("ageMin" >= 0)`, `CHECK ("ageMax" >= "ageMin")`, `CHECK ("vrLow" <= "vrHigh")` | app-only validation | Defense in depth for direct SQL/owner writes and integration proof; user-facing field errors still come from Zod in slice 2 |
| Altitude column | Omitted in Phase 1 | add nullable `altitude String?` from maestro draft now | FR-78 altitude engine is explicitly Phase 2; unused column would invite accidental scope creep and no consumer exists. Can be added by a future migration |
| Overlap uniqueness | Application-layer rule in slice 2 using pure `rangesOverlap` helper; no DB exclusion constraint | DB exclusion constraint using `int4range`; unique `(analyteId, sex, ageMin, ageMax, ageUnit)` | Units mix (DAYS/WEEKS/YEARS) and `sex NULL` overlaps both M/F, which a simple unique index cannot express; Postgres exclusion on expression is possible but complicates migrations and error mapping. Pure helper is unit-tested and actions check it inside the same transaction |
| Age normalization | Fixed `AGE_UNIT_DAYS = { DAYS: 1, WEEKS: 7, YEARS: 365 }` | calendar-aware years/months; store normalized days | Deterministic, client-safe, testable; Phase 1 only needs days/weeks/years per FR-7; used identically by overlap check and resolution |
| RLS posture | `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy on `current_setting('app.tenant_id', true)`, full CRUD `GRANT` to `quimia_app` | RLS disabled / owner bypass | AD-2/AD-3; mirrors `analyte` migration. Child ranges are deleted individually by admin actions, so DELETE grant is required |
| Resolution query | `listAnalyteRanges(ctx, analyteId)` + `resolveAnalyteRange(ctx, { analyteId, age, ageUnit, sex })` in `server/analyte-range-queries.ts` via `scoped(ctx)` | filter only in SQL with unit math; no public query | Scoped query fetches only that analyte's ranges (RLS-enforced) and filters with shared pure `matchesRange`; one pure semantics path for UI, overlap check, and Epic 7 |
| Decimal serialization | Ship `decimalToString()` helper in `analyte-range-utils.ts` (pure) if needed | rely on Prisma Decimal JSON | Prisma `Decimal` cannot cross the Server→Client boundary; slice 2 serializes `vrLow`/`vrHigh` as normalized decimal strings via shared helper |

## Interfaces / Contracts

```prisma
enum AgeUnit {
  DAYS
  WEEKS
  YEARS
}

enum Sex {
  M
  F
}

model Analyte {
  // ...existing fields unchanged...
  ranges AnalyteRef[]
}

model AnalyteRef {
  id        String    @id @default(cuid(2))
  tenantId  String
  analyteId String
  ageMin    Int
  ageMax    Int
  ageUnit   AgeUnit
  sex       Sex?
  vrLow     Decimal   @db.Decimal(14, 6)
  vrHigh    Decimal   @db.Decimal(14, 6)
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt

  analyte Analyte @relation(fields: [analyteId, tenantId], references: [id, tenantId], onDelete: Restrict, map: "analyte_ref_analyte_fkey")

  @@index([tenantId])
  @@index([analyteId])
  @@map("analyte_ref")
}
```

Migration (`prisma/migrations/<ts>_analyte_ref/migration.sql`):

```sql
CREATE TYPE "AgeUnit" AS ENUM ('DAYS', 'WEEKS', 'YEARS');
CREATE TYPE "Sex" AS ENUM ('M', 'F');
CREATE TABLE "analyte_ref" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "analyteId" TEXT NOT NULL,
  "ageMin" INTEGER NOT NULL,
  "ageMax" INTEGER NOT NULL,
  "ageUnit" "AgeUnit" NOT NULL,
  "sex" "Sex",
  "vrLow" DECIMAL(14,6) NOT NULL,
  "vrHigh" DECIMAL(14,6) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "analyte_ref_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "analyte_ref_age_min_check" CHECK ("ageMin" >= 0),
  CONSTRAINT "analyte_ref_age_bounds_check" CHECK ("ageMax" >= "ageMin"),
  CONSTRAINT "analyte_ref_value_bounds_check" CHECK ("vrLow" <= "vrHigh"),
  CONSTRAINT "analyte_ref_analyte_fkey" FOREIGN KEY ("analyteId", "tenantId")
    REFERENCES "analyte"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "analyte_ref_tenantId_idx" ON "analyte_ref"("tenantId");
CREATE INDEX "analyte_ref_analyteId_idx" ON "analyte_ref"("analyteId");

-- Hand-appended (AD-2/AD-3). Owner/migration role only.
GRANT SELECT, INSERT, UPDATE, DELETE ON "analyte_ref" TO quimia_app;
ALTER TABLE "analyte_ref" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analyte_ref" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "analyte_ref"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
```

## Interfaces / Contracts (TypeScript)

```ts
// src/modules/catalog/analyte-range-utils.ts  (client-safe, no server-only)
export const AGE_UNIT_DAYS = { DAYS: 1, WEEKS: 7, YEARS: 365 } as const;
export type AgeUnitValue = keyof typeof AGE_UNIT_DAYS;
export type SexValue = "M" | "F";

export function ageToDays(age: number, unit: AgeUnitValue): number;
export function rangesOverlap(
  a: { ageMin: number; ageMax: number; ageUnit: AgeUnitValue; sex: SexValue | null },
  b: { ageMin: number; ageMax: number; ageUnit: AgeUnitValue; sex: SexValue | null },
): boolean;
export function matchesRange(
  range: { ageMin: number; ageMax: number; ageUnit: AgeUnitValue; sex: SexValue | null },
  patient: { age: number; ageUnit: AgeUnitValue; sex: SexValue },
): boolean;
```

```ts
// src/modules/catalog/server/analyte-range-queries.ts  (server-only, scoped)
export type SerializedAnalyteRangeRow = {
  id: string;
  analyteId: string;
  ageMin: number;
  ageMax: number;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
  vrLow: string;
  vrHigh: string;
};

export async function listAnalyteRanges(
  ctx: TenantContext,
  analyteId: string,
): Promise<SerializedAnalyteRangeRow[]>;

export async function resolveAnalyteRange(
  ctx: TenantContext,
  input: {
    analyteId: string;
    age: number;
    ageUnit: AgeUnitValue;
    sex: SexValue;
  },
): Promise<SerializedAnalyteRangeRow | null>;
```

`rangesOverlap` semantics: sex scopes are compatible when either is `null` or
both are equal; intervals overlap when
`a.ageMinDays <= b.ageMaxDays && b.ageMinDays <= a.ageMaxDays` (inclusive).
`matchesRange`: `ageToDays(patient.age, patient.ageUnit)` lies within
`[ageToDays(range.ageMin, range.ageUnit), ageToDays(range.ageMax, range.ageUnit)]`
and `range.sex === null || range.sex === patient.sex`.

## Data Flow

```mermaid
sequenceDiagram
  participant Caller as Admin UI / Epic 7 capture
  participant Q as analyte-range-queries (server-only)
  participant DB as scoped(ctx) Prisma wrapper
  participant PG as Neon Postgres (RLS)
  Caller->>Q: resolveAnalyteRange(ctx, {analyteId, age, ageUnit, sex})
  Q->>DB: analyteRef.findMany({ where: { analyteId } })
  DB->>PG: BEGIN; SET LOCAL app.tenant_id/app.role; SELECT ...
  PG-->>DB: rows filtered by tenant_isolation
  DB-->>Q: rows
  Q-->>Caller: matching range (sex-specific first) or null
```

```
Slice 2/2 create/update/delete action (scoped transaction)
  ├─ validate analyte is REFERENCED, range shape, no overlap (rangesOverlap)
  ├─ INSERT/UPDATE/DELETE analyte_ref (tenantId from actor; RLS WITH CHECK)
  └─ writeAuditLog(...) in same transaction (FR-10, AD-4/AD-10)

Epic 7 results-capture
  └─ resolveAnalyteRange(ctx, patient age/sex) → vrLow/vrHigh for Normal/Low/High
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `prisma/schema.prisma` | Modify | Add `AgeUnit`, `Sex`, `AnalyteRef`, `Analyte.ranges` back-relation |
| `prisma/migrations/<ts>_analyte_ref/migration.sql` | Create | DDL + CHECKs + RLS/GRANT block |
| `src/modules/catalog/analyte-range-utils.ts` | Create | Pure unit conversion, overlap, match, decimal helpers |
| `src/modules/catalog/analyte-range-utils.test.ts` | Create | Unit TDD for inclusive bounds, mixed units, overlap, sex scope |
| `src/modules/catalog/server/analyte-range-queries.ts` | Create | `listAnalyteRanges`, `resolveAnalyteRange` via `scoped()` |
| `tests/integration/catalog/analyte-range-schema.test.ts` | Create | Columns, enums, CHECKs, composite FK, no seed |
| `tests/integration/catalog/analyte-range-rls.test.ts` | Create | FORCE RLS, fail-closed, isolation, WITH CHECK, `quimia_app` CRUD |
| `tests/integration/catalog/analyte-range-query.test.ts` | Create | List/resolve by age+sex, mixed units, boundaries, tenant scope |

## Testing Strategy (strict TDD: RED first)

- Unit-test `analyte-range-utils.ts` first (RED), then implement.
- Author integration tests before applying the migration (table absent → RED),
  then add schema/migration and apply with the owner role to go GREEN. A mocked
  Prisma client is never accepted as RLS evidence.
- Harness note: project integration global setup normally requires Neon API
  branch credentials; locally a disposable database + temp role on the Neon
  `dev` branch with `GRANT quimia_app TO <temp_role>` and
  `options=-c role=quimia_app` runs the exact same RLS/grants path. Always drop
  the temp database/role after the run.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy `analyte` migration block verbatim |
| Cross-tenant FK leak | Med | Composite `(analyteId, tenantId)` FK + integration test through owner role |
| Age-unit conversion off-by-one | Low | Inclusive bounds unit-tested at min/max, mixed units, and one step outside |
| Decimal precision loss | Low | `Decimal(14,6)` + pure string validation/serialization; integration checks stored precision |
| Scope creep into inline UI/audit | Med | Explicit non-goal in proposal/spec; no actions/UI here |

## Rollback Plan

Greenfield table with no existing consumers: drop `analyte_ref`, then
`AgeUnit` and `Sex` enums via owner role (plus generated migration rollback in
`git revert`). No `Analyte` columns change; migration contains no seed data.
