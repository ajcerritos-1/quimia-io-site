# Exploration: Study Catalog CRUD (Story 2.2, slice 2/2)

> Read-only exploration. No source files were modified. Claims below trace to files
> read during this phase; paths/lines are inline. This document answers the D11
> mechanism question and the slice-2/2 scope forecast, not product requirements.

## Current State

The schema half of Story 2.2 is shipped and merged. `prisma/schema.prisma`
lines 208-265 define `Study` (14 business columns + lifecycle/timestamps) and
`StudyContainer` (explicit M2M join with its own `tenantId`), with composite
tenant-scoped FKs and `onDelete: Restrict`; `Container.color` exists (lines
165-188). RLS/FORCE and the composite-FK proofs are green in
`tests/integration/catalog/study-{schema,rls,fk,m2m}.test.ts` and
`container-color.test.ts`. Nothing in `src/**` references `Study` yet
(`src/modules/study` does not exist; `StudyContainer` has no UI or action).

The Story 2.1 CRUD template is real code, not just an archived design:

- **Registry is locked to five kinds.** `src/modules/catalog/registry.ts:16-45`
  declares `CatalogSlug` as exactly the five kebab-case slugs and
  `CATALOGS: Record<CatalogSlug, CatalogKindDef>`. `CatalogFieldDef`
  (`registry.ts:23-27`) only supports `type: "text" | "date"` and
  `required: boolean`. `src/modules/catalog/registry.test.ts:5-6` asserts
  `Object.keys(CATALOGS)` is exactly those five slugs.
- **Generic row shape is text-only.** `SerializedCatalogRow.values` is
  `Record<string, string | null>` (`server/catalog-queries.ts:16-22`). The
  generic form renders one `<Input>` per field
  (`ui/catalog-form.tsx:164-179`); the generic table renders one text `<td>`
  per field (`ui/catalog-table.tsx:88-120`). Neither can represent a select,
  a checkbox/boolean, a numeric/decimal field, or an M2M collection without
  changing their contracts.
- **Server actions are five-way switches.** `createCatalog` /
  `updateCatalog` / `deactivateCatalog` / `reactivateCatalog` each `switch`
  over the five `CatalogSlug` literals and call the concrete typed delegate
  (`server/create-catalog.action.ts:45-132`, `update-catalog.action.ts:48-184`,
  `deactivate-catalog.action.ts:48-119`, `reactivate-catalog.action.ts:35-106`).
  `catalog-queries.ts:28-76` does the same for reads.
- **Admin guard is reusable in shape but not in its action union.**
  `requireCatalogAdmin` (`server/require-catalog-admin.ts:40-51`) is a thin
  `requireRole([admin])` wrapper with a caller-supplied `entity` and a fixed
  denial action `CATALOG_ADMIN_ACTION_DENIED`. Its
  `CatalogAttemptedAction` union (`require-catalog-admin.ts:20-24`) has only
  `CATALOG_CREATE|UPDATE|DEACTIVATE|REACTIVATE`.
- **Hub and routing are registry-driven.** The hub maps
  `Object.keys(CATALOGS)` to cards (`src/app/(app)/configuracion/page.tsx:55-87`).
  `/configuracion/[catalog]` resolves the segment through `CATALOGS`
  (`[catalog]/page.tsx:34-36,63-72`). A new static `/configuracion/estudios`
  route would take precedence over the dynamic `[catalog]` route in the App
  Router; the dynamic route remains the catch-all for the five catalogs and
  unknown slugs (which already 404).
- **Nav needs no change.** "Configuración" already exists
  (`src/components/shell/nav-items.ts:32-35`) and the sidebar already uses
  `pathname.startsWith(item.href)` (`sidebar.tsx:48`).
