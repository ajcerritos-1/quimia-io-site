# Verification Report: package-schema (Story 2.5, Slice 1/2)

## Verdict

**PASS** — `Package`, `PackageStudy`, and the relation-only `Study.packages`
back-reference ship with the locked contract, per-tenant `code` uniqueness,
composite tenant-scoped FKs with `ON DELETE RESTRICT`, explicit tenant-scoped
join, `ENABLE` + `FORCE` RLS + `tenant_isolation` policy + `quimia_app` grants,
and no seed data. Real-Postgres integration tests (schema, FK, M2M, RLS),
`tsc --noEmit`, `eslint`, `next build`, and the dev-database migration all pass.

## Metadata

| Field | Value |
|---|---|
| Change | `package-schema` (Story 2.5, slice 1/2 — schema, migration, composite FKs, RLS, integration tests) |
| Mode | Strict TDD (`vitest run`); integration RED→GREEN against real PostgreSQL |
| Repo / branch | `C:\QuimiaIO`, `dev` |
| Pre-change HEAD | `2df87f5` |
| Verification date | 2026-12-29 |

## Completeness

| Metric | Value |
|---|---|
| Tasks total | 15 |
| Tasks complete | 15 (`- [x]`) |
| Tasks remaining | 0 |
| Requirements (`package-catalog`) | 7 |
| Scenarios (`package-catalog`) | 20 |
| Scenarios executed PASS | 20 / 20 (real-DB integration + static checks) |

## Evidence (fresh runs)

| # | Command / Check | Exit / Result | Observed output |
|---|---|---|---|
| 1 | `npx prisma validate` / `npx prisma generate` | 0 | `The schema at prisma\schema.prisma is valid 🚀`; Prisma Client regenerated with `Package` / `PackageStudy` |
| 2 | RED — `package-schema.test.ts` on fresh disposable DB with the `_package` migration absent | 1 (expected) | `Tests 12 failed (12)`: `relation "public.package" does not exist` / `The table public.package does not exist` (Prisma `P2021`), `the _package migration exists: expected undefined to be defined` |
| 3 | GREEN — `package-schema.test.ts` (12), `package-fk.test.ts` (7), `package-m2m.test.ts` (2), `package-rls.test.ts` (6) on fresh disposable Neon dev DB/role (`prisma migrate deploy` applies 9 migrations, all runtime SQL via `quimia_app`) | 0 | `Test Files 4 passed (4)`, `Tests 27 passed (27)` (47.85s). First combined run was 26/27: the package-RLS test shared one transaction across two rejected WITH CHECK inserts so the second hit "current transaction is aborted"; test fixed to one transaction per attempt → 6/6 then fresh 4-file 27/27 |
| 4 | `npx prisma migrate deploy` (dev target via `DIRECT_DATABASE_URL`) | 0 | Applied `20261229100000_package/migration.sql`; `npx prisma migrate status` → `9 migrations found`, `Database schema is up to date!` |
| 5 | `npx vitest run` (full unit suite, after slice 2) | 0 | `Test Files 21 passed (21)`, `Tests 213 passed (213)` (Story 2.4 baseline 19 files / 198 tests + 15 new Package registry/schema tests) |
| 6 | `npx tsc --noEmit` | 0 | No diagnostics |
| 7 | `npm run lint` (`eslint`) | 0 | Clean: no errors/warnings |
| 8 | `npx next build` (dummy env) | 0 | Compiled in 5.0s, TypeScript in 5.7s, 11/11 static pages; route table includes `ƒ /configuracion/paquetes` |
| 9 | Regression integration — Story 2.2 Study suites (`study-schema`, `study-fk`, `study-m2m`, `study-rls`, `study-crud`) on fresh disposable DB | 0 | `Test Files 5 passed (5)`, `Tests 47 passed (47)` (130.01s) |
| 10 | Static checks | pass | 0 bare `prisma.package`/`prisma.packageStudy` in `src/`; migration contains no `INSERT INTO`/`COPY`; `Study` gained no column (only `packages PackageStudy[]`) |

