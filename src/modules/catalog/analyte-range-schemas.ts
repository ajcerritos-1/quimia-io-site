/**
 * Client-safe Zod contracts and Spanish labels for reference ranges
 * (Story 2.4, slice 2/2 — FR-7/FR-10). Imports only `zod` and slice 1's pure
 * `analyte-range-utils`, so the inline editor and the plain server actions
 * share one validation contract without pulling Prisma/`shared/db` into the
 * client bundle (AD-2/AD-3).
 *
 * Decimal VR values stay strings end-to-end (FormData -> Zod -> Prisma
 * `Decimal(14, 6)`), validated by regex and ordered with the pure
 * `compareDecimalStrings` helper (no JS float rounding). Ages are integers
 * coerced from FormData strings; `sex` normalizes `""`/null/undefined to
 * `null` ("Ambos"). Overlap checks require tenant data and run server-side in
 * the actions using slice 1 `rangesOverlap`.
 */
import { z } from "zod";
import {
  compareDecimalStrings,
  type AgeUnitValue,
  type SexValue,
} from "./analyte-range-utils";

export const AGE_UNIT_VALUES = ["DAYS", "WEEKS", "YEARS"] as const satisfies readonly AgeUnitValue[];

export const AGE_UNIT_LABELS: Record<AgeUnitValue, string> = {
  DAYS: "Días",
  WEEKS: "Semanas",
  YEARS: "Años",
};

export const SEX_VALUES = ["M", "F"] as const satisfies readonly SexValue[];

export const SEX_LABELS: Record<SexValue, string> = {
  M: "Masculino",
  F: "Femenino",
};

/** Options for the Sexo select; `""` is "Ambos" and normalizes to `null`. */
export const SEX_FILTER_OPTIONS = [
  { value: "", label: "Ambos" },
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
] as const;

/** Shape crossing the Server -> Client boundary: decimals are strings. */
export type AnalyteRangeRow = {
  id: string;
  analyteId: string;
  ageMin: number;
  ageMax: number;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
  vrLow: string;
  vrHigh: string;
};

export type SubmitAnalyteRangeResult = {
  ok: boolean;
  message?: string;
  /** Field-level messages keyed by field name (e.g. `{ vrLow: "..." }`). */
  fieldErrors?: Record<string, string>;
};

const DECIMAL_PATTERN = /^-?\d{1,8}(?:\.\d{1,6})?$/;

const VR_LABEL = {
  vrLow: { short: "VR bajo", field: "vrLow" },
  vrHigh: { short: "VR alto", field: "vrHigh" },
} as const;

function decimalField(kind: keyof typeof VR_LABEL) {
  const { short } = VR_LABEL[kind];
  return z
    .string({
      error: `Ingresa el ${short}.`,
    })
    .trim()
    .min(1, `Ingresa el ${short}.`)
    .regex(
      DECIMAL_PATTERN,
      `El ${short} debe ser un número decimal válido (máximo 8 enteros y 6 decimales).`,
    );
}

function requiredAge(label: string) {
  const message = `${label} debe ser un número entero mayor o igual a 0.`;
  return z.preprocess(
    (value) => {
      if (value === null || value === undefined) return Number.NaN;
      if (typeof value === "string" && value.trim() === "") return Number.NaN;
      return value;
    },
    z.coerce.number({ message }).int(message).min(0, message),
  );
}

const sexField = z.preprocess(
  (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  },
  z.enum(SEX_VALUES, { message: "Selecciona un sexo válido." }).nullable(),
);

const rangeFields = {
  ageMin: requiredAge("La edad mínima"),
  ageMax: requiredAge("La edad máxima"),
  ageUnit: z.enum(AGE_UNIT_VALUES, {
    message: "Selecciona una unidad de edad válida.",
  }),
  sex: sexField,
  vrLow: decimalField("vrLow"),
  vrHigh: decimalField("vrHigh"),
};

interface RangeShape {
  ageMin: number;
  ageMax: number;
  vrLow: string;
  vrHigh: string;
}

function refineRangeBounds(data: RangeShape, ctx: z.RefinementCtx): void {
  if (
    Number.isInteger(data.ageMin) &&
    Number.isInteger(data.ageMax) &&
    data.ageMax < data.ageMin
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["ageMax"],
      message: "La edad máxima debe ser mayor o igual a la edad mínima.",
    });
  }
  if (
    typeof data.vrLow === "string" &&
    typeof data.vrHigh === "string" &&
    DECIMAL_PATTERN.test(data.vrLow) &&
    DECIMAL_PATTERN.test(data.vrHigh) &&
    compareDecimalStrings(data.vrLow, data.vrHigh) > 0
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["vrHigh"],
      message: "El VR alto debe ser mayor o igual al VR bajo.",
    });
  }
}

export const analyteRangeCreateSchema = z
  .object({
    analyteId: z.string().trim().min(1, "Selecciona un analito."),
    ...rangeFields,
  })
  .superRefine(refineRangeBounds);

export const analyteRangeUpdateSchema = z
  .object({
    id: z.string().trim().min(1, "El rango es obligatorio."),
    ...rangeFields,
  })
  .superRefine(refineRangeBounds);

export const analyteRangeIdSchema = z.object({
  id: z.string().trim().min(1, "El rango es obligatorio."),
});

export type CreateAnalyteRangeInput = z.input<typeof analyteRangeCreateSchema>;
export type UpdateAnalyteRangeInput = z.input<typeof analyteRangeUpdateSchema>;
export type AnalyteRangeIdInput = z.input<typeof analyteRangeIdSchema>;
