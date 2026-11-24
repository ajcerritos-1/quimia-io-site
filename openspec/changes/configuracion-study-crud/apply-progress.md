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

## Remaining (superseded)

- Phase 7 (Unit 6) was implemented in the batch below. No implementation work
  remains for this change; the next step is `sdd-verify`.

---

## Current Batch — Unit 6 (Phase 7: static route + hub card + e2e + final gates)

- **Status**: complete, committed.
- **Mode**: Strict TDD. The e2e spec was authored FIRST (RED) and the failure
  was proven to be the missing route/card, not harness setup. Client-only UI and
  route wiring have no isolated jsdom harness in this repo (2.1 precedent), so
  their runtime proof is the Playwright e2e — not a fabricated unit test.
- **Unit boundary**: starts from Unit 5 (`6ed3869`, study UI) and ends with the
  static `/configuracion/estudios` route, the sixth hub card, the e2e spec, and
  the stale 2.1 count assertion. No migration/schema/prisma/nav change.

### Tasks completed in this batch

- [x] 7.1 RED — `tests/e2e/estudios.spec.ts` (6 scenarios; RED proven)
- [x] 7.2 GREEN — `src/app/(app)/configuracion/estudios/page.tsx`
- [x] 7.3 GREEN — `src/app/(app)/configuracion/page.tsx` (six cards + count)
- [x] 7.4 GREEN — e2e 6/6 pass
- [x] 7.5 Final gates — unit/integration/tsc/build all green for the required scope
- [x] 7.6 Acceptance audit — see table below (1 UNPROVEN scenario, documented)
- [x] 7.7 Close — commit + `size:exception`

### Files authored / modified

| File | Lines | What |
|------|------:|------|
| `src/app/(app)/configuracion/estudios/page.tsx` | 95 (new) | Static route; `headers()` → tenant/requestId; `requireCatalogAdmin({entity:"Study"})`; loads rows+options in one guarded callback; explicit `SerializedStudyRow` → `StudyRow` mapping (flat ids + `containerIds`); `PageHeader` + `StudyCreateDialog` + `StudyTable` |
| `src/app/(app)/configuracion/page.tsx` | +62/−21 | `loadHub()` runs `getCatalogStats` + `countActiveStudies` in parallel; card array = five `CATALOGS` + `STUDY`; unchanged "0 elementos" logic |
| `tests/e2e/estudios.spec.ts` | 321 (new) | Hub card+count, create (selectOption + price/flags), edit pre-fill, lifecycle badge, duplicate error, inactive `(inactivo)` label, non-admin 404, unknown-slug 404 |
| `tests/e2e/configuracion.spec.ts` | +3/−2 | Stale `"0 elementos"` count 5 → 6 (sixth card) |

### Review workload

- **Unit 6 actual: 481 additions / 23 deletions = 504 changed lines.**
- Forecast: ~280 (design.md) / ~420 (tasks.md). Over the 400-line budget →
  **`size:exception`** recorded. Tests were not deleted or shrunk; the overage is
  the 6-scenario e2e spec.
- `git diff --name-only` for the unit: no `prisma/`, no migration, no GRANT/RLS,
  no `nav-items.ts`, no `sidebar.tsx`.

### Gates (real outcomes)

| Gate | Command | Result |
|------|---------|--------|
| Unit | `npx vitest run` | **pass** — 14 files, 93/93 tests |
| Unit (2.1 + Phase 1 suites) | included above | **pass** — `registry.test.ts`, `schemas.test.ts`, `study-registry.test.ts`, `study-schemas.test.ts` |
| Type | `npx tsc --noEmit` | **pass** (exit 0) |
| Build | `npx next build` | **pass** — compiled, TypeScript finished, 9/9 static pages; `/configuracion/estudios` present |
| E2E estudios | `npx playwright test tests/e2e/estudios.spec.ts` | **pass** — 6/6 (2.2m) |
| E2E configuracion (2.1 regression) | `npx playwright test tests/e2e/configuracion.spec.ts` | **pass** — 4/4 (1.7m) |
| Integration catalog color | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/catalog-crud.test.ts` | **pass** — 19/19 |
| Integration study CRUD (Phase 3/4 re-proof) | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts` | **pass** — 21/21 (137s) |

