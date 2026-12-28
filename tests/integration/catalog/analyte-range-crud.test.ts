/**
 * Story 2.4 (slice 2/2), Phase 3 — AnalyteRef plain server actions, the
 * analyte type-change guard, and `listAnalyteRangeRows` against a real
 * Postgres database with no mocks (RLS/audit evidence requires real Postgres,
 * `fileParallelism: false`). Every runtime query goes through the real
 * `quimia_app` role (disposable DB/role harness with `options=-c role=quimia_app`).
 *
 * Covers the Phase 3 contract from tasks.md:
 *
 * - create persists a range and writes `ANALYTE_RANGE_CREATED` atomically
 *   (`entity: "Analyte"`, `entityId` = analyte id, `before: null`, `after`
 *   snapshot with normalized decimal strings, actor + DB timestamp)
 * - validation 400s (age bounds, decimals, enums, missing analyteId), no rows
 *   or audit written
 * - non-`REFERENCED` target → 400 `analyteId` field error; unknown/cross-tenant
 *   analyte or range → 404; nothing changed/audited
 * - overlap cases via `rangesOverlap`: same sex, null-vs-M, mixed units,
 *   inclusive touching boundary, self-update allowed, M/F same bracket allowed,
 *   disjoint mixed-unit brackets allowed; 409 `RANGE_OVERLAP`, no audit
 * - update audits `ANALYTE_RANGE_UPDATED` before/after, delete audits
 *   `ANALYTE_RANGE_DELETED` before/after null
 * - non-admin create/update/delete → 403 + `CATALOG_ADMIN_ACTION_DENIED` with
 *   `attemptedAction` `ANALYTE_RANGE_CREATE`/`UPDATE`/`DELETE`
 * - `updateAnalyte` type-change guard: 409 `ANALYTE_HAS_RANGES` with no
 *   update/audit while ranges exist; allowed when the referenced analyte has
 *   no ranges; editing other fields while staying `REFERENCED` is allowed
 * - `listAnalyteRangeRows` is tenant-scoped, deterministic
 *   (analyteId, normalized age start/end, sex null→M→F), decimal-string
 *   serialized
 *
 * Session/seeding pattern mirrors `analyte-crud.test.ts`: seed tenants and
 * users through the owner client, sign in exactly ONCE per role in
 * `beforeAll`.
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client, type QueryResultRow } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { runWithContext } from "../../../src/shared/context/request-context";
import type {
  CreateAnalyteRangeInput,
  UpdateAnalyteRangeInput,
} from "../../../src/modules/catalog/analyte-range-schemas";
import type { UpdateAnalyteInput } from "../../../src/modules/catalog/analyte-schemas";
import {
  asTenant,
  createTenant,
  insertAnalyte,
  insertAnalyteRange,
} from "./analyte-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";

let owner: Client;
let tenantA: string;
let tenantB: string;
let adminHeaders: Headers;
let adminUserId: string;
let quimicoHeaders: Headers;
let quimicoUserId: string;

async function seedUser(
  tenantId: string,
  role: "admin" | "quimico",
  passwordHash: string,
): Promise<{ userId: string; email: string }> {
  const userId = `user-analyrangecrud-${randomUUID()}`;
  const email = `analyrangecrud-${randomUUID()}@example.com`;
  await owner.query(
    `INSERT INTO "user" (id, "tenantId", email, nickname, name, role, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [
      userId,
      tenantId,
      email,
      `analyrange${randomUUID().slice(0, 8)}`,
      "Analyte Range CRUD User",
      role,
    ],
  );
  await owner.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [`account-analyrangecrud-${randomUUID()}`, userId, userId, passwordHash],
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

/**
 * Reads rows through the owner connection inside a tenant-scoped transaction
 * (FORCE RLS applies to the owner too), so assertions never rely on bypassing
 * tenant isolation and never leak rows across tenants.
 */
async function rowsOfTenant<T extends QueryResultRow = QueryResultRow>(
  tenantId: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return asTenant(owner, tenantId, async (c) => {
    const { rows } = await c.query<T>(sql, params);
    return rows;
  });
}

