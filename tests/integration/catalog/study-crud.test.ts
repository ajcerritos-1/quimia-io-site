/**
 * Story 2.2 (change 2/2), Phase 3 — Study plain server actions + typed
 * queries against a REAL ephemeral Neon branch (no mocked Prisma client:
 * RLS/audit evidence requires real Postgres, `fileParallelism: false`).
 *
 * Covers the Phase 3 contract from tasks.md 3.1:
 *
 * - create persists the Study, its deduplicated container links, and a
 *   `STUDY_CREATED` audit entry atomically (one transaction, AD-4/AD-10)
 * - defaults (`processDays` 1, tax + four print flags false)
 * - `equipmentId: null` is accepted
 * - `price` `"1234.50"` round-trips as `Decimal(10,2)` (string in/out)
 * - duplicate `(tenantId, code)` → 409 `CODE_IN_USE`, no row, no audit
 * - same code in another tenant is allowed; duplicate name is allowed
 * - update replaces links atomically and audits `STUDY_UPDATED` before/after
 * - unknown / cross-tenant id → 404
 * - zero containers → 400 `VALIDATION_ERROR` with a container field error
 * - non-admin (`quimico` / `recepcionista`) → 403 + `CATALOG_ADMIN_ACTION_DENIED`
 * - tampered cross-tenant `methodId` / `containerId` → 400 (composite FK),
 *   creating no row
 * - `listStudyRows` is tenant-scoped, name-ordered, `price` is a string, and
 *   container refs are `{ id, name, color }`
 * - `getStudyFormOptions` is active-only but keeps the current referenced
 *   inactive rows labeled `(inactivo)`
 * - no tenant-B rows leak into tenant-A reads
 *
 * Session/seeding pattern mirrors `catalog-crud.test.ts`: seed tenants and
 * users through the owner client, sign in exactly ONCE per role in
 * `beforeAll` (the ephemeral branch has a small connection budget; per-test
 * sign-ins saturate it), then call the real plain actions with an
 * authenticated actor request.
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { runWithContext } from "../../../src/shared/context/request-context";
import type { CreateStudyInput } from "../../../src/modules/catalog/study-schemas";
import {
  addContainer,
  createTenant,
  insertStudy,
  linkContainer,
  seedCatalogs,
  type Catalogs,
} from "./study-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";

let owner: Client;
let tenantA: string;
let tenantB: string;
let catA: Catalogs;
let catB: Catalogs;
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
  const userId = `user-studycrud-${randomUUID()}`;
  const email = `studycrud-${randomUUID()}@example.com`;
  await owner.query(
    `INSERT INTO "user" (id, "tenantId", email, nickname, name, role, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [userId, tenantId, email, `studycrud${randomUUID().slice(0, 8)}`, "Study CRUD User", role],
  );
  await owner.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [`account-studycrud-${randomUUID()}`, userId, userId, passwordHash],
  );
  return { userId, email };
}

async function signIn(email: string, tenantId: string): Promise<Headers> {
  const { auth } = await import("../../../src/modules/auth/server/auth");
  const { headers: setHeaders } = await runWithContext(
    { requestId: `req-signin-${randomUUID()}`, tenant: { tenantId, role: "anonymous" } },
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

/** Full, valid create payload. `processDays` and the five flags stay absent
 *  by default so the defaults scenario can assert the schema's own defaults. */
function studyPayload(
  cat: Catalogs,
  overrides: Partial<CreateStudyInput> = {},
): CreateStudyInput {
  return {
    code: `C-${randomUUID()}`,
    name: `STUDY ${randomUUID().slice(0, 8).toUpperCase()}`,
    area: "QUIMICA",
    sampleTypeId: cat.sampleTypeId,
    methodId: cat.methodId,
    techniqueId: cat.techniqueId,
    equipmentId: cat.equipmentId,
    price: "100.00",
    containerIds: [cat.containerId],
    ...overrides,
  };
}

async function insertNamedMethod(
  tenantId: string,
  name: string,
  isActive = true,
): Promise<string> {
  const id = `method-${randomUUID()}`;
  await owner.query(
    `INSERT INTO "method" (id, "tenantId", name, "isActive", "updatedAt")
     VALUES ($1, $2, $3, $4, now())`,
    [id, tenantId, name, isActive],
  );
  return id;
}

