import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import {
  asTenant,
  createTenant,
  insertStudy,
  seedCatalogs,
  type Catalogs,
} from "./study-fixtures";

export { asTenant, createTenant, insertStudy, seedCatalogs };
export type { Catalogs };

export interface PackageFixtureFields {
  code?: string;
  name?: string;
  patientConditions?: string | null;
  processDays?: number;
  price?: string;
  isActive?: boolean;
}

export async function insertPackage(
  client: Client,
  tenantId: string,
  overrides: PackageFixtureFields = {},
): Promise<string> {
  const id = `pkg-${randomUUID()}`;
  await asTenant(client, tenantId, (c) =>
    c.query(
      `INSERT INTO "package" (id, "tenantId", code, name, "patientConditions",
                              "processDays", price, "isActive", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
      [
        id,
        tenantId,
        overrides.code ?? `PKG-${randomUUID()}`,
        overrides.name ?? "PACKAGE FIXTURE",
        overrides.patientConditions ?? null,
        overrides.processDays ?? 1,
        overrides.price ?? "250.00",
        overrides.isActive ?? true,
      ],
    ),
  );
  return id;
}

export async function linkStudy(
  client: Client,
  tenantId: string,
  packageId: string,
  studyId: string,
): Promise<string> {
  const id = `ps-${randomUUID()}`;
  await asTenant(client, tenantId, (c) =>
    c.query(
      `INSERT INTO "package_study" (id, "tenantId", "packageId", "studyId")
       VALUES ($1, $2, $3, $4)`,
      [id, tenantId, packageId, studyId],
    ),
  );
  return id;
}

export async function linkedStudyIds(
  client: Client,
  tenantId: string,
  packageId: string,
): Promise<string[]> {
  const { rows } = await asTenant(client, tenantId, (c) =>
    c.query<{ studyId: string }>(
      `SELECT "studyId" FROM "package_study" WHERE "packageId" = $1
       ORDER BY "studyId"`,
      [packageId],
    ),
  );
  return rows.map((row) => row.studyId);
}
