import { describe, expect, it } from "vitest";
import {
  AGE_UNIT_DAYS,
  ageToDays,
  compareDecimalStrings,
  compareRangesByAgeAndSex,
  formatDecimalString,
  matchesRange,
  rangesOverlap,
} from "./analyte-range-utils";

describe("ageToDays (Story 2.4 — Phase 2)", () => {
  it("uses the fixed DAYS=1, WEEKS=7, YEARS=365 constants", () => {
    expect(AGE_UNIT_DAYS).toEqual({ DAYS: 1, WEEKS: 7, YEARS: 365 });
  });

  it("normalizes days, weeks, and years to days", () => {
    expect(ageToDays(0, "DAYS")).toBe(0);
    expect(ageToDays(30, "DAYS")).toBe(30);
    expect(ageToDays(2, "WEEKS")).toBe(14);
    expect(ageToDays(1, "YEARS")).toBe(365);
    expect(ageToDays(15, "YEARS")).toBe(5475);
  });
});

describe("rangesOverlap (inclusive day-normalized intervals + sex scope)", () => {
  const range = (
    ageMin: number,
    ageMax: number,
    ageUnit: "DAYS" | "WEEKS" | "YEARS" = "DAYS",
    sex: "M" | "F" | null = null,
  ) => ({ ageMin, ageMax, ageUnit, sex });

  it("detects overlap within the same unit and sex scope", () => {
    expect(rangesOverlap(range(0, 30), range(10, 60))).toBe(true);
    expect(rangesOverlap(range(0, 30), range(31, 60))).toBe(false);
  });

  it("treats touching boundaries as overlap (inclusive intervals)", () => {
    expect(rangesOverlap(range(0, 30), range(30, 60))).toBe(true);
    expect(rangesOverlap(range(0, 29), range(30, 60))).toBe(false);
  });

  it("normalizes mixed units before comparing", () => {
    // 2..4 WEEKS = 14..28 DAYS overlaps 0..30 DAYS
    expect(rangesOverlap(range(0, 30, "DAYS"), range(2, 4, "WEEKS"))).toBe(true);
    // 5..8 WEEKS = 35..56 DAYS is disjoint from 0..30 DAYS
    expect(rangesOverlap(range(0, 30, "DAYS"), range(5, 8, "WEEKS"))).toBe(false);
    // 1..2 YEARS = 365..730 DAYS touches 0..365 DAYS at day 365
    expect(rangesOverlap(range(0, 365, "DAYS"), range(1, 2, "YEARS"))).toBe(true);
    // 0..364 DAYS is disjoint from 1..2 YEARS
    expect(rangesOverlap(range(0, 364, "DAYS"), range(1, 2, "YEARS"))).toBe(false);
  });

  it("treats NULL (both sexes) as compatible with M and F", () => {
    expect(rangesOverlap(range(0, 30, "DAYS", null), range(1, 2, "WEEKS", "M"))).toBe(true);
    expect(rangesOverlap(range(0, 30, "DAYS", "F"), range(1, 2, "WEEKS", null))).toBe(true);
  });

  it("keeps M and F disjoint even when the age intervals overlap", () => {
    expect(rangesOverlap(range(1, 5, "YEARS", "M"), range(1, 5, "YEARS", "F"))).toBe(false);
    expect(rangesOverlap(range(1, 5, "YEARS", "F"), range(1, 5, "YEARS", "F"))).toBe(true);
  });
});

describe("matchesRange (inclusive bounds + sex filtering)", () => {
  const range = (
    ageMin: number,
    ageMax: number,
    ageUnit: "DAYS" | "WEEKS" | "YEARS",
    sex: "M" | "F" | null,
  ) => ({ ageMin, ageMax, ageUnit, sex });

  it("matches ages inside the interval and rejects ages outside", () => {
    const r = range(0, 30, "DAYS", null);
    expect(matchesRange(r, { age: 10, ageUnit: "DAYS", sex: "M" })).toBe(true);
    expect(matchesRange(r, { age: 31, ageUnit: "DAYS", sex: "M" })).toBe(false);
  });

  it("includes both boundaries", () => {
    const r = range(0, 30, "DAYS", null);
    expect(matchesRange(r, { age: 0, ageUnit: "DAYS", sex: "F" })).toBe(true);
    expect(matchesRange(r, { age: 30, ageUnit: "DAYS", sex: "F" })).toBe(true);
    expect(matchesRange(range(1, 5, "YEARS", null), { age: 365, ageUnit: "DAYS", sex: "F" })).toBe(true);
    expect(matchesRange(range(1, 5, "YEARS", null), { age: 6, ageUnit: "YEARS", sex: "F" })).toBe(false);
  });

  it("normalizes the patient age unit against the range unit", () => {
    const r = range(0, 30, "DAYS", null);
    expect(matchesRange(r, { age: 1, ageUnit: "WEEKS", sex: "M" })).toBe(true);
    expect(matchesRange(r, { age: 1, ageUnit: "YEARS", sex: "M" })).toBe(false);
    expect(
      matchesRange(range(1, 15, "YEARS", null), { age: 10, ageUnit: "DAYS", sex: "M" }),
    ).toBe(false);
    expect(
      matchesRange(range(1, 15, "YEARS", null), { age: 5, ageUnit: "YEARS", sex: "M" }),
    ).toBe(true);
  });

  it("honors NULL sex as both sexes and filters sex-specific ranges", () => {
    const both = range(0, 30, "DAYS", null);
    expect(matchesRange(both, { age: 10, ageUnit: "DAYS", sex: "M" })).toBe(true);
    expect(matchesRange(both, { age: 10, ageUnit: "DAYS", sex: "F" })).toBe(true);

    const male = range(1, 5, "YEARS", "M");
    expect(matchesRange(male, { age: 3, ageUnit: "YEARS", sex: "M" })).toBe(true);
    expect(matchesRange(male, { age: 3, ageUnit: "YEARS", sex: "F" })).toBe(false);

    const female = range(1, 5, "YEARS", "F");
    expect(matchesRange(female, { age: 3, ageUnit: "YEARS", sex: "F" })).toBe(true);
    expect(matchesRange(female, { age: 3, ageUnit: "YEARS", sex: "M" })).toBe(false);
  });
});

