"use server";

/**
 * Server Action wrapper for `AnalyteForm`'s create mode (Story 2.3, change
 * 2/2 — Phase 4). Mirrors `submit-create-study.action.ts`: `createAnalyte()`
 * itself stays a plain, directly-testable function (integration tests call it
 * without this wrapper) — this file's ONLY job is resolving the incoming
 * request's headers/tenant/request-id, mapping `FormData` → `CreateAnalyteInput`,
 * and translating a thrown `AppError` into a plain `SubmitAnalyteResult`.
 *
 * Kept in its OWN file (file-level `"use server"`, not an inline directive
 * co-located with the plain action) so Prisma/`pg` stay out of the client
 * bundle. `SubmitAnalyteResult` is defined here exactly once; the other three
 * analyte wrappers import it as a type only.
 *
 * On success it revalidates BOTH the hub (active count) and the analyte page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type {
  AnalyteTypeValue,
  CreateAnalyteInput,
} from "../analyte-schemas";
import { createAnalyte } from "./create-analyte.action";

export interface SubmitAnalyteResult {
  ok: boolean;
  message?: string;
  /** Field-level messages (e.g. `{ code: "..." }`). */
  fieldErrors?: Record<string, string>;
}

export async function submitCreateAnalyte(
  formData: FormData,
): Promise<SubmitAnalyteResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: CreateAnalyteInput = readAnalyteScalars(formData);

  try {
    await createAnalyte(input, {
      headers: requestHeaders,
      tenantId,
      requestId,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return toErrorResult(error);
    }
    throw error;
  }

  revalidatePath("/configuracion/analitos");
  revalidatePath("/configuracion");
  return { ok: true };
}

/**
 * Maps the shared Analyte `FormData` contract to the scalar input. Optional
 * text fields map `""`/missing → `null`; `decimals` stays a raw string so the
 * shared schema owns coercion/validation (and its omitted/empty default of 2).
 */
function readAnalyteScalars(formData: FormData) {
  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: emptyToNull(formData.get("description")),
    // Cast only at the FormData boundary; the shared schema validates the
    // enum value server-side before it reaches Prisma.
    type: String(formData.get("type") ?? "") as AnalyteTypeValue,
    unit: emptyToNull(formData.get("unit")),
    decimals: String(formData.get("decimals") ?? ""),
    defaultValue: emptyToNull(formData.get("defaultValue")),
    formula: emptyToNull(formData.get("formula")),
  };
}

function toErrorResult(error: AppError): SubmitAnalyteResult {
  const details = error.details as
    | { fieldErrors?: Record<string, string[] | undefined> }
    | undefined;
  const fieldErrors: Record<string, string> = {};
  for (const [field, messages] of Object.entries(details?.fieldErrors ?? {})) {
    if (messages?.[0]) fieldErrors[field] = messages[0];
  }
  return {
    ok: false,
    message: error.message,
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  };
}

/** `""`/missing optional text → `null`. */
function emptyToNull(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
