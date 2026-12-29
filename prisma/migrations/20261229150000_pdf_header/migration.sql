-- Story 2.6 (slice 1/2) — results PDF header configuration migration (AD-2,
-- AD-3, AD-12). Must be applied by the schema OWNER/migration role only
-- (never quimia_app).
--
-- One row per tenant (`tenantId` unique). The lab logo is stored as BYTEA in
-- the tenant row (no object storage in Phase 1); slice 2/2 validates PNG/JPEG/
-- WebP magic bytes and caps size at 512 KB before writing. No seed data.

-- CreateTable
CREATE TABLE "pdf_header" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "labName" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "legalCaptions" TEXT,
    "responsibleName" TEXT,
    "responsibleLicense" TEXT,
    "logoData" BYTEA,
    "logoMimeType" TEXT,
    "logoFileName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pdf_header_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pdf_header_tenantId_key" ON "pdf_header"("tenantId");

-- Hand-appended (Story 2.6, AD-2/AD-3). Applied by the schema OWNER/migration
-- role only (never quimia_app); FORCE RLS subjects the owner to RLS too.
GRANT SELECT, INSERT, UPDATE, DELETE ON "pdf_header" TO quimia_app;
ALTER TABLE "pdf_header" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pdf_header" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "pdf_header"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
