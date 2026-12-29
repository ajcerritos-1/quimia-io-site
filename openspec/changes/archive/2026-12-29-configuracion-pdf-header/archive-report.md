# Archive Report: configuracion-pdf-header (Story 2.6, Slice 2/2)

## Change Identity

- **Change**: `configuracion-pdf-header`
- **Archived to**: `openspec/changes/archive/2026-12-29-configuracion-pdf-header/`
- **Archived on**: 2026-12-29 (ISO date)
- **Branch / base**: `dev`; implementation shipped in commit `e43fb00` (`feat(catalog): add results PDF header schema and admin editor (Story 2.6)`)
- **Task completion gate**: `tasks.md` has 21 `[x]` and 0 `[ ]`
- **Verification**: `verify-report.md` verdict PASS (unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, `next build`)

## Change Summary

Ship the admin configuration surface for the results PDF header (Story 2.6, FR-11) inside Configuración as a new vertical-slice module `src/modules/pdf-header/`:

- `pdf-header-registry.ts` (client-safe, zero imports): `PDF_HEADER = { slug:"plantilla-pdf", label:"Plantilla PDF", entity:"PdfHeader", actionPrefix:"PDF_HEADER", href:"/configuracion/plantilla-pdf" }`, `pdfHeaderHref()`; `CATALOGS` stays 5 keys.
- `pdf-header-schemas.ts` (client-safe, only `zod`): `labName` trimmed required 1..150; optional trimmed `address` ≤300, `phone` ≤50, `legalCaptions` ≤1000, `responsibleName` ≤150, `responsibleLicense` ≤50 with `""`/whitespace/null → null; `SubmitPdfHeaderResult` type.
- `pdf-header-logo.ts` (client-safe): 512 KB cap, PNG/JPEG/WebP magic-byte sniffing (`sniffLogoMimeType`), `validateLogoBytes` with Spanish messages (`LOGO_INVALID_MESSAGE`, `LOGO_TOO_LARGE_MESSAGE`); SVG rejected.
- `pdf-header-layout.ts` (client-safe): shared `PDF_HEADER_LAYOUT` A4-width tokens + `buildPdfHeaderViewModel`/`splitLines` + placeholder constant, consumed by the admin preview and exported for Epic 7's results PDF template.
- `server/pdf-header-queries.ts`: `getPdfHeader(ctx)` returns null or serialized fields + `logoSrc` data URL (`data:<mime>;base64,...`) + `isConfigured`; `countPdfHeaders(ctx)` 0/1; `toPdfHeaderSnapshot` excludes binary; all `scoped(ctx)` only.
- `server/require-pdf-header-admin.ts`: admin `requireRole` wrapper with entity `PdfHeader`, denial action `PDF_HEADER_ADMIN_ACTION_DENIED`, attempted action `PDF_HEADER_SAVE`.
- `server/save-pdf-header.action.ts`: text + logo validation → guard → one `transaction()`: create on first save → `PDF_HEADER_CREATED` (`before: null`) or update → `PDF_HEADER_UPDATED` before/after; logo keep/replace/`removeLogo` semantics; snapshots `{labName, address, phone, legalCaptions, responsibleName, responsibleLicense, hasLogo, logoMimeType, logoFileName}` with no bytes.
- `server/submit-save-pdf-header.action.ts` (file-level `"use server"`): headers → tenant/requestId; FormData text fields + `logo` File bytes/name + `removeLogo === "on"`; `AppError` → `SubmitPdfHeaderResult`; revalidates `/configuracion/plantilla-pdf` and `/configuracion`.
- UI: `ui/pdf-header-preview.tsx` (A4-width paper header: logo alt "Logo del laboratorio", lab name/address/phone left, responsible-chemist signature right, navy divider, legal captions; omits empty optional fields); `ui/pdf-header-editor.tsx` (controlled Spanish-labeled fields + file input + "Quitar logo" checkbox + live preview + client `safeParse` + `useActionState` "Guardar encabezado" + inline errors/message).
- Static route `src/app/(app)/configuracion/plantilla-pdf/page.tsx`: admin gate before explicit `<Suspense>` (no route-level `loading.tsx`), loads `getPdfHeader(ctx)`.
- Hub `src/app/(app)/configuracion/page.tsx`: ninth "Plantilla PDF" card (`FileText` icon, `pdfHeaderHref()`, `countPdfHeaders` in `Promise.all`; `0 elementos` before save, `1 elemento` after).
- Tests: unit `pdf-header-registry.test.ts` (3), `pdf-header-schemas.test.ts` (5), `pdf-header-logo.test.ts` (7), `pdf-header-layout.test.ts` (4); integration `tests/integration/catalog/pdf-header-crud.test.ts` (9); e2e `tests/e2e/plantilla-pdf.spec.ts` (5); updated `tests/e2e/configuracion.spec.ts` (9 labels / `0 elementos` count 8 → 9).
- No schema/migration in this slice (slice 1 shipped it).

## Verification Results (recorded — not re-run during archive)

> No test, type-check, build, lint, or integration/e2e command was re-executed by the archive phase. Results are recorded from `verify-report.md` at commit `e43fb00`.

