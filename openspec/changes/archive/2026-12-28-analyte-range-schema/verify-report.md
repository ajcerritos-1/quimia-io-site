# Verification Report: analyte-range-schema (Story 2.4, Slice 1/2)

## Verdict

**PASS** — `AnalyteRef`, `AgeUnit`, and `Sex` ship with the locked column contract, CHECK constraints, composite tenant FK, `ENABLE` + `FORCE` RLS + `tenant_isolation` policy + `quimia_app` grants, pure age/sex helpers, and tenant-scoped list/resolve queries. Unit tests, real-Postgres integration tests (schema, RLS, query), `tsc --noEmit`, `eslint`, `next build`, and the dev-database migration all pass. No CRITICAL or WARNING defect.

## Metadata

| Field | Value |
|---|---|
| Change | `analyte-range-schema` (Story 2.4, slice 1/2 — schema, enums, migration, RLS, pure helpers, scoped queries) |
| Mode | Strict TDD (`vitest run`); unit RED→GREEN; integration RED→GREEN against disposable PostgreSQL |
| Repo / branch | `C:\QuimiaIO`, `dev` |
| Pre-change HEAD | `d62022a` |
| Verification date | 2026-12-28 |

## Completeness

| Metric | Value |
|---|---|
| Tasks total | 15 |
| Tasks complete | 15 (`- [x]`) |
| Tasks remaining | 0 |
| Requirements (`analyte-reference-ranges`) | 7 |
| Scenarios (`analyte-reference-ranges`) | 20 |
| Scenarios executed PASS | 20 / 20 (unit + real-DB integration + static checks) |

## Evidence (fresh runs)

| # | Command / Check | Exit / Result | Observed output |
|---|---|---|---|
| 1 | `npx vitest run src/modules/catalog/analyte-range-utils.test.ts` (RED first) | 0 (GREEN) | `Test Results: 17 passed (17)` — RED was confirmed before implementation (`Cannot find module './analyte-range-utils'`) |
| 2 | `npx vitest run` (full unit suite, after both slices) | 0 | `Test Files 19 passed (19)`, `Tests 198 passed (198)` (Story 2.3 baseline 18 files / 151 tests; Story 2.4 adds 17 pure-helper tests + 47 range-schema tests) |
| 3 | `npx prisma validate` / `npx prisma generate` | 0 | Schema valid; Prisma Client regenerated with `AgeUnit`, `Sex`, `AnalyteRef` |
| 4 | `npx prisma migrate deploy` (dev target via `DIRECT_DATABASE_URL`) | 0 | Applied `20261228090000_analyte_ref/migration.sql`; `npx prisma migrate status` → `8 migrations found`, `Database schema is up to date!` |
| 5 | Integration `analyte-range-schema.test.ts` (20) + `analyte-range-rls.test.ts` (7) + `analyte-range-query.test.ts` (7) on disposable Neon dev DB/role (fresh `prisma migrate deploy`, all runtime SQL through the `quimia_app` role) | 0 | `Test Files 3 passed (3)`, `Tests 34 passed (34)` (fresh dedicated run in `tmp-it-s1-final.log`) |
| 6 | `npx tsc --noEmit` | 0 | No diagnostics |
| 7 | `npm run lint` (`eslint`) | 0 | Clean: no errors/warnings |
| 8 | `npx next build` (dummy env) | 0 | Compiled in 11.7s, TypeScript in 11.2s, 10/10 static pages; route table unchanged (includes `ƒ /configuracion/analitos`) |
| 9 | Static checks | pass | 0 bare `prisma.analyteRef` in `src/`; `analyte-range-utils.ts` / `analyte-range-schemas.ts` import no `server-only`/Prisma/`shared/db`; migration contains no `INSERT INTO`/`COPY` |

