/**
 * Story 2.5 (slice 2/2) — Package plain server actions + typed queries
 * against a REAL Postgres database with no mocks (RLS/audit evidence requires
 * real Postgres, `fileParallelism: false`).
 *
 * Covers:
 * - create persists the Package, deduplicated `PackageStudy` links, and a
 *   `PACKAGE_CREATED` audit entry atomically (entity "Package", before null,
 *   sorted `studyIds`, fixed-2 price string, actor + timestamp)
 * - defaults (`processDays` 1, `patientConditions` null)
 * - duplicate `(tenantId, code)` → 409 `CODE_IN_USE`, no row/audit; same code
 *   in another tenant allowed; duplicate name allowed
 * - validation 400s (code/name/price/processDays/<2 distinct studies) with no
 *   writes
 * - tampered cross-tenant study id → 400 and rollback (no partial link loss)
 * - update replaces links atomically (deduped) and audits before/after
 * - unknown/cross-tenant package id → 404
 * - lifecycle deactivate/reactivate audits, no-op skips, 404 cross-tenant
 * - non-admin create/update/deactivate/reactivate → 403 +
 *   `CATALOG_ADMIN_ACTION_DENIED` with `PACKAGE_*` attempted actions
 * - `listPackageRows` tenant-scoped, name-ordered, price string, linked
 *   studies `{id, code, name}` sorted by name
 * - `getPackageFormOptions` active-only, name-ordered, current inactive
 *   labeled `(inactivo)`
 * - `countActivePackages` excludes inactive/foreign packages
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { runWithContext } from "../../../src/shared/context/request-context";
import type {
  CreatePackageInput,
  UpdatePackageInput,
} from "../../../src/modules/catalog/package-schemas";
import {
  asTenant,
  createTenant,
  insertPackage,
  insertStudy,
  linkStudy,
  linkedStudyIds,
  seedCatalogs,
  type Catalogs,
} from "./package-fixtures";

const PASSWORD = "Correct-Horse-Battery-Staple-1!";

let owner: Client;
let tenantA: string;
let tenantB: string;
let catA: Catalogs;
let catB: Catalogs;
let adminHeaders: Headers;
let adminUserId: string;
let tenantBAdminHeaders: Headers;
let quimicoHeaders: Headers;
let quimicoUserId: string;
let recepcionistaHeaders: Headers;
let recepcionistaUserId: string;

async function seedUser(
  tenantId: string,
  role: "admin" | "quimico" | "recepcionista",
  passwordHash: string,
): Promise<{ userId: string; email: string }> {
  const userId = `user-pkgcrud-${randomUUID()}`;
  const email = `pkgcrud-${randomUUID()}@example.com`;
  await owner.query(
    `INSERT INTO "user" (id, "tenantId", email, nickname, name, role, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [
      userId,
      tenantId,
      email,
      `pkgcrud${randomUUID().slice(0, 8)}`,
      "Package CRUD User",
      role,
    ],
  );
  await owner.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $3, $4, now())`,
    [`account-pkgcrud-${randomUUID()}`, userId, userId, passwordHash],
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

function packagePayload(
  studyIds: string[],
  overrides: Partial<CreatePackageInput> = {},
): CreatePackageInput {
  return {
    code: `PKG-${randomUUID()}`,
    name: `PAQUETE ${randomUUID().slice(0, 8).toUpperCase()}`,
    patientConditions: "Ayuno de 12 horas",
    processDays: "2",
    price: "450.00",
    studyIds,
    ...overrides,
  };
}

async function makeStudies(
  tenantId: string,
  cat: Catalogs,
  count: number,
  prefix = "STUDY",
): Promise<Array<{ id: string; code: string; name: string }>> {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const code = `${prefix}-${suffix}-${i}`;
    const name = `${prefix} ${prefix}${i} ${suffix}`;
    const id = await insertStudy(owner, tenantId, cat, { code, name });
    out.push({ id, code, name });
  }
  return out;
}

async function packageRow(id: string) {
  const { rows } = await owner.query<{
    tenantId: string;
    code: string;
    name: string;
    patientConditions: string | null;
    processDays: number;
    price: string;
    isActive: boolean;
  }>(
    `SELECT "tenantId", code, name, "patientConditions", "processDays",
            price::text AS price, "isActive"
       FROM "package" WHERE id = $1`,
    [id],
  );
  return rows[0];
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

async function countPackageAudit(entityId: string, action?: string) {
  const { rows } = action
    ? await owner.query(
        `SELECT COUNT(*)::int AS count FROM "audit_log"
          WHERE entity = 'Package' AND "entityId" = $1 AND action = $2`,
        [entityId, action],
      )
    : await owner.query(
        `SELECT COUNT(*)::int AS count FROM "audit_log"
          WHERE entity = 'Package' AND "entityId" = $1
            AND action LIKE 'PACKAGE_%'`,
        [entityId],
      );
  return rows[0].count as number;
}

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();

  tenantA = await createTenant(owner, "package-crud-a");
  tenantB = await createTenant(owner, "package-crud-b");
  catA = await seedCatalogs(owner, tenantA);
  catB = await seedCatalogs(owner, tenantB);

  const passwordHash = await hashPassword(PASSWORD);

  const admin = await seedUser(tenantA, "admin", passwordHash);
  adminUserId = admin.userId;
  adminHeaders = await signIn(admin.email, tenantA);

  const tenantBAdmin = await seedUser(tenantB, "admin", passwordHash);
  tenantBAdminHeaders = await signIn(tenantBAdmin.email, tenantB);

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

describe("createPackage — persistence, audit, validation, uniqueness, scope", () => {
  it("persists the Package, two links, and PACKAGE_CREATED atomically with author, timestamp, and snapshots", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "CREATE");

    const result = await createPackage(
      packagePayload(
        [studies[1].id, studies[0].id],
        {
          code: `CRE-${randomUUID().slice(0, 8)}`,
          name: "PERFIL LIPIDICO",
          patientConditions: "Ayuno de 12 horas",
          processDays: "3",
          price: "450.00",
        },
      ),
      req(adminHeaders, tenantA),
    );

    expect(await packageRow(result.id)).toEqual({
      tenantId: tenantA,
      code: expect.any(String),
      name: "PERFIL LIPIDICO",
      patientConditions: "Ayuno de 12 horas",
      processDays: 3,
      price: "450.00",
      isActive: true,
    });
    const sortedIds = [studies[0].id, studies[1].id].sort();
    expect(await linkedStudyIds(owner, tenantA, result.id)).toEqual(sortedIds);

    const audit = await auditRowsFor(result.id, "PACKAGE_CREATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Package",
      entityId: result.id,
      action: "PACKAGE_CREATED",
      before: null,
      after: {
        code: expect.any(String),
        name: "PERFIL LIPIDICO",
        patientConditions: "Ayuno de 12 horas",
        processDays: 3,
        price: "450.00",
        studyIds: sortedIds,
      },
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();
    expect(Number.isNaN(new Date(audit[0].createdAt).getTime())).toBe(false);
    expect(Object.keys(audit[0].after).sort()).toEqual(
      ["code", "name", "patientConditions", "processDays", "price", "studyIds"].sort(),
    );
  });

  it("applies defaults (processDays 1, patientConditions null) and dedupes studyIds", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "DEF");

    const result = await createPackage(
      packagePayload([studies[0].id, studies[1].id, studies[1].id], {
        processDays: undefined,
        patientConditions: "",
      }),
      req(adminHeaders, tenantA),
    );

    const row = await packageRow(result.id);
    expect(row.processDays).toBe(1);
    expect(row.patientConditions).toBeNull();
    expect(await linkedStudyIds(owner, tenantA, result.id)).toEqual(
      [studies[0].id, studies[1].id].sort(),
    );
    const audit = await auditRowsFor(result.id, "PACKAGE_CREATED");
    expect(audit[0].after).toMatchObject({
      processDays: 1,
      patientConditions: null,
      studyIds: [studies[0].id, studies[1].id].sort(),
    });
  });

  it("rejects invalid input with 400 field errors and writes no package, link, or audit", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "INV");
    const before = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "package" WHERE "tenantId" = $1`,
      [tenantA],
    );
    const auditBefore = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "audit_log"
        WHERE entity = 'Package' AND action = 'PACKAGE_CREATED' AND "tenantId" = $1`,
      [tenantA],
    );

    const cases: Array<{ overrides: Partial<CreatePackageInput>; field: string }> = [
      { overrides: { code: "" }, field: "code" },
      { overrides: { name: "" }, field: "name" },
      { overrides: { price: "12.345" }, field: "price" },
      { overrides: { price: "-1" }, field: "price" },
      { overrides: { price: "" }, field: "price" },
      { overrides: { processDays: "-1" }, field: "processDays" },
      { overrides: { processDays: "1.5" }, field: "processDays" },
      { overrides: { studyIds: [] }, field: "studyIds" },
      { overrides: { studyIds: [studies[0].id] }, field: "studyIds" },
      {
        overrides: { studyIds: [studies[0].id, studies[0].id] },
        field: "studyIds",
      },
    ];
    for (const { overrides, field } of cases) {
      await expect(
        createPackage(
          packagePayload([studies[0].id, studies[1].id], overrides),
          req(adminHeaders, tenantA),
        ),
        `case ${JSON.stringify(overrides)}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { [field]: expect.any(Array) } },
      });
    }

    const after = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "package" WHERE "tenantId" = $1`,
      [tenantA],
    );
    expect(after.rows[0].count).toBe(before.rows[0].count);
    const auditAfter = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "audit_log"
        WHERE entity = 'Package' AND action = 'PACKAGE_CREATED' AND "tenantId" = $1`,
      [tenantA],
    );
    expect(auditAfter.rows[0].count).toBe(auditBefore.rows[0].count);
    const orphanLinks = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "package_study"
        WHERE "tenantId" = $1 AND "studyId" = ANY($2::text[])`,
      [tenantA, [studies[0].id, studies[1].id]],
    );
    expect(orphanLinks.rows[0].count).toBe(0);
  });

  it("rejects a duplicate (tenantId, code) with 409 CODE_IN_USE and writes no row or audit; allows same code in another tenant and duplicate name", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studiesA = await makeStudies(tenantA, catA, 2, "DUP");
    const studiesB = await makeStudies(tenantB, catB, 2, "DUP");
    const code = `DUP-${randomUUID().slice(0, 8)}`;

    const first = await createPackage(
      packagePayload([studiesA[0].id, studiesA[1].id], {
        code,
        name: "PERFIL LIPIDICO",
      }),
      req(adminHeaders, tenantA),
    );
    expect(await countPackageAudit(first.id, "PACKAGE_CREATED")).toBe(1);

    await expect(
      createPackage(
        packagePayload([studiesA[0].id, studiesA[1].id], {
          code,
          name: "OTRO NOMBRE",
        }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "CODE_IN_USE",
      status: 409,
      message: "Ya existe un paquete con este código.",
    });
    const dupes = await owner.query(
      `SELECT id FROM "package" WHERE "tenantId" = $1 AND code = $2`,
      [tenantA, code],
    );
    expect(dupes.rows).toHaveLength(1);

    // Same code in another tenant is allowed.
    const other = await createPackage(
      packagePayload([studiesB[0].id, studiesB[1].id], {
        code,
        name: "PERFIL LIPIDICO B",
      }),
      req(tenantBAdminHeaders, tenantB),
    );
    expect(await packageRow(other.id)).toMatchObject({
      tenantId: tenantB,
      code,
    });

    // Duplicate name with a different code is allowed.
    const sameName = await createPackage(
      packagePayload([studiesA[0].id, studiesA[1].id], {
        code: `NAM-${randomUUID().slice(0, 8)}`,
        name: "PERFIL LIPIDICO",
      }),
      req(adminHeaders, tenantA),
    );
    expect(await packageRow(sameName.id)).toMatchObject({
      name: "PERFIL LIPIDICO",
    });
  });

  it("rejects a tampered cross-tenant study id with 400 and writes no package, link, or audit", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studiesA = await makeStudies(tenantA, catA, 2, "TAM");
    const foreignStudy = await makeStudies(tenantB, catB, 1, "FOR");
    const code = `TAM-${randomUUID().slice(0, 8)}`;

    await expect(
      createPackage(
        packagePayload([studiesA[0].id, foreignStudy[0].id], { code }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      message: "La referencia seleccionada no es válida.",
    });

    const rows = await owner.query(
      `SELECT id FROM "package" WHERE "tenantId" = $1 AND code = $2`,
      [tenantA, code],
    );
    expect(rows.rows).toHaveLength(0);
    const links = await owner.query(
      `SELECT id FROM "package_study" WHERE "tenantId" = $1 AND "studyId" = $2`,
      [tenantA, studiesA[0].id],
    );
    expect(links.rows).toHaveLength(0);
  });

  it("denies non-admin create with 403 and logs CATALOG_ADMIN_ACTION_DENIED with attemptedAction PACKAGE_CREATE", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "DENY");

    for (const headers of [quimicoHeaders, recepcionistaHeaders]) {
      await expect(
        createPackage(
          packagePayload([studies[0].id, studies[1].id]),
          req(headers, tenantA),
        ),
      ).rejects.toMatchObject({ status: 403 });
    }

    const { rows } = await owner.query(
      `SELECT entity, action, after FROM "audit_log"
        WHERE entity = 'Package' AND action = 'CATALOG_ADMIN_ACTION_DENIED'
          AND after->>'attemptedAction' = 'PACKAGE_CREATE'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0]).toMatchObject({
      entity: "Package",
      action: "CATALOG_ADMIN_ACTION_DENIED",
    });
    const links = await owner.query(
      `SELECT COUNT(*)::int AS count FROM "package_study"
        WHERE "tenantId" = $1 AND "studyId" = $2`,
      [tenantA, studies[0].id],
    );
    expect(links.rows[0].count).toBe(0);
  });
});

describe("updatePackage — links replacement, audit, validation, scope", () => {
  it("replaces links atomically (deduped) and audits PACKAGE_UPDATED before/after with sorted studyIds", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const { updatePackage } = await import(
      "../../../src/modules/catalog/server/update-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 3, "UPD");

    const created = await createPackage(
      packagePayload([studies[0].id, studies[1].id], {
        name: "PAQUETE ORIGINAL",
        price: "300.00",
        processDays: "2",
        patientConditions: "Ayuno",
      }),
      req(adminHeaders, tenantA),
    );

    const updateInput: UpdatePackageInput = {
      id: created.id,
      code: `UPD-${randomUUID().slice(0, 8)}`,
      name: "PAQUETE ACTUALIZADO",
      patientConditions: "",
      processDays: "4",
      price: "525.50",
      studyIds: [studies[1].id, studies[1].id, studies[2].id],
    };
    await updatePackage(updateInput, req(adminHeaders, tenantA));

    expect(await packageRow(created.id)).toEqual({
      tenantId: tenantA,
      code: updateInput.code,
      name: "PAQUETE ACTUALIZADO",
      patientConditions: null,
      processDays: 4,
      price: "525.50",
      isActive: true,
    });
    const afterIds = [studies[1].id, studies[2].id].sort();
    expect(await linkedStudyIds(owner, tenantA, created.id)).toEqual(afterIds);

    const audit = await auditRowsFor(created.id, "PACKAGE_UPDATED");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entity: "Package",
      entityId: created.id,
      action: "PACKAGE_UPDATED",
      before: {
        name: "PAQUETE ORIGINAL",
        patientConditions: "Ayuno",
        processDays: 2,
        price: "300.00",
        studyIds: [studies[0].id, studies[1].id].sort(),
      },
      after: {
        code: updateInput.code,
        name: "PAQUETE ACTUALIZADO",
        patientConditions: null,
        processDays: 4,
        price: "525.50",
        studyIds: afterIds,
      },
      actorUserId: adminUserId,
    });
    expect(audit[0].createdAt).toBeTruthy();
  });

  it("rejects invalid update input, duplicate code, and tampered cross-tenant study with no row/link/audit change", async () => {
    const { createPackage } = await import(
      "../../../src/modules/catalog/server/create-package.action"
    );
    const { updatePackage } = await import(
      "../../../src/modules/catalog/server/update-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 3, "UINV");
    const foreign = await makeStudies(tenantB, catB, 1, "UFOR");

    const existing = await createPackage(
      packagePayload([studies[0].id, studies[1].id], {
        code: `U1-${randomUUID().slice(0, 8)}`,
        price: "300.00",
      }),
      req(adminHeaders, tenantA),
    );
    const second = await createPackage(
      packagePayload([studies[1].id, studies[2].id], {
        code: `U2-${randomUUID().slice(0, 8)}`,
      }),
      req(adminHeaders, tenantA),
    );
    const secondRowBefore = await packageRow(second.id);
    const secondLinksBefore = await linkedStudyIds(owner, tenantA, second.id);

    const baseUpdate = (overrides: Partial<UpdatePackageInput> = {}): UpdatePackageInput => ({
      id: second.id,
      code: secondRowBefore.code,
      name: secondRowBefore.name,
      patientConditions: "",
      processDays: "2",
      price: "450.00",
      studyIds: secondLinksBefore,
      ...overrides,
    });

    const invalidCases: Array<{ overrides: Partial<UpdatePackageInput>; field: string }> = [
      { overrides: { price: "12.345" }, field: "price" },
      { overrides: { processDays: "-1" }, field: "processDays" },
      { overrides: { studyIds: [studies[0].id] }, field: "studyIds" },
      { overrides: { id: "" }, field: "id" },
    ];
    for (const { overrides, field } of invalidCases) {
      await expect(
        updatePackage(baseUpdate(overrides), req(adminHeaders, tenantA)),
        `case ${JSON.stringify(overrides)}`,
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { [field]: expect.any(Array) } },
      });
    }

    await expect(
      updatePackage(
        baseUpdate({ code: (await packageRow(existing.id)).code }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ code: "CODE_IN_USE", status: 409 });

    await expect(
      updatePackage(
        baseUpdate({ studyIds: [studies[0].id, foreign[0].id] }),
        req(adminHeaders, tenantA),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      message: "La referencia seleccionada no es válida.",
    });

    expect(await packageRow(second.id)).toEqual(secondRowBefore);
    expect(await linkedStudyIds(owner, tenantA, second.id)).toEqual(
      secondLinksBefore,
    );
    expect(await countPackageAudit(second.id, "PACKAGE_UPDATED")).toBe(0);
    expect(await countPackageAudit(existing.id, "PACKAGE_UPDATED")).toBe(0);
  });

  it("returns 404 for an unknown or cross-tenant package and changes nothing", async () => {
    const { updatePackage } = await import(
      "../../../src/modules/catalog/server/update-package.action"
    );
    const studiesA = await makeStudies(tenantA, catA, 2, "NF");
    const foreignStudies = await makeStudies(tenantB, catB, 2, "NFB");
    const foreignPackage = await insertPackage(owner, tenantB);
    await linkStudy(owner, tenantB, foreignPackage, foreignStudies[0].id);
    await linkStudy(owner, tenantB, foreignPackage, foreignStudies[1].id);

    for (const id of [randomUUID(), foreignPackage]) {
      await expect(
        updatePackage(
          {
            id,
            code: `NF-${randomUUID().slice(0, 8)}`,
            name: "NO DEBE ACTUALIZAR",
            patientConditions: "",
            processDays: "1",
            price: "10.00",
            studyIds: [studiesA[0].id, studiesA[1].id],
          },
          req(adminHeaders, tenantA),
        ),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 404,
        message: "Paquete no encontrado.",
      });
    }

    expect(await packageRow(foreignPackage)).toMatchObject({
      name: "PACKAGE FIXTURE",
    });
    expect(await linkedStudyIds(owner, tenantB, foreignPackage)).toEqual(
      [foreignStudies[0].id, foreignStudies[1].id].sort(),
    );
    expect(await countPackageAudit(foreignPackage)).toBe(0);
  });

  it("denies non-admin update with 403 and logs attemptedAction PACKAGE_UPDATE", async () => {
    const { updatePackage } = await import(
      "../../../src/modules/catalog/server/update-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "UDENY");
    const created = await createPackageForTest(studies, req(adminHeaders, tenantA));
    const before = await packageRow(created);

    await expect(
      updatePackage(
        {
          id: created,
          code: before.code,
          name: "HACKED",
          patientConditions: "",
          processDays: "1",
          price: "1.00",
          studyIds: [studies[0].id, studies[1].id],
        },
        req(quimicoHeaders, tenantA),
      ),
    ).rejects.toMatchObject({ status: 403 });

    const { rows } = await owner.query(
      `SELECT entity, "entityId", action, after FROM "audit_log"
        WHERE action = 'CATALOG_ADMIN_ACTION_DENIED'
          AND "actorUserId" = $1 AND after->>'attemptedAction' = 'PACKAGE_UPDATE'
          AND "entityId" = $2`,
      [quimicoUserId, created],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity: "Package", entityId: created });
    expect((await packageRow(created)).name).toBe(before.name);
  });
});

async function createPackageForTest(
  studies: Array<{ id: string }>,
  request: ReturnType<typeof req>,
): Promise<string> {
  const { createPackage } = await import(
    "../../../src/modules/catalog/server/create-package.action"
  );
  const result = await createPackage(
    packagePayload([studies[0].id, studies[1].id]),
    request,
  );
  return result.id;
}

describe("deactivatePackage / reactivatePackage — lifecycle, audit, scope", () => {
  it("deactivates and reactivates, auditing before/after and skipping no-ops; keeps links", async () => {
    const { deactivatePackage } = await import(
      "../../../src/modules/catalog/server/deactivate-package.action"
    );
    const { reactivatePackage } = await import(
      "../../../src/modules/catalog/server/reactivate-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "LIFE");
    const created = await createPackageForTest(studies, req(adminHeaders, tenantA));
    const linksBefore = await linkedStudyIds(owner, tenantA, created);

    await deactivatePackage({ id: created }, req(adminHeaders, tenantA));
    expect(await packageRow(created)).toMatchObject({ isActive: false });
    expect(await linkedStudyIds(owner, tenantA, created)).toEqual(linksBefore);
    const deact = await auditRowsFor(created, "PACKAGE_DEACTIVATED");
    expect(deact).toHaveLength(1);
    expect(deact[0]).toMatchObject({
      entity: "Package",
      entityId: created,
      action: "PACKAGE_DEACTIVATED",
      before: { isActive: true },
      after: { isActive: false },
      actorUserId: adminUserId,
    });
    expect(deact[0].createdAt).toBeTruthy();

    // No-op deactivate writes nothing.
    await deactivatePackage({ id: created }, req(adminHeaders, tenantA));
    expect(await auditRowsFor(created, "PACKAGE_DEACTIVATED")).toHaveLength(1);

    await reactivatePackage({ id: created }, req(adminHeaders, tenantA));
    expect(await packageRow(created)).toMatchObject({ isActive: true });
    const react = await auditRowsFor(created, "PACKAGE_REACTIVATED");
    expect(react).toHaveLength(1);
    expect(react[0]).toMatchObject({
      entity: "Package",
      entityId: created,
      action: "PACKAGE_REACTIVATED",
      before: { isActive: false },
      after: { isActive: true },
      actorUserId: adminUserId,
    });

    // No-op reactivate writes nothing.
    await reactivatePackage({ id: created }, req(adminHeaders, tenantA));
    expect(await auditRowsFor(created, "PACKAGE_REACTIVATED")).toHaveLength(1);
  });

  it("returns 404 for unknown/cross-tenant lifecycle targets and 400 for an empty id", async () => {
    const { deactivatePackage } = await import(
      "../../../src/modules/catalog/server/deactivate-package.action"
    );
    const { reactivatePackage } = await import(
      "../../../src/modules/catalog/server/reactivate-package.action"
    );
    const foreignId = await insertPackage(owner, tenantB);

    for (const action of [deactivatePackage, reactivatePackage]) {
      for (const id of [randomUUID(), foreignId]) {
        await expect(
          action({ id }, req(adminHeaders, tenantA)),
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
          status: 404,
          message: "Paquete no encontrado.",
        });
      }
      await expect(
        action({ id: "" }, req(adminHeaders, tenantA)),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        status: 400,
        details: { fieldErrors: { id: expect.any(Array) } },
      });
    }

    expect(await packageRow(foreignId)).toMatchObject({ isActive: true });
    expect(await countPackageAudit(foreignId)).toBe(0);
  });

  it("denies non-admin deactivate/reactivate with 403 and logs attemptedAction PACKAGE_DEACTIVATE/PACKAGE_REACTIVATE", async () => {
    const { deactivatePackage } = await import(
      "../../../src/modules/catalog/server/deactivate-package.action"
    );
    const { reactivatePackage } = await import(
      "../../../src/modules/catalog/server/reactivate-package.action"
    );
    const studies = await makeStudies(tenantA, catA, 2, "LDENY");
    const created = await createPackageForTest(studies, req(adminHeaders, tenantA));

    await expect(
      deactivatePackage({ id: created }, req(recepcionistaHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      reactivatePackage({ id: created }, req(quimicoHeaders, tenantA)),
    ).rejects.toMatchObject({ status: 403 });

    for (const [userId, attempted] of [
      [recepcionistaUserId, "PACKAGE_DEACTIVATE"],
      [quimicoUserId, "PACKAGE_REACTIVATE"],
    ] as const) {
      const { rows } = await owner.query(
        `SELECT entity, "entityId", action, after FROM "audit_log"
          WHERE action = 'CATALOG_ADMIN_ACTION_DENIED'
            AND "actorUserId" = $1 AND "entityId" = $2
            AND after->>'attemptedAction' = $3`,
        [userId, created, attempted],
      );
      expect(rows, attempted).toHaveLength(1);
      expect(rows[0]).toMatchObject({ entity: "Package", entityId: created });
    }
    expect(await packageRow(created)).toMatchObject({ isActive: true });
  });
});

describe("package queries — tenant scope, ordering, serialization, options, count", () => {
  it("listPackageRows is tenant-scoped, name-ordered, price is a string, and studies are {id, code, name} sorted by name", async () => {
    const readTenant = await createTenant(owner, "package-read");
    const emptyTenant = await createTenant(owner, "package-read-empty");
    const readCat = await seedCatalogs(owner, readTenant);
    const foreignPackage = await insertPackage(owner, tenantB);

    const zStudy = await insertStudy(owner, readTenant, readCat, {
      code: `Z-${randomUUID().slice(0, 6)}`,
      name: "ZETA STUDY",
    });
    const aStudy = await insertStudy(owner, readTenant, readCat, {
      code: `A-${randomUUID().slice(0, 6)}`,
      name: "ALFA STUDY",
    });

    const bId = await insertPackage(owner, readTenant, {
      code: `B-${randomUUID().slice(0, 6)}`,
      name: "BETA PACKAGE",
      price: "1234.50",
    });
    await linkStudy(owner, readTenant, bId, zStudy);
    await linkStudy(owner, readTenant, bId, aStudy);

    const aId = await insertPackage(owner, readTenant, {
      code: `A-${randomUUID().slice(0, 6)}`,
      name: "ALFA PACKAGE",
      processDays: 3,
      price: "99.00",
    });
    await linkStudy(owner, readTenant, aId, aStudy);

    const { listPackageRows } = await import(
      "../../../src/modules/catalog/server/package-queries"
    );
    const rows = await listPackageRows({ tenantId: readTenant, role: "admin" });

    expect(rows.map((r) => r.id)).toEqual([aId, bId]);
    expect(rows.map((r) => r.id)).not.toContain(foreignPackage);
    expect(rows[0]).toMatchObject({
      id: aId,
      name: "ALFA PACKAGE",
      processDays: 3,
      price: "99.00",
      isActive: true,
      studies: [{ id: aStudy, code: expect.any(String), name: "ALFA STUDY" }],
    });
    expect(rows[1]).toMatchObject({
      id: bId,
      name: "BETA PACKAGE",
      price: "1234.50",
      studies: [
        { id: aStudy, name: "ALFA STUDY" },
        { id: zStudy, name: "ZETA STUDY" },
      ],
    });
    expect(rows[1].price).toBe("1234.50");
    expect(typeof rows[1].price).toBe("string");

    await expect(
      listPackageRows({ tenantId: emptyTenant, role: "admin" }),
    ).resolves.toEqual([]);
  });

  it("getPackageFormOptions returns active studies ordered by name and keeps current inactive studies labeled (inactivo)", async () => {
    const optTenant = await createTenant(owner, "package-options");
    const optCat = await seedCatalogs(owner, optTenant);
    const beta = await insertStudy(owner, optTenant, optCat, {
      code: `B-${randomUUID().slice(0, 6)}`,
      name: "BETA STUDY",
    });
    const alfa = await insertStudy(owner, optTenant, optCat, {
      code: `A-${randomUUID().slice(0, 6)}`,
      name: "ALFA STUDY",
    });
    const gamma = await insertStudy(owner, optTenant, optCat, {
      code: `G-${randomUUID().slice(0, 6)}`,
      name: "GAMMA STUDY",
    });
    await asTenant(owner, optTenant, (c) =>
      c.query(`UPDATE "study" SET "isActive" = false WHERE id = $1`, [gamma]),
    );

    const { getPackageFormOptions } = await import(
      "../../../src/modules/catalog/server/package-queries"
    );
    const createOptions = await getPackageFormOptions({
      tenantId: optTenant,
      role: "admin",
    });
    expect(createOptions.studies.map((s) => s.id)).toEqual([alfa, beta]);
    expect(createOptions.studies.every((s) => s.isActive)).toBe(true);

    const editOptions = await getPackageFormOptions(
      { tenantId: optTenant, role: "admin" },
      { studyIds: [gamma] },
    );
    const ids = editOptions.studies.map((s) => s.id);
    expect(ids).toContain(gamma);
    expect(ids).toContain(alfa);
    expect(ids).toContain(beta);
    const gammaOption = editOptions.studies.find((s) => s.id === gamma);
    expect(gammaOption).toMatchObject({
      isActive: false,
      name: "GAMMA STUDY (inactivo)",
    });
    const activeNames = editOptions.studies
      .filter((s) => s.isActive)
      .map((s) => s.name);
    expect(activeNames).toEqual(["ALFA STUDY", "BETA STUDY"]);
  });

  it("countActivePackages counts only the tenant's active packages", async () => {
    const countTenant = await createTenant(owner, "package-count");
    const emptyTenant = await createTenant(owner, "package-count-empty");
    for (const name of ["UNO", "DOS", "TRES"]) {
      await insertPackage(owner, countTenant, { name });
    }
    await insertPackage(owner, countTenant, { name: "CUATRO", isActive: false });
    await insertPackage(owner, tenantB, { name: "AJENO" });

    const { countActivePackages } = await import(
      "../../../src/modules/catalog/server/package-queries"
    );
    await expect(
      countActivePackages({ tenantId: countTenant, role: "admin" }),
    ).resolves.toBe(3);
    await expect(
      countActivePackages({ tenantId: emptyTenant, role: "admin" }),
    ).resolves.toBe(0);
  });
});
