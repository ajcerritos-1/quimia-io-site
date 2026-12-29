# PDF Header Administration Specification

## Purpose

Defines the admin-only authoring surface for the results PDF header (Story 2.6,
FR-11) inside the Configuración hub: registry/route contract, text-field and
logo-upload validation, audited upsert (`PDF_HEADER_CREATED`/`PDF_HEADER_UPDATED`),
tenant-scoped reads, the shared preview contract, the editor UI, and the
"Plantilla PDF" hub card. The `pdf_header` table, RLS, and grants are shipped by
`pdf-header-schema`; this capability adds no schema change. Out of scope:
results PDF generation engine and FR-33 PDF preview (Epic 7), object storage,
and changes to existing catalogs.

## Requirements

### Requirement: PDF Header Administration Surface Is Admin-Only

The system MUST expose a static `/configuracion/plantilla-pdf` route gated by
the admin role guard. An authenticated non-admin MUST receive 404 (a real HTTP
404 — the gate MUST run before data loading, with no route-level `loading.tsx`),
an unauthenticated request MUST redirect to sign-in, and the existing
`/configuracion/[catalog]` catch-all MUST continue to 404 unknown slugs.

#### Scenario: Admin opens the PDF header page

- GIVEN an authenticated user with role `admin`
- WHEN the user requests `/configuracion/plantilla-pdf`
- THEN the PDF header administration page renders with the editor form and preview

#### Scenario: Non-admin is denied

- GIVEN an authenticated user with role `quimico` or `recepcionista`
- WHEN the user requests `/configuracion/plantilla-pdf`
- THEN the system returns HTTP 404

#### Scenario: Unauthenticated user is redirected

- GIVEN no authenticated session
- WHEN the user requests `/configuracion/plantilla-pdf`
- THEN the system redirects to sign-in

#### Scenario: Unknown slug still 404s

- GIVEN an admin
- WHEN the user requests `/configuracion/inexistente`
- THEN the system returns 404 through the dynamic route

### Requirement: PDF Header Registry Is Separate And The Hub Shows A Ninth Card

The system MUST define a separate `PDF_HEADER` registry entry with slug
`plantilla-pdf`, label "Plantilla PDF", entity `PdfHeader`, action prefix
`PDF_HEADER`, and href `/configuracion/plantilla-pdf`. `CATALOGS` MUST remain
exactly the five catalog keys and `catalogHref` MUST be unchanged. The hub MUST
render a ninth "Plantilla PDF" card linking to `/configuracion/plantilla-pdf`,
showing `0 elementos` when no header has been saved for the tenant and
`1 elemento` once one exists.

#### Scenario: PDF header registry has the locked shape

- GIVEN the registry module is inspected
- WHEN `PDF_HEADER` is read
- THEN slug is `plantilla-pdf`, label is "Plantilla PDF", entity is `PdfHeader`, action prefix is `PDF_HEADER`, and href is `/configuracion/plantilla-pdf`

#### Scenario: Catalog registry stays at five keys

- GIVEN the registry module is inspected
- WHEN `CATALOGS` is read
- THEN it has exactly `metodos`, `tecnicas`, `equipos`, `recipientes`, and `tipos-de-muestra`

#### Scenario: Hub shows the Plantilla PDF card

- GIVEN an admin on `/configuracion`
- WHEN the hub is rendered
- THEN a "Plantilla PDF" card links to `/configuracion/plantilla-pdf` and shows `1 elemento` if the tenant has saved a header, otherwise `0 elementos`
- AND the count excludes other tenants' headers

### Requirement: PDF Header Input Validation And Logo Upload Rules

Saving the PDF header MUST validate text fields and logo bytes explicitly and
return 400 with Spanish field errors for invalid input: `labName` MUST be
trimmed and non-empty (max 150 characters); `address` (max 300), `phone` (max
50), `legalCaptions` (max 1000), `responsibleName` (max 150), and
`responsibleLicense` (max 50) MUST be optional, trimmed, and empty/whitespace
strings MUST normalize to NULL. A submitted `logo` MUST be a PNG, JPEG, or WebP
image of at most 512 KB, determined server-side from its magic bytes (not only
the declared MIME type); an invalid, empty, or oversized file MUST return 400
with a `logo` field error and no header/audit write. The logo MUST be stored as
bytes in the tenant's `pdf_header` row (no external storage). Saving without a
new file MUST preserve an existing logo unless `removeLogo` is set, in which
case the logo columns MUST be cleared to NULL. `logoMimeType` and
`logoFileName` MUST be persisted with the bytes.

#### Scenario: Required lab name is enforced

- GIVEN an admin submits an empty or whitespace-only `labName`
- WHEN validation runs
- THEN the system returns 400 with a `labName` field error and writes nothing

