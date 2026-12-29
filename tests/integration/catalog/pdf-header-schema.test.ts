/**
 * Story 2.6 (Slice 1/2) — `pdf_header` schema contract on a real Postgres
 * database with no mocks. Proves exact columns and order, required/nullable
 * split, timestamp defaults, one row per tenant (`tenantId` unique), PNG bytea
 * round-trip + logo-less rows, cuid2 ids through `scoped()`, no seed data in
 * the migration, and a fresh tenant having no header row.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  PNG_LOGO_BYTES,
  createTenant,
  insertPdfHeader,
  readPdfHeader,
} from "./pdf-header-fixtures";

const PDF_HEADER_COLUMNS = [
  "id",
  "tenantId",
  "labName",
  "address",
  "phone",
  "legalCaptions",
  "responsibleName",
  "responsibleLicense",
  "logoData",
  "logoMimeType",
  "logoFileName",
  "createdAt",
  "updatedAt",
];
const NULLABLE_COLUMNS = [
  "address",
  "phone",
  "legalCaptions",
  "responsibleName",
  "responsibleLicense",
  "logoData",
  "logoMimeType",
  "logoFileName",
];

let owner: Client;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = await createTenant(owner, "pdf-header-schema-a");
  tenantB = await createTenant(owner, "pdf-header-schema-b");
});

afterAll(async () => {
  await owner.end();
});

async function columnsOf(
  table: string,
): Promise<Array<{ name: string; nullable: boolean; dataType: string }>> {
  const { rows } = await owner.query<{
    column_name: string;
    is_nullable: string;
    data_type: string;
  }>(
    `SELECT column_name, is_nullable, data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [table],
  );
  return rows.map((r) => ({
    name: r.column_name,
    nullable: r.is_nullable === "YES",
    dataType: r.data_type,
  }));
}

describe("pdf_header — structure", () => {
  it("pdf_header has exactly the 13 locked columns, in contract order", async () => {
    const cols = await columnsOf("pdf_header");
    expect(cols.map((c) => c.name)).toEqual([...PDF_HEADER_COLUMNS]);
  });

  it("only address, phone, legalCaptions, responsible fields, and logo columns are nullable", async () => {
    const cols = await columnsOf("pdf_header");
    const nullable = cols.filter((c) => c.nullable).map((c) => c.name);
    expect(nullable).toEqual([...NULLABLE_COLUMNS]);
  });

  it("logoData is stored as bytea", async () => {
    const cols = await columnsOf("pdf_header");
    const logo = cols.find((c) => c.name === "logoData");
    expect(logo?.dataType).toBe("bytea");
  });
});

describe("pdf_header — one row per tenant and logo bytes", () => {
  it("a second row for the same tenant is rejected with 23505 and keeps the original", async () => {
    const tenant = await createTenant(owner, "pdf-header-schema-uniq");
    const id = await insertPdfHeader(owner, tenant, { labName: "PRIMERO" });
    await expect(
      insertPdfHeader(owner, tenant, { labName: "SEGUNDO" }),
    ).rejects.toMatchObject({ code: "23505" });
    const row = await readPdfHeader(owner, tenant, id);
    expect(row.labName).toBe("PRIMERO");
  });

  it("different tenants each have their own header", async () => {
    const idA = await insertPdfHeader(owner, tenantA, { labName: "LAB A" });
    const idB = await insertPdfHeader(owner, tenantB, { labName: "LAB B" });
    expect(idA).not.toBe(idB);
    expect((await readPdfHeader(owner, tenantA, idA)).labName).toBe("LAB A");
    expect((await readPdfHeader(owner, tenantB, idB)).labName).toBe("LAB B");
  });

  it("PNG logo bytes and metadata round-trip exactly", async () => {
    const tenant = await createTenant(owner, "pdf-header-schema-logo");
    const id = await insertPdfHeader(owner, tenant, {
      labName: "LAB LOGO",
      logoData: PNG_LOGO_BYTES,
      logoMimeType: "image/png",
      logoFileName: "logo.png",
    });
    const row = await readPdfHeader(owner, tenant, id);
    expect(row.logoData).not.toBeNull();
    expect(Buffer.compare(row.logoData!, PNG_LOGO_BYTES)).toBe(0);
    expect(row.logoMimeType).toBe("image/png");
    expect(row.logoFileName).toBe("logo.png");
  });

  it("a header with only id, tenantId and labName is valid and leaves optional columns NULL", async () => {
    const tenant = await createTenant(owner, "pdf-header-schema-min");
    const id = await insertPdfHeader(owner, tenant, { labName: "LAB MIN" });
    const row = await readPdfHeader(owner, tenant, id);
    expect(row).toMatchObject({
      id,
      tenantId: tenant,
      labName: "LAB MIN",
      address: null,
      phone: null,
      legalCaptions: null,
      responsibleName: null,
      responsibleLicense: null,
      logoData: null,
      logoMimeType: null,
      logoFileName: null,
    });
  });

  it("createdAt and updatedAt are populated on insert", async () => {
    const tenant = await createTenant(owner, "pdf-header-schema-ts");
    const id = await insertPdfHeader(owner, tenant);
    const { rows } = await owner.query<{ createdAt: Date; updatedAt: Date }>(
      `SELECT "createdAt", "updatedAt" FROM "pdf_header" WHERE id = $1`,
      [id],
    );
    expect(rows[0].createdAt).toBeInstanceOf(Date);
    expect(rows[0].updatedAt).toBeInstanceOf(Date);
  });

  it("creates a cuid2 id and round-trips Bytes through the scoped() Prisma wrapper", async () => {
    const tenant = await createTenant(owner, "pdf-header-schema-scoped");
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: tenant, role: "admin" });
    const created = await db.pdfHeader.create({
      data: {
        tenantId: tenant,
        labName: "SCOPED LAB",
        address: "Av. Reforma 123",
        logoData: PNG_LOGO_BYTES,
        logoMimeType: "image/png",
        logoFileName: "logo.png",
      },
    });
    expect(created.id).toMatch(/^[a-z0-9]{24}$/);
    const read = await db.pdfHeader.findUnique({ where: { id: created.id } });
    expect(read?.labName).toBe("SCOPED LAB");
    expect(Buffer.from(read!.logoData!).equals(PNG_LOGO_BYTES)).toBe(true);
  });

  it("the _pdf_header migration contains no INSERT or COPY statements", () => {
    const migrationsDir = join(process.cwd(), "prisma", "migrations");
    const migrationDir = readdirSync(migrationsDir).find((d) =>
      d.endsWith("_pdf_header"),
    );
    expect(migrationDir, "the _pdf_header migration exists").toBeDefined();
    const sql = readFileSync(
      join(migrationsDir, migrationDir!, "migration.sql"),
      "utf8",
    );
    expect(sql).not.toMatch(/INSERT\s+INTO/i);
    expect(sql).not.toMatch(/^\s*COPY\b/im);
  });

  it("a fresh tenant starts with no pdf_header row through the scoped app role", async () => {
    const fresh = await createTenant(owner, `pdf-header-schema-fresh-${randomUUID().slice(0, 6)}`);
    const { scoped } = await import("../../../src/shared/db");
    const db = scoped({ tenantId: fresh, role: "admin" });
    await expect(db.pdfHeader.count()).resolves.toBe(0);
    await expect(db.pdfHeader.findFirst()).resolves.toBeNull();
  });
});
