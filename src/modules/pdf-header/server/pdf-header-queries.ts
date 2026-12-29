/**
 * Tenant-scoped PDF header reads (Story 2.6, slice 2/2 — FR-11). Every
 * function takes a `TenantContext` and runs through `scoped()` (AD-2/AD-3), so
 * a request scoped to tenant A can never see tenant B's header (RLS enforces
 * it in Postgres).
 *
 * `getPdfHeader(ctx)` returns `null` when the tenant has not configured a
 * header, otherwise a client-safe serialized shape: the logo bytes cross the
 * Server -> Client boundary only as a `data:<mime>;base64,...` URL (used by the
 * admin preview; Epic 7 can use the same serialized data or read bytes
 * server-side). No Prisma `Bytes` object ever reaches a client component.
 */
import "server-only";
import { scoped, type TenantContext } from "../../../shared/db";

export interface SerializedPdfHeader {
  id: string;
  labName: string;
  address: string | null;
  phone: string | null;
  legalCaptions: string | null;
  responsibleName: string | null;
  responsibleLicense: string | null;
  hasLogo: boolean;
  /** `data:<mime>;base64,...` for the preview, or null when no logo is stored. */
  logoSrc: string | null;
  logoFileName: string | null;
  isConfigured: true;
}

/**
 * Audit snapshot shape (type alias, not interface, so it is assignable to
 * Prisma `InputJsonObject`). Logo binary bytes are intentionally represented
 * only by metadata (`hasLogo`, `logoMimeType`, `logoFileName`) — never the
 * `logoData` bytes themselves.
 */
export type PdfHeaderSnapshot = {
  labName: string;
  address: string | null;
  phone: string | null;
  legalCaptions: string | null;
  responsibleName: string | null;
  responsibleLicense: string | null;
  hasLogo: boolean;
  logoMimeType: string | null;
  logoFileName: string | null;
};

export interface PdfHeaderSnapshotRow {
  labName: string;
  address: string | null;
  phone: string | null;
  legalCaptions: string | null;
  responsibleName: string | null;
  responsibleLicense: string | null;
  logoData: Uint8Array | null;
  logoMimeType: string | null;
  logoFileName: string | null;
}

/** Explicit, field-ordered snapshot shared by audit writes and tests. */
export function toPdfHeaderSnapshot(row: PdfHeaderSnapshotRow): PdfHeaderSnapshot {
  return {
    labName: row.labName,
    address: row.address,
    phone: row.phone,
    legalCaptions: row.legalCaptions,
    responsibleName: row.responsibleName,
    responsibleLicense: row.responsibleLicense,
    hasLogo: row.logoData !== null,
    logoMimeType: row.logoMimeType,
    logoFileName: row.logoFileName,
  };
}

function toDataUrl(
  logoData: Uint8Array | null,
  logoMimeType: string | null,
): string | null {
  if (!logoData || !logoMimeType) return null;
  return `data:${logoMimeType};base64,${Buffer.from(logoData).toString("base64")}`;
}

export async function getPdfHeader(
  ctx: TenantContext,
): Promise<SerializedPdfHeader | null> {
  const row = await scoped(ctx).pdfHeader.findUnique({
    where: { tenantId: ctx.tenantId },
  });
  if (!row) return null;
  return {
    id: row.id,
    labName: row.labName,
    address: row.address,
    phone: row.phone,
    legalCaptions: row.legalCaptions,
    responsibleName: row.responsibleName,
    responsibleLicense: row.responsibleLicense,
    hasLogo: row.logoData !== null,
    logoSrc: toDataUrl(row.logoData, row.logoMimeType),
    logoFileName: row.logoFileName,
    isConfigured: true,
  };
}

/** 0 or 1 for the caller's tenant (hub "Plantilla PDF" card count). */
export async function countPdfHeaders(ctx: TenantContext): Promise<number> {
  return scoped(ctx).pdfHeader.count();
}
