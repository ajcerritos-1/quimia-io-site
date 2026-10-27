"use server";

/**
 * Server Action wrapper for `StudyForm`'s edit mode (Story 2.2, change 2/2 —
 * Phase 5). Mirror of `submit-create-study.action.ts`: same headers/tenant/
 * request-id resolution, `FormData` → `UpdateStudyInput` mapping (`id` comes
 * from the form's hidden input), and `AppError` → `SubmitStudyResult`
 * translation. See that file's header comment for why this lives in its own
 * file with a file-level `"use server"` rather than an inline directive
 * co-located with `update-study.action.ts`'s plain, directly-testable
 * `updateStudy()`.
 *
 * On success it revalidates BOTH the hub and the study page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { UpdateStudyInput } from "../study-schemas";
import { updateStudy } from "./update-study.action";
import type { SubmitStudyResult } from "./submit-create-study.action";

export async function submitUpdateStudy(
  formData: FormData,
): Promise<SubmitStudyResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: UpdateStudyInput = {
    id: String(formData.get("id") ?? ""),
    ...readStudyScalars(formData),
    containerIds: formData
      .getAll("containerIds")
      .map((value) => String(value)),
  };

  try {
    await updateStudy(input, {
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

  revalidatePath("/configuracion/estudios");
  revalidatePath("/configuracion");
  return { ok: true };
}

/**
 * Maps the shared Study `FormData` contract to the scalar half of
 * `UpdateStudyInput` (`containerIds` and the hidden `id` are read by the
 * caller). Optional ids and `patientConditions` map `""`/missing → `null`;
 * `processDays` and `price` stay raw strings so the shared schema owns
 * coercion/validation; booleans are true only when present as `"on"`.
 */
function readStudyScalars(formData: FormData) {
  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    area: String(formData.get("area") ?? ""),
    sampleTypeId: String(formData.get("sampleTypeId") ?? ""),
    methodId: String(formData.get("methodId") ?? ""),
    techniqueId: String(formData.get("techniqueId") ?? ""),
    equipmentId: emptyToNull(formData.get("equipmentId")),
    patientConditions: emptyToNull(formData.get("patientConditions")),
    processDays: String(formData.get("processDays") ?? ""),
    price: String(formData.get("price") ?? ""),
    tax: formData.get("tax") === "on",
    printMethod: formData.get("printMethod") === "on",
    printTechnique: formData.get("printTechnique") === "on",
    printEquipment: formData.get("printEquipment") === "on",
    printSample: formData.get("printSample") === "on",
  };
}

function toErrorResult(error: AppError): SubmitStudyResult {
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

/** `""`/missing optional ids and `patientConditions` → `null`. */
function emptyToNull(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
