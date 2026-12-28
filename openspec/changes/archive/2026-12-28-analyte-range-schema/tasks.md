# Tasks: Analyte Reference Range Schema (Story 2.4, Slice 1/2)

Change: `analyte-range-schema` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: Prisma schema + one migration + pure helpers + scoped queries + tests.
No admin actions, inline UI, audit writes, altitude column, or seed data.

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` with scope, field contract, affected areas, rollback.
- [x] 1.2 Write `specs/analyte-reference-ranges/spec.md` (Given/When/Then, RFC 2119, RLS/AD-2/AD-3 implications).
- [x] 1.3 Write `design.md` (decisions traced to AD-2/AD-3/AD-4/ADR-3) and this `tasks.md`.

## Phase 2 — Pure helpers (unit TDD, RED first)

- [x] 2.1 Create `src/modules/catalog/analyte-range-utils.test.ts`: age-to-days
      conversion (DAYS/WEEKS/YEARS), inclusive bounds, mixed-unit overlap,
      sex-scope overlap (null compatible with M/F, M vs F disjoint), match
      semantics (null sex matches both, boundaries inclusive, out-of-range).
- [x] 2.2 Implement `src/modules/catalog/analyte-range-utils.ts` (client-safe:
      `AGE_UNIT_DAYS`, `ageToDays`, `rangesOverlap`, `matchesRange`,
      `compareDecimalStrings`/`formatDecimalString` as needed by values).

## Phase 3 — Integration tests first (RED)

- [x] 3.1 Create `tests/integration/catalog/analyte-range-schema.test.ts`:
      exact column contract/order, required/nullable split, enums accepted/
      rejected (`22P02`), CHECK constraints (`ageMin >= 0`, `ageMax >= ageMin`,
      `vrLow <= vrHigh`, `23514`), composite FK same-tenant accepted/cross-tenant
      rejected (`23503`), parent delete restricted (`23503`), decimal precision,
      migration contains no INSERT/COPY, fresh tenant zero ranges.
- [x] 3.2 Create `tests/integration/catalog/analyte-range-rls.test.ts`: ENABLE +
      FORCE RLS, `tenant_isolation` policy, unscoped `quimia_app` read
      fail-closed, cross-tenant isolation, WITH CHECK rejects foreign-tenant
      insert (`42501`), `quimia_app` full CRUD within tenant, migration applied
      by owner role.
- [x] 3.3 Create `tests/integration/catalog/analyte-range-query.test.ts`:
      `listAnalyteRanges` ordered/tenant-scoped; `resolveAnalyteRange` mixed
      units, inclusive boundaries, null-sex both, sex-specific, no match null,
      cross-tenant analyte returns empty/null; sex-specific precedence if
      overlapping data exists.

## Phase 4 — Schema + migration (GREEN)

- [x] 4.1 Add `AgeUnit`, `Sex`, `AnalyteRef` + `Analyte.ranges` back-relation
      to `prisma/schema.prisma` with composite FK and indexes.
- [x] 4.2 Create `prisma/migrations/<ts>_analyte_ref/migration.sql` with
      `CREATE TYPE`, `CREATE TABLE`, CHECKs, FK, indexes, and hand-appended
      `GRANT SELECT, INSERT, UPDATE, DELETE` + `ENABLE/FORCE ROW LEVEL SECURITY`
      + `CREATE POLICY tenant_isolation` on `analyte_ref`.
- [x] 4.3 Implement `src/modules/catalog/server/analyte-range-queries.ts`
      (`listAnalyteRanges`, `resolveAnalyteRange`) using `scoped()` only.
- [x] 4.4 Run `npx prisma generate` and apply the migration via
      `DIRECT_DATABASE_URL` on the target DB; confirm migrate status up to date;
      run unit + new integration tests green.

## Phase 5 — Verification

- [x] 5.1 `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npx next build` green.
- [x] 5.2 Run new integration tests against a real database (disposable DB/role
      on Neon dev if ephemeral branch API creds are absent) and record evidence.
- [x] 5.3 Write `verify-report.md` + `archive-report.md`; archive this change
      and create canonical `openspec/specs/analyte-reference-ranges/spec.md`.