- **Tenant-safe DB path exists and is model-agnostic.**
  `scoped(ctx)` and `transaction(ctx, fn)` are the only entry points
  (`src/shared/db/scoped.ts:66-101`); `writeAuditLog` writes inside a caller's
  `tx` (`src/shared/db/audit.ts:29-47`). `isUniqueConstraintViolation` covers
  P2002 only (`src/shared/db/errors.ts:10-15`); P2003 (FK violation) is not
  translated today.
- **No Decimal handling exists anywhere in `src/**`.** A grep for `Decimal`
  in `src` returned zero matches. `Study.price` is the first Decimal field
  that must cross the server/client boundary and the audit-JSON boundary.
- **UI primitives available:** `Button`, `Card*`, `Field*`, `Input`,
  `Label`, `ModalDialog`, `PageHeader`, `Select` (native `<select>`),
  `Separator`, `StatusBadge` (`src/components/ui/`). There is **no**
  `Checkbox` or `Textarea` primitive.
- **Tests:** unit config includes `src/**/*.test.ts` (`vitest.config.ts:31-35`);
  integration runs serially against a real ephemeral Neon branch
  (`vitest.integration.config.ts:28-50`); e2e drives a built `next start` via
  `scripts/e2e/start-server.ts` (`playwright.config.ts:70-87`). The 2.1 e2e
  pattern is `tests/e2e/configuracion.spec.ts:37-195`; the 2.1 integration
  pattern (seed tenant/users, sign in once per role, call plain actions) is
  `tests/integration/catalog/catalog-crud.test.ts:122-140`.

**Scope forecast check.** The story exploration forecast ~1,000-1,500 changed
lines with High 400-line risk (`openspec/changes/study-schema/exploration.md:71`).
That is credible for production code; with unit + integration + e2e tests the
realistic range is closer to ~1,800-2,300 authored lines. The 2.1 CRUD change
needed five chained PRs for a smaller field surface, so this slice will need
five or six slices (see "PR slicing").

## Affected Areas

- `src/modules/catalog/study-registry.ts` — new client-safe Study definition
  (`STUDY`, `StudySlug = "estudios"`, `studyHref()`); no Prisma imports.
- `src/modules/catalog/study-schemas.ts` — new shared Zod schemas for create,
  update, and `{ id }` lifecycle inputs (client-safe).
- `src/modules/catalog/server/study-queries.ts` — new typed reads:
  `listStudyRows`, `getStudyFormOptions`, `countActiveStudies`.
- `src/modules/catalog/server/{create,update,deactivate,reactivate}-study.action.ts`
  — new plain actions (server-only), one entity, no five-way switch.
- `src/modules/catalog/server/submit-*-study.action.ts` (4 files) — new
  file-level `"use server"` FormData wrappers.
- `src/modules/catalog/server/require-catalog-admin.ts` — widen
  `CatalogAttemptedAction` with `STUDY_*` (minimal, additive) or add a thin
  study-specific wrapper.
- `src/modules/catalog/ui/{study-form,study-create-dialog,study-edit-dialog,study-table}.tsx`
  — new Study-specific UI. The generic `CatalogForm`/`CatalogTable`/dialogs
  are **not** reusable as-is (text/date + `Record<string,string|null>` only).
- `src/components/ui/checkbox.tsx` (possibly new) — print flags need a
  checkbox; the primitive does not exist today. Alternatively use native
  `<input type="checkbox">` inside `Field`.
- `src/app/(app)/configuracion/estudios/page.tsx` — new static route (admin
  gate, options load, table, create dialog).
- `src/app/(app)/configuracion/page.tsx` — add the "Estudios" card and active
  count; `getCatalogStats` can stay unchanged.
- `src/app/(app)/configuracion/estudios/page.tsx` — static segment wins over
  `[catalog]`; `[catalog]/page.tsx` itself needs no change.
- `src/shared/db/errors.ts` + `src/shared/db/index.ts` — only if a tampered
  cross-tenant catalog id should be a 400 rather than a 500: add
  `isForeignKeyConstraintViolation` (P2003) and export it.