async function seedAnalyte(
  tenantId: string,
  type: "REFERENCED" | "NUMERIC",
): Promise<{ id: string; code: string; name: string; type: typeof type }> {
  const suffix = identSuffix();
  const code = `AN_${suffix}`;
  const name = `ANALITO ${suffix}`;
  const id = await insertAnalyte(owner, tenantId, { code, name, type });
  return { id, code, name, type };
}

/** Valid create payload, FormData-string style (`""` sex = Ambos). */
function rangeInput(
  analyteId: string,
  overrides: Record<string, unknown> = {},
): CreateAnalyteRangeInput {
  return {
    analyteId,
    ageMin: "0",
    ageMax: "30",
    ageUnit: "DAYS",
    sex: "",
    vrLow: "10",
    vrHigh: "20",
    ...overrides,
  } as CreateAnalyteRangeInput;
}

/** Valid update payload (no `analyteId`; derived from the stored range). */
function rangeUpdateInput(
  id: string,
  overrides: Record<string, unknown> = {},
): UpdateAnalyteRangeInput {
  return {
    id,
    ageMin: "0",
    ageMax: "30",
    ageUnit: "DAYS",
    sex: "",
    vrLow: "10",
    vrHigh: "20",
    ...overrides,
  } as UpdateAnalyteRangeInput;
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
           FROM "audit_log" WHERE "entityId" = $1
          ORDER BY "createdAt" ASC`,
        [entityId],
      );
  return rows;
}

async function countRangeAudit(entityId: string, action?: string) {
  const { rows } = action
    ? await owner.query(
        `SELECT COUNT(*)::int AS count FROM "audit_log"
          WHERE entity = 'Analyte' AND "entityId" = $1 AND action = $2`,
        [entityId, action],
      )
    : await owner.query(
        `SELECT COUNT(*)::int AS count FROM "audit_log"
          WHERE entity = 'Analyte' AND "entityId" = $1 AND action LIKE 'ANALYTE_RANGE_%'`,
        [entityId],
      );
  return rows[0].count as number;
}

async function rangeRowsFor(
  tenantId: string,
  analyteId: string,
): Promise<
  {
    id: string;
    tenantId: string;
    analyteId: string;
    ageMin: number;
    ageMax: number;
    ageUnit: string;
    sex: string | null;
    vrLow: string;
    vrHigh: string;
  }[]
> {
  return rowsOfTenant(
    tenantId,
    `SELECT id, "tenantId", "analyteId", "ageMin", "ageMax",
            "ageUnit"::text AS "ageUnit", sex::text AS sex,
            "vrLow"::text AS "vrLow", "vrHigh"::text AS "vrHigh"
       FROM "analyte_ref" WHERE "analyteId" = $1 ORDER BY "createdAt" ASC`,
    [analyteId],
  );
}

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();

  tenantA = await createTenant(owner, "analyte-range-crud-a");
  tenantB = await createTenant(owner, "analyte-range-crud-b");

  const passwordHash = await hashPassword(PASSWORD);
  const admin = await seedUser(tenantA, "admin", passwordHash);
  adminUserId = admin.userId;
  adminHeaders = await signIn(admin.email, tenantA);

  const quimico = await seedUser(tenantA, "quimico", passwordHash);
  quimicoUserId = quimico.userId;
  quimicoHeaders = await signIn(quimico.email, tenantA);
});

afterAll(async () => {
  await owner.end();
});

describe("createAnalyteRange — persistence, audit, validation, scope", () => {
  it("persists a range and audits ANALYTE_RANGE_CREATED with author, timestamp, and normalized after snapshot", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    const result = await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "0",
        ageMax: "30",
        ageUnit: "DAYS",
        sex: "",
        vrLow: "10.00",
        vrHigh: "20.5",
      }),
      req(adminHeaders, tenantA),
    );

    const rows = await rangeRowsFor(tenantA, analyte.id);
    expect(rows).toEqual([
      {
        id: result.id,
        tenantId: tenantA,
        analyteId: analyte.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10.000000",
        vrHigh: "20.500000",
      },
    ]);

    const audit = await auditRowsFor(analyte.id, "ANALYTE_RANGE_CREATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Analyte",
      entityId: analyte.id,
      action: "ANALYTE_RANGE_CREATED",
      before: null,
      after: {
        id: result.id,
        analyteId: analyte.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20.5",
      },
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();
    expect(Number.isNaN(new Date(audit[0].createdAt).getTime())).toBe(false);
    // JSONB does not preserve key order; assert the exact snapshot key set so
    // no internal columns (tenantId/timestamps) leak into the audit payload.
    expect(Object.keys(audit[0].after).sort()).toEqual(
      ["id", "analyteId", "ageMin", "ageMax", "ageUnit", "sex", "vrLow", "vrHigh"].sort(),
    );
  });

  it("stores sex and mixed-unit ages and audits normalized decimal strings", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    const result = await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "2",
        ageMax: "4",
        ageUnit: "WEEKS",
        sex: "M",
        vrLow: "12.500000",
        vrHigh: "20",
      }),
      req(adminHeaders, tenantA),
    );

    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      {
        id: result.id,
        tenantId: tenantA,
        analyteId: analyte.id,
        ageMin: 2,
        ageMax: 4,
        ageUnit: "WEEKS",
        sex: "M",
        vrLow: "12.500000",
        vrHigh: "20.000000",
      },
    ]);
    const audit = await auditRowsFor(analyte.id, "ANALYTE_RANGE_CREATED");
    expect(audit).toHaveLength(1);
    expect(audit[0].after).toEqual({
      id: result.id,
      analyteId: analyte.id,
      ageMin: 2,
      ageMax: 4,
      ageUnit: "WEEKS",
      sex: "M",
      vrLow: "12.5",
      vrHigh: "20",
    });
  });

  it("rejects invalid input with 400 field errors and writes no range or audit", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    const cases: Array<{ overrides: Record<string, unknown>; field: string }> = [
      { overrides: { ageMin: "-1" }, field: "ageMin" },
      { overrides: { ageMin: "1.5" }, field: "ageMin" },
      { overrides: { ageMin: "abc" }, field: "ageMin" },
      { overrides: { ageMax: "-1" }, field: "ageMax" },
      { overrides: { ageMin: "10", ageMax: "9" }, field: "ageMax" },
      { overrides: { ageUnit: "MONTHS" }, field: "ageUnit" },
      { overrides: { sex: "X" }, field: "sex" },
      { overrides: { vrLow: "" }, field: "vrLow" },
      { overrides: { vrLow: "1.1234567" }, field: "vrLow" },
      { overrides: { vrHigh: "abc" }, field: "vrHigh" },
      { overrides: { vrLow: "20.000001", vrHigh: "20" }, field: "vrHigh" },
      { overrides: { analyteId: "" }, field: "analyteId" },
    ];

    for (const { overrides, field } of cases) {
      await expect(
        createAnalyteRange(
          rangeInput(analyte.id, overrides),
          req(adminHeaders, tenantA),
        ),
        `case ${JSON.stringify(overrides)}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { [field]: expect.any(Array) } },
      });
    }

    expect(await rangeRowsFor(tenantA, analyte.id)).toHaveLength(0);
    expect(await countRangeAudit(analyte.id)).toBe(0);
  });

  it("rejects a non-REFERENCED analyte with 400 analyteId field error and writes nothing", async () => {
    const analyte = await seedAnalyte(tenantA, "NUMERIC");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    await expect(
      createAnalyteRange(rangeInput(analyte.id), req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: {
          analyteId: [expect.stringMatching(/referenciados/i)],
        },
      },
    });

    expect(await rangeRowsFor(tenantA, analyte.id)).toHaveLength(0);
    expect(await countRangeAudit(analyte.id)).toBe(0);
  });

  it("returns 404 for an unknown or cross-tenant analyte and writes nothing", async () => {
    const foreign = await seedAnalyte(tenantB, "REFERENCED");
    const unknownId = randomUUID();
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    for (const analyteId of [unknownId, foreign.id]) {
      await expect(
        createAnalyteRange(rangeInput(analyteId), req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }

    expect(await rangeRowsFor(tenantB, foreign.id)).toHaveLength(0);
    expect(await countRangeAudit(foreign.id)).toBe(0);
    expect(await countRangeAudit(unknownId)).toBe(0);
  });
});

