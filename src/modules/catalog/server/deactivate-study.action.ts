/**
 * Deactivate Study (Story 2.2, change 2/2 — Phase 4). Flips `isActive` to
 * `false` — never a hard delete — and writes the `STUDY_DEACTIVATED`
 * `AuditLog` entry atomically in the same `transaction()` (AD-4/AD-10).
 * Deactivating an already-inactive Study is a NO-OP: it returns `{ id }` and
 * skips BOTH the mutation and the audit write (spec: "no change occurs and no
 * audit entry is written"). A cross-tenant id is hidden by RLS, so
 * `findUnique` returns `null` and the action maps it to 404.
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import { studyIdSchema, type StudyIdInput } from "../study-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function deactivateStudy(
  input: StudyIdInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = studyIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del estudio inválidos.", {
      status: 400,
      details: z.flattenError(parsed.error),
    });
  }
  const data = parsed.data;

  return requireCatalogAdmin(
    request,
    async (actor) =>
      transaction({ tenantId: actor.tenantId, role: actor.role }, async (tx) => {
        const existing = await tx.study.findUnique({ where: { id: data.id } });
        if (!existing) {
          throw new AppError("NOT_FOUND", "Estudio no encontrado.", {
            status: 404,
          });
        }
        if (!existing.isActive) return { id: data.id };

        await tx.study.update({
          where: { id: data.id },
          data: { isActive: false },
        });

        await writeAuditLog(tx, {
          tenantId: actor.tenantId,
          entity: "Study",
          entityId: data.id,
          action: "STUDY_DEACTIVATED",
          before: { isActive: true },
          after: { isActive: false },
          actorUserId: actor.userId,
        });

        return { id: data.id };
      }),
    {
      entity: "Study",
      attemptedAction: "STUDY_DEACTIVATE",
      entityId: data.id,
    },
  );
}