- `tests/integration/catalog/study-crud.test.ts` — new action-level proof.
- `src/modules/catalog/study-{registry,schemas}.test.ts` — new unit tests.
- `tests/e2e/estudios.spec.ts` — new e2e (or a new `test.describe` block in
  `tests/e2e/configuracion.spec.ts`).
- `src/components/shell/{nav-items,sidebar}.tsx` — **no change** (already
  supports the hub and sub-route highlighting).

## Approaches

1. **Add `estudios` as a sixth `CATALOGS` kind and generalize the generic engine.**
   - Pros: one registry/hub loop; potentially reuse `CatalogForm`,
     `CatalogTable`, and the submit wrappers.
   - Cons: breaks the exact-five contract (`registry.test.ts:5-6`), expands
     `CatalogSlug` and every five-way switch; `CatalogFieldDef` cannot express
     selects, booleans, Decimal, or M2M without turning the generic engine
     into a form framework; every 2.1 action gains a 14-field branch; high
     regression risk on shipped code.
   - Effort: High.

2. **Create a new `src/modules/study/` vertical slice.**
   - Pros: clean AD-1 module boundary; zero changes to the catalog module;
     explicit ownership of Study.
   - Cons: duplicates the admin guard pattern, query/action/UI boilerplate,
     and decisions already established by 2.1; the hub must import a second
     module's registry; the story explicitly says Study CRUD reuses the
     catalog module layout.
   - Effort: Medium-High.

3. **Keep Study-specific files inside `src/modules/catalog/` with a separate
   `STUDY` definition and a static `/configuracion/estudios` route.**
   - Pros: leaves `CATALOGS`, `catalogHref`, `CatalogSlug`, the generic
     form/table, and all 2.1 tests untouched; reuses the guard, audit
     writer, scoped DB wrapper, primitives, and test harness; the hub adds
     one card; the static route cleanly bypasses `[catalog]`; smallest blast
     radius.
   - Cons: the module grows; some action boilerplate is study-specific rather
     than generic; requires a small additive widening of the guard's
     `attemptedAction` union; Study cannot reuse `CatalogForm`/`CatalogTable`.
   - Effort: Medium.

## Recommendation

**Option 3.** Concretely:

- **Registry (Q1).** Add `src/modules/catalog/study-registry.ts` exporting
  `StudySlug = "estudios"`, a `STUDY` object
  `{ slug, label: "Estudios", entity: "Study", actionPrefix: "STUDY", href: "/configuracion/estudios" }`,
  and `studyHref()`. Do **not** add the key to `CATALOGS` and do **not**
  change `catalogHref`. Consequences: the hub appends one card (or maps a
  `CONFIGURACION_CARDS` list built from `CATALOGS` plus `STUDY`); the
  `/configuracion/estudios` static route wins over `[catalog]`; unknown
  slugs keep 404ing through the dynamic route; the 2.1 registry test and
  `catalogHref` contract stay green. `getCatalogStats` keeps its signature;
  the hub calls `countActiveStudies(ctx)` alongside it.

- **Reuse matrix (Q2).**
  - *Reuse as-is:* `transaction()`/`scoped()` (`src/shared/db/scoped.ts`),
    `writeAuditLog` (`audit.ts:29-47`), `AppError`, `isUniqueConstraintViolation`,
    `requireCatalogAdmin` (after additive union widening), `PageHeader`,
    `Field*`, `Input`, `Select`, `Button`, `ModalDialog`, `Card*`,
    `StatusBadge`, the hub/per-kind page gate pattern
    (`page.tsx:33-51`, `[catalog]/page.tsx:38-61`), `tests/e2e/seed.ts`
    helpers, and the integration harness pattern.
  - *Generalize, minimally:* widen `CatalogAttemptedAction` with
    `STUDY_CREATE | STUDY_UPDATE | STUDY_DEACTIVATE | STUDY_REACTIVATE`
    (`require-catalog-admin.ts:20-24`) so the denial audit keeps an attempted
    action; optionally add `isForeignKeyConstraintViolation` (P2003) to
    `src/shared/db/errors.ts` and map a tampered cross-tenant catalog id to a
    400; add a `Checkbox` primitive (or use native checkbox inputs) for the
    print flags.
  - *Study-specific:* registry, schemas, queries, four plain actions, four
    submit wrappers, study form/dialogs/table, the static route, and tests.
  - *Do not reuse:* `CatalogForm`, `CatalogTable`, the generic dialogs,
    `catalogCreateSchema`/`catalogUpdateSchema`/`catalogIdSchema`, and the
    five-way switches. Their contracts are structurally too narrow.

