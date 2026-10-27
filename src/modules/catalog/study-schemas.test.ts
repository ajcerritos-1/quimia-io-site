import { describe, expect, it } from "vitest";
import { studyCreateSchema, studyUpdateSchema } from "./study-schemas";

const validCreate = {
  code: "QS6",
  name: "QUIMICA SANGUINEA",
  area: "Bioquímica",
  sampleTypeId: "sample-1",
  methodId: "method-1",
  techniqueId: "technique-1",
  equipmentId: "",
  patientConditions: "",
  processDays: "2",
  price: "1234.50",
  tax: "on",
  containerIds: ["container-1", "container-2"],
};

const without = (field: keyof typeof validCreate) => {
  const copy: Record<string, unknown> = { ...validCreate };
  delete copy[field];
  return copy;
};

describe("studyCreateSchema (Story 2.2, Phase 1)", () => {
  it("accepts a complete create payload", () => {
    const result = studyCreateSchema.safeParse(validCreate);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.code).toBe("QS6");
      expect(result.data.price).toBe("1234.50");
      expect(result.data.processDays).toBe(2);
      expect(result.data.tax).toBe(true);
      expect(result.data.containerIds).toEqual(["container-1", "container-2"]);
    }
  });

  for (const field of [
    "code",
    "name",
    "area",
    "sampleTypeId",
    "methodId",
    "techniqueId",
    "price",
  ] as const) {
    it(`rejects a payload missing ${field}`, () => {
      const result = studyCreateSchema.safeParse(without(field));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === field)).toBe(true);
      }
    });
  }

  it("rejects price 12.345 and -1", () => {
    expect(studyCreateSchema.safeParse({ ...validCreate, price: "12.345" }).success).toBe(false);
    expect(studyCreateSchema.safeParse({ ...validCreate, price: "-1" }).success).toBe(false);
  });

  it("defaults processDays to 1 and rejects -1", () => {
    const defaults = studyCreateSchema.safeParse(without("processDays"));
    expect(defaults.success).toBe(true);
    if (defaults.success) {
      expect(defaults.data.processDays).toBe(1);
    }

    expect(
      studyCreateSchema.safeParse({ ...validCreate, processDays: "-1" }).success,
    ).toBe(false);
  });

  it("normalizes empty and null equipmentId to null and preserves a value", () => {
    const empty = studyCreateSchema.safeParse({ ...validCreate, equipmentId: "" });
    const nulled = studyCreateSchema.safeParse({ ...validCreate, equipmentId: null });
    const valued = studyCreateSchema.safeParse({ ...validCreate, equipmentId: "equipment-1" });

    expect(empty.success).toBe(true);
    expect(nulled.success).toBe(true);
    expect(valued.success).toBe(true);
    if (empty.success) expect(empty.data.equipmentId).toBeNull();
    if (nulled.success) expect(nulled.data.equipmentId).toBeNull();
    if (valued.success) expect(valued.data.equipmentId).toBe("equipment-1");
  });

  it("parses flags explicitly from 'on' or absence and never coerces 'false'", () => {
    const result = studyCreateSchema.safeParse({
      ...validCreate,
      tax: "on",
      printMethod: "false",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tax).toBe(true);
      expect(result.data.printMethod).toBe(false);
      expect(result.data.printTechnique).toBe(false);
      expect(result.data.printEquipment).toBe(false);
      expect(result.data.printSample).toBe(false);
    }
  });

  it("dedupes containerIds and rejects an empty set", () => {
    const deduped = studyCreateSchema.safeParse({
      ...validCreate,
      containerIds: ["a", "b", "a"],
    });
    expect(deduped.success).toBe(true);
    if (deduped.success) {
      expect(deduped.data.containerIds).toEqual(["a", "b"]);
    }

    const empty = studyCreateSchema.safeParse({ ...validCreate, containerIds: [] });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(
        empty.error.issues.some(
          (issue) => issue.message === "Selecciona al menos un recipiente.",
        ),
      ).toBe(true);
    }
  });
});

describe("studyUpdateSchema (Story 2.2, Phase 1)", () => {
  it("requires an id alongside the create payload", () => {
    expect(studyUpdateSchema.safeParse(validCreate).success).toBe(false);

    const withId = studyUpdateSchema.safeParse({ ...validCreate, id: "study-1" });
    expect(withId.success).toBe(true);
    if (withId.success) {
      expect(withId.data.id).toBe("study-1");
    }
  });
});
