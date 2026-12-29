import { describe, expect, it } from "vitest";
import { packageCreateSchema, packageUpdateSchema } from "./package-schemas";

const validCreate = {
  code: "PKG-LIP",
  name: "PERFIL LIPIDICO",
  patientConditions: "Ayuno de 12 horas",
  processDays: "2",
  price: "450.00",
  studyIds: ["study-1", "study-2"],
};

const without = (field: keyof typeof validCreate) => {
  const copy: Record<string, unknown> = { ...validCreate };
  delete copy[field];
  return copy;
};

describe("packageCreateSchema (Story 2.5)", () => {
  it("accepts a complete create payload", () => {
    const result = packageCreateSchema.safeParse(validCreate);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.code).toBe("PKG-LIP");
      expect(result.data.name).toBe("PERFIL LIPIDICO");
      expect(result.data.patientConditions).toBe("Ayuno de 12 horas");
      expect(result.data.processDays).toBe(2);
      expect(result.data.price).toBe("450.00");
      expect(result.data.studyIds).toEqual(["study-1", "study-2"]);
    }
  });

  for (const field of ["code", "name", "price"] as const) {
    it(`rejects a payload missing ${field}`, () => {
      const result = packageCreateSchema.safeParse(without(field));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === field)).toBe(true);
      }
    });
  }

  it("rejects empty code and name", () => {
    for (const field of ["code", "name"] as const) {
      const result = packageCreateSchema.safeParse({ ...validCreate, [field]: "" });
      expect(result.success, field).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === field)).toBe(true);
      }
    }
  });

  it("rejects invalid prices", () => {
    for (const price of ["12.345", "-1", "", "abc", "123456789", "1,50"]) {
      const result = packageCreateSchema.safeParse({ ...validCreate, price });
      expect(result.success, price).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === "price")).toBe(true);
      }
    }
  });

  it("defaults processDays to 1 and rejects negative or non-integer values", () => {
    const defaults = packageCreateSchema.safeParse(without("processDays"));
    expect(defaults.success).toBe(true);
    if (defaults.success) expect(defaults.data.processDays).toBe(1);

    for (const processDays of ["-1", "1.5", "abc"]) {
      const result = packageCreateSchema.safeParse({ ...validCreate, processDays });
      expect(result.success, processDays).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path[0] === "processDays"),
        ).toBe(true);
      }
    }
  });

  it("normalizes empty and null patientConditions to null and preserves a value", () => {
    for (const patientConditions of ["", null, undefined]) {
      const result = packageCreateSchema.safeParse({
        ...validCreate,
        patientConditions,
      });
      expect(result.success, String(patientConditions)).toBe(true);
      if (result.success) expect(result.data.patientConditions).toBeNull();
    }
    const valued = packageCreateSchema.safeParse(validCreate);
    expect(valued.success).toBe(true);
    if (valued.success) {
      expect(valued.data.patientConditions).toBe("Ayuno de 12 horas");
    }
  });

  it("dedupes studyIds and requires at least two distinct studies", () => {
    const deduped = packageCreateSchema.safeParse({
      ...validCreate,
      studyIds: ["a", "b", "a"],
    });
    expect(deduped.success).toBe(true);
    if (deduped.success) expect(deduped.data.studyIds).toEqual(["a", "b"]);

    for (const studyIds of [[], ["a"], ["a", "a"], ["a", "a", "a"]]) {
      const result = packageCreateSchema.safeParse({ ...validCreate, studyIds });
      expect(result.success, JSON.stringify(studyIds)).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some(
            (issue) =>
              issue.path[0] === "studyIds" &&
              issue.message === "Selecciona al menos dos estudios.",
          ),
        ).toBe(true);
      }
    }
  });

  it("rejects empty-string study ids", () => {
    const result = packageCreateSchema.safeParse({
      ...validCreate,
      studyIds: ["a", ""],
    });
    expect(result.success).toBe(false);
  });
});

describe("packageUpdateSchema (Story 2.5)", () => {
  it("requires an id alongside the create payload", () => {
    expect(packageUpdateSchema.safeParse(validCreate).success).toBe(false);

    const withId = packageUpdateSchema.safeParse({ ...validCreate, id: "pkg-1" });
    expect(withId.success).toBe(true);
    if (withId.success) {
      expect(withId.data.id).toBe("pkg-1");
      expect(withId.data.studyIds).toEqual(["study-1", "study-2"]);
    }
  });

  it("rejects an empty id", () => {
    const result = packageUpdateSchema.safeParse({ ...validCreate, id: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === "id")).toBe(true);
    }
  });
});
