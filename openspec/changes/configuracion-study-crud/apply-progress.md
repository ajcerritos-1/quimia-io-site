# Apply Progress: configuracion-study-crud

Artifact store: hybrid (Engram `sdd/configuracion-study-crud/apply-progress` + this file).
Delivery: auto-chain, `stacked-to-main` encoded as sequential green work-unit commits on `dev`.

## Current Batch — Unit 5 (Phase 6: Study UI + Checkbox primitive)

- **Status**: complete, committed.
- **Mode**: Strict TDD is active (`openspec/config.yaml` `strict_tdd: true`,
  `vitest run`). Harness caveat, per the repo's own TDD Order Rules
  (`tasks.md` lines 44–46): client-only UI has **no isolated runtime harness**
  in this repo (no jsdom/RTL, 2.1 precedent). No jsdom harness was fabricated.
  Phase 6 therefore relies on the `tsc` + `next build` gates, with component
  runtime deferred to Phase 7's Playwright e2e. This is the established repo
  precedent, not a silent mode switch.
- **Unit boundary**: starts from Phase 5 (`985036d`, four submit wrappers) and
  ends with the five UI files below; no route mounts them yet.

### Tasks completed in this batch

- [x] 6.1 `src/components/ui/checkbox.tsx`
- [x] 6.2 `study-form.tsx`
- [x] 6.3 `study-create-dialog.tsx`
- [x] 6.4 `study-edit-dialog.tsx`
- [x] 6.5 `study-table.tsx`
- [x] 6.6 Gates: `npx tsc --noEmit` + `npx next build`

### Files authored

| File | Lines | What |
|------|------:|------|
| `src/components/ui/checkbox.tsx` | 28 | Native `<input type="checkbox">`, `data-slot="checkbox"`, styled after `input.tsx` / `select.tsx`, no Base UI |
| `src/modules/catalog/ui/study-form.tsx` | 560 | Client `StudyRow` twin + option twins; scalars, 4 selects, textarea, processDays, price, 5 `Checkbox` flags, multi-select containers; client `safeParse`; `useActionState` + `useEffect(state.ok)` |
| `src/modules/catalog/ui/study-create-dialog.tsx` | 51 | `ModalDialog` + `StudyForm`, auto-close on success |
| `src/modules/catalog/ui/study-edit-dialog.tsx` | 66 | Per-row trigger + pre-filled `StudyForm` |
| `src/modules/catalog/ui/study-table.tsx` | 180 | Compact 12-column table, `StatusBadge`, Editar/Desactivar/Reactivar, empty state |
| **Total authored** | **885** | |

### Review workload

- `git diff --stat` for this commit (see commit report): 885 authored code
  additions across 5 files; plus 26/26 in `tasks.md` (checkbox flips) and 113
  additions in this file. Commit total: 1,024 insertions / 26 deletions.
- Forecast for Unit 5 was ~420 lines. Actual is 885, so this unit records
  **`size:exception`** per the tasks artifact rule ("do not shrink or delete
  tests/structure to hit 400"). The overage is JSX field blocks; no behavior or
  contract was inflated.

### Gates

| Gate | Result |
|------|--------|
| `npx tsc --noEmit` | pass (no output) |
| `npx next build` | pass — compiled, TypeScript check, 8/8 static pages generated |
| `npx vitest run` (4 catalog suites, 41 tests) | pass — no Phase 6 tests are expected (client-only UI); run as a regression check |
| Forbidden imports in `ui/study-*.tsx` + `checkbox.tsx` | none (`@/shared/db`, `generated/prisma`, `prisma` absent) |

### TDD Cycle Evidence

| Task | RED | GREEN | REFACTOR | Verdict |
|------|-----|-------|----------|---------|
| 6.1 `checkbox.tsx` | Exempt — client-only UI, no isolated harness (tasks.md TDD Order Rules) | `tsc --noEmit` pass | `next build` pass | Gate-verified; runtime proof = Phase 7 e2e |
| 6.2 `study-form.tsx` | Exempt — same rule | `tsc --noEmit` pass | `next build` pass | Gate-verified; runtime proof = Phase 7 e2e |
| 6.3 `study-create-dialog.tsx` | Exempt — same rule | `tsc --noEmit` pass | `next build` pass | Gate-verified; runtime proof = Phase 7 e2e |
| 6.4 `study-edit-dialog.tsx` | Exempt — same rule | `tsc --noEmit` pass | `next build` pass | Gate-verified; runtime proof = Phase 7 e2e |
| 6.5 `study-table.tsx` | Exempt — same rule | `tsc --noEmit` pass | `next build` pass | Gate-verified; runtime proof = Phase 7 e2e |
| 6.6 Gates | N/A | `tsc` + `next build` pass | — | pass |

### Deviations / notes

1. **File location**: the batch prompt named `src/components/ui/study-*.tsx`,
   but `design.md` (File Changes) and the shipped 2.1 pattern place catalog UI
   under `src/modules/catalog/ui/*` (`catalog-form.tsx`, `catalog-table.tsx`,
   `catalog-create-dialog.tsx`, `catalog-edit-dialog.tsx`). Implementation
   follows `design.md` + the existing pattern. `checkbox.tsx` is the only file
   under `src/components/ui/` and that matches both sources.
2. **Inactive current references on edit**: the form merges any current
   catalog/container reference missing from the active-only `options` back in,
   labeled `(inactivo)`. The server helper supports the same per-Study, but the
   page shares one dialog/option set across rows (Phase 7), so the client merge
   keeps the spec scenario ("Deactivated current references remain selectable")
   true without an extra read per row.
3. **UI copy is Spanish**, consistent with the existing project UI
   (`catalog-form.tsx`, `catalog-table.tsx`) and the exact column names locked in
   `design.md` ("Código · Nombre · Área · ..."). Code, comments, and docs are
   English.
4. Print flags, `processDays`, and `patientConditions` are form-only, as
   designed; the table keeps the compact 12-column set.

## Task Checkbox Reconciliation

Verified the committed Phase 1/3/4/5 code exists and matches the task text, then
flipped the stale boxes in `tasks.md`:

- Phase 1 (1.1–1.5): `study-registry.ts` (zero imports), `study-schemas.ts`, both
  unit test files; the 4-suite unit command was **re-run now** → 41/41 pass.
- Phase 3 (3.1–3.6): `study-queries.ts`, `create-study.action.ts`,
  `update-study.action.ts`, P2003 helper exported from `src/shared/db`, and
  `tests/integration/catalog/study-crud.test.ts` exist; grep confirms no bare
  `prisma.study` / `prisma.studyContainer`.
  **Runtime proof is from the prior session** (21/21 integration green at commit
  `f4a7fe4`), not re-executed here: the integration suite needs the real Neon
  branch harness and was explicitly out of scope for this run.
- Phase 4 (4.1–4.4): both lifecycle actions exist; lifecycle cases live in the
  same integration file (prior-session runtime proof, as above).
- Phase 5 (5.1–5.5): all four `submit-*-study.action.ts` wrappers exist with
  file-level `"use server"`; `tsc` + `next build` re-run now → pass.
- Phase 2 was already `[x]`. Phase 7 remains `[ ]` (not implemented).

## Remaining

- Phase 7 (Unit 6): `/configuracion/estudios` route, hub card +
  `countActiveStudies`, `tests/e2e/estudios.spec.ts`, final gates, acceptance
  audit. Out of scope for this batch.
