/**
 * Reactivate Analyte (Story 2.3, change 2/2 — Phase 3). Mirror of
 * `deactivateAnalyte`: flips `isActive` back to `true` and writes the
 * `ANALYTE_REACTIVATED` `AuditLog` entry atomically in the same
 * `transaction()` (AD-4/AD-10). Reactivating an already-active Analyte is a
 * NO-OP: it returns `{ id }` and skips BOTH the mutation and the audit write.
 * A cross-tenant id is hidden by RLS, so `findUnique` returns `null` and the
 * action maps it to 404.
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import { analyteIdSchema, type AnalyteIdInput } from "../analyte-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function reactivateAnalyte(
  input: AnalyteIdInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del analito inválidos.", {
      status: 400,
      details: z.flattenError(parsed.error),
    });
  }
  const data = parsed.data;

  return requireCatalogAdmin(
    request,
    async (actor) =>
      transaction({ tenantId: actor.tenantId, role: actor.role }, async (tx) => {
        const existing = await tx.analyte.findUnique({ where: { id: data.id } });
        if (!existing) {
          throw new AppError("NOT_FOUND", "Analito no encontrado.", {
            status: 404,
          });
        }
        if (existing.isActive) return { id: data.id };

        await tx.analyte.update({
          where: { id: data.id },
          data: { isActive: true },
        });

        await writeAuditLog(tx, {
          tenantId: actor.tenantId,
          entity: "Analyte",
          entityId: data.id,
          action: "ANALYTE_REACTIVATED",
          before: { isActive: false },
          after: { isActive: true },
          actorUserId: actor.userId,
        });

        return { id: data.id };
      }),
    {
      entity: "Analyte",
      attemptedAction: "ANALYTE_REACTIVATE",
      entityId: data.id,
    },
  );
}
