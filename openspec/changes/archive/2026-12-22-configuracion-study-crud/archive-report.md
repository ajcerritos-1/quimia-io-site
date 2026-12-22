# Archive Report: configuracion-study-crud (Story 2.2, Slice 2/2)

## Change Identity

- **Change**: `configuracion-study-crud`
- **Archived to**: `openspec/changes/archive/2026-12-22-configuracion-study-crud/`
- **Archived on**: 2026-12-22 (ISO date)
- **Artifact store**: both (OpenSpec files + Engram)
- **Branch / base**: `dev` at `99b7e2d` (pre-archive tip)
- **Native status at close**: `gentle-ai sdd-status configuracion-study-crud --cwd . --json` → `nextRecommended: "archive"`, `blockedReasons: []`, tasks 41/41 complete, `applyState: all_done`
- **Task completion gate**: `tasks.md` has 41 `[x]` and 0 `[ ]`; no reconciliation was needed. `verify-report.md` has no CRITICAL issue (verdict PASS).

## Change Summary

Ship the admin-only Study catalog CRUD surface plus `Container.color` authoring:

- Static `/configuracion/estudios` route gated by the catalog admin guard.
- Separate `STUDY` registry entry (`study-registry.ts`), Zod schemas (`study-schemas.ts`), tenant-scoped queries (`study-queries.ts`), four audited actions + four `"use server"` FormData wrappers.
- Study form/dialogs/compact table, `Checkbox` primitive, sixth "Estudios" card on the Configuración hub.
- Optional free-text `Container.color` wired through the existing generic Recipientes engine (registry, schemas, queries, create/update actions, submit wrappers).
- No schema/migration in this slice — `Study`, `StudyContainer`, and `Container.color` were shipped by `study-schema` (slice 1/2).
- Out of scope: Study↔Analyte links (2.3), packages (2.5), orders/labels (Epic 6).

## Verification Results (recorded — not re-run during archive)

> **No test, type-check, build, lint, or e2e command was re-executed by the archive phase.** The results below are recorded from `verify-report.md`, which was re-verified at HEAD `99b7e2d`.

- **Verdict**: **PASS** (re-verification after remediation commit `99b7e2d`).
- **Closed remediation warnings**: W1 (anonymous redirect e2e added, passed 2/2), W3 (`react-hooks/static-components` lint failure fixed, eslint exit 0 over 28 files), W4 (Unit 3a `size:exception` recorded in `apply-progress.md`).
- **Fresh gates in the verify run**: unit 14 files / 93 tests passed; `tsc --noEmit` exit 0; `next build` exit 0 (9/9 static pages, `/configuracion/estudios` in route table); integration `study-crud` 21/21 and `catalog-crud` 19/19; lint clean (0 errors); e2e: all 7 `estudios` tests (including the new anonymous-redirect test) and all 4 `configuracion` tests passed across fresh executions on the real ephemeral-branch harness (individual reruns after Neon cold-start/latency timeouts; no assertion failure).
- **Spec compliance**: 43/44 scenarios COMPLIANT, 1 PARTIAL (W2, no literal color-cell e2e assertion), 0 UNTESTED.
- **CRITICAL issues**: none.
- **Full evidence**: `openspec/changes/archive/2026-12-22-configuracion-study-crud/verify-report.md` (unmodified by archive; it was untracked in git before this archive and is included in the archive commit).

## Work Units Committed

| Commit | Work unit | Files / lines | Notes |
|--------|-----------|---------------|-------|
| `4179622` | Planning artifacts (`docs(sdd)`) | 6 files, +1,271 | proposal, exploration, specs, design, tasks |
| `6513fd9` | Unit 1 — `STUDY` registry + study schemas + unit tests | 4 files, +251 | `CATALOGS` stays 5 keys |
| `e3764a9` | Unit 2 — optional `Container.color` through the generic Recipientes engine + tests | 10 files, +198 / -18 | no migration/grant/RLS change |
| `f4a7fe4` | Unit 3a — study queries + four audited actions (incl. lifecycle) + P2003 helper + integration core | 9 files, +1,514 / -2 = 1,516 changed | **`size:exception`** (~1,516 lines) |
| `985036d` | Unit 4 — four `"use server"` submit wrappers with revalidation | 4 files, +358 | gate: `tsc` + `next build` |
| `6ed3869` | Unit 5 — study UI (form, dialogs, table) + `Checkbox` primitive | 7 files, +1,025 / -26 (885 authored source + docs/tasks) | **`size:exception`** recorded |
| `1cc4508` | Unit 6 — `/configuracion/estudios` route, sixth hub card, e2e, stale 2.1 count update | 6 files, +672 / -34 (481 authored source + 23 deletions = 504 changed) | **`size:exception`** recorded |
| `99b7e2d` | Remediation — hoist `FieldErrorFor` (W3), anonymous-redirect e2e (W1), Unit 3a `size:exception` record (W4) | 3 files, +108 / -15 | `npm run lint` exit 0 |

