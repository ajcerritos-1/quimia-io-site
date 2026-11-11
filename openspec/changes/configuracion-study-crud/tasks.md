# Tasks: Study Catalog CRUD (Story 2.2, Slice 2/2)

Change: `configuracion-study-crud` · Artifact store: hybrid (Engram `sdd/configuracion-study-crud/tasks` + this file) · Delivery strategy: auto-chain · Review budget: 400 changed lines (`additions + deletions`)

Scope: the Study admin CRUD surface plus `Container.color` authoring in the existing Recipientes engine. No schema/migration — slice 1/2 (`study-schema`) shipped `Study`, `StudyContainer`, and `Container.color`. Study↔Analyte links (2.3), packages (2.5), and orders/labels (Epic 6) are out.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~2,150 total (range 1,950–2,400). Unit 3a is the budget risk at ~550–650; Unit 6 (UI) ~420 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 registry/schemas → PR 2 `Container.color` → PR 3 study queries + create/update + integration → PR 4 lifecycle → PR 5 submit wrappers → PR 6 UI → PR 7 route/hub/e2e |
| Delivery strategy | auto-chain |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

Notes:
- `stacked-to-main` is encoded as the repo's actual practice: **sequential work-unit commits on `dev`**, each unit green and committed before the next. Alternative (one line): stacked feature branches off `dev` if parallel review is required. No pre-apply chain decision remains.
- Why High: the design forecast is ~2,150 authored lines; Story 2.1 overshot its own forecast (771 actual vs 320–380). Unit 3a cannot absorb the lifecycle slice without exceeding the budget; Unit 6 is close to it.
- Do not shrink or delete tests to hit 400. `size:exception` is acceptable for any unit still over budget after one honest pass.

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| 1 | `STUDY` registry + Zod schemas + unit tests; `CATALOGS` stays exactly 5 | PR 1 (dev) | `npx vitest run src/modules/catalog/study-registry.test.ts src/modules/catalog/study-schemas.test.ts` | N/A — client-safe modules; unit assertions are the full surface | Delete `study-registry.ts`, `study-schemas.ts`, both tests; the 2.1 registry/schemas are untouched |
| 2 | `Container.color` through registry/schemas/queries/create/update/submit wrappers + catalog tests | PR 2 (dev) | unit: `npx vitest run src/modules/catalog/registry.test.ts src/modules/catalog/schemas.test.ts`; integration: `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/catalog-crud.test.ts` | Real ephemeral Neon branch (serial) | Revert `registry.ts`, `schemas.ts`, `catalog-queries.ts`, both catalog actions, both submit wrappers, and the three test files |
| 3a | Study queries + create/update actions + P2003 helper + integration core | PR 3 (dev) | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts` | Real ephemeral Neon branch (serial) | Delete `study-queries.ts`, create/update actions, P2003 helper/export, `study-crud.test.ts`; units 1–2 remain |
| 3b | Deactivate/reactivate actions + lifecycle/no-op integration | PR 4 (dev) | same integration file | Real ephemeral Neon branch (serial) | Delete both lifecycle actions and the lifecycle test block; unit 3a remains |
| 4 | Four file-level `"use server"` FormData wrappers | PR 5 (dev) | `npx tsc --noEmit`; `npx next build` | N/A — no isolated wrapper harness; Phase 7 e2e is the runtime proof | Delete the four `submit-*-study.action.ts` files; units 1–3 remain |
| 5 | `Checkbox` primitive + `study-form`, create/edit dialogs, compact table | PR 6 (dev) | `npx tsc --noEmit`; `npx next build` | N/A — not mounted until Phase 7; e2e owns component runtime | Delete `checkbox.tsx` and the four `study-*.tsx` UI files; units 1–4 remain |
| 6 | Static `/configuracion/estudios` route + hub card + e2e + final gates | PR 7 (dev) | `npx playwright test tests/e2e/estudios.spec.ts`; final `npx vitest run` + integration + `npx tsc --noEmit` + `npx next build` | Manual server harness on Windows (see Phase 7) | Delete the route and e2e file; revert the hub hunk; units 1–5 remain |

## TDD Order Rules

- Per behavioral unit: author the focused test first (RED), run it, and record the exact failure reason — it must be the stated missing import/field/behavior, not a harness or syntax error.
- Then write the production code (GREEN) and re-run the focused command (REFACTOR).
- Thin `"use server"` wrappers and client-only UI have no isolated runtime harness in this repo (2.1 precedent): their gate is `tsc` + `next build`, and Phase 7's e2e is their runtime proof. Do not fabricate unit tests for them.
- Integration tests run serially against a real ephemeral Neon branch (`vitest.integration.config.ts`). A mocked Prisma client is never RLS/audit evidence.
- Each commit holds tests with the code they verify (work-unit commits); each unit is green before the next starts.

## Phase 1: Unit 1 — Study Registry & Schemas (PR 1, base `dev`)

- [x] 1.1 RED — Create `src/modules/catalog/study-registry.test.ts`: `STUDY` is `{ slug:"estudios", label:"Estudios", entity:"Study", actionPrefix:"STUDY", href:"/configuracion/estudios" }`; `studyHref()` returns `/configuracion/estudios`; `Object.keys(CATALOGS)` is still exactly the five slugs. Run `npx vitest run src/modules/catalog/study-registry.test.ts`. Verify: fails on the missing module, not on an assertion.
- [x] 1.2 RED — Create `study-schemas.test.ts`: full create payload; missing `code`/`name`/`area`/`sampleTypeId`/`methodId`/`techniqueId`/`price` rejected; price `12.345` and `-1` rejected; `processDays` defaults 1 and `-1` rejected; equipment `""`/null → null; flags `"on"` → true and absent → false (assert `"false"` is not true); `containerIds` dedupe and `[]` rejected; update requires `id`. Run. Verify: fails on the missing module.
- [x] 1.3 GREEN — Create `study-registry.ts`: `StudySlug`, `StudyKindDef`, `STUDY`, `studyHref`; zero imports, client-safe; `CATALOGS`/`CatalogSlug`/`catalogHref` untouched. Run 1.1. Verify: passes.
- [x] 1.4 GREEN — Create `study-schemas.ts`: `price` (`^\d{1,8}(\.\d{1,2})?$`), `flag` (explicit `"on" || true` preprocess), `optId`, `containerIds` (dedupe + `min(1)`), `base`, `studyCreateSchema`, `studyUpdateSchema`, `studyIdSchema`, `z.input` types. Run 1.2. Verify: passes.
- [x] 1.5 REFACTOR — Run `npx vitest run src/modules/catalog/study-registry.test.ts src/modules/catalog/study-schemas.test.ts src/modules/catalog/registry.test.ts src/modules/catalog/schemas.test.ts`. Verify: green; grep the two new modules for `server-only`, `@/shared/db`, and Prisma (none). Commit Unit 1 with its tests.

Rollback: delete `study-registry.ts`, `study-schemas.ts`, and both tests; the 2.1 registry/schemas and every later phase are untouched.

## Phase 2: Unit 2 — `Container.color` Through the Generic 2.1 Catalog Surface (PR 2, base `dev`)

- [x] 2.1 RED — Edit `registry.test.ts`: `recipientes.fields` is exactly `{ name, color }` with `color.required === false`; the other three non-equipment catalogs stay `name`-only; `equipos` unchanged; `CATALOGS` still 5 keys. Run the unit command. Verify: fails on the missing `color`.
- [x] 2.2 RED — Edit `schemas.test.ts`: recipientes create/update accept `color:"lila"` and preserve it; `""`/null/absent → null; non-recipientes payloads are unchanged. Run. Verify: fails because the rendered schema does not carry/normalize `color`.
- [x] 2.3 RED — Edit `tests/integration/catalog/catalog-crud.test.ts`: create Container "tubo lila EDTA" with color "lila" → row stores it and `CONTAINER_CREATED.after.color === "lila"`; update "lila"→"rojo" → `CONTAINER_UPDATED` before/after colors. Run `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/catalog-crud.test.ts`. Verify: fails on the missing color write.
- [x] 2.4 GREEN — Add `color: { label:"Color", type:"text", required:false }` to `CATALOGS.recipientes.fields` in `registry.ts`. Run 2.1. Verify: passes.
- [x] 2.5 GREEN — Add the recipientes `color` preprocess (`""`/null → null, else `z.string()`) to both `recipientes` branches in `schemas.ts`. Run 2.2. Verify: passes.
- [x] 2.6 GREEN — In `catalog-queries.ts`, the `recipientes` branch returns `values: { name: r.name, color: r.color }`; the registry-driven table renders it with no component change. Verify: `npx tsc --noEmit`.
- [x] 2.7 GREEN — In `create-catalog.action.ts`/`update-catalog.action.ts`, the recipientes branches write `color: data.color ?? null` and include `color` in `after`/`before`; `submit-create-catalog.action.ts`/`submit-update-catalog.action.ts` map empty → null. Run 2.3. Verify: passes.
- [x] 2.8 REFACTOR — Run the Phase 2 unit command + the focused integration command + `npx tsc --noEmit`. Verify: green; `git diff --name-only` shows no `prisma/`, migration, GRANT, or RLS file. Commit Unit 2 with its tests. The P2003 helper is deferred to 3.2 because its proof lives in the study integration test.

Rollback: revert `registry.ts`, `schemas.ts`, `catalog-queries.ts`, both catalog actions, both submit wrappers, `registry.test.ts`, `schemas.test.ts`, and `catalog-crud.test.ts`; Unit 1 remains. No migration exists to revert.

## Phase 3: Unit 3a — Study Queries + Create/Update Actions + Integration Core (PR 3, base `dev`)

- [x] 3.1 RED — Create `tests/integration/catalog/study-crud.test.ts` on the real-branch harness (`createTenant`/`seedCatalogs`/`addContainer`/`asTenant` from `study-fixtures.ts`; one sign-in per role): create with two distinct containers + `STUDY_CREATED` in one transaction with sorted `containerIds`; defaults (`processDays` 1, five flags false); equipment null; price `"1234.50"` round-trips; duplicate `(tenantId, code)` → 409 with no row/audit; same code in another tenant allowed; duplicate name allowed; update replaces B+B+C → B,C with `STUDY_UPDATED` before/after `containerIds`; unknown/cross-tenant id → 404; zero containers → 400; non-admin → 403 `CATALOG_ADMIN_ACTION_DENIED`; tampered cross-tenant method/container id → 400; list ordered/tenant-scoped with `price` string; options active-only + current inactive labeled `(inactivo)`; no tenant-B rows. Run the focused integration command. Verify: fails on missing imports, not on harness setup.
- [x] 3.2 GREEN — Add `isForeignKeyConstraintViolation` (P2003) to `src/shared/db/errors.ts` and export it from `src/shared/db/index.ts`. Verify: `npx tsc --noEmit`.
- [x] 3.3 GREEN — Create `study-queries.ts`: `SerializedStudyRow`, `StudyFormOptions`, `listStudyRows` (containers as `{id,name,color}`, `price.toFixed(2)`, `isActive`), `getStudyFormOptions` (active-only, name-ordered, plus current ids suffixed `(inactivo)`), `countActiveStudies`; every read via `scoped(ctx)`, no bare `prisma.study`. Verify: `npx tsc --noEmit`.
- [x] 3.4 GREEN — Create `create-study.action.ts`: schema → 400 `VALIDATION_ERROR`; `requireCatalogAdmin(..., {entity:"Study", attemptedAction:"STUDY_CREATE"})`; one `transaction` → `tx.study.create` + deduped `tx.studyContainer.createMany` + `writeAuditLog` `STUDY_CREATED` with sorted `containerIds`; `P2002` → 409 `CODE_IN_USE`; `P2003` → 400. Run the create subset. Verify: create/audit/409/tampered tests pass.
- [x] 3.5 GREEN — Create `update-study.action.ts`: schema; guard `STUDY_UPDATE` + `entityId`; transaction → `findUnique` 404 → `deleteMany({studyId,tenantId})` → `createMany` → `update` → `STUDY_UPDATED` before/after sorted `containerIds`; `P2002`/`P2003` mapped. Run the update subset. Verify: replace/dedupe/404/tampered tests pass.
- [x] 3.6 REFACTOR — Run the full focused integration command + `npx tsc --noEmit`. Verify: all Phase 3 tests green; grep shows no `prisma.study`/`prisma.studyContainer`; every audit write is inside the same transaction. Commit Unit 3a with its tests.

Rollback: delete `study-queries.ts`, `create-study.action.ts`, `update-study.action.ts`, the P2003 helper/export, and `study-crud.test.ts`; Units 1–2 and the shipped `Study` schema remain.

## Phase 4: Unit 3b — Lifecycle Actions + Integration (PR 4, base `dev`)

- [x] 4.1 RED — Append lifecycle cases to `study-crud.test.ts`: deactivate active → `isActive:false` + `STUDY_DEACTIVATED`, row remains; reactivate inactive → true + `STUDY_REACTIVATED`; deactivate-already-inactive / reactivate-already-active write no mutation and no audit; cross-tenant id → 404. Run the focused integration command. Verify: fails on the missing modules.
- [x] 4.2 GREEN — Create `deactivate-study.action.ts`: `studyIdSchema`; guard `STUDY_DEACTIVATE`; transaction → `findUnique` 404 → no-op if already inactive → update false + `STUDY_DEACTIVATED`; no hard delete.
- [x] 4.3 GREEN — Create `reactivate-study.action.ts` mirror: guard `STUDY_REACTIVATE`; no-op if active; update true + `STUDY_REACTIVATED`.
- [x] 4.4 REFACTOR — Run `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts` + `npx tsc --noEmit`. Verify: green; no-op scenarios write zero audit rows. Commit Unit 3b with its tests.

Rollback: delete both lifecycle actions and the lifecycle test block; Unit 3a remains and its tests still pass.

## Phase 5: Unit 4 — Four `"use server"` Submit Wrappers (PR 5, base `dev`)

- [x] 5.1 Create `submit-create-study.action.ts` (file-level `"use server"`, its own file for Turbopack): `headers()` → tenantId (`UNRESOLVED_TENANT` → error result) + requestId; map FormData (`containerIds = formData.getAll("containerIds")`, price as a raw validated string, flags `"on"`/absent, equipment `""` → null, patientConditions `""` → null, `processDays` raw); call `createStudy`; translate `AppError` → `SubmitStudyResult { ok, message, fieldErrors }`; on success `revalidatePath("/configuracion")` + `revalidatePath("/configuracion/estudios")`.
- [x] 5.2 Create `submit-update-study.action.ts` — same mapping plus the hidden `id`.
- [x] 5.3 Create `submit-deactivate-study.action.ts` — maps `{ id }` only.
- [x] 5.4 Create `submit-reactivate-study.action.ts` — mirrors 5.3.
- [x] 5.5 Gate — Run `npx tsc --noEmit` and `npx next build`. Verify: both pass; no Prisma/`pg` in the client bundle; no inline `"use server"` co-located with plain action exports. Wrappers have no isolated harness (2.1 precedent); Phase 7 e2e is the runtime proof.

Rollback: delete the four wrapper files; Units 1–3 remain and still pass.

## Phase 6: Unit 5 — Study UI + `Checkbox` Primitive (PR 6, base `dev`)

- [x] 6.1 Create `src/components/ui/checkbox.tsx`: native `<input type="checkbox">`, `data-slot="checkbox"`, styled like `input.tsx`/`select.tsx`; no Base UI. Verify: `npx tsc --noEmit`.
- [x] 6.2 Create `study-form.tsx`: client `StudyRow` twin (plus `containerIds` and scalar ids); props `initialValues`, `options`, `firstFieldRef`, `onSuccess`, `onCancel`; code/name/area inputs; native `Select` for sampleType/method/technique/equipment (equipment has an empty option); plain `<textarea>` for patientConditions; number processDays; text price; five `Checkbox` flags; native `<select multiple name="containerIds">`; inactive current options suffixed `(inactivo)`; client `studyCreateSchema`/`studyUpdateSchema` `safeParse`; `useActionState` + `useEffect(state.ok)`.
- [x] 6.3 Create `study-create-dialog.tsx` (`ModalDialog` + form, auto-close on success).
- [x] 6.4 Create `study-edit-dialog.tsx` (per-row trigger, pre-filled scalars/ids/containers via `defaultValue`/`defaultSelected`).
- [x] 6.5 Create `study-table.tsx`: compact columns Código · Nombre · Área · Muestra · Método · Técnica · Equipo · Recipientes (names joined) · Precio · IVA · Estado · Acciones; `StatusBadge`; Editar/Desactivar/Reactivar; empty state. Print flags/processDays/patientConditions stay form-only.
- [x] 6.6 Gate — Run `npx tsc --noEmit` and `npx next build`. Verify: clean; no `@/shared/db`/Prisma import in any `ui/study-*.tsx`; component runtime is covered by Phase 7 e2e (no jsdom/RTL harness in this repo). Commit Unit 5.

Rollback: delete `checkbox.tsx` and the four `study-*.tsx` UI files; Units 1–4 remain; no route mounts them yet.

## Phase 7: Unit 6 — Static Route, Hub Card, E2E, Final Gates (PR 7, base `dev`)

- [x] 7.1 RED — Create `tests/e2e/estudios.spec.ts` (pattern `tests/e2e/configuracion.spec.ts` + `seed.ts`): admin sees the "Estudios" hub card with its active count; `/configuracion/estudios` renders; create via `selectOption` for sample/method/technique/equipment/containers plus price/flags/checkbox; row appears; edit pre-fills; deactivate/reactivate flips the badge; duplicate code shows a user-visible error; non-admin gets 404; `/configuracion/inexistente` still 404s. Start the manual harness with `npx tsx scripts/e2e/start-server.ts`, then run `$env:E2E_REUSE_SERVER=1; npx playwright test tests/e2e/estudios.spec.ts`. Verify: fails because the Estudios card/route do not exist, not because of the harness.
  - RED evidence: 4/6 failed on the intended missing surface — `getByRole('heading',{name:'Estudios'})` not found on the hub and on `/configuracion/estudios` (route absent → 404); the duplicate/inactive cases failed on the same missing route. The two 404-only cases passed trivially (no route yet). One duplicate-case failure was a separate cold-start sign-in stall (25s) — noted, not the RED reason.
- [x] 7.2 GREEN — Create `src/app/(app)/configuracion/estudios/page.tsx`: static route; `headers()` → tenant/requestId; `requireCatalogAdmin(..., {entity:"Study"})` (401 → `redirect("/sign-in")`, 403 → `notFound()`); load `listStudyRows` + `getStudyFormOptions`; `PageHeader` "Estudios" + `StudyCreateDialog` + `StudyTable`. Verify: the page test passes.
- [x] 7.3 GREEN — Modify `src/app/(app)/configuracion/page.tsx`: build `CONFIGURACION_CARDS = [...CATALOGS cards, STUDY card]`, append the "Estudios" card linking `studyHref()` and `await countActiveStudies(ctx)` alongside `getCatalogStats`; keep the five catalog cards and "0 elementos" behavior. Verify: hub shows six cards; no `nav-items.ts`/`sidebar.tsx` change.
  - Required adjustment: `tests/e2e/configuracion.spec.ts` asserted `getByText("0 elementos")` count 5; the sixth (empty) Estudios card legitimately makes it 6. Updated the stale assertion to 6 (no behavior change).
- [x] 7.4 GREEN (e2e) — With the manual server running, run `$env:E2E_REUSE_SERVER=1; npx playwright test tests/e2e/estudios.spec.ts`. Verify: all scenarios pass, including non-admin 404 and unknown-slug 404.
  - Result: 6/6 passed. The detached manual harness was flaky on this Windows/Neon machine (one start failed P1001; one detached launch produced no process), so the final green run used Playwright's own managed `webServer` (`npx playwright test tests/e2e/estudios.spec.ts`, 2.2m) — the same `start-server.ts` branch/build/serve path. One real test bug found and fixed in 7.1: an open modal makes the table inert, so the duplicate case now closes the dialog before asserting the row count.
- [x] 7.5 Final gates — Run `npx vitest run` (unit), `npx vitest run --config vitest.integration.config.ts` (serial, real branch), `npx tsc --noEmit`, and `npx next build`. Verify: all green; the existing 2.1 `registry.test.ts`, `schemas.test.ts`, `catalog-crud.test.ts`, and `configuracion.spec.ts` remain green.
  - `npx vitest run` 93/93 (14 files); `npx tsc --noEmit` clean; `npx next build` clean (`/configuracion/estudios` in the route table); `configuracion.spec.ts` 4/4 (managed webServer). Integration: `catalog-crud.test.ts` 19/19 and `study-crud.test.ts` 21/21 green when run per-file. The single full-suite integration invocation hit a transient Neon/DNS loss (`Connection terminated unexpectedly`, `getaddrinfo ENOTFOUND console.neon.tech`); the pre-existing `study-rls.test.ts` also hung ~21 min on that run. Not caused by this unit; see apply-progress for the exact error and the per-file re-run that passed.
- [x] 7.6 Acceptance audit — Map every `study-administration` scenario (surface/admin-only, registry, create, update, 409, validation, lifecycle, reads, cross-tenant 400, hub count) and every `catalog-administration` color scenario to a passing test. Verify: no scenario is left unproven.
  - Audit written to `apply-progress.md`. All scenarios map to a passing test except "Unauthenticated user is redirected" on `/configuracion/estudios` — UNPROVEN (no test drives an unauthenticated request to the gated route; the 401→redirect path exists but is uncovered, as it also is for the 2.1 pages). The color "table displays" scenario is proven at contract level (persistence + `listCatalogRows` returns `color` + registry-driven renderer), not by a literal cell-text e2e assertion.
- [x] 7.7 Close — Commit Unit 6 with route + hub + e2e; record actual line counts against the forecast; if any unit exceeds 400, record `size:exception` rather than deleting tests. Verify: `git diff --name-only` contains no migration, no schema, and no `nav-items` change.
  - Actual: 481 additions / 23 deletions (504 changed) vs ~280 (design) / ~420 (tasks) forecast → **`size:exception`**. No migration, schema, or `nav-items.ts`/`sidebar.tsx` change.

Rollback: delete `estudios/page.tsx` and `estudios.spec.ts`; revert the hub card/count hunk; Units 1–5 remain; the five-catalog hub and the `[catalog]` catch-all are unchanged.

## Known Risks

- Unit 3a (~550–650) is the budget risk. Do not split its integration tests away from the actions they verify; use `size:exception` if an honest pass still exceeds 400.
- Neon free-tier branch cap: the integration global setup creates/tears down one branch per run; reaping is verified in the close task.
- Windows Playwright hang: always use the manual `npx tsx scripts/e2e/start-server.ts` + `$env:E2E_REUSE_SERVER=1` sequence.
- Decimal: never import `Prisma.Decimal` into React or audit JSON; `toFixed(2)` out, validated string in.
- Booleans: never `z.coerce.boolean()` (`"false"` becomes true); use the explicit `"on"` preprocess.
- P2003: the helper is added in 3.2; tampered cross-tenant catalog/container ids must surface as 400, not 500.
- `Container.color` requires no migration, GRANT, or RLS policy — the table-level grant and existing tenant policy cover the column.
- `study_container` delete+create loses row identity; acceptable because the join has no timestamps/metadata.
- `registry.test.ts`'s "single name field" loop must exempt `recipientes` (now `name` + `color`).
