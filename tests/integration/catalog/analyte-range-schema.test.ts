/**
 * Story 2.4 (slice 1/2) — `analyte_ref` schema contract
 * (analyte-reference-ranges spec), on a real database with no mocks.
 * Proves the locked column contract/order, nullable split, `AgeUnit`/`Sex`
 * enums, CHECK constraints, the composite tenant-scoped FK (ADR-3) and
 * ON DELETE RESTRICT, Decimal(14,6) storage, cuid2 ids via `scoped()`, the
 * absence of an altitude column (FR-78 Phase 2), and the no-seed rule.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  asTenant,
  createTenant,
  insertAnalyte,
  insertAnalyteRange,
} from "./analyte-fixtures";

const ANALYTE_REF_COLUMNS = [
  "id",
  "tenantId",
  "analyteId",
  "ageMin",
  "ageMax",
  "ageUnit",
  "sex",
  "vrLow",
  "vrHigh",
  "createdAt",
  "updatedAt",
];

let owner: Client;
let tenantA: string;
let tenantB: string;
let analyteA: string;
let analyteB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = await createTenant(owner, "analyte-ref-schema-a");
  tenantB = await createTenant(owner, "analyte-ref-schema-b");
  analyteA = await insertAnalyte(owner, tenantA, {
    type: "REFERENCED",
    code: `REF_A_${randomUUID().slice(0, 6)}`,
  });
  analyteB = await insertAnalyte(owner, tenantB, {
    type: "REFERENCED",
    code: `REF_B_${randomUUID().slice(0, 6)}`,
  });
});

afterAll(async () => {
  await owner.end();
});

async function columnsOf(
  table: string,
): Promise<
  Array<{
    name: string;
    nullable: boolean;
    dataType: string;
    numericPrecision: number | null;
    numericScale: number | null;
  }>
> {
  const { rows } = await owner.query<{
    column_name: string;
    is_nullable: string;
    data_type: string;
    numeric_precision: number | null;
    numeric_scale: number | null;
  }>(
    `SELECT column_name, is_nullable, data_type, numeric_precision, numeric_scale
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position`,
    [table],
  );
  return rows.map((r) => ({
    name: r.column_name,
    nullable: r.is_nullable === "YES",
    dataType: r.data_type,
    numericPrecision: r.numeric_precision,
    numericScale: r.numeric_scale,
  }));
}

describe("analyte_ref schema — columns and nullability", () => {
  it("analyte_ref has exactly the 11 locked columns, in contract order", async () => {
    const cols = await columnsOf("analyte_ref");
    expect(cols.map((c) => c.name)).toEqual([...ANALYTE_REF_COLUMNS]);
  });

  it("sex is the only nullable column", async () => {
    const cols = await columnsOf("analyte_ref");
    const nullable = cols.filter((c) => c.nullable).map((c) => c.name);
    expect(nullable).toEqual(["sex"]);
  });

  it("vrLow and vrHigh are DECIMAL(14, 6)", async () => {
    const cols = await columnsOf("analyte_ref");
    for (const name of ["vrLow", "vrHigh"]) {
      const col = cols.find((c) => c.name === name);
      expect(col, `${name} exists`).toBeDefined();
      expect(col?.dataType).toBe("numeric");
      expect(col?.numericPrecision).toBe(14);
      expect(col?.numericScale).toBe(6);
    }
  });

  it("does not add vrLow/vrHigh columns to analyte and has no altitude column (FR-78 Phase 2)", async () => {
    const analyteCols = (await columnsOf("analyte")).map((c) => c.name);
    expect(analyteCols).not.toContain("vrLow");
    expect(analyteCols).not.toContain("vrHigh");
    const refCols = (await columnsOf("analyte_ref")).map((c) => c.name);
    expect(refCols).not.toContain("altitude");
    expect(analyteCols).not.toContain("altitude");
  });
});

describe("analyte_ref schema — AgeUnit and Sex enums", () => {
  it("AgeUnit defines exactly DAYS, WEEKS, YEARS", async () => {
    const { rows } = await owner.query<{ enumlabel: string }>(
      `SELECT e.enumlabel
         FROM pg_enum e
         JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = 'AgeUnit'
        ORDER BY e.enumsortorder`,
    );
    expect(rows.map((r) => r.enumlabel)).toEqual(["DAYS", "WEEKS", "YEARS"]);
  });

  it("Sex defines exactly M and F", async () => {
    const { rows } = await owner.query<{ enumlabel: string }>(
      `SELECT e.enumlabel
         FROM pg_enum e
         JOIN pg_type t ON t.oid = e.enumtypid
        WHERE t.typname = 'Sex'
        ORDER BY e.enumsortorder`,
    );
    expect(rows.map((r) => r.enumlabel)).toEqual(["M", "F"]);
  });

  it("accepts every AgeUnit × Sex (M, F, NULL) combination", async () => {
    const units = ["DAYS", "WEEKS", "YEARS"] as const;
    const sexes = ["M", "F", null] as const;
    for (const ageUnit of units) {
      for (const sex of sexes) {
        const id = await insertAnalyteRange(owner, tenantA, {
          analyteId: analyteA,
          ageUnit,
          sex,
          ageMin: 0,
          ageMax: 5,
        });
        const { rows } = await asTenant(owner, tenantA, (c) =>
          c.query<{ ageUnit: string; sex: string | null }>(
            `SELECT "ageUnit"::text AS "ageUnit", sex::text AS sex
               FROM "analyte_ref" WHERE id = $1`,
            [id],
          ),
        );
        expect(rows).toEqual([{ ageUnit, sex }]);
      }
    }
  });

  it("rejects an unknown ageUnit with 22P02", async () => {
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, 0, 30, $4::"AgeUnit", NULL, 10, 20, now())`,
          [
            `analyte-ref-${randomUUID()}`,
            tenantA,
            analyteA,
            "MONTHS",
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });

  it("rejects an unknown sex with 22P02", async () => {
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, 0, 30, 'DAYS'::"AgeUnit", $4::"Sex", 10, 20, now())`,
          [`analyte-ref-${randomUUID()}`, tenantA, analyteA, "X"],
        ),
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });
});

describe("analyte_ref schema — CHECK constraints", () => {
  async function expectCheckViolation(
    overrides: {
      ageMin?: number;
      ageMax?: number;
      vrLow?: string;
      vrHigh?: string;
    },
  ) {
    const id = `analyte-ref-${randomUUID()}`;
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, 'DAYS'::"AgeUnit", NULL, $6::numeric, $7::numeric, now())`,
          [
            id,
            tenantA,
            analyteA,
            overrides.ageMin ?? 0,
            overrides.ageMax ?? 30,
            overrides.vrLow ?? "10",
            overrides.vrHigh ?? "20",
          ],
        ),
      ),
    ).rejects.toMatchObject({ code: "23514" });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "analyte_ref" WHERE id = $1`, [id]),
    );
    expect(rows).toHaveLength(0);
  }

  it("rejects negative ageMin (23514) and stores no row", async () => {
    await expectCheckViolation({ ageMin: -1, ageMax: 30 });
  });

  it("rejects ageMax < ageMin (23514) and stores no row", async () => {
    await expectCheckViolation({ ageMin: 10, ageMax: 9 });
  });

  it("rejects vrLow > vrHigh (23514) and stores no row", async () => {
    await expectCheckViolation({ vrLow: "20.000001", vrHigh: "20" });
  });

  it("accepts boundary values: ageMin 0, ageMax == ageMin, vrLow == vrHigh", async () => {
    const id = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyteA,
      ageMin: 0,
      ageMax: 0,
      vrLow: "5.5",
      vrHigh: "5.5",
    });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(
        `SELECT "ageMin", "ageMax", "vrLow"::text AS "vrLow", "vrHigh"::text AS "vrHigh"
           FROM "analyte_ref" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows).toEqual([
      {
        ageMin: 0,
        ageMax: 0,
        vrLow: "5.500000",
        vrHigh: "5.500000",
      },
    ]);
  });
});

describe("analyte_ref schema — composite tenant-scoped FK (ADR-3)", () => {
  it("accepts a range referencing its same-tenant analyte", async () => {
    const id = await insertAnalyteRange(owner, tenantA, { analyteId: analyteA });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "analyte_ref" WHERE id = $1`, [id]),
    );
    expect(rows).toHaveLength(1);
  });

  it("rejects a cross-tenant reference with 23503 even through the owner role", async () => {
    const id = `analyte-ref-${randomUUID()}`;
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, 0, 30, 'DAYS'::"AgeUnit", NULL, 10, 20, now())`,
          [id, tenantA, analyteB],
        ),
      ),
    ).rejects.toMatchObject({ code: "23503" });
    const { rows } = await asTenant(owner, tenantB, (c) =>
      c.query(`SELECT id FROM "analyte_ref" WHERE id = $1`, [id]),
    );
    expect(rows).toHaveLength(0);
  });

  it("restricts deleting an analyte that still has ranges (ON DELETE RESTRICT → 23001)", async () => {
    const parentId = await insertAnalyte(owner, tenantA, {
      type: "REFERENCED",
      code: `REF_DEL_${randomUUID().slice(0, 6)}`,
    });
    const rangeId = await insertAnalyteRange(owner, tenantA, {
      analyteId: parentId,
    });

    // PostgreSQL ON DELETE RESTRICT raises restrict_violation (23001),
    // distinct from the foreign_key_violation (23503) of NO ACTION / inserts.
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(`DELETE FROM "analyte" WHERE id = $1`, [parentId]),
      ),
    ).rejects.toMatchObject({ code: "23001" });

    const { rows: parentRows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "analyte" WHERE id = $1`, [parentId]),
    );
    const { rows: rangeRows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "analyte_ref" WHERE id = $1`, [rangeId]),
    );
    expect(parentRows).toHaveLength(1);
    expect(rangeRows).toHaveLength(1);
  });
});

describe("analyte_ref schema — persistence, ids, tenant scope, no seed", () => {
  it("persists every field as given and defaults timestamps", async () => {
    const id = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyteA,
      ageMin: 1,
      ageMax: 15,
      ageUnit: "YEARS",
      sex: "F",
      vrLow: "12.5",
      vrHigh: "12345678.123456",
    });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(
        `SELECT "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit"::text AS "ageUnit",
                sex::text AS sex, "vrLow"::text AS "vrLow", "vrHigh"::text AS "vrHigh",
                "createdAt" IS NOT NULL AS has_created, "updatedAt" IS NOT NULL AS has_updated
           FROM "analyte_ref" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows).toEqual([
      {
        tenantId: tenantA,
        analyteId: analyteA,
        ageMin: 1,
        ageMax: 15,
        ageUnit: "YEARS",
        sex: "F",
        vrLow: "12.500000",
        vrHigh: "12345678.123456",
        has_created: true,
        has_updated: true,
      },
    ]);
  });

  it("creates cuid2 ids through scoped() and reads ranges back via Prisma", async () => {
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: tenantA, role: "admin" });
    const created = await db.analyteRef.create({
      data: {
        tenantId: tenantA,
        analyteId: analyteA,
        ageMin: 2,
        ageMax: 4,
        ageUnit: "WEEKS",
        sex: "M",
        vrLow: "10.25",
        vrHigh: "20.5",
      },
    });
    expect(created.id).toMatch(/^[a-z0-9]{24}$/);
    expect(created.vrLow.toFixed(6)).toBe("10.250000");
    expect(created.vrHigh.toFixed(6)).toBe("20.500000");

    const found = await db.analyteRef.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(found).toMatchObject({
      tenantId: tenantA,
      analyteId: analyteA,
      ageMin: 2,
      ageMax: 4,
      ageUnit: "WEEKS",
      sex: "M",
    });
  });

  it("the analyte_ref migration contains no INSERT or COPY statements (static check)", () => {
    const migrationsDir = join(process.cwd(), "prisma", "migrations");
    const migrationDir = readdirSync(migrationsDir).find((d) =>
      d.endsWith("_analyte_ref"),
    );
    expect(migrationDir, "the _analyte_ref migration exists").toBeDefined();
    const sql = readFileSync(
      join(migrationsDir, migrationDir!, "migration.sql"),
      "utf8",
    );
    expect(sql).not.toMatch(/INSERT\s+INTO/i);
    expect(sql).not.toMatch(/^\s*COPY\b/im);
  });

  it("a new tenant starts with zero ranges through the RLS-scoped app role", async () => {
    const fresh = await createTenant(owner, "analyte-ref-empty");
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: fresh, role: "admin" });
    await expect(db.analyteRef.count()).resolves.toBe(0);
  });
});
