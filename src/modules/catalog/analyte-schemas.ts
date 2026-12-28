/**
 * Client-safe Zod schemas for Analyte create/update (Story 2.3, change 2/2).
 * Mirrors `study-schemas.ts`: the only import is `zod`, so the client form and
 * the plain server actions share one contract without leaking the database
 * client into the client bundle.
 *
 * Static contract only: required code/name, the six-value result type, optional
 * text fields normalized (`trim`; empty → null), `decimals` coerced 0..6 with
 * default 2, and the formula/type coupling (`CALCULATION` requires a formula;
 * every other type must not carry one). Formula SYNTAX and existence of the
 * referenced codes are checked by the server actions against tenant data at
 * save time.
 */
import { z } from "zod";

export const ANALYTE_TYPE_VALUES = [
  "NUMERIC",
  "TEXT",
  "CALCULATION",
  "IMAGE",
  "DOCUMENT",
  "REFERENCED",
] as const;

export type AnalyteTypeValue = (typeof ANALYTE_TYPE_VALUES)[number];

export const ANALYTE_TYPE_LABELS: Record<AnalyteTypeValue, string> = {
  NUMERIC: "Numérico",
  TEXT: "Texto",
  CALCULATION: "Calculado",
  IMAGE: "Imagen",
  DOCUMENT: "Documento",
  REFERENCED: "Referenciado",
};

function optionalText(max: number, tooLongMessage: string) {
  return z.preprocess(
    (value) => {
      if (typeof value !== "string") return value ?? null;
      const trimmed = value.trim();
      return trimmed === "" ? null : trimmed;
    },
    z.string().max(max, tooLongMessage).nullable(),
  );
}

const formFields = {
  code: z.string().trim().min(1, "Ingresa el código."),
  name: z.string().trim().min(1, "Ingresa el nombre."),
  description: optionalText(500, "La descripción es demasiado larga."),
  type: z.enum(ANALYTE_TYPE_VALUES, {
    message: "Selecciona un tipo de resultado válido.",
  }),
  unit: optionalText(50, "La unidad es demasiado larga."),
  decimals: z.preprocess(
    // An omitted or cleared FormData field means "use the default"; only a
    // real value is coerced (otherwise `""` would coerce to 0).
    (value) => (value === "" || value === null || value === undefined ? undefined : value),
    z.coerce
      .number({ message: "Los decimales deben ser un número entero." })
      .int("Los decimales deben ser un número entero.")
      .min(0, "Los decimales deben estar entre 0 y 6.")
      .max(6, "Los decimales deben estar entre 0 y 6.")
      .default(2),
  ),
  defaultValue: optionalText(
    100,
    "El valor por defecto es demasiado largo.",
  ),
  formula: optionalText(500, "La fórmula es demasiado larga."),
};

function refineFormula(
  data: { type: AnalyteTypeValue; formula: string | null },
  ctx: z.RefinementCtx,
): void {
  if (data.type === "CALCULATION") {
    if (!data.formula) {
      ctx.addIssue({
        code: "custom",
        path: ["formula"],
        message: "Ingresa la fórmula para un analito calculado.",
      });
    }
    return;
  }
  if (data.formula !== null) {
    ctx.addIssue({
      code: "custom",
      path: ["formula"],
      message: "Solo los analitos calculados pueden tener fórmula.",
    });
  }
}

export const analyteCreateSchema = z
  .object(formFields)
  .superRefine(refineFormula);

export const analyteUpdateSchema = z
  .object({ id: z.string().min(1), ...formFields })
  .superRefine(refineFormula);

export const analyteIdSchema = z.object({ id: z.string().min(1) });

export type CreateAnalyteInput = z.input<typeof analyteCreateSchema>;
export type UpdateAnalyteInput = z.input<typeof analyteUpdateSchema>;
export type AnalyteIdInput = z.input<typeof analyteIdSchema>;
