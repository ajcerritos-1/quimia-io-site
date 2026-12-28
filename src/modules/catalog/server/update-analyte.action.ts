/**
 * Update Analyte (Story 2.3, change 2/2 — Phase 3). One `transaction()` call
 * reads the current row (RLS hides another tenant's id → `null` → 404),
 * revalidates the formula when the resulting type is `CALCULATION` (syntax,
 * self-reference against the NEW code, referenced codes exist in the tenant,
 * excluding the row itself), updates the scalars, and writes the
 * `ANALYTE_UPDATED` audit entry with `before`/`after` snapshots (AD-4/AD-10).
 *
 * Switching away from `CALCULATION` writes `formula = null` (Zod rejects a
 * formula on any non-calculated type). Duplicate `(tenantId, code)` → P2002 →
 * 409 `CODE_IN_USE`.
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
import { analyteUpdateSchema, type UpdateAnalyteInput } from "../analyte-schemas";
import { toAnalyteSnapshot } from "./analyte-queries";
import { assertValidCalculatedFormula } from "./analyte-formula-guard";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function updateAnalyte(
  input: UpdateAnalyteInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("VALIDATION_ERROR", "Datos del analito inválidos.", {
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
            const existing = await tx.analyte.findUnique({
              where: { id: data.id },
            });
            if (!existing) {
              throw new AppError("NOT_FOUND", "Analito no encontrado.", {
                status: 404,
              });
            }

            if (existing.type === "REFERENCED" && data.type !== "REFERENCED") {
              const rangeCount = await tx.analyteRef.count({
                where: { analyteId: data.id },
              });
              if (rangeCount > 0) {
                throw new AppError(
                  "ANALYTE_HAS_RANGES",
                  "No puedes cambiar el tipo de un analito que tiene rangos de referencia.",
                  { status: 409 },
                );
              }
            }

            if (data.type === "CALCULATION") {
              await assertValidCalculatedFormula({
                formula: data.formula,
                code: data.code,
                excludeId: data.id,
                findExistingCodes: async (codes, excludeId) => {
                  const refs = await tx.analyte.findMany({
                    where: {
                      code: { in: codes },
                      ...(excludeId ? { id: { not: excludeId } } : {}),
                    },
                    select: { code: true },
                  });
                  return refs.map((ref) => ref.code);
                },
              });
            }

            const updated = await tx.analyte.update({
              where: { id: data.id },
              data: {
                code: data.code,
                name: data.name,
                description: data.description,
                type: data.type,
                unit: data.unit,
                decimals: data.decimals,
                defaultValue: data.defaultValue,
                formula: data.formula,
              },
            });

            await writeAuditLog(tx, {
              tenantId: actor.tenantId,
              entity: "Analyte",
              entityId: data.id,
              action: "ANALYTE_UPDATED",
              before: toAnalyteSnapshot(existing),
              after: toAnalyteSnapshot(updated),
              actorUserId: actor.userId,
            });

            return { id: data.id };
          },
        );
      } catch (error) {
        if (isUniqueConstraintViolation(error)) {
          throw new AppError(
            "CODE_IN_USE",
            "Ya existe un analito con este código.",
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
      entity: "Analyte",
      attemptedAction: "ANALYTE_UPDATE",
      entityId: data.id,
    },
  );
}
