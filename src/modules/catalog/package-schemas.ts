/**
 * Client-safe Zod schemas for Package create/update (Story 2.5, slice 2/2).
 * Mirrors `study-schemas.ts`: the only import is `zod`, so the client form and
 * the plain server actions share one contract without leaking the database
 * client into the client bundle. `price` stays a validated decimal string at
 * the boundary (`Decimal(10,2)` is not React-serializable); `processDays`
 * coerces `"2"`/`2` to an integer >= 0 defaulting to 1; `patientConditions`
 * normalizes `""`/null/undefined to null; `studyIds` dedupes and requires at
 * least two distinct studies (a package is a bundle).
 */
import { z } from "zod";

const price = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Precio inválido.");

const patientConditions = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.string().nullable().optional(),
);

const studyIds = z
  .array(z.string().min(1))
  .transform((ids) => [...new Set(ids)])
  .refine((ids) => ids.length >= 2, "Selecciona al menos dos estudios.");

const base = {
  code: z.string().min(1, "Ingresa el código."),
  name: z.string().min(1, "Ingresa el nombre."),
  patientConditions,
  processDays: z.coerce.number().int().min(0).default(1),
  price,
};

export const packageCreateSchema = z.object({ ...base, studyIds });

export const packageUpdateSchema = z.object({
  id: z.string().min(1),
  ...base,
  studyIds,
});

export const packageIdSchema = z.object({ id: z.string().min(1) });

export type CreatePackageInput = z.input<typeof packageCreateSchema>;
export type UpdatePackageInput = z.input<typeof packageUpdateSchema>;
export type PackageIdInput = z.input<typeof packageIdSchema>;