describe("createAnalyteRange — overlap rules", () => {
  it("rejects overlapping ranges for compatible sex scopes across units and leaves existing rows/audit unchanged", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    const created = await createAnalyteRange(
      rangeInput(analyte.id, { vrLow: "10", vrHigh: "20" }),
      req(adminHeaders, tenantA),
    );

    const overlapping: Record<string, unknown>[] = [
      { ageMin: "2", ageMax: "4", ageUnit: "WEEKS", sex: "M" },
      { ageMin: "30", ageMax: "60", ageUnit: "DAYS", sex: "" },
      { ageMin: "10", ageMax: "20", ageUnit: "DAYS", sex: "F" },
    ];
    for (const overrides of overlapping) {
      await expect(
        createAnalyteRange(
          rangeInput(analyte.id, overrides),
          req(adminHeaders, tenantA),
        ),
        `overlap ${JSON.stringify(overrides)}`,
      ).rejects.toMatchObject({
        code: "RANGE_OVERLAP",
        status: 409,
        message:
          "Ya existe un rango de referencia traslapado para este analito y sexo.",
      });
    }

    const rows = await rangeRowsFor(tenantA, analyte.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: created.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10.000000",
      vrHigh: "20.000000",
    });
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(1);
    expect(await countRangeAudit(analyte.id)).toBe(1);
  });

  it("rejects a null-sex range overlapping an existing sex-specific range", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "1",
        ageMax: "5",
        ageUnit: "YEARS",
        sex: "M",
      }),
      req(adminHeaders, tenantA),
    );

    await expect(
      createAnalyteRange(
        rangeInput(analyte.id, {
          ageMin: "1",
          ageMax: "5",
          ageUnit: "YEARS",
          sex: "",
        }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "RANGE_OVERLAP", status: 409 });

    const rows = await rangeRowsFor(tenantA, analyte.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sex: "M", ageUnit: "YEARS" });
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(1);
  });

  it("allows M and F ranges on the same interval and disjoint brackets across mixed units", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );

    const payloads: Record<string, unknown>[] = [
      { ageMin: "1", ageMax: "5", ageUnit: "YEARS", sex: "M" },
      { ageMin: "1", ageMax: "5", ageUnit: "YEARS", sex: "F" },
      { ageMin: "0", ageMax: "30", ageUnit: "DAYS", sex: "" },
      { ageMin: "31", ageMax: "60", ageUnit: "DAYS", sex: "" },
      { ageMin: "6", ageMax: "10", ageUnit: "YEARS", sex: "" },
    ];
    const ids: string[] = [];
    for (const overrides of payloads) {
      const result = await createAnalyteRange(
        rangeInput(analyte.id, overrides),
        req(adminHeaders, tenantA),
      );
      ids.push(result.id);
    }

    expect(new Set(ids).size).toBe(payloads.length);
    expect(await rangeRowsFor(tenantA, analyte.id)).toHaveLength(
      payloads.length,
    );
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(
      payloads.length,
    );
  });
});

