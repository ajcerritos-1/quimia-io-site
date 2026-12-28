/**
 * Story 2.4 (slice 1/2) — RLS on `analyte_ref` (analyte-reference-ranges
 * spec), on a real database with no mocks. Proves ENABLE + FORCE RLS and the
 * `tenant_isolation` policy, fail-closed unscoped reads, cross-tenant
 * isolation, WITH CHECK rejection (42501), the composite FK boundary through
 * the app role (23503), and the full `quimia_app` CRUD grant.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  createTenant,
  insertAnalyte,
  insertAnalyteRange,
} from "./analyte-fixtures";

let owner: Client;
let tenant: string;
let isoTenantA: string;
let isoTenantB: string;
let tenantAnalyte: string;
let isoAnalyteA: string;
let isoAnalyteB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenant = await createTenant(owner, "analyte-ref-rls");
  isoTenantA = await createTenant(owner, "analyte-ref-rls-iso-a");
  isoTenantB = await createTenant(owner, "analyte-ref-rls-iso-b");
  tenantAnalyte = await insertAnalyte(owner, tenant, { type: "REFERENCED" });
  isoAnalyteA = await insertAnalyte(owner, isoTenantA, { type: "REFERENCED" });
  isoAnalyteB = await insertAnalyte(owner, isoTenantB, { type: "REFERENCED" });
});

afterAll(async () => {
  await owner.end();
});

async function appClient(): Promise<Client> {
  const app = new Client({ connectionString: inject("appDatabaseUrl") });
  await app.connect();
  return app;
}

async function beginScoped(app: Client, tenantId: string): Promise<void> {
  await app.query("BEGIN");
  await app.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  await app.query("SELECT set_config('app.role', 'admin', true)");
}

describe("analyte_ref RLS contract", () => {
  it("analyte_ref has ENABLE + FORCE RLS and a tenant_isolation policy", async () => {
    const { rows: classRows } = await owner.query<{
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
      owner: string;
    }>(
      `SELECT relrowsecurity, relforcerowsecurity, pg_get_userbyid(relowner) AS owner
         FROM pg_class
        WHERE relname = 'analyte_ref' AND relnamespace = 'public'::regnamespace`,
    );
    expect(classRows, "analyte_ref exists").toHaveLength(1);
    expect(classRows[0].relrowsecurity, "analyte_ref ENABLE RLS").toBe(true);
    expect(classRows[0].relforcerowsecurity, "analyte_ref FORCE RLS").toBe(true);

    const { rows: policies } = await owner.query<{
      policyname: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `SELECT policyname, qual, with_check FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'analyte_ref'`,
    );
    const isolation = policies.filter(
      (p) => p.policyname === "tenant_isolation",
    );
    expect(isolation, "tenant_isolation policy").not.toHaveLength(0);
    expect(
      isolation.some((p) => p.qual?.includes("app.tenant_id")),
      "USING reads app.tenant_id",
    ).toBe(true);
    expect(
      isolation.some((p) => p.with_check?.includes("app.tenant_id")),
      "WITH CHECK reads app.tenant_id",
    ).toBe(true);
  });

  it("quimia_app has SELECT/INSERT/UPDATE/DELETE grants on analyte_ref", async () => {
    const { rows } = await owner.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'analyte_ref'
          AND grantee = 'quimia_app'
        ORDER BY privilege_type`,
    );
    expect(rows.map((r) => r.privilege_type)).toEqual([
      "DELETE",
      "INSERT",
      "SELECT",
      "UPDATE",
    ]);
  });

  it("an unscoped app-role SELECT is fail-closed", async () => {
    await insertAnalyteRange(owner, tenant, { analyteId: tenantAnalyte });
    const app = await appClient();
    try {
      const { rows } = await app.query(`SELECT id FROM "analyte_ref"`);
      expect(rows).toHaveLength(0);
    } finally {
      await app.end();
    }
  });

  it("tenant A's scoped session never sees tenant B rows", async () => {
    await insertAnalyteRange(owner, isoTenantA, { analyteId: isoAnalyteA });
    await insertAnalyteRange(owner, isoTenantB, { analyteId: isoAnalyteB });
    await insertAnalyteRange(owner, isoTenantB, { analyteId: isoAnalyteB });

    const app = await appClient();
    try {
      await beginScoped(app, isoTenantA);
      const { rows } = await app.query<{ tenantId: string }>(
        `SELECT "tenantId" FROM "analyte_ref"`,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.tenantId === isoTenantA)).toBe(true);
      await app.query("COMMIT");
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("tenant A's scoped session cannot insert a tenant-B row (WITH CHECK 42501)", async () => {
    const app = await appClient();
    try {
      await beginScoped(app, isoTenantA);
      await expect(
        app.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, 0, 30, 'DAYS'::"AgeUnit", NULL, 10, 20, now())`,
          [
            `analyte-ref-${randomUUID()}`,
            isoTenantB,
            isoAnalyteA,
          ],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("tenant A's scoped session cannot reference tenant B's analyte (composite FK 23503)", async () => {
    const app = await appClient();
    try {
      await beginScoped(app, isoTenantA);
      await expect(
        app.query(
          `INSERT INTO "analyte_ref"
             (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
           VALUES ($1, $2, $3, 0, 30, 'DAYS'::"AgeUnit", NULL, 10, 20, now())`,
          [
            `analyte-ref-${randomUUID()}`,
            isoTenantA,
            isoAnalyteB,
          ],
        ),
      ).rejects.toMatchObject({ code: "23503" });
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("quimia_app has full CRUD within its tenant", async () => {
    const rangeId = `analyte-ref-${randomUUID()}`;
    const app = await appClient();
    try {
      await beginScoped(app, tenant);
      await app.query(
        `INSERT INTO "analyte_ref"
           (id, "tenantId", "analyteId", "ageMin", "ageMax", "ageUnit", sex, "vrLow", "vrHigh", "updatedAt")
         VALUES ($1, $2, $3, 0, 30, 'DAYS'::"AgeUnit", NULL, 10, 20, now())`,
        [rangeId, tenant, tenantAnalyte],
      );
      await app.query(
        `UPDATE "analyte_ref" SET "vrHigh" = 25, sex = 'M'::"Sex" WHERE id = $1`,
        [rangeId],
      );
      const { rows } = await app.query<{ vrHigh: string; sex: string | null }>(
        `SELECT "vrHigh"::text AS "vrHigh", sex::text AS sex FROM "analyte_ref" WHERE id = $1`,
        [rangeId],
      );
      expect(rows).toEqual([{ vrHigh: "25.000000", sex: "M" }]);

      await app.query(`DELETE FROM "analyte_ref" WHERE id = $1`, [rangeId]);
      const { rows: after } = await app.query(
        `SELECT id FROM "analyte_ref" WHERE id = $1`,
        [rangeId],
      );
      expect(after).toHaveLength(0);
      await app.query("COMMIT");
    } catch (err) {
      await app.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      await app.end();
    }
  });
});
