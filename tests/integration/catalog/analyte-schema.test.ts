/**
 * Story 2.3 (slice 1/2) — `analyte_schema` contract (analyte-catalog spec).
 * Proves, on a real ephemeral Neon branch with no mocks, that the `analyte`
 * table exists with the exact spec column set and required/nullable split;
 * that `AnalyteType` exposes exactly the six result types and rejects anything
 * else; that defaults apply; that `(tenantId, code)` uniqueness is per tenant;
 * that `name` is not unique; that ids are cuid2 via `scoped()`; and that the
 * migration seeds no rows.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { asTenant, insertAnalyte } from "./analyte-fixtures";

const ANALYTE_COLUMNS = [
  "id",
  "tenantId",
  "code",
  "name",
  "description",
  "type",
  "unit",
  "decimals",
  "defaultValue",
  "formula",
  "isActive",
  "createdAt",
  "updatedAt",
];

const NULLABLE_ANALYTE_COLUMNS = [
  "description",
  "unit",
  "defaultValue",
  "formula",
];

const ANALYTE_TYPES = [
  "NUMERIC",
  "TEXT",
  "CALCULATION",
  "IMAGE",
  "DOCUMENT",
  "REFERENCED",
] as const;

let owner: Client;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = `tenant-analyte-schema-a-${randomUUID()}`;
  tenantB = `tenant-analyte-schema-b-${randomUUID()}`;
  for (const [id, label] of [
    [tenantA, "a"],
    [tenantB, "b"],
  ] as const) {
    await owner.query(
      `INSERT INTO "tenant" (id, slug, name, "updatedAt") VALUES ($1, $2, $3, now())`,
      [id, `lab-analyte-schema-${label}-${randomUUID()}`, `Analyte Schema Lab ${label}`],
    );
  }
});

afterAll(async () => {
  await owner.end();
});

async function columnsOf(
  table: string,
): Promise<Array<{ name: string; nullable: boolean }>> {
  const { rows } = await owner.query<{ column_name: string; is_nullable: string }>(
    `SELECT column_name, is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return rows.map((r) => ({
    name: r.column_name,
    nullable: r.is_nullable === "YES",
  }));
}

describe("analyte_schema — structure and contract (analyte-catalog)", () => {
  it("analyte has exactly the 13 spec columns, in contract order", async () => {
    const cols = await columnsOf("analyte");
    expect(cols.map((c) => c.name)).toEqual([...ANALYTE_COLUMNS]);
  });

  it("the required/nullable split matches the contract", async () => {
    const cols = await columnsOf("analyte");
    const nullable = cols.filter((c) => c.nullable).map((c) => c.name);
    expect(nullable).toEqual([...NULLABLE_ANALYTE_COLUMNS]);
  });
});

describe("analyte_schema — AnalyteType enum", () => {
  it("defines exactly the six result types in contract order", async () => {
    const { rows } = await owner.query<{ enumlabel: string }>(
      `SELECT e.enumlabel
         FROM pg_enum e
         JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = 'AnalyteType'
        ORDER BY e.enumsortorder`,
    );
    expect(rows.map((r) => r.enumlabel)).toEqual([...ANALYTE_TYPES]);
  });

  it("accepts every result type on insert", async () => {
    for (const type of ANALYTE_TYPES) {
      const id = await insertAnalyte(owner, tenantA, {
        code: `TYPE-${type}-${randomUUID().slice(0, 6)}`,
        type,
      });
      const { rows } = await asTenant(owner, tenantA, (c) =>
        c.query<{ type: string }>(`SELECT type FROM "analyte" WHERE id = $1`, [
          id,
        ]),
      );
      expect(rows[0].type).toBe(type);
    }
  });

  it("rejects an unknown result type with 22P02", async () => {
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "analyte" (id, "tenantId", code, name, type, "updatedAt")
           VALUES ($1, $2, $3, $4, $5::"AnalyteType", now())`,
          [
            `analyte-${randomUUID()}`,
            tenantA,
            `BAD-${randomUUID()}`,
            "BAD TYPE",
            "FLOAT",
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });
});

describe("analyte_schema — defaults, nullability, uniqueness, identity", () => {
  it("decimals defaults to 2 and isActive defaults to true", async () => {
    const id = await insertAnalyte(owner, tenantA);
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT decimals, "isActive" FROM "analyte" WHERE id = $1`, [id]),
    );
    expect(rows[0]).toEqual({ decimals: 2, isActive: true });
  });

  it("optional nullable columns accept NULL", async () => {
    const id = await insertAnalyte(owner, tenantA, {
      description: null,
      unit: null,
      defaultValue: null,
      formula: null,
    });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(
        `SELECT description, unit, "defaultValue", formula FROM "analyte" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows[0]).toEqual({
      description: null,
      unit: null,
      defaultValue: null,
      formula: null,
    });
  });

  it("persists unit, decimals, description, defaultValue, and formula as given", async () => {
    const id = await insertAnalyte(owner, tenantA, {
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: 1,
      description: "Glucosa en ayuno",
      defaultValue: "90",
    });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(
        `SELECT unit, decimals, description, "defaultValue", formula FROM "analyte" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows[0]).toEqual({
      unit: "mg/dL",
      decimals: 1,
      description: "Glucosa en ayuno",
      defaultValue: "90",
      formula: null,
    });
  });

  it("a duplicate (tenantId, code) within one tenant is rejected with 23505", async () => {
    const code = `GLU-${randomUUID()}`;
    await insertAnalyte(owner, tenantA, { code });
    await expect(
      insertAnalyte(owner, tenantA, { code, name: "DIFFERENT NAME" }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("the same code in another tenant is allowed (AD-8 per-tenant uniqueness)", async () => {
    const code = `GLU-${randomUUID()}`;
    const idA = await insertAnalyte(owner, tenantA, { code });
    const idB = await insertAnalyte(owner, tenantB, { code });
    expect(idA).not.toBe(idB);
  });

  it("a duplicate name with a different code is allowed (name is not unique)", async () => {
    const name = `GLUCOSA ${randomUUID()}`;
    const first = await insertAnalyte(owner, tenantA, { name });
    const second = await insertAnalyte(owner, tenantA, { name });
    expect(second).not.toBe(first);
  });

  it("deactivation keeps the row with isActive false", async () => {
    const id = await insertAnalyte(owner, tenantA);
    await asTenant(owner, tenantA, (c) =>
      c.query(`UPDATE "analyte" SET "isActive" = false WHERE id = $1`, [id]),
    );
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT "isActive" FROM "analyte" WHERE id = $1`, [id]),
    );
    expect(rows).toEqual([{ isActive: false }]);
  });

  it("ids are cuid2 and unique per row, created through scoped()", async () => {
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: tenantA, role: "admin" });
    const first = await db.analyte.create({
      data: {
        tenantId: tenantA,
        code: `CUID-${randomUUID()}`,
        name: "CUID ANALYTE ONE",
        type: "NUMERIC",
        unit: "mg/dL",
        decimals: 1,
      },
    });
    const second = await db.analyte.create({
      data: {
        tenantId: tenantA,
        code: `CUID-${randomUUID()}`,
        name: "CUID ANALYTE TWO",
        type: "TEXT",
      },
    });
    expect(first.id).not.toBe(second.id);
    for (const id of [first.id, second.id]) {
      expect(id).toMatch(/^[a-z0-9]{24}$/);
    }
  });

  it("the analyte migration contains no INSERT or COPY statements (static check)", () => {
    const migrationsDir = join(process.cwd(), "prisma", "migrations");
    const migrationDir = readdirSync(migrationsDir).find((d) =>
      d.endsWith("_analyte"),
    );
    expect(migrationDir, "the _analyte migration exists").toBeDefined();
    const sql = readFileSync(
      join(migrationsDir, migrationDir!, "migration.sql"),
      "utf8",
    );
    expect(sql).not.toMatch(/INSERT\s+INTO/i);
    expect(sql).not.toMatch(/^\s*COPY\b/im);
  });

  it("a new tenant starts with zero analytes through the RLS-scoped app role", async () => {
    const fresh = `tenant-analyte-empty-${randomUUID()}`;
    await owner.query(
      `INSERT INTO "tenant" (id, slug, name, "updatedAt") VALUES ($1, $2, $3, now())`,
      [fresh, `lab-analyte-empty-${randomUUID()}`, "Empty Lab"],
    );
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: fresh, role: "admin" });
    await expect(db.analyte.count()).resolves.toBe(0);
  });
});
