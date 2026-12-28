/**
 * Create AnalyteRef (Story 2.4, slice 2/2 — Phase 3). One `transaction()` call
 * validates the target Analytic is `REFERENCED`, rejects an overlapping range
 * for a compatible sex scope (day-normalized inclusive intervals via slice 1
 * `rangesOverlap`), creates the range, and writes the `ANALYTE_RANGE_CREATED`
 * audit entry with `before: null` / `after` snapshot atomically (AD-4/AD-10)
 * through the tenant-scoped wrapper (AD-2/AD-3).
 *
 * `entity` is "Analyte" and `entityId` is the parent analyte id so querying
 * `audit_log` by the existing index yields analyte + range history together
 * (FR-10); the range id lives inside the snapshots.
 */
import "server-only";
import { z } from "zod";
import {
  transaction,
  writeAuditLog,
  isForeignKeyConstraintViolation,
} from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import {
  analyteRangeCreateSchema,
  type CreateAnalyteRangeInput,
} from "../analyte-range-schemas";
import { rangesOverlap } from "../analyte-range-utils";
import { toAnalyteRangeSnapshot } from "./analyte-range-queries";
import { requireCatalogAdmin } from "./require-catalog-admin";

const NOT_REFERENCED_MESSAGE =
  "Solo los analitos referenciados pueden tener rangos de referencia.";

export async function createAnalyteRange(
  input: CreateAnalyteRangeInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteRangeCreateSchema.safeParse(input);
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
      try {
        return await transaction(
          { tenantId: actor.tenantId, role: actor.role },
          async (tx) => {
            const analyte = await tx.analyte.findUnique({
              where: { id: data.analyteId },
            });
            if (!analyte) {
              throw new AppError("NOT_FOUND", "Analito no encontrado.", {
                status: 404,
              });
            }
            if (analyte.type !== "REFERENCED") {
              throw new AppError(
                "VALIDATION_ERROR",
                NOT_REFERENCED_MESSAGE,
                {
                  status: 400,
                  details: {
                    formErrors: [],
                    fieldErrors: { analyteId: [NOT_REFERENCED_MESSAGE] },
                  },
                },
              );
            }

            const existing = await tx.analyteRef.findMany({
              where: { analyteId: data.analyteId },
            });
            if (existing.some((row) => rangesOverlap(row, data))) {
              throw new AppError(
                "RANGE_OVERLAP",
                "Ya existe un rango de referencia traslapado para este analito y sexo.",
                { status: 409 },
              );
            }

            const row = await tx.analyteRef.create({
              data: {
                tenantId: actor.tenantId,
                analyteId: data.analyteId,
                ageMin: data.ageMin,
                ageMax: data.ageMax,
                ageUnit: data.ageUnit,
                sex: data.sex,
                vrLow: data.vrLow,
                vrHigh: data.vrHigh,
              },
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Analyte",
              entityId: data.analyteId,
              action: "ANALYTE_RANGE_CREATED",
              before: null,
              after: toAnalyteRangeSnapshot(row),
              actorUserId: actor.userId,
            });

            return { id: row.id };
          },
        );
      } catch (error) {
        if (isForeignKeyConstraintViolation(error)) {
          throw new AppError("NOT_FOUND", "Analito no encontrado.", {
            status: 404,
            cause: error,
          });
        }
        throw error;
      }
    },
    {
      entity: "Analyte",
      attemptedAction: "ANALYTE_RANGE_CREATE",
      entityId: data.analyteId,
    },
  );
}
