/**
 * Results PDF header configuration route — `/configuracion/plantilla-pdf`
 * (Story 2.6, slice 2/2 — FR-11). A STATIC segment, so it wins over the
 * `[catalog]` catch-all. The page applies the same admin gate as the hub:
 * `requirePdfHeaderAdmin()` (admin role) — an unauthenticated visitor is
 * redirected to sign in, a non-admin gets a real HTTP 404. The gate runs
 * BEFORE the explicit `<Suspense>` boundary (no route-level `loading.tsx`) so
 * non-admin access is not a streamed 200 (Story 2.3 soft-404 fix).
 *
 * Loads the tenant's configured header (`getPdfHeader` returns `null` when
 * unconfigured) and passes a client-safe shape (fields + logo data URL) to
 * `PdfHeaderEditor`, which renders the form beside the live shared preview.
 */
import "server-only";
import { Suspense } from "react";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { UNRESOLVED_TENANT } from "@/middleware";
import { AppError } from "@/shared/http/errors";
import { requirePdfHeaderAdmin } from "@/modules/pdf-header/server/require-pdf-header-admin";
import { getPdfHeader } from "@/modules/pdf-header/server/pdf-header-queries";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import {
  PdfHeaderEditor,
  type PdfHeaderEditorData,
} from "@/modules/pdf-header/ui/pdf-header-editor";

const EMPTY_HEADER: PdfHeaderEditorData = {
  labName: "",
  address: null,
  phone: null,
  legalCaptions: null,
  responsibleName: null,
  responsibleLicense: null,
  logoSrc: null,
  hasLogo: false,
  isConfigured: false,
};

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizePlantillaPdf() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requirePdfHeaderAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadHeader(
  ctx: Awaited<ReturnType<typeof authorizePlantillaPdf>>,
): Promise<PdfHeaderEditorData> {
  const header = await getPdfHeader(ctx);
  if (!header) return EMPTY_HEADER;
  return {
    labName: header.labName,
    address: header.address,
    phone: header.phone,
    legalCaptions: header.legalCaptions,
    responsibleName: header.responsibleName,
    responsibleLicense: header.responsibleLicense,
    logoSrc: header.logoSrc,
    hasLogo: header.hasLogo,
    isConfigured: true,
  };
}

async function PlantillaPdfContent({
  ctx,
}: {
  ctx: Awaited<ReturnType<typeof authorizePlantillaPdf>>;
}) {
  const header = await loadHeader(ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title="Plantilla PDF"
        description="Personaliza el encabezado que aparece en los resultados en PDF."
      />
      <PdfHeaderEditor initialHeader={header} />
    </PageContainer>
  );
}

export default async function PlantillaPdfPage() {
  const ctx = await authorizePlantillaPdf();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando plantilla PDF…" variant="table" />}
    >
      <PlantillaPdfContent ctx={ctx} />
    </Suspense>
  );
}