describe("updateAnalyteRange — audit, overlap, scope, validation", () => {
  it("updates a range in place (self excluded), audits before/after with normalized decimals, author, and timestamp", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );

    const created = await createAnalyteRange(
      rangeInput(analyte.id, { vrLow: "10", vrHigh: "20" }),
      req(adminHeaders, tenantA),
    );

    await updateAnalyteRange(
      rangeUpdateInput(created.id, {
        ageMin: "0",
        ageMax: "30",
        ageUnit: "DAYS",
        sex: "",
        vrLow: "10.00",
        vrHigh: "25.000000",
      }),
      req(adminHeaders, tenantA),
    );

    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      expect.objectContaining({
        id: created.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10.000000",
        vrHigh: "25.000000",
      }),
    ]);

    const firstAudit = await auditRowsFor(analyte.id, "ANALYTE_RANGE_UPDATED");
    expect(firstAudit).toHaveLength(1);
    expect(firstAudit[0]).toMatchObject({
      entity: "Analyte",
      entityId: analyte.id,
      action: "ANALYTE_RANGE_UPDATED",
      before: {
        id: created.id,
        analyteId: analyte.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20",
      },
      after: {
        id: created.id,
        analyteId: analyte.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "25",
      },
      actorUserId: adminUserId,
    });
    expect(firstAudit[0].createdAt).toBeTruthy();

    await updateAnalyteRange(
      rangeUpdateInput(created.id, {
        ageMin: "1",
        ageMax: "10",
        ageUnit: "YEARS",
        sex: "F",
        vrLow: "2.5",
        vrHigh: "4.75",
      }),
      req(adminHeaders, tenantA),
    );

    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      expect.objectContaining({
        id: created.id,
        ageMin: 1,
        ageMax: 10,
        ageUnit: "YEARS",
        sex: "F",
        vrLow: "2.500000",
        vrHigh: "4.750000",
      }),
    ]);
    const allUpdates = await auditRowsFor(analyte.id, "ANALYTE_RANGE_UPDATED");
    expect(allUpdates).toHaveLength(2);
    const secondAudit = allUpdates.find(
      (row) => row.after?.ageUnit === "YEARS",
    );
    expect(secondAudit).toMatchObject({
      before: {
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "25",
      },
      after: {
        ageMin: 1,
        ageMax: 10,
        ageUnit: "YEARS",
        sex: "F",
        vrLow: "2.5",
        vrHigh: "4.75",
      },
      actorUserId: adminUserId,
    });
  });

  it("rejects an update overlapping a sibling (including mixed units) with 409 and writes no row change or audit", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );

    await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "0",
        ageMax: "30",
        ageUnit: "DAYS",
        sex: "",
        vrLow: "10",
        vrHigh: "20",
      }),
      req(adminHeaders, tenantA),
    );
    const second = await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "2",
        ageMax: "5",
        ageUnit: "YEARS",
        sex: "",
        vrLow: "30",
        vrHigh: "40",
      }),
      req(adminHeaders, tenantA),
    );

    await expect(
      updateAnalyteRange(
        rangeUpdateInput(second.id, {
          ageMin: "1",
          ageMax: "2",
          ageUnit: "WEEKS",
          sex: "",
        }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "RANGE_OVERLAP", status: 409 });

    await expect(
      updateAnalyteRange(
        rangeUpdateInput(second.id, {
          ageMin: "0",
          ageMax: "30",
          ageUnit: "DAYS",
          sex: "M",
        }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "RANGE_OVERLAP", status: 409 });

    const rows = await rangeRowsFor(tenantA, analyte.id);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === second.id)).toMatchObject({
      ageMin: 2,
      ageMax: 5,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "30.000000",
      vrHigh: "40.000000",
    });
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_UPDATED")).toBe(0);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(2);
  });

  it("returns 404 for an unknown or cross-tenant range and updates nothing", async () => {
    const foreignAnalyte = await seedAnalyte(tenantB, "REFERENCED");
    const foreignRangeId = await insertAnalyteRange(owner, tenantB, {
      analyteId: foreignAnalyte.id,
      vrLow: "10",
      vrHigh: "20",
    });
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );

    for (const id of [randomUUID(), foreignRangeId]) {
      await expect(
        updateAnalyteRange(
          rangeUpdateInput(id, { vrLow: "99", vrHigh: "100" }),
          req(adminHeaders, tenantA),
        ),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }

    expect(await rangeRowsFor(tenantB, foreignAnalyte.id)).toEqual([
      expect.objectContaining({
        id: foreignRangeId,
        vrLow: "10.000000",
        vrHigh: "20.000000",
      }),
    ]);
    expect(await countRangeAudit(foreignAnalyte.id)).toBe(0);
  });

  it("rejects updating a range whose parent analyte is no longer REFERENCED with 400 analyteId error and writes nothing", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );

    const created = await createAnalyteRange(
      rangeInput(analyte.id, { vrLow: "10", vrHigh: "20" }),
      req(adminHeaders, tenantA),
    );
    await asTenant(owner, tenantA, (c) =>
      c.query(
        `UPDATE "analyte" SET type = 'NUMERIC'::"AnalyteType" WHERE id = $1`,
        [analyte.id],
      ),
    );

    await expect(
      updateAnalyteRange(
        rangeUpdateInput(created.id, { vrLow: "10", vrHigh: "30" }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: {
        fieldErrors: {
          analyteId: [expect.stringMatching(/referenciados/i)],
        },
      },
    });

    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      expect.objectContaining({
        id: created.id,
        vrLow: "10.000000",
        vrHigh: "20.000000",
      }),
    ]);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_UPDATED")).toBe(0);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(1);
  });

  it("rejects invalid update input (bounds, decimal ordering, missing id) with 400 and writes nothing", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const rangeId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte.id,
      vrLow: "10",
      vrHigh: "20",
    });
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );

    const cases: Array<{ overrides: Record<string, unknown>; field: string }> = [
      { overrides: { ageMin: "10", ageMax: "9" }, field: "ageMax" },
      { overrides: { vrLow: "30", vrHigh: "20" }, field: "vrHigh" },
      { overrides: { vrLow: "1.1234567" }, field: "vrLow" },
      { overrides: { id: "" }, field: "id" },
    ];
    for (const { overrides, field } of cases) {
      const input = rangeUpdateInput(rangeId, overrides);
      if (overrides.id === "") input.id = "";
      await expect(
        updateAnalyteRange(input, req(adminHeaders, tenantA)),
        `case ${JSON.stringify(overrides)}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { [field]: expect.any(Array) } },
      });
    }

    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      expect.objectContaining({
        id: rangeId,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10.000000",
        vrHigh: "20.000000",
      }),
    ]);
    expect(await countRangeAudit(analyte.id)).toBe(0);
  });
});

describe("deleteAnalyteRange — audit, scope, validation", () => {
  it("deletes a range and audits ANALYTE_RANGE_DELETED with before snapshot, author, and timestamp; re-creating the bracket succeeds", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { deleteAnalyteRange } = await import(
      "../../../src/modules/catalog/server/delete-analyte-range.action"
    );

    const created = await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "0",
        ageMax: "30",
        ageUnit: "DAYS",
        sex: "F",
        vrLow: "10.5",
        vrHigh: "20.00",
      }),
      req(adminHeaders, tenantA),
    );

    const deleted = await deleteAnalyteRange(
      { id: created.id },
      req(adminHeaders, tenantA),
    );
    expect(deleted).toEqual({ id: created.id });
    expect(await rangeRowsFor(tenantA, analyte.id)).toHaveLength(0);

    const audit = await auditRowsFor(analyte.id, "ANALYTE_RANGE_DELETED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Analyte",
      entityId: analyte.id,
      action: "ANALYTE_RANGE_DELETED",
      before: {
        id: created.id,
        analyteId: analyte.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: "F",
        vrLow: "10.5",
        vrHigh: "20",
      },
      after: null,
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();

    const recreated = await createAnalyteRange(
      rangeInput(analyte.id, {
        ageMin: "0",
        ageMax: "30",
        ageUnit: "DAYS",
        sex: "F",
        vrLow: "11",
        vrHigh: "21",
      }),
      req(adminHeaders, tenantA),
    );
    expect(recreated.id).not.toBe(created.id);
    expect(await rangeRowsFor(tenantA, analyte.id)).toHaveLength(1);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(2);
  });

  it("returns 404 for an unknown or cross-tenant range, rejects an empty id with 400, and leaves foreign rows/audit unchanged", async () => {
    const foreignAnalyte = await seedAnalyte(tenantB, "REFERENCED");
    const foreignRangeId = await insertAnalyteRange(owner, tenantB, {
      analyteId: foreignAnalyte.id,
    });
    const { deleteAnalyteRange } = await import(
      "../../../src/modules/catalog/server/delete-analyte-range.action"
    );

    for (const id of [randomUUID(), foreignRangeId]) {
      await expect(
        deleteAnalyteRange({ id }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }

    await expect(
      deleteAnalyteRange({ id: "" }, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { id: expect.any(Array) } },
    });

    expect(await rangeRowsFor(tenantB, foreignAnalyte.id)).toEqual([
      expect.objectContaining({
        id: foreignRangeId,
        ageMin: 0,
        ageMax: 30,
      }),
    ]);
    expect(await countRangeAudit(foreignAnalyte.id)).toBe(0);
  });
});

describe("updateAnalyte type-change guard (ANALYTE_HAS_RANGES)", () => {
  it("blocks changing away from REFERENCED with 409 while ranges exist and writes no update/audit", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );

    const range = await createAnalyteRange(
      rangeInput(analyte.id),
      req(adminHeaders, tenantA),
    );

    const blocked: UpdateAnalyteInput = {
      id: analyte.id,
      code: analyte.code,
      name: `NUEVO ${analyte.name}`,
      description: "",
      type: "NUMERIC",
      unit: "mg/dL",
      decimals: "2",
      defaultValue: "",
      formula: "",
    };
    await expect(
      updateAnalyte(blocked, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "ANALYTE_HAS_RANGES",
      status: 409,
      message:
        "No puedes cambiar el tipo de un analito que tiene rangos de referencia.",
    });

    const rows = await rowsOfTenant<{
      type: string;
      name: string;
      code: string;
    }>(
      tenantA,
      `SELECT type::text AS type, name, code FROM "analyte" WHERE id = $1`,
      [analyte.id],
    );
    expect(rows).toEqual([
      { type: "REFERENCED", name: analyte.name, code: analyte.code },
    ]);
    expect(await rangeRowsFor(tenantA, analyte.id)).toEqual([
      expect.objectContaining({ id: range.id }),
    ]);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(1);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_DELETED")).toBe(0);
    expect(
      await auditRowsFor(analyte.id, "ANALYTE_UPDATED"),
    ).toHaveLength(0);

    // Editing other fields while staying REFERENCED is allowed.
    const renamed = `RENOMBRADO ${analyte.name}`;
    await updateAnalyte(
      { ...blocked, name: renamed, type: "REFERENCED", unit: "", formula: "" },
      req(adminHeaders, tenantA),
    );
    const afterRename = await rowsOfTenant<{ type: string; name: string }>(
      tenantA,
      `SELECT type::text AS type, name FROM "analyte" WHERE id = $1`,
      [analyte.id],
    );
    expect(afterRename).toEqual([{ type: "REFERENCED", name: renamed }]);
    const updateAudit = await auditRowsFor(analyte.id, "ANALYTE_UPDATED");
    expect(updateAudit).toHaveLength(1);
    expect(updateAudit[0]).toMatchObject({
      before: { name: analyte.name, type: "REFERENCED" },
      after: { name: renamed, type: "REFERENCED" },
      actorUserId: adminUserId,
    });
  });

  it("allows changing away from REFERENCED when the analyte has no ranges and writes ANALYTE_UPDATED", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { updateAnalyte } = await import(
      "../../../src/modules/catalog/server/update-analyte.action"
    );

    await updateAnalyte(
      {
        id: analyte.id,
        code: analyte.code,
        name: analyte.name,
        description: "",
        type: "NUMERIC",
        unit: "mg/dL",
        decimals: "2",
        defaultValue: "",
        formula: "",
      },
      req(adminHeaders, tenantA),
    );

    const rows = await rowsOfTenant<{ type: string; unit: string | null }>(
      tenantA,
      `SELECT type::text AS type, unit FROM "analyte" WHERE id = $1`,
      [analyte.id],
    );
    expect(rows).toEqual([{ type: "NUMERIC", unit: "mg/dL" }]);

    const audit = await auditRowsFor(analyte.id, "ANALYTE_UPDATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Analyte",
      entityId: analyte.id,
      action: "ANALYTE_UPDATED",
      before: { type: "REFERENCED" },
      after: { type: "NUMERIC" },
      actorUserId: adminUserId,
    });
  });
});

describe("non-admin range mutations — denial audit", () => {
  it("denies create/update/delete with 403 and audits ANALYTE_RANGE_* attempted actions, changing no rows", async () => {
    const analyte = await seedAnalyte(tenantA, "REFERENCED");
    const { createAnalyteRange } = await import(
      "../../../src/modules/catalog/server/create-analyte-range.action"
    );
    const { updateAnalyteRange } = await import(
      "../../../src/modules/catalog/server/update-analyte-range.action"
    );
    const { deleteAnalyteRange } = await import(
      "../../../src/modules/catalog/server/delete-analyte-range.action"
    );

    const existing = await createAnalyteRange(
      rangeInput(analyte.id, { vrLow: "10", vrHigh: "20" }),
      req(adminHeaders, tenantA),
    );

    const deniedCreate = rangeInput(analyte.id, {
      ageMin: "1",
      ageMax: "5",
      ageUnit: "YEARS",
      sex: "",
    });
    await expect(
      createAnalyteRange(deniedCreate, req(quimicoHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      updateAnalyteRange(
        rangeUpdateInput(existing.id, { vrLow: "10", vrHigh: "99" }),
        req(quimicoHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      deleteAnalyteRange({ id: existing.id }, req(quimicoHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });

    const expectations = [
      { attemptedAction: "ANALYTE_RANGE_CREATE", entityId: analyte.id },
      { attemptedAction: "ANALYTE_RANGE_UPDATE", entityId: existing.id },
      { attemptedAction: "ANALYTE_RANGE_DELETE", entityId: existing.id },
    ];
    for (const expected of expectations) {
      const { rows } = await owner.query(
        `SELECT entity, "entityId", action, after
           FROM "audit_log"
          WHERE "actorUserId" = $1 AND entity = 'Analyte'
            AND action = 'CATALOG_ADMIN_ACTION_DENIED'
            AND after->>'attemptedAction' = $2`,
        [quimicoUserId, expected.attemptedAction],
      );
      expect(rows, expected.attemptedAction).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        entity: "Analyte",
        entityId: expected.entityId,
        action: "CATALOG_ADMIN_ACTION_DENIED",
      });
    }

    const rows = await rangeRowsFor(tenantA, analyte.id);
    expect(rows).toEqual([
      expect.objectContaining({
        id: existing.id,
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10.000000",
        vrHigh: "20.000000",
      }),
    ]);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_CREATED")).toBe(1);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_UPDATED")).toBe(0);
    expect(await countRangeAudit(analyte.id, "ANALYTE_RANGE_DELETED")).toBe(0);
  });
});

describe("listAnalyteRangeRows — tenant scope, deterministic order, serialization", () => {
  it("returns all visible ranges sorted by analyte id then normalized age/sex with decimal strings", async () => {
    const readTenant = await createTenant(owner, "analyte-range-list");
    const emptyTenant = await createTenant(owner, "analyte-range-list-empty");

    const analyte1 = await seedAnalyte(readTenant, "REFERENCED");
    const analyte2 = await seedAnalyte(readTenant, "REFERENCED");
    const foreignAnalyte = await seedAnalyte(tenantB, "REFERENCED");

    const yearsId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte1.id,
      ageMin: 1,
      ageMax: 2,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "100",
      vrHigh: "200.000000",
    });
    const bothDaysId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte1.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10.000000",
      vrHigh: "20.5",
    });
    const maleDaysId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte1.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: "M",
    });
    const femaleDaysId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte1.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: "F",
    });
    const weeksId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte1.id,
      ageMin: 2,
      ageMax: 4,
      ageUnit: "WEEKS",
      sex: "M",
    });
    const analyte2RangeId = await insertAnalyteRange(owner, readTenant, {
      analyteId: analyte2.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "5",
      vrHigh: "9",
    });
    const foreignRangeId = await insertAnalyteRange(owner, tenantB, {
      analyteId: foreignAnalyte.id,
    });

    const { listAnalyteRangeRows } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );
    const rows = await listAnalyteRangeRows({
      tenantId: readTenant,
      role: "admin",
    });

    const firstIsAnalyte1 =
      analyte1.id.localeCompare(analyte2.id) < 0;
    const analyte1Order = [
      bothDaysId,
      maleDaysId,
      femaleDaysId,
      weeksId,
      yearsId,
    ];
    const expectedIds = firstIsAnalyte1
      ? [...analyte1Order, analyte2RangeId]
      : [analyte2RangeId, ...analyte1Order];
    expect(rows.map((row) => row.id)).toEqual(expectedIds);
    expect(
      rows.every(
        (row) => row.analyteId === analyte1.id || row.analyteId === analyte2.id,
      ),
    ).toBe(true);
    expect(rows.map((row) => row.id)).not.toContain(foreignRangeId);

    const bothDays = rows.find((row) => row.id === bothDaysId);
    expect(bothDays).toEqual({
      id: bothDaysId,
      analyteId: analyte1.id,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10",
      vrHigh: "20.5",
    });
    const years = rows.find((row) => row.id === yearsId);
    expect(years).toEqual({
      id: yearsId,
      analyteId: analyte1.id,
      ageMin: 1,
      ageMax: 2,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "100",
      vrHigh: "200",
    });
    expect(rows.every((row) => typeof row.vrLow === "string")).toBe(true);
    expect(rows.every((row) => typeof row.vrHigh === "string")).toBe(true);

    await expect(
      listAnalyteRangeRows({ tenantId: emptyTenant, role: "admin" }),
    ).resolves.toEqual([]);
  });
});
