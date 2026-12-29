# Design: PDF Header Administration (Story 2.6, Slice 2/2)

> Technical design for the admin-only PDF header editor/preview module:
> registry, client-safe schemas + logo/layout pure helpers, tenant-scoped
> queries, audited upsert action, `"use server"` wrapper, editor + preview UI,
> static `/configuracion/plantilla-pdf` route, and ninth hub card. Slice 1/2
> (`pdf-header-schema`) ships the `pdf_header` table, RLS, and grants. Every
> structural decision traces to a bound AD in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Create a new vertical-slice module `src/modules/pdf-header/` (AD-1). Client-safe
pure modules carry the registry entry, Zod text schema, logo magic-byte
validator, and shared layout/view-model constants with zero server/Prisma
imports. Server files use `src/shared/db` (`scoped()`/`transaction()`) and the
auth module's shared `requireRole` admin guard (AD-2/AD-3/AD-4/AD-10). The
logo is stored as bytes in the tenant's `PdfHeader` row (slice 1); the wrapper
reads the uploaded `File`, the action validates size + magic bytes
(PNG/JPEG/WebP, ≤ 512 KB) and upserts the row with atomic
`PDF_HEADER_CREATED`/`PDF_HEADER_UPDATED` audit. The page is a static
admin-gated route (gate before explicit `<Suspense>`, no route-level
`loading.tsx` — Story 2.3 soft-404 rule) rendering `PdfHeaderEditor` beside
`PdfHeaderPreview`, both consuming `PDF_HEADER_LAYOUT` +
`buildPdfHeaderViewModel`. The hub appends a ninth "Plantilla PDF" card whose
count is 0/1 (`countPdfHeaders`). The results PDF engine stays in Epic 7; it
consumes `PDF_HEADER_LAYOUT`/`buildPdfHeaderViewModel` and `getPdfHeader` so
the admin preview matches the final PDF header.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Module placement | New `src/modules/pdf-header/` slice | Extend `catalog` module files | AD-1 vertical slice; it is configuration but not a catalog; hub page composes it via registry/href + count like other modules |
| Registry | `pdf-header-registry.ts` zero imports: `PDF_HEADER = { slug:"plantilla-pdf", label:"Plantilla PDF", entity:"PdfHeader", actionPrefix:"PDF_HEADER", href:"/configuracion/plantilla-pdf" }`, `pdfHeaderHref()` | Adding a `CATALOGS` key | `CATALOGS` is the five-kind generic engine; mirrors `STUDY`/`ANALYTE`/`PACKAGE` |
| Admin guard | `require-pdf-header-admin.ts` wrapping auth `requireRole([UserRole.admin], ..., { entity:"PdfHeader", action:"PDF_HEADER_ADMIN_ACTION_DENIED", attemptedAction })` | Reusing catalog guard / hand-rolled role check | `requireRole` is the single shared guard for every module (Story 1.3); dedicated denial audit names `PdfHeader` and `PDF_HEADER_SAVE` (AD-10/FR-3) |
| Text schema | Client-safe Zod: `labName` trimmed 1..150 required; optional `address` ≤300, `phone` ≤50, `legalCaptions` ≤1000, `responsibleName` ≤150, `responsibleLicense` ≤50; empty/whitespace → null | DB-only validation; allowing empties as "" | Shared client/server contract; blank values become NULL (mirrors Study/Analyte); trim prevents invisible whitespace values |
| Logo validation | Pure `pdf-header-logo.ts`: max 512 KB, magic-byte sniff PNG (`89 50 4E 47 0D 0A 1A 0A`), JPEG (`FF D8 FF`), WebP (`RIFF....WEBP`); returns MIME; `validateLogoBytes` returns Spanish error | Trusting `File.type`; allowing SVG; no size cap | Declared MIME can be spoofed; SVG can carry script and is unnecessary for a print logo; 512 KB fits a print logo and bounds row/RSC payload size |
| Logo storage & audit | Bytes in `pdf_header.logoData` (slice 1); snapshots only `hasLogo`, `logoMimeType`, `logoFileName`; keep existing logo unless new file or `removeLogo` | Base64 in audit/JSON; separate file table | Avoids binary in audit JSON (AD-10); no external storage in Phase 1; keep/remove semantics avoid accidental loss on text edits |
| Save semantics | `savePdfHeader(input, request)`: parse text → validate logo bytes → guard → one transaction: `findUnique({tenantId})`; create → `PDF_HEADER_CREATED` (`before: null`); update → update + `PDF_HEADER_UPDATED` before/after | Separate create/update actions | One config screen/endpoint; upsert matches one-row-per-tenant; audit action distinguishes first save from edit |
| Wrapper | `submit-save-pdf-header.action.ts` (file-level `"use server"`): headers → tenant/requestId; FormData text values, `logo` File → `{data, fileName}` (only when non-empty), `removeLogo` checkbox; `AppError` → `SubmitPdfHeaderResult`; revalidate `/configuracion/plantilla-pdf` + `/configuracion` | Inline `"use server"` in action file | Turbopack does not tree-shake inline directives out of client bundle (wrapper pattern from 2.1–2.5, AD-3) |
| Reads | `getPdfHeader(ctx)` returns serialized null-or-config with `logoSrc` data URL (`data:${mime};base64,...`), `hasLogo`, `isConfigured`; `countPdfHeaders(ctx)` 0/1; `scoped(ctx)` only | Passing raw `Bytes` to client; unauthenticated logo route | Avoids extra route/auth surface; 512 KB cap keeps data URL acceptable on the single admin config page; serialized client-safe shape |
| Shared preview contract | `pdf-header-layout.ts`: `PDF_HEADER_LAYOUT` tokens (page width 794px/A4 at 96dpi, padding 48, logo height 72/max width 200, type sizes/colors/divider) + `buildPdfHeaderViewModel` (splits address/legal captions into trimmed non-empty lines, exposes responsible name/license). `PdfHeaderPreview` renders A4-width white paper with logo/identity left, responsible signature right, navy divider, legal captions | Ad-hoc styles in page; adding `@react-pdf/renderer` now | Single source of truth consumed by the preview and Epic 7's PDF template; avoids adding the PDF engine dependency before Epic 7; unit-tested view-model |
| Editor UX | Controlled `PdfHeaderEditor` client component: Spanish labeled fields (`Nombre del laboratorio`, `Dirección`, `Teléfono`, `Leyendas legales`, `Químico responsable`, `Cédula profesional`, `Logo del laboratorio`), file input (PNG/JPEG/WebP), "Quitar logo" checkbox, live preview from draft state (object/data URL for selected file), `useActionState` submit "Guardar encabezado", inline field errors + status/alert message | Uncontrolled form + server-only preview | Live preview fulfills "exactly as it will render" while editing; controlled state avoids React's post-action uncontrolled reset; after save revalidate refreshes persisted props |
| Route/hub | Static `src/app/(app)/configuracion/plantilla-pdf/page.tsx` with gate before `<Suspense>`; ninth hub card "Plantilla PDF" (`FileText` icon), count 0/1 → `0 elementos`/`1 elemento` | Dynamic `[catalog]` slug; nav item | Static route wins over catch-all and keeps unknown-slug 404; nav already has Configuración; hub count shows configured state |

