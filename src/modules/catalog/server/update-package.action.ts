/**
 * Update Package (Story 2.5, slice 2/2). One `transaction()` call reads the
 * current row (RLS hides another tenant's id → `null` → 404), replaces the
 * `PackageStudy` links atomically (the join has no identity/timestamps, so
 * delete + recreate is safe), updates the scalars, and writes the
 * `PACKAGE_UPDATED` audit entry with `before`/`after` snapshots including
 * sorted `studyIds` (AD-4/AD-10).
 *
 * P2002 → 409 `CODE_IN_USE`; P2003 → 400 `VALIDATION_ERROR` (a tampered
 * cross-tenant study id rejected by the composite FK rolls back the link
 * replacement and scalar update too).
 */
import "server-only";
import { z } from "zod";
import {
  transaction,
  writeAuditLog,
  isUniqueConstraintViolation,
  isForeignKeyConstraintViolation,
} from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import { packageUpdateSchema, type UpdatePackageInput } from "../package-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function updatePackage(
  input: UpdatePackageInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = packageUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del paquete inválidos.", {
      status: 400,
      details: z.flattenError(parsed.error),
    });
  }
  const data = parsed.data;

  return requireCatalogAdmin(
    request,
    async (actor) => {
      try {
        return await transaction(
          { tenantId: actor.tenantId, role: actor.role },
          async (tx) => {
            const existing = await tx.package.findUnique({
              where: { id: data.id },
            });
            if (!existing) {
              throw new AppError("NOT_FOUND", "Paquete no encontrado.", {
                status: 404,
              });
            }

            const existingLinks = await tx.packageStudy.findMany({
              where: { packageId: data.id, tenantId: actor.tenantId },
              select: { studyId: true },
            });
            const beforeStudyIds = existingLinks
              .map((link) => link.studyId)
              .sort();
            const afterStudyIds = [...new Set(data.studyIds)].sort();

            await tx.packageStudy.deleteMany({
              where: { packageId: data.id, tenantId: actor.tenantId },
            });
            await tx.packageStudy.createMany({
              data: afterStudyIds.map((studyId) => ({
                tenantId: actor.tenantId,
                packageId: data.id,
                studyId,
              })),
            });

            const updated = await tx.package.update({
              where: { id: data.id },
              data: {
                code: data.code,
                name: data.name,
                patientConditions: data.patientConditions ?? null,
                processDays: data.processDays,
                price: data.price,
              },
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Package",
              entityId: data.id,
              action: "PACKAGE_UPDATED",
              before: {
                code: existing.code,
                name: existing.name,
                patientConditions: existing.patientConditions,
                processDays: existing.processDays,
                price: existing.price.toFixed(2),
                studyIds: beforeStudyIds,
              },
              after: {
                code: updated.code,
                name: updated.name,
                patientConditions: updated.patientConditions,
                processDays: updated.processDays,
                price: updated.price.toFixed(2),
                studyIds: afterStudyIds,
              },
              actorUserId: actor.userId,
            });

            return { id: data.id };
          },
        );
      } catch (error) {
        if (isUniqueConstraintViolation(error)) {
          throw new AppError(
            "CODE_IN_USE",
            "Ya existe un paquete con este código.",
            { status: 409, cause: error },
          );
        }
        if (isForeignKeyConstraintViolation(error)) {
          throw new AppError(
            "VALIDATION_ERROR",
            "La referencia seleccionada no es válida.",
            { status: 400, cause: error },
          );
        }
        throw error;
      }
    },
    {
      entity: "Package",
      attemptedAction: "PACKAGE_UPDATE",
      entityId: data.id,
    },
  );
}
