/**
 * Update Study (Story 2.2, change 2/2 — Phase 3). One `transaction()` call
 * reads the current row (RLS hides another tenant's id → `null` → 404),
 * replaces the `StudyContainer` links atomically (the join has no timestamps
 * or identity, so delete + recreate is safe), updates the scalars, and writes
 * the `STUDY_UPDATED` audit entry with `before`/`after` snapshots including
 * sorted `containerIds` (AD-4/AD-10).
 *
 * P2002 → 409 `CODE_IN_USE`; P2003 → 400 `VALIDATION_ERROR` (tampered
 * cross-tenant catalog/container id rejected by the composite FKs).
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
import { studyUpdateSchema, type UpdateStudyInput } from "../study-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function updateStudy(
  input: UpdateStudyInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = studyUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del estudio inválidos.", {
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
            const existing = await tx.study.findUnique({
              where: { id: data.id },
            });
            if (!existing) {
              throw new AppError("NOT_FOUND", "Estudio no encontrado.", {
                status: 404,
              });
            }

            const existingLinks = await tx.studyContainer.findMany({
              where: { studyId: data.id, tenantId: actor.tenantId },
              select: { containerId: true },
            });
            const beforeContainerIds = existingLinks
              .map((link) => link.containerId)
              .sort();
            const afterContainerIds = [...new Set(data.containerIds)].sort();

            await tx.studyContainer.deleteMany({
              where: { studyId: data.id, tenantId: actor.tenantId },
            });
            await tx.studyContainer.createMany({
              data: afterContainerIds.map((containerId) => ({
                tenantId: actor.tenantId,
                studyId: data.id,
                containerId,
              })),
            });

            const updated = await tx.study.update({
              where: { id: data.id },
              data: {
                code: data.code,
                name: data.name,
                area: data.area,
                sampleTypeId: data.sampleTypeId,
                methodId: data.methodId,
                techniqueId: data.techniqueId,
                equipmentId: data.equipmentId,
                patientConditions: data.patientConditions ?? null,
                processDays: data.processDays,
                price: data.price,
                tax: data.tax,
                printMethod: data.printMethod,
                printTechnique: data.printTechnique,
                printEquipment: data.printEquipment,
                printSample: data.printSample,
              },
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Study",
              entityId: data.id,
              action: "STUDY_UPDATED",
              before: {
                code: existing.code,
                name: existing.name,
                area: existing.area,
                sampleTypeId: existing.sampleTypeId,
                methodId: existing.methodId,
                techniqueId: existing.techniqueId,
                equipmentId: existing.equipmentId,
                patientConditions: existing.patientConditions,
                processDays: existing.processDays,
                price: existing.price.toFixed(2),
                tax: existing.tax,
                printMethod: existing.printMethod,
                printTechnique: existing.printTechnique,
                printEquipment: existing.printEquipment,
                printSample: existing.printSample,
                containerIds: beforeContainerIds,
              },
              after: {
                code: updated.code,
                name: updated.name,
                area: updated.area,
                sampleTypeId: updated.sampleTypeId,
                methodId: updated.methodId,
                techniqueId: updated.techniqueId,
                equipmentId: updated.equipmentId,
                patientConditions: updated.patientConditions,
                processDays: updated.processDays,
                price: updated.price.toFixed(2),
                tax: updated.tax,
                printMethod: updated.printMethod,
                printTechnique: updated.printTechnique,
                printEquipment: updated.printEquipment,
                printSample: updated.printSample,
                containerIds: afterContainerIds,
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
            "Ya existe un estudio con este código.",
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
      entity: "Study",
      attemptedAction: "STUDY_UPDATE",
      entityId: data.id,
    },
  );
}