- **Verdict**: PASS.
- **Unit**: `npx vitest run` — `Test Files 25 passed (25)`, `Tests 232 passed (232)` (19 new).
- **Integration** (disposable Neon dev DB/role, fresh `prisma migrate deploy` of 10 migrations, real `quimia_app` role): `pdf-header-crud.test.ts` 1 file / 9 tests passed (39.17s); slice 1 PDF-header suites (`pdf-header-schema`, `pdf-header-rls`) 2 files / 17 tests passed (17.79s); Story 2.5 Package CRUD regression 1 file / 16 tests passed (111.98s).
- **E2E** (built server on `:3100`, disposable e2e DB with all 10 migrations, `E2E_REUSE_SERVER=1`): `tests/e2e/plantilla-pdf.spec.ts` 5/5 passed (1.0m); full Playwright suite `47 passed (9.4m)` across all specs.
- **Gates**: `npx tsc --noEmit` 0, `npm run lint` 0, `npx next build` 0 (compiled 4.4s, TypeScript 4.7s, 12/12 static pages; route table includes `ƒ /configuracion/plantilla-pdf`).
- **Dev DB**: `20261229150000_pdf_header` applied; `10 migrations found`, schema up to date.
- **Spec compliance**: 8 requirements / 29 scenarios (`pdf-header-administration`) + 1 MODIFIED requirement / 5 scenarios (`catalog-administration`) executed PASS; mapped in `verify-report.md`.
- **Issues**: no CRITICAL or WARNING defect; one lint fix (`prefer-const` in the editor) and one test-side fix in slice 1 (fresh tenant for RLS CRUD test because `tenantId` is unique).
- **Full evidence**: `openspec/changes/archive/2026-12-29-configuracion-pdf-header/verify-report.md`.

## Spec Sync

Delta inspected for destructive operations: none (`catalog-administration` delta has 1 MODIFIED requirement, 0 ADDED/REMOVED/RENAMED; `pdf-header-administration` is a full new capability spec).

| Domain | Canonical target | Action | Requirement counts | Details |
|---|---|---|---|---|
| `pdf-header-administration` | `openspec/specs/pdf-header-administration/spec.md` | Created | 8 requirements / 29 scenarios | Canonical did not exist; full spec copied mechanically. Source and destination SHA256 both `7DCDF57E4A435DBA81C3B0DD901BABB50076146E64EB4B00E66510CF92B95DB0`. |
| `catalog-administration` | `openspec/specs/catalog-administration/spec.md` | Updated | 13 requirements / 46 scenarios (count unchanged; hub requirement updated in place) | MODIFIED `Hub Page Lists All Five Catalog Kinds With Active Counts` replaced in full: adds the "Plantilla PDF" card clause beside Estudios/Analitos/Paquetes and renames the coexistence scenario to `Estudios, Analitos, Paquetes, and Plantilla PDF cards coexist with the five catalog cards`; `(Previously: ...)` note updated. Other requirements untouched. |
| `pdf-header` | `openspec/specs/pdf-header/spec.md` | Created (sibling slice) | 5 requirements / 13 scenarios | Created from the `pdf-header-schema` delta archive (same date). |

Post-merge check: `openspec/specs/` contains no leftover delta markers (`# Delta for`, `## ADDED/MODIFIED/REMOVED/RENAMED Requirements`).

### Sources of truth updated

- `openspec/specs/pdf-header-administration/spec.md` (new)
- `openspec/specs/pdf-header/spec.md` (new, sibling archive)
- `openspec/specs/catalog-administration/spec.md` (updated)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (2.6 → done; epic-2 → done)
- `README.md` (Epic 2 completo; 2.1–2.6 terminadas)

## Archive Contents

- `proposal.md`: present
- `specs/pdf-header-administration/spec.md`, `specs/catalog-administration/spec.md`: present (delta copies preserved)
- `design.md`: present
- `tasks.md`: present — 21/21 tasks checked complete; 0 unfinished
- `verify-report.md`: present
- `archive-report.md`: this file

## Non-blocking Follow-ups

- **S1 (Epic 7 handoff)**: Results PDF generation (`@react-pdf/renderer`) and FR-33 PDF preview belong to Epic 7; it must consume `PDF_HEADER_LAYOUT` + `buildPdfHeaderViewModel` (and `getPdfHeader`/stored bytes) so the printed header matches the admin preview.
- **S2**: Logo bytes are stored in Postgres (`pdf_header.logoData`, ≤ 512 KB PNG/JPEG/WebP); object storage remains a future option if larger assets are ever required.
- **S3**: Header changes are audited as `PDF_HEADER_CREATED`/`PDF_HEADER_UPDATED` with author, timestamp, and before/after snapshots (no binary); no separate audit history viewer in this story (Epic 11 owns the viewer, FR-52).

## SDD Cycle Complete

The change is archived. Implementation: complete (21/21 tasks, commit `e43fb00`). Verification: PASS across unit, real-Postgres integration, full Playwright e2e, `tsc`, `eslint`, and `next build`. Sibling slice `pdf-header-schema` is archived alongside it; Story 2.6 is marked `done` and Epic 2 is complete in `sprint-status.yaml`. No active changes remain under `openspec/changes/` (only `archive/`).
