# Archive Report: study-schema (Story 2.2, Slice 1/2)

## Change Identity

- **Change**: `study-schema`
- **Archived to**: `openspec/changes/archive/2026-12-22-study-schema/`
- **Archived on**: 2026-12-22 (ISO date)
- **Artifact store**: both (OpenSpec files + Engram)
- **Branch / base**: `dev` at `66423cd` (pre-archive tip)
- **Native status at close**: `gentle-ai sdd-status study-schema --cwd . --json` → `nextRecommended: "archive"`, `blockedReasons: []`, tasks 33/33 complete, `applyState: all_done`
- **Task completion gate**: `tasks.md` has 33 `[x]` and 0 `[ ]`; no reconciliation was needed. `verify-report.md` has no CRITICAL issue (verdict PASS).

## Change Summary

Ship the Study catalog schema substrate (Story 2.2, slice 1/2) — schema, one migration, AD-21 spine ratification, and integration tests only:

- `Study` model (20-column locked field contract, bare `tenantId`, per-tenant `code` uniqueness, required `Decimal(10,2)` price, tax flag, four print flags, `isActive` lifecycle).
- `StudyContainer` explicit tenant-scoped many-to-many join (not Prisma's implicit M2M), with its own `tenantId`, `@@unique([studyId, containerId])`, and RLS.
- `Container.color String?` (AD-21) plus composite tenant-scoped foreign keys: six composite FKs on `(fk, tenantId) → (id, tenantId)` and index-only `@@unique([id, tenantId])` on `Study`, `Container`, and the four other catalog targets; every catalog FK `onDelete: Restrict`.
- One migration `prisma/migrations/20261016133000_study/migration.sql` (DDL body + hand-appended GRANT / ENABLE + FORCE RLS / `tenant_isolation` policy on `study` and `study_container`, LF).
- AD-21 ratified in `ARCHITECTURE-SPINE.md` and the contradicting ERD `tubeType` note superseded.
- No UI, server actions, route, registry wiring, audit writes, Zod schemas, Study↔Analyte link, seed data, or e2e — those belong to the sibling slice `configuracion-study-crud` (archived `2026-12-22-configuracion-study-crud`, commit `66423cd`).

## Verification Results (recorded — not re-run during archive)

> **No test, type-check, build, lint, or integration command was re-executed by the archive phase.** The results below are recorded from `verify-report.md`, which was verified at HEAD `66423cd`.

- **Verdict**: **PASS**.
- **Fresh gates in the verify run**: `npx prisma validate` exit 0; unit 14 files / 93 tests passed; `npx tsc --noEmit` exit 0; `npx next build` exit 0 (9/9 static pages); focused integration 26/26 across `study-schema` (12) + `study-fk` (7) + `study-m2m` (2) + `study-rls` (5) on a real ephemeral Neon branch; sibling catalog integration 12/12 (`container-color` 3 + `catalog-schema` 9); eslint exit 0 on the 7 study/catalog test files.
- **Neon branches**: 5 before / 5 after, zero leaked `test-*` branches.
- **Spec compliance**: 36 COMPLIANT, 5 PARTIAL (documented scenario scope), 0 UNTESTED of 41 delta scenarios.
- **CRITICAL issues**: none.
- **Historical behavioural proof**: 14/14 green on the real PR 1 migration (3 files passed, 14 tests passed) and 5 mutation runs each failed as designed (single-column composite FKs, `ON DELETE CASCADE`, dropped M2M unique index, `NO FORCE ROW LEVEL SECURITY`, `WITH CHECK (true)`) — see `apply-progress.md`.
- **Full evidence**: `openspec/changes/archive/2026-12-22-study-schema/verify-report.md` (unmodified by archive; it was untracked in git before this archive and is included in the archive commit).

## Work Units Committed

| Commit | Work unit | Files / lines | Notes |
|--------|-----------|---------------|-------|
| `2d04401` | Planning artifacts (`docs(sdd)`) | 6 files, +1,818 | proposal, exploration, specs (`study-catalog`, `supporting-catalogs`), design, tasks |
| `3cca4e6` | PR 1 — `Study` + `StudyContainer` schema, `Container.color`, composite tenant keys, migration, PR 1 tests | 5 files, +591 / -3 | `test(catalog)` RED/GREEN tests travel with the schema |
| `d3bd702` | PR 1 — AD-21 ratification + ERD note correction (`docs(architecture)`) | 1 file, +11 / -1 | appended after AD-12 in `ARCHITECTURE-SPINE.md` |
| `9abea82` | Merge PR 1 (`feat/study-schema-pr1`) into `dev` | 6 files, +602 / -4 total for PR 1 | PR 1 measured 602 additions / 4 deletions (> 400-line budget) |
| `7053cee` | PR 2 — behavioral proofs (`test(catalog)`) | 4 files, +579 | `study-fixtures.ts`, `study-fk.test.ts`, `study-m2m.test.ts`, `study-rls.test.ts` — **`size:exception`** |
| `fd93bcf` | Apply close-out (`docs(sdd)`) | 2 files, +75 / -11 | `apply-progress.md` recorded; `tasks.md` checked complete (33/33) |

## Spec Sync

Delta specs inspected for destructive operations: **none**. Neither delta contains `REMOVED`, `RENAMED`, or conflicting rename sections; `openspec/config.yaml`'s archive rule "Warn before merging destructive deltas" was not triggered.

| Domain | Canonical target | Action | Requirement counts | Details |
|--------|------------------|--------|--------------------|---------|
| `study-catalog` | `openspec/specs/study-catalog/spec.md` | Created | 10 requirements / 34 scenarios | Canonical did not exist; the delta was a **full spec** (`# Study Catalog Specification`, no ADDED/MODIFIED/REMOVED/RENAMED sections) → copied mechanically from `changes/study-schema/specs/study-catalog/spec.md`. |
| `supporting-catalogs` | `openspec/specs/supporting-catalogs/spec.md` | Updated | 8 req / 23 scenarios → 8 req / 26 scenarios | Delta had **1 MODIFIED, 0 ADDED, 0 REMOVED, 0 RENAMED**. `Five Catalog Models Follow the Locked Field Contract` replaced in full (adds `Container.color String?`, relation-only Study back-references, index-only `@@unique([id, tenantId])` on all five models; 3 new scenarios: "Container stores a nullable color", "Color is NULL for non-tube containers", "Study back-relations add no column"). Inline `(Reason: ...)` / `(Previously: ...)` notes preserved verbatim. The other 7 requirements are untouched. |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`# Delta for` or `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`).

