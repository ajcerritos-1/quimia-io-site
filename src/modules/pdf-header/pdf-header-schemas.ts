/**
 * Client-safe Zod contract for the results PDF header fields (Story 2.6,
 * slice 2/2 — FR-11). Imports only `zod`, so the editor form and the plain
 * server action share one validation contract without leaking the database
 * client into the client bundle (AD-3).
 *
 * `labName` is required and trimmed (1..150). The remaining fields are
 * optional, trimmed, and empty/whitespace-only values normalize to `null`
 * (trims prevent invisible whitespace persisting as data). Logo bytes are
 * validated separately by `pdf-header-logo.ts` (magic bytes + size cap).
 */
import { z } from "zod";

function optionalText(max: number, label: string) {
  return z.preprocess(
    (value) => {
      if (value === null || value === undefined) return null;
      if (typeof value !== "string") return value;
      const trimmed = value.trim();
      return trimmed === "" ? null : trimmed;
    },
    z
      .string()
      .max(max, `${label} no debe exceder ${max} caracteres.`)
      .nullable(),
  );
}

export const pdfHeaderFieldsSchema = z.object({
  labName: z
    .string({ error: "Ingresa el nombre del laboratorio." })
    .trim()
    .min(1, "Ingresa el nombre del laboratorio.")
    .max(150, "El nombre del laboratorio no debe exceder 150 caracteres."),
  address: optionalText(300, "La dirección"),
  phone: optionalText(50, "El teléfono"),
  legalCaptions: optionalText(1000, "Las leyendas legales"),
  responsibleName: optionalText(150, "El nombre del químico responsable"),
  responsibleLicense: optionalText(50, "La cédula profesional"),
});

export type PdfHeaderFieldsInput = z.input<typeof pdfHeaderFieldsSchema>;
export type PdfHeaderFields = z.output<typeof pdfHeaderFieldsSchema>;

export interface SubmitPdfHeaderResult {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
}
