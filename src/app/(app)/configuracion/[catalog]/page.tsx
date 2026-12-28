/**
 * Per-catalog CRUD route — `/configuracion/[catalog]` (Story 2.1, change 2/6
 * — Phase 5). Resolves the `[catalog]` slug against the `CATALOGS` registry
 * (an unknown or non-canonical slug — `tiposDeMuestra`, `inexistente` — returns
 * `notFound()`), then applies the same admin gate as the hub
 * (`requireCatalogAdmin()`: 401 -> redirect to sign in, 403 -> 404), then
 * lists that catalog's rows ordered by name ascending and renders the shared
 * `CatalogTable` + `CatalogCreateDialog`. Verify against the spec
 * "Per-Catalog Page Enforces Admin Gate And Resolves The Slug" and "Canonical
 * Catalog Slug Contract" scenarios.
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
  listCatalogRows,
  type SerializedCatalogRow,
} from "@/modules/catalog/server/catalog-queries";
import {
  CATALOGS,
  type CatalogKindDef,
} from "@/modules/catalog/registry";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { CatalogCreateDialog } from "@/modules/catalog/ui/catalog-create-dialog";
import { CatalogTable } from "@/modules/catalog/ui/catalog-table";

/** Registry lookup for the `[catalog]` segment: only a canonical slug
 *  resolves to a definition; anything else (including the camelCase
 *  `tiposDeMuestra` spelling) is `undefined` and 404s. */
function resolveCatalog(slug: string): CatalogKindDef | undefined {
  return (CATALOGS as Record<string, CatalogKindDef | undefined>)[slug];
}

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizeCatalog(kind: CatalogKindDef) {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
      { entity: kind.entity },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadRows(
  kind: CatalogKindDef,
  ctx: Awaited<ReturnType<typeof authorizeCatalog>>,
): Promise<SerializedCatalogRow[]> {
  return listCatalogRows(kind.slug, ctx);
}

async function CatalogContent({
  kind,
  ctx,
}: {
  kind: CatalogKindDef;
  ctx: Awaited<ReturnType<typeof authorizeCatalog>>;
}) {
  const rows = await loadRows(kind, ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title={kind.label}
        description={`Administra el catálogo de ${kind.label}.`}
        actions={<CatalogCreateDialog kind={kind.slug} />}
      />

      <CatalogTable kind={kind.slug} rows={rows} />
    </PageContainer>
  );
}

export default async function ConfiguracionCatalogPage({
  params,
}: {
  params: Promise<{ catalog: string }>;
}) {
  const { catalog } = await params;
  const kind = resolveCatalog(catalog);
  if (!kind) notFound();

  const ctx = await authorizeCatalog(kind);

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando catálogo…" variant="table" />}
    >
      <CatalogContent kind={kind} ctx={ctx} />
    </Suspense>
  );
}
