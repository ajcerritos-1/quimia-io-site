"use server";

/**
 * Server Action wrapper for the inline "Agregar rango" form (Story 2.4, slice
 * 2/2 — Phase 4). Mirrors `submit-create-analyte.action.ts`: `createAnalyteRange()`
 * stays a plain, directly-testable function (integration tests call it without
 * this wrapper) — this file's ONLY job is resolving the incoming request's
 * headers/tenant/request-id, mapping `FormData` → `CreateAnalyteRangeInput`,
 * and translating a thrown `AppError` into the plain `SubmitAnalyteRangeResult`
 * shared with the client editor (`analyte-range-schemas.ts`).
 *
 * The raw strings are passed through unchanged so the shared schema owns
 * coercion/validation (`""` sex → `null`/Ambos, numeric strings → integers).
 * On success it revalidates the analytes page so the persisted range appears.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { AgeUnitValue } from "../analyte-range-utils";
import type {
  CreateAnalyteRangeInput,
  SubmitAnalyteRangeResult,
} from "../analyte-range-schemas";
import { createAnalyteRange } from "./create-analyte-range.action";

export async function submitCreateAnalyteRange(
  formData: FormData,
): Promise<SubmitAnalyteRangeResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: CreateAnalyteRangeInput = {
    analyteId: String(formData.get("analyteId") ?? ""),
    ...readRangeFields(formData),
  };

  try {
    await createAnalyteRange(input, {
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
  return { ok: true };
}

/** Maps the shared range `FormData` contract to raw scalar inputs. */
function readRangeFields(formData: FormData) {
  return {
    ageMin: String(formData.get("ageMin") ?? ""),
    ageMax: String(formData.get("ageMax") ?? ""),
    // Cast only at the FormData boundary; the shared schema validates the
    // enum value server-side before it reaches Prisma.
    ageUnit: String(formData.get("ageUnit") ?? "") as AgeUnitValue,
    sex: String(formData.get("sex") ?? ""),
    vrLow: String(formData.get("vrLow") ?? ""),
    vrHigh: String(formData.get("vrHigh") ?? ""),
  };
}

function toErrorResult(error: AppError): SubmitAnalyteRangeResult {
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
