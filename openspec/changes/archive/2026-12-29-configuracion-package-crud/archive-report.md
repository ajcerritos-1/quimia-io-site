# Archive Report: configuracion-package-crud (Story 2.5, Slice 2/2)

## Change Identity

- **Change**: `configuracion-package-crud`
- **Archived to**: `openspec/changes/archive/2026-12-29-configuracion-package-crud/`
- **Archived on**: 2026-12-29 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `6906d1d` (`feat(catalog): add package/profile catalog schema and admin CRUD (Story 2.5)`)
- **Task completion gate**: `tasks.md` has 25 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, `next build`)

## Change Summary

Ship the admin CRUD surface for Packages/Profiles (Story 2.5, FR-8) inside Configuración:

- `src/modules/catalog/package-registry.ts` (client-safe, zero imports): `PACKAGE = { slug:"paquetes", label:"Paquetes", entity:"Package", actionPrefix:"PACKAGE", href:"/configuracion/paquetes" }`, `packageHref()`; `CATALOGS` stays 5 keys.
- `src/modules/catalog/package-schemas.ts` (client-safe, only `zod`): create/update/id schemas — required `code`/`name`, `price` decimal string `^\d{1,8}(\.\d{1,2})?$`, `patientConditions` `""`/null → null, `processDays` coerced integer ≥ 0 default 1, `studyIds` deduped requiring ≥ 2 distinct studies ("Selecciona al menos dos estudios.").
- `server/package-queries.ts` via `scoped(ctx)` only: `listPackageRows` (name-ordered, `price.toFixed(2)`, studies `{id,code,name}` name-ordered), `getPackageFormOptions` (active-only name-ordered + current ids suffixed `(inactivo)`), `countActivePackages`.
- Four audited plain actions (`createPackage`, `updatePackage`, `deactivatePackage`, `reactivatePackage`): `requireCatalogAdmin` entity `"Package"` with `PACKAGE_CREATE`/`PACKAGE_UPDATE`/`PACKAGE_DEACTIVATE`/`PACKAGE_REACTIVATE` added to `CatalogAttemptedAction`; one `transaction()` each; `writeAuditLog` `PACKAGE_CREATED` (`before: null`), `PACKAGE_UPDATED` before/after, `PACKAGE_DEACTIVATED`/`PACKAGE_REACTIVATED` `{isActive}` with no-op skip; snapshots `{code, name, patientConditions, processDays, price, studyIds}` (fixed-2 string price, sorted deduped ids); P2002 → 409 `CODE_IN_USE` "Ya existe un paquete con este código."; P2003 → 400 `VALIDATION_ERROR` "La referencia seleccionada no es válida."; missing/cross-tenant → 404 "Paquete no encontrado."; update replaces `PackageStudy` links atomically (deduped).
- Four file-level `"use server"` wrappers (`submit-{create,update,deactivate,reactivate}-package.action.ts`) mapping FormData → input, `AppError` → `SubmitPackageResult`, revalidating `/configuracion/paquetes` and `/configuracion`.
- UI: `package-form.tsx` (uncontrolled defaults, native multiple `<select name="studyIds">`, `(inactivo)` merge for current deactivated studies, client `safeParse`, `useActionState`, `useEffect(state.ok)` auto-close), `package-create-dialog.tsx`, `package-edit-dialog.tsx`, `package-table.tsx` (Código · Nombre · Estudios · Días de proceso · Precio · Estado · Acciones, `StatusBadge`, Editar/Desactivar/Reactivar, empty state "No hay paquetes todavía").
- Static route `src/app/(app)/configuracion/paquetes/page.tsx`: `requireCatalogAdmin(..., { entity: "Package" })` gate before explicit `<Suspense>` (no route-level `loading.tsx`, real 404 for non-admin, redirect for anonymous), loads rows + options in `Promise.all`, maps studies → `studyIds`.
- Hub `src/app/(app)/configuracion/page.tsx`: eighth "Paquetes" card (`Package` icon, `packageHref()`, `countActivePackages` in `Promise.all`); previous 7 cards unchanged.
- Tests: unit `package-registry.test.ts` (3) + `package-schemas.test.ts` (12); integration `tests/integration/catalog/package-crud.test.ts` (16); e2e `tests/e2e/paquetes.spec.ts` (6); updated `tests/e2e/configuracion.spec.ts` (8 labels / `0 elementos` count 7 → 8).
- No schema/migration in this slice (slice 1 shipped it).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration/e2e command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `6906d1d`.

