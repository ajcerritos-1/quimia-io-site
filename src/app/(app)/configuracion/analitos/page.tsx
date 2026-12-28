/**
 * Analyte administration route — `/configuracion/analitos` (Story 2.3, change
 * 2/2 — Phase 5). A STATIC segment, so it wins over the `[catalog]` catch-all
 * (which keeps 404-ing unknown or non-canonical slugs). The page applies the
 * same admin gate as the hub and the per-catalog pages:
 * `requireCatalogAdmin(..., { entity: "Analyte" })` — an unauthenticated
 * visitor is redirected to sign in, a non-admin gets a 404.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { UNRESOLVED_TENANT } from "@/middleware";
import { AppError } from "@/shared/http/errors";
import { requireCatalogAdmin } from "@/modules/catalog/server/require-catalog-admin";
import {
  listAnalyteRows,
  type SerializedAnalyteRow,
} from "@/modules/catalog/server/analyte-queries";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { AnalyteCreateDialog } from "@/modules/catalog/ui/analyte-create-dialog";
import { AnalyteTable } from "@/modules/catalog/ui/analyte-table";
import type { AnalyteRow } from "@/modules/catalog/ui/analyte-form";

async function loadAnalytes(): Promise<AnalyteRow[]> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => {
        const ctx = { tenantId: actor.tenantId, role: actor.role };
        const rows: SerializedAnalyteRow[] = await listAnalyteRows(ctx);
        return rows.map((row) => ({ ...row }) satisfies AnalyteRow);
      },
      { entity: "Analyte" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

export default async function AnalitosPage() {
  const rows = await loadAnalytes();

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title="Analitos"
        description="Administra los analitos del laboratorio y su tipo de resultado."
        actions={<AnalyteCreateDialog />}
      />

      <AnalyteTable rows={rows} />
    </PageContainer>
  );
}
