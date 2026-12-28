/**
 * Update AnalyteRef (Story 2.4, slice 2/2 — Phase 3). One `transaction()` call
 * reads the current range (RLS hides another tenant's id → `null` → 404),
 * loads its parent analyte and requires it to be `REFERENCED`, checks overlap
 * against the analyte's other ranges (excluding the range being edited, so
 * updating its own VR values never conflicts with itself), updates the row,
 * and writes `ANALYTE_RANGE_UPDATED` with `before`/`after` snapshots
 * atomically (AD-4/AD-10) through the tenant-scoped wrapper (AD-2/AD-3).
 *
 * `entity` is "Analyte" and `entityId` is the parent analyte id (FR-10); the
 * snapshot type covers both before and after values, including decimal
 * strings normalized via `formatDecimalString`.
 */
import "server-only";
import { z } from "zod";
import { transaction, writeAuditLog } from "../../../shared/db";
import { AppError } from "../../../shared/http/errors";
import type { CurrentActorRequest } from "../../auth/server/get-current-actor";
import {
  analyteRangeUpdateSchema,
  type UpdateAnalyteRangeInput,
} from "../analyte-range-schemas";
import { rangesOverlap } from "../analyte-range-utils";
import { toAnalyteRangeSnapshot } from "./analyte-range-queries";
import { requireCatalogAdmin } from "./require-catalog-admin";

const NOT_REFERENCED_MESSAGE =
  "Solo los analitos referenciados pueden tener rangos de referencia.";

export async function updateAnalyteRange(
  input: UpdateAnalyteRangeInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteRangeUpdateSchema.safeParse(input);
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

          const analyte = await tx.analyte.findUnique({
            where: { id: existing.analyteId },
          });
          if (!analyte) {
            throw new AppError("NOT_FOUND", "Analito no encontrado.", {
              status: 404,
            });
          }
          if (analyte.type !== "REFERENCED") {
            throw new AppError("VALIDATION_ERROR", NOT_REFERENCED_MESSAGE, {
              status: 400,
              details: {
                formErrors: [],
                fieldErrors: { analyteId: [NOT_REFERENCED_MESSAGE] },
              },
            });
          }

          const siblings = await tx.analyteRef.findMany({
            where: { analyteId: existing.analyteId },
          });
          if (
            siblings.some(
              (row) => row.id !== data.id && rangesOverlap(row, data),
            )
          ) {
            throw new AppError(
              "RANGE_OVERLAP",
              "Ya existe un rango de referencia traslapado para este analito y sexo.",
              { status: 409 },
            );
          }

          const updated = await tx.analyteRef.update({
            where: { id: data.id },
            data: {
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
            entityId: existing.analyteId,
            action: "ANALYTE_RANGE_UPDATED",
            before: toAnalyteRangeSnapshot(existing),
            after: toAnalyteRangeSnapshot(updated),
            actorUserId: actor.userId,
          });

          return { id: updated.id };
        },
      );
    },
    {
      entity: "Analyte",
      attemptedAction: "ANALYTE_RANGE_UPDATE",
      entityId: data.id,
    },
  );
}
