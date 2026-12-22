# Verification Report

## Verdict

**PASS**

## Metadata

| Field | Value |
|---|---|
| Change | `study-schema` (Story 2.2, slice 1/2 — Study / StudyContainer schema, migration `20261016133000_study`, RLS FORCE, composite FKs, M2M) |
| Mode | Strict TDD, interactive; artifact store hybrid (OpenSpec files + Engram) |
| Repo | `quimia-io-site` (`C:\Projects\QuimiaIO`) |
| Branch | `dev` |
| HEAD | `66423cd` |
| Verified commits for this change | `3cca4e6` feat(catalog): add study and study-container schema with composite tenant keys; `d3bd702` docs(architecture): ratify AD-21 container/tube catalog and label cardinality; `2d04401` docs(sdd): add study-schema planning artifacts (Story 2.2, slice 1/2); `9abea82` merge: study-schema PR 1 (Story 2.2, slice 1/2); `7053cee` test(catalog): prove study RLS, composite FK, and M2M guarantees; `fd93bcf` docs(sdd): mark study-schema Phase 4-5 verified |
| Verification date | 2026-12-22 |

Scope note: the archived sibling change `configuracion-study-crud` (`openspec/changes/archive/2026-12-22-configuracion-study-crud/`, commit `66423cd`) is a separate change and was not re-verified here.

## Completeness

| Metric | Value |
|---|---|
| Tasks total | 33 |
| Tasks complete | 33 |
| Tasks remaining | 0 |
| Delta-spec requirements | 11 (`study-catalog` 10, modified `supporting-catalogs` 1) |
| Delta-spec scenarios | 41 (`study-catalog` 34, `supporting-catalogs` 7) |
| Scenarios COMPLIANT | 36 |
| Scenarios PARTIAL | 5 |
| Scenarios UNTESTED | 0 |

Phases 1 through 5 are all checked in `tasks.md` (33/33 `[x]`).

## Evidence (Fresh Run)

| # | Command / Check | Exit / Result | Observed output |
|---|---|---|---|
| 1 | `npx prisma validate` | exit 0 | `The schema at prisma\schema.prisma is valid` |
| 2 | `npx vitest run` (unit) | exit 0 | `Test Files 14 passed (14)`, `Tests 93 passed (93)`, 3.11s |
| 3 | `npx tsc --noEmit` | exit 0 | no diagnostics |
| 4 | `npx next build` | exit 0 | compiled in 13.2s; TypeScript finished in 8.2s; `Generating static pages (9/9)`; route table includes `/configuracion/estudios` (from the sibling archived change, see Non-goals) |
| 5 | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-schema.test.ts tests/integration/catalog/study-fk.test.ts tests/integration/catalog/study-m2m.test.ts tests/integration/catalog/study-rls.test.ts` | exit 0 | `Test Files 4 passed (4)`, `Tests 26 passed (26)` (schema 12, fk 7, m2m 2, rls 5), 57.83s; ephemeral branch created from parent, `prisma migrate deploy` applied `20261016133000_study`, branch deleted by globalSetup teardown |
| 6 | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/container-color.test.ts tests/integration/catalog/catalog-schema.test.ts` | exit 0 | `Test Files 2 passed (2)`, `Tests 12 passed (12)` (container-color 3, catalog-schema 9), 20.87s |
| 7 | `npx eslint` on the 7 study/catalog test files | exit 0 | no errors, no warnings |
| 8 | Neon branch count before runs | 5 | `production`, `dev`, `vercel-dev`, `preview/main`, `preview/feat/study-schema-pr1` |
| 9 | Neon branch count after runs | 5 | identical list; zero `test-*` branches leaked; below the free-tier cap of 10 |
| 10 | Raw-byte + static DDL check on `prisma/migrations/20261016133000_study/migration.sql` | pass | `CR_BYTES=0` (LF), `git ls-files --eol` reports `w/lf`; exactly 2 `FORCE ROW LEVEL SECURITY`; exactly 2 `CREATE POLICY`; 6 `ADD CONSTRAINT ... FOREIGN KEY`; 0 `DROP`; 0 `INSERT INTO`; 0 `COPY`; no GRANT or RLS alteration on `container` |
| 11 | Schema / spine / non-goal static inspection | pass | `prisma/schema.prisma` matches design model definitions; AD-21 heading appears once in `ARCHITECTURE-SPINE.md` at line 114 between AD-12 (line 108) and Dependency direction (line 124); ERD `tubeType` bullet struck through at line 246; study-schema commits contain no `src/` path and no route |
| 12 | `gentle-ai sdd-status study-schema --cwd . --json` (before report) | exit 0 | `artifacts.verifyReport: missing`, `nextRecommended: verify`, `blockedReasons: []` |