## Interfaces / Contracts

```ts
// pdf-header-registry.ts (client-safe, zero imports)
export type PdfHeaderSlug = "plantilla-pdf";
export interface PdfHeaderKindDef {
  slug: PdfHeaderSlug; label: "Plantilla PDF"; entity: "PdfHeader";
  actionPrefix: "PDF_HEADER"; href: "/configuracion/plantilla-pdf";
}
export const PDF_HEADER: PdfHeaderKindDef;
export const pdfHeaderHref = () => "/configuracion/plantilla-pdf" as const;
```

```ts
// pdf-header-schemas.ts (client-safe, imports only zod)
export const pdfHeaderFieldsSchema = z.object({
  labName: z.string().trim().min(1, "Ingresa el nombre del laboratorio.").max(150, "Máximo 150 caracteres."),
  address: optionalText(300), phone: optionalText(50),
  legalCaptions: optionalText(1000), responsibleName: optionalText(150),
  responsibleLicense: optionalText(50),
});
export type PdfHeaderFieldsInput = z.input<typeof pdfHeaderFieldsSchema>;
export interface SubmitPdfHeaderResult { ok: boolean; message?: string; fieldErrors?: Record<string, string>; }
```

```ts
// pdf-header-logo.ts (client-safe)
export const PDF_HEADER_LOGO_MAX_BYTES = 512 * 1024;
export const PDF_HEADER_LOGO_ACCEPT = "image/png,image/jpeg,image/webp";
export type PdfHeaderLogoMimeType = "image/png" | "image/jpeg" | "image/webp";
export function sniffLogoMimeType(bytes: Uint8Array): PdfHeaderLogoMimeType | null;
export function validateLogoBytes(bytes: Uint8Array):
  | { ok: true; mimeType: PdfHeaderLogoMimeType }
  | { ok: false; message: string };
```