async function linkedContainerIds(studyId: string): Promise<string[]> {
  const { rows } = await owner.query<{ containerId: string }>(
    'SELECT "containerId" FROM "study_container" WHERE "studyId" = $1',
    [studyId],
  );
  return rows.map((r) => r.containerId).sort();
}

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();

  tenantA = await createTenant(owner, "study-crud-a");
  tenantB = await createTenant(owner, "study-crud-b");
  catA = await seedCatalogs(owner, tenantA);
  catB = await seedCatalogs(owner, tenantB);

  // One scrypt hash reused by the three seeded users (same password) — avoids
  // two extra CPU-heavy derivations on the cold branch.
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

describe("study plain actions + typed queries (Phase 3 — CRUD, audit, tenant scope)", () => {
  it("createStudy persists scalars, two distinct container links, and STUDY_CREATED atomically", async () => {
    const secondContainerId = await addContainer(owner, tenantA, "TUBO EXTRA");
    const input = studyPayload(catA, {
      containerIds: [secondContainerId, catA.containerId],
    });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const result = await createStudy(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT code, name, area, "sampleTypeId", "methodId", "techniqueId",
              "equipmentId", "processDays", price::text AS price, tax,
              "printMethod", "printTechnique", "printEquipment", "printSample",
              "isActive", "tenantId"
         FROM "study" WHERE id = $1`,
      [result.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      code: input.code,
      name: input.name,
      area: "QUIMICA",
      sampleTypeId: catA.sampleTypeId,
      methodId: catA.methodId,
      techniqueId: catA.techniqueId,
      equipmentId: catA.equipmentId,
      price: "100.00",
      isActive: true,
      tenantId: tenantA,
    });

    const sortedContainers = [catA.containerId, secondContainerId].sort();
    expect(await linkedContainerIds(result.id)).toEqual(sortedContainers);

    const { rows: auditRows } = await owner.query(
      `SELECT entity, "entityId", action, before, after, "actorUserId"
         FROM "audit_log" WHERE "entityId" = $1`,
      [result.id],
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      entity: "Study",
      entityId: result.id,
      action: "STUDY_CREATED",
      before: null,
      actorUserId: adminUserId,
    });
    expect(auditRows[0].after).toMatchObject({
      code: input.code,
      price: "100.00",
      containerIds: sortedContainers,
    });
  });

  it("createStudy applies the schema defaults when processDays and the five flags are omitted", async () => {
    const input = studyPayload(catA);
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const result = await createStudy(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      `SELECT "processDays", tax, "printMethod", "printTechnique",
              "printEquipment", "printSample"
         FROM "study" WHERE id = $1`,
      [result.id],
    );
    expect(rows[0]).toEqual({
      processDays: 1,
      tax: false,
      printMethod: false,
      printTechnique: false,
      printEquipment: false,
      printSample: false,
    });
  });

  it("createStudy accepts a null equipmentId and audits it as null", async () => {
    const input = studyPayload(catA, { equipmentId: null });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const result = await createStudy(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      'SELECT "equipmentId" FROM "study" WHERE id = $1',
      [result.id],
    );
    expect(rows[0]).toEqual({ equipmentId: null });

    const { rows: auditRows } = await owner.query(
      'SELECT after FROM "audit_log" WHERE "entityId" = $1',
      [result.id],
    );
    expect(auditRows[0].after.equipmentId).toBeNull();
  });

  it("createStudy round-trips price 1234.50 through the Decimal column and audit as a string", async () => {
    const input = studyPayload(catA, { price: "1234.50" });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const result = await createStudy(input, req(adminHeaders, tenantA));

    const { rows } = await owner.query(
      'SELECT price::text AS price FROM "study" WHERE id = $1',
      [result.id],
    );
    expect(rows[0].price).toBe("1234.50");

    const { rows: auditRows } = await owner.query(
      'SELECT after FROM "audit_log" WHERE "entityId" = $1',
      [result.id],
    );
    expect(auditRows[0].after.price).toBe("1234.50");
  });

  it("createStudy rejects a duplicate (tenantId, code) with 409 and writes no row or audit", async () => {
    const code = `DUP-${randomUUID()}`;
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const first = await createStudy(studyPayload(catA, { code }), req(adminHeaders, tenantA));

    await expect(
      createStudy(studyPayload(catA, { code }), req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "CODE_IN_USE", status: 409 });

    const { rows: studyRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, code],
    );
    expect(studyRows[0].count).toBe(1);

    const { rows: auditRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "audit_log" WHERE "entityId" = $1 AND action = $2',
      [first.id, "STUDY_CREATED"],
    );
    expect(auditRows[0].count).toBe(1);
  });

  it("createStudy allows the same code in another tenant (uniqueness is per tenant)", async () => {
    const code = `XT-${randomUUID()}`;
    const foreignId = await insertStudy(owner, tenantB, catB, {
      code,
      name: "TENANT B STUDY",
    });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const created = await createStudy(
      studyPayload(catA, { code }),
      req(adminHeaders, tenantA),
    );
    expect(created.id).toBeTruthy();
    expect(created.id).not.toBe(foreignId);

    const { rows: localRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, code],
    );
    expect(localRows[0].count).toBe(1);
    const { rows: foreignRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantB, code],
    );
    expect(foreignRows[0].count).toBe(1);
  });

  it("createStudy allows a duplicate name with a different code", async () => {
    const name = `PERFIL LIPIDICO ${randomUUID()}`;
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    const first = await createStudy(studyPayload(catA, { name }), req(adminHeaders, tenantA));
    const second = await createStudy(studyPayload(catA, { name }), req(adminHeaders, tenantA));

    expect(second.id).not.toBe(first.id);
    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND name = $2',
      [tenantA, name],
    );
    expect(rows[0].count).toBe(2);
  });

  it("updateStudy replaces and dedupes container links and audits STUDY_UPDATED before/after", async () => {
    const keptContainerId = await addContainer(owner, tenantA, "TUBO B");
    const droppedContainerId = await addContainer(owner, tenantA, "TUBO A");
    const addedContainerId = await addContainer(owner, tenantA, "TUBO C");
    const created = studyPayload(catA, {
      containerIds: [keptContainerId, droppedContainerId],
      price: "50.00",
    });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );
    const { updateStudy } = await import(
      "../../../src/modules/catalog/server/update-study.action"
    );

    const original = await createStudy(created, req(adminHeaders, tenantA));
    expect(await linkedContainerIds(original.id)).toEqual(
      [keptContainerId, droppedContainerId].sort(),
    );

    await updateStudy(
      {
        ...created,
        id: original.id,
        // B + B + C: the schema dedupes to B,C and the links are REPLACED
        // (A is dropped, C is added).
        containerIds: [keptContainerId, keptContainerId, addedContainerId],
        price: "75.00",
      },
      req(adminHeaders, tenantA),
    );

    expect(await linkedContainerIds(original.id)).toEqual(
      [keptContainerId, addedContainerId].sort(),
    );
    const { rows: studyRows } = await owner.query(
      'SELECT price::text AS price FROM "study" WHERE id = $1',
      [original.id],
    );
    expect(studyRows[0].price).toBe("75.00");

    const { rows: auditRows } = await owner.query(
      'SELECT entity, action, before, after FROM "audit_log" WHERE "entityId" = $1 AND action = $2',
      [original.id, "STUDY_UPDATED"],
    );
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      entity: "Study",
      action: "STUDY_UPDATED",
      before: {
        price: "50.00",
        containerIds: [keptContainerId, droppedContainerId].sort(),
      },
      after: {
        price: "75.00",
        containerIds: [keptContainerId, addedContainerId].sort(),
      },
    });
  });

  it("updateStudy returns 404 for an unknown id and for a cross-tenant id", async () => {
    const { updateStudy } = await import(
      "../../../src/modules/catalog/server/update-study.action"
    );
    const foreignId = await insertStudy(owner, tenantB, catB, {
      name: "FOREIGN UPDATE TARGET",
    });

    await expect(
      updateStudy(
        { ...studyPayload(catA), id: randomUUID() },
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    await expect(
      updateStudy({ ...studyPayload(catA), id: foreignId }, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const { rows } = await owner.query('SELECT name FROM "study" WHERE id = $1', [
      foreignId,
    ]);
    expect(rows).toEqual([{ name: "FOREIGN UPDATE TARGET" }]);
  });

  it("createStudy rejects zero containers with 400 VALIDATION_ERROR and a container field error", async () => {
    const input = studyPayload(catA, { containerIds: [] });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    await expect(
      createStudy(input, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      details: { fieldErrors: { containerIds: expect.any(Array) } },
    });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(rows[0].count).toBe(0);
  });

  it("a quimico createStudy attempt is rejected 403 and logged CATALOG_ADMIN_ACTION_DENIED", async () => {
    const input = studyPayload(catA);
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    await expect(
      createStudy(input, req(quimicoHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });

    const { rows } = await owner.query(
      'SELECT entity, action, "entityId", after FROM "audit_log" WHERE "actorUserId" = $1',
      [quimicoUserId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: "Study",
      action: "CATALOG_ADMIN_ACTION_DENIED",
      entityId: quimicoUserId,
      after: { attemptedAction: "STUDY_CREATE" },
    });

    const { rows: studyRows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(studyRows[0].count).toBe(0);
  });

  it("a recepcionista updateStudy attempt is rejected 403 and logged with the target id", async () => {
    const targetId = await insertStudy(owner, tenantA, catA, {
      name: "DENIAL TARGET",
    });
    const { updateStudy } = await import(
      "../../../src/modules/catalog/server/update-study.action"
    );

    await expect(
      updateStudy(
        { ...studyPayload(catA), id: targetId },
        req(recepcionistaHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    const { rows } = await owner.query(
      'SELECT entity, action, "entityId", after FROM "audit_log" WHERE "actorUserId" = $1',
      [recepcionistaUserId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entity: "Study",
      action: "CATALOG_ADMIN_ACTION_DENIED",
      entityId: targetId,
      after: { attemptedAction: "STUDY_UPDATE" },
    });

    const { rows: targetRows } = await owner.query(
      'SELECT name FROM "study" WHERE id = $1',
      [targetId],
    );
    expect(targetRows).toEqual([{ name: "DENIAL TARGET" }]);
  });

  it("createStudy maps a tampered cross-tenant methodId (composite FK) to 400 and writes no row", async () => {
    const input = studyPayload(catA, { methodId: catB.methodId });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    await expect(
      createStudy(input, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(rows[0].count).toBe(0);

    const { rows: auditRows } = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "audit_log" WHERE after->>'code' = $1`,
      [input.code],
    );
    expect(auditRows[0].count).toBe(0);
  });

  it("createStudy maps a tampered cross-tenant containerId (composite FK) to 400 and writes no row", async () => {
    const input = studyPayload(catA, { containerIds: [catB.containerId] });
    const { createStudy } = await import(
      "../../../src/modules/catalog/server/create-study.action"
    );

    await expect(
      createStudy(input, req(adminHeaders, tenantA)),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE "tenantId" = $1 AND code = $2',
      [tenantA, input.code],
    );
    expect(rows[0].count).toBe(0);

    const { rows: linkRows } = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "study_container" WHERE "containerId" = $1 AND "tenantId" = $2`,
      [catB.containerId, tenantA],
    );
    expect(linkRows[0].count).toBe(0);
  });

  it("listStudyRows is tenant-scoped, name-ordered, price-string, with container refs", async () => {
    const readTenant = await createTenant(owner, "study-reads");
    const readCat = await seedCatalogs(owner, readTenant);
    await owner.query('UPDATE "container" SET color = $2 WHERE id = $1', [
      readCat.containerId,
      "lila",
    ]);

    const studyB = await insertStudy(owner, readTenant, readCat, {
      code: `RDB-${randomUUID()}`,
      name: "B STUDY",
    });
    const studyA = await insertStudy(owner, readTenant, readCat, {
      code: `RDA-${randomUUID()}`,
      name: "A STUDY",
    });
    await linkContainer(owner, readTenant, studyB, readCat.containerId);
    await linkContainer(owner, readTenant, studyA, readCat.containerId);
    // Foreign tenant row: must never leak into tenant A's list.
    await insertStudy(owner, tenantB, catB, {
      code: `RDC-${randomUUID()}`,
      name: "C STUDY",
    });

    const { listStudyRows, countActiveStudies } = await import(
      "../../../src/modules/catalog/server/study-queries"
    );
    const rows = await listStudyRows({ tenantId: readTenant, role: "admin" });

    expect(rows.map((r) => r.name)).toEqual(["A STUDY", "B STUDY"]);
    expect(rows.some((r) => r.name === "C STUDY")).toBe(false);

    const { rows: containerRows } = await owner.query(
      'SELECT name, color FROM "container" WHERE id = $1',
      [readCat.containerId],
    );
    expect(rows[0].containers).toEqual([
      {
        id: readCat.containerId,
        name: containerRows[0].name,
        color: "lila",
      },
    ]);
    expect(rows[0].price).toBe("100.00");
    expect(typeof rows[0].price).toBe("string");
    expect(rows[0].isActive).toBe(true);

    const { rows: methodRows } = await owner.query(
      'SELECT name FROM "method" WHERE id = $1',
      [readCat.methodId],
    );
    expect(rows[0].method).toEqual({
      id: readCat.methodId,
      name: methodRows[0].name,
    });

    expect(await countActiveStudies({ tenantId: readTenant, role: "admin" })).toBe(2);
  });

  it("getStudyFormOptions is active-only by default and keeps current inactive references labeled (inactivo)", async () => {
    const optionTenant = await createTenant(owner, "study-options");
    const optionCat = await seedCatalogs(owner, optionTenant);

    const activeMethodA = await insertNamedMethod(optionTenant, "A METHOD");
    await owner.query('UPDATE "method" SET name = $2 WHERE id = $1', [
      optionCat.methodId,
      "B METHOD",
    ]);
    const inactiveMethodId = await insertNamedMethod(
      optionTenant,
      "OMEGA METHOD",
      false,
    );

    const secondActiveContainerId = await addContainer(
      owner,
      optionTenant,
      "A CONTAINER",
    );
    await owner.query('UPDATE "container" SET name = $2 WHERE id = $1', [
      optionCat.containerId,
      "B CONTAINER",
    ]);
    const inactiveContainerId = await addContainer(
      owner,
      optionTenant,
      "Z INACTIVE CONTAINER",
    );
    await owner.query(
      `UPDATE "container" SET "isActive" = false, color = 'verde' WHERE id = $1`,
      [inactiveContainerId],
    );
    const { rows: inactiveContainerRows } = await owner.query(
      'SELECT name FROM "container" WHERE id = $1',
      [inactiveContainerId],
    );

    const { getStudyFormOptions } = await import(
      "../../../src/modules/catalog/server/study-queries"
    );

    // Create form: active-only, name-ordered.
    const createOptions = await getStudyFormOptions({
      tenantId: optionTenant,
      role: "admin",
    });
    expect(createOptions.methods.map((m) => m.id)).toEqual([
      activeMethodA,
      optionCat.methodId,
    ]);
    expect(createOptions.methods.map((m) => m.id)).not.toContain(inactiveMethodId);
    expect(createOptions.containers.map((c) => c.id)).toEqual([
      secondActiveContainerId,
      optionCat.containerId,
    ]);
    expect(createOptions.containers.map((c) => c.id)).not.toContain(
      inactiveContainerId,
    );

    // Edit form: active rows PLUS the current (inactive) references, labeled.
    const editOptions = await getStudyFormOptions(
      { tenantId: optionTenant, role: "admin" },
      {
        sampleTypeId: optionCat.sampleTypeId,
        methodId: inactiveMethodId,
        techniqueId: optionCat.techniqueId,
        equipmentId: optionCat.equipmentId,
        containerIds: [inactiveContainerId],
      },
    );
    expect(editOptions.methods.map((m) => m.name)).toEqual([
      "A METHOD",
      "B METHOD",
      "OMEGA METHOD (inactivo)",
    ]);
    const inactiveContainerOption = editOptions.containers.find(
      (c) => c.id === inactiveContainerId,
    );
    expect(inactiveContainerOption?.name).toBe(
      `${inactiveContainerRows[0].name} (inactivo)`,
    );
  });
});

describe("study lifecycle plain actions (Phase 4 — deactivate/reactivate, no-op, tenant scope)", () => {
  /** Insert a study in the requested lifecycle state and freeze `updatedAt`
   *  in the past, so ANY real UPDATE (even one that re-writes the same
   *  `isActive` value) is detectable by the no-op scenarios. */
  async function insertLifecycleStudy(
    tenantId: string,
    cat: Catalogs,
    isActive: boolean,
  ): Promise<string> {
    const id = await insertStudy(owner, tenantId, cat, {
      name: `LIFECYCLE ${randomUUID().slice(0, 8).toUpperCase()}`,
    });
    await owner.query(
      `UPDATE "study"
          SET "isActive" = $2, "updatedAt" = '2020-01-01T00:00:00Z'
        WHERE id = $1`,
      [id, isActive],
    );
    return id;
  }

  async function lifecycleState(
    id: string,
  ): Promise<{ isActive: boolean; updatedAt: Date }> {
    const { rows } = await owner.query(
      'SELECT "isActive", "updatedAt" FROM "study" WHERE id = $1',
      [id],
    );
    return rows[0];
  }

  async function lifecycleAudit(id: string) {
    const { rows } = await owner.query(
      'SELECT entity, action, before, after FROM "audit_log" WHERE "entityId" = $1 ORDER BY action',
      [id],
    );
    return rows;
  }

  it("deactivateStudy flips an active study to false, audits STUDY_DEACTIVATED, and keeps the row", async () => {
    const id = await insertLifecycleStudy(tenantA, catA, true);
    const frozen = await lifecycleState(id);
    const { deactivateStudy } = await import(
      "../../../src/modules/catalog/server/deactivate-study.action"
    );

    const result = await deactivateStudy({ id }, req(adminHeaders, tenantA));

    expect(result).toEqual({ id });
    const state = await lifecycleState(id);
    expect(state.isActive).toBe(false);
    expect(state.updatedAt.getTime()).not.toBe(frozen.updatedAt.getTime());

    const audit = await lifecycleAudit(id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Study",
      action: "STUDY_DEACTIVATED",
      before: { isActive: true },
      after: { isActive: false },
    });

    const { rows } = await owner.query(
      'SELECT COUNT(*)::int AS count FROM "study" WHERE id = $1',
      [id],
    );
    expect(rows[0].count).toBe(1);
  });

  it("reactivateStudy flips an inactive study to true and audits STUDY_REACTIVATED", async () => {
    const id = await insertLifecycleStudy(tenantA, catA, false);
    const frozen = await lifecycleState(id);
    const { reactivateStudy } = await import(
      "../../../src/modules/catalog/server/reactivate-study.action"
    );

    const result = await reactivateStudy({ id }, req(adminHeaders, tenantA));

    expect(result).toEqual({ id });
    const state = await lifecycleState(id);
    expect(state.isActive).toBe(true);
    expect(state.updatedAt.getTime()).not.toBe(frozen.updatedAt.getTime());

    const audit = await lifecycleAudit(id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Study",
      action: "STUDY_REACTIVATED",
      before: { isActive: false },
      after: { isActive: true },
    });
  });

  it("deactivateStudy is a no-op (no mutation, no audit) for an already-inactive study", async () => {
    const id = await insertLifecycleStudy(tenantA, catA, false);
    const frozen = await lifecycleState(id);
    const { deactivateStudy } = await import(
      "../../../src/modules/catalog/server/deactivate-study.action"
    );

    await expect(
      deactivateStudy({ id }, req(adminHeaders, tenantA)),
    ).resolves.toEqual({ id });

    const state = await lifecycleState(id);
    expect(state.isActive).toBe(false);
    expect(state.updatedAt.getTime()).toBe(frozen.updatedAt.getTime());
    expect(await lifecycleAudit(id)).toHaveLength(0);
  });

  it("reactivateStudy is a no-op (no mutation, no audit) for an already-active study", async () => {
    const id = await insertLifecycleStudy(tenantA, catA, true);
    const frozen = await lifecycleState(id);
    const { reactivateStudy } = await import(
      "../../../src/modules/catalog/server/reactivate-study.action"
    );

    await expect(
      reactivateStudy({ id }, req(adminHeaders, tenantA)),
    ).resolves.toEqual({ id });

    const state = await lifecycleState(id);
    expect(state.isActive).toBe(true);
    expect(state.updatedAt.getTime()).toBe(frozen.updatedAt.getTime());
    expect(await lifecycleAudit(id)).toHaveLength(0);
  });

  it("deactivateStudy and reactivateStudy return 404 for unknown and cross-tenant ids", async () => {
    const { deactivateStudy } = await import(
      "../../../src/modules/catalog/server/deactivate-study.action"
    );
    const { reactivateStudy } = await import(
      "../../../src/modules/catalog/server/reactivate-study.action"
    );
    const foreignActiveId = await insertLifecycleStudy(tenantB, catB, true);
    const foreignInactiveId = await insertLifecycleStudy(tenantB, catB, false);

    for (const action of [deactivateStudy, reactivateStudy]) {
      await expect(
        action({ id: randomUUID() }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      await expect(
        action({ id: foreignActiveId }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      await expect(
        action({ id: foreignInactiveId }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    }

    // RLS hid both rows: neither state changed and no audit row was written.
    expect((await lifecycleState(foreignActiveId)).isActive).toBe(true);
    expect((await lifecycleState(foreignInactiveId)).isActive).toBe(false);
    expect(await lifecycleAudit(foreignActiveId)).toHaveLength(0);
    expect(await lifecycleAudit(foreignInactiveId)).toHaveLength(0);
  });
});