No command required a retry. The ephemeral Neon branch connect and `migrate deploy` succeeded on the first attempt in both integration runs.

## Environment Blockers

None. All six behavioural test files ran against a real ephemeral Neon branch with no mocked Prisma client. No connection errors (`P1001`, `ENOTFOUND`, `Connection terminated unexpectedly`) occurred.

## Requirement to Scenario to Test Map

Legend: COMPLIANT = covering test passed at runtime; PARTIAL = covering test passed with a documented partial or structural scope; UNTESTED = no covering test found.

### `study-catalog` delta (10 requirements, 34 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| R1 Study Model Follows the Locked Field Contract | All columns match the locked schema | `study-schema.test.ts > study has exactly the 20 spec R1 columns, in contract order`; `... required/nullable split matches spec R1`; `... study_container has exactly id, tenantId, studyId, containerId` | COMPLIANT |
| R1 | Same name within a tenant is allowed | `study-schema.test.ts > a duplicate name with a different code is allowed (name is not unique, D7)` | COMPLIANT |
| R1 | Defaults apply on create | `study-schema.test.ts > processDays=1, isActive=true, tax=false, and the four print flags=false on insert` | COMPLIANT |
| R1 | equipmentId may be NULL | `study-schema.test.ts > equipmentId NULL and patientConditions NULL are accepted (D8)` | COMPLIANT |
| R1 | Decimal(10,2) round-trips a price | `study-schema.test.ts > price 1234.56 round-trips with Decimal(10,2) fidelity (NFR-9)` | COMPLIANT |
| R2 Study Selects Its Catalogs by Foreign Key, Never Free Text | Study resolves against its catalog rows | `study-fk.test.ts > a study referencing all five catalogs resolves each one` | COMPLIANT |
| R2 | FK to a non-existent catalog row is rejected | `study-fk.test.ts > a methodId pointing at a non-existent row is rejected with 23503` | PARTIAL |
| R2 | Study cannot reference another tenant's catalog row | `study-fk.test.ts > tenant A's study cannot reference tenant B's Method (23503)` | COMPLIANT |
| R3 FK onDelete Restrict Enforces Deactivate-Not-Delete | Deleting a referenced catalog row is refused | `study-fk.test.ts > deleting a Method referenced by a Study is refused with 23001` | COMPLIANT |
| R3 | No cascade delete of a referenced catalog row | `study-fk.test.ts > deleting a Container referenced by a Study is refused with 23001 and keeps the link` | COMPLIANT |
| R3 | A deactivated catalog row remains referenceable | `study-fk.test.ts > a deactivated catalog row remains referenceable` | COMPLIANT |
| R4 code Uniqueness Is Per Tenant (AD-8) | Duplicate code within a tenant rejected | `study-schema.test.ts > a duplicate (tenantId, code) within one tenant is rejected with 23505` | COMPLIANT |
| R4 | Same code across tenants allowed | `study-schema.test.ts > the same code in another tenant is allowed (AD-8 per-tenant uniqueness)` | COMPLIANT |
| R4 | Duplicate name within a tenant allowed | `study-schema.test.ts > a duplicate name with a different code is allowed (name is not unique, D7)` | COMPLIANT |
| R5 Study to Container Is an Explicit Tenant-Scoped Many-to-Many | Two distinct containers yield two join rows | `study-m2m.test.ts > two distinct containers yield exactly two join rows` | COMPLIANT |
| R5 | Duplicate link rejected | `study-m2m.test.ts > a duplicate (studyId, containerId) link is rejected with 23505` | COMPLIANT |
| R5 | Implicit join table is not used | `study-schema.test.ts > the join is the explicit study_container table and no implicit _StudyToContainer exists (R5)` | COMPLIANT |
| R5 | Cross-tenant link is impossible | `study-fk.test.ts > tenant A's study_container cannot link tenant B's Container (23503)` | COMPLIANT |
| R6 Container Exposes a Nullable Color for Label Printing (AD-21) | Container stores a color value | `container-color.test.ts > a tube container "tubo lila EDTA" persists color "lila"` | COMPLIANT |
| R6 | Color is NULL for non-tube containers | `container-color.test.ts > a non-tube container "Frasco" created without color stores NULL` | COMPLIANT |
| R6 | Color addition needs no new grant | `container-color.test.ts > quimia_app reads and writes color with no new GRANT and no new policy` | COMPLIANT |
| R7 Study Lifecycle Uses Active Deactivate-Not-Delete | isActive defaults true | `study-schema.test.ts > processDays=1, isActive=true, tax=false, and the four print flags=false on insert` | COMPLIANT |
| R7 | Deactivate flips the flag without deleting | `study-rls.test.ts > quimia_app has full CRUD within its tenant on both tables` proves UPDATE on study; the explicit deactivate/reactivate flag scenarios live in the sibling slice `study-crud.test.ts`, outside this change's suites | PARTIAL |
| R7 | Reactivate restores the flag | same as above: UPDATE path proven here; flag-flip scenarios live in the sibling slice `study-crud.test.ts`, outside this change's suites | PARTIAL |
| R8 RLS Is Enforced on Study and StudyContainer (AD-2/AD-3) | Migration enables FORCE RLS on both new tables | `study-rls.test.ts > study and study_container have ENABLE + FORCE RLS and a tenant_isolation policy` | COMPLIANT |
| R8 | Unscoped query defaults to zero rows | `study-rls.test.ts > unscoped app-role SELECT yields zero rows on both tables` | COMPLIANT |
| R8 | Cross-tenant access is impossible | `study-rls.test.ts > tenant A's scoped session never sees tenant B rows on either table` | COMPLIANT |
| R8 | Owner cannot bypass isolation | `study-rls.test.ts > study and study_container have ENABLE + FORCE RLS and a tenant_isolation policy` asserts `pg_class.relforcerowsecurity = true` structurally; a literal owner-role SELECT is not asserted because the Neon harness owner bypasses RLS (documented deviation, same as 2.1) | PARTIAL |
| R8 | quimia_app has full CRUD within its tenant | `study-rls.test.ts > quimia_app has full CRUD within its tenant on both tables`; `... tenant A's scoped session cannot insert a tenant-B study_container row (WITH CHECK)` | COMPLIANT |
| R9 Integration Tests Verify Study RLS, Constraints, and M2M on a Real Neon Branch | FK resolution against all five catalogs | `study-fk.test.ts > a study referencing all five catalogs resolves each one` | COMPLIANT |
| R9 | M2M cardinality yields one link per distinct container | `study-m2m.test.ts > two distinct containers yield exactly two join rows` | COMPLIANT |
| R9 | Per-tenant code uniqueness is proven | `study-schema.test.ts > a duplicate (tenantId, code) within one tenant is rejected with 23505`; `... the same code in another tenant is allowed` | COMPLIANT |
| R9 | Mocked Prisma client is not accepted as RLS evidence | Static inspection of `study-rls.test.ts` and `study-schema.test.ts`: no `vi.mock`, no Prisma mock; connections use the harness-provided real branch URLs (`inject("ownerDatabaseUrl")`, `inject("appDatabaseUrl")`); run #5 executed against a real branch | COMPLIANT |
| R10 No Seed Data | Fresh branch starts empty | `study-schema.test.ts > the study migration contains no INSERT or COPY statements (R10 static check)`; no literal zero-row query on a fresh branch (same static deviation as 2.1) | PARTIAL |

