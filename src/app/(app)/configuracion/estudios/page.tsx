/**
 * Study administration route — `/configuracion/estudios` (Story 2.2, change
 * 2/2 — Unit 6). A STATIC segment, so it wins over the `[catalog]` catch-all
 * (which keeps 404-ing unknown or non-canonical slugs). The page applies the
 * same admin gate as the hub and the per-catalog pages:
 * `requireCatalogAdmin(..., { entity: "Study" })` — an unauthenticated visitor
 * is redirected to sign in, a non-admin gets a 404 (do not reveal the route to
 * a caller who isn't allowed to use it).
 *
 * The page loads both the Study rows and the shared create-form options inside
 * the same guarded callback, then maps the server-serialized rows to the
 * client `StudyRow` shape by flattening the catalog refs into the flat ids the
 * uncontrolled form needs (`sampleTypeId`, `methodId`, ... and `containerIds`).
 * `listStudyRows` is `server-only` and deliberately does not carry those flat
 * ids, so the mapping is explicit — a direct pass would not type-check.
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
  getStudyFormOptions,
  listStudyRows,
  type SerializedStudyRow,
} from "@/modules/catalog/server/study-queries";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { StudyCreateDialog } from "@/modules/catalog/ui/study-create-dialog";
import { StudyTable } from "@/modules/catalog/ui/study-table";
import type {
  StudyFormOptions,
  StudyRow,
} from "@/modules/catalog/ui/study-form";

interface EstudiosData {
  rows: StudyRow[];
  options: StudyFormOptions;
}

/** Flatten the serialized catalog refs into the client form's flat ids and
 *  container id list (`StudyRow` is `SerializedStudyRow` + those fields). */
function toStudyRow(row: SerializedStudyRow): StudyRow {
  return {
    ...row,
    sampleTypeId: row.sampleType.id,
    methodId: row.method.id,
    techniqueId: row.technique.id,
    equipmentId: row.equipment?.id ?? null,
    containerIds: row.containers.map((container) => container.id),
  };
}

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizeEstudios() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
      { entity: "Study" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadEstudios(
  ctx: Awaited<ReturnType<typeof authorizeEstudios>>,
): Promise<EstudiosData> {
  const [rows, options] = await Promise.all([
    listStudyRows(ctx),
    getStudyFormOptions(ctx),
  ]);
  return { rows: rows.map(toStudyRow), options };
}

async function EstudiosContent({
  ctx,
}: {
  ctx: Awaited<ReturnType<typeof authorizeEstudios>>;
}) {
  const { rows, options } = await loadEstudios(ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Configuración"
        title="Estudios"
        description="Administra los estudios que ofrece el laboratorio."
        actions={<StudyCreateDialog options={options} />}
      />

      <StudyTable rows={rows} options={options} />
    </PageContainer>
  );
}

export default async function EstudiosPage() {
  const ctx = await authorizeEstudios();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando estudios…" variant="table" />}
    >
      <EstudiosContent ctx={ctx} />
    </Suspense>
  );
}
