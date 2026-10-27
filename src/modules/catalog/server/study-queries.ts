/**
 * Typed Study reads (Story 2.2, change 2/2 — Phase 3). Every function takes a
 * `TenantContext` and runs through `scoped()` (AD-2/AD-3), so a request scoped
 * to tenant A can never see tenant B's rows (RLS enforces it in Postgres).
 *
 * `price` crosses the client boundary as a string (`toFixed(2)`) — Prisma
 * Decimal is neither React-serializable nor a valid `InputJsonValue` (NFR-9).
 * Form options are active-only, name-ordered, and additionally retain the
 * Study's current references when they are inactive so an edit does not
 * silently drop a deactivated selection.
 */
import "server-only";
import { scoped, type TenantContext } from "../../../shared/db";

export interface SerializedStudyRow {
  id: string;
  code: string;
  name: string;
  area: string;
  sampleType: { id: string; name: string };
  method: { id: string; name: string };
  technique: { id: string; name: string };
  equipment: { id: string; name: string } | null;
  patientConditions: string | null;
  processDays: number;
  /** Decimal serialized with `toFixed(2)`, e.g. "1234.50". */
  price: string;
  tax: boolean;
  printMethod: boolean;
  printTechnique: boolean;
  printEquipment: boolean;
  printSample: boolean;
  containers: { id: string; name: string; color: string | null }[];
  isActive: boolean;
}

export interface StudyFormOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface StudyContainerOption extends StudyFormOption {
  color: string | null;
}

export interface StudyFormOptions {
  sampleTypes: StudyFormOption[];
  methods: StudyFormOption[];
  techniques: StudyFormOption[];
  equipment: StudyFormOption[];
  containers: StudyContainerOption[];
}

export interface StudyFormCurrentReferences {
  sampleTypeId: string;
  methodId: string;
  techniqueId: string;
  equipmentId: string | null;
  containerIds: string[];
}

type OptionWhere = { isActive: true } | { OR: [{ isActive: true }, { id: { in: string[] } }] };

/** Active-only by default; when editing, also keep the current ids even if
 *  their catalog row has since been deactivated. */
function activeOrCurrent(ids: string | string[] | null | undefined): OptionWhere {
  const list = ids == null ? [] : Array.isArray(ids) ? ids : [ids];
  return list.length > 0
    ? { OR: [{ isActive: true }, { id: { in: list } }] }
    : { isActive: true };
}

function inactiveLabel(name: string, isActive: boolean): string {
  return isActive ? name : `${name} (inactivo)`;
}

export async function listStudyRows(
  ctx: TenantContext,
): Promise<SerializedStudyRow[]> {
  const rows = await scoped(ctx).study.findMany({
    orderBy: { name: "asc" },
    include: {
      sampleType: { select: { id: true, name: true } },
      method: { select: { id: true, name: true } },
      technique: { select: { id: true, name: true } },
      equipment: { select: { id: true, name: true } },
      containers: {
        include: {
          container: { select: { id: true, name: true, color: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    area: row.area,
    sampleType: row.sampleType,
    method: row.method,
    technique: row.technique,
    equipment: row.equipment,
    patientConditions: row.patientConditions,
    processDays: row.processDays,
    price: row.price.toFixed(2),
    tax: row.tax,
    printMethod: row.printMethod,
    printTechnique: row.printTechnique,
    printEquipment: row.printEquipment,
    printSample: row.printSample,
    containers: row.containers
      .map((link) => ({
        id: link.container.id,
        name: link.container.name,
        color: link.container.color,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    isActive: row.isActive,
  }));
}

export async function getStudyFormOptions(
  ctx: TenantContext,
  current?: StudyFormCurrentReferences,
): Promise<StudyFormOptions> {
  const [sampleTypes, methods, techniques, equipment, containers] =
    await Promise.all([
      scoped(ctx).sampleType.findMany({
        where: activeOrCurrent(current?.sampleTypeId),
        orderBy: { name: "asc" },
        select: { id: true, name: true, isActive: true },
      }),
      scoped(ctx).method.findMany({
        where: activeOrCurrent(current?.methodId),
        orderBy: { name: "asc" },
        select: { id: true, name: true, isActive: true },
      }),
      scoped(ctx).technique.findMany({
        where: activeOrCurrent(current?.techniqueId),
        orderBy: { name: "asc" },
        select: { id: true, name: true, isActive: true },
      }),
      scoped(ctx).equipment.findMany({
        where: activeOrCurrent(current?.equipmentId),
        orderBy: { name: "asc" },
        select: { id: true, name: true, isActive: true },
      }),
      scoped(ctx).container.findMany({
        where: activeOrCurrent(current?.containerIds),
        orderBy: { name: "asc" },
        select: { id: true, name: true, color: true, isActive: true },
      }),
    ]);

  return {
    sampleTypes: sampleTypes.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
    methods: methods.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
    techniques: techniques.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
    equipment: equipment.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
    containers: containers.map((row) => ({
      ...row,
      name: inactiveLabel(row.name, row.isActive),
    })),
  };
}

export async function countActiveStudies(ctx: TenantContext): Promise<number> {
  return scoped(ctx).study.count({ where: { isActive: true } });
}