- **Catalog options and containers (Q3).** `getStudyFormOptions(ctx)` in
  `study-queries.ts` returns five option lists:
  `sampleType`, `method`, `technique`, `equipment` (all `where: { isActive: true }`,
  `orderBy: { name: "asc" }`, `select: { id, name, isActive }`) and
  `container` (same plus `color`). On edit, pass the study's current ids as
  `includeIds` so a row that references a deactivated catalog row still
  appears (the schema spec explicitly keeps deactivated rows referenceable);
  label such options with an "(inactivo)" suffix. Run the five reads in
  parallel with `scoped(ctx)` (mirroring `getCatalogStats`,
  `catalog-queries.ts:94-103`); if the free-tier connection budget complains,
  switch to one `transaction()` with five awaits. For the M2M:
  `listStudyRows` includes
  `containers: { include: { container: { select: { id, name, color, isActive } } } }`
  and serializes `containers` as `{ id, name, color }[]`. The form submits
  `containerIds`; the submit wrapper reads `formData.getAll("containerIds")`;
  Zod dedupes with `new Set` and enforces `.min(1, "Selecciona al menos un recipiente.")`.
  Create: `tx.study.create(...)` then `tx.studyContainer.createMany({ data: ids.map((containerId) => ({ tenantId, studyId, containerId })) })`
  in the same transaction. Update: replace the set atomically with
  `tx.studyContainer.deleteMany({ where: { studyId, tenantId } })` followed by
  `createMany` (the join has no timestamps/identity to preserve). A
  cross-tenant `containerId` then fails on the composite FK. A native
  `<select multiple>` reuses the existing `Select` primitive and is e2e-friendly
  (`selectOption([...])`); a checkbox grid is more discoverable but needs the
  missing `Checkbox` primitive. Recommend the native multi-select for this
  slice.

- **Serialization (Q4).** Define a client-safe `StudyRow` twin of the server
  `SerializedStudyRow` (same pattern as `CatalogRow`, `catalog-form.tsx:38-44`):
  `price: string` via `row.price.toFixed(2)`; `processDays: number`; booleans
  as real booleans; `patientConditions: string | null`; catalog refs as
  `{ id, name }`; `containers: { id, name, color }[]`. Never pass a Prisma
  `Decimal` object across the boundary (React/Next serialization and audit
  `Prisma.InputJsonValue` both reject it; JSON snapshots use
  `price.toFixed(2)`). At the FormData boundary everything is a string:
  `price` stays a validated decimal string and is passed to Prisma as a
  string (Prisma accepts `Decimal | number | string`; do not import
  `Prisma.Decimal` outside `src/shared/db`), `processDays` is
  `z.coerce.number().int().min(0)`, `equipmentId` preprocesses `""` to `null`,
  `patientConditions`/`area` are trimmed strings, and the five booleans use
  `z.preprocess((v) => v === "on" || v === true, z.boolean())` — **not**
  `z.coerce.boolean()` (it turns the string `"false"` into `true`).
  `price` validation should be a `^\d{1,8}(\.\d{1,2})?$` string rule (or an
  equivalent cents check), matching `Decimal(10,2)`.

