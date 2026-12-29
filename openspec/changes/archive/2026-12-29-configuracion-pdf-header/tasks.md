# Tasks: PDF Header Administration (Story 2.6, Slice 2/2)

Change: `configuracion-pdf-header` · Delivery strategy: auto-chain · Test runner: `vitest run`

Scope: registry, client-safe schemas + logo/layout helpers, queries, audited
save action + wrapper, preview/edit UI, `/configuracion/plantilla-pdf`, ninth
hub card, unit/integration/e2e tests. No schema/migration (`pdf-header-schema`
shipped it).

## Phase 1 — OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, capabilities, risks, rollback).
- [x] 1.2 Write `specs/pdf-header-administration/spec.md` and
      `specs/catalog-administration/spec.md` delta (hub requirement modified).
- [x] 1.3 Write `design.md` and this `tasks.md`.

## Phase 2 — Pure helpers + schemas (unit TDD, RED first)

- [x] 2.1 Create `pdf-header-registry.test.ts`, `pdf-header-schemas.test.ts`,
      `pdf-header-logo.test.ts`, `pdf-header-layout.test.ts` (RED: modules
      absent).
- [x] 2.2 Implement `pdf-header-registry.ts` (`PDF_HEADER`, `pdfHeaderHref`),
      `pdf-header-schemas.ts` (trim/required/optional→null/max lengths),
      `pdf-header-logo.ts` (512 KB cap, PNG/JPEG/WebP magic-byte sniff,
      `validateLogoBytes`), `pdf-header-layout.ts` (`PDF_HEADER_LAYOUT`,
      `buildPdfHeaderViewModel`). GREEN.
- [x] 2.3 Run the four unit files + existing unit suite; verify `CATALOGS`
      still 5 keys and no server/Prisma imports.

## Phase 3 — Queries + audited save action guard (integration tests first)

- [x] 3.1 Create `tests/integration/catalog/pdf-header-crud.test.ts`: create +
      `PDF_HEADER_CREATED`, update + `PDF_HEADER_UPDATED`, snapshot exact keys
      (no binary), keep/replace/remove logo, invalid/oversized logo 400 no
      audit, empty labName 400, non-admin 403 + denial audit, `getPdfHeader`
      serialization/data URL/tenant scope, `countPdfHeaders` 0/1.
- [x] 3.2 Create `server/require-pdf-header-admin.ts` (requireRole admin,
      entity `PdfHeader`, action `PDF_HEADER_ADMIN_ACTION_DENIED`,
      attemptedAction `PDF_HEADER_SAVE`).
- [x] 3.3 Implement `server/pdf-header-queries.ts`: `SerializedPdfHeader`,
      `getPdfHeader`, `countPdfHeaders` (scoped only; data URL serialization).
- [x] 3.4 Implement `server/save-pdf-header.action.ts` (fields + logo
      validation → guard → transaction: findUnique(tenantId), create/update,
      keep/remove/replace logo, `writeAuditLog` snapshots without bytes).
- [x] 3.5 Run `pdf-header-crud.test.ts` on fresh disposable DB/role; green.

## Phase 4 — `"use server"` wrapper

- [x] 4.1 Create `server/submit-save-pdf-header.action.ts` (headers →
      tenant/requestId, FormData fields, `logo` File → bytes/name, `removeLogo`
      checkbox, `SubmitPdfHeaderResult`, `revalidatePath("/configuracion/plantilla-pdf")`
      + `"/configuracion"`).

## Phase 5 — Preview + editor UI, route, hub

- [x] 5.1 `ui/pdf-header-preview.tsx`: A4-width paper header rendered from
      `PDF_HEADER_LAYOUT` + view model (logo alt "Logo del laboratorio", lab
      name/address/phone left, responsible name/license right, navy divider,
      legal captions), omits empty optional fields.
- [x] 5.2 `ui/pdf-header-editor.tsx`: controlled Spanish fields, file input
      (`image/png,image/jpeg,image/webp`), "Quitar logo" checkbox, live
      preview from draft state, `useActionState` submit "Guardar encabezado",
      inline field errors, success/error message.
- [x] 5.3 `src/app/(app)/configuracion/plantilla-pdf/page.tsx`: static route,
      admin gate before explicit `<Suspense>` (no `loading.tsx`), load
      `getPdfHeader(ctx)`, PageHeader "Plantilla PDF" + editor.
- [x] 5.4 `src/app/(app)/configuracion/page.tsx`: add ninth "Plantilla PDF"
      card (`PDF_HEADER`, `pdfHeaderHref()`, `FileText` icon) with
      `countPdfHeaders(ctx)` in `Promise.all`.
- [x] 5.5 Gate: `npx tsc --noEmit`, `npm run lint`, `npx next build`.

## Phase 6 — E2E + verification + archive

- [x] 6.1 Create `tests/e2e/plantilla-pdf.spec.ts`: hub card 0/1 elemento;
      configure header with real PNG upload; live preview; save message;
      reload persists; audit rows via owner client; edit phone + remove logo;
      invalid logo error; empty labName inline error; non-admin 404;
      unauthenticated redirect.
- [x] 6.2 Update `tests/e2e/configuracion.spec.ts` (add "Plantilla PDF"
      label; `0 elementos` count 8 → 9).
- [x] 6.3 Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
      `npx next build`; integration `pdf-header-crud` + slice 1 `pdf-header-{schema,rls}`
      + Story 2.5 package regression; full Playwright e2e; teardown + cleanup.
- [x] 6.4 Write `verify-report.md` + `archive-report.md`; archive both Story
      2.6 changes; create canonical `openspec/specs/pdf-header/spec.md` and
      `openspec/specs/pdf-header-administration/spec.md`; merge
      `catalog-administration` delta; update `sprint-status.yaml` 2.6 → done
      (and epic-2 → done) and README status; commit and push to `origin/dev`.