```ts
// pdf-header-layout.ts (client-safe)
export const PDF_HEADER_LAYOUT = {
  pageWidth: 794, pagePadding: 48, logoHeight: 72, logoMaxWidth: 200,
  labNameFontSize: 22, bodyFontSize: 12, captionFontSize: 10,
  navy: "#0D1B36", text: "#0F172A", muted: "#64748B", divider: "#E2E8F0",
} as const;
export interface PdfHeaderViewModel {
  labName: string; addressLines: string[]; phone: string | null;
  legalCaptionLines: string[]; responsibleName: string | null;
  responsibleLicense: string | null; hasLogo: boolean;
}
export function buildPdfHeaderViewModel(data: { labName: string; address: string | null;
  phone: string | null; legalCaptions: string | null; responsibleName: string | null;
  responsibleLicense: string | null; hasLogo: boolean }): PdfHeaderViewModel;
```

```ts
// server/pdf-header-queries.ts (server-only, scoped)
export interface SerializedPdfHeader {
  id: string; labName: string; address: string | null; phone: string | null;
  legalCaptions: string | null; responsibleName: string | null;
  responsibleLicense: string | null; hasLogo: boolean; logoSrc: string | null;
  logoFileName: string | null; isConfigured: true;
}
export async function getPdfHeader(ctx: TenantContext): Promise<SerializedPdfHeader | null>;
export async function countPdfHeaders(ctx: TenantContext): Promise<number>;
```

Actions:

```ts
// server/save-pdf-header.action.ts
export interface SavePdfHeaderInput extends PdfHeaderFieldsInput {
  logo?: { data: Uint8Array; fileName?: string | null } | null;
  removeLogo?: boolean;
}
export async function savePdfHeader(input: SavePdfHeaderInput, request: CurrentActorRequest): Promise<{ id: string }>;
```

- Parse text (400 `VALIDATION_ERROR` "Datos del encabezado inválidos.",
  `z.flattenError`); validate logo bytes if provided (400 `VALIDATION_ERROR`,
  `fieldErrors.logo = [message]`).
- Guard `requirePdfHeaderAdmin(request, fn, { attemptedAction: "PDF_HEADER_SAVE" })`.
- Transaction: `tx.pdfHeader.findUnique({ where: { tenantId: actor.tenantId } })`;
  logo columns = new logo (bytes + sniffed MIME + fileName ?? "logo") | removeLogo
  → nulls | existing values | null; `create` + audit `PDF_HEADER_CREATED`
  (`before: null`, `after: snapshot`) or `update` + audit `PDF_HEADER_UPDATED`
  (`before`/`after` snapshots). Snapshot:
  `{ labName, address, phone, legalCaptions, responsibleName, responsibleLicense, hasLogo: logoData !== null, logoMimeType, logoFileName }`.

## Sequence: Save Header With Logo + Audit