**Integration caveat (environment, not code):** the single full-suite invocation
`npx vitest run --config vitest.integration.config.ts` did NOT complete cleanly.
`study-crud.test.ts` failed in `beforeAll` at `seedCatalogs` with
`Error: Client has encountered a connection error and is not queryable` /
`Connection terminated unexpectedly`, and teardown failed with
`getaddrinfo ENOTFOUND console.neon.tech`. The pre-existing `study-rls.test.ts`
also hung ~21 min on the same run. Both are network/DNS flakes against the
ephemeral Neon branch — re-running the two required files per-file passed
(19/19 and 21/21). `study-rls.test.ts` is from the prior `study-schema` change
and is not part of this change's acceptance.

### E2E harness note

The detached manual harness (`npx tsx scripts/e2e/start-server.ts` started out of
band, then `E2E_REUSE_SERVER=1`) was used for the RED run and the first GREEN
attempt, but on this Windows/Neon machine it was intermittent: one launch failed
`P1001: Can't reach database server`, another detached launch produced no
process. The final green runs used Playwright's own managed `webServer`
(the same `start-server.ts` path: branch create → migrate → provision → build →
serve → teardown). The documented Windows-spawn hang did not reproduce.

### TDD Cycle Evidence

| Task | RED | GREEN | REFACTOR | Verdict |
|------|-----|-------|----------|---------|
| 7.1 e2e spec | 4/6 failed on missing Estudios heading/route (`element(s) not found`; `/configuracion/estudios` 404) — intended reason, not harness | — | Bug found: open modal makes the table inert; duplicate case now closes the dialog before asserting row count | RED proven |
| 7.2 route | Covered by 7.1's missing-route failure | `tsc` + e2e create/edit/lifecycle pass | Explicit serialized→client row mapping | pass |
| 7.3 hub | Covered by 7.1's missing-card failure | e2e hub test shows 6 cards + "3 elementos" | `Promise.all` for stats+count; stale 2.1 count updated | pass |
| 7.4 e2e | n/a | 6/6 pass | Modal-inert fix folded in | pass |
| 7.5–7.7 gates/docs/commit | n/a | see gates table | n/a | pass |

### Acceptance audit (7.6)

**study-administration** — every scenario mapped to a passing test:

| Scenario | Evidence | Status |
|---|---|---|
| Admin opens the Study page | e2e `estudios` create test (h1 renders; table loads) | PROVEN |
| Non-admin is denied (404) | e2e `estudios` "a non-admin gets 404" | PROVEN |
| Unauthenticated user is redirected | none — no test drives an anonymous request to the gated route | **UNPROVEN** |
| Unknown slug still 404s | e2e `estudios` unknown-slug + `configuracion.spec` | PROVEN |
| Study registry locked shape | unit `study-registry.test.ts` | PROVEN |
| Catalog registry stays five keys | unit `study-registry.test.ts` | PROVEN |
| Hub shows Estudios card with count | e2e `estudios` hub test (3 active + 1 inactive → "3 elementos") | PROVEN |
| Valid create persists scalars/links/audit | integration `study-crud` create test | PROVEN |
| Defaults apply | integration `study-crud` defaults test | PROVEN |
| Container links required | integration `study-crud` zero-containers test | PROVEN |
| Failed link rolls back whole create | integration tampered-container test (no row, no link, no audit) | PROVEN |
| Edit pre-fills current values | e2e `estudios` create/edit test (all scalars, 4 selects, container, flag) | PROVEN |
| Deactivated current references remain selectable | e2e `estudios` inactive-method test + integration options test | PROVEN |
| Container links replaced and deduped | integration `study-crud` update test | PROVEN |
| Update audits before/after | integration `study-crud` update test | PROVEN |
| Unknown/cross-tenant update 404 | integration `study-crud` update 404 test | PROVEN |
| Duplicate code rejected 409, no row/audit | integration dup-code test + e2e duplicate error | PROVEN |
| Same code across tenants allowed | integration `study-crud` | PROVEN |
| Duplicate name allowed | integration `study-crud` | PROVEN |
| Invalid price rejected | unit `study-schemas.test.ts` ("12.345", "-1") | PROVEN |
| Negative processDays rejected | unit `study-schemas.test.ts` | PROVEN |
| Empty equipment becomes null | unit + integration equipment-null test | PROVEN |
| Booleans explicit parsing | unit `study-schemas.test.ts` (`"on"`/absent, `"false"` ≠ true) | PROVEN |
| Deactivate flips + audits | integration lifecycle | PROVEN |
| Reactivate flips + audits | integration lifecycle | PROVEN |
| No-op writes nothing | integration lifecycle no-op tests | PROVEN |
| Cross-tenant lifecycle target hidden | integration lifecycle 404 test | PROVEN |
| List tenant-scoped/ordered, labels/colors/status | integration `listStudyRows` test | PROVEN |
| Form options active-only/ordered | integration options test | PROVEN |
| Price serialized as string | integration `listStudyRows` (`"100.00"`, typeof string) | PROVEN |
| Tampered methodId → 400 | integration cross-tenant method test | PROVEN |
| Tampered containerId → 400 | integration cross-tenant container test | PROVEN |
| Hub active count shown | e2e hub test (3 active) | PROVEN |
| Empty tenant shows zero | e2e `configuracion.spec` fresh tenant (six "0 elementos", incl. Estudios) | PROVEN |
| Hub count excludes other tenants | integration `countActiveStudies` + tenant-scoped list | PROVEN |

