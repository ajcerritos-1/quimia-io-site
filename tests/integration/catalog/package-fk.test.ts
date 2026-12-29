/**
 * Story 2.5 (Slice 1/2) — Package FK integrity on a real Postgres database.
 * Proves join resolution to Study, rejection of a missing study (23503),
 * composite tenant FK rejection for cross-tenant links (23503), ON DELETE
 * RESTRICT (23001) for both package and study while linked, and that a
 * deactivated study remains linkable.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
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

let owner: Client;
let tenantA: string;
let tenantB: string;
let catA: Catalogs;
let catB: Catalogs;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = await createTenant(owner, "package-fk-a");
  tenantB = await createTenant(owner, "package-fk-b");
  catA = await seedCatalogs(owner, tenantA);
  catB = await seedCatalogs(owner, tenantB);
});

afterAll(async () => {
  await owner.end();
});

describe("package_fk — resolution", () => {
  it("a package linked to two studies resolves both through the join", async () => {
    const packageId = await insertPackage(owner, tenantA);
    const s1 = await insertStudy(owner, tenantA, catA, { name: "STUDY ONE" });
    const s2 = await insertStudy(owner, tenantA, catA, { name: "STUDY TWO" });
    await linkStudy(owner, tenantA, packageId, s1);
    await linkStudy(owner, tenantA, packageId, s2);

    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query<{ name: string }>(
        `SELECT s.name
         FROM "package" p
         JOIN "package_study" ps ON ps."packageId" = p.id AND ps."tenantId" = p."tenantId"
         JOIN "study" s ON s.id = ps."studyId" AND s."tenantId" = p."tenantId"
         WHERE p.id = $1 ORDER BY s.name`,
        [packageId],
      ),
    );
    expect(rows.map((r) => r.name)).toEqual(["STUDY ONE", "STUDY TWO"]);
  });

  it("a missing study id is rejected with 23503", async () => {
    const packageId = await insertPackage(owner, tenantA);
    await expect(
      linkStudy(owner, tenantA, packageId, `study-missing-${randomUUID()}`),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("a deactivated study remains linkable", async () => {
    const packageId = await insertPackage(owner, tenantA);
    const studyId = await insertStudy(owner, tenantA, catA);
    await asTenant(owner, tenantA, (c) =>
      c.query(`UPDATE "study" SET "isActive" = false WHERE id = $1`, [studyId]),
    );
    await expect(
      linkStudy(owner, tenantA, packageId, studyId),
    ).resolves.toEqual(expect.any(String));
    await expect(linkedStudyIds(owner, tenantA, packageId)).resolves.toEqual([
      studyId,
    ]);
  });
});

describe("package_fk — composite cross-tenant rejection", () => {
  it("tenant A's package_study cannot link tenant B's study (23503)", async () => {
    const packageId = await insertPackage(owner, tenantA);
    const foreignStudy = await insertStudy(owner, tenantB, catB);
    await expect(
      linkStudy(owner, tenantA, packageId, foreignStudy),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("a package_study row in tenant A cannot reference a package in tenant B", async () => {
    const foreignPackage = await insertPackage(owner, tenantB);
    const studyA = await insertStudy(owner, tenantA, catA);
    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(
          `INSERT INTO "package_study" (id, "tenantId", "packageId", "studyId")
           VALUES ($1, $2, $3, $4)`,
          [`ps-${randomUUID()}`, tenantA, foreignPackage, studyA],
        ),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });
});

describe("package_fk — ON DELETE RESTRICT", () => {
  it("deleting a package with links is refused with 23001 and keeps the join", async () => {
    const packageId = await insertPackage(owner, tenantA);
    const studyId = await insertStudy(owner, tenantA, catA);
    await linkStudy(owner, tenantA, packageId, studyId);

    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(`DELETE FROM "package" WHERE id = $1`, [packageId]),
      ),
    ).rejects.toMatchObject({ code: "23001" });

    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "package" WHERE id = $1`, [packageId]),
    );
    expect(rows).toHaveLength(1);
    await expect(linkedStudyIds(owner, tenantA, packageId)).resolves.toEqual([
      studyId,
    ]);
  });

  it("deleting a study linked from a package is refused with 23001 and keeps the join", async () => {
    const packageId = await insertPackage(owner, tenantA);
    const studyId = await insertStudy(owner, tenantA, catA);
    await linkStudy(owner, tenantA, packageId, studyId);

    await expect(
      asTenant(owner, tenantA, (c) =>
        c.query(`DELETE FROM "study" WHERE id = $1`, [studyId]),
      ),
    ).rejects.toMatchObject({ code: "23001" });

    const { rows } = await asTenant(owner, tenantA, (c) =>
      c.query(`SELECT id FROM "study" WHERE id = $1`, [studyId]),
    );
    expect(rows).toHaveLength(1);
    await expect(linkedStudyIds(owner, tenantA, packageId)).resolves.toEqual([
      studyId,
    ]);
  });
});