```mermaid
sequenceDiagram
  participant U as Admin (browser)
  participant E as PdfHeaderEditor (client)
  participant W as submitSavePdfHeader ("use server")
  participant A as savePdfHeader (server)
  participant G as requirePdfHeaderAdmin
  participant DB as transaction (scoped) + RLS
  U->>E: Fill fields, choose PNG logo, click "Guardar encabezado"
  E->>W: FormData (text, logo File, removeLogo)
  W->>A: input { fields, logo:{data,fileName}, removeLogo } + request
  A->>A: Zod fields + validateLogoBytes (magic bytes, <=512KB)
  A->>G: requireRole admin (entity PdfHeader, denial PDF_HEADER_ADMIN_ACTION_DENIED)
  alt non-admin
    G->>DB: writeAuditLog denial (attemptedAction PDF_HEADER_SAVE)
    G-->>A: 403
  else admin
    A->>DB: transaction: findUnique(tenantId) -> create/update + writeAuditLog(PDF_HEADER_CREATED/UPDATED, snapshots without bytes)
    DB-->>A: commit
    A-->>W: { id }
    W->>W: revalidatePath("/configuracion/plantilla-pdf") + ("/configuracion")
    W-->>E: { ok: true }
    E->>U: success message; persisted preview + logo after refresh
  end
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `src/modules/pdf-header/pdf-header-registry.ts` + `.test.ts` | Create | Registry entry, `pdfHeaderHref`, `CATALOGS` stays 5 |
| `src/modules/pdf-header/pdf-header-schemas.ts` + `.test.ts` | Create | Client-safe text schema + result type |
| `src/modules/pdf-header/pdf-header-logo.ts` + `.test.ts` | Create | Pure magic-byte/size logo validation |
| `src/modules/pdf-header/pdf-header-layout.ts` + `.test.ts` | Create | Shared layout constants + view-model builder |
| `src/modules/pdf-header/server/pdf-header-queries.ts` | Create | Scoped reads/count, data URL serialization |
| `src/modules/pdf-header/server/require-pdf-header-admin.ts` | Create | Admin role guard + denial audit naming |
| `src/modules/pdf-header/server/save-pdf-header.action.ts` | Create | Validated audited upsert |
| `src/modules/pdf-header/server/submit-save-pdf-header.action.ts` | Create | `"use server"` FormData wrapper |
| `src/modules/pdf-header/ui/pdf-header-preview.tsx` | Create | A4-width shared header preview |
| `src/modules/pdf-header/ui/pdf-header-editor.tsx` | Create | Client editor + live preview |
| `src/app/(app)/configuracion/plantilla-pdf/page.tsx` | Create | Static admin-gated route, guard before Suspense |
| `src/app/(app)/configuracion/page.tsx` | Modify | Ninth "Plantilla PDF" card + count |
| `tests/integration/catalog/pdf-header-crud.test.ts` | Create | Action/audit/validation/denial/queries real-DB tests |
| `tests/e2e/plantilla-pdf.spec.ts` | Create | Browser flow + hub card + gates |
| `tests/e2e/configuracion.spec.ts` | Modify | Hub labels + `0 elementos` count 8 → 9 |

## Testing Strategy (strict TDD: RED first)

- Unit: empty labName/whitespace rejected; optional fields trim/empty→null;
  max-length boundaries; logo magic-byte fixture table (PNG/JPEG/WebP valid,
  text/empty/truncated invalid, >512 KB rejected); view-model line splitting
  and empty-field omission; registry locked shape + `CATALOGS` 5 keys.
- Integration (`pdf-header-crud.test.ts`, real Postgres, no mocks, one sign-in
  per role): first save creates + `PDF_HEADER_CREATED` (before null, snapshot
  keys exact, no binary, actor/timestamp); second save updates +
  `PDF_HEADER_UPDATED` before/after; keep logo when saving text only; replace
  logo; removeLogo clears; invalid/oversized logo 400 + no row/audit; empty
  labName 400; non-admin 403 + `PDF_HEADER_ADMIN_ACTION_DENIED` with
  `attemptedAction: "PDF_HEADER_SAVE"` and no row change; `getPdfHeader` null
  for fresh tenant, serialized fields + `data:image/png;base64,...` after save,
  tenant-scoped isolation; `countPdfHeaders` 0/1.
- E2E (`plantilla-pdf.spec.ts`): hub card "Plantilla PDF" (`0 elementos` →
  `1 elemento` after save); route h1 "Plantilla PDF"; live preview updates as
  fields/logo are filled; upload real 1×1 PNG via `setInputFiles`; save shows
  "Encabezado guardado correctamente.", preview shows logo `img` visible and
  all text lines; reload persists; edit phone + check "Quitar logo" + save →
  preview no logo; audit rows `PDF_HEADER_CREATED`/`PDF_HEADER_UPDATED`
  verified via owner client (author, timestamp, before/after, `hasLogo`);
  invalid file shows visible error and saves nothing; empty labName inline
  error; non-admin 404; unauthenticated redirect; updated
  `configuracion.spec.ts` (9 cards, `0 elementos` × 9).
- Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
  `npx next build`, targeted integration on disposable DB/role, full Playwright
  e2e.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Existing hub e2e breaks | High | Update `configuracion.spec.ts` labels/count; rerun full e2e |
| Logo bytes leak into audit or client props | Med | Snapshot excludes bytes; `getPdfHeader` returns only data URL; integration asserts exact snapshot keys |
| Spoofed file MIME / SVG XSS | Med | Server magic-byte sniff PNG/JPEG/WebP only, no SVG; 512 KB cap; `logo` field error |
| Logo lost on text-only edit | Med | Keep-existing semantics tested in integration + e2e |
| Preview vs PDF drift | Med | Single shared layout/view-model module exported for Epic 7; unit tests |
| Soft-404 on new route | Med | Guard before explicit `<Suspense>`, no `loading.tsx`; e2e asserts 404 status |
| Controlled form state stale after revalidate | Low | Preview uses local draft state live; after success clear local object URL so revalidated `initialHeader.logoSrc` renders; refetch on reload e2e-verified |

## Rollback Plan

`git revert` this slice; `pdf_header` table (slice 1/2) stays unused.
Optionally delete `entity: "PdfHeader"` audit rows as owner (append-only audit
otherwise keeps history). No schema rollback needed.
