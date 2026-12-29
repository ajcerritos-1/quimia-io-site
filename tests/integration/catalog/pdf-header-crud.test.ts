/**
 * Story 2.6 (slice 2/2) — PDF header save action + queries against a REAL
 * Postgres database with no mocks (RLS/audit evidence requires real Postgres,
 * `fileParallelism: false`).
 *
 * Covers:
 * - first save on a fresh tenant creates the row and writes `PDF_HEADER_CREATED`
 *   (`entity: "PdfHeader"`, `before: null`, snapshot without binary bytes,
 *   author + timestamp), storing exact logo bytes with sniffed MIME + filename
 * - subsequent save updates the single row and writes `PDF_HEADER_UPDATED`
 *   before/after; text-only save preserves the existing logo; new logo replaces
 *   bytes+MIME; `removeLogo` clears logo columns
 * - text validation 400s (empty/whitespace labName, max lengths) and logo
 *   validation 400s (invalid bytes, empty, oversized) change nothing and write
 *   no audit entry
 * - optional fields trim and blank values normalize to null
 * - non-admin save → 403 + `PDF_HEADER_ADMIN_ACTION_DENIED` with
 *   `attemptedAction: "PDF_HEADER_SAVE"`, no row/audit change
 * - `getPdfHeader` returns null for unconfigured tenants, serialized fields +
 *   `data:image/png;base64,...` after save, and never leaks another tenant's
 *   header; `countPdfHeaders` returns 0/1 for the caller's tenant only
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { runWithContext } from "../../../src/shared/context/request-context";
import {
  PNG_LOGO_BASE64,
  PNG_LOGO_BYTES,
  asTenant,
  createTenant,
  insertPdfHeader,
  readPdfHeader,
} from "./pdf-header-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56,
  0x50, 0x38, 0x20,
]);

let owner: Client;
let tenantA: string;
let tenantB: string;
let adminHeaders: Headers;
let adminUserId: string;
let quimicoHeaders: Headers;
let quimicoUserId: string;
let recepcionistaHeaders: Headers;
let recepcionistaUserId: string;

async function seedUser(
  tenantId: string,
  role: "admin" | "quimico" | "recepcionista",
  passwordHash: string,
): Promise<{ userId: string; email: string }> {
  const userId = `user-pdfh-${randomUUID()}`;
  const email = `pdfh-${randomUUID()}@example.com`;
  await owner.query(
    `INSERT INTO "user" (id, "tenantId", email, nickname, name, role, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [
      userId,
      tenantId,
      email,
      `pdfh${randomUUID().slice(0, 8)}`,
      "PDF Header User",
      role,
    ],
  );
  await owner.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [`account-pdfh-${randomUUID()}`, userId, userId, passwordHash],
  );
  return { userId, email };
}

async function signIn(email: string, tenantId: string): Promise<Headers> {
  const { auth } = await import("../../../src/modules/auth/server/auth");
  const { headers: setHeaders } = await runWithContext(
    {
      requestId: `req-signin-${randomUUID()}`,
      tenant: { tenantId, role: "anonymous" },
    },
    () =>
      auth.api.signInEmail({
        body: { email, password: PASSWORD },
        returnHeaders: true,
      }),
  );
  const cookieHeader = setHeaders
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie: cookieHeader });
}

function req(headers: Headers, tenantId: string) {
  return { headers, tenantId, requestId: `req-${randomUUID()}` };
}

function headerPayload(overrides: Record<string, unknown> = {}) {
  return {
    labName: "Laboratorio Clínico Quimia",
    address: "Av. Reforma 123\nCDMX",
    phone: "55 1234 5678",
    legalCaptions: "Este resultado no debe utilizarse para diagnóstico\nNOM-024",
    responsibleName: "Dra. Ana Pérez",
    responsibleLicense: "1234567",
    ...overrides,
  } as Record<string, unknown>;
}

async function auditRowsFor(entityId: string, action?: string) {
  const { rows } = action
    ? await owner.query(
        `SELECT entity, "entityId", action, before, after, "actorUserId", "createdAt"
           FROM "audit_log" WHERE "entityId" = $1 AND action = $2
          ORDER BY "createdAt" ASC`,
        [entityId, action],
      )
    : await owner.query(
        `SELECT entity, "entityId", action, before, after, "actorUserId", "createdAt"
           FROM "audit_log" WHERE "entityId" = $1 ORDER BY "createdAt" ASC`,
        [entityId],
      );
  return rows;
}

async function headerRowsOf(tenantId: string) {
  const { rows } = await asTenant(owner, tenantId, (c) =>
    c.query<{ id: string; labName: string; phone: string | null }>(
      `SELECT id, "labName", phone FROM "pdf_header"`,
    ),
  );
  return rows;
}

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();

  tenantA = await createTenant(owner, "pdf-header-crud-a");
  tenantB = await createTenant(owner, "pdf-header-crud-b");

  const passwordHash = await hashPassword(PASSWORD);

  const admin = await seedUser(tenantA, "admin", passwordHash);
  adminUserId = admin.userId;
  adminHeaders = await signIn(admin.email, tenantA);

  const quimico = await seedUser(tenantA, "quimico", passwordHash);
  quimicoUserId = quimico.userId;
  quimicoHeaders = await signIn(quimico.email, tenantA);

  const recepcionista = await seedUser(tenantA, "recepcionista", passwordHash);
  recepcionistaUserId = recepcionista.userId;
  recepcionistaHeaders = await signIn(recepcionista.email, tenantA);
});

afterAll(async () => {
  await owner.end();
});

describe("savePdfHeader — create, audit, update, logo lifecycle", () => {
  it("first save creates the row and audits PDF_HEADER_CREATED with parsed logo metadata and no binary in JSON", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );

    const result = await savePdfHeader(
      {
        ...(headerPayload() as {
          labName: string;
          address: string;
          phone: string;
          legalCaptions: string;
          responsibleName: string;
          responsibleLicense: string;
        }),
        logo: { data: PNG_LOGO_BYTES, fileName: "logo.png" },
      },
      req(adminHeaders, tenantA),
    );

    const row = await readPdfHeader(owner, tenantA, result.id);
    expect(row).toMatchObject({
      tenantId: tenantA,
      labName: "Laboratorio Clínico Quimia",
      address: "Av. Reforma 123\nCDMX",
      phone: "55 1234 5678",
      legalCaptions: "Este resultado no debe utilizarse para diagnóstico\nNOM-024",
      responsibleName: "Dra. Ana Pérez",
      responsibleLicense: "1234567",
      logoMimeType: "image/png",
      logoFileName: "logo.png",
    });
    expect(Buffer.compare(row.logoData!, PNG_LOGO_BYTES)).toBe(0);
    expect(await headerRowsOf(tenantA)).toHaveLength(1);

    const audit = await auditRowsFor(result.id, "PDF_HEADER_CREATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "PdfHeader",
      entityId: result.id,
      action: "PDF_HEADER_CREATED",
      before: null,
      after: {
        labName: "Laboratorio Clínico Quimia",
        address: "Av. Reforma 123\nCDMX",
        phone: "55 1234 5678",
        legalCaptions:
          "Este resultado no debe utilizarse para diagnóstico\nNOM-024",
        responsibleName: "Dra. Ana Pérez",
        responsibleLicense: "1234567",
        hasLogo: true,
        logoMimeType: "image/png",
        logoFileName: "logo.png",
      },
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();
    expect(Number.isNaN(new Date(audit[0].createdAt).getTime())).toBe(false);
    expect(Object.keys(audit[0].after).sort()).toEqual(
      [
        "labName",
        "address",
        "phone",
        "legalCaptions",
        "responsibleName",
        "responsibleLicense",
        "hasLogo",
        "logoMimeType",
        "logoFileName",
      ].sort(),
    );
    expect(Object.keys(audit[0].after)).not.toContain("logoData");
  });

  it("subsequent save updates the same row, preserves the logo when no file is sent, and audits PDF_HEADER_UPDATED before/after", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );
    const beforeRows = await headerRowsOf(tenantA);
    expect(beforeRows).toHaveLength(1);
    const id = beforeRows[0].id;

    const result = await savePdfHeader(
      {
        ...(headerPayload({
          labName: "Laboratorio Quimia Actualizado",
          phone: "55 9999 0000",
        }) as {
          labName: string;
          address: string;
          phone: string;
          legalCaptions: string;
          responsibleName: string;
          responsibleLicense: string;
        }),
      },
      req(adminHeaders, tenantA),
    );

    expect(result.id).toBe(id);
    expect(await headerRowsOf(tenantA)).toHaveLength(1);
    const row = await readPdfHeader(owner, tenantA, id);
    expect(row.labName).toBe("Laboratorio Quimia Actualizado");
    expect(row.phone).toBe("55 9999 0000");
    expect(row.logoMimeType).toBe("image/png");
    expect(row.logoFileName).toBe("logo.png");
    expect(Buffer.compare(row.logoData!, PNG_LOGO_BYTES)).toBe(0);

    const audit = await auditRowsFor(id, "PDF_HEADER_UPDATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "PdfHeader",
      entityId: id,
      action: "PDF_HEADER_UPDATED",
      before: {
        labName: "Laboratorio Clínico Quimia",
        phone: "55 1234 5678",
        hasLogo: true,
        logoMimeType: "image/png",
        logoFileName: "logo.png",
      },
      after: {
        labName: "Laboratorio Quimia Actualizado",
        phone: "55 9999 0000",
        hasLogo: true,
        logoMimeType: "image/png",
        logoFileName: "logo.png",
      },
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();
  });

  it("replaces a logo with JPEG/WebP and clears logo columns when removeLogo is set", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );
    const id = (await headerRowsOf(tenantA))[0].id;

    await savePdfHeader(
      {
        ...(headerPayload() as {
          labName: string;
          address: string;
          phone: string;
          legalCaptions: string;
          responsibleName: string;
          responsibleLicense: string;
        }),
        logo: { data: JPEG_BYTES, fileName: "firma.jpg" },
      },
      req(adminHeaders, tenantA),
    );
    let row = await readPdfHeader(owner, tenantA, id);
    expect(row.logoMimeType).toBe("image/jpeg");
    expect(row.logoFileName).toBe("firma.jpg");
    expect(Buffer.compare(row.logoData!, Buffer.from(JPEG_BYTES))).toBe(0);

    await savePdfHeader(
      {
        ...(headerPayload() as {
          labName: string;
          address: string;
          phone: string;
          legalCaptions: string;
          responsibleName: string;
          responsibleLicense: string;
        }),
        logo: { data: WEBP_BYTES, fileName: "logo.webp" },
      },
      req(adminHeaders, tenantA),
    );
    row = await readPdfHeader(owner, tenantA, id);
    expect(row.logoMimeType).toBe("image/webp");
    expect(row.logoFileName).toBe("logo.webp");

    await savePdfHeader(
      {
        ...(headerPayload() as {
          labName: string;
          address: string;
          phone: string;
          legalCaptions: string;
          responsibleName: string;
          responsibleLicense: string;
        }),
        removeLogo: true,
      },
      req(adminHeaders, tenantA),
    );
    row = await readPdfHeader(owner, tenantA, id);
    expect(row.logoData).toBeNull();
    expect(row.logoMimeType).toBeNull();
    expect(row.logoFileName).toBeNull();

    const updates = await auditRowsFor(id, "PDF_HEADER_UPDATED");
    const last = updates[updates.length - 1];
    expect(last.before).toMatchObject({
      hasLogo: true,
      logoMimeType: "image/webp",
      logoFileName: "logo.webp",
    });
    expect(last.after).toMatchObject({
      hasLogo: false,
      logoMimeType: null,
      logoFileName: null,
    });
  });

  it("trims text and normalizes blank optional fields to NULL in row and audit", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );
    const id = (await headerRowsOf(tenantA))[0].id;

    await savePdfHeader(
      {
        labName: "  LAB LIMPIO  ",
        address: "   ",
        phone: "",
        legalCaptions: "  \n  ",
        responsibleName: "  ",
        responsibleLicense: "",
      },
      req(adminHeaders, tenantA),
    );

    const row = await readPdfHeader(owner, tenantA, id);
    expect(row).toMatchObject({
      labName: "LAB LIMPIO",
      address: null,
      phone: null,
      legalCaptions: null,
      responsibleName: null,
      responsibleLicense: null,
      logoData: null,
      logoMimeType: null,
      logoFileName: null,
    });
    const updates = await auditRowsFor(id, "PDF_HEADER_UPDATED");
    expect(updates[updates.length - 1].after).toMatchObject({
      labName: "LAB LIMPIO",
      address: null,
      phone: null,
      legalCaptions: null,
      responsibleName: null,
      responsibleLicense: null,
      hasLogo: false,
    });
  });

  it("rejects invalid text and logo bytes with 400 field errors and changes nothing or writes audit", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );
    const id = (await headerRowsOf(tenantA))[0].id;
    const rowBefore = await readPdfHeader(owner, tenantA, id);
    const auditBefore = await auditRowsFor(id);

    const textCases: Array<{ overrides: Record<string, unknown>; field: string }> = [
      { overrides: { labName: "" }, field: "labName" },
      { overrides: { labName: "   " }, field: "labName" },
      { overrides: { labName: "a".repeat(151) }, field: "labName" },
      { overrides: { address: "a".repeat(301) }, field: "address" },
      { overrides: { phone: "a".repeat(51) }, field: "phone" },
      { overrides: { legalCaptions: "a".repeat(1001) }, field: "legalCaptions" },
      { overrides: { responsibleName: "a".repeat(151) }, field: "responsibleName" },
      { overrides: { responsibleLicense: "a".repeat(51) }, field: "responsibleLicense" },
    ];
    for (const { overrides, field } of textCases) {
      await expect(
        savePdfHeader(
          headerPayload(overrides) as never,
          req(adminHeaders, tenantA),
        ),
        `text case ${field}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { [field]: expect.any(Array) } },
      });
    }

    const invalidLogos: Array<{ bytes: Uint8Array; label: string }> = [
      { bytes: new TextEncoder().encode("not an image"), label: "text" },
      { bytes: new TextEncoder().encode("<svg></svg>"), label: "svg" },
      { bytes: new Uint8Array(), label: "empty" },
      {
        bytes: (() => {
          const over = new Uint8Array(512 * 1024 + 1);
          over.set(PNG_LOGO_BYTES);
          return over;
        })(),
        label: "oversized",
      },
    ];
    for (const { bytes, label } of invalidLogos) {
      await expect(
        savePdfHeader(
          {
            ...headerPayload(),
            logo: { data: bytes, fileName: `${label}.png` },
          } as never,
          req(adminHeaders, tenantA),
        ),
        `logo case ${label}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { logo: expect.any(Array) } },
      });
    }

    const rowAfter = await readPdfHeader(owner, tenantA, id);
    expect(rowAfter).toEqual(rowBefore);
    expect(await auditRowsFor(id)).toHaveLength(auditBefore.length);
  });

  it("denies non-admin saves with 403 and logs PDF_HEADER_ADMIN_ACTION_DENIED with attemptedAction PDF_HEADER_SAVE", async () => {
    const { savePdfHeader } = await import(
      "../../../src/modules/pdf-header/server/save-pdf-header.action"
    );
    const rowBefore = (await headerRowsOf(tenantA))[0];
    const auditCountBefore = (await auditRowsFor(rowBefore.id)).length;

    for (const headers of [quimicoHeaders, recepcionistaHeaders]) {
      await expect(
        savePdfHeader(
          headerPayload() as never,
          req(headers, tenantA),
        ),
      ).rejects.toMatchObject({ status: 403 });
    }

    for (const userId of [quimicoUserId, recepcionistaUserId]) {
      const { rows } = await owner.query(
        `SELECT entity, action, after FROM "audit_log"
          WHERE "actorUserId" = $1 AND action = 'PDF_HEADER_ADMIN_ACTION_DENIED'`,
        [userId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity: "PdfHeader",
        action: "PDF_HEADER_ADMIN_ACTION_DENIED",
        after: { attemptedAction: "PDF_HEADER_SAVE" },
      });
    }

    const rowAfter = (await headerRowsOf(tenantA))[0];
    expect(rowAfter).toEqual(rowBefore);
    expect(await auditRowsFor(rowBefore.id)).toHaveLength(auditCountBefore);
  });
});

describe("PDF header queries — serialization, tenant scope, count", () => {
  it("returns null and count 0 for an unconfigured tenant", async () => {
    const fresh = await createTenant(owner, "pdf-header-query-fresh");
    const { getPdfHeader, countPdfHeaders } = await import(
      "../../../src/modules/pdf-header/server/pdf-header-queries"
    );
    await expect(
      getPdfHeader({ tenantId: fresh, role: "admin" }),
    ).resolves.toBeNull();
    await expect(
      countPdfHeaders({ tenantId: fresh, role: "admin" }),
    ).resolves.toBe(0);
  });

  it("returns serialized fields with logo data URL and count 1 for a configured tenant, never leaking another tenant", async () => {
    const readTenant = await createTenant(owner, "pdf-header-query-read");
    const otherTenant = await createTenant(owner, "pdf-header-query-other");
    await insertPdfHeader(owner, readTenant, {
      labName: "LAB CONFIGURADO",
      address: "Calle 1\nCDMX",
      phone: "55 0000 1111",
      legalCaptions: "Leyenda legal",
      responsibleName: "Q.F.B. Luis",
      responsibleLicense: "7654321",
      logoData: PNG_LOGO_BYTES,
      logoMimeType: "image/png",
      logoFileName: "logo.png",
    });
    await insertPdfHeader(owner, tenantB, {
      labName: "LAB AJENO",
      logoData: PNG_LOGO_BYTES,
      logoMimeType: "image/png",
      logoFileName: "ajeno.png",
    });

    const { getPdfHeader, countPdfHeaders } = await import(
      "../../../src/modules/pdf-header/server/pdf-header-queries"
    );
    const config = await getPdfHeader({ tenantId: readTenant, role: "admin" });
    expect(config).toMatchObject({
      labName: "LAB CONFIGURADO",
      address: "Calle 1\nCDMX",
      phone: "55 0000 1111",
      legalCaptions: "Leyenda legal",
      responsibleName: "Q.F.B. Luis",
      responsibleLicense: "7654321",
      hasLogo: true,
      logoSrc: `data:image/png;base64,${PNG_LOGO_BASE64}`,
      logoFileName: "logo.png",
      isConfigured: true,
    });
    expect(config?.logoSrc?.startsWith("data:image/png;base64,")).toBe(true);
    await expect(
      countPdfHeaders({ tenantId: readTenant, role: "admin" }),
    ).resolves.toBe(1);
    await expect(
      countPdfHeaders({ tenantId: otherTenant, role: "admin" }),
    ).resolves.toBe(0);
    await expect(
      getPdfHeader({ tenantId: otherTenant, role: "admin" }),
    ).resolves.toBeNull();
  });

  it("returns hasLogo false and logoSrc null for a configured header without a logo", async () => {
    const tenant = await createTenant(owner, "pdf-header-query-nologo");
    await insertPdfHeader(owner, tenant, { labName: "SOLO TEXTO" });
    const { getPdfHeader, countPdfHeaders } = await import(
      "../../../src/modules/pdf-header/server/pdf-header-queries"
    );
    const config = await getPdfHeader({ tenantId: tenant, role: "admin" });
    expect(config).toMatchObject({
      labName: "SOLO TEXTO",
      hasLogo: false,
      logoSrc: null,
      logoFileName: null,
      isConfigured: true,
    });
    await expect(
      countPdfHeaders({ tenantId: tenant, role: "admin" }),
    ).resolves.toBe(1);
  });
});