#### Scenario: Optional fields normalize empty and whitespace to NULL

- GIVEN an admin submits `""` or whitespace for `address`, `phone`, `legalCaptions`, `responsibleName`, and `responsibleLicense`
- WHEN the header is saved
- THEN those columns are stored as NULL and blank-only values are not persisted

#### Scenario: Invalid logo bytes are rejected

- GIVEN an admin uploads a file whose bytes are not PNG, JPEG, or WebP (e.g. plain text renamed to `.png`)
- WHEN the save runs
- THEN the system returns 400 with a `logo` field error, no `pdf_header` row is created or changed, and no `PDF_HEADER_*` audit entry is written

#### Scenario: Oversized logo is rejected

- GIVEN an admin uploads an image larger than 512 KB
- WHEN the save runs
- THEN the system returns 400 with a `logo` field error and writes nothing

#### Scenario: Valid PNG/JPEG/WebP logo is stored with metadata

- GIVEN an admin uploads a valid PNG logo and fills the text fields
- WHEN the save commits
- THEN `logoData` holds the exact bytes, `logoMimeType` is `image/png`, and `logoFileName` is the uploaded file name

#### Scenario: Saving text without a new file keeps the existing logo

- GIVEN a saved header with a logo
- WHEN an admin changes only `phone` and saves without selecting a file and without `removeLogo`
- THEN the existing `logoData`, `logoMimeType`, and `logoFileName` remain unchanged

#### Scenario: removeLogo clears the stored logo

- GIVEN a saved header with a logo
- WHEN an admin checks `removeLogo` and saves
- THEN `logoData`, `logoMimeType`, and `logoFileName` become NULL and the preview renders without a logo

### Requirement: PDF Header Save Is Atomic And Audited With Before/After

Saving the PDF header MUST run in one `transaction()` through `src/shared/db`
(AD-2/AD-3) and write an `AuditLog` entry via `writeAuditLog` in the same
transaction (AD-4/AD-10) with `entity: "PdfHeader"`, `entityId` = the header
row id, `actorUserId` = the acting admin, and the database-recorded `createdAt`.
The first save for a tenant MUST create the row and write
`PDF_HEADER_CREATED` with `before: null`; subsequent saves MUST update the row
and write `PDF_HEADER_UPDATED` with `before`/`after` snapshots. Snapshots MUST
contain `{ labName, address, phone, legalCaptions, responsibleName,
responsibleLicense, hasLogo, logoMimeType, logoFileName }` — logo binary bytes
MUST NOT appear in audit JSON. Failed validation or authorization MUST write no
`PDF_HEADER_*` audit entry and change no row.

#### Scenario: First save creates the header and audits PDF_HEADER_CREATED

- GIVEN a tenant with no PDF header
- WHEN an admin saves a valid header with a logo
- THEN one `pdf_header` row exists and a `PDF_HEADER_CREATED` entry records `before = null`, `after` matching the saved fields with `hasLogo = true`, the admin as author, and a non-null timestamp

#### Scenario: Subsequent save audits PDF_HEADER_UPDATED before and after

- GIVEN a saved PDF header
- WHEN an admin changes `labName`, `phone`, and replaces the logo, then saves
- THEN a `PDF_HEADER_UPDATED` entry records the previous snapshot in `before` and the new snapshot in `after` with the acting admin as author

#### Scenario: Failed save writes no audit entry

- GIVEN an admin submits an invalid logo or empty `labName`
- WHEN the save rejects with 400
- THEN no `PDF_HEADER_CREATED` or `PDF_HEADER_UPDATED` entry exists and no row changed

### Requirement: Non-Admin PDF Header Saves Are Denied And Audited

`savePdfHeader` MUST guard with the admin role guard using entity `PdfHeader`,
denial action `PDF_HEADER_ADMIN_ACTION_DENIED`, and attempted action
`PDF_HEADER_SAVE`. A non-admin caller MUST receive 403, a denial audit entry
MUST be written with `entity: "PdfHeader"` and
`after: { attemptedAction: "PDF_HEADER_SAVE" }`, and no row MUST change.

#### Scenario: Non-admin save is denied and audited

- GIVEN a `quimico` authenticated user with a valid header payload
- WHEN they invoke save
- THEN the action rejects with 403, logs `PDF_HEADER_ADMIN_ACTION_DENIED` for entity `PdfHeader` with `attemptedAction: "PDF_HEADER_SAVE"`, and changes no header row

### Requirement: PDF Header Reads Are Tenant-Scoped And Client-Safe

