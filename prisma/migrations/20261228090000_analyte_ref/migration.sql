-- Story 2.4 (slice 1/2) — analyte reference ranges schema migration
-- (FR-7, AD-2, AD-3, ADR-3 composite FK, ADR-6 deactivate-not-delete).
-- Must be applied by the schema OWNER/migration role only (never quimia_app);
-- FORCE RLS subjects the owner to RLS too.
--
-- Body mirrors Prisma's generated DDL for the `AgeUnit`/`Sex` enums and the
-- `analyte_ref` table; the CHECK constraints and the RLS/GRANT block are
-- hand-appended (same shape as the analyte_schema migration). No seed data:
-- each lab configures its own reference ranges.

-- CreateEnum
CREATE TYPE "AgeUnit" AS ENUM ('DAYS', 'WEEKS', 'YEARS');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('M', 'F');

-- CreateTable
CREATE TABLE "analyte_ref" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "analyteId" TEXT NOT NULL,
    "ageMin" INTEGER NOT NULL,
    "ageMax" INTEGER NOT NULL,
    "ageUnit" "AgeUnit" NOT NULL,
    "sex" "Sex",
    "vrLow" DECIMAL(14,6) NOT NULL,
    "vrHigh" DECIMAL(14,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "analyte_ref_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "analyte_ref_age_min_check" CHECK ("ageMin" >= 0),
    CONSTRAINT "analyte_ref_age_bounds_check" CHECK ("ageMax" >= "ageMin"),
    CONSTRAINT "analyte_ref_value_bounds_check" CHECK ("vrLow" <= "vrHigh")
);

-- CreateIndex
CREATE INDEX "analyte_ref_tenantId_idx" ON "analyte_ref"("tenantId");

-- CreateIndex
CREATE INDEX "analyte_ref_analyteId_idx" ON "analyte_ref"("analyteId");

-- AddForeignKey
ALTER TABLE "analyte_ref" ADD CONSTRAINT "analyte_ref_analyte_fkey" FOREIGN KEY ("analyteId", "tenantId") REFERENCES "analyte"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-appended (Story 2.4, AD-2/AD-3). Applied by the schema OWNER/migration
-- role only (never quimia_app).
GRANT SELECT, INSERT, UPDATE, DELETE ON "analyte_ref" TO quimia_app;
ALTER TABLE "analyte_ref" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "analyte_ref" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "analyte_ref"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
