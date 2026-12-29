# Proposal: PDF Header Administration (Story 2.6, Slice 2/2)

> Change `configuracion-pdf-header` — admin editor, logo upload validation,
> audited upsert action, shared preview contract, static
> `/configuracion/plantilla-pdf` route, and ninth hub card. Slice 1/2
> (`pdf-header-schema`) ships the `pdf_header` table, RLS/FORCE, and grants.
> No schema/migration in this slice.

## Intent

Story 2.6 (FR-11) requires the admin to customize the results PDF header —
logo, lab name, address, phone, legal captions, and responsible-chemist
signature — and see a preview of how it will render in the final results PDF
(Epic 7 consumes the stored header). This slice adds the admin-only
configuration page and the shared header layout/preview contract.

## Scope

### In Scope

- `src/modules/pdf-header/` module:
  - `pdf-header-registry.ts` + test: `PDF_HEADER = { slug: "plantilla-pdf",
    label: "Plantilla PDF", entity: "PdfHeader", actionPrefix: "PDF_HEADER",
    href: "/configuracion/plantilla-pdf" }`, `pdfHeaderHref()`;
    `CATALOGS` stays 5 keys.
  - `pdf-header-schemas.ts` + test: text-field Zod schema (`labName` required
    trimmed 1..150; `address` ≤300, `phone` ≤50, `legalCaptions` ≤1000,
    `responsibleName` ≤150, `responsibleLicense` ≤50, all optional with
    `""`/whitespace → null) and `SubmitPdfHeaderResult` type.
  - `pdf-header-logo.ts` + test: logo contract — `PDF_HEADER_LOGO_MAX_BYTES`
    (512 KB), allowed PNG/JPEG/WebP, `sniffLogoMimeType(bytes)` via magic
    bytes, `validateLogoBytes(bytes)` returning MIME or Spanish field error.
  - `pdf-header-layout.ts` + test: shared `PDF_HEADER_LAYOUT` design constants
    and `buildPdfHeaderViewModel` (splits address/legal captions into trimmed
    non-empty lines, builds responsible display fields) consumed by the admin
    preview and by Epic 7's results PDF template.
  - `server/pdf-header-queries.ts`: `getPdfHeader(ctx)` (tenant-scoped,
    serialized fields + logo data URL + `isConfigured`; `null` when not
    configured), `countPdfHeaders(ctx)` (0/1 for hub card); no raw bytes/Prisma
    cross to the client.
  - `server/require-pdf-header-admin.ts`: thin admin guard over `requireRole`
    (entity `PdfHeader`, denial action `PDF_HEADER_ADMIN_ACTION_DENIED`,
    attempted action `PDF_HEADER_SAVE`).
  - `server/save-pdf-header.action.ts`: validated audited upsert in one
    `transaction()` — create → `PDF_HEADER_CREATED`, update →
    `PDF_HEADER_UPDATED`; snapshots exclude binary (`hasLogo`, `logoMimeType`,
    `logoFileName`); logo keep/replace/remove semantics.
  - `server/submit-save-pdf-header.action.ts` (`"use server"`): headers →
    tenant/requestId, FormData text fields + `logo` File bytes + `removeLogo`
    checkbox → `savePdfHeader`, `AppError` → `SubmitPdfHeaderResult`,
    `revalidatePath("/configuracion/plantilla-pdf")` and `"/configuracion"`.
  - `ui/pdf-header-preview.tsx`: client-safe preview component rendering the
    header from `buildPdfHeaderViewModel` + `PDF_HEADER_LAYOUT` (A4-width
    paper header: logo, lab identity/address/phone left, responsible
    name/license right, navy divider, legal captions), reused by Epic 7 as
    the layout source of truth.
  - `ui/pdf-header-editor.tsx` (`"use client"`): controlled fields + file
    input + remove-logo checkbox + live preview + `useActionState` submit,
    Spanish labels, success/error feedback.
- Static route `src/app/(app)/configuracion/plantilla-pdf/page.tsx`: admin
  gate before explicit `<Suspense>` (no route-level `loading.tsx`; real 404
  for non-admin, redirect `/sign-in`), loads `getPdfHeader(ctx)`.
- Hub `src/app/(app)/configuracion/page.tsx`: ninth "Plantilla PDF" card
  (`FileText` icon, `pdfHeaderHref()`, `countPdfHeaders(ctx)` → "0 elementos"
  before save / "1 elemento" after).
- Tests: unit (`pdf-header-registry`, `pdf-header-schemas`, `pdf-header-logo`,
  `pdf-header-layout`), integration `tests/integration/catalog/pdf-header-crud.test.ts`,
  e2e `tests/e2e/plantilla-pdf.spec.ts`, updated `tests/e2e/configuracion.spec.ts`.

### Out of Scope

