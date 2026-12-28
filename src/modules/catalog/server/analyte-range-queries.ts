/**
 * Tenant-scoped reference-range reads (Story 2.4, slices 1/2 and 2/2 — FR-7).
 * Every function takes a `TenantContext` and runs through `scoped()` (AD-2/AD-3),
 * so a request scoped to tenant A can never see tenant B's ranges (RLS
 * enforces it in Postgres).
 *
 * Rows are serialized with decimal strings (`vrLow`/`vrHigh`) because Prisma
 * `Decimal` instances cannot cross the Server -> Client boundary; the same
 * serialized shape (and `toAnalyteRangeSnapshot`) is used by the inline
 * editor, audit snapshots, and results capture (Epic 7).
 */
import "server-only";
import { scoped, type TenantContext } from "../../../shared/db";
import {
  compareRangesByAgeAndSex,
  formatDecimalString,
  matchesRange,
  type AgeUnitValue,
  type SexValue,
} from "../analyte-range-utils";
import type { AnalyteRangeRow } from "../analyte-range-schemas";

// Type alias (not an interface) so the snapshot is structurally assignable to
// Prisma's `InputJsonObject` for `writeAuditLog`'s `before`/`after` JSON.
export type AnalyteRangeSnapshot = AnalyteRangeRow;
export type SerializedAnalyteRangeRow = AnalyteRangeRow;

export interface RangeRowLike {
  id: string;
  analyteId: string;
  ageMin: number;
  ageMax: number;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
  vrLow: string | { toFixed(fractionDigits: number): string };
  vrHigh: string | { toFixed(fractionDigits: number): string };
}

/**
 * Explicit, field-ordered snapshot shared by the range queries, audit logs,
 * and mutation responses. Decimal VR values become normalized strings.
 */
export function toAnalyteRangeSnapshot(
  row: RangeRowLike,
): AnalyteRangeSnapshot {
  return {
    id: row.id,
    analyteId: row.analyteId,
    ageMin: row.ageMin,
    ageMax: row.ageMax,
    ageUnit: row.ageUnit,
    sex: row.sex,
    vrLow: formatDecimalString(row.vrLow),
    vrHigh: formatDecimalString(row.vrHigh),
  };
}

/**
 * All ranges for one analyte in the actor's tenant, ordered deterministically
 * by normalized age start ascending, normalized age end ascending, then sex
 * (both/null first, then M, then F).
 */
export async function listAnalyteRanges(
  ctx: TenantContext,
  analyteId: string,
): Promise<SerializedAnalyteRangeRow[]> {
  const rows = await scoped(ctx).analyteRef.findMany({
    where: { analyteId },
  });
  return rows
    .map((row) => toAnalyteRangeSnapshot(row))
    .sort(compareRangesByAgeAndSex);
}

/**
 * All ranges in the actor's tenant across every analyte, sorted
 * deterministically by analyte id, then normalized age start, normalized age
 * end, then sex (both/null first, then M, then F), with the range id as the
 * final tie-breaker. One scoped read — the page groups them by analyte.
 */
export async function listAnalyteRangeRows(
  ctx: TenantContext,
): Promise<SerializedAnalyteRangeRow[]> {
  const rows = await scoped(ctx).analyteRef.findMany();
  return rows
    .map((row) => toAnalyteRangeSnapshot(row))
    .sort(
      (a, b) =>
        a.analyteId.localeCompare(b.analyteId) ||
        compareRangesByAgeAndSex(a, b) ||
        a.id.localeCompare(b.id),
    );
}

export interface ResolveAnalyteRangeInput {
  analyteId: string;
  age: number;
  ageUnit: AgeUnitValue;
  sex: SexValue;
}

/**
 * Resolves the single reference range matching a patient's age + sex (FR-7).
 * Bounds are inclusive and normalized to days; a `null` range sex applies to
 * both sexes. A sex-specific match takes precedence over a `null`-sex match if
 * overlapping data exists (admin actions prevent overlaps, but direct/legacy
 * data may still overlap). Returns `null` when nothing matches or the analyte
 * is not visible in the actor's tenant.
 */
export async function resolveAnalyteRange(
  ctx: TenantContext,
  input: ResolveAnalyteRangeInput,
): Promise<SerializedAnalyteRangeRow | null> {
  const rows = await scoped(ctx).analyteRef.findMany({
    where: { analyteId: input.analyteId },
  });
  const matches = rows.filter((row) =>
    matchesRange(row, {
      age: input.age,
      ageUnit: input.ageUnit,
      sex: input.sex,
    }),
  );
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    const aSpecific = a.sex === null ? 1 : 0;
    const bSpecific = b.sex === null ? 1 : 0;
    if (aSpecific !== bSpecific) return aSpecific - bSpecific;
    return compareRangesByAgeAndSex(a, b);
  });
  return toAnalyteRangeSnapshot(matches[0]);
}
