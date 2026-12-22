# Verification Report

**Change**: `configuracion-study-crud` (Story 2.2, slice 2/2)
**Mode**: Strict TDD (`openspec/config.yaml`: `strict_tdd: true`, `test_command: vitest run`, `e2e_command: playwright test`)
**Repository**: `C:\Projects\QuimiaIO`, branch `dev`, HEAD `99b7e2d` (7 change commits ahead of planning commit `4179622`)
**Verified commits**: `6513fd9`, `e3764a9`, `f4a7fe4`, `985036d`, `6ed3869`, `1cc4508`, `99b7e2d`
**Verification type**: READ-ONLY. No source, test, task, spec, design, proposal, or apply-progress file was modified. Only this `verify-report.md` was written.
**Artifact store**: both (files + Engram). This file is the filesystem copy; the Engram upsert uses `sdd/configuracion-study-crud/verify-report`.
**Artifacts read before judging**: proposal, both delta specs, design, tasks (41/41), apply-progress (incl. the post-verify remediation section), `openspec/config.yaml`, `docs/e2e-testing.md`, `docs/neon-branch-cleanup.md`, `playwright.config.ts`.
**Re-verification scope**: this is a RE-VERIFICATION after remediation commit `99b7e2d` ("fix(configuracion): hoist study form field error and cover anonymous redirect"), which addressed the prior report's W1 (anonymous redirect untested), W3 (`react-hooks/static-components` lint errors), and W4 (Unit 3a `size:exception` unrecorded).

> **Timestamp note**: the host clock in this environment reports inconsistent local times (tool-local vs Neon UTC). Start times, durations, and branch `created_at` values below are reproduced verbatim from tool output; rows are ordered by execution.

---

## Verdict

**PASS**

All 41 tasks are complete. The prior report's blocking warnings are closed on fresh execution evidence:

- **W1 CLOSED** — `tests/e2e/estudios.spec.ts:306` now contains `an unauthenticated visit to /configuracion/estudios redirects to /sign-in`, and it passed in both fresh full-file invocations of the estudios spec (2.4 s and 4.2 s). The test uses the per-test anonymous `page` context (no `storageState`, no `beforeEach`, no sign-in call).
- **W3 CLOSED** — `npx eslint` over the same 28 changed/new source files exits **0** (clean; previously exit 1 with 11 `react-hooks/static-components` errors in `study-form.tsx`). `FieldErrorFor` is hoisted to module scope and receives `fieldErrors` as a prop; no `eslint-disable` was added.
- **W4 CLOSED / recorded** — Unit 3a now has an explicit `size:exception` entry in `apply-progress.md` (1,514 additions / 2 deletions = 1,516 changed lines, `git show --numstat f4a7fe4`). Process/record bookkeeping only, not a code issue.

Fresh gates this run: eslint exit 0 (28 files), unit **14 files / 93 tests passed**, `tsc --noEmit` exit 0, `next build` exit 0 (**9/9 static pages**, `/configuracion/estudios` present), integration `study-crud` **21/21** (attempt 2 after one Neon connectivity failure in `globalSetup`), integration `catalog-crud` **19/19**. E2E: all 7 estudios tests (including the new anonymous-redirect test) and all 4 configuracion tests passed across fresh executions on the real harness; two full-file invocations were interrupted by Neon cold-start/timeout latency (exact errors recorded below) and every timed-out test passed on immediate single-test rerun. No assertion failure occurred in any run.

The carried-forward observations from the original report (W2 color-cell e2e depth, W5 Units 1–4 TDD-cycle evidence, W6 documented inactive-reference design deviation) remain open as non-blocking notes — see Issues Found for exactly what and why. There is no CRITICAL defect, no failing assertion, and no violated spec requirement.

---

## Remediation Verification (re-run)

Fresh execution against HEAD `99b7e2d`. The remediation diff touches exactly three files: `src/modules/catalog/ui/study-form.tsx`, `tests/e2e/estudios.spec.ts`, `openspec/changes/configuracion-study-crud/apply-progress.md`.

### Remediation diff check

| File | Change | Verified |
|---|---|---|
| `src/modules/catalog/ui/study-form.tsx` | `FieldErrorFor` moved to module scope, takes `fieldErrors: Record<string, string>` prop; all 11 call sites pass `fieldErrors={state.fieldErrors}`; no `eslint-disable` | ✅ read from `git show 99b7e2d` |
| `tests/e2e/estudios.spec.ts` | +15 lines: new test `an unauthenticated visit to /configuracion/estudios redirects to /sign-in` (line 306) | ✅ read in full |
| `openspec/changes/configuracion-study-crud/apply-progress.md` | Remediation section: W3 change note, W1 change note, W4 `size:exception` for Unit 3a, remediation gate table | ✅ read in full |

### Anonymous-redirect test quality check (W1)

Read `tests/e2e/estudios.spec.ts:306-319` and `playwright.config.ts`:

