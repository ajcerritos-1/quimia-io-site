/**
 * Create Study (Story 2.2, change 2/2 — Phase 3). One `transaction()` call
 * creates the Study row, its deduplicated `StudyContainer` links, and the
 * `STUDY_CREATED` audit entry atomically (AD-4/AD-10) through the
 * tenant-scoped wrapper (AD-2/AD-3).
 *
 * The audit `after` snapshot carries `price` as a fixed-2 string and the
 * sorted `containerIds` (design "Data Flow"). A duplicate `(tenantId, code)`
 * surfaces as P2002 → 409 `CODE_IN_USE`; a tampered cross-tenant catalog or
 * container id is rejected by the shipped composite FKs as P2003 → 400
 * `VALIDATION_ERROR` (never a raw Prisma error / 500).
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
import { studyCreateSchema, type CreateStudyInput } from "../study-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function createStudy(
  input: CreateStudyInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = studyCreateSchema.safeParse(input);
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
            const row = await tx.study.create({
              data: {
                tenantId: actor.tenantId,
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

            const containerIds = [...new Set(data.containerIds)].sort();
            await tx.studyContainer.createMany({
              data: containerIds.map((containerId) => ({
                tenantId: actor.tenantId,
                studyId: row.id,
                containerId,
              })),
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Study",
              entityId: row.id,
              action: "STUDY_CREATED",
              before: null,
              after: {
                code: row.code,
                name: row.name,
                area: row.area,
                sampleTypeId: row.sampleTypeId,
                methodId: row.methodId,
                techniqueId: row.techniqueId,
                equipmentId: row.equipmentId,
                patientConditions: row.patientConditions,
                processDays: row.processDays,
                price: row.price.toFixed(2),
                tax: row.tax,
                printMethod: row.printMethod,
                printTechnique: row.printTechnique,
                printEquipment: row.printEquipment,
                printSample: row.printSample,
                containerIds,
              },
              actorUserId: actor.userId,
            });

            return { id: row.id };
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
    { entity: "Study", attemptedAction: "STUDY_CREATE" },
  );
}
