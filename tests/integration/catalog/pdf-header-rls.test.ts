/**
 * Story 2.6 (Slice 1/2) — RLS on `pdf_header` on a real Postgres database
 * with no mocks. Proves ENABLE + FORCE RLS and the `tenant_isolation` policy,
 * `quimia_app` grants, fail-closed unscoped reads, cross-tenant isolation,
 * WITH CHECK rejection (42501), and full `quimia_app` CRUD within its tenant
 * including updating `logoData`.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  PNG_LOGO_BYTES,
  createTenant,
  insertPdfHeader,
} from "./pdf-header-fixtures";

let owner: Client;
let tenant: string;
let isoTenantA: string;
let isoTenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenant = await createTenant(owner, "pdf-header-rls");
  isoTenantA = await createTenant(owner, "pdf-header-rls-iso-a");
  isoTenantB = await createTenant(owner, "pdf-header-rls-iso-b");
});

afterAll(async () => {
  await owner.end();
});

async function appClient(): Promise<Client> {
  const app = new Client({ connectionString: inject("appDatabaseUrl") });
  await app.connect();
  return app;
}

describe("pdf_header RLS contract", () => {
  it("has ENABLE + FORCE RLS and a tenant_isolation policy reading app.tenant_id", async () => {
    const { rows: classRows } = await owner.query<{
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relrowsecurity, relforcerowsecurity FROM pg_class
       WHERE relname = 'pdf_header' AND relnamespace = 'public'::regnamespace`,
    );
    expect(classRows).toHaveLength(1);
    expect(classRows[0].relrowsecurity).toBe(true);
    expect(classRows[0].relforcerowsecurity).toBe(true);

    const { rows: policies } = await owner.query<{
      policyname: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `SELECT policyname, qual, with_check FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'pdf_header'`,
    );
    const isolation = policies.filter((p) => p.policyname === "tenant_isolation");
    expect(isolation).not.toHaveLength(0);
    expect(isolation.some((p) => p.qual?.includes("app.tenant_id"))).toBe(true);
    expect(isolation.some((p) => p.with_check?.includes("app.tenant_id"))).toBe(true);
  });

  it("quimia_app has SELECT/INSERT/UPDATE/DELETE grants on pdf_header", async () => {
    const { rows } = await owner.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE grantee = 'quimia_app' AND table_schema = 'public' AND table_name = 'pdf_header'`,
    );
    const privileges = rows.map((r) => r.privilege_type).sort();
    expect(privileges).toEqual(
      expect.arrayContaining(["SELECT", "INSERT", "UPDATE", "DELETE"]),
    );
  });

  it("an unscoped app-role SELECT is fail-closed", async () => {
    await insertPdfHeader(owner, tenant);
    const app = await appClient();
    try {
      const { rows } = await app.query(`SELECT id FROM "pdf_header"`);
      expect(rows).toHaveLength(0);
    } finally {
      await app.end();
    }
  });

  it("tenant A's scoped session never sees tenant B's row", async () => {
    await insertPdfHeader(owner, isoTenantA, { labName: "A LAB" });
    await insertPdfHeader(owner, isoTenantB, { labName: "B LAB" });

    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        isoTenantA,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");
      const { rows } = await app.query<{ tenantId: string; labName: string }>(
        `SELECT "tenantId", "labName" FROM "pdf_header"`,
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.tenantId === isoTenantA)).toBe(true);
      expect(rows.some((r) => r.labName === "B LAB")).toBe(false);
      await app.query("COMMIT");
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("tenant A's scoped session cannot insert a tenant-B row (WITH CHECK 42501)", async () => {
    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        isoTenantA,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");
      await expect(
        app.query(
          `INSERT INTO "pdf_header" (id, "tenantId", "labName", "updatedAt")
           VALUES ($1, $2, 'FOREIGN HEADER', now())`,
          [`pdfh-${randomUUID()}`, isoTenantB],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await app.query("ROLLBACK").catch(() => {});
      await app.end();
    }
  });

  it("quimia_app has full CRUD within its tenant including updating logoData", async () => {
    const crudTenant = await createTenant(owner, "pdf-header-rls-crud");
    const id = `pdfh-${randomUUID()}`;
    const app = await appClient();
    try {
      await app.query("BEGIN");
      await app.query("SELECT set_config('app.tenant_id', $1, true)", [
        crudTenant,
      ]);
      await app.query("SELECT set_config('app.role', 'admin', true)");

      await app.query(
        `INSERT INTO "pdf_header" (id, "tenantId", "labName", "updatedAt")
         VALUES ($1, $2, 'CRUD HEADER', now())`,
        [id, crudTenant],
      );
      await app.query(
        `UPDATE "pdf_header"
            SET "labName" = 'CRUD HEADER UPDATED',
                "logoData" = $2,
                "logoMimeType" = 'image/png',
                "logoFileName" = 'logo.png'
          WHERE id = $1`,
        [id, PNG_LOGO_BYTES],
      );
      const { rows } = await app.query<{
        labName: string;
        logoData: Buffer | null;
        logoMimeType: string | null;
      }>(
        `SELECT "labName", "logoData", "logoMimeType" FROM "pdf_header" WHERE id = $1`,
        [id],
      );
      expect(rows).toEqual([
        {
          labName: "CRUD HEADER UPDATED",
          logoData: PNG_LOGO_BYTES,
          logoMimeType: "image/png",
        },
      ]);

      await app.query(`DELETE FROM "pdf_header" WHERE id = $1`, [id]);
      const { rows: after } = await app.query(
        `SELECT id FROM "pdf_header" WHERE id = $1`,
        [id],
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
