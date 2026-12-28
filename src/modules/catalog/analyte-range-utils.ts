/**
 * Pure, client-safe reference-range helpers (Story 2.4, slice 1/2). No
 * `server-only`, Prisma, or Node imports: the admin inline editor (slice 2/2),
 * the overlap guard, the scoped range queries, and Epic 7 results-capture all
 * share these exact semantics.
 *
 * Age bounds are inclusive and normalized to days with fixed constants
 * (`DAYS = 1`, `WEEKS = 7`, `YEARS = 365`). `sex: null` means both sexes.
 * Decimal strings are compared and normalized purely (no JS float math) so
 * `Decimal(14, 6)` values survive the Server -> Client boundary losslessly.
 */

export const AGE_UNIT_DAYS = { DAYS: 1, WEEKS: 7, YEARS: 365 } as const;

export type AgeUnitValue = keyof typeof AGE_UNIT_DAYS;
export type SexValue = "M" | "F";

export interface RangeInterval {
  ageMin: number;
  ageMax: number;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
}

export interface RangePatient {
  age: number;
  ageUnit: AgeUnitValue;
  sex: SexValue;
}

export function ageToDays(age: number, unit: AgeUnitValue): number {
  return age * AGE_UNIT_DAYS[unit];
}

function normalizedAgeBounds(range: RangeInterval): [number, number] {
  return [
    ageToDays(range.ageMin, range.ageUnit),
    ageToDays(range.ageMax, range.ageUnit),
  ];
}

/**
 * Sex scopes are compatible when either is `null` (both) or both are equal.
 * Intervals overlap when they intersect inclusively after day normalization.
 */
export function rangesOverlap(a: RangeInterval, b: RangeInterval): boolean {
  if (a.sex !== null && b.sex !== null && a.sex !== b.sex) return false;
  const [aMin, aMax] = normalizedAgeBounds(a);
  const [bMin, bMax] = normalizedAgeBounds(b);
  return aMin <= bMax && bMin <= aMax;
}

/**
 * True when the patient's normalized age lies within the range's inclusive
 * normalized interval and the range applies to the patient's sex.
 */
export function matchesRange(range: RangeInterval, patient: RangePatient): boolean {
  if (range.sex !== null && range.sex !== patient.sex) return false;
  const patientDays = ageToDays(patient.age, patient.ageUnit);
  const [minDays, maxDays] = normalizedAgeBounds(range);
  return patientDays >= minDays && patientDays <= maxDays;
}

interface CanonicalDecimal {
  negative: boolean;
  int: string;
  frac: string;
}

function canonicalDecimal(value: string): CanonicalDecimal {
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const unsigned =
    negative || trimmed.startsWith("+") ? trimmed.slice(1) : trimmed;
  const [rawInt = "0", rawFrac = ""] = unsigned.split(".");
  const int = rawInt.replace(/^0+(?=\d)/, "") || "0";
  const frac = rawFrac.replace(/0+$/, "");
  if (int === "0" && frac === "") {
    return { negative: false, int: "0", frac: "" };
  }
  return { negative, int, frac };
}

function compareMagnitude(a: CanonicalDecimal, b: CanonicalDecimal): number {
  if (a.int.length !== b.int.length) return a.int.length < b.int.length ? -1 : 1;
  if (a.int !== b.int) return a.int < b.int ? -1 : 1;
  const width = Math.max(a.frac.length, b.frac.length);
  const aFrac = a.frac.padEnd(width, "0");
  const bFrac = b.frac.padEnd(width, "0");
  if (aFrac === bFrac) return 0;
  return aFrac < bFrac ? -1 : 1;
}

/**
 * Numeric comparison of plain decimal strings without floating-point math.
 * Returns -1, 0, or 1. Trailing zeros are insignificant (`"10" == "10.00"`).
 */
export function compareDecimalStrings(a: string, b: string): number {
  const ca = canonicalDecimal(a);
  const cb = canonicalDecimal(b);
  if (ca.negative !== cb.negative) return ca.negative ? -1 : 1;
  const magnitude = compareMagnitude(ca, cb);
  return ca.negative ? -magnitude : magnitude;
}

/**
 * Normalizes a Prisma `Decimal` (via `toFixed(6)`) or a plain decimal string
 * to the canonical string used across Server -> Client props and audit
 * snapshots: no trailing fractional zeros, no trailing dot, and `-0` -> `"0"`.
 */
export function formatDecimalString(
  value: string | { toFixed(fractionDigits: number): string },
): string {
  const raw = typeof value === "string" ? value : value.toFixed(6);
  const { negative, int, frac } = canonicalDecimal(raw);
  return `${negative ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}

const SEX_ORDER: Record<SexValue, number> = { M: 1, F: 2 };

function sexRank(sex: SexValue | null): number {
  return sex === null ? 0 : SEX_ORDER[sex];
}

/**
 * Deterministic range ordering: normalized age start ascending, normalized
 * age end ascending, then sex (`null`/both first, then `M`, then `F`).
 */
export function compareRangesByAgeAndSex(
  a: RangeInterval,
  b: RangeInterval,
): number {
  const [aMin, aMax] = normalizedAgeBounds(a);
  const [bMin, bMax] = normalizedAgeBounds(b);
  if (aMin !== bMin) return aMin - bMin;
  if (aMax !== bMax) return aMax - bMax;
  return sexRank(a.sex) - sexRank(b.sex);
}