- **Audit (Q5).** One transaction per mutation; `writeAuditLog(tx, ...)`:
  - Create: `entity: "Study"`, `entityId: row.id`, `action: "STUDY_CREATED"`,
    `before: null`, `after: { ...14 scalars, containerIds: sortedIds }`.
  - Update: `action: "STUDY_UPDATED"`, `before`/`after` with the same scalar
    snapshot plus `containerIds`, so a link-set change is auditable.
  - Deactivate/reactivate: `STUDY_DEACTIVATED` / `STUDY_REACTIVATED`,
    `before: { isActive: true|false }`, `after: { isActive: false|true }`;
    a no-op (already in the target state) skips both the mutation and the
    audit entry, exactly like 2.1 (`deactivate-catalog.action.ts:56-61,121-129`).
  - Non-admin denial: reuse `requireCatalogAdmin` with `entity: "Study"` and
    `attemptedAction: "STUDY_*"`; the denial action stays
    `CATALOG_ADMIN_ACTION_DENIED` unless the team prefers a dedicated
    `STUDY_ADMIN_ACTION_DENIED` (one more constant, no behavioral gain).
  - Duplicate `(tenantId, code)` is P2002 → `AppError("CODE_IN_USE",
    "Ya existe un estudio con este código.", { status: 409 })`; `name` is not
    unique (schema spec R4).

- **RLS-safe path (Q6).** Every read is `scoped(ctx)`; every mutation
  (including the join rows) is inside
  `transaction({ tenantId: actor.tenantId, role: actor.role }, async (tx) => ...)`.
  No `prisma.study`/`prisma.studyContainer` call exists anywhere (AD-3;
  `openspec/config.yaml` apply rules). `findUnique({ where: { id } })` inside
  the transaction is safe: RLS returns `null` for another tenant, which maps to
  a 404. The same transaction covers the study row, the container links, and
  the audit row, so a failure leaves no partial write.

- **Test strategy (Q7).**
  - *Unit* (`npx vitest run src/modules/catalog/study-registry.test.ts src/modules/catalog/study-schemas.test.ts`):
    registry slug/label/entity/actionPrefix/href, and a guard that `CATALOGS`
    still has exactly five keys; schema accepts a full payload, rejects a
    missing required field, maps `""` equipment to null, enforces >=1
    deduped container, validates price/processDays, and parses each boolean
    from `"on"`/absent.
  - *Integration* (`npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts`,
    real ephemeral Neon branch, serial): create + `STUDY_CREATED` atomic +
    one join row per container; duplicate code → 409 and no row; same code in
    another tenant allowed; update + `STUDY_UPDATED` before/after including
    `containerIds`; equipment null; Decimal fidelity; deactivate/reactivate +
    no-op; non-admin → 403 + `CATALOG_ADMIN_ACTION_DENIED`; list/options are
    tenant-scoped and ordered; tampered cross-tenant catalog/container id is
    rejected by the composite FK (P2003; translate to 400 if the helper is
    added); a request with zero containers is rejected by validation. Reuse
    `tests/integration/catalog/study-fixtures.ts` for owner-seeded catalogs and
    the sign-in-once-per-role pattern from `catalog-crud.test.ts:122-140`.
  - *E2E* (`tests/e2e/estudios.spec.ts`): admin sees the "Estudios" hub card,
    opens `/configuracion/estudios`, creates a study selecting sample type,
    method, technique, equipment, one or two containers, price, tax and print
    flags (asserting the selects, not free text), sees the row; edit pre-fills;
    deactivate/reactivate flips the badge; a duplicate code shows a
    user-visible error; non-admin gets 404. On this Windows machine the
    Playwright `webServer` spawn hangs (`playwright.config.ts:74-81`), so run
    manually: `npx tsx scripts/e2e/start-server.ts` in one terminal, then
    `$env:E2E_REUSE_SERVER=1; npx playwright test tests/e2e/estudios.spec.ts`.
  - Gates: `npx tsc --noEmit`, `npx next build`.

