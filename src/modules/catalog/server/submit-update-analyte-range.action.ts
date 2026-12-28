"use server";

/**
 * Server Action wrapper for the inline per-range "Guardar" form (Story 2.4,
 * slice 2/2 — Phase 4). Mirror of `submit-create-analyte-range.action.ts`:
 * same headers/tenant/request-id resolution, `FormData` → `UpdateAnalyteRangeInput`
 * mapping (`id` comes from the form's hidden input; `analyteId` is derived by
 * the plain action from the stored range), and `AppError` →
 * `SubmitAnalyteRangeResult` translation. On success it revalidates the
 * analytes page so the persisted values appear.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { AgeUnitValue } from "../analyte-range-utils";
import type {
  SubmitAnalyteRangeResult,
  UpdateAnalyteRangeInput,
} from "../analyte-range-schemas";
import { updateAnalyteRange } from "./update-analyte-range.action";

export async function submitUpdateAnalyteRange(
  formData: FormData,
): Promise<SubmitAnalyteRangeResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: UpdateAnalyteRangeInput = {
    id: String(formData.get("id") ?? ""),
    ...readRangeFields(formData),
  };

  try {
    await updateAnalyteRange(input, {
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