> Integration harness note: Neon API branch credentials are absent locally, so a disposable database + temporary login role granted `quimia_app` was created on Neon `dev` (`options=-c role=quimia_app`), migrations were applied fresh with `prisma migrate deploy` by the owner URL, and all temporary databases/roles were dropped afterwards.

## Requirement → Scenario → Test Map

### `package-catalog` (7 requirements, 20 scenarios)

| Requirement | Scenario | Covering test | Result |
|---|---|---|---|
| R1 Locked Package contract | All columns match the locked schema | `package-schema > package has exactly the 10 locked columns, in contract order`, `patientConditions is the only nullable data column` | PASS |
| R1 | Defaults apply on create | `processDays defaults to 1, isActive to true, patientConditions to NULL` | PASS |
| R1 | Duplicate name is allowed | `a duplicate name with a different code is allowed` | PASS |
| R1 | Decimal(10,2) round-trips a price | `price 1234.56 round-trips with Decimal(10,2) fidelity` | PASS |
| R2 Code uniqueness per tenant | Duplicate code within a tenant is rejected | `a duplicate (tenantId, code) is rejected with 23505` | PASS |
| R2 | Same code across tenants is allowed | `the same code in another tenant is allowed (AD-8)`; action-level `createPackage ... allows same code in another tenant` in `package-crud.test.ts` | PASS |
| R3 Explicit tenant-scoped M2M | Two distinct studies yield two join rows | `package_study has exactly id, tenantId, packageId, studyId`, `uses the explicit package_study table and no implicit _PackageToStudy table`, `package-m2m > two distinct studies yield exactly two join rows` | PASS |
| R3 | Duplicate link is rejected | `package-m2m > a duplicate (packageId, studyId) link is rejected with 23505` | PASS |
| R3 | Cross-tenant link is impossible | `package-fk > tenant A's package_study cannot link tenant B's study (23503)`, `a package_study row in tenant A cannot reference a package in tenant B` | PASS |
| R3 | Package cannot reference a non-existent study | `package-fk > a missing study id is rejected with 23503` | PASS |
| R4 FK `onDelete: Restrict` | Deleting a package with links fails | `package-fk > deleting a package with links is refused with 23001 and keeps the join` | PASS |
| R4 | Deleting a study referenced by a package fails | `package-fk > deleting a study linked from a package is refused with 23001 and keeps the join` | PASS |
| R4 | A deactivated study remains linkable | `package-fk > a deactivated study remains linkable` | PASS |
| R5 RLS on both tables | Migration enables FORCE RLS and tenant_isolation policy | `package-rls > package and package_study have ENABLE + FORCE RLS and a tenant_isolation policy` | PASS |
| R5 | Unscoped app-role query is fail-closed | `an unscoped app-role SELECT is fail-closed on both tables` | PASS |
| R5 | Cross-tenant isolation holds | `tenant A's scoped session never sees tenant B rows on either table` | PASS |
| R5 | WITH CHECK rejects a cross-tenant insert | `tenant A's scoped session cannot insert a tenant-B package or package_study row (WITH CHECK 42501)` | PASS |
| R5 | quimia_app has full CRUD within its tenant | `quimia_app has SELECT/INSERT/UPDATE/DELETE grants on both tables`, `quimia_app has full CRUD within its tenant on both tables`; no bare `prisma.package`/`prisma.packageStudy` in `src/` | PASS |
| R6 Real-DB integration evidence | Mocked Prisma client is not accepted as RLS evidence | All 27 integration assertions run against real Postgres with no Prisma mocks (`fileParallelism: false`) | PASS |
| R7 No seed data | Migration contains no data statements | `package-schema > the _package migration contains no INSERT or COPY statements`, `a fresh tenant starts with zero packages through the scoped app role`; static check | PASS |

