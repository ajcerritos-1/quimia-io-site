/**
 * Analyte administration route — `/configuracion/analitos` (Story 2.3, change
 * 2/2 — Phase 5). A STATIC segment, so it wins over the `[catalog]` catch-all
 * (which keeps 404-ing unknown or non-canonical slugs). The page applies the
 * same admin gate as the hub and the per-catalog pages:
 * `requireCatalogAdmin(..., { entity: "Analyte" })` — an unauthenticated
 * visitor is redirected to sign in, a non-admin gets a 404.
 */
import "server-only";
import { Suspense } from "react";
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
import {
  listAnalyteRangeRows,
  type SerializedAnalyteRangeRow,
} from "@/modules/catalog/server/analyte-range-queries";
import type { AnalyteRangeRow } from "@/modules/catalog/analyte-range-schemas";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { AnalyteCreateDialog } from "@/modules/catalog/ui/analyte-create-dialog";
import { AnalyteTable } from "@/modules/catalog/ui/analyte-table";
import type { AnalyteRow } from "@/modules/catalog/ui/analyte-form";

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizeAnalytes() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
      { entity: "Analyte" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadAnalytes(
  ctx: Awaited<ReturnType<typeof authorizeAnalytes>>,
): Promise<{ rows: AnalyteRow[]; ranges: AnalyteRangeRow[] }> {
  // One scoped read per table, in parallel: no per-row range query loop.
  const [analyteRows, rangeRows]: [
    SerializedAnalyteRow[],
    SerializedAnalyteRangeRow[],
  ] = await Promise.all([listAnalyteRows(ctx), listAnalyteRangeRows(ctx)]);
  return {
    rows: analyteRows.map((row) => ({ ...row }) satisfies AnalyteRow),
    ranges: rangeRows.map((range) => ({ ...range }) satisfies AnalyteRangeRow),
  };
}

async function AnalytesContent({
  ctx,
}: {
  ctx: Awaited<ReturnType<typeof authorizeAnalytes>>;
}) {
  const { rows, ranges } = await loadAnalytes(ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title="Analitos"
        description="Administra los analitos del laboratorio y su tipo de resultado."
        actions={<AnalyteCreateDialog />}
      />

      <AnalyteTable rows={rows} ranges={ranges} />
    </PageContainer>
  );
}

export default async function AnalitosPage() {
  const ctx = await authorizeAnalytes();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando analitos…" variant="table" />}
    >
      <AnalytesContent ctx={ctx} />
    </Suspense>
  );
}
