/**
 * Story 2.4 (slice 1/2) — tenant-scoped age/sex range queries
 * (analyte-reference-ranges spec, FR-7), against a real database.
 *
 * Proves `listAnalyteRanges` (analyte + tenant scoping, deterministic
 * normalized ordering, decimal string serialization) and `resolveAnalyteRange`
 * (mixed DAYS/WEEKS/YEARS units, inclusive boundaries, NULL sex = both,
 * sex-specific precedence, null when nothing matches, tenant isolation).
 */
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type { TenantContext } from "../../../src/shared/db";
import {
  createTenant,
  insertAnalyte,
  insertAnalyteRange,
} from "./analyte-fixtures";

let owner: Client;
let tenantA: string;
let tenantB: string;
let listAnalyte: string;
let otherAnalyte: string;
let tenantBAnalyte: string;

const ctxA: TenantContext = { tenantId: "", role: "admin" };
const ctxB: TenantContext = { tenantId: "", role: "admin" };

beforeAll(async () => {
  owner = new Client({ connectionString: inject("ownerDatabaseUrl") });
  await owner.connect();
  tenantA = await createTenant(owner, "analyte-ref-query-a");
  tenantB = await createTenant(owner, "analyte-ref-query-b");
  ctxA.tenantId = tenantA;
  ctxB.tenantId = tenantB;
  listAnalyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
  otherAnalyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
  tenantBAnalyte = await insertAnalyte(owner, tenantB, { type: "REFERENCED" });
});

afterAll(async () => {
  await owner.end();
});

describe("listAnalyteRanges", () => {
  it("returns only the requested analyte's ranges ordered by normalized start, end, then sex, with decimal strings", async () => {
    const yearsId = await insertAnalyteRange(owner, tenantA, {
      analyteId: listAnalyte,
      ageMin: 1,
      ageMax: 2,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "100",
      vrHigh: "200.000000",
    });
    const bothDaysId = await insertAnalyteRange(owner, tenantA, {
      analyteId: listAnalyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10.000000",
      vrHigh: "20.5",
    });
    const maleDaysId = await insertAnalyteRange(owner, tenantA, {
      analyteId: listAnalyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: "M",
    });
    const femaleDaysId = await insertAnalyteRange(owner, tenantA, {
      analyteId: listAnalyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: "F",
    });
    const weeksId = await insertAnalyteRange(owner, tenantA, {
      analyteId: listAnalyte,
      ageMin: 2,
      ageMax: 4,
      ageUnit: "WEEKS",
      sex: "M",
    });
    // Other analyte in the same tenant and a foreign-tenant range must not leak.
    await insertAnalyteRange(owner, tenantA, { analyteId: otherAnalyte });
    await insertAnalyteRange(owner, tenantB, {
      analyteId: tenantBAnalyte,
    });

    const { listAnalyteRanges } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );
    const rows = await listAnalyteRanges(ctxA, listAnalyte);

    expect(rows.map((r) => r.id)).toEqual([
      bothDaysId,
      maleDaysId,
      femaleDaysId,
      weeksId,
      yearsId,
    ]);
    expect(rows[0]).toEqual({
      id: bothDaysId,
      analyteId: listAnalyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10",
      vrHigh: "20.5",
    });
    expect(rows[4]).toMatchObject({
      id: yearsId,
      ageMin: 1,
      ageMax: 2,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "100",
      vrHigh: "200",
    });
    expect(rows.every((r) => r.analyteId === listAnalyte)).toBe(true);
  });

  it("returns an empty list for another tenant's analyte id", async () => {
    const { listAnalyteRanges } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );
    await expect(listAnalyteRanges(ctxA, tenantBAnalyte)).resolves.toEqual([]);
  });
});