### Additional integration coverage

- `package_schema`: cuid2 ids are generated through the real `scoped()` wrapper for both `Package` and `PackageStudy` rows.
- `package_fk`: join resolves a package's linked studies with names in a single tenant-scoped query.
- `package_rls`: `pg_class.relrowsecurity` + `relforcerowsecurity` true and `pg_policies.tenant_isolation` USING/WITH CHECK include `app.tenant_id` on both tables.

## Correctness (Static Evidence)

| Area | Status | Notes |
|---|---|---|
| Prisma models | ✅ | `Package` (`@@map("package")`, 10 columns, `@@unique([tenantId, code])`, `@@unique([id, tenantId])`, `@@index([tenantId])`); `PackageStudy` (`@@map("package_study")`, 4 columns, `@@unique([packageId, studyId])`, `@@index([tenantId])`, composite FKs named `package_study_package_fkey` / `package_study_study_fkey`, both `onDelete: Restrict`); `Study.packages` relation-only back-reference. |
| Migration | ✅ | `prisma/migrations/20261229100000_package/migration.sql`: `CREATE TABLE` for both tables, indexes/unique keys, composite FKs, hand-appended `GRANT SELECT, INSERT, UPDATE, DELETE ... TO quimia_app`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy (`USING` + `WITH CHECK`) for both tables; no seed statements. |
| RLS/tenancy | ✅ | `quimia_app` full CRUD proven within tenant; unscoped reads fail closed on both tables; `FORCE RLS` subjects the owner too; cross-tenant inserts rejected `42501`; composite FK blocks cross-tenant links `23503`. |
| Referential integrity | ✅ | `ON DELETE RESTRICT` raises `23001` (`restrict_violation`) on deleting linked packages/studies; deactivated studies remain linkable. |
| Scope discipline | ✅ | No admin actions/UI/registry/route/audit in this slice; no `Study` column change; no altitude/tax/seed scope creep. |

## TDD Compliance (Strict TDD mode)

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | ✅ | Integration tests authored first; RED run with the migration withheld produced 12/12 failures on missing `public.package` relation/migration; GREEN after adding schema + migration. |
| All tasks have tests | ✅ | Column contract/defaults/Decimal/uniqueness/M2M/no-seed → `package-schema`; FKs/Restrict → `package-fk`; M2M cardinality → `package-m2m`; RLS/grants/CRUD → `package-rls`. |
| RED confirmed | ✅ | `relation "public.package" does not exist` / `The table public.package does not exist` (P2021) before migration; `_package migration exists` failed as expected. |
| GREEN confirmed | ✅ | 27/27 integration (4 files); Study regression 47/47; full unit 213/213; `tsc`, `eslint`, `next build` green. |
| Safety net | ✅ | Story 2.2 Study integration suites (`study-schema`, `study-fk`, `study-m2m`, `study-rls`, `study-crud`) still pass 47/47 with the new `Study.packages` back-relation. |

## Issues Found

### CRITICAL
None.

### WARNING
None (one test-side fix: RLS test initially shared a single transaction across two rejected WITH CHECK inserts, causing "current transaction is aborted" on the second; split into one transaction per attempt).

### SUGGESTION
- S1 — The ≥2 distinct-studies rule is an application-layer rule in slice 2 (design decision: a DB constraint cannot count join rows without triggers); the DB enforces FK integrity and duplicate-link uniqueness.
- S2 — `Package.price` is `Decimal(10,2)` MXN like `Study.price`; tax semantics for packages stay an Epic 6/owner decision.

## Skipped Dimensions

- Formal line/branch coverage: no coverage provider installed (`coverage_threshold: 0`).
- Full integration suite: intentionally not run (slow/transient Neon connectivity); all Package and Study catalog suites were run targeted.

## Final Verdict

**PASS** — Slice 1 satisfies all 7 `package-catalog` requirements (20/20 scenarios executed). Ready to archive.
