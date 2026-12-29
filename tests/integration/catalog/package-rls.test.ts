/**
 * Story 2.5 (Slice 1/2) — RLS on `package` and `package_study` on a real
 * Postgres database with no mocks. Proves ENABLE + FORCE RLS and the
 * `tenant_isolation` policy on both tables, `quimia_app` grants, fail-closed
 * unscoped reads, cross-tenant isolation, WITH CHECK rejection (42501), and
 * full `quimia_app` CRUD within its tenant.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  createTenant,
  insertPackage,
  insertStudy,
  linkStudy,
  seedCatalogs,
} from "./package-fixtures";

const TABLES = ["package", "package_study"] as const;

let owner: Client;
let tenant: string;
let isoTenantA: string;
let isoTenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenant = await createTenant(owner, "package-rls");
  isoTenantA = await createTenant(owner, "package-rls-iso-a");
  isoTenantB = await createTenant(owner, "package-rls-iso-b");
});

afterAll(async () => {
  await owner.end();
});

async function appClient(): Promise<Client> {
  const app = new Client({ connectionString: inject("appDatabaseUrl") });
  await app.connect();
  return app;
}

describe("package RLS contract", () => {
  it("package and package_study have ENABLE + FORCE RLS and a tenant_isolation policy", async () => {
    for (const table of TABLES) {
      const { rows: classRows } = await owner.query<{
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT relrowsecurity, relforcerowsecurity FROM pg_class
         WHERE relname = $1 AND relnamespace = 'public'::regnamespace`,
        [table],
      );
      expect(classRows, `${table} exists`).toHaveLength(1);
      expect(classRows[0].relrowsecurity, `${table} ENABLE RLS`).toBe(true);
      expect(classRows[0].relforcerowsecurity, `${table} FORCE RLS`).toBe(true);

      const { rows: policies } = await owner.query<{
        policyname: string;
        qual: string | null;
        with_check: string | null;
      }>(
        `SELECT policyname, qual, with_check FROM pg_policies
         WHERE schemaname = 'public' AND tablename = $1`,
        [table],
      );
      const isolation = policies.filter(
        (p) => p.policyname === "tenant_isolation",
      );
      expect(isolation, `${table} tenant_isolation policy`).not.toHaveLength(0);
      expect(
        isolation.some((p) => p.qual?.includes("app.tenant_id")),
        `${table} USING reads app.tenant_id`,
      ).toBe(true);
      expect(
        isolation.some((p) => p.with_check?.includes("app.tenant_id")),
        `${table} WITH CHECK reads app.tenant_id`,
      ).toBe(true);
    }
  });

  it("quimia_app has SELECT/INSERT/UPDATE/DELETE grants on both tables", async () => {
    for (const table of TABLES) {
      const { rows } = await owner.query<{ privilege_type: string }>(
        `SELECT privilege_type FROM information_schema.role_table_grants
         WHERE grantee = 'quimia_app' AND table_schema = 'public' AND table_name = $1`,
        [table],
      );
      const privileges = rows.map((r) => r.privilege_type).sort();
      expect(privileges, `${table} grants`).toEqual(
        expect.arrayContaining(["SELECT", "INSERT", "UPDATE", "DELETE"]),
      );
    }
  });

  it("an unscoped app-role SELECT is fail-closed on both tables", async () => {
    const cat = await seedCatalogs(owner, tenant);
    const studyId = await insertStudy(owner, tenant, cat);
    const packageId = await insertPackage(owner, tenant);
    await linkStudy(owner, tenant, packageId, studyId);

    const app = await appClient();
    try {
      for (const table of TABLES) {
        const { rows } = await app.query(`SELECT id FROM "${table}"`);
        expect(rows, `${table} unscoped is empty`).toHaveLength(0);
      }
    } finally {
      await app.end();
    }
  });

  it("tenant A's scoped session never sees tenant B rows on either table", async () => {
    for (const tenantId of [isoTenantA, isoTenantB]) {
      const cat = await seedCatalogs(owner, tenantId);
      const studyId = await insertStudy(owner, tenantId, cat);
      const packageId = await insertPackage(owner, tenantId);
      await linkStudy(owner, tenantId, packageId, studyId);
    }

    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        isoTenantA,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");
      for (const table of TABLES) {
        const { rows } = await app.query<{ tenantId: string }>(
          `SELECT "tenantId" FROM "${table}"`,
        );
        expect(rows.length, `${table} sees only tenant A rows`).toBeGreaterThan(0);
        expect(rows.every((r) => r.tenantId === isoTenantA)).toBe(true);
      }
      await app.query("COMMIT");
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("tenant A's scoped session cannot insert a tenant-B package or package_study row (WITH CHECK 42501)", async () => {
    const studyA = await insertStudy(
      owner,
      isoTenantA,
      await seedCatalogs(owner, isoTenantA),
    );
    const packageA = await insertPackage(owner, isoTenantA);
    const app = await appClient();
    async function attemptAsTenantA(sql: string, params: unknown[]) {
      await app.query("BEGIN");
      try {
        await app.query("SELECT set_config('app.tenant_id', $1, true)", [
          isoTenantA,
        ]);
        await app.query("SELECT set_config('app.role', 'admin', true)");
        return await app.query(sql, params);
      } finally {
        await app.query("ROLLBACK").catch(() => {});
      }
    }
    try {
      // Each rejected insert aborts its transaction, so use one transaction
      // per attempt rather than sharing a session state across both.
      await expect(
        attemptAsTenantA(
          `INSERT INTO "package" (id, "tenantId", code, name, price, "updatedAt")
           VALUES ($1, $2, $3, 'FOREIGN PKG', '10.00', now())`,
          [`pkg-${randomUUID()}`, isoTenantB, `X-${randomUUID()}`],
        ),
      ).rejects.toMatchObject({ code: "42501" });

      await expect(
        attemptAsTenantA(
          `INSERT INTO "package_study" (id, "tenantId", "packageId", "studyId")
           VALUES ($1, $2, $3, $4)`,
          [`ps-${randomUUID()}`, isoTenantB, packageA, studyA],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await app.end();
    }
  });

  it("quimia_app has full CRUD within its tenant on both tables", async () => {
    const cat = await seedCatalogs(owner, tenant);
    const study1 = await insertStudy(owner, tenant, cat);
    const study2 = await insertStudy(owner, tenant, cat);
    const packageId = `pkg-${randomUUID()}`;
    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [tenant]);
      await app.query("SELECT set_config('app.role', 'admin', true)");

      await app.query(
        `INSERT INTO "package" (id, "tenantId", code, name, price, "updatedAt")
         VALUES ($1, $2, $3, 'CRUD PACKAGE', '99.50', now())`,
        [packageId, tenant, `CRUD-${randomUUID()}`],
      );
      await app.query(
        `UPDATE "package" SET name = 'CRUD PACKAGE UPDATED' WHERE id = $1`,
        [packageId],
      );
      const { rows: pkgRows } = await app.query<{ name: string }>(
        `SELECT name FROM "package" WHERE id = $1`,
        [packageId],
      );
      expect(pkgRows).toEqual([{ name: "CRUD PACKAGE UPDATED" }]);

      const linkId = `ps-${randomUUID()}`;
      await app.query(
        `INSERT INTO "package_study" (id, "tenantId", "packageId", "studyId")
         VALUES ($1, $2, $3, $4)`,
        [linkId, tenant, packageId, study1],
      );
      await app.query(
        `UPDATE "package_study" SET "studyId" = $1 WHERE id = $2`,
        [study2, linkId],
      );
      const { rows: linkRows } = await app.query<{ studyId: string }>(
        `SELECT "studyId" FROM "package_study" WHERE id = $1`,
        [linkId],
      );
      expect(linkRows).toEqual([{ studyId: study2 }]);

      await app.query(`DELETE FROM "package_study" WHERE id = $1`, [linkId]);
      await app.query(`DELETE FROM "package" WHERE id = $1`, [packageId]);
      const { rows: after } = await app.query(
        `SELECT id FROM "package" WHERE id = $1`,
        [packageId],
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