describe("resolveAnalyteRange — mixed units, inclusive bounds, sex, no match", () => {
  it("resolves across DAYS/WEEKS/YEARS units with inclusive boundaries", async () => {
    const analyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
    const daysId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10",
      vrHigh: "20.5",
    });
    const yearsId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 1,
      ageMax: 15,
      ageUnit: "YEARS",
      sex: null,
      vrLow: "5.5",
      vrHigh: "15",
    });
    const { resolveAnalyteRange } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );

    const tenDays = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 10,
      ageUnit: "DAYS",
      sex: "F",
    });
    expect(tenDays).toEqual({
      id: daysId,
      analyteId: analyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
      vrLow: "10",
      vrHigh: "20.5",
    });

    const fiveYears = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 5,
      ageUnit: "YEARS",
      sex: "M",
    });
    expect(fiveYears?.id).toBe(yearsId);
    expect(fiveYears).toMatchObject({ vrLow: "5.5", vrHigh: "15" });

    for (const [age, ageUnit] of [
      [0, "DAYS"],
      [30, "DAYS"],
    ] as const) {
      const boundary = await resolveAnalyteRange(ctxA, {
        analyteId: analyte,
        age,
        ageUnit,
        sex: "M",
      });
      expect(boundary?.id, `boundary ${age} ${ageUnit}`).toBe(daysId);
    }

    const twoWeeks = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 2,
      ageUnit: "WEEKS",
      sex: "M",
    });
    expect(twoWeeks?.id).toBe(daysId);

    const justOutside = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 31,
      ageUnit: "DAYS",
      sex: "M",
    });
    expect(justOutside).toBeNull();

    const fiveWeeks = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 5,
      ageUnit: "WEEKS",
      sex: "M",
    });
    expect(fiveWeeks).toBeNull();
  });

  it("honors NULL sex as both and filters sex-specific ranges", async () => {
    const analyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
    const bothDaysId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
    });
    const maleYearsId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 1,
      ageMax: 5,
      ageUnit: "YEARS",
      sex: "M",
    });
    const { resolveAnalyteRange } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );

    const femaleYears = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 3,
      ageUnit: "YEARS",
      sex: "F",
    });
    expect(femaleYears).toBeNull();

    const maleYears = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 3,
      ageUnit: "YEARS",
      sex: "M",
    });
    expect(maleYears?.id).toBe(maleYearsId);

    for (const sex of ["M", "F"] as const) {
      const both = await resolveAnalyteRange(ctxA, {
        analyteId: analyte,
        age: 10,
        ageUnit: "DAYS",
        sex,
      });
      expect(both?.id, `null-sex range matches ${sex}`).toBe(bothDaysId);
    }
  });

  it("returns null when no range matches", async () => {
    const analyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
    await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
    });
    const { resolveAnalyteRange } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );
    await expect(
      resolveAnalyteRange(ctxA, {
        analyteId: analyte,
        age: 5,
        ageUnit: "YEARS",
        sex: "M",
      }),
    ).resolves.toBeNull();
  });

  it("prefers a sex-specific match over a NULL-sex match when overlapping data exists", async () => {
    const analyte = await insertAnalyte(owner, tenantA, { type: "REFERENCED" });
    const bothId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 1,
      ageMax: 5,
      ageUnit: "YEARS",
      sex: null,
    });
    const maleId = await insertAnalyteRange(owner, tenantA, {
      analyteId: analyte,
      ageMin: 1,
      ageMax: 5,
      ageUnit: "YEARS",
      sex: "M",
    });
    const { resolveAnalyteRange } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );

    const forMale = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 3,
      ageUnit: "YEARS",
      sex: "M",
    });
    expect(forMale?.id).toBe(maleId);

    const forFemale = await resolveAnalyteRange(ctxA, {
      analyteId: analyte,
      age: 3,
      ageUnit: "YEARS",
      sex: "F",
    });
    expect(forFemale?.id).toBe(bothId);
  });

  it("is tenant-scoped: another tenant's analyte resolves to null", async () => {
    await insertAnalyteRange(owner, tenantB, {
      analyteId: tenantBAnalyte,
      ageMin: 0,
      ageMax: 30,
      ageUnit: "DAYS",
      sex: null,
    });
    const { resolveAnalyteRange } = await import(
      "../../../src/modules/catalog/server/analyte-range-queries"
    );
    await expect(
      resolveAnalyteRange(ctxA, {
        analyteId: tenantBAnalyte,
        age: 10,
        ageUnit: "DAYS",
        sex: "M",
      }),
    ).resolves.toBeNull();
    await expect(
      resolveAnalyteRange(ctxB, {
        analyteId: tenantBAnalyte,
        age: 10,
        ageUnit: "DAYS",
        sex: "M",
      }),
    ).resolves.not.toBeNull();
  });
});
