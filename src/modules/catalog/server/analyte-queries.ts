/**
 * Typed Analyte reads (Story 2.3, change 2/2 — Phase 3). Every function takes a
 * `TenantContext` and runs through `scoped()` (AD-2/AD-3), so a request scoped
 * to tenant A can never see tenant B's rows (RLS enforces it in Postgres).
 *
 * Analyte rows contain only string/number/boolean columns (no Decimal), so
 * they serialize directly across the Server → Client boundary.
 */
import "server-only";
import { scoped, type TenantContext } from "../../../shared/db";
import type { AnalyteTypeValue } from "../analyte-schemas";

// Type alias (not an interface) so the snapshot is structurally assignable to
// Prisma's `InputJsonObject` for `writeAuditLog`'s `before`/`after` JSON.
export type AnalyteSnapshot = {
  code: string;
  name: string;
  description: string | null;
  type: AnalyteTypeValue;
  unit: string | null;
  decimals: number;
  defaultValue: string | null;
  formula: string | null;
  isActive: boolean;
};

export type SerializedAnalyteRow = AnalyteSnapshot & {
  id: string;
};

/** Explicit, field-ordered snapshot shared by the list query and audit logs. */
export function toAnalyteSnapshot(row: AnalyteSnapshot): AnalyteSnapshot {
  return {
    code: row.code,
    name: row.name,
    description: row.description,
    type: row.type,
    unit: row.unit,
    decimals: row.decimals,
    defaultValue: row.defaultValue,
    formula: row.formula,
    isActive: row.isActive,
  };
}

export async function listAnalyteRows(
  ctx: TenantContext,
): Promise<SerializedAnalyteRow[]> {
  const rows = await scoped(ctx).analyte.findMany({
    orderBy: { name: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    ...toAnalyteSnapshot(row),
  }));
}

export async function countActiveAnalytes(ctx: TenantContext): Promise<number> {
  return scoped(ctx).analyte.count({ where: { isActive: true } });
}