**catalog-administration (color delta) — every scenario mapped:**

| Scenario | Evidence | Status |
|---|---|---|
| Equipment requires the full field set | unit `registry.test.ts` / `schemas.test.ts` | PROVEN |
| Uniform catalogs expose name only | unit `registry.test.ts` | PROVEN |
| Recipientes exposes optional color | unit `registry.test.ts` (fields `["color","name"]`, `color.required=false`) | PROVEN |
| Recipientes color may be left empty | unit `schemas.test.ts` (empty/null/absent → null) + integration `container-color` | PROVEN |
| Hub renders five catalog cards | e2e `configuracion.spec` | PROVEN |
| Card links to its catalog page | e2e `configuracion.spec` (Métodos link) | PROVEN |
| Active count per catalog | e2e hub/`configuracion.spec` + integration `getCatalogStats` | PROVEN |
| Empty catalog shows zero | e2e `configuracion.spec` | PROVEN |
| Estudios card coexists with the five | e2e `estudios` hub test | PROVEN |
| Create persists color and shows it in the table | integration `catalog-crud` create + `container-color` persist; `listCatalogRows` returns `values.color`; generic table is registry-driven (2.1 e2e) — no literal color-cell e2e assertion | PROVEN (contract level) |
| Empty color stored as NULL | integration `container-color` + unit `schemas.test.ts` | PROVEN |
| Update audit includes before/after color | integration `catalog-crud` `CONTAINER_UPDATED` | PROVEN |
| Any free-text color accepted | unit `schemas.test.ts` (`z.string()`, "lila"); no hex check | PROVEN |
| Existing tenant isolation still applies | integration `catalog-rls` / `catalog-crud` tenant-scoped queries | PROVEN |

### Unproven list (explicit)

1. **study-administration → "Unauthenticated user is redirected."**
   - Reason: no test issues an anonymous request to `/configuracion/estudios`.
   - Reality: the page implements the same 401 → `redirect("/sign-in")` gate as
     the 2.1 hub/per-catalog pages, but that path is not exercised by any e2e or
     integration test (the same gap exists for the 2.1 pages). Not fabricated.

### Deviations / notes

1. `tests/e2e/configuracion.spec.ts` needed its `"0 elementos"` count updated
   5 → 6 — the sixth (empty) Estudios card is required by the spec, so the old
   assertion was stale. This is a test-expectation update, not a behavior change.
2. Row mapping: the page explicitly maps `SerializedStudyRow` → client
   `StudyRow` (flat `sampleTypeId…` + `containerIds`); `listStudyRows` does not
   carry those, so a direct pass would not type-check.
3. Inactive references: e2e proves the client merge renders
   `METHOD … (inactivo)` and keeps it selected when the Study references a
   deactivated catalog row.
