/**
 * Save the results PDF header (Story 2.6, slice 2/2 — FR-11). Validates the
 * text fields and (when a file is supplied) the logo bytes by magic-byte sniff
 * and 512 KB cap, then runs one `transaction()` through the tenant-scoped
 * wrapper (AD-2/AD-3): creates the tenant's single `PdfHeader` row on first
 * save (`PDF_HEADER_CREATED`, `before: null`) or updates it
 * (`PDF_HEADER_UPDATED`, before/after) while writing the audit entry with
 * `writeAuditLog` in the same transaction (AD-4/AD-10). Snapshots never include
 * the binary logo bytes — only `hasLogo`/`logoMimeType`/`logoFileName`.
 *
 * Logo semantics on update: a supplied file replaces the stored logo; otherwise
 * `removeLogo` clears the logo columns; otherwise the existing logo is kept.
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import {
  pdfHeaderFieldsSchema,
  type PdfHeaderFieldsInput,
} from "../pdf-header-schemas";
import { validateLogoBytes } from "../pdf-header-logo";
import { requirePdfHeaderAdmin } from "./require-pdf-header-admin";
import { toPdfHeaderSnapshot } from "./pdf-header-queries";

export interface SavePdfHeaderInput extends PdfHeaderFieldsInput {
  logo?: { data: Uint8Array; fileName?: string | null } | null;
  removeLogo?: boolean;
}

const EMPTY_LOGO = {
  logoData: null,
  logoMimeType: null,
  logoFileName: null,
} as const;

export async function savePdfHeader(
  input: SavePdfHeaderInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = pdfHeaderFieldsSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del encabezado inválidos.", {
      status: 400,
      details: z.flattenError(parsed.error),
    });
  }
  const data = parsed.data;

  let newLogo: {
    logoData: Uint8Array<ArrayBuffer>;
    logoMimeType: string;
    logoFileName: string;
  } | null = null;
  if (input.logo) {
    const check = validateLogoBytes(input.logo.data);
    if (!check.ok) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Datos del encabezado inválidos.",
        {
          status: 400,
          details: {
            formErrors: [],
            fieldErrors: { logo: [check.message] },
          },
        },
      );
    }
    newLogo = {
      // Copy into a fresh ArrayBuffer-backed view: Prisma's Bytes input type
      // requires Uint8Array<ArrayBuffer>, while callers may pass Buffer or
      // other ArrayBufferLike-backed views.
      logoData: new Uint8Array(input.logo.data),
      logoMimeType: check.mimeType,
      logoFileName: input.logo.fileName?.trim() || "logo",
    };
  }

  const scalars = {
    labName: data.labName,
    address: data.address,
    phone: data.phone,
    legalCaptions: data.legalCaptions,
    responsibleName: data.responsibleName,
    responsibleLicense: data.responsibleLicense,
  };

  return requirePdfHeaderAdmin(
    request,
    async (actor) =>
      transaction(
        { tenantId: actor.tenantId, role: actor.role },
        async (tx) => {
          const existing = await tx.pdfHeader.findUnique({
            where: { tenantId: actor.tenantId },
          });
          const logoColumns = newLogo
            ? newLogo
            : input.removeLogo
              ? EMPTY_LOGO
              : existing
                ? {
                    logoData: existing.logoData,
                    logoMimeType: existing.logoMimeType,
                    logoFileName: existing.logoFileName,
                  }
                : EMPTY_LOGO;

          if (existing) {
            const updated = await tx.pdfHeader.update({
              where: { id: existing.id },
              data: { ...scalars, ...logoColumns },
            });
            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "PdfHeader",
              entityId: updated.id,
              action: "PDF_HEADER_UPDATED",
              before: toPdfHeaderSnapshot(existing),
              after: toPdfHeaderSnapshot(updated),
              actorUserId: actor.userId,
            });
            return { id: updated.id };
          }

          const created = await tx.pdfHeader.create({
            data: {
              tenantId: actor.tenantId,
              ...scalars,
              ...logoColumns,
            },
          });
          await writeAuditLog(tx, {
            tenantId: actor.tenantId,
            entity: "PdfHeader",
            entityId: created.id,
            action: "PDF_HEADER_CREATED",
            before: null,
            after: toPdfHeaderSnapshot(created),
            actorUserId: actor.userId,
          });
          return { id: created.id };
        },
      ),
    { attemptedAction: "PDF_HEADER_SAVE" },
  );
}