### Sources of truth updated

- `openspec/specs/study-catalog/spec.md` (new)
- `openspec/specs/supporting-catalogs/spec.md` (updated)

### Cross-change overlap analysis

- `study-catalog` R6 "Container Exposes a Nullable Color for Label Printing (AD-21)" (schema contract) vs `catalog-administration` "Container Color Authoring" (admin authoring surface, merged by sibling `configuracion-study-crud`, commit `66423cd`): **complementary, not contradictory.** Both require `Container.color` to be optional free-text with NULL permitted, and both state that no new `GRANT` or RLS policy is required. `study-catalog` fixes the column's existence and nullability while explicitly leaving the format open ("this requirement does not fix the format"); `catalog-administration` owns the form/table/audit behaviour and forbids a hexadecimal format check. They live in different domain files and different lenses (DB schema contract vs admin UI/audit). No merge conflict; `catalog-administration/spec.md` and `study-administration/spec.md` were not modified.
- `study-administration` "Cross-Tenant References Are Rejected At The Database Boundary" (merged by sibling) depends on the composite foreign keys shipped here; consistent with `study-catalog` R2/R5. Per-tenant code uniqueness and deactivate-not-delete are likewise consistent between the two domains.

## Archive Contents

- `exploration.md`: present
- `proposal.md`: present
- `specs/`: present — `study-catalog/spec.md`, `supporting-catalogs/spec.md` (delta copies preserved verbatim)
- `design.md`: present
- `tasks.md`: present — **33/33 tasks checked complete; 0 unfinished**
- `apply-progress.md`: present
- `verify-report.md`: present (untracked before archive; committed with the archive)
- `archive-report.md`: this file

