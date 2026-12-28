import { describe, expect, it } from "vitest";
import {
  AGE_UNIT_LABELS,
  AGE_UNIT_VALUES,
  SEX_FILTER_OPTIONS,
  SEX_LABELS,
  SEX_VALUES,
  analyteRangeCreateSchema,
  analyteRangeIdSchema,
  analyteRangeUpdateSchema,
} from "./analyte-range-schemas";

const validCreate = {
  analyteId: "an_1",
  ageMin: "0",
  ageMax: "30",
  ageUnit: "DAYS",
  sex: "",
  vrLow: "10",
  vrHigh: "20",
};

function issuePaths(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[] }[] };
}): PropertyKey[] {
  return result.success
    ? []
    : result.error!.issues.map((issue) => issue.path[0] ?? "");
}

describe("range labels and option constants (Story 2.4)", () => {
  it("defines the three age units with Spanish labels", () => {
    expect(AGE_UNIT_VALUES).toEqual(["DAYS", "WEEKS", "YEARS"]);
    expect(AGE_UNIT_LABELS).toEqual({
      DAYS: "Días",
      WEEKS: "Semanas",
      YEARS: "Años",
    });
  });

  it("defines the two sexes, Spanish labels, and Ambos as the empty-value option", () => {
    expect(SEX_VALUES).toEqual(["M", "F"]);
    expect(SEX_LABELS).toEqual({ M: "Masculino", F: "Femenino" });
    expect(SEX_FILTER_OPTIONS).toEqual([
      { value: "", label: "Ambos" },
      { value: "M", label: "Masculino" },
      { value: "F", label: "Femenino" },
    ]);
  });
});

describe("analyteRangeCreateSchema — FormData coercion and acceptance", () => {
  it("coerces numeric strings and empty sex into typed values", () => {
    const parsed = analyteRangeCreateSchema.safeParse(validCreate);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        analyteId: "an_1",
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20",
      });
    }
  });

  it("accepts numeric ages directly and M/F sex", () => {
    const parsed = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      ageMin: 1,
      ageMax: 5,
      ageUnit: "YEARS",
      sex: "M",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toMatchObject({
        ageMin: 1,
        ageMax: 5,
        ageUnit: "YEARS",
        sex: "M",
      });
    }
  });

  it("normalizes null and undefined sex to null (both sexes)", () => {
    for (const sex of [null, undefined]) {
      const parsed = analyteRangeCreateSchema.safeParse({
        ...validCreate,
        sex,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.sex).toBeNull();
    }
  });

  it("trims decimal strings without changing their precision", () => {
    const parsed = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      vrLow: "  12.50 ",
      vrHigh: " 20.000001 ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.vrLow).toBe("12.50");
      expect(parsed.data.vrHigh).toBe("20.000001");
    }
  });

  it("accepts boundary decimal shapes within Decimal(14,6): 0, 8 integer digits, 6 fractional digits, negative", () => {
    for (const vrLow of [
      "0",
      "-5",
      "-2.5",
      "0.000001",
      "12345678.123456",
      "99999999",
    ]) {
      const parsed = analyteRangeCreateSchema.safeParse({
        ...validCreate,
        vrLow,
        vrHigh: "99999999.999999",
      });
      expect(parsed.success, `vrLow ${vrLow}`).toBe(true);
    }
  });

  it("accepts equal bounds (ageMax == ageMin and vrLow == vrHigh)", () => {
    const parsed = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      ageMin: "0",
      ageMax: "0",
      vrLow: "5.5",
      vrHigh: "5.5",
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts every age unit and sex combination", () => {
    for (const ageUnit of AGE_UNIT_VALUES) {
      for (const sex of ["", "M", "F"]) {
        const parsed = analyteRangeCreateSchema.safeParse({
          ...validCreate,
          ageUnit,
          sex,
        });
        expect(parsed.success, `${ageUnit}/${sex}`).toBe(true);
      }
    }
  });
});

