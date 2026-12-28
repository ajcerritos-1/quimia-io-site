import { describe, expect, it } from "vitest";
import {
  ANALYTE_TYPE_LABELS,
  ANALYTE_TYPE_VALUES,
  analyteCreateSchema,
  analyteIdSchema,
  analyteUpdateSchema,
} from "./analyte-schemas";

const validNumeric = {
  code: "GLU",
  name: "Glucosa",
  description: "",
  type: "NUMERIC",
  unit: "mg/dL",
  decimals: "1",
  defaultValue: "",
  formula: "",
};

const validCalculated = {
  ...validNumeric,
  code: "FG",
  name: "Filtrado glomerular",
  type: "CALCULATION",
  unit: "mL/min",
  formula: "(GLU * 175) / CREA",
};

describe("ANALYTE_TYPE_VALUES / labels (Story 2.3 — Phase 2)", () => {
  it("defines exactly the six result types", () => {
    expect(ANALYTE_TYPE_VALUES).toEqual([
      "NUMERIC",
      "TEXT",
      "CALCULATION",
      "IMAGE",
      "DOCUMENT",
      "REFERENCED",
    ]);
  });

  it("labels every type in Spanish", () => {
    expect(ANALYTE_TYPE_LABELS).toEqual({
      NUMERIC: "Numérico",
      TEXT: "Texto",
      CALCULATION: "Calculado",
      IMAGE: "Imagen",
      DOCUMENT: "Documento",
      REFERENCED: "Referenciado",
    });
  });
});

describe("analyteCreateSchema (Story 2.3)", () => {
  it("accepts a numeric analyte and keeps unit and decimal precision", () => {
    const result = analyteCreateSchema.safeParse(validNumeric);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        code: "GLU",
        name: "Glucosa",
        description: null,
        type: "NUMERIC",
        unit: "mg/dL",
        decimals: 1,
        defaultValue: null,
        formula: null,
      });
    }
  });

  it("defaults decimals to 2 when omitted or an empty FormData field", () => {
    const copy: Record<string, unknown> = { ...validNumeric };
    delete copy.decimals;
    const omitted = analyteCreateSchema.safeParse(copy);
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.decimals).toBe(2);

    const empty = analyteCreateSchema.safeParse({ ...validNumeric, decimals: "" });
    expect(empty.success).toBe(true);
    if (empty.success) expect(empty.data.decimals).toBe(2);
  });

  it("accepts decimal bounds 0 and 6", () => {
    for (const decimals of ["0", "6"]) {
      expect(
        analyteCreateSchema.safeParse({ ...validNumeric, decimals }).success,
      ).toBe(true);
    }
  });

  it.each(["7", "-1", "1.5", "abc"])(
    "rejects invalid decimals %s with a decimals field error",
    (decimals) => {
      const result = analyteCreateSchema.safeParse({
        ...validNumeric,
        decimals,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path[0] === "decimals"),
        ).toBe(true);
      }
    },
  );

  it("trims code/name and empty optional strings become null", () => {
    const result = analyteCreateSchema.safeParse({
      ...validNumeric,
      code: "  GLU  ",
      name: "  Glucosa  ",
      description: "  ",
      unit: "  mg/dL  ",
      defaultValue: "  ",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.code).toBe("GLU");
      expect(result.data.name).toBe("Glucosa");
      expect(result.data.description).toBeNull();
      expect(result.data.unit).toBe("mg/dL");
      expect(result.data.defaultValue).toBeNull();
    }
  });

  it("rejects an unknown result type with a type field error", () => {
    const result = analyteCreateSchema.safeParse({
      ...validNumeric,
      type: "FLOAT",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.path[0] === "type"),
      ).toBe(true);
    }
  });

  it.each(["code", "name"])("rejects empty %s", (field) => {
    const result = analyteCreateSchema.safeParse({
      ...validNumeric,
      [field]: "   ",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.path[0] === field),
      ).toBe(true);
    }
  });

  it("accepts a calculated analyte whose formula is present", () => {
    const result = analyteCreateSchema.safeParse(validCalculated);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.type).toBe("CALCULATION");
      expect(result.data.formula).toBe("(GLU * 175) / CREA");
    }
  });

  it("rejects a calculated analyte without a formula", () => {
    const result = analyteCreateSchema.safeParse({
      ...validCalculated,
      formula: "   ",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.path[0] === "formula"),
      ).toBe(true);
    }
  });

  it("rejects a non-calculated analyte carrying a formula", () => {
    const result = analyteCreateSchema.safeParse({
      ...validNumeric,
      type: "TEXT",
      formula: "GLU + 1",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(
        result.error.issues.some((issue) => issue.path[0] === "formula"),
      ).toBe(true);
    }
  });

  it("rejects over-long optional text fields", () => {
    expect(
      analyteCreateSchema.safeParse({
        ...validNumeric,
        unit: "u".repeat(51),
      }).success,
    ).toBe(false);
    expect(
      analyteCreateSchema.safeParse({
        ...validNumeric,
        description: "d".repeat(501),
      }).success,
    ).toBe(false);
    expect(
      analyteCreateSchema.safeParse({
        ...validCalculated,
        formula: "G".repeat(501),
      }).success,
    ).toBe(false);
  });
});

describe("analyteUpdateSchema / analyteIdSchema", () => {
  it("requires a non-empty id for update and id schemas", () => {
    expect(
      analyteUpdateSchema.safeParse({ ...validNumeric, id: "" }).success,
    ).toBe(false);
    expect(analyteIdSchema.safeParse({ id: "" }).success).toBe(false);
    expect(analyteIdSchema.safeParse({ id: "abc" }).success).toBe(true);
  });

  it("accepts a valid update payload", () => {
    expect(
      analyteUpdateSchema.safeParse({ ...validNumeric, id: "a1" }).success,
    ).toBe(true);
  });
});
