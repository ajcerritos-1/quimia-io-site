-- Story 2.5 (slice 1/2) — package/profile catalog schema migration (AD-2,
-- AD-3, AD-21 pattern, ADR-3 composite tenant-scoped foreign keys, ADR-6
-- onDelete Restrict). Must be applied by the schema OWNER/migration role only
-- (never quimia_app).
--
-- Body mirrors the Prisma-generated DDL shape for the Package / PackageStudy
-- models (no shadow database; see openspec/changes/package-schema/tasks.md).
--
-- Composite (fk, "tenantId") -> (id, "tenantId") keys are required: PostgreSQL
-- referential-integrity checks bypass RLS, so a single-column FK would let a
-- tenant-A package link a tenant-B study (or vice versa).

-- CreateTable
CREATE TABLE "package" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "patientConditions" TEXT,
    "processDays" INTEGER NOT NULL DEFAULT 1,
    "price" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_study" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "studyId" TEXT NOT NULL,

    CONSTRAINT "package_study_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "package_tenantId_idx" ON "package"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "package_tenantId_code_key" ON "package"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "package_id_tenantId_key" ON "package"("id", "tenantId");

-- CreateIndex
CREATE INDEX "package_study_tenantId_idx" ON "package_study"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "package_study_packageId_studyId_key" ON "package_study"("packageId", "studyId");

-- AddForeignKey
ALTER TABLE "package_study" ADD CONSTRAINT "package_study_package_fkey" FOREIGN KEY ("packageId", "tenantId") REFERENCES "package"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_study" ADD CONSTRAINT "package_study_study_fkey" FOREIGN KEY ("studyId", "tenantId") REFERENCES "study"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-appended (Story 2.5, AD-2/AD-3). Applied by the schema OWNER/migration
-- role only (never quimia_app); FORCE RLS subjects the owner to RLS too.
GRANT SELECT, INSERT, UPDATE, DELETE ON "package" TO quimia_app;
ALTER TABLE "package" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "package" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "package"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

-- Hand-appended (Story 2.5, AD-2/AD-3). Same shape as the study join block.
GRANT SELECT, INSERT, UPDATE, DELETE ON "package_study" TO quimia_app;
ALTER TABLE "package_study" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "package_study" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "package_study"
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
