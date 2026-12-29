# Tasks: Package/Profile CRUD (Story 2.5, Slice 2/2)

Change: `configuracion-package-crud` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: registry, schemas, queries, audited actions + wrappers, inline-less
create/edit/lifecycle UI, `/configuracion/paquetes`, hub card, unit/integration/
e2e tests. No schema/migration (`package-schema` shipped it).

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, capabilities, risks, rollback).
- [x] 1.2 Write `specs/package-administration/spec.md` and
      `specs/catalog-administration/spec.md` delta (hub requirement modified).
- [x] 1.3 Write `design.md` and this `tasks.md`.

## Phase 2 — Registry + schemas (unit TDD, RED first)

- [x] 2.1 Create `src/modules/catalog/package-registry.test.ts` and
      `package-schemas.test.ts` (RED: modules absent).
- [x] 2.2 Implement `package-registry.ts` (`PACKAGE`, `packageHref`) and
      `package-schemas.ts` (create/update/id, price regex, ≥2 distinct
      `studyIds`, `processDays` default 1, `patientConditions` null
      normalization). GREEN.
- [x] 2.3 Run the two unit files + existing registry/schemas unit tests;
      verify `CATALOGS` still 5 keys and no server/Prisma imports.

## Phase 3 — Queries + audited actions + guard (integration tests first)

- [x] 3.1 Create `tests/integration/catalog/package-crud.test.ts` covering
      create/update/lifecycle, audit snapshots, 409/400/404/non-admin/denial
      audit/lifecycle no-op/cross-tenant tampering/queries/options/count.
- [x] 3.2 Extend `CatalogAttemptedAction` with `PACKAGE_CREATE`,
      `PACKAGE_UPDATE`, `PACKAGE_DEACTIVATE`, `PACKAGE_REACTIVATE`.
- [x] 3.3 Implement `server/package-queries.ts`: `SerializedPackageRow`,
      `PackageFormOptions`, `listPackageRows`, `getPackageFormOptions`,
      `countActivePackages` (all `scoped(ctx)` only, price `toFixed(2)`).
- [x] 3.4 Implement `server/create-package.action.ts` (parse → guard →
      transaction: package + links + `PACKAGE_CREATED` audit; P2002 → 409
      `CODE_IN_USE`; P2003 → 400).
- [x] 3.5 Implement `server/update-package.action.ts` (404, replace links
      deduped sorted, update, `PACKAGE_UPDATED` before/after, same mapping).
- [x] 3.6 Implement `server/deactivate-package.action.ts` and
      `reactivate-package.action.ts` (404, no-op skip, `PACKAGE_DEACTIVATED`/
      `PACKAGE_REACTIVATED`).
- [x] 3.7 Run `package-crud.test.ts` on a fresh disposable DB/role; all green.

## Phase 4 — `"use server"` wrappers

- [x] 4.1 Create `submit-create-package.action.ts` (headers→tenant/requestId,
      FormData scalars + `studyIds = formData.getAll("studyIds")`,
      `SubmitPackageResult`, `revalidatePath("/configuracion/paquetes")` +
      `"/configuracion"`).
- [x] 4.2 Create `submit-update-package.action.ts` (same + hidden `id`),
      `submit-deactivate-package.action.ts`, `submit-reactivate-package.action.ts`
      (id only).

## Phase 5 — UI + route + hub (unit/integration already green)

- [x] 5.1 `ui/package-form.tsx` (client `PackageRow`/`PackageFormOptions`
      twins, Spanish labels, inactive current studies merged `(inactivo)`,
      native multiple `<select name="studyIds">`, client `safeParse`,
      `useActionState`, `useEffect(state.ok)` auto-close,
      `data-testid="package-form-message"`).
- [x] 5.2 `ui/package-create-dialog.tsx` and `ui/package-edit-dialog.tsx`
      (`ModalDialog`, auto-close on success).
- [x] 5.3 `ui/package-table.tsx` (Código · Nombre · Estudios · Días de
      proceso · Precio · Estado · Acciones, `StatusBadge`,
      Editar/Desactivar/Reactivar, empty state "No hay paquetes todavía").
- [x] 5.4 `src/app/(app)/configuracion/paquetes/page.tsx`: static route,
      `requireCatalogAdmin(..., { entity: "Package" })` gate before explicit
      `<Suspense>` (no `loading.tsx`), load rows + options in `Promise.all`,
      map studies to `studyIds`.
- [x] 5.5 `src/app/(app)/configuracion/page.tsx`: add eighth "Paquetes" card
      (`PACKAGE`, `packageHref()`, `Package` icon) with `countActivePackages`
      in `Promise.all`.
- [x] 5.6 Gate: `npx tsc --noEmit`, `npm run lint`, `npx next build`.

## Phase 6 — E2E + verification + archive

- [x] 6.1 Create `tests/e2e/paquetes.spec.ts` (hub card active count; create
      with two studies; edit pre-fill + update; deactivate/reactivate;
      duplicate code error keeps dialog open; inactive current study
      `(inactivo)`; non-admin 404; unauthenticated redirect).
- [x] 6.2 Update `tests/e2e/configuracion.spec.ts` (add "Paquetes" label; `0
      elementos` count 7 → 8).
- [x] 6.3 Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
      `npx next build`; integration `package-crud.test.ts` + Story 2.2/2.3/2.4
      regression tests; full Playwright e2e suite; teardown + cleanup.
- [x] 6.4 Write `verify-report.md` + `archive-report.md`; archive both Story
      2.5 changes; create canonical `openspec/specs/package-catalog/spec.md` and
      `openspec/specs/package-administration/spec.md`; merge
      `catalog-administration` delta; update `sprint-status.yaml` 2.5 → done
      and README status; commit and push to `origin/dev`.
