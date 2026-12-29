# Proposal: Package/Profile CRUD (Story 2.5, Slice 2/2)

> Change `configuracion-package-crud` — admin authoring surface for `Package`
> inside the Configuración hub. Slice 1/2 (`package-schema`) ships the
> `package` and `package_study` tables, composite FKs, RLS/FORCE, and grants.
> No schema/migration in this slice.

## Intent

Story 2.5 (FR-8) requires an admin to bundle existing studies into a named
package/profile sold at its own price, with its own patient preconditions and
processing days, so common study combinations can be sold as one line item in
Orders (Epic 6). This slice adds the admin-only CRUD surface: separate `PACKAGE`
registry, client-safe Zod schemas, tenant-scoped queries with active-only study
options (current references retained on edit), four audited actions
(`PACKAGE_CREATED/UPDATED/DEACTIVATED/REACTIVATED`) with atomic before/after
audit, four `"use server"` FormData wrappers, the `Paquetes` UI (form, create/
edit dialogs, compact table), the static `/configuracion/paquetes` route, and
the eighth Configuración hub card.

## Scope

### In Scope

- `src/modules/catalog/package-registry.ts` + test: `PACKAGE` definition
  (`slug: "paquetes"`, `label: "Paquetes"`, `entity: "Package"`,
  `actionPrefix: "PACKAGE"`, `href: "/configuracion/paquetes"`),
  `packageHref()`; `CATALOGS` stays exactly five keys.
- `src/modules/catalog/package-schemas.ts` + test: `code`, `name` required;
  `patientConditions` optional (`""`/null → null); `processDays` coerced
  integer >= 0 default 1; `price` decimal string `^\d{1,8}(\.\d{1,2})?$`;
  `studyIds` deduped array of non-empty ids with at least two distinct studies
  ("Selecciona al menos dos estudios."); create/update/id schemas.
- `server/package-queries.ts`: `listPackageRows(ctx)` (tenant-scoped, name
  ordered, `price` serialized `toFixed(2)`, linked studies `{ id, code, name }`
  name-ordered), `getPackageFormOptions(ctx, current?)` (active-only, name
  ordered, current inactive references retained and labeled `(inactivo)`),
  `countActivePackages(ctx)`.
- Four audited plain actions: `createPackage`, `updatePackage`,
  `deactivatePackage`, `reactivatePackage` via `requireCatalogAdmin` with
  entity `"Package"` and attempted actions `PACKAGE_CREATE`/`PACKAGE_UPDATE`/
  `PACKAGE_DEACTIVATE`/`PACKAGE_REACTIVATE`; one `transaction()` each (AD-2/
  AD-3/AD-4/AD-10); audit snapshots include `code`, `name`,
  `patientConditions`, `processDays`, `price` (fixed-2 string), and sorted
  `studyIds`; duplicate `(tenantId, code)` → 409 `CODE_IN_USE`; tampered
  cross-tenant study id (P2003) → 400 `VALIDATION_ERROR`; unknown/cross-tenant
  id → 404; lifecycle no-op writes nothing.
- Four file-level `"use server"` wrappers (`submit-{create,update,deactivate,
  reactivate}-package.action.ts`) mapping FormData → input, `AppError` →
  `SubmitPackageResult`, revalidating `/configuracion/paquetes` and
  `/configuracion`.