- Schema/migration — slice 1/2 (`pdf-header-schema`).
- Actual results PDF generation / `@react-pdf/renderer` integration (Epic 7
  owns PDF generation and FR-33 PDF preview); the shared layout/view-model is
  the contract Epic 7 consumes.
- Object/blob storage — logo bytes live in `pdf_header` (slice 1).
- Legal-copy authoring workflow beyond the text field.

## Capabilities

### New Capabilities

- `pdf-header-administration`: admin-only PDF header configuration page,
  validation, logo upload rules, audited upsert, tenant-scoped reads, shared
  preview contract, route, and hub card.

### Modified Capabilities

- `catalog-administration`: hub requirement adds the "Plantilla PDF" card
  beside the five catalog cards, "Estudios", "Analitos", and "Paquetes".

## Approach

Mirror Stories 2.3–2.5: zero-import registry module, client-safe Zod + pure
magic-byte/layout helpers, `scoped()`-only queries, plain audited action with
`requireRole` admin guard + `transaction()` + `writeAuditLog`, thin `"use
server"` wrapper in its own file, and a static admin-gated route with the
guard before `<Suspense>`. Because Phase 1 has no object storage, the logo is
stored as bytes in the tenant's `PdfHeader` row (≤ 512 KB, PNG/JPEG/WebP
sniffed by magic bytes server-side). The admin page renders the form beside a
live `PdfHeaderPreview` built from the shared `buildPdfHeaderViewModel` +
`PDF_HEADER_LAYOUT`; after save, `revalidatePath` refreshes persisted values
and logo. Snapshots never include binary data.

## Affected Areas

| Area | Impact |
|---|---|
| `src/modules/pdf-header/*` (registry/schemas/logo/layout/UI/server) + unit tests | New |
| `src/app/(app)/configuracion/plantilla-pdf/page.tsx` | New |
| `src/app/(app)/configuracion/page.tsx` | Modified — 9th card + count |
| `tests/integration/catalog/pdf-header-crud.test.ts` | New |
| `tests/e2e/plantilla-pdf.spec.ts`, `tests/e2e/configuracion.spec.ts` | New / modified |
| `openspec/specs/pdf-header-administration/spec.md`, `openspec/specs/catalog-administration/spec.md` | Canonical after archive |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Invalid/non-image file accepted or XSS via SVG | Med | Server magic-byte sniff PNG/JPEG/WebP only, 512 KB cap, no SVG; Spanish `logo` field error; integration + e2e tests |
| Binary bytes leak into audit log | Med | Snapshots only `hasLogo`, `logoMimeType`, `logoFileName`; integration asserts exact key set |
| Large data URL in preview props | Med | 512 KB cap; data URL only on admin config page (not tables/lists) |
| Existing hub e2e breaks from 9th card | High | Update `configuracion.spec.ts` labels and `0 elementos` count 8 → 9; rerun full e2e |
| Soft-404 regression on new admin route | Med | Guard before explicit `<Suspense>`, no `loading.tsx`; e2e asserts real 404 status |
| Logo lost when editing text | Med | Action keeps existing logo when no new file and `removeLogo` false; integration + e2e tests |
| Preview/PDF layout drift | Med | Single shared `PDF_HEADER_LAYOUT` + `buildPdfHeaderViewModel` consumed by preview and future Epic 7 PDF template; unit-tested |

## Rollback Plan

`git revert` this slice; `pdf_header` table (slice 1/2) stays unused.
Optionally delete `entity: "PdfHeader"` audit rows as owner (append-only audit
otherwise keeps history). No schema rollback needed.

## Dependencies

- `pdf-header-schema` (slice 1/2) applied: `PdfHeader`, RLS, grants.
- Shipped primitives (`requireRole`, `writeAuditLog`, `transaction`,
  `PageContainer`/`PageHeader`/`PageSkeleton`, `Card*`, `Field*`, `Input`,
  `Checkbox`, `Button`).

## Success Criteria

- [ ] Admin configures lab name/address/phone/legal captions/responsible
      name+license and uploads/removes a logo on `/configuracion/plantilla-pdf`;
      preview shows the header with the persisted values and logo.
- [ ] Invalid logo (wrong bytes/type/oversize) → 400 `logo` field error, no
      row/audit; saving text without a new logo keeps the existing logo.
- [ ] Create/update writes atomic `PDF_HEADER_CREATED`/`PDF_HEADER_UPDATED`
      audit with author, timestamp, before/after snapshots (no binary).
- [ ] Non-admin route 404; anonymous redirect; non-admin save 403 + denial
      audit; hub shows 9th card "Plantilla PDF" with 0/1 count.
- [ ] `vitest`, `tsc --noEmit`, `eslint`, `next build`, targeted integration,
      full Playwright e2e green.