4. UI files remained in `src/modules/catalog/ui/` (design + 2.1 pattern); only
   `checkbox.tsx` lives under `src/components/ui/`.
5. Neon branch cap was hit by leaked `test-*` branches from force-killed runs;
   reaped via the Neon API (only `test-*` branches; production/dev/preview kept).
6. `.atl/skill-registry.*` files are tooling churn and were NOT staged.

### Remaining

- None for this change. Next: `sdd-verify`.

---

## Remediation (post-verify)

Surgical remediation batch for `verify-report.md` W1, W3, W4. W2, W5, W6 and all
SUGGESTIONs remain open and out of scope for this batch.

### W3 — `react-hooks/static-components` lint failure

- **Finding**: `npx eslint` / `npm run lint` exited 1 with 11
  `react-hooks/static-components` errors in
  `src/modules/catalog/ui/study-form.tsx`; `FieldErrorFor` was declared inside
  `StudyForm`'s render body.
- **Change**: hoisted `FieldErrorFor` to module scope and passed the current
  error map explicitly as a `fieldErrors` prop; all 11 call sites now pass
  `fieldErrors={state.fieldErrors}`. Structure fixed — no `eslint-disable`.
- **Evidence**: `npm run lint` → exit 0 (clean).

### W1 — Unauthenticated redirect scenario untested

- **Finding**: `study-administration → "Unauthenticated user is redirected"` had
  no covering test.
- **Change**: added one test to `tests/e2e/estudios.spec.ts` using the repo's
  established anonymous pattern (`app-shell.spec.ts`): the fresh per-test
  `page` context (no `storageState`, no sign-in) navigates to
  `/configuracion/estudios` and asserts `toHaveURL(/\/sign-in$/)`.
- **Evidence**: `npx playwright test tests/e2e/estudios.spec.ts` → 7/7 passed,
  including the new test. The redirect behavior is pre-existing; the test was
  proven to land on `/sign-in` on the real harness.

### W4 — Unit 3a `size:exception` unrecorded

- **Finding**: `f4a7fe4` exceeded the 400-line review budget with no
  `size:exception` entry in this artifact.
- **Change**: recorded below in the same format as Units 5 and 6.

#### Review workload — Unit 3a

- **Unit 3a actual: 1,514 additions / 2 deletions = 1,516 changed lines**
  (`git show --numstat f4a7fe4`).
- Breakdown: four audited server actions
  (`create-study.action.ts` 126, `deactivate-study` 66, `reactivate-study` 66,
  `update-study` 166), `study-queries.ts` 183, `require-catalog-admin.ts` +5/−1,
  `src/shared/db/{errors.ts,index.ts}` +13 +4/−1, and
  `tests/integration/catalog/study-crud.test.ts` 885.
- Over the 400-line review budget → **`size:exception`** recorded. Tests were
  not deleted or shrunk; the overage is the four server actions plus the
  885-line integration suite. (The per-unit forecast from the original batch
  record is not preserved in this file.)
- `git diff --name-only` for the unit: no `prisma/`, no migration, no GRANT/RLS,
  no `nav-items.ts`, no `sidebar.tsx`.

### Gates (remediation run)

| Gate | Command | Result |
|------|---------|--------|
| Lint | `npm run lint` | **pass** — exit 0, 0 errors |
| Type | `npx tsc --noEmit` | **pass** — exit 0 |
| Build | `npx next build` | **pass** — exit 0, 9/9 static pages, `/configuracion/estudios` present |
| E2E estudios | `npx playwright test tests/e2e/estudios.spec.ts` (manual harness + `E2E_REUSE_SERVER=1`) | **pass** — 7/7 (1.8m) |
| E2E configuracion (regression) | `npx playwright test tests/e2e/configuracion.spec.ts` | **pass** — 4/4 (1.1m) |
| Unit | `npx vitest run` | **pass** — 14 files, 93/93 |

Harness note: the manual `start-server.ts` harness created its own ephemeral
Neon branch, migrated + provisioned, ran `next build`, served `next start` on
`:3100`; readiness probe `http://localhost:3100/sign-in` returned 200 before
Playwright ran with `E2E_REUSE_SERVER=1`. The server was force-killed and port
3100 confirmed closed afterwards (same Windows teardown caveat as before).
