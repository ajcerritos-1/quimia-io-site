/**
 * Story 2.5 (Slice 1/2) — explicit Package-Study M2M on a real Postgres
 * database. Proves two distinct studies yield exactly two `package_study`
 * rows and a duplicate `(packageId, studyId)` link is rejected (23505).
 */
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import {
  createTenant,
  insertPackage,
  insertStudy,
  linkStudy,
  linkedStudyIds,
  seedCatalogs,
  type Catalogs,
} from "./package-fixtures";

let owner: Client;
let tenant: string;
let cat: Catalogs;

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenant = await createTenant(owner, "package-m2m");
  cat = await seedCatalogs(owner, tenant);
});

afterAll(async () => {
  await owner.end();
});

describe("package_study — explicit M2M", () => {
  it("two distinct studies yield exactly two join rows", async () => {
    const packageId = await insertPackage(owner, tenant);
    const s1 = await insertStudy(owner, tenant, cat, { name: "M2M STUDY A" });
    const s2 = await insertStudy(owner, tenant, cat, { name: "M2M STUDY B" });

    await linkStudy(owner, tenant, packageId, s1);
    await linkStudy(owner, tenant, packageId, s2);

    await expect(linkedStudyIds(owner, tenant, packageId)).resolves.toEqual(
      [s1, s2].sort(),
    );
  });

  it("a duplicate (packageId, studyId) link is rejected with 23505", async () => {
    const packageId = await insertPackage(owner, tenant);
    const studyId = await insertStudy(owner, tenant, cat, {
      name: "M2M DUP STUDY",
    });
    await linkStudy(owner, tenant, packageId, studyId);

    await expect(
      linkStudy(owner, tenant, packageId, studyId),
    ).rejects.toMatchObject({ code: "23505" });
  });
});