### `supporting-catalogs` delta (1 modified requirement, 7 scenarios)

| Requirement | Scenario | Test | Result |
|---|---|---|---|
| Five Catalog Models Follow the Locked Field Contract | All five tables match the locked schema | `catalog-schema.test.ts > all five tables exist with the locked column set (R1)` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Duplicate name within a tenant rejected | `catalog-schema.test.ts > duplicate (tenantId, name) within a tenant is rejected with 23505 (R1)` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Same name across tenants allowed | `catalog-schema.test.ts > the same name across two tenants is allowed (R1, AD-8 per-tenant uniqueness)` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Equipment stores calibration data | `catalog-schema.test.ts > Equipment without calibrationDate stores NULL (R1, FR-9)` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Container stores a nullable color | `container-color.test.ts > a tube container "tubo lila EDTA" persists color "lila"`; `catalog-schema.test.ts > Container carries the locked catalog columns plus the nullable color` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Color is NULL for non-tube containers | `container-color.test.ts > a non-tube container "Frasco" created without color stores NULL` | COMPLIANT |
| Five Catalog Models Follow the Locked Field Contract | Study back-relations add no column | Static read of `prisma/schema.prisma` (`studies Study[]` on Method/Technique/Equipment/SampleType, `studyContainers StudyContainer[]` on Container, `@@unique([id, tenantId])` on all five) plus `catalog-schema.test.ts > all five tables exist with the locked column set` | COMPLIANT |

