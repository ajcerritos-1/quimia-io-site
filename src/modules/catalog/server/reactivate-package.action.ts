/**
 * Reactivate Package (Story 2.5, slice 2/2). Mirror of `deactivatePackage`:
 * flips `isActive` back to `true` and writes `PACKAGE_REACTIVATED` atomically.
 * Reactivating an already-active Package is a NO-OP (no mutation, no audit).
 * A cross-tenant id is hidden by RLS and maps to 404.
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import { packageIdSchema, type PackageIdInput } from "../package-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function reactivatePackage(
  input: PackageIdInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = packageIdSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del paquete inválidos.", {
      status: 400,
      details: z.flattenError(parsed.error),
    });
  }
  const data = parsed.data;

  return requireCatalogAdmin(
    request,
    async (actor) =>
      transaction({ tenantId: actor.tenantId, role: actor.role }, async (tx) => {
        const existing = await tx.package.findUnique({ where: { id: data.id } });
        if (!existing) {
          throw new AppError("NOT_FOUND", "Paquete no encontrado.", {
            status: 404,
          });
        }
        if (existing.isActive) return { id: data.id };

        await tx.package.update({
          where: { id: data.id },
          data: { isActive: true },
        });

        await writeAuditLog(tx, {
          tenantId: actor.tenantId,
          entity: "Package",
          entityId: data.id,
          action: "PACKAGE_REACTIVATED",
          before: { isActive: false },
          after: { isActive: true },
          actorUserId: actor.userId,
        });

        return { id: data.id };
      }),
    {
      entity: "Package",
      attemptedAction: "PACKAGE_REACTIVATE",
      entityId: data.id,
    },
  );
}