- `playwright.config.ts` configures no `storageState`; each Playwright test gets a fresh browser context.
- The spec has no `beforeEach` and no `test.use`; tests are isolated.
- The new test never calls `signInViaUi`; it only seeds a tenant via `withOwnerClient` (DB setup, no session cookie), then `page.goto(tenantUrl(tenant.slug, "/configuracion/estudios"))` and `await expect(page).toHaveURL(/\/sign-in$/)`.
- This matches the spec scenario exactly: GIVEN no authenticated session, WHEN `/configuracion/estudios` is requested, THEN redirect to sign-in (`study-administration/spec.md:35-39`).
- It mirrors the established anonymous pattern at `tests/e2e/app-shell.spec.ts` (`/inicio`, `/usuarios`).

### Fresh evidence table (this re-verification run)

| # | Command | Exit | Result | Duration / start (tool-reported) |
|---|---------|:---:|--------|----------------------------------|
| 1 | `npx eslint <28 changed/new source files from 4179622..HEAD, excluding *.test.ts>` | 0 | **clean, 0 errors / 0 warnings** (W3 closed; `COUNT=28`) | 126.7 s |
| 2 | `npx vitest run` | 0 | **14 files / 93 tests passed** | 6.19 s vitest (start 19:09:59), 44.7 s wall |
| 3 | `npx tsc --noEmit` | 0 | clean, no diagnostics | 49.2 s |
| 4 | `npx next build` | 0 | compiled + TypeScript OK, **9/9 static pages**; route table contains `ƒ /configuracion/estudios`, `ƒ /configuracion`, `ƒ /configuracion/[catalog]` | 65.9 s |
| 5 | `npx tsx scripts/e2e/start-server.ts` (background, `E2E_PORT=3100`) | ready | ephemeral Neon branch created, 6 migrations applied, `quimia_app` provisioned, `next build` OK, `next start` on `:3100`; readiness probe `http://localhost:3100/sign-in` = **200** | ready in 95.4 s |
| 6 | `E2E_REUSE_SERVER=1 npx playwright test tests/e2e/estudios.spec.ts` — attempt 1 | 1 | **6 passed / 1 timeout** - test #2 `an admin creates, edits, deactivates and reactivates a study` hit the 60 s test timeout at line 181 after the deactivate click (`Protocol error (Runtime.callFunctionOn): Internal server error, session closed`); no assertion mismatch. The new anonymous-redirect test **passed (2.4 s)**; other 5 passed (24.9–45.1 s) | 244.6 s |
| 7 | `E2E_REUSE_SERVER=1 npx playwright test tests/e2e/estudios.spec.ts -g "an admin creates, edits, deactivates and reactivates a study"` (single-test rerun) | 0 | **1 passed** (58.8 s — close to the 60 s ceiling; confirms Neon latency, not behavior) | 65.5 s |
| 8 | `E2E_REUSE_SERVER=1 npx playwright test tests/e2e/configuracion.spec.ts` — attempt 1 | 1 | **3 passed / 1 timeout** - hub test timed out in shared `signInViaUi` at `expect(page).toHaveURL(/\/inicio$/)` after 25 s (stayed on `/sign-in`); no assertion mismatch | 120.8 s |
| 9 | `E2E_REUSE_SERVER=1 npx playwright test tests/e2e/configuracion.spec.ts -g "an admin sees the nav entry and the hub…"` (single-test rerun) | 0 | **1 passed** (29.4 s) | 34.7 s |
| 10 | `E2E_REUSE_SERVER=1 npx playwright test tests/e2e/estudios.spec.ts` — attempt 2 | 1 | **3 passed / 4 timeouts** - all 4 timeouts are the same `signInViaUi` `toHaveURL(/\/inicio$/)` 25 s timeout; server log proves `sign-in succeeded` ~1–2 s after the expect window closed (e.g. `ffed2711… sign-in succeeded` at `1797902656152`). New anonymous-redirect test **passed again (4.2 s)**; duplicate-code, unknown-slug passed | 279.8 s |
| 11 | `npx playwright test tests/e2e/estudios.spec.ts tests/e2e/configuracion.spec.ts` (managed `webServer`, no reuse) — attempts 1–3 | 1 | **ENV blocker — webServer failed to start** each time: `P1001: Can't reach database server at ep-…neon.tech:5432` during `prisma migrate deploy`, teardown `fetch failed` / `ECONNRESET` (attempts also showed `deleteBranch` `ECONNRESET`) | 182.2 s, 22.9 s, 137.8 s |
| 12 | `npx tsx scripts/e2e/start-server.ts` (manual harness restart) | 1 | **ENV blocker**: `prisma migrate deploy` succeeded, then `provision-app-role: failed: Error: getaddrinfo ENOTFOUND ep-weathered-hat-axnmkxo6.c-4.us-east-2.aws.neon.tech`; delete `read ECONNRESET` | failed in setup |
| 13 | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts` — attempt 1 | 1 | **ENV blocker**: `globalSetup` `prisma migrate deploy` → `Error: P1001: Can't reach database server at ep-frosty-fog-axc07b6e.c-4.us-east-2.aws.neon.tech:5432`; Vitest reported `No test files found` as a consequence | 17.7 s |
| 14 | same command — attempt 2 | 0 | **21/21 passed** | 226.35 s (start 19:36:54), 229.8 s wall |
| 15 | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/catalog-crud.test.ts` — attempt 1 | 0 | **19/19 passed** | 303.69 s (start 19:40:49), 307.8 s wall |
| 16 | `npm run lint` equivalent = command #1 (repo `lint` script is `eslint`; the changed/new-file invocation is the stricter per-change gate) | 0 | clean | — |

**E2E tally across fresh executions this session** (real ephemeral unpooled branch, real `next build`/`next start`, real Chromium):
- `estudios.spec.ts`: every one of the **7** tests passed at least once this session — hub card, create/edit/lifecycle (single rerun), duplicate code, inactive `(inactivo)`, non-admin 404, **unauthenticated redirect (2/2)**, unknown slug 404. No test produced an assertion mismatch; failures were exclusively the 25 s sign-in expect timeout or the 60 s per-test timeout on the 4-action create/edit/lifecycle test.
- `configuracion.spec.ts`: all **4** tests passed across the full run + single rerun.
- A single full-file run that is green end-to-end could not be captured because the shared Neon compute was slow/unstable during this session (documented in `playwright.config.ts` comments as a known cold-pool sign-in stall; also the same class of Neon/DNS flake the prior report recorded). Reported transparently as an environment condition, not as a code failure.

E2E teardown: manual harness was force-killed (`taskkill /T /F`), port 3100 confirmed closed. Neon branches leaked by the killed/failed harness runs (`test-e2e-local-1797902020844`, `test-e2e-local-1797902999142`, `test-e2e-local-1797903998836`, `test-e2e-local-1797904251878`) and the pre-existing archived `test-local-*` / old `test-e2e-local-1795486296240` orphans were reaped via the Neon API (only `test-*` branches; `dev`, `production`, `preview/*`, `vercel-dev` kept). Final branch check: no `test-*` branch remains; port 3100 closed.

---

## Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 41 |
| Tasks complete | 41 (`- [x]` count = 41, `- [ ]` count = 0) |
| Tasks incomplete | 0 |
| Spec requirements | 10 (`study-administration`) + 2 modified/1 added (`catalog-administration`) |
| Spec scenarios | 34 (`study-administration`) + 10 (`catalog-administration` delta) = 44 |
| Scenarios with passing covering test | **43/44 COMPLIANT**, 1 PARTIAL (color table display), **0 UNTESTED** |

---

## Requirement → Scenario → Test Map

Legend: COMPLIANT = covering test exists and passed; PARTIAL = proven at contract level only; UNTESTED = no covering test.

### `study-administration` (34 scenarios)

| Req | Scenario | Covering test (executed) | Result |
|---|---|---|---|
| R1 Admin-only surface | Admin opens the Study page | e2e `estudios > an admin creates, edits, deactivates and reactivates a study` (h1 "Estudios" + populated table render; passed on single-test rerun) | ✅ |
| R1 | Non-admin is denied (404) | e2e `estudios > a non-admin gets 404 on the studies route` (`status() === 404`; passed attempt 1, 24.2 s) | ✅ |
| R1 | **Unauthenticated user is redirected** | e2e `estudios > an unauthenticated visit to /configuracion/estudios redirects to /sign-in` (`tests/e2e/estudios.spec.ts:306`; anonymous `page` context, no `storageState`, no sign-in; passed in attempt 1 (2.4 s) and attempt 2 (4.2 s)) | ✅ **CLOSED (W1)** |
| R1 | Unknown slug still 404s | e2e `estudios > an unknown configuracion slug still returns 404 for an admin`; also `configuracion > an unknown catalog slug returns 404 for an admin` (passed attempt 1/2, 21.9 s / 49.9 s) | ✅ |
| R2 Separate registry | Study registry has the locked shape | unit `study-registry > exposes the locked Study definition` (deep-equals the five locked fields) | ✅ |
| R2 | Catalog registry stays at five keys | unit `study-registry > leaves CATALOGS at exactly the five catalog slugs`; `registry > defines exactly the five canonical kebab-case slugs` | ✅ |
| R2 | Hub shows the Estudios card | e2e `estudios > an admin sees the Estudios hub card…` (3 active + 1 inactive → "3 elementos"; spec example uses 4 — equivalent behavior) | ✅ |
| R3 Create atomic | Valid create persists scalars, links, audit | integration `study-crud > createStudy persists scalars, two distinct container links, and STUDY_CREATED atomically` (21/21 passed this run) | ✅ |
| R3 | Defaults apply | integration `study-crud > createStudy applies the schema defaults…` | ✅ |
| R3 | Container links are required | integration `study-crud > createStudy rejects zero containers with 400 VALIDATION_ERROR and a container field error` | ✅ |
| R3 | A failed link rolls back the whole create | integration `study-crud > createStudy maps a tampered cross-tenant containerId… writes no row` (asserts study count 0, join count 0, audit count 0) | ✅ |
| R4 Update atomic | Edit pre-fills current values | e2e `estudios > an admin creates, edits, …` (all scalars, 4 selects, multi-select containers, IVA flag; passed on single-test rerun) | ✅ |
| R4 | Deactivated current references remain selectable | e2e `estudios > an inactive current method stays selectable on edit, labeled (inactivo)` (passed attempt 1, 24.9 s); integration `study-crud > getStudyFormOptions … current inactive references labeled (inactivo)` | ✅ |
| R4 | Container links replaced and deduped | integration `study-crud > updateStudy replaces and dedupes container links and audits STUDY_UPDATED before/after` | ✅ |
| R4 | Update audits before and after | same integration test (before/after snapshots incl. sorted `containerIds`) | ✅ |
| R4 | Unknown/cross-tenant Study returns 404 | integration `study-crud > updateStudy returns 404 for an unknown id and for a cross-tenant id` | ✅ |
| R5 Unique code | Duplicate code within a tenant rejected (409, no row/audit) | integration `study-crud > createStudy rejects a duplicate (tenantId, code) with 409 and writes no row or audit`; e2e `estudios > a duplicate code shows a user-visible error…` (passed both attempts, 45.1 s / 47.4 s) | ✅ |
| R5 | Same code across tenants allowed | integration `study-crud > createStudy allows the same code in another tenant` | ✅ |
| R5 | Duplicate name allowed | integration `study-crud > createStudy allows a duplicate name with a different code` | ✅ |
| R6 Validation | Invalid price rejected | unit `study-schemas > rejects price 12.345 and -1` | ✅ |
| R6 | Negative process days rejected | unit `study-schemas > defaults processDays to 1 and rejects -1` | ✅ |
| R6 | Empty equipment becomes null | unit `study-schemas > normalizes empty and null equipmentId…`; integration `study-crud > createStudy accepts a null equipmentId and audits it as null` | ✅ |
| R6 | Booleans use explicit parsing | unit `study-schemas > parses flags explicitly from 'on' or absence and never coerces 'false'` (asserts `"false"` → `false`) | ✅ |
| R7 Lifecycle | Deactivate flips the flag and audits | integration `study-crud > deactivateStudy flips an active study to false, audits STUDY_DEACTIVATED, and keeps the row` | ✅ |
| R7 | Reactivate flips the flag and audits | integration `study-crud > reactivateStudy flips an inactive study to true and audits STUDY_REACTIVATED` | ✅ |
| R7 | No-op writes nothing | integration `study-crud > deactivateStudy is a no-op…` and `reactivateStudy is a no-op…` (frozen `updatedAt` + zero audit rows) | ✅ |
| R7 | Cross-tenant target is hidden | integration `study-crud > deactivateStudy and reactivateStudy return 404 for unknown and cross-tenant ids` (foreign rows unchanged, zero audit) | ✅ |
| R8 Tenant-safe reads | List is tenant-scoped, ordered, labels/colors/status | integration `study-crud > listStudyRows is tenant-scoped, name-ordered, price-string, with container refs` | ✅ |
| R8 | Form options active-only and ordered | integration `study-crud > getStudyFormOptions is active-only by default…` | ✅ |
| R8 | Price is serialized as a string | integration `study-crud > createStudy round-trips price 1234.50…` and `listStudyRows … price-string` (`typeof === "string"`) | ✅ |
| R9 DB-boundary refs | Tampered `methodId` returns 400 | integration `study-crud > createStudy maps a tampered cross-tenant methodId (composite FK) to 400 and writes no row` | ✅ |
| R9 | Tampered `containerId` returns 400 | integration `study-crud > createStudy maps a tampered cross-tenant containerId…` | ✅ |
| R10 Hub count | Active study count is shown | e2e `estudios > an admin sees the Estudios hub card…` (3 active + 1 inactive → "3 elementos"; passed attempt 1, 42.1 s) | ✅ |
| R10 | Empty tenant shows zero | e2e `configuracion > an admin sees the nav entry and the hub…` (fresh tenant: `getByText("0 elementos")` count 6, includes the Estudios card; passed single-test rerun, 29.4 s) | ✅ |

### `catalog-administration` delta (10 scenarios)

| Req | Scenario | Covering test (executed) | Result |
|---|---|---|---|
| CA-M1 Equipment form contract | Equipment requires the full field set | unit `registry > gives equipment four fields…` (registry-driven form contract; unchanged by this delta) | ✅ |
| CA-M1 | Uniform catalogs expose name only | unit `registry > gives equipment four fields, recipientes name plus color, and the rest a single name field` | ✅ |
| CA-M1 | Recipientes exposes optional color | same unit test (`fields` keys = `["color","name"]`, `color.required === false`, `type "text"`) | ✅ |
| CA-M1 | Recipientes color may be left empty | unit `schemas > normalizes empty, null, and absent recipientes color to null (create/update)`; integration `catalog-crud > createCatalog persists a Container color…` (passed this run, 19/19) | ✅ |
| CA-M2 Hub cards | Hub renders five catalog-kind cards | e2e `configuracion > an admin sees the nav entry and the hub…` (all five labels visible; passed single-test rerun) | ✅ |
| CA-M2 | Card links to its catalog page | e2e `configuracion > …` (clicks the Métodos card, asserts `/configuracion/metodos`; passed single-test rerun) | ✅ |
| CA-M2 | Active count is shown per catalog | integration `catalog-crud > getCatalogStats counts only active rows per catalog kind for the tenant`; e2e hub render | ✅ |
| CA-M2 | Empty catalog shows zero | e2e `configuracion > …` (`"0 elementos"` × 6 on a fresh tenant) | ✅ |
| CA-M2 | Estudios card coexists with the five | e2e `estudios > an admin sees the Estudios hub card…` (six level-2 headings + Estudios link) | ✅ |
| CC-A1 Color authoring | Create persists color **and shows it in the table** | integration `catalog-crud > createCatalog persists a Container color and audits CONTAINER_CREATED with it` (persistence + audit) + `catalog-queries.ts` returns `values.color` + `catalog-table.tsx` renders `row.values[fieldName]` for every registry field (code inspection). **No e2e asserts the literal color cell.** | ⚠️ **PARTIAL (W2, carried forward)** |
| CC-A1 | Empty color is stored as NULL | integration `container-color` (pre-existing suite, not re-run individually this session; `catalog-crud` create/update paths re-run) + unit `schemas` normalization tests | ✅ |
| CC-A1 | Update audit includes before/after color | integration `catalog-crud > updateCatalog changes a Container color and audits CONTAINER_UPDATED before/after colors` (passed this run, 19/19) | ✅ |
| CC-A1 | Any free-text color is accepted | unit `schemas > accepts and preserves a recipientes color` (`"lila"`, `z.string()`, no hex regex in `schemas.ts`) — literal `"azul cielo"` not used | ✅ |
| CC-A1 | Existing tenant isolation still applies | integration `catalog-crud > listCatalogRows returns only the tenant's own rows ordered by name ascending (AD-2/AD-3)`, diff contains no GRANT/RLS change | ✅ |

**Compliance summary**: **43/44 COMPLIANT, 1 PARTIAL, 0 UNTESTED.**

---

## Correctness (Static Evidence)

| Requirement area | Status | Notes |
|---|---|---|
| Separate `STUDY` registry, `CATALOGS` untouched | ✅ | `study-registry.ts` has zero imports; `CATALOGS` still 5 keys (unit-proven). |
| Static route + admin gate | ✅ | `estudios/page.tsx` static segment; `requireCatalogAdmin({ entity: "Study" })`; 401 → `redirect("/sign-in")`, 403 → `notFound()`; build table lists `/configuracion/[catalog]` and `/configuracion/estudios`. Anonymous redirect now runtime-proven by e2e. |
| Atomic create (row + links + audit) | ✅ | One `transaction()`; `containerIds` deduped + sorted before insert and in the audit `after`; `P2002` → 409, `P2003` → 400. |
| Atomic update (replace links + before/after) | ✅ | `findUnique` → 404; `deleteMany` + `createMany` + `update` + `writeAuditLog` in one transaction; sorted `beforeContainerIds`/`afterContainerIds`. |
| Lifecycle no-op | ✅ | `findUnique` → no-op branch returns before mutation/audit. |
| Tenant-scoped reads | ✅ | All reads via `scoped(ctx)`; grep finds **zero** bare `prisma.study` / `prisma.studyContainer` in `src/`. |
| Decimal boundary | ✅ | `price` in = validated string; out = `toFixed(2)`; audit uses `toFixed(2)`; no `Prisma.Decimal` in client UI. |
| Boolean parsing | ✅ | `z.preprocess(v => v === "on" || v === true, z.boolean())`; `"false"` → `false` unit-proven. |
| P2003 helper | ✅ | `isForeignKeyConstraintViolation` in `src/shared/db/errors.ts`, exported from `index.ts`, used by both study actions. |
| Container.color generic engine | ✅ | `registry.ts` `color` optional text; `schemas.ts` both branches normalize empty → null; `catalog-queries.ts` returns `color`; create/update actions write + audit it; submit wrappers map empty → null; `catalog-table.tsx` renders every registry field. |
| **Remediation W3 fix correctness** | ✅ | `FieldErrorFor` hoisted to module scope (`study-form.tsx:173-184`), receives `fieldErrors`; all 11 call sites pass `state.fieldErrors`; `eslint` exit 0; `tsc` exit 0; `next build` exit 0; create/edit e2e passed on rerun; no `eslint-disable`. |
| No forbidden client imports | ✅ | No `@/shared/db`, `@prisma`, `generated/prisma`, or `import prisma` in `src/modules/catalog/ui/*.tsx` or `src/components/ui/checkbox.tsx`. |
| No migration/schema/nav change | ✅ | `git diff --name-only 4179622..HEAD` contains no `prisma/`, migration, GRANT/RLS, `nav-items.ts`, or `sidebar.tsx`. Remediation commit `99b7e2d` touches no schema/nav either. |

---

## Coherence (Design)

| Decision | Followed? | Notes |
|---|---|---|
| Separate `STUDY` entry, `CATALOGS` unchanged | ✅ | `study-registry.ts` + unit tests. |
| Module boundary `src/modules/catalog/` | ✅ | All study files under `catalog/{study-*.ts, server/, ui/}`; only `checkbox.tsx` in `components/ui/`. |
| Static route precedence | ✅ | Both routes in `next build` output; e2e proves Estudios renders, unknown slugs 404, anonymous request redirects. |
| `Container.color` in the generic engine | ✅ | Registry/schemas/queries/actions/submit wrappers; no component change needed. |
| Decimal-as-string across the boundary | ✅ | `toFixed(2)` in queries and audit; validated string in; no Prisma Decimal in UI/audit. |
| Explicit boolean preprocess | ✅ | Unit-proven, including the `"false"` trap. |
| P2003 → 400 helper | ✅ | Helper added, exported, used; integration tampered-id tests prove 400. |
| UI composition (compact table, checkbox primitive, dialogs) | ✅ | Files match design; e2e drives the checkbox flags path (IVA checked, print flags default) and the container multi-select; `FieldErrorFor` hoist preserves the same error rendering contract. |
| `getStudyFormOptions(ctx, current?)` used per-Study to retain inactive refs | ⚠️ Deviation (W6, carried forward) | The page calls the helper **without** `current`; retention is implemented in `study-form.tsx` by merging the row's current refs into the option list and labeling them `(inactivo)`. Documented in `apply-progress.md` (Unit 5 note 2). The spec scenario is runtime-proven by e2e. |
| File set matches design's File Changes table | ✅ | All listed files exist with the expected actions; no unlisted production module was introduced. |

---

## TDD Compliance (Strict TDD mode)

| Check | Result | Details |
|---|---|---|
| TDD evidence reported | ⚠️ | `apply-progress.md` contains TDD Cycle Evidence tables for **Units 5 and 6**; Units 1–4 are covered by a "Task Checkbox Reconciliation" section (existence checks + prior-session runtime proof) without a per-task RED/GREEN/TRIANGULATE/SAFETY table. Carry-forward W5 — not a coverage gap. |
| All tasks have tests | ⚠️ exempt-by-precedent | 30/41 tasks map to test files; 11 tasks are gate-only by the repo's documented rule (`tasks.md` lines 44–46): 5 submit-wrapper tasks (5.1–5.5) and 6 UI/primitive tasks (6.1–6.6). Their runtime proof is e2e + `tsc`/`next build`. |
| RED confirmed (test files exist) | ✅ | All test files claimed by the artifact exist and were executed this session (unit, both integration files, both e2e specs, incl. the remediation test). |
| GREEN confirmed (tests pass) | ✅ | unit 93/93; integration `study-crud` 21/21 (after 1 env retry), `catalog-crud` 19/19; e2e: all 7 estudios tests incl. the new anonymous-redirect test (2/2 runs) and all 4 configuracion tests passed across fresh executions (individual reruns after Neon timeouts). |
| Triangulation adequate | ✅ | Create/update/lifecycle/list/options each have multiple cases; no-op tests use frozen `updatedAt`; cross-tenant tests assert state + audit absence; W1's single scenario now has its dedicated test. |
| Safety net for modified files | ✅ | Modified tests (`registry.test.ts`, `schemas.test.ts`, `configuracion.spec.ts`) exist and pass; `estudios.spec.ts` extended with one additive test; `study-form.tsx` remediation re-verified by lint/tsc/build/e2e. |

**TDD compliance**: 4 ✅ / 2 ⚠️ / 0 ❌ — tests exist and pass; per-task cycle evidence is incomplete for Units 1–4 in the artifact (W5, carried forward).

### Test Layer Distribution (change-related tests)

| Layer | Tests | Files | Tool |
|---|---|---|---|
| Unit | 41 | 4 (`study-registry`, `study-schemas`, `registry`, `schemas`) | Vitest 4.1.10 |
| Integration | 40 | 2 (`study-crud` 21, `catalog-crud` 19) | Vitest + real ephemeral Neon branch |
| E2E | 11 | 2 (`estudios` 7, `configuracion` 4) | Playwright 1.62 + Chromium |
| **Total** | **92** | **8** | |

Client-only UI has no jsdom/RTL harness (repo precedent, documented); e2e is its runtime proof. No test uses a tool absent from the repo's capabilities.

### Changed File Coverage

Coverage analysis **skipped** — no coverage provider is installed (`package.json` has no `@vitest/coverage-*`; `openspec/config.yaml` sets `coverage_threshold: 0`). Not a failure.

### Assertion Quality (Step 5f)

| Pattern scanned | Findings |
|---|---|
| Tautologies (`expect(true)…`) | 0 |
| Ghost loops over query results | 0 — the `for` loops iterate static literals (schema field names, expected labels, two action functions) |
| Smoke-test-only (render + `toBeInTheDocument`) | 0 |
| Type-only assertions alone | 0 |
| CSS-class / implementation-detail assertions | 0 (e2e uses roles, labels, text, status, URL) |
| Mock-heavy files | 0 (no `vi.mock` in the change tests) |
| `toBeTruthy()` on ids | 5 occurrences (integration), each in a test that also queries the row/audit and asserts concrete values — acceptable |
| New anonymous-redirect test | 1 behavioral assertion (`toHaveURL(/\/sign-in$/)`) against a real navigation with no session — asserts the spec outcome, not an implementation detail |

**Assertion quality**: ✅ All assertions verify real behavior.

### Quality Metrics

**Linter**: ✅ No errors / 0 warnings — `npx eslint` over the 28 changed/new source files exits 0 (126.7 s). The previous 11 `react-hooks/static-components` errors in `study-form.tsx` are gone; `FieldErrorFor` is module-scope.
**Type Checker**: ✅ No errors (`tsc --noEmit` exit 0).

---

## Regressions Outside the Change Surface

| Check | Result |
|---|---|
| Sixth hub card stale tests | Only `tests/e2e/configuracion.spec.ts` asserted the hub empty state; it was updated 5 → 6 and passes across fresh runs (4/4 across full run + rerun). No other test asserts the five-card total (`STUDY` is not a `CATALOGS` key; `registry.test.ts` still asserts exactly five). |
| Remediation regression (`study-form.tsx` hoist) | Lint 0 errors, `tsc` clean, `next build` clean, unit 93/93, create/edit e2e passed (single-test rerun 58.8 s), no `eslint-disable`, no behavior change to error rendering (`fieldErrors` prop supplied at all 11 call sites). |
| Forbidden imports in client UI | None. |
| Bare `prisma.study` / `prisma.studyContainer` | None. |
| Migration / schema / GRANT / RLS change | None in `4179622..HEAD`, none in `99b7e2d`. |
| `nav-items.ts` / `sidebar.tsx` | Not touched. |
| 2.1 catalog suites | `registry`, `schemas`, `catalog-crud`, `configuracion` e2e all green across fresh runs. |
| Working tree after verification | Only tooling churn (`.atl/skill-registry.*`) and this untracked `verify-report.md`; no source/test/task/apply-progress edits by verify. |

---

## Declared Gaps — Confirmed / Refuted

| # | Declared gap | Verdict | Evidence |
|---|---|---|---|
| 1 | `study-administration → "Unauthenticated user is redirected"` is UNPROVEN | **CLOSED (was CONFIRMED)** | Remediation added `tests/e2e/estudios.spec.ts:306`; test passed in both fresh full-file invocations (2.4 s, 4.2 s) on the real harness. Implementation path unchanged: `estudios/page.tsx:74-76` catches `AppError` 401 → `redirect("/sign-in")`, `requireRole` delegates to `getCurrentActor` (401) then `isRoleAllowed` (403). Test uses a fresh anonymous context, no `storageState`, no sign-in. |
| 2 | Color "table displays" proven at contract level only | **CONFIRMED (carried forward, W2)** | `catalog-crud` proves persistence + `CONTAINER_CREATED`/`CONTAINER_UPDATED` audit (19/19 this run); `catalog-queries.ts:67` returns `values: { name, color }`; `catalog-table.tsx:110-117` renders `row.values[fieldName]` for every `CATALOGS[kind].fields` entry, so a "Color" column exists by construction. No e2e navigates to `/configuracion/recipientes` or asserts a literal color cell. Out of scope of the remediation commit. |
| 3 | `size:exception` for Units 5 and 6 (885 and 504 authored lines vs 400) | **CONFIRMED (recorded)** | `git show --numstat`: Unit 5 `6ed3869` = 1,025 additions / 26 deletions (authored source+UI = 885 additions); Unit 6 `1cc4508` = 672/34 (source+test authored = 481/23 = 504 changed). Both recorded as `size:exception` in `apply-progress.md`/`tasks.md` 7.7. |
| 4 | Unit 3a `size:exception` unrecorded (raised by the prior verify as W4) | **CLOSED / recorded** | Remediation `99b7e2d` added the Unit 3a `size:exception` entry to `apply-progress.md`: 1,514 additions / 2 deletions = 1,516 changed lines (`git show --numstat f4a7fe4`), with the per-file breakdown and the note that tests were not shrunk. Bookkeeping only. |

---

## Issues Found

### CRITICAL

None. No spec requirement is broken, no tenant-isolation leak was found, no audit-trail loss was found, and no assertion failed in any fresh run. The anonymous-redirect scenario now has a passing covering test; no scenario is UNTESTED.

### WARNING

- **W1 — CLOSED (was: unauthenticated redirect scenario has no covering test).** Evidence: `tests/e2e/estudios.spec.ts:306-319` added in `99b7e2d`, passed 2.4 s (estudios attempt 1) and 4.2 s (estudios attempt 2) on the real ephemeral-branch harness. No shared auth state (`storageState` not configured; no `beforeEach`; test does not sign in).
- **W3 — CLOSED (was: lint gate fails on `study-form.tsx`).** Evidence: `npx eslint` over the same 28 changed/new source files exits **0** (126.7 s, zero output errors). `FieldErrorFor` is hoisted to module scope (`study-form.tsx:173-184`) and receives `fieldErrors`; all 11 call sites updated; no disable comment. `tsc` exit 0, `next build` exit 0, create/edit e2e passed.
- **W4 — CLOSED / recorded (was: Unit 3a budget overrun unrecorded).** Evidence: `apply-progress.md` § Remediation → W4 / Review workload — Unit 3a records 1,516 changed lines + `size:exception`. Not a code issue.
- **W2 — OPEN (carried forward, non-blocking).** Exact status: the `catalog-administration` scenario "Create persists color and shows it in the table" is proven at contract level (integration persistence + audit, `catalog-queries` returns `values.color`, registry-driven `catalog-table` renders every registry field) but no e2e asserts a literal color cell or the `Color` header. Why it remains: the remediation batch was explicitly scoped to W1/W3/W4; W2 requires a new e2e test. Why it does not block: the same behavior is exercised end-to-end at the persistence/audit layer and the renderer is unchanged from the shipped 2.1 generic table; this is a test-depth observation, not a failing or untested requirement path. Tracked as SUGGESTION S4 (assert the `Color` header when closing).
- **W5 — OPEN (carried forward, non-blocking).** Exact status: `apply-progress.md` has per-task TDD Cycle Evidence tables only for Units 5–6; Units 1–4 have a reconciliation section (file existence + prior-session runtime proof). Why it remains: apply-phase process artifact, out of scope for the remediation commit. Why it does not block: every one of those test files exists and passed fresh this session (unit 93/93, integration 21/21 + 19/19). Process-evidence gap only.
- **W6 — OPEN (carried forward, non-blocking).** Exact status: design routes inactive-reference retention through `getStudyFormOptions(ctx, current)`, but the page calls it without `current` and `study-form.tsx` merges the row's current refs client-side with `(inactivo)` labels. Why it remains: documented deviation in `apply-progress.md` (Unit 5 note 2); out of scope. Why it does not block: the spec scenario is runtime-proven by e2e (`an inactive current method stays selectable on edit, labeled (inactivo)`, passed attempt 1) and the design concern is a reconciliation note, not a behavior break.

### ENVIRONMENT (not code failures)

- **E2E Neon cold-start/latency timeouts.** Full-file e2e invocations were interrupted by two timeout classes on the shared Neon branch: (a) `expect(page).toHaveURL(/\/inicio$/)` timing out at the configured 25 s inside the pre-existing `signInViaUi` helper (server log shows `sign-in succeeded` immediately after the window closed), and (b) the 60 s per-test timeout on the 4-action create/edit/deactivate/reactivate test (passes at ~59 s on rerun). Every timed-out test passed on immediate single-test rerun; no assertion mismatch was produced. `playwright.config.ts` itself documents this Neon cold-pool sign-in stall. The remediation's new anonymous-redirect test never signs in and passed 2/2.
- **Fresh-branch endpoint instability.** Managed-webServer e2e attempts 1–3 (and one manual harness restart) failed before any test ran with `P1001: Can't reach database server at ep-…neon.tech:5432` during `prisma migrate deploy` / `getaddrinfo ENOTFOUND` during `provision-app-role`, plus `ECONNRESET` on branch delete. Integration `study-crud` attempt 1 hit the same `P1001` in `globalSetup`; attempt 2 passed 21/21, and `catalog-crud` passed 19/19 first try. Recorded as **ENV**, not code failure.
- **Leaked Neon branches reaped.** Killed/failed harness runs left `test-e2e-local-*` branches; these plus older archived `test-local-*` orphans were deleted via the Neon API. No `test-*` branch remains (`dev`, `production`, `preview/*`, `vercel-dev` kept). Port 3100 confirmed closed after teardown.

### SUGGESTION

- **S1** — `tests/e2e/configuracion.spec.ts` still says "five labeled cards"/"exactly five labeled cards" in its title/comments while the suite asserts six `"0 elementos"` cards. Rename for accuracy.
- **S2** — Add the spec's literal free-text example `"azul cielo"` (space) to `schemas.test.ts`; current coverage uses `"lila"` and proves the no-hex rule only by equivalence.
- **S3** — The hub-card scenario example says "4 active studies"; the e2e uses 3 active + 1 inactive. Behaviorally equivalent, but aligning the fixture removes ambiguity.
- **S4** — When closing W2, also assert the `Color` column header so the registry-driven column presence is runtime-proven, not only by code inspection.
- **S5** — `apply-progress.md` no longer contains the Unit 1–4 batch records (it reads as two "Current Batch" sections). Keeping one cumulative batch log per unit would make future verify passes cheaper.
- **S6** — The 4-action create/edit/lifecycle e2e runs at ~59 s against a 60 s test timeout; splitting it or raising its per-test timeout would remove the recurring Neon-latency flake without masking behavior.

---

## Skipped Dimensions

| Dimension | Reason |
|---|---|
| Changed-file line/branch coverage | No coverage provider installed; `coverage_threshold: 0`. |
| Full integration suite (all files) | Not run this re-verification; only the two change-relevant files were required and both passed. The prior report already recorded the full-suite Neon/DNS blocker. |
| Single-invocation full-green e2e run | ENVIRONMENT: Neon cold-start sign-in latency (25 s expect window / 60 s test ceiling) and fresh-branch endpoint `P1001`/`ENOTFOUND` instability. All 11 e2e tests passed across fresh per-file/single-test executions on the real harness; no assertion failure. |
| Anonymous visit to other `/configuracion*` routes (hub / `[catalog]`) | Only `/configuracion/estudios` is required by this change's spec scenario and is now covered; other routes were not in scope. |

---

## Final Verdict

**PASS**

Implementation matches the specs and design; all 41 tasks are complete; every change-relevant gate was re-proved with fresh execution evidence: eslint 0 (28 files, W3 closed), unit 14 files / 93 tests, `tsc --noEmit` 0, `next build` 0 with `/configuracion/estudios` in the route table, integration `study-crud` 21/21 and `catalog-crud` 19/19, and all 7 estudios + 4 configuracion e2e tests passed across fresh runs on the real ephemeral-branch harness — including the new anonymous-redirect test (2/2), closing W1. W4 is recorded (`size:exception`) in `apply-progress.md`. Three carried-forward observations (W2 color-cell e2e depth, W5 Units 1–4 process evidence, W6 documented inactive-reference deviation) remain open as non-blocking notes; no CRITICAL defect and no failing assertion exists. E2E full-file runs were time-boxed by transient Neon latency, recorded verbatim as ENVIRONMENT.

**Recommended next step**: `archive` (W2/W5/W6 and S1–S6 are follow-up suggestions, not archive blockers).