`git diff --name-only 4179622..HEAD` contains no `prisma/`, migration, GRANT/RLS, `nav-items.ts`, or `sidebar.tsx` change.

## Spec Sync

Delta specs inspected for destructive operations: **none**. Both deltas contain no `REMOVED` or `RENAMED` sections and no conflicting renames; `config.yaml`'s archive rule "Warn before merging destructive deltas" was not triggered.

| Domain | Canonical target | Action | Requirement counts | Details |
|--------|------------------|--------|--------------------|---------|
| `study-administration` | `openspec/specs/study-administration/spec.md` | Created | 10 requirements / 34 scenarios | Canonical did not exist; delta was a **full spec** (no ADDED/MODIFIED/REMOVED/RENAMED sections) → copied mechanically. SHA256 source = destination `CBA48CF116D6207A1D2BED9EFF63DC4E21EB2B05BA3179206743C8A1EBA62D86`. |
| `catalog-administration` | `openspec/specs/catalog-administration/spec.md` | Updated | 12 req / 38 scenarios → 13 req / 46 scenarios | Delta had **2 MODIFIED + 1 ADDED, 0 REMOVED, 0 RENAMED**. MODIFIED `Equipment Form Field Contract` replaced in full (adds Recipientes `color` scenarios). MODIFIED `Hub Page Lists All Five Catalog Kinds With Active Counts` replaced in full (adds Estudios coexistence clause/scenario). ADDED `Container Color Authoring` appended. Inline `(Previously: ...)` notes preserved verbatim. The other 10 existing requirements are untouched. |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`## ADDED/MODIFIED/REMOVED/RENAMED` or `# Delta for`).

### Sources of truth updated

- `openspec/specs/study-administration/spec.md`
- `openspec/specs/catalog-administration/spec.md`

## Archive Contents

- `exploration.md`: present
- `proposal.md`: present
- `specs/`: present — `study-administration/spec.md`, `catalog-administration/spec.md` (delta copies preserved verbatim)
- `design.md`: present
- `tasks.md`: present — **41/41 tasks checked complete; 0 unfinished**
- `apply-progress.md`: present
- `verify-report.md`: present (untracked before archive; committed with the archive)
- `archive-report.md`: this file

## Non-blocking Follow-ups (carried forward)

- **W2 — color-cell e2e depth.** `catalog-administration` "Create persists color and shows it in the table" is proven at contract level (integration persistence + `CONTAINER_CREATED` audit, `catalog-queries` returns `values.color`, registry-driven `catalog-table` renders every registry field) but no e2e asserts a literal color cell or the `Color` header. Tracked as Suggestion S4.
- **W5 — Units 1–4 TDD-cycle evidence prose.** `apply-progress.md` has per-task TDD Cycle Evidence tables for Units 5–6 only; Units 1–4 have a reconciliation section (file existence + prior-session runtime proof). All corresponding test files pass fresh. Process-evidence gap only.
- **W6 — inactive-reference client-side deviation.** Design routed inactive-reference retention through `getStudyFormOptions(ctx, current)`, but the page calls it without `current` and `study-form.tsx` merges current refs client-side with `(inactivo)` labels. Documented in `apply-progress.md`; the spec scenario is runtime-proven by e2e.
- **Suggestions S1–S6** from `verify-report.md` remain open follow-up items (test naming, literal example alignment, fixture alignment, color header assertion, cumulative apply log, 60 s e2e timeout headroom).

## Traceability (Engram observation IDs read)

- `#485` — exploration (`configuracion-study-crud`)
- `#486` — `sdd/configuracion-study-crud/proposal`
- `#487` — `sdd/configuracion-study-crud/spec`
- `#488` — `sdd/configuracion-study-crud/design`
- `#489` — tasks (`configuracion-study-crud`)
- `#490` — Remediation batch note (W1/W3/W4)
- `#506` — verify re-run PASS after remediation `99b7e2d`

Repository-local `openspec/` files were read as source material for the spec merge and the archive move. This archive report is persisted to Engram as `sdd/configuracion-study-crud/archive-report`.

## SDD Cycle Complete

The change is archived. **Implementation: complete** (41/41 tasks; all work units committed on `dev`). **Verification: PASS** at `99b7e2d` (recorded in `verify-report.md`). Active changes directory retains only `study-schema` (untouched).
