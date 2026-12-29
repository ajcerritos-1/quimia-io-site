/**
 * Create Package (Story 2.5, slice 2/2). One `transaction()` call creates the
 * Package row, its deduplicated/sorted `PackageStudy` links, and the
 * `PACKAGE_CREATED` audit entry atomically (AD-4/AD-10) through the
 * tenant-scoped wrapper (AD-2/AD-3).
 *
 * The audit `after` snapshot carries `price` as a fixed-2 string and the
 * sorted `studyIds`. A duplicate `(tenantId, code)` surfaces as P2002 → 409
 * `CODE_IN_USE`; a tampered cross-tenant study id is rejected by the shipped
 * composite FK as P2003 → 400 `VALIDATION_ERROR` (never a raw Prisma error /
 * 500).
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
import { packageCreateSchema, type CreatePackageInput } from "../package-schemas";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function createPackage(
  input: CreatePackageInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = packageCreateSchema.safeParse(input);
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
            const row = await tx.package.create({
              data: {
                tenantId: actor.tenantId,
                code: data.code,
                name: data.name,
                patientConditions: data.patientConditions ?? null,
                processDays: data.processDays,
                price: data.price,
              },
            });

            const studyIds = [...new Set(data.studyIds)].sort();
            await tx.packageStudy.createMany({
              data: studyIds.map((studyId) => ({
                tenantId: actor.tenantId,
                packageId: row.id,
                studyId,
              })),
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Package",
              entityId: row.id,
              action: "PACKAGE_CREATED",
              before: null,
              after: {
                code: row.code,
                name: row.name,
                patientConditions: row.patientConditions,
                processDays: row.processDays,
                price: row.price.toFixed(2),
                studyIds,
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
    { entity: "Package", attemptedAction: "PACKAGE_CREATE" },
  );
}