Every read MUST go through the tenant-scoped wrapper (`scoped()` /
`transaction()`), and no bare `prisma.pdfHeader` access path MAY exist (AD-3).
`getPdfHeader(ctx)` MUST return `null` when the caller's tenant has not saved a
header and otherwise MUST return serialized fields with `isConfigured: true`,
`hasLogo`, and a `logoSrc` data URL built from the stored bytes/MIME type (never
raw Prisma `Bytes`/`Decimal` objects). `countPdfHeaders(ctx)` MUST return the
tenant's configured count (0 or 1) and MUST NOT include other tenants.

#### Scenario: Unconfigured tenant reads null

- GIVEN tenant A has no `pdf_header` row
- WHEN `getPdfHeader` is called for tenant A
- THEN it returns `null` and `countPdfHeaders` returns 0

#### Scenario: Configured tenant reads serialized header and logo data URL

- GIVEN tenant A has a saved header with PNG bytes
- WHEN `getPdfHeader` is called for tenant A
- THEN fields match the row, `isConfigured` is true, `hasLogo` is true, and `logoSrc` is `data:image/png;base64,<base64 of the bytes>`

#### Scenario: Reads never leak another tenant's header

- GIVEN tenant B has a saved header and tenant A has none
- WHEN `getPdfHeader` and `countPdfHeaders` are called for tenant A
- THEN they return `null` and 0

### Requirement: Shared PDF Header Preview Contract And Live Preview

The system MUST define a pure, client-safe shared layout contract
(`PDF_HEADER_LAYOUT` design constants and `buildPdfHeaderViewModel`) that the
admin preview and Epic 7's results PDF template consume so the preview matches
the final PDF header. `buildPdfHeaderViewModel` MUST split `address` and
`legalCaptions` into trimmed non-empty lines and expose the responsible
chemist name/license. The admin page MUST render the header preview in an
A4-width paper surface showing the logo (when present), lab name, address
lines, phone, responsible chemist name and professional license, and legal
caption lines, omitting empty optional fields. While the admin edits fields or
selects a logo, the preview MUST update live; after a successful save, the
preview and reloaded form MUST show the persisted values and persisted logo.
The PDF generation engine / FR-33 results PDF preview remain out of scope
(Epic 7).

#### Scenario: Shared view-model normalizes lines

- GIVEN `address` "Av. Reforma 123\n\n  CDMX  " and `legalCaptions` "Leyenda 1\n \nLeyenda 2"
- WHEN `buildPdfHeaderViewModel` runs
- THEN `addressLines` is `["Av. Reforma 123", "CDMX"]` and `legalCaptionLines` is `["Leyenda 1", "Leyenda 2"]`

#### Scenario: Preview renders the configured header

- GIVEN a saved header with logo, lab name, address, phone, legal captions, responsible name, and license
- WHEN the admin opens `/configuracion/plantilla-pdf`
- THEN the preview surface shows the logo image with alt "Logo del laboratorio" and all configured text lines

#### Scenario: Preview updates live while editing

- GIVEN an admin on `/configuracion/plantilla-pdf`
- WHEN they type a lab name, address, and legal caption into the form
- THEN the preview reflects the typed values before saving

#### Scenario: Preview omits empty optional fields

- GIVEN a header with only `labName` and no logo, address, phone, captions, or responsible data
- WHEN the preview renders
- THEN only the lab name appears and no empty placeholders or broken image render

### Requirement: PDF Header Editor UI

The `/configuracion/plantilla-pdf` page MUST render an editor form with
Spanish-labeled controls for "Nombre del laboratorio", "Dirección", "Teléfono",
"Leyendas legales", "Químico responsable" (or "Responsable sanitario"),
"Cédula profesional", and "Logo del laboratorio", a control to remove an
existing logo, a "Guardar encabezado" submit action, and visible success or
error feedback. Client-side validation MUST surface field errors inline before
submitting; server-side errors (e.g. duplicate? invalid logo) MUST appear in the
page with the form preserved.

#### Scenario: Admin saves a complete header through the UI

- GIVEN an admin on `/configuracion/plantilla-pdf`
- WHEN they fill all text fields, choose a PNG logo file, and click "Guardar encabezado"
- THEN a success message appears, the persisted values and logo render in the preview, and reloading keeps them

#### Scenario: Admin edits and removes the logo through the UI

- GIVEN a saved header with a logo
- WHEN the admin changes the phone and checks "Quitar logo", then saves
- THEN the preview shows the new phone without a logo and the database logo columns are NULL

#### Scenario: Invalid logo shows a visible error and preserves the form

- GIVEN an admin fills a valid lab name and selects a non-image file as the logo
- WHEN they click "Guardar encabezado"
- THEN the page shows a visible error on the logo field, the form values remain, and no header is saved

#### Scenario: Empty lab name shows an inline validation error

- GIVEN an admin submits the form with an empty "Nombre del laboratorio"
- WHEN client validation runs
- THEN an inline field error appears and no request creates or changes a header