- **PR slicing (Q8).** Five or six chained PRs:
  1. `study-registry.ts` + `study-schemas.ts` + unit tests (client-safe).
  2. `study-queries.ts` + four plain actions + integration tests (the largest
     slice; if it exceeds 400 lines, split the integration file into its own
     PR 2b).
  3. Four `"use server"` submit wrappers.
  4. UI: `study-form.tsx` + create/edit dialogs + `study-table.tsx` (plus the
     optional `Checkbox` primitive).
  5. Static route + hub card + e2e.
  Each slice keeps its tests with its behavior. Expect PR 2 and PR 4 to be the
  budget risks; `size:exception` is preferable to deleting tests.

## Risks

- **`Container.color` has no authoring surface.** The schema shipped `color`
  (AD-21) but the 2.1 Recipientes form exposes only `name`
  (`registry.ts:76-82`, `catalog-form.tsx:164-179`). Without adding `color`
  to the Container admin form, every container color is NULL and Epic 6 label
  printing has no data. This is outside the literal Study-form scope; decide
  whether to add the small `CATALOGS.recipientes.fields.color` +
  schema/action/query changes here or open a follow-up.
- **M2M update semantics.** Replacing links with `deleteMany` + `createMany`
  is atomic but loses row identity (no timestamps anyway). If a future epic
  adds join metadata, this must become a diff. Also dedupe `containerIds`
  before insert or the `(studyId, containerId)` unique index will reject the
  whole transaction.
- **Decimal serialization.** `Decimal` objects are not React-serializable and
  not valid `Prisma.InputJsonValue`; use `toFixed(2)` strings on the way out
  and string input on the way in. This is the 2.1 "Decimal client-form
  papercut" the schema apply notes flagged.
- **Active-only options vs deactivated current refs.** Filtering selects to
  active rows and then saving would silently drop a currently referenced
  inactive row. Include current ids on edit and label them "(inactivo)".
- **Boolean coercion trap.** `z.coerce.boolean()` turns `"false"` into `true`;
  use an explicit `"on"`/`true` preprocess per flag.
- **`requireCatalogAdmin` union mismatch.** Its attempted-action union has no
  `STUDY_*` member; widen it or add a study-specific guard. Passing a
  `CATALOG_*` action for a Study mutation would write misleading denial
  metadata.
- **P2003 is untranslated.** A tampered cross-tenant `methodId`/`containerId`
  surfaces as a raw 500 today. Either translate P2003 to a 400 field error
  (small `src/shared/db/errors.ts` addition) or document the 500 as accepted
  for malicious input.
- **Static/dynamic route interaction.** `/configuracion/estudios` must be a
  real static route; relying on `[catalog]` would drop it into the generic
  five-kind page and 404. Keep the e2e assertion that `/configuracion/estudios`
  renders the Study page, while `/configuracion/inexistente` still 404s.
- **Form size and table width.** 14 fields plus 5 selects plus 4 flags is a
  large form; a 14-column table is unusable. Recommend a compact table (code,
  name, area, sample/method/technique/equipment, containers, price, tax,
  status) and keep print flags/processDays/patientConditions in the form.
- **Environment:** the Neon free-tier branch cap and the Windows Playwright
  hang remain live (`openspec/changes/study-schema/exploration.md:249-256`).
  Integration run needs a free branch; e2e must use the manual reuse server.
- **Line forecast:** ~1,800-2,300 authored lines including tests, above the
  story exploration's 1,000-1,500. Plan six slices; do not compress tests to
  hit 400.

## Ready for Proposal

Yes. D11 is resolved: Study is a separate `STUDY` definition + static
`/configuracion/estudios` route inside the `catalog` module, not a sixth
`CATALOGS` key. The proposal should lock: the five catalog selects with
active-only options (plus current refs on edit), the container multi-select
with >=1 deduped link, Decimal-as-string serialization, the `STUDY_*` audit
actions with `containerIds` in snapshots, and the five/six-PR chain. One
product/scope question should be settled before design: whether this change
also exposes `Container.color` in the Recipientes admin form, or defers it.
