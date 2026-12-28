# Proposal: Analyte Reference Range Schema (Story 2.4, Slice 1/2)

> Change `analyte-range-schema` — the schema, RLS, and age/sex query substrate
> only. The inline range editor on the analyte list ships separately as
> `configuracion-analyte-ranges` (slice 2/2), mirroring the Story 2.3 split
> (`analyte-schema` + `configuracion-analyte-crud`) and Story 2.2 split.

## Intent

Story 2.4 (FR-7, FR-10) requires referenced-type analytes to carry multiple
reference ranges segmented by age (days / weeks / years) and sex, queryable by
age + sex so results-capture (Epic 7, FR-28) can resolve the correct interval.
That requires a tenant-owned `AnalyteRef` table, two small Postgres enums, the
composite tenant-scoped FK to `Analyte` prepared in Story 2.3 (ADR-3), RLS/
FORCE + grants, and a tested resolution query interface.

## Scope

### In Scope

- `AgeUnit` enum (`DAYS`, `WEEKS`, `YEARS`) and `Sex` enum (`M`, `F`).
- `AnalyteRef` model in `prisma/schema.prisma`: `id`, bare `tenantId`,
  `analyteId`, `ageMin`, `ageMax`, `ageUnit`, `sex?`, `vrLow`/`vrHigh` as
  `Decimal @db.Decimal(14, 6)`, timestamps; composite FK
  `(analyteId, tenantId) -> (id, tenantId)` `ON DELETE RESTRICT`; indexes;
  `@@map("analyte_ref")`.
- ONE migration (`prisma/migrations/<ts>_analyte_ref/migration.sql`) with
  `CREATE TYPE`, `CREATE TABLE`, `CHECK` constraints (`ageMin >= 0`,
  `ageMax >= ageMin`, `vrLow <= vrHigh`) and the hand-appended
  `GRANT SELECT, INSERT, UPDATE, DELETE` + `ENABLE/FORCE ROW LEVEL SECURITY` +
  `tenant_isolation` policy for `quimia_app`.
- Pure, client-safe range helpers (`ageToDays`, `rangesOverlap`, `matchesRange`
  — inclusive day-normalized intervals, `null` sex = both).
- Tenant-scoped query interface: `listAnalyteRanges(ctx, analyteId)` and
  `resolveAnalyteRange(ctx, { analyteId, age, ageUnit, sex })` so ranges are
  queryable by age + sex (FR-7).
- Unit tests for pure range helpers + integration tests against a real Neon
  database proving schema, constraints, composite FK, RLS, and resolution.

### Out of Scope

- Admin inline add/edit/delete actions, validation messages, UI, and audit
  writes — slice 2/2 (`configuracion-analyte-ranges`).
- Altitude dimension (FR-78, Phase 2) — no `altitude` column in Phase 1.
- `vrLow`/`vrHigh` columns on `Analyte` itself (story 2.3 deliberately omitted
  them; ranges live only in `AnalyteRef`).
- Per-range source/justification note (PRD review suggestion, not in scope).
- `Result` / results-capture integration, out-of-range highlighting (Epic 7).
- Seed data — every migration contains no INSERT/COPY.

## Capabilities

### New Capabilities

- `analyte-reference-ranges`: schema contract, enum values, composite tenant
  FK, RLS/GRANT, inclusive age/sex resolution semantics, and no-seed rule.

### Modified Capabilities

None (the existing `analyte-catalog` spec remains accurate; `Analyte` itself is
not altered).

## Approach

Follow the Story 2.3 schema pattern: add the Prisma enums/model, generate one
hand-adjusted owner-role migration, then expose read helpers through
`src/shared/db` `scoped()` only (AD-3). The FK targets `Analyte`'s existing
`@@unique([id, tenantId])` composite index; PostgreSQL RI bypasses RLS, so the
composite `(analyteId, tenantId)` FK is the tenant-isolation boundary for the
relationship (ADR-3). `onDelete: Restrict` preserves analyte history; admin
deactivation remains `isActive = false` on `Analyte`.

Age bounds are inclusive and stored as integer `ageMin`/`ageMax` plus `ageUnit`;
resolution normalizes both bounds and the patient age to days using fixed
constants (`DAYS=1`, `WEEKS=7`, `YEARS=365`) — deterministic and sufficient for
Phase 1. A range matches when the patient's normalized age lies within the
normalized inclusive interval and `sex` is either `NULL` (both) or equal to the
patient's sex. Overlap prevention is an application-layer rule in slice 2/2
(using the pure `rangesOverlap` helper), because intervals cross three age
units and the nullable `sex` scope; the DB enforces basic bounds via CHECK
constraints.

## Affected Areas

| Area | Impact |
|------|--------|
| `prisma/schema.prisma` | Modified — add `AgeUnit`, `Sex`, `AnalyteRef`, back-relation on `Analyte` |
| `prisma/migrations/<ts>_analyte_ref/migration.sql` | New — DDL + CHECKs + RLS/GRANT |
| `src/modules/catalog/analyte-range-utils.ts` + unit test | New — pure age/sex interval helpers |
| `src/modules/catalog/server/analyte-range-queries.ts` | New — scoped list/resolve queries |
| `tests/integration/catalog/analyte-range-{schema,rls,query}.test.ts` | New — real-DB evidence |
| `openspec/specs/analyte-reference-ranges/spec.md` | Canonical after archive |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Missing `FORCE RLS` / `GRANT` hand-edit | Med | Integration RLS test asserts both; copy `analyte` migration block verbatim |
| Cross-tenant `AnalyteRef` referencing another tenant's `Analyte` | Med | Composite FK `(analyteId, tenantId) -> (id, tenantId)` + integration test attempts cross-tenant insert through owner role |
| Age-unit conversion ambiguity | Low | Fixed constants documented in spec and unit-tested boundary cases; inclusive bounds |
| Decimal precision mismatch with `Analyte.decimals` up to 6 | Low | `Decimal(14, 6)` supports up to 6 fractional digits; slice 2 validation matches |
| Overlap ambiguity (both vs sex-specific, mixed units) | Med | Pure `rangesOverlap` helper unit-tested in this slice; actions enforce it transactionally in slice 2/2 |

## Rollback Plan

Greenfield table with no production data: `git revert` the slice commits and
drop the migration/table + enums via owner role (or delete the ephemeral test
branch). No existing `Analyte` columns change.

## Dependencies

- Story 2.3 slice 1/2 (`analyte-schema`) complete: `Analyte` with
  `@@unique([id, tenantId])` and migration applied.
- Reused: `scoped()`/`transaction()`, integration harness/fixtures, owner-role
  migration workflow (`DIRECT_DATABASE_URL`).

## Success Criteria

- [ ] `AnalyteRef`, `AgeUnit`, and `Sex` exist with the locked field contract
      and CHECK constraints.
- [ ] Composite tenant FK blocks cross-tenant references; parent delete restricted.
- [ ] `ENABLE` + `FORCE` RLS + `tenant_isolation` policy + `quimia_app` grant
      proven by integration tests (fail-closed, isolation, WITH CHECK, CRUD).
- [ ] `resolveAnalyteRange` returns the matching range by age + sex across
      DAYS/WEEKS/YEARS and returns null when none matches.
- [ ] Migration contains no INSERT/COPY; unit + integration tests green; `tsc`,
      `lint`, `next build` green.