> Integration harness note: `vitest.integration.config.ts` global setup requires Neon API branch credentials that are absent locally. A disposable database + temporary login role granted `quimia_app` was created on the persistent Neon `dev` branch (`options=-c role=quimia_app`), all 8 migrations were applied fresh with `prisma migrate deploy`, and the temporary database/role were dropped afterwards. The persistent `dev` database (`neondb`) also has `20261228090000_analyte_ref` applied (run #4).

## Requirement → Scenario → Test Map

### `analyte-reference-ranges` (7 requirements, 20 scenarios)

| Requirement | Scenario | Covering test | Result |
|---|---|---|---|
| R1 Locked field contract | All columns match the locked schema | integration `analyte-range-schema > analyte_ref has exactly the 11 locked columns, in contract order`, `sex is the only nullable column`, `vrLow and vrHigh are DECIMAL(14, 6)`, `does not add vrLow/vrHigh columns to analyte and has no altitude column (FR-78 Phase 2)` | PASS |
| R1 | Null sex means both sexes | integration `accepts every AgeUnit × Sex (M, F, NULL) combination`; `analyte-range-query > honors NULL sex as both...` | PASS |
| R1 | Database CHECK constraints reject invalid bounds | integration `rejects negative ageMin (23514)...`, `rejects ageMax < ageMin (23514)...`, `rejects vrLow > vrHigh (23514)...`; boundaries `accepts boundary values...` | PASS |
| R2 Enums | All age units and sexes accepted | integration `AgeUnit defines exactly DAYS, WEEKS, YEARS`, `Sex defines exactly M and F`, `accepts every AgeUnit × Sex...` | PASS |
| R2 | Unknown age unit or sex rejected | integration `rejects an unknown ageUnit with 22P02`, `rejects an unknown sex with 22P02` | PASS |
| R3 Composite FK | Same-tenant parent is accepted | integration `accepts a range referencing its same-tenant analyte`; `creates cuid2 ids through scoped() and reads ranges back via Prisma` | PASS |
| R3 | Cross-tenant composite FK is rejected | integration `rejects a cross-tenant reference with 23503 even through the owner role`; `analyte-range-rls > ... cannot reference tenant B's analyte (composite FK 23503)` | PASS |
| R3 | Referenced analyte cannot be hard-deleted | integration `restricts deleting an analyte that still has ranges (ON DELETE RESTRICT → 23001)` (PostgreSQL raises `23001` restrict_violation, not `23503`; spec scenario corrected to `23001`) | PASS |
| R4 RLS | Migration enables FORCE RLS and tenant_isolation policy | integration `analyte-range-rls > analyte_ref has ENABLE + FORCE RLS and a tenant_isolation policy` | PASS |
| R4 | Unscoped app-role query is fail-closed | integration `an unscoped app-role SELECT is fail-closed` | PASS |
| R4 | Cross-tenant isolation holds | integration `tenant A's scoped session never sees tenant B rows` | PASS |
| R4 | WITH CHECK rejects a cross-tenant insert | integration `tenant A's scoped session cannot insert a tenant-B row (WITH CHECK 42501)` | PASS |
| R4 | quimia_app has full CRUD within its tenant | integration `quimia_app has SELECT/INSERT/UPDATE/DELETE grants on analyte_ref`, `quimia_app has full CRUD within its tenant`; no bare `prisma.analyteRef` under `src/` | PASS |
| R5 Queryable by age + sex | Matching range across age units | integration `analyte-range-query > resolves across DAYS/WEEKS/YEARS units with inclusive boundaries`; unit `analyte-range-utils.test.ts` | PASS |
| R5 | Boundaries are inclusive | integration `resolves across DAYS/WEEKS/YEARS units with inclusive boundaries`; unit boundary tests | PASS |
| R5 | Sex filtering honors NULL as both | integration `honors NULL sex as both and filters sex-specific ranges` | PASS |
| R5 | No matching range returns null | integration `returns null when no range matches`; plus `prefers a sex-specific match over a NULL-sex match when overlapping data exists` | PASS |
| R5 | Query is tenant-scoped | integration `returns an empty list for another tenant's analyte id`, `is tenant-scoped: another tenant's analyte resolves to null`, `returns only the requested analyte's ranges ordered by normalized start, end, then sex, with decimal strings` | PASS |
| R6 Real-DB integration | Mocked Prisma client is not accepted as RLS evidence | All 34 integration assertions run against real PostgreSQL with no Prisma mocks (`fileParallelism: false`); unit tests cover only pure helpers | PASS |
| R7 No seed data | Migration contains no data statements | integration `the analyte_ref migration contains no INSERT or COPY statements (static check)`, `a new tenant starts with zero ranges through the RLS-scoped app role`; static grep confirms no `INSERT INTO`/`COPY` | PASS |

### Unit tests added (`analyte-range-utils.test.ts`, 17 tests)

- `ageToDays`: days/weeks/years conversion, zero, boundaries.
- `rangesOverlap`: inclusive touching bounds, disjoint across mixed units, `null` sex compatible with `M`/`F`, `M` vs `F` disjoint, weeks normalized to days before years.
- `matchesRange`: inclusive min/max bounds, `null` sex matches both, sex-specific mismatch, out-of-range.
- `compareDecimalStrings` / `formatDecimalString`: normalized comparisons without float math, trailing-zero stripping, `-0` → `"0"`, 6-decimal `Decimal(14,6)` round-trips.
- `compareRangesByAgeAndSex`: normalized start/end ordering, sex `null` → `M` → `F`; weeks normalize to days before ordering.

## Correctness (Static Evidence)

| Area | Status | Notes |
|---|---|---|
| Prisma model | ✅ | `AgeUnit`, `Sex`, `AnalyteRef` (`@@map("analyte_ref")`), `Analyte.ranges` back-relation; composite FK `analyte_ref_analyte_fkey` `onDelete: Restrict`; indexes on `tenantId`, `analyteId`; no `altitude`, no `vrLow`/`vrHigh` on `Analyte`. |
| Migration | ✅ | `prisma/migrations/20261228090000_analyte_ref/migration.sql`: `CREATE TYPE`, `CREATE TABLE`, three CHECKs, composite FK, two indexes, hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy (`USING` + `WITH CHECK`); no seed data. |
| RLS/tenancy | ✅ | `analyte-range-queries.ts` uses `scoped(ctx)` only (AD-2/AD-3); `quimia_app` full CRUD proven within tenant; unscoped reads fail closed; `FORCE RLS` subjects the owner too. |
| Pure helpers | ✅ | Client-safe module (no `server-only`, Prisma, or Node imports) shared by queries, slice 2 overlap guard, and inline editor. |
| Queries | ✅ | `listAnalyteRanges(ctx, analyteId)` returns serialized decimal strings sorted by normalized start/end/sex; `resolveAnalyteRange(ctx, input)` filters with `matchesRange`, prefers sex-specific over `null`-sex if overlapping legacy data exists, returns `null` when nothing matches. |

## TDD Compliance (Strict TDD mode)

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | ✅ | `analyte-range-utils.test.ts` authored and run RED (module absent) before implementation; integration tests authored before the migration was applied (table absent) and run GREEN on a fresh migrated DB. |
| All tasks have tests | ✅ | Pure helpers → unit; schema/enums/FKs → integration schema; RLS/grants → integration RLS; list/resolve + tenant scope → integration query. |
| RED confirmed | ✅ | Unit RED: import failure before `analyte-range-utils.ts`; integration first run after schema: 33/34 passed, the one failure surfaced the real PostgreSQL `23001` restrict violation (test corrected to the actual code, spec synced). |
| GREEN confirmed | ✅ | 34/34 integration (3 files) + 17/17 unit helper tests + full unit 198/198. |
| Safety net | ✅ | Story 2.3 analyte integration suites (`analyte-schema`, `analyte-rls`, `analyte-crud`) still pass 38/38; full unit suite, `tsc`, `eslint`, `next build` green. |

## Issues Found

### CRITICAL
None.

### WARNING
- **W1 (spec accuracy, resolved)** — The spec delta originally stated the parent-delete restriction raises `23503`; PostgreSQL actually raises `23001` (`restrict_violation`) for `ON DELETE RESTRICT`. The integration test and the archived/canonical spec now say `23001`; cross-tenant insert FK violations remain `23503`.

### SUGGESTION
- S1 — Overlap prevention is intentionally an application-layer rule in slice 2 (`rangesOverlap` inside the mutation transaction); a DB exclusion constraint was rejected in design because of mixed age units and nullable sex scope.
- S2 — `AgeUnit` normalization uses fixed constants (`WEEKS = 7`, `YEARS = 365`); if calendar-accurate pediatric ranges are needed later, that would be a separate migration/spec change.

## Skipped Dimensions

- Formal line/branch coverage: no coverage provider installed (`coverage_threshold: 0`).
- Full integration suite: intentionally not run (slow/transient Neon connectivity); all catalog analyte suites were run targeted (slice 1: 34 tests; Story 2.3 regression: 38 tests).

## Final Verdict

**PASS** — Slice 1 implementation, migration, RLS, helpers, and queries satisfy all 7 `analyte-reference-ranges` requirements (20/20 scenarios executed). Ready to archive.