**Compliance summary**: 36 COMPLIANT / 5 PARTIAL / 0 UNTESTED of 41 scenarios.

Partial-scope notes:
- R2 missing-FK scenario names `sampleTypeId`; the passing runtime test exercises `methodId` (same composite FK mechanism; the six shipped composite FKs are verified statically in the migration).
- R7 deactivate/reactivate scenarios are exercised at runtime by the sibling archived change (`tests/integration/catalog/study-crud.test.ts`); this change's suites prove the `isActive` default and the UPDATE path only.
- R8 owner-bypass is proven structurally through `relforcerowsecurity = true` on both tables, as documented in apply-progress and design (Neon harness owner bypass).
- R10 is proven by the migration static check (no INSERT/COPY), matching the 2.1 precedent.

## Correctness (Static Evidence)

| Requirement | Status | Notes |
|---|---|---|
| R1 Study field contract | Implemented | `prisma/schema.prisma` lines 214-248 define the 20 columns in contract order; `@@unique([tenantId, code])`, `@@unique([id, tenantId])`, `@@index([tenantId])`, `@@map("study")`; `name` not unique. Migration lines 16-39 match the DDL shape with defaults `1`, `false`, `true`, `CURRENT_TIMESTAMP`. |
| R2 Catalog FKs + composite tenant keys | Implemented | Schema relations use `fields: [xId, tenantId], references: [id, tenantId], onDelete: Restrict` with distinct map names; migration lines 82, 85, 88, 91 add all four composite FKs; `@@unique([id, tenantId])` present on SampleType, Method, Technique, Equipment in schema lines 119, 137, 158, 201. |
| R3 onDelete Restrict | Implemented | All six composite FKs in migration carry `ON DELETE RESTRICT ON UPDATE CASCADE`; Method FK is line 85. |
| R4 Per-tenant code uniqueness | Implemented | Migration line 55 `CREATE UNIQUE INDEX "study_tenantId_code_key" ON "study"("tenantId", "code")`; no unique constraint on `name`. |
| R5 Explicit M2M | Implemented | `StudyContainer` schema lines 253-265 with exactly `id`, `tenantId`, `studyId`, `containerId`; no timestamps; `@@unique([studyId, containerId])`, `@@index([tenantId])`, `@@map("study_container")`. Migration lines 42-49, 61, 64, 94, 97. No `_StudyToContainer` table. |
| R6 Container.color | Implemented | Schema line 171 `color String?`; migration line 13 `ALTER TABLE "container" ADD COLUMN "color" TEXT`; no new GRANT or RLS policy for `container` in this migration. |
| R7 Lifecycle | Implemented | Schema line 232 `isActive Boolean @default(true)`; migration line 34 `"isActive" BOOLEAN NOT NULL DEFAULT true`. |
| R8 RLS on both new tables | Implemented | Migration lines 103-109 and 112-118: GRANT full CRUD to `quimia_app`, ENABLE + FORCE RLS, `tenant_isolation` policy with both `USING` and `WITH CHECK` on `current_setting('app.tenant_id', true)` for `study` and `study_container`. |
| R9 Real-branch integration evidence | Implemented | Six integration files use real pg clients against the ephemeral Neon branch; no mocks. |
| R10 No seed data | Implemented | Migration has zero `INSERT`/`COPY` statements. |
| supporting-catalogs delta | Implemented | All five models expose `@@unique([id, tenantId])` and relation-only Study back-relations; `Container.color String?` is the only new persisted column. |
| Migration DDL cross-check vs spec/design | Implemented | Checked statically: 2 FORCE RLS, 2 policies, 6 composite FKs to `(id, "tenantId")`, `ON DELETE RESTRICT` on `study_method_fkey`, unique `(studyId, containerId)`, no seed INSERT, no DROP, LF line endings (`CR_BYTES=0`, `w/lf`). |
| Mutation cross-check | Consistent | The shipped DDL matches the un-mutated expectations recorded in apply-progress: `study_method_fkey` and `study_container_container_fkey` are composite (mutant 4.2 made them single-column); `study_method_fkey` is `ON DELETE RESTRICT` (mutant 4.3 set CASCADE); `study_container_studyId_containerId_key` exists (mutant 4.4 dropped it); both tables carry FORCE RLS (mutant 4.5i removed it on study); both policies carry the real `WITH CHECK` expression (mutant 4.5ii used `WITH CHECK (true)`). Historical mutant runs were not re-executed. |
| Non-goals confirmation | Implemented | Commits `3cca4e6`, `d3bd702`, `2d04401`, `9abea82`, `7053cee`, `fd93bcf` touch zero files under `src/`, add no route, no `"use server"`, no registry or audit wiring, no Zod schema, no seed data, no e2e file. The `/configuracion/estudios` route present in the `next build` table arrived in commit `1cc4508` from the sibling archived change `configuracion-study-crud`, not from `study-schema`. |

