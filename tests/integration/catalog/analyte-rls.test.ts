/**
 * Story 2.3 (slice 1/2) — RLS on `analyte` (analyte-catalog spec), on a real
 * ephemeral Neon branch with no mocks. Proves ENABLE + FORCE RLS and the
 * `tenant_isolation` policy, fail-closed unscoped reads, cross-tenant
 * isolation, WITH CHECK rejection, and the full `quimia_app` CRUD grant.
 * Owner bypass is proven structurally via `pg_class.relforcerowsecurity`
 * (same harness deviation as study/2.1 RLS tests).
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createTenant, insertAnalyte } from "./analyte-fixtures";

let owner: Client;
let tenant: string;
let isoTenantA: string;
let isoTenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenant = await createTenant(owner, "analyte-rls");
  isoTenantA = await createTenant(owner, "analyte-rls-iso-a");
  isoTenantB = await createTenant(owner, "analyte-rls-iso-b");
});

afterAll(async () => {
  await owner.end();
});

async function appClient(): Promise<Client> {
  const app = new Client({ connectionString: inject("appDatabaseUrl") });
  await app.connect();
  return app;
}

describe("analyte RLS contract", () => {
  it("analyte has ENABLE + FORCE RLS and a tenant_isolation policy", async () => {
    const { rows: classRows } = await owner.query<{
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relrowsecurity, relforcerowsecurity FROM pg_class
       WHERE relname = 'analyte' AND relnamespace = 'public'::regnamespace`,
    );
    expect(classRows, "analyte exists").toHaveLength(1);
    expect(classRows[0].relrowsecurity, "analyte ENABLE RLS").toBe(true);
    expect(classRows[0].relforcerowsecurity, "analyte FORCE RLS").toBe(true);

    const { rows: policies } = await owner.query<{
      policyname: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `SELECT policyname, qual, with_check FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'analyte'`,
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

  it("an unscoped app-role SELECT is fail-closed", async () => {
    await insertAnalyte(owner, tenant);
    const app = await appClient();
    try {
      const { rows } = await app.query(`SELECT id FROM "analyte"`);
      expect(rows).toHaveLength(0);
    } finally {
      await app.end();
    }
  });

  it("tenant A's scoped session never sees tenant B rows", async () => {
    await insertAnalyte(owner, isoTenantA);
    await insertAnalyte(owner, isoTenantB);
    await insertAnalyte(owner, isoTenantB);

    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        isoTenantA,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");
      const { rows } = await app.query<{ tenantId: string }>(
        `SELECT "tenantId" FROM "analyte"`,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.tenantId === isoTenantA)).toBe(true);
      await app.query("COMMIT");
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("tenant A's scoped session cannot insert a tenant-B row (WITH CHECK)", async () => {
    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        isoTenantA,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");
      await expect(
        app.query(
          `INSERT INTO "analyte" (id, "tenantId", code, name, type, "updatedAt")
           VALUES ($1, $2, $3, $4, 'NUMERIC'::"AnalyteType", now())`,
          [
            `analyte-${randomUUID()}`,
            isoTenantB,
            `X-${randomUUID()}`,
            "CROSS TENANT INSERT",
          ],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("quimia_app has full CRUD within its tenant", async () => {
    const analyteId = `analyte-${randomUUID()}`;
    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
      await app.query("SELECT set_config('app.role', 'admin', true)");

      await app.query(
        `INSERT INTO "analyte" (id, "tenantId", code, name, type, unit, decimals, "updatedAt")
         VALUES ($1, $2, $3, 'CRUD ANALYTE', 'NUMERIC'::"AnalyteType", 'mg/dL', 1, now())`,
        [analyteId, tenant, `CRUD-${randomUUID()}`],
      );
      await app.query(
        `UPDATE "analyte" SET name = 'CRUD UPDATED', "isActive" = false WHERE id = $1`,
        [analyteId],
      );
      const { rows } = await app.query<{ name: string; isActive: boolean }>(
        `SELECT name, "isActive" FROM "analyte" WHERE id = $1`,
        [analyteId],
      );
      expect(rows).toEqual([{ name: "CRUD UPDATED", isActive: false }]);

      await app.query(`DELETE FROM "analyte" WHERE id = $1`, [analyteId]);
      const { rows: after } = await app.query(
        `SELECT id FROM "analyte" WHERE id = $1`,
        [analyteId],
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