describe("analyteRangeCreateSchema — rejections", () => {
  it.each(["-1", "1.5", "abc", "", "   "])(
    "rejects invalid ageMin %j with an ageMin field error",
    (ageMin) => {
      const result = analyteRangeCreateSchema.safeParse({
        ...validCreate,
        ageMin,
      });
      expect(result.success).toBe(false);
      expect(issuePaths(result)).toContain("ageMin");
    },
  );

  it.each(["-1", "1.5", "abc", "", "   "])(
    "rejects invalid ageMax %j with an ageMax field error",
    (ageMax) => {
      const result = analyteRangeCreateSchema.safeParse({
        ...validCreate,
        ageMax,
      });
      expect(result.success).toBe(false);
      expect(issuePaths(result)).toContain("ageMax");
    },
  );

  it("rejects ageMax < ageMin with an ageMax field error", () => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      ageMin: "10",
      ageMax: "9",
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(["ageMax"]);
  });

  it("rejects an unknown ageUnit with an ageUnit field error", () => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      ageUnit: "MONTHS",
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("ageUnit");
  });

  it("rejects an unknown sex with a sex field error", () => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      sex: "X",
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("sex");
  });

  it.each([
    "",
    "   ",
    "abc",
    "1.1234567",
    "123456789",
    "123456789.1",
    "1e5",
    ".5",
    "10.",
    "1,5",
    "--1",
    "+1",
  ])("rejects invalid vrLow %j with a vrLow field error", (vrLow) => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      vrLow,
      vrHigh: "99999999.999999",
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("vrLow");
  });

  it.each([
    "",
    "   ",
    "abc",
    "0.1234567",
    "123456789",
    "1e3",
    ".5",
  ])("rejects invalid vrHigh %j with a vrHigh field error", (vrHigh) => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      vrLow: "-99999999.999999",
      vrHigh,
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toContain("vrHigh");
  });

  it("rejects vrLow > vrHigh with a vrHigh field error", () => {
    const result = analyteRangeCreateSchema.safeParse({
      ...validCreate,
      vrLow: "20.000001",
      vrHigh: "20",
    });
    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(["vrHigh"]);
  });

  it("rejects a missing or empty analyteId with an analyteId field error", () => {
    for (const analyteId of ["", "   ", undefined]) {
      const result = analyteRangeCreateSchema.safeParse({
        ...validCreate,
        analyteId,
      });
      expect(result.success, String(analyteId)).toBe(false);
      expect(issuePaths(result)).toContain("analyteId");
    }
  });
});

describe("analyteRangeUpdateSchema / analyteRangeIdSchema", () => {
  const validUpdate = {
    id: "range_1",
    ageMin: "0",
    ageMax: "30",
    ageUnit: "DAYS",
    sex: "",
    vrLow: "10",
    vrHigh: "20",
  };

  it("accepts id + range fields (no analyteId required)", () => {
    const parsed = analyteRangeUpdateSchema.safeParse(validUpdate);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        id: "range_1",
        ageMin: 0,
        ageMax: 30,
        ageUnit: "DAYS",
        sex: null,
        vrLow: "10",
        vrHigh: "20",
      });
      expect(parsed.data).not.toHaveProperty("analyteId");
    }
  });

  it("requires a non-empty id", () => {
    for (const id of ["", "   ", undefined]) {
      const result = analyteRangeUpdateSchema.safeParse({
        ...validUpdate,
        id,
      });
      expect(result.success, String(id)).toBe(false);
      expect(issuePaths(result)).toContain("id");
    }
  });

  it("applies the same bounds and decimal ordering rules", () => {
    const badAge = analyteRangeUpdateSchema.safeParse({
      ...validUpdate,
      ageMin: "10",
      ageMax: "9",
    });
    expect(badAge.success).toBe(false);
    expect(issuePaths(badAge)).toContain("ageMax");

    const badVr = analyteRangeUpdateSchema.safeParse({
      ...validUpdate,
      vrLow: "30",
      vrHigh: "20",
    });
    expect(badVr.success).toBe(false);
    expect(issuePaths(badVr)).toContain("vrHigh");

    const badDecimal = analyteRangeUpdateSchema.safeParse({
      ...validUpdate,
      vrLow: "1.1234567",
    });
    expect(badDecimal.success).toBe(false);
    expect(issuePaths(badDecimal)).toContain("vrLow");
  });

  it("analyteRangeIdSchema requires a non-empty id", () => {
    expect(analyteRangeIdSchema.safeParse({ id: "" }).success).toBe(false);
    expect(analyteRangeIdSchema.safeParse({ id: "   " }).success).toBe(false);
    expect(analyteRangeIdSchema.safeParse({}).success).toBe(false);
    expect(analyteRangeIdSchema.safeParse({ id: "range_1" }).success).toBe(
      true,
    );
  });
});
