/**
 * Delete AnalyteRef (Story 2.4, slice 2/2 — Phase 3). One `transaction()` call
 * reads the current range (RLS hides another tenant's id → `null` → 404),
 * removes the row, and writes `ANALYTE_RANGE_DELETED` with the removed
 * snapshot in `before` and `after: null` atomically (AD-4/AD-10) through the
 * tenant-scoped wrapper (AD-2/AD-3). `entity` is "Analyte" and `entityId` is
 * the parent analyte id (FR-10). Deleting an existing range works regardless
 * of the parent's current type (design D).
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import { analyteRangeIdSchema } from "../analyte-range-schemas";
import { toAnalyteRangeSnapshot } from "./analyte-range-queries";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function deleteAnalyteRange(
  input: { id: string },
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteRangeIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Datos del rango de referencia inválidos.",
      {
        status: 400,
        details: z.flattenError(parsed.error),
      },
    );
  }
  const data = parsed.data;

  return requireCatalogAdmin(
    request,
    async (actor) => {
      return transaction(
        { tenantId: actor.tenantId, role: actor.role },
        async (tx) => {
          const existing = await tx.analyteRef.findUnique({
            where: { id: data.id },
          });
          if (!existing) {
            throw new AppError(
              "NOT_FOUND",
              "Rango de referencia no encontrado.",
              { status: 404 },
            );
          }

          await tx.analyteRef.delete({ where: { id: data.id } });

          await writeAuditLog(tx, {
            tenantId: actor.tenantId,
            entity: "Analyte",
            entityId: existing.analyteId,
            action: "ANALYTE_RANGE_DELETED",
            before: toAnalyteRangeSnapshot(existing),
            after: null,
            actorUserId: actor.userId,
          });

          return { id: existing.id };
        },
      );
    },
    {
      entity: "Analyte",
      attemptedAction: "ANALYTE_RANGE_DELETE",
      entityId: data.id,
    },
  );
}
