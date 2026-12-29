/**
 * Package/Profile administration route — `/configuracion/paquetes` (Story
 * 2.5, slice 2/2). A STATIC segment, so it wins over the `[catalog]` catch-all
 * (which keeps 404-ing unknown or non-canonical slugs). The page applies the
 * same admin gate as the hub and the sibling CRUD pages:
 * `requireCatalogAdmin(..., { entity: "Package" })` — an unauthenticated
 * visitor is redirected to sign in, a non-admin gets a 404. The gate runs
 * BEFORE the explicit `<Suspense>` boundary (no route-level `loading.tsx`) so
 * non-admin access is a real HTTP 404, not a streamed 200 (Story 2.3
 * soft-404 fix).
 *
 * The page loads both the Package rows and the shared study options inside the
 * same guarded callback, then maps the server-serialized rows to the client
 * `PackageRow` shape by flattening the linked studies into the flat
 * `studyIds` the uncontrolled multi-select needs.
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
  getPackageFormOptions,
  listPackageRows,
  type SerializedPackageRow,
} from "@/modules/catalog/server/package-queries";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PackageCreateDialog } from "@/modules/catalog/ui/package-create-dialog";
import { PackageTable } from "@/modules/catalog/ui/package-table";
import type {
  PackageFormOptions,
  PackageRow,
} from "@/modules/catalog/ui/package-form";

interface PaquetesData {
  rows: PackageRow[];
  options: PackageFormOptions;
}

/** Flatten the serialized linked studies into the client form's flat ids. */
function toPackageRow(row: SerializedPackageRow): PackageRow {
  return {
    ...row,
    studyIds: row.studies.map((study) => study.id),
  };
}

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizePaquetes() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
      { entity: "Package" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadPaquetes(
  ctx: Awaited<ReturnType<typeof authorizePaquetes>>,
): Promise<PaquetesData> {
  const [rows, options] = await Promise.all([
    listPackageRows(ctx),
    getPackageFormOptions(ctx),
  ]);
  return { rows: rows.map(toPackageRow), options };
}

async function PaquetesContent({
  ctx,
}: {
  ctx: Awaited<ReturnType<typeof authorizePaquetes>>;
}) {
  const { rows, options } = await loadPaquetes(ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title="Paquetes"
        description="Administra los paquetes y perfiles que agrupan estudios."
        actions={<PackageCreateDialog options={options} />}
      />

      <PackageTable rows={rows} options={options} />
    </PageContainer>
  );
}

export default async function PaquetesPage() {
  const ctx = await authorizePaquetes();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando paquetes…" variant="table" />}
    >
      <PaquetesContent ctx={ctx} />
    </Suspense>
  );
}