## Coherence with Design

| Decision | Followed | Notes |
|---|---|---|
| ADR-1 Study model shape, bare tenantId, per-tenant code uniqueness | YES | Matches design model definition and migration DDL. |
| ADR-2 Explicit StudyContainer join model | YES | Explicit model with own `tenantId`; no implicit join table. |
| ADR-3 Composite tenant-scoped FKs | YES | Six composite FKs on `(fk, "tenantId") -> (id, "tenantId")`; all six target models expose `@@unique([id, tenantId])`; spec and delta spec updated to require them. |
| ADR-4 Container.color as nullable human-readable name | YES | `color String?` in schema and `TEXT` nullable in migration. |
| ADR-5 Migration workflow + LF pin | YES | One migration applied by the owner role via `migrate deploy`; file is LF. Workflow deviation recorded in tasks 2.4: DDL body was generated with `migrate diff --from-config-datasource` against an already-migrated ephemeral branch because `--from-migrations` requires a shadow database; the migration header documents this. |
| ADR-6 onDelete Restrict on every catalog relation | YES | All six composite FKs are `ON DELETE RESTRICT`. The runtime tests assert SQLSTATE `23001` (`restrict_violation`), the correct code for RESTRICT, documented inline and in apply-progress deviations. |
| ADR-7 Ratify AD-21 in this change | YES | AD-21 heading exactly once in `ARCHITECTURE-SPINE.md` (line 114), ordered AD-12 (108) then AD-21 (114) then Dependency direction (124); ERD bullet struck through at line 246. |
| ADR-8 No runtime code and no audit path | YES | No `src/` changes in this change's commits; tests import `scoped()` read-only for cuid2 proof; raw pg only for structural and RLS assertions. |
| ADR-9 Decimal(10,2) price, tax semantics left open | YES | `price DECIMAL(10,2) NOT NULL`, `tax BOOLEAN NOT NULL DEFAULT false`; tax semantics remain open for Epic 6. |
| Design file-change list | YES | `prisma/schema.prisma`, migration folder, spine file, 5 new test files, modified `catalog-schema.test.ts` all present; `container-color.test.ts` exists and passes. |

## TDD Compliance

