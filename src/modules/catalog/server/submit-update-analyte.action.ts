"use server";

/**
 * Server Action wrapper for `AnalyteForm`'s edit mode (Story 2.3, change 2/2 —
 * Phase 4). Mirror of `submit-create-analyte.action.ts`: same headers/tenant/
 * request-id resolution, `FormData` → `UpdateAnalyteInput` mapping (`id` comes
 * from the form's hidden input), and `AppError` → `SubmitAnalyteResult`
 * translation. On success it revalidates BOTH the hub and the analyte page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type {
  AnalyteTypeValue,
  UpdateAnalyteInput,
} from "../analyte-schemas";
import { updateAnalyte } from "./update-analyte.action";
import type { SubmitAnalyteResult } from "./submit-create-analyte.action";

export async function submitUpdateAnalyte(
  formData: FormData,
): Promise<SubmitAnalyteResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: UpdateAnalyteInput = {
    id: String(formData.get("id") ?? ""),
    ...readAnalyteScalars(formData),
  };

  try {
    await updateAnalyte(input, {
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
 * Maps the shared Analyte `FormData` contract to the scalar input (`id` is
 * read by the caller). Optional text fields map `""`/missing → `null`;
 * `decimals` stays a raw string so the shared schema owns coercion/validation.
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
