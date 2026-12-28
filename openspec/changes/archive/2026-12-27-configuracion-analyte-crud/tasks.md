# Tasks: Analyte Catalog CRUD (Story 2.3, Slice 2/2)

Change: `configuracion-analyte-crud` Â· Delivery strategy: auto-chain Â· Test runner: `vitest run`

Scope: Analyte admin CRUD surface + formula validation + seventh hub card. No
schema/migration (`analyte-schema` shipped them). Reference ranges (2.4),
Studyâ†”Analyte link, formula evaluation (Epic 7) are out.

## Phase 1 â€” OpenSpec artifacts

- [x] 1.1 Write `proposal.md` (scope, capabilities, risks, rollback).
- [x] 1.2 Write `specs/analyte-administration/spec.md` (full spec) and
      `specs/catalog-administration/spec.md` (MODIFIED hub requirement).
- [x] 1.3 Write `design.md` (decisions traced to AD-1/AD-2/AD-3/AD-4/AD-8/AD-10)
      and this `tasks.md`.

## Phase 2 â€” Registry, formula parser, schemas (unit TDD, RED first)

- [x] 2.1 `analyte-registry.ts` (`ANALYTE`, `analyteHref`) + `analyte-registry.test.ts`
      (locked shape; `CATALOGS` stays 5 keys).
- [x] 2.2 `formula.ts` + `formula.test.ts`: valid expressions (numbers, refs,
      unary, parentheses, precedence), reference extraction/dedupe, malformed
      syntax, unknown characters, function call/empty/trailing-operator rejection.
- [x] 2.3 `analyte-schemas.ts` + `analyte-schemas.test.ts`: type enum values,
      numeric unit/decimals, decimals default/coercion/bounds, optional emptyâ†’null,
      `CALCULATION` requires formula, non-calculated rejects formula, update/id.

## Phase 3 â€” Queries + audited actions (integration tests first)

- [x] 3.1 `server/analyte-queries.ts`: `listAnalyteRows` (tenant-scoped,
      name-ordered, serialized), `countActiveAnalytes`.
- [x] 3.2 `server/create-analyte.action.ts`: zod parse â†’ guard â†’ transaction â†’
      formula syntax/self/existence check (400 `formula` error) â†’ create +
      `ANALYTE_CREATED` audit; P2002 â†’ 409 `CODE_IN_USE`.
- [x] 3.3 `server/update-analyte.action.ts`: 404 lookup â†’ formula revalidation â†’
      update + `ANALYTE_UPDATED` before/after audit; P2002 â†’ 409.
- [x] 3.4 `server/deactivate-analyte.action.ts` + `reactivate-analyte.action.ts`:
      no-op when already in state, `ANALYTE_DEACTIVATED`/`ANALYTE_REACTIVATED`.
- [x] 3.5 Extend `require-catalog-admin.ts` `CatalogAttemptedAction` with
      `ANALYTE_CREATE/UPDATE/DEACTIVATE/REACTIVATE`.
- [x] 3.6 `tests/integration/catalog/analyte-fixtures.ts` + `analyte-crud.test.ts`:
      CRUD, numeric unit/decimals, formula valid/invalid/unknown/self/cross-tenant,
      update audit + formula revalidation, duplicate 409, lifecycle/no-op,
      non-admin 403 + denial audit, unknown/cross-tenant 404, list/count.

## Phase 4 â€” `"use server"` wrappers

- [x] 4.1 `submit-{create,update,deactivate,reactivate}-analyte.action.ts`:
      headersâ†’tenant/requestId, FormData mapping (`""`â†’null), `SubmitAnalyteResult`,
      `revalidatePath('/configuracion/analitos')` + `revalidatePath('/configuracion')`.

## Phase 5 â€” UI + route + hub

- [x] 5.1 `ui/analyte-form.tsx` (uncontrolled fields, type select with Spanish
      labels, conditional formula field, client `AnalyteRow`, hoisted
      `FieldErrorFor`), `analyte-create-dialog.tsx`, `analyte-edit-dialog.tsx`.
- [x] 5.2 `ui/analyte-table.tsx`: compact table, empty state, `StatusBadge`,
      Edit/Desactivar/Reactivar actions.
- [x] 5.3 `/configuracion/analitos/page.tsx` (admin-gated static route) +
      `loading.tsx` (`PageSkeleton`).
- [x] 5.4 Add seventh "Analitos" card to `/configuracion` hub with
      `countActiveAnalytes` + icon.

## Phase 6 â€” E2E + verification

- [x] 6.1 `tests/e2e/analitos.spec.ts` (hub card, numeric create, calculated
      formula error/success, edit pre-fill, lifecycle, duplicate code, non-admin
      404, unauthenticated redirect).
- [x] 6.2 Update `tests/e2e/configuracion.spec.ts` hub count 6 â†’ 7.
- [x] 6.3 Gates: `npx tsc --noEmit`, `npm run lint`, `npm test`, `next build`.
- [x] 6.4 Write `verify-report.md` + `archive-report.md`; archive both changes
      (`analyte-schema`, `configuracion-analyte-crud`), merge specs into
      `openspec/specs/`, update `sprint-status.yaml` 2.3 â†’ done.
