/**
 * Story 2.3 (change 2/2), Phase 3 — Analyte plain server actions + typed
 * queries against a REAL ephemeral Neon branch (no mocked Prisma client:
 * RLS/audit evidence requires real Postgres, `fileParallelism: false`).
 *
 * Covers the Phase 3 contract from tasks.md:
 *
 * - create persists a NUMERIC analyte's unit and decimal precision and writes
 *   `ANALYTE_CREATED` atomically (one transaction, AD-4/AD-10)
 * - defaults (`decimals` 2, `isActive` true) and empty optionals → NULL
 * - duplicate `(tenantId, code)` → 409 `CODE_IN_USE`, no extra row/audit;
 *   same code in another tenant is allowed; duplicate name is allowed
 * - calculated formula: syntax + every referenced code exists in the tenant
 *   (cross-tenant codes are unknown), self-reference rejected, missing formula
 *   rejected, malformed formula rejected, no evaluation on save
 * - update revalidates the formula, audits `ANALYTE_UPDATED` before/after,
 *   clears the formula when switching away from `CALCULATION`, 404 on
 *   unknown/cross-tenant id, 409 on duplicate code
 * - lifecycle `ANALYTE_DEACTIVATED` / `ANALYTE_REACTIVATED`, no-op when already
 *   in state, 404 on unknown/cross-tenant id
 * - non-admin create/update/deactivate/reactivate → 403 +
 *   `CATALOG_ADMIN_ACTION_DENIED` (entity `Analyte`, attempted action)
 * - `listAnalyteRows` is tenant-scoped and name-ordered; `countActiveAnalytes`
 *   counts only active rows
 *
 * Session/seeding pattern mirrors `study-crud.test.ts`: seed tenants and users
 * through the owner client, sign in exactly ONCE per role in `beforeAll`.
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { runWithContext } from "../../../src/shared/context/request-context";
import type {
  CreateAnalyteInput,
  UpdateAnalyteInput,
} from "../../../src/modules/catalog/analyte-schemas";
import { createTenant, insertAnalyte } from "./analyte-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";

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
  const userId = `user-analytecrud-${randomUUID()}`;
  const email = `analytecrud-${randomUUID()}@example.com`;
  await owner.query(
    `INSERT INTO "user" (id, "tenantId", email, nickname, name, role, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [
      userId,
      tenantId,
      email,
      `analytecrud${randomUUID().slice(0, 8)}`,
      "Analyte CRUD User",
      role,
    ],
  );
  await owner.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [`account-analytecrud-${randomUUID()}`, userId, userId, passwordHash],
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

/** Identifier-safe unique suffix (`[A-F0-9]`, prefixed by a letter). */
function identSuffix(): string {
  return randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** Full, valid numeric create payload with unique code/name. */
function analytePayload(
  overrides: Partial<CreateAnalyteInput> = {},
): CreateAnalyteInput {
  const suffix = identSuffix();
  return {
    code: `AN_${suffix}`,
    name: `ANALITO ${suffix}`,
    description: "",
    type: "NUMERIC",
    unit: "mg/dL",
    decimals: "1",
    defaultValue: "",
    formula: "",
    ...overrides,
  };
}

async function auditRowsFor(entityId: string, action?: string) {
  const { rows } = action
    ? await owner.query(
        `SELECT entity, "entityId", action, before, after, "actorUserId"
           FROM "audit_log" WHERE "entityId" = $1 AND action = $2`,
        [entityId, action],
      )
    : await owner.query(
        `SELECT entity, "entityId", action, before, after, "actorUserId"
           FROM "audit_log" WHERE "entityId" = $1`,
        [entityId],
      );
  return rows;
}

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();

  tenantA = await createTenant(owner, "analyte-crud-a");
  tenantB = await createTenant(owner, "analyte-crud-b");

  // One scrypt hash reused by the three seeded users (same password).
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

describe("analyte plain actions + typed queries (Phase 3 — CRUD, formula, audit, tenant scope)", () => {
  it("createAnalyte persists a NUMERIC analyte's unit and decimals with ANALYTE_CREATED", async () => {
    const input = analytePayload({
      description: "Glucosa en ayuno",
      unit: "mg/dL",
      decimals: "1",
      defaultValue: "90",
    });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const result = await createAnalyte(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT code, name, description, type::text AS type, unit, decimals,
              "defaultValue", formula, "isActive", "tenantId"
         FROM "analyte" WHERE id = $1`,
      [result.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      code: input.code,
      name: input.name,
      description: "Glucosa en ayuno",
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: 1,
      defaultValue: "90",
      formula: null,
      isActive: true,
      tenantId: tenantA,
    });

    const audit = await auditRowsFor(result.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Analyte",
      entityId: result.id,
      action: "ANALYTE_CREATED",
      before: null,
      actorUserId: adminUserId,
    });
    expect(audit[0].after).toEqual({
      code: input.code,
      name: input.name,
      description: "Glucosa en ayuno",
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: 1,
      defaultValue: "90",
      formula: null,
      isActive: true,
    });
  });

  it("createAnalyte defaults decimals to 2, isActive to true, and normalizes empty optionals to NULL", async () => {
    const payload = analytePayload({
      type: "TEXT",
      description: "",
      unit: "",
      defaultValue: "",
      formula: "",
    });
    delete (payload as Record<string, unknown>).decimals;
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const result = await createAnalyte(payload, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT type::text AS type, description, unit, decimals,
              "defaultValue", formula, "isActive"
         FROM "analyte" WHERE id = $1`,
      [result.id],
    );
    expect(rows[0]).toEqual({
      type: "TEXT",
      description: null,
      unit: null,
      decimals: 2,
      defaultValue: null,
      formula: null,
      isActive: true,
    });
  });

  it("createAnalyte rejects a duplicate (tenantId, code) with 409 and writes no row or audit", async () => {
    const code = `DUP_${identSuffix()}`;
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const first = await createAnalyte(
      analytePayload({ code }),
      req(adminHeaders, tenantA),
    );

    await expect(
      createAnalyte(analytePayload({ code }), req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "CODE_IN_USE", status: 409 });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, code],
    );
    expect(rows[0].count).toBe(1);

    const audit = await auditRowsFor(first.id, "ANALYTE_CREATED");
    expect(audit).toHaveLength(1);
    const { rows: auditsForDuplicate } = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "audit_log"
        WHERE entity = 'Analyte' AND action = 'ANALYTE_CREATED' AND after->>'code' = $1 AND "tenantId" = $2`,
      [code, tenantA],
    );
    expect(auditsForDuplicate[0].count).toBe(1);
  });

  it("createAnalyte allows the same code in another tenant and a duplicate name", async () => {
    const code = `XT_${identSuffix()}`;
    const foreignId = await insertAnalyte(owner, tenantB, {
      code,
      name: "TENANT B ANALYTE",
    });
    const name = `SHARED NAME ${identSuffix()}`;
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const created = await createAnalyte(
      analytePayload({ code, name }),
      req(adminHeaders, tenantA),
    );
    expect(created.id).not.toBe(foreignId);

    const second = await createAnalyte(
      analytePayload({ name }),
      req(adminHeaders, tenantA),
    );
    expect(second.id).not.toBe(created.id);

    const { rows: localRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, code],
    );
    expect(localRows[0].count).toBe(1);
    const { rows: foreignRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantB, code],
    );
    expect(foreignRows[0].count).toBe(1);
    const { rows: nameRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND name = $2',
      [tenantA, name],
    );
    expect(nameRows[0].count).toBe(2);
  });

  it("createAnalyte accepts a CALCULATION formula that references existing tenant codes", async () => {
    const suffix = identSuffix();
    const gluCode = `GLU_${suffix}`;
    const creaCode = `CREA_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: gluCode, name: "GLUCOSA" });
    await insertAnalyte(owner, tenantA, { code: creaCode, name: "CREATININA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const input = analytePayload({
      type: "CALCULATION",
      unit: "mL/min",
      formula: ` (${gluCode} * 175) / ${creaCode} `,
    });
    const result = await createAnalyte(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT type::text AS type, formula FROM "analyte" WHERE id = $1`,
      [result.id],
    );
    expect(rows[0]).toEqual({
      type: "CALCULATION",
      formula: `(${gluCode} * 175) / ${creaCode}`,
    });

    const audit = await auditRowsFor(result.id, "ANALYTE_CREATED");
    expect(audit).toHaveLength(1);
    expect(audit[0].after.formula).toBe(`(${gluCode} * 175) / ${creaCode}`);
  });

  it("createAnalyte rejects an unknown referenced code with a formula field error and writes nothing", async () => {
    const suffix = identSuffix();
    const knownCode = `GLU_${suffix}`;
    const missingCode = `NOEXISTE_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: knownCode, name: "GLUCOSA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const input = analytePayload({
      type: "CALCULATION",
      formula: `${knownCode} + ${missingCode}`,
    });

    await expect(
      createAnalyte(input, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: {
          formula: [expect.stringContaining(missingCode)],
        },
      },
    });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(rows[0].count).toBe(0);
    const { rows: auditRows } = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "audit_log" WHERE entity = 'Analyte' AND after->>'code' = $1`,
      [input.code],
    );
    expect(auditRows[0].count).toBe(0);
  });

  it("createAnalyte rejects a formula referencing a code that exists only in another tenant", async () => {
    const foreignCode = `XTB_${identSuffix()}`;
    await insertAnalyte(owner, tenantB, {
      code: foreignCode,
      name: "FOREIGN CODE",
    });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const input = analytePayload({
      type: "CALCULATION",
      formula: `${foreignCode} * 2`,
    });

    await expect(
      createAnalyte(input, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: {
          formula: [expect.stringContaining(foreignCode)],
        },
      },
    });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(rows[0].count).toBe(0);
  });

  it("createAnalyte rejects a self-referencing formula and malformed formulas without saving", async () => {
    const suffix = identSuffix();
    const refCode = `GLU_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: refCode, name: "GLUCOSA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const selfInput = analytePayload({ type: "CALCULATION" });
    const selfRef: CreateAnalyteInput = {
      ...selfInput,
      formula: `${String(selfInput.code)} + 1`,
    };
    const failedCodes: string[] = [String(selfRef.code)];
    await expect(
      createAnalyte(selfRef, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: {
          formula: [expect.stringContaining("propio código")],
        },
      },
    });

    for (const formula of [
      `${refCode} + * 2`,
      `ROUND(${refCode})`,
      `${refCode} + @`,
      `(${refCode} * 2`,
    ]) {
      const input = analytePayload({ type: "CALCULATION", formula });
      failedCodes.push(String(input.code));
      await expect(
        createAnalyte(input, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { formula: expect.any(Array) } },
      });
    }

    for (const code of failedCodes) {
      const { rows } = await owner.query(
        'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
        [tenantA, code],
      );
      expect(rows[0].count).toBe(0);
      const { rows: audits } = await owner.query(
        `SELECT COUNT(*)::int AS count FROM "audit_log" WHERE entity = 'Analyte' AND after->>'code' = $1`,
        [code],
      );
      expect(audits[0].count).toBe(0);
    }
  });

  it("createAnalyte rejects a missing/empty formula on CALCULATION and a formula on non-calculated types", async () => {
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const missingFormula = analytePayload({
      type: "CALCULATION",
      formula: "   ",
    });
    const nonCalculated = analytePayload({
      type: "NUMERIC",
      formula: "GLU + 1",
    });

    await expect(
      createAnalyte(missingFormula, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { formula: expect.any(Array) } },
    });

    await expect(
      createAnalyte(nonCalculated, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { formula: expect.any(Array) } },
    });

    for (const input of [missingFormula, nonCalculated]) {
      const { rows } = await owner.query(
        'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
        [tenantA, input.code],
      );
      expect(rows[0].count).toBe(0);
    }
  });

  it("createAnalyte does not evaluate the formula (division by zero is saved)", async () => {
    const suffix = identSuffix();
    const refCode = `GLU_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: refCode, name: "GLUCOSA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );

    const input = analytePayload({
      type: "CALCULATION",
      formula: `${refCode} / 0`,
    });
    const result = await createAnalyte(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT formula FROM "analyte" WHERE id = $1`,
      [result.id],
    );
    expect(rows[0].formula).toBe(`${refCode} / 0`);
  });

  it("updateAnalyte revalidates the formula on update and audits ANALYTE_UPDATED before/after", async () => {
    const suffix = identSuffix();
    const gluCode = `GLU_${suffix}`;
    const creaCode = `CREA_${suffix}`;
    const missingCode = `NOPE_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: gluCode, name: "GLUCOSA" });
    await insertAnalyte(owner, tenantA, { code: creaCode, name: "CREATININA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );

    const created = analytePayload({
      type: "CALCULATION",
      unit: "mL/min",
      formula: `${gluCode} / ${creaCode}`,
    });
    const createdResult = await createAnalyte(
      created,
      req(adminHeaders, tenantA),
    );

    const invalidUpdate: UpdateAnalyteInput = {
      ...created,
      id: createdResult.id,
      formula: `${gluCode} + ${missingCode}`,
    };
    await expect(
      updateAnalyte(invalidUpdate, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: { formula: [expect.stringContaining(missingCode)] },
      },
    });

    const { rows: unchanged } = await owner.query(
      `SELECT name, formula FROM "analyte" WHERE id = $1`,
      [createdResult.id],
    );
    expect(unchanged).toEqual([
      { name: created.name, formula: `${gluCode} / ${creaCode}` },
    ]);
    expect(await auditRowsFor(createdResult.id, "ANALYTE_UPDATED")).toHaveLength(0);

    const newName = `FILTRADO ${suffix}`;
    await updateAnalyte(
      {
        ...created,
        id: createdResult.id,
        name: newName,
        formula: `(${gluCode} * 175) / ${creaCode}`,
      },
      req(adminHeaders, tenantA),
    );

    const audit = await auditRowsFor(createdResult.id, "ANALYTE_UPDATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Analyte",
      entityId: createdResult.id,
      action: "ANALYTE_UPDATED",
      actorUserId: adminUserId,
    });
    expect(audit[0].before).toMatchObject({
      name: created.name,
      formula: `${gluCode} / ${creaCode}`,
      type: "CALCULATION",
    });
    expect(audit[0].after).toMatchObject({
      name: newName,
      formula: `(${gluCode} * 175) / ${creaCode}`,
      type: "CALCULATION",
    });
  });

  it("updateAnalyte rejects self-reference on update (including the analyte's previous code)", async () => {
    const suffix = identSuffix();
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );
    const input = analytePayload({ code: `SELF_${suffix}` });
    const created = await createAnalyte(input, req(adminHeaders, tenantA));

    await expect(
      updateAnalyte(
        {
          ...input,
          id: created.id,
          code: `NEW_${suffix}`,
          type: "CALCULATION",
          formula: `${input.code} + 1`,
        },
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { formula: expect.any(Array) } },
    });

    const { rows } = await owner.query(
      `SELECT code, type::text AS type, formula FROM "analyte" WHERE id = $1`,
      [created.id],
    );
    expect(rows[0]).toEqual({
      code: input.code,
      type: "NUMERIC",
      formula: null,
    });
  });

  it("updateAnalyte clears the formula when switching away from CALCULATION and enforces it when switching to it", async () => {
    const suffix = identSuffix();
    const refCode = `GLU_${suffix}`;
    await insertAnalyte(owner, tenantA, { code: refCode, name: "GLUCOSA" });
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );

    const createdInput = analytePayload({
      type: "CALCULATION",
      formula: `${refCode} * 2`,
    });
    const created = await createAnalyte(createdInput, req(adminHeaders, tenantA));

    await updateAnalyte(
      {
        ...createdInput,
        id: created.id,
        type: "NUMERIC",
        formula: "",
      },
      req(adminHeaders, tenantA),
    );

    const { rows } = await owner.query(
      `SELECT type::text AS type, formula FROM "analyte" WHERE id = $1`,
      [created.id],
    );
    expect(rows[0]).toEqual({ type: "NUMERIC", formula: null });

    const audit = await auditRowsFor(created.id, "ANALYTE_UPDATED");
    expect(audit).toHaveLength(1);
    expect(audit[0].before).toMatchObject({
      type: "CALCULATION",
      formula: `${refCode} * 2`,
    });
    expect(audit[0].after).toMatchObject({ type: "NUMERIC", formula: null });

    await expect(
      updateAnalyte(
        {
          ...createdInput,
          id: created.id,
          type: "CALCULATION",
          formula: "",
        },
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { formula: expect.any(Array) } },
    });

    const { rows: stillNumeric } = await owner.query(
      `SELECT type::text AS type FROM "analyte" WHERE id = $1`,
      [created.id],
    );
    expect(stillNumeric[0].type).toBe("NUMERIC");
  });

  it("updateAnalyte returns 404 for an unknown id and for a cross-tenant id", async () => {
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );
    const foreignId = await insertAnalyte(owner, tenantB, {
      name: "FOREIGN UPDATE TARGET",
    });
    const payload = analytePayload();

    await expect(
      updateAnalyte({ ...payload, id: randomUUID() }, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    await expect(
      updateAnalyte({ ...payload, id: foreignId }, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const { rows } = await owner.query(
      `SELECT name FROM "analyte" WHERE id = $1`,
      [foreignId],
    );
    expect(rows).toEqual([{ name: "FOREIGN UPDATE TARGET" }]);
  });

  it("updateAnalyte rejects a duplicate code within the tenant with 409 and writes no audit", async () => {
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );
    const firstInput = analytePayload();
    const secondInput = analytePayload();
    await createAnalyte(firstInput, req(adminHeaders, tenantA));
    const second = await createAnalyte(secondInput, req(adminHeaders, tenantA));

    await expect(
      updateAnalyte(
        { ...secondInput, id: second.id, code: firstInput.code },
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "CODE_IN_USE", status: 409 });

    const { rows } = await owner.query(
      `SELECT code FROM "analyte" WHERE id = $1`,
      [second.id],
    );
    expect(rows).toEqual([{ code: secondInput.code }]);
    expect(
      await auditRowsFor(second.id, "ANALYTE_UPDATED"),
    ).toHaveLength(0);
  });

  it("non-admin create/update/deactivate/reactivate attempts are 403 and audited as CATALOG_ADMIN_ACTION_DENIED", async () => {
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );
    const { deactivateAnalyte } = await import(
      "../../../src/modules/catalog/server/deactivate-analyte.action"
    );
    const { reactivateAnalyte } = await import(
      "../../../src/modules/catalog/server/reactivate-analyte.action"
    );

    const createInput = analytePayload();
    await expect(
      createAnalyte(createInput, req(quimicoHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });

    const { rows: createdRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "analyte" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, createInput.code],
    );
    expect(createdRows[0].count).toBe(0);

    const updateTargetId = await insertAnalyte(owner, tenantA, {
      name: "DENIAL UPDATE TARGET",
    });
    await expect(
      updateAnalyte(
        { ...analytePayload(), id: updateTargetId },
        req(recepcionistaHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    const deactivateTargetId = await insertAnalyte(owner, tenantA, {
      name: "DENIAL DEACTIVATE TARGET",
    });
    await expect(
      deactivateAnalyte(
        { id: deactivateTargetId },
        req(quimicoHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    const reactivateTargetId = await insertAnalyte(owner, tenantA, {
      name: "DENIAL REACTIVATE TARGET",
      isActive: false,
    });
    await expect(
      reactivateAnalyte(
        { id: reactivateTargetId },
        req(quimicoHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    const expectations = [
      {
        actorUserId: quimicoUserId,
        entityId: quimicoUserId,
        attemptedAction: "ANALYTE_CREATE",
      },
      {
        actorUserId: recepcionistaUserId,
        entityId: updateTargetId,
        attemptedAction: "ANALYTE_UPDATE",
      },
      {
        actorUserId: quimicoUserId,
        entityId: deactivateTargetId,
        attemptedAction: "ANALYTE_DEACTIVATE",
      },
      {
        actorUserId: quimicoUserId,
        entityId: reactivateTargetId,
        attemptedAction: "ANALYTE_REACTIVATE",
      },
    ];
    for (const expected of expectations) {
      const { rows } = await owner.query(
        `SELECT entity, "entityId", action, after
           FROM "audit_log"
          WHERE "actorUserId" = $1 AND entity = 'Analyte'
            AND action = 'CATALOG_ADMIN_ACTION_DENIED'
            AND after->>'attemptedAction' = $2`,
        [expected.actorUserId, expected.attemptedAction],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity: "Analyte",
        entityId: expected.entityId,
        action: "CATALOG_ADMIN_ACTION_DENIED",
      });
    }

    const { rows: targetRows } = await owner.query(
      `SELECT id, name, "isActive" FROM "analyte"
        WHERE id = ANY($1::text[]) ORDER BY id`,
      [[updateTargetId, deactivateTargetId, reactivateTargetId]],
    );
    const byId = new Map(targetRows.map((row) => [row.id, row]));
    expect(byId.get(updateTargetId)).toMatchObject({
      name: "DENIAL UPDATE TARGET",
      isActive: true,
    });
    expect(byId.get(deactivateTargetId)).toMatchObject({ isActive: true });
    expect(byId.get(reactivateTargetId)).toMatchObject({ isActive: false });
  });

  it("deactivate/re-activate flip isActive, keep the row, audit, no-op when already in state, and 404 unknown/cross-tenant", async () => {
    const { createAnalyte } = await import(
      "../../../src/modules/catalog/server/create-analyte.action"
    );
    const { deactivateAnalyte } = await import(
      "../../../src/modules/catalog/server/deactivate-analyte.action"
    );
    const { reactivateAnalyte } = await import(
      "../../../src/modules/catalog/server/reactivate-analyte.action"
    );

    const input = analytePayload();
    const created = await createAnalyte(input, req(adminHeaders, tenantA));

    await deactivateAnalyte({ id: created.id }, req(adminHeaders, tenantA));
    const { rows: afterDeactivate } = await owner.query(
      `SELECT "isActive" FROM "analyte" WHERE id = $1`,
      [created.id],
    );
    expect(afterDeactivate).toEqual([{ isActive: false }]);

    const deactivatedAudit = await auditRowsFor(
      created.id,
      "ANALYTE_DEACTIVATED",
    );
    expect(deactivatedAudit).toHaveLength(1);
    expect(deactivatedAudit[0]).toMatchObject({
      entity: "Analyte",
      entityId: created.id,
      action: "ANALYTE_DEACTIVATED",
      before: { isActive: true },
      after: { isActive: false },
      actorUserId: adminUserId,
    });

    // Already inactive: no-op, no second audit row.
    await deactivateAnalyte({ id: created.id }, req(adminHeaders, tenantA));
    expect(
      await auditRowsFor(created.id, "ANALYTE_DEACTIVATED"),
    ).toHaveLength(1);

    await reactivateAnalyte({ id: created.id }, req(adminHeaders, tenantA));
    const { rows: afterReactivate } = await owner.query(
      `SELECT "isActive" FROM "analyte" WHERE id = $1`,
      [created.id],
    );
    expect(afterReactivate).toEqual([{ isActive: true }]);

    const reactivatedAudit = await auditRowsFor(
      created.id,
      "ANALYTE_REACTIVATED",
    );
    expect(reactivatedAudit).toHaveLength(1);
    expect(reactivatedAudit[0]).toMatchObject({
      entity: "Analyte",
      entityId: created.id,
      action: "ANALYTE_REACTIVATED",
      before: { isActive: false },
      after: { isActive: true },
      actorUserId: adminUserId,
    });

    // Already active: no-op, no second audit row.
    await reactivateAnalyte({ id: created.id }, req(adminHeaders, tenantA));
    expect(
      await auditRowsFor(created.id, "ANALYTE_REACTIVATED"),
    ).toHaveLength(1);

    const foreignId = await insertAnalyte(owner, tenantB, {
      name: "FOREIGN LIFECYCLE TARGET",
    });
    for (const id of [randomUUID(), foreignId]) {
      await expect(
        deactivateAnalyte({ id }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
      await expect(
        reactivateAnalyte({ id }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }
    const { rows: foreignRows } = await owner.query(
      `SELECT "isActive" FROM "analyte" WHERE id = $1`,
      [foreignId],
    );
    expect(foreignRows).toEqual([{ isActive: true }]);
  });

  it("listAnalyteRows is tenant-scoped and name-ordered; countActiveAnalytes counts only active rows", async () => {
    const readTenant = await createTenant(owner, "analyte-reads");
    await insertAnalyte(owner, readTenant, {
      code: "RD_C",
      name: "C ANALITO",
      type: "TEXT",
      isActive: false,
    });
    await insertAnalyte(owner, readTenant, {
      code: "RD_B",
      name: "B ANALITO",
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: 3,
      defaultValue: "5",
    });
    await insertAnalyte(owner, readTenant, {
      code: "RD_A",
      name: "A ANALITO",
      type: "CALCULATION",
      formula: "GLU + CREA",
    });
    // Foreign tenant row: must never leak into the read tenant's list.
    await insertAnalyte(owner, tenantB, {
      code: "RD_FOREIGN",
      name: "A FOREIGN ANALITO",
    });

    const { listAnalyteRows, countActiveAnalytes } = await import(
      "../../../src/modules/catalog/server/analyte-queries"
    );
    const rows = await listAnalyteRows({
      tenantId: readTenant,
      role: "admin",
    });

    expect(rows.map((row) => row.name)).toEqual([
      "A ANALITO",
      "B ANALITO",
      "C ANALITO",
    ]);
    expect(rows.some((row) => row.name === "A FOREIGN ANALITO")).toBe(false);

    const rowB = rows.find((row) => row.name === "B ANALITO");
    expect(rowB).toMatchObject({
      code: "RD_B",
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: 3,
      defaultValue: "5",
      formula: null,
      isActive: true,
      description: null,
    });
    expect(rows.find((row) => row.name === "A ANALITO")).toMatchObject({
      type: "CALCULATION",
      formula: "GLU + CREA",
    });
    expect(rows.find((row) => row.name === "C ANALITO")).toMatchObject({
      type: "TEXT",
      isActive: false,
    });

    expect(
      await countActiveAnalytes({ tenantId: readTenant, role: "admin" }),
    ).toBe(2);
  });
});
