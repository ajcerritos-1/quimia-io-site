import { describe, expect, it } from "vitest";
import { pdfHeaderFieldsSchema } from "./pdf-header-schemas";

const valid = {
  labName: "Laboratorio Clínico Quimia",
  address: "Av. Reforma 123\nCDMX",
  phone: "55 1234 5678",
  legalCaptions: "Este resultado no debe utilizarse para diagnóstico\nNOM-024",
  responsibleName: "Dra. Ana Pérez",
  responsibleLicense: "1234567",
};

describe("pdfHeaderFieldsSchema (Story 2.6)", () => {
  it("accepts and trims a complete payload", () => {
    const parsed = pdfHeaderFieldsSchema.safeParse({
      ...valid,
      labName: "  Laboratorio Clínico Quimia  ",
      address: "  Av. Reforma 123  ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        ...valid,
        address: "Av. Reforma 123",
      });
    }
  });

  it("rejects missing, empty, or whitespace-only labName with a field error", () => {
    for (const labName of [undefined, "", "   "]) {
      const result = pdfHeaderFieldsSchema.safeParse({ ...valid, labName });
      expect(result.success, String(labName)).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path[0] === "labName"),
        ).toBe(true);
      }
    }
  });

  it("normalizes empty, whitespace-only, null, and undefined optional fields to null", () => {
    const parsed = pdfHeaderFieldsSchema.safeParse({
      labName: "LAB",
      address: "",
      phone: "   ",
      legalCaptions: null,
      responsibleName: undefined,
      responsibleLicense: "\t ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        labName: "LAB",
        address: null,
        phone: null,
        legalCaptions: null,
        responsibleName: null,
        responsibleLicense: null,
      });
    }
  });

  it("enforces max lengths for every field", () => {
    const cases: Array<[string, number]> = [
      ["labName", 150],
      ["address", 300],
      ["phone", 50],
      ["legalCaptions", 1000],
      ["responsibleName", 150],
      ["responsibleLicense", 50],
    ];
    for (const [field, max] of cases) {
      const ok = pdfHeaderFieldsSchema.safeParse({
        ...valid,
        [field]: "a".repeat(max),
      });
      expect(ok.success, `${field} at max`).toBe(true);

      const tooLong = pdfHeaderFieldsSchema.safeParse({
        ...valid,
        [field]: "a".repeat(max + 1),
      });
      expect(tooLong.success, `${field} over max`).toBe(false);
      if (!tooLong.success) {
        expect(tooLong.error.issues.some((issue) => issue.path[0] === field)).toBe(
          true,
        );
      }
    }
  });

  it("rejects non-string values for labName", () => {
    const result = pdfHeaderFieldsSchema.safeParse({ ...valid, labName: 123 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "labName")).toBe(
        true,
      );
    }
  });
});
