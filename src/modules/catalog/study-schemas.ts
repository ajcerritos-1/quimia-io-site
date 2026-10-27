/**
 * Client-safe Zod schemas for Study create/update (Story 2.2, change 2/2).
 * Mirrors `schemas.ts`: the only import is `zod`, so the client form and the
 * plain server actions share one contract without leaking the database client
 * into the client bundle. `price` stays a validated decimal string at the boundary
 * (Decimal is not React-serializable); booleans use an explicit `"on"`/`true`
 * preprocess instead of `z.coerce.boolean()`, which would turn `"false"` into
 * `true`.
 */
import { z } from "zod";

const price = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Precio inválido.");

const flag = z
  .preprocess((v) => v === "on" || v === true, z.boolean())
  .default(false);

const optId = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.string().nullable(),
);

const containerIds = z
  .array(z.string().min(1))
  .transform((ids) => [...new Set(ids)])
  .refine((ids) => ids.length >= 1, "Selecciona al menos un recipiente.");

const base = {
  code: z.string().min(1, "Ingresa el código."),
  name: z.string().min(1, "Ingresa el nombre."),
  area: z.string().min(1, "Ingresa el área."),
  sampleTypeId: z.string().min(1),
  methodId: z.string().min(1),
  techniqueId: z.string().min(1),
  equipmentId: optId,
  patientConditions: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.string().nullable().optional(),
  ),
  processDays: z.coerce.number().int().min(0).default(1),
  price,
  tax: flag,
  printMethod: flag,
  printTechnique: flag,
  printEquipment: flag,
  printSample: flag,
};

export const studyCreateSchema = z.object({ ...base, containerIds });

export const studyUpdateSchema = z.object({
  id: z.string().min(1),
  ...base,
  containerIds,
});

export const studyIdSchema = z.object({ id: z.string().min(1) });

export type CreateStudyInput = z.input<typeof studyCreateSchema>;
export type UpdateStudyInput = z.input<typeof studyUpdateSchema>;
export type StudyIdInput = z.input<typeof studyIdSchema>;