- **Verdict**: PASS.
- **Unit**: `npx vitest run` — `Test Files 21 passed (21)`, `Tests 213 passed (213)` (15 new).
- **Integration** (disposable Neon dev DB/role, fresh `prisma migrate deploy` of 9 migrations, real `quimia_app` role): `package-crud.test.ts` 1 file / 16 tests passed (112.68s); slice 1 Package suites (`package-schema`, `package-fk`, `package-m2m`, `package-rls`) 4 files / 27 tests passed (47.85s); Story 2.2 Study regression (`study-schema`, `study-fk`, `study-m2m`, `study-rls`, `study-crud`) 5 files / 47 tests passed (130.01s).
- **E2E** (built server on `:3100`, disposable e2e DB with all 9 migrations, `E2E_REUSE_SERVER=1`): `tests/e2e/paquetes.spec.ts` 6/6 passed (1.5m); full Playwright suite `42 passed (8.5m)` across all specs.
- **Gates**: `npx tsc --noEmit` 0, `npm run lint` 0, `npx next build` 0 (11/11 static pages; route table includes `ƒ /configuracion/paquetes`).
- **Spec compliance**: 12 requirements / 36 scenarios (`package-administration`) + 1 MODIFIED requirement / 5 scenarios (`catalog-administration`) executed PASS; mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect. Test-side fix during e2e: React resets uncontrolled form fields after a rejected action, so the duplicate-code e2e case reopens the dialog after the client-side study error and submits a complete payload once (same precedent as Story 2.3).
- **Full evidence**: `openspec/changes/archive/2026-12-29-configuracion-package-crud/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`catalog-administration` delta has 1 MODIFIED requirement, 0 ADDED/REMOVED/RENAMED; `package-administration` is a full new capability spec).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `package-administration` | `openspec/specs/package-administration/spec.md` | Created | 12 requirements / 36 scenarios | Canonical did not exist; full spec copied mechanically. Source and destination SHA256 both `C1896E0689176CD443463EAEF7E165F471423F611E590E0812CFD50144724590`. |
| `catalog-administration` | `openspec/specs/catalog-administration/spec.md` | Updated | 13 requirements / 46 scenarios (count unchanged; hub requirement updated in place) | MODIFIED `Hub Page Lists All Five Catalog Kinds With Active Counts` replaced in full: adds the "Paquetes" card clause beside Estudios/Analitos and renames the coexistence scenario to `Estudios, Analitos, and Paquetes cards coexist with the five catalog cards`; `(Previously: ...)` note updated. Other requirements untouched. |
| `package-catalog` | `openspec/specs/package-catalog/spec.md` | Created (sibling slice) | 7 requirements / 20 scenarios | Created from the `package-schema` delta archive (same date). |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`# Delta for`, `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`).

### Sources of truth updated

- `openspec/specs/package-administration/spec.md` (new)
- `openspec/specs/package-catalog/spec.md` (new, sibling archive)
- `openspec/specs/catalog-administration/spec.md` (updated)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (2.5 → done)
- `README.md` (project status: 2.3–2.5 terminadas, 2.6 siguiente)

## Archive Contents

- `proposal.md`: present
- `specs/package-administration/spec.md`, `specs/catalog-administration/spec.md`: present (delta copies preserved)
- `design.md`: present
- `tasks.md`: present — 25/25 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1**: React resets uncontrolled form inputs after a rejected action; the error message stays visible in the open dialog (consistent with Study/Analyte forms).
- **S2**: ≥2 distinct studies enforced in the shared schema (client + server), not a DB trigger (slice 1 design).
- **S3**: Package tax/discount semantics deferred to Epic 6/owner when packages are sold as order line items.

## SDD Cycle Complete

The change is archived. Implementation: complete (25/25 tasks, commit `6906d1d`). Verification: PASS across unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, and `next build`. Sibling slice `package-schema` is archived alongside it; Story 2.5 is marked `done` in `sprint-status.yaml`. No active changes remain under `openspec/changes/` (only `archive/`).
