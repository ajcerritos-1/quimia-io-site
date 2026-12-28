/**
 * Create Analyte (Story 2.3, change 2/2 — Phase 3). One `transaction()` call
 * validates a calculated analyte's formula against existing tenant codes,
 * creates the Analyte row, and writes the `ANALYTE_CREATED` audit entry
 * atomically (AD-4/AD-10) through the tenant-scoped wrapper (AD-2/AD-3).
 *
 * A duplicate `(tenantId, code)` surfaces as P2002 → 409 `CODE_IN_USE`. The
 * audit `after` snapshot carries every field in a fixed order.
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
import { analyteCreateSchema, type CreateAnalyteInput } from "../analyte-schemas";
import { toAnalyteSnapshot } from "./analyte-queries";
import { assertValidCalculatedFormula } from "./analyte-formula-guard";
import { requireCatalogAdmin } from "./require-catalog-admin";

export async function createAnalyte(
  input: CreateAnalyteInput,
  request: CurrentActorRequest,
): Promise<{ id: string }> {
  const parsed = analyteCreateSchema.safeParse(input);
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
            if (data.type === "CALCULATION") {
              await assertValidCalculatedFormula({
                formula: data.formula,
                code: data.code,
                findExistingCodes: async (codes) => {
                  const refs = await tx.analyte.findMany({
                    where: { code: { in: codes } },
                    select: { code: true },
                  });
                  return refs.map((ref) => ref.code);
                },
              });
            }

            const row = await tx.analyte.create({
              data: {
                tenantId: actor.tenantId,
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
              entityId: row.id,
              action: "ANALYTE_CREATED",
              before: null,
              after: toAnalyteSnapshot(row),
              actorUserId: actor.userId,
            });

            return { id: row.id };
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
    { entity: "Analyte", attemptedAction: "ANALYTE_CREATE" },
  );
}
