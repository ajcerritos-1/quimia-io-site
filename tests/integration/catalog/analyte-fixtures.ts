import { randomUUID } from "node:crypto";
import type { Client } from "pg";

export async function asTenant<T>(
  client: Client,
  tenantId: string,
  fn: (c: Client) => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [
      tenantId,
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

export async function createTenant(
  client: Client,
  label: string,
): Promise<string> {
  const id = `tenant-${label}-${randomUUID()}`;
  await client.query(
    `INSERT INTO "tenant" (id, slug, name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [id, `lab-${label}-${randomUUID()}`, `Analyte ${label} Lab`],
  );
  return id;
}

export interface AnalyteFixtureFields {
  code?: string;
  name?: string;
  description?: string | null;
  type?: "NUMERIC" | "TEXT" | "CALCULATION" | "IMAGE" | "DOCUMENT" | "REFERENCED";
  unit?: string | null;
  decimals?: number;
  defaultValue?: string | null;
  formula?: string | null;
  isActive?: boolean;
}

/**
 * Inserts an `analyte` row through the owner connection inside a tenant-scoped
 * transaction (FORCE RLS applies to the owner too). Defaults mirror the DB
 * contract: `decimals` 2 and `isActive` true are left to the column defaults
 * unless explicitly overridden.
 */
export async function insertAnalyte(
  client: Client,
  tenantId: string,
  fields: AnalyteFixtureFields = {},
): Promise<string> {
  const id = `analyte-${randomUUID()}`;
  const code = fields.code ?? `A-${randomUUID().slice(0, 8).toUpperCase()}`;
  const name = fields.name ?? `ANALYTE ${code}`;
  await asTenant(client, tenantId, (c) =>
    c.query(
      `INSERT INTO "analyte"
         (id, "tenantId", code, name, description, type, unit, "defaultValue", formula, "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6::"AnalyteType", $7, $8, $9, now())`,
      [
        id,
        tenantId,
        code,
        name,
        fields.description ?? null,
        fields.type ?? "NUMERIC",
        fields.unit ?? null,
        fields.defaultValue ?? null,
        fields.formula ?? null,
      ],
    ),
  );
  if (fields.decimals !== undefined || fields.isActive !== undefined) {
    await asTenant(client, tenantId, (c) =>
      c.query(
        `UPDATE "analyte"
            SET "decimals" = COALESCE($2, "decimals"),
                "isActive" = COALESCE($3, "isActive")
          WHERE id = $1`,
        [id, fields.decimals ?? null, fields.isActive ?? null],
      ),
    );
  }
  return id;
}

export interface AnalyteRangeFixtureFields {
  analyteId: string;
  ageMin?: number;
  ageMax?: number;
  ageUnit?: "DAYS" | "WEEKS" | "YEARS";
  sex?: "M" | "F" | null;
  vrLow?: string;
  vrHigh?: string;
}

/**
 * Inserts an `analyte_ref` row through the owner connection inside a
 * tenant-scoped transaction (FORCE RLS applies to the owner too). Defaults
 * describe a valid both-sexes 0..30 DAYS range (10..20).
 */
export async function insertAnalyteRange(
  client: Client,
  tenantId: string,
  fields: AnalyteRangeFixtureFields,
): Promise<string> {
  const id = `analyte-ref-${randomUUID()}`;
  await asTenant(client, tenantId, (c) =>
    c.query(
      `INSERT INTO "analyte_ref"
         (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6::"AgeUnit", $7::"Sex", $8::numeric, $9::numeric, now())`,
      [
        id,
        tenantId,
        fields.analyteId,
        fields.ageMin ?? 0,
        fields.ageMax ?? 30,
        fields.ageUnit ?? "DAYS",
        fields.sex ?? null,
        fields.vrLow ?? "10",
        fields.vrHigh ?? "20",
      ],
    ),
  );
  return id;
}
