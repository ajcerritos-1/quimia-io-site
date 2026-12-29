/**
 * Typed Package reads (Story 2.5, slice 2/2). Every function takes a
 * `TenantContext` and runs through `scoped()` (AD-2/AD-3), so a request
 * scoped to tenant A can never see tenant B's rows (RLS enforces it in
 * Postgres).
 *
 * `price` crosses the client boundary as a string (`toFixed(2)`) — Prisma
 * Decimal is neither React-serializable nor a valid `InputJsonValue` (NFR-9).
 * Study options are active-only, name-ordered, and additionally retain the
 * Package's current studies when they are inactive so an edit does not
 * silently drop a deactivated selection. Mirrors `study-queries.ts`.
 */
import "server-only";
import { scoped, type TenantContext } from "../../../shared/db";

export interface SerializedPackageRow {
  id: string;
  code: string;
  name: string;
  patientConditions: string | null;
  processDays: number;
  /** Decimal serialized with `toFixed(2)`, e.g. "1234.50". */
  price: string;
  studies: { id: string; code: string; name: string }[];
  isActive: boolean;
}

export interface PackageFormOption {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface PackageFormOptions {
  studies: PackageFormOption[];
}

export interface PackageFormCurrentReferences {
  studyIds: string[];
}

type OptionWhere =
  | { isActive: true }
  | { OR: [{ isActive: true }, { id: { in: string[] } }] };

/** Active-only by default; when editing, also keep the current ids even if
 *  their Study row has since been deactivated. */
function activeOrCurrent(ids: string[] | null | undefined): OptionWhere {
  const list = ids ?? [];
  return list.length > 0
    ? { OR: [{ isActive: true }, { id: { in: list } }] }
    : { isActive: true };
}

function inactiveLabel(name: string, isActive: boolean): string {
  return isActive ? name : `${name} (inactivo)`;
}

export async function listPackageRows(
  ctx: TenantContext,
): Promise<SerializedPackageRow[]> {
  const rows = await scoped(ctx).package.findMany({
    orderBy: { name: "asc" },
    include: {
      studies: {
        include: {
          study: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    patientConditions: row.patientConditions,
    processDays: row.processDays,
    price: row.price.toFixed(2),
    studies: row.studies
      .map((link) => ({
        id: link.study.id,
        code: link.study.code,
        name: link.study.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    isActive: row.isActive,
  }));
}

export async function getPackageFormOptions(
  ctx: TenantContext,
  current?: PackageFormCurrentReferences,
): Promise<PackageFormOptions> {
  const studies = await scoped(ctx).study.findMany({
    where: activeOrCurrent(current?.studyIds),
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, isActive: true },
  });

  return {
    studies: studies.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
  };
}

export async function countActivePackages(ctx: TenantContext): Promise<number> {
  return scoped(ctx).package.count({ where: { isActive: true } });
}