- UI: `package-form.tsx` (uncontrolled defaults, multi-select "Estudios
  incluidos", client `safeParse`, `useActionState`, `useEffect(state.ok)`),
  `package-create-dialog.tsx`, `package-edit-dialog.tsx`, `package-table.tsx`
  (columns Código · Nombre · Estudios · Días de proceso · Precio · Estado ·
  Acciones, `StatusBadge`, Editar/Desactivar/Reactivar, empty state).
- Static route `src/app/(app)/configuracion/paquetes/page.tsx`: admin gate
  before explicit `<Suspense>` (no route-level `loading.tsx`; real 404 for
  non-admin, redirect `/sign-in` for anonymous), loads rows + study options in
  one `Promise.all`.
- Eighth hub card "Paquetes" on `/configuracion` with `countActivePackages`
  and `Package` icon; update e2e hub count 7 → 8.
- Tests: unit (`package-registry.test.ts`, `package-schemas.test.ts`),
  integration `tests/integration/catalog/package-crud.test.ts`, e2e
  `tests/e2e/paquetes.spec.ts`, updated `tests/e2e/configuracion.spec.ts`.

### Out of Scope

- Schema/migration — slice 1/2 (`package-schema`).
- Orders/line items, package pricing/discount/tax semantics, PDF header
  customization (2.6), existing Study/Analyte/range behavior.

## Capabilities

### New Capabilities

- `package-administration`: admin-only Package CRUD surface (registry,
  validation, queries, audit, lifecycle, route, hub card).

### Modified Capabilities

- `catalog-administration`: the hub requirement adds the "Paquetes" card
  beside the five catalog cards, "Estudios", and "Analitos".

## Approach

Mirror the Study CRUD slice (`configuracion-study-crud`): separate registry
module (zero imports, client-safe), client-safe Zod schemas, server queries
with `scoped()` only, plain audited actions with `requireCatalogAdmin` +
`transaction()` + `writeAuditLog`, thin `"use server"` wrappers in their own
files, client form/dialogs/table, and a static admin-gated route with the
guard before `<Suspense>`. The package ↔ study M2M is replaced atomically
inside update (delete + recreate, no timestamps/identity on the join). Price
stays a decimal string at the boundary; `Decimal` never crosses into client
props or audit JSON. Active-only study options on create; edit retains current
inactive studies labeled `(inactivo)`.

## Affected Areas

| Area | Impact |
|---|---|
| `src/modules/catalog/package-registry.ts` + `.test.ts` | New |
| `src/modules/catalog/package-schemas.ts` + `.test.ts` | New |
| `src/modules/catalog/server/package-queries.ts` | New |
| `src/modules/catalog/server/{create,update,deactivate,reactivate}-package.action.ts` | New |
| `src/modules/catalog/server/submit-{create,update,deactivate,reactivate}-package.action.ts` | New |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modified — `PACKAGE_*` union members |
| `src/modules/catalog/ui/package-{form,create-dialog,edit-dialog,table}.tsx` | New |
| `src/app/(app)/configuracion/paquetes/page.tsx` | New |
| `src/app/(app)/configuracion/page.tsx` | Modified — 8th card + count |
| `tests/integration/catalog/package-crud.test.ts` | New |
| `tests/e2e/paquetes.spec.ts`, `tests/e2e/configuracion.spec.ts` | New / modified |
| `openspec/specs/package-administration/spec.md`, `openspec/specs/catalog-administration/spec.md` | Canonical after archive |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| M2M replace loses identity | Med | Join has no timestamps/identity; dedupe + sort before delete+recreate (Study precedent) |
| `Decimal` not serializable / audit JSON | Med | `toFixed(2)` out; validated string in; snapshots strings |
| Fewer than two studies accepted | Med | Shared schema refine (≥2 distinct) on client and server; unit + integration tests |
| Cross-tenant study id → 500 | Med | P2003 mapped to 400 `VALIDATION_ERROR`; integration tampered-id test |
| Existing e2e hub suite breaks from 8th card | High | Update `configuracion.spec.ts` label list and `0 elementos` count 7 → 8; rerun full e2e |
| Soft-404 regression on new admin route | Med | Guard before explicit `<Suspense>`, no route-level `loading.tsx`; e2e asserts real 404 status |
| Wide form/table | Low | Compact table (Código · Nombre · Estudios · Días de proceso · Precio · Estado · Acciones) |

## Rollback Plan

`git revert` this slice; `package`/`package_study` tables and slice 1 tests
remain unused. Optional owner-only cleanup of `entity: "Package"` audit rows
(append-only audit otherwise keeps them). No schema rollback needed.

## Dependencies

- `package-schema` (slice 1/2) applied: `Package`, `PackageStudy`, RLS,
  composite FKs.
- Story 2.2 Study surface (`Study`, `StudyFormOptions` pattern) and shipped
  catalog/share primitives (`requireCatalogAdmin`, `writeAuditLog`,
  `ModalDialog`, `Select`, `Field*`, `StatusBadge`).

## Success Criteria

- [ ] Admin creates/edits/deactivates/reactivates packages on
      `/configuracion/paquetes` with atomic `PACKAGE_*` audit.
- [ ] A package requires at least two distinct active studies; inactive
      current studies stay selectable on edit labeled `(inactivo)`.
- [ ] Duplicate code → 409; fewer than 2 studies → 400 field error; tampered
      cross-tenant study → 400; non-admin route 404; anonymous → `/sign-in`.
- [ ] Hub shows 8 cards with the "Paquetes" active count.
- [ ] `vitest`, `tsc --noEmit`, `eslint`, `next build`, targeted integration,
      and full Playwright e2e green.