| Check | Result | Details |
|---|---|---|
| TDD Evidence reported | YES | Found in `apply-progress.md` (Phase Status, mutation evidence table, deviations) and per-task verify lines in `tasks.md`; recorded as a form suggestion below because apply-progress does not use a literal "TDD Cycle Evidence" table |
| All implementation tasks have covering tests | YES | 6 behavioural test files exist at HEAD (`study-schema`, `study-fk`, `study-m2m`, `study-rls`, `container-color`, `catalog-schema`); 33/33 tasks complete |
| RED confirmed (tests exist) | YES | 7 files inspected at HEAD; each RED contract from tasks 1.3-1.7 and 4.1-4.5 maps to an existing test file and case |
| GREEN confirmed (tests pass) | YES | 26/26 study-focused integration tests passed on a real ephemeral Neon branch; 12/12 sibling catalog integration tests passed; 93/93 unit tests passed |
| Triangulation adequate | YES | Multiple distinct assertions per guarantee: FK resolution + missing row + cross-tenant rejection; restrict on Method and Container; M2M two-row cardinality + duplicate guard; RLS force + unscoped zero rows + cross-tenant isolation + WITH CHECK + CRUD |
| Safety Net for modified files | YES | `catalog-schema.test.ts` was modified alongside the 2.1 catalog suites; the full catalog integration sets (`catalog-schema`, `container-color`, existing 2.1 suites) ran green in this verification |
| Mutation evidence consistent with shipped DDL | YES | All five mutants described in apply-progress invert properties that are present in the shipped migration (see Mutation cross-check above); mutant branches were reaped |

**TDD Compliance**: 7/7 checks satisfied.

### Test Layer Distribution

| Layer | Tests | Files | Tools |
|---|---|---|---|
| Unit (whole-project regression; this change adds none) | 93 | 14 | vitest run |
| Integration (study-focused 26 + sibling catalog 12) | 38 | 6 | vitest integration config, real ephemeral Neon branch |
| E2E | 0 | 0 | not applicable, no user-visible surface in this slice |
| **Total executed this pass** | **131** | **20** | |

### Changed File Coverage

Coverage analysis skipped — no coverage tool configured in the repo. All changed test files were executed in full in runs #5 and #6.

### Assertion Quality

No trivial assertions found across the 7 changed test files. No mocks; assertions verify real pg results (column sets, SQLSTATE codes, row counts, values) and Prisma cuid2 output through `scoped()`. The only loops iterate fixed-length arrays (`TABLES`, tenant pairs), so no assertion is skipped by an empty collection. **Assertion quality**: 0 trivial assertions.

### Quality Metrics

| Tool | Result |
|---|---|
| Type checker (`npx tsc --noEmit`) | exit 0, no errors |
| Linter (`npx eslint` on the 7 changed test files) | exit 0, no errors, no warnings |

## Issues Found

No critical findings. No new warnings.

Suggestions (non-blocking):
- `apply-progress.md` records TDD evidence through the phase table, task verification lines, and the mutation table rather than a literal "TDD Cycle Evidence" table in the strict template shape. Evidence is present and consistent with the fresh runs; future apply passes can adopt the template table for uniform parsing.
- PR 2 measured 579 added lines against the 400-line review budget and ~260 forecast; `apply-progress.md` already records `size:exception` for that test-only slice. No production code is involved.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` remains stale per `apply-progress.md`; outside this change's task list.

## Skipped Dimensions

- E2E: skipped by design — no user-visible surface ships in this slice.
- Formal line/branch coverage: skipped — no coverage tool configured.
- Mutant re-execution: skipped per verify brief — the five historical mutant runs are recorded in `apply-progress.md`; shipped DDL was cross-checked statically against the un-mutated expectations.
- Sibling slice `configuracion-study-crud`: excluded per brief — archived separately and not re-verified here.

## Final Verdict

**PASS**

All 33 tasks complete, 41 delta-spec scenarios mapped (36 COMPLIANT, 5 PARTIAL with documented scope, 0 UNTESTED), fresh unit, type-check, build, and real-Neon-branch integration evidence green, and the shipped schema plus migration match the specs and design decisions.

## Recommended Next Step

`archive` — proceed with `sdd-archive` for `study-schema`.