## Review Budget / Forge Notes

- **PR 1**: 602 additions / 4 deletions measured against the 400-line review budget — over budget; per the artifacts a single migration + schema is not further divisible (no PR 1 `size:exception` was recorded in `apply-progress.md`; the over-budget fact is recorded here from the measured numstat and tasks 3.5/5.3).
- **PR 2**: 579 additions vs the ~260 forecast and the 400-line budget → over by 179 lines (+123%). `apply-progress.md` records the cause (four proved contracts plus a shared fixture module) and recommends **`size:exception`** for that test-only slice; no production code is involved.
- **Forge/PR notes**: the change was delivered as 2 PRs (`PR 1` = schema/migration/spine/structure tests, merged into `dev` in `9abea82`; `PR 2` = behavioral tests, committed in `7053cee`). The artifacts do not record forge PR numbers, and `tasks.md` left `Chain strategy: pending` (resolved operationally by PR 1 merging into `dev` before PR 2). No PR was opened or pushed during archive.

## Non-blocking Follow-ups (carried forward)

- **5 PARTIAL scenario-scope notes** from `verify-report.md`:
  - `study-catalog` R2 "FK to a non-existent catalog row is rejected" — scenario names `sampleTypeId`; the passing runtime test exercises `methodId` (same composite FK mechanism; six shipped composite FKs verified statically).
  - `study-catalog` R7 "Deactivate flips the flag without deleting" / "Reactivate restores the flag" — exercised at runtime by the sibling archived change (`study-crud.test.ts`); this change proves the `isActive` default and UPDATE path only.
  - `study-catalog` R8 "Owner cannot bypass isolation" — proven structurally through `relforcerowsecurity = true` on both tables (Neon harness owner bypasses RLS; same documented deviation as 2.1).
  - `study-catalog` R10 "Fresh branch starts empty" — proven by the migration static check (no INSERT/COPY), matching the 2.1 precedent.
- **TDD evidence table form**: `apply-progress.md` records evidence via phase table, task verification lines, and mutation table rather than a literal "TDD Cycle Evidence" table; evidence is present and consistent with the fresh runs.
- **PR 2 size exception**: 579 added lines vs 400 budget / ~260 forecast; `size:exception` recorded for the test-only slice.
- **Stale sprint status (project-level, not a code issue)**: `_bmad-output/implementation-artifacts/sprint-status.yaml` was last updated 2026-08-24 (`epic-2` still `backlog`); updating it was outside this change's task list.

## Traceability (Engram observations)

Repository-local `openspec/` files were read as source material for the spec merge and the archive move. Engram memory search for this project found no separate `sdd/study-schema/proposal|spec|design|tasks` observations — the repo-local artifacts were the source of truth for this archive. Related observations read/searched:

- `#480` — repo state after pull (PR 1 of `study-schema` pending on branch)
- `#483` — Completed study-schema PR2 behavioral proofs (14/14 green, 5 mutants)
- `#484` — Session summary: study-schema PR 1 merged, PR 2 proofs and Phase 4-5 close
- `#512` — Verified study-schema SDD change (PASS, ready to archive)

This archive report is persisted to Engram as `sdd/study-schema/archive-report`.

## SDD Cycle Complete

The change is archived. **Implementation: complete** (33/33 tasks; all work units committed on `dev`). **Verification: PASS** at `66423cd` (recorded in `verify-report.md`). No active changes remain under `openspec/changes/`.