describe("compareDecimalStrings (Decimal(14, 6) ordering)", () => {
  it("treats numerically equal values with different trailing zeros as equal", () => {
    expect(compareDecimalStrings("10", "10.00")).toBe(0);
    expect(compareDecimalStrings("10.5", "10.500000")).toBe(0);
    expect(compareDecimalStrings("0", "-0.0")).toBe(0);
  });

  it("orders positives, negatives, and mixed magnitudes numerically", () => {
    expect(compareDecimalStrings("9.99", "10")).toBe(-1);
    expect(compareDecimalStrings("11.5", "11.25")).toBe(1);
    expect(compareDecimalStrings("0.000001", "0")).toBe(1);
    expect(compareDecimalStrings("-2", "-1")).toBe(-1);
    expect(compareDecimalStrings("-1.5", "-1.25")).toBe(-1);
    expect(compareDecimalStrings("-10", "1")).toBe(-1);
    expect(compareDecimalStrings("100", "99.999999")).toBe(1);
  });
});

describe("formatDecimalString (normalized decimal strings crossing Server → Client)", () => {
  it("strips trailing zeros and the dot from Prisma-style toFixed(6) values", () => {
    const decimalLike = (fixed: string) => ({ toFixed: () => fixed });
    expect(formatDecimalString(decimalLike("10.000000"))).toBe("10");
    expect(formatDecimalString(decimalLike("10.500000"))).toBe("10.5");
    expect(formatDecimalString(decimalLike("0.000000"))).toBe("0");
    expect(formatDecimalString(decimalLike("-0.000000"))).toBe("0");
    expect(formatDecimalString(decimalLike("-12.340000"))).toBe("-12.34");
    expect(formatDecimalString(decimalLike("100.000001"))).toBe("100.000001");
  });

  it("normalizes plain strings without mangling integers", () => {
    expect(formatDecimalString("100")).toBe("100");
    expect(formatDecimalString("10.500000")).toBe("10.5");
    expect(formatDecimalString("0.000")).toBe("0");
    expect(formatDecimalString("-0.0")).toBe("0");
    expect(formatDecimalString(" 4.20 ")).toBe("4.2");
  });
});

describe("compareRangesByAgeAndSex (deterministic list ordering)", () => {
  const row = (
    id: string,
    ageMin: number,
    ageMax: number,
    ageUnit: "DAYS" | "WEEKS" | "YEARS",
    sex: "M" | "F" | null,
  ) => ({ id, ageMin, ageMax, ageUnit, sex });

  it("orders by normalized start, then normalized end, then null → M → F", () => {
    const rows = [
      row("female", 0, 30, "DAYS", "F"),
      row("male", 0, 30, "DAYS", "M"),
      row("both", 0, 30, "DAYS", null),
      row("later", 31, 60, "DAYS", null),
      row("weeks", 2, 4, "WEEKS", null),
      row("years", 1, 2, "YEARS", null),
    ];
    // 2..4 WEEKS normalizes to 14..28 DAYS, so it sorts before 31..60 DAYS.
    expect([...rows].sort(compareRangesByAgeAndSex).map((r) => r.id)).toEqual([
      "both",
      "male",
      "female",
      "weeks",
      "later",
      "years",
    ]);
  });

  it("breaks ties on equal normalized start by normalized end", () => {
    const rows = [
      row("long", 0, 60, "DAYS", null),
      row("short", 0, 30, "DAYS", null),
      row("weeks", 0, 4, "WEEKS", null),
    ];
    // 0..4 WEEKS = 0..28 DAYS sorts before 0..30 DAYS and 0..60 DAYS.
    expect([...rows].sort(compareRangesByAgeAndSex).map((r) => r.id)).toEqual([
      "weeks",
      "short",
      "long",
    ]);
  });
});
