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
