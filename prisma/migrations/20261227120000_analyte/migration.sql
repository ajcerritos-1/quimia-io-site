-- Story 2.3 (slice 1/2) — analyte catalog schema migration (AD-2, AD-3, AD-8,
-- ADR-3 composite FK target, ADR-6 deactivate-not-delete).
-- Must be applied by the schema OWNER/migration role only (never quimia_app);
-- FORCE RLS subjects the owner to RLS too.
--
-- Body mirrors Prisma's generated DDL for the `AnalyteType` enum and `analyte`
-- table; the RLS/GRANT block is hand-appended (same shape as the study_schema
-- migration).

-- CreateEnum
CREATE TYPE "AnalyteType" AS ENUM ('NUMERIC', 'TEXT', 'CALCULATION', 'IMAGE', 'DOCUMENT', 'REFERENCED');

-- CreateTable
CREATE TABLE "analyte" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "AnalyteType" NOT NULL,
    "unit" TEXT,
    "decimals" INTEGER NOT NULL DEFAULT 2,
    "defaultValue" TEXT,
    "formula" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "analyte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analyte_tenantId_idx" ON "analyte"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "analyte_tenantId_code_key" ON "analyte"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "analyte_id_tenantId_key" ON "analyte"("id", "tenantId");

-- Hand-appended (Story 2.3, AD-2/AD-3). Applied by the schema OWNER/migration
-- role only (never quimia_app).
GRANT SELECT, INSERT, UPDATE, DELETE ON "analyte" TO quimia_app;
ALTER TABLE "analyte" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analyte" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "analyte"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
