/**
 * Story 2.5 (Slice 1/2) — `package` / `package_study` schema contract on a
 * real Postgres database with no mocks. Proves exact columns and order,
 * required/nullable split, defaults, `Decimal(10,2)` fidelity, per-tenant
 * `code` uniqueness (same code allowed in another tenant, duplicate name
 * allowed), the explicit `package_study` join table (no implicit
 * `_PackageToStudy`), cuid2 ids through `scoped()`, no seed data in the
 * migration, and a fresh tenant starting with zero packages.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  asTenant,
  createTenant,
  insertPackage,
  insertStudy,
  seedCatalogs,
} from "./package-fixtures";

const PACKAGE_COLUMNS = [
  "id",
  "tenantId",
  "code",
  "name",
  "patientConditions",
  "processDays",
  "price",
  "isActive",
  "createdAt",
  "updatedAt",
];
const PACKAGE_STUDY_COLUMNS = ["id", "tenantId", "packageId", "studyId"];

let owner: Client;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = await createTenant(owner, "package-schema-a");
  tenantB = await createTenant(owner, "package-schema-b");
});

afterAll(async () => {
  await owner.end();
});

async function columnsOf(
  table: string,
): Promise<Array<{ name: string; nullable: boolean }>> {
  const { rows } = await owner.query<{
    column_name: string;
    is_nullable: string;
  }>(
    `SELECT column_name, is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return rows.map((r) => ({ name: r.column_name, nullable: r.is_nullable === "YES" }));
}

describe("package_schema — structure", () => {
  it("package has exactly the 10 locked columns, in contract order", async () => {
    const cols = await columnsOf("package");
    expect(cols.map((c) => c.name)).toEqual([...PACKAGE_COLUMNS]);
  });

  it("patientConditions is the only nullable data column", async () => {
    const cols = await columnsOf("package");
    const nullable = cols.filter((c) => c.nullable).map((c) => c.name);
    expect(nullable).toEqual(["patientConditions"]);
  });

  it("package_study has exactly id, tenantId, packageId, studyId", async () => {
    const cols = await columnsOf("package_study");
    expect(cols.map((c) => c.name)).toEqual([...PACKAGE_STUDY_COLUMNS]);
  });

  it("uses the explicit package_study table and no implicit _PackageToStudy table", async () => {
    const { rows } = await owner.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('package_study', '_PackageToStudy')
       ORDER BY table_name`,
    );
    expect(rows.map((r) => r.table_name)).toEqual(["package_study"]);
  });
});

describe("package_schema — defaults, money, uniqueness", () => {
  it("processDays defaults to 1, isActive to true, patientConditions to NULL", async () => {
    const id = await insertPackage(owner, tenantA, {
      patientConditions: null,
    });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(
        `SELECT "processDays", "isActive", "patientConditions"
         FROM "package" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows[0]).toEqual({
      processDays: 1,
      isActive: true,
      patientConditions: null,
    });
  });

  it("price 1234.56 round-trips with Decimal(10,2) fidelity", async () => {
    const id = await insertPackage(owner, tenantA, { price: "1234.56" });
    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query<{ price: string }>(
        `SELECT price::text AS price FROM "package" WHERE id = $1`,
        [id],
      ),
    );
    expect(rows[0].price).toBe("1234.56");
  });

  it("a duplicate (tenantId, code) is rejected with 23505", async () => {
    const code = `PKG-${randomUUID()}`;
    await insertPackage(owner, tenantA, { code });
    await expect(
      insertPackage(owner, tenantA, { code, name: "OTRO NOMBRE" }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("the same code in another tenant is allowed (AD-8)", async () => {
    const code = `PKG-${randomUUID()}`;
    const idA = await insertPackage(owner, tenantA, { code });
    const idB = await insertPackage(owner, tenantB, { code });
    expect(idA).not.toBe(idB);
  });

  it("a duplicate name with a different code is allowed", async () => {
    const name = `PERFIL LIPIDICO ${randomUUID()}`;
    const first = await insertPackage(owner, tenantA, {
      code: `PKG-${randomUUID()}`,
      name,
    });
    const second = await insertPackage(owner, tenantA, {
      code: `PKG-${randomUUID()}`,
      name,
    });
    expect(first).not.toBe(second);
  });

  it("ids are cuid2 and unique per row, created through scoped()", async () => {
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: tenantA, role: "admin" });
    const first = await db.package.create({
      data: {
        tenantId: tenantA,
        code: `CUID-${randomUUID()}`,
        name: "CUID PACKAGE ONE",
        price: "10.00",
      },
    });
    const second = await db.package.create({
      data: {
        tenantId: tenantA,
        code: `CUID-${randomUUID()}`,
        name: "CUID PACKAGE TWO",
        price: "10.00",
      },
    });
    expect(first.id).not.toBe(second.id);
    for (const id of [first.id, second.id]) {
      expect(id).toMatch(/^[a-z0-9]{24}$/);
    }

    const cat = await seedCatalogs(owner, tenantA);
    const studyId = await insertStudy(owner, tenantA, cat);
    const link = await db.packageStudy.create({
      data: { tenantId: tenantA, packageId: first.id, studyId },
    });
    expect(link.id).toMatch(/^[a-z0-9]{24}$/);
  });

  it("the _package migration contains no INSERT or COPY statements", () => {
    const migrationsDir = join(process.cwd(), "prisma", "migrations");
    const migrationDir = readdirSync(migrationsDir).find((d) =>
      d.endsWith("_package"),
    );
    expect(migrationDir, "the _package migration exists").toBeDefined();
    const sql = readFileSync(
      join(migrationsDir, migrationDir!, "migration.sql"),
      "utf8",
    );
    expect(sql).not.toMatch(/INSERT\s+INTO/i);
    expect(sql).not.toMatch(/^\s*COPY\b/im);
  });

  it("a fresh tenant starts with zero packages through the scoped app role", async () => {
    const fresh = await createTenant(owner, "package-schema-fresh");
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: fresh, role: "admin" });
    await expect(db.package.count()).resolves.toBe(0);
    await expect(db.packageStudy.count()).resolves.toBe(0);
  });
});
