"use server";

/**
 * Server Action wrapper for `PackageForm`'s edit mode (Story 2.5, slice 2/2).
 * Mirror of `submit-create-package.action.ts`: same headers/tenant/request-id
 * resolution, `FormData` → `UpdatePackageInput` mapping (`id` comes from the
 * form's hidden input), and `AppError` → `SubmitPackageResult` translation.
 * On success it revalidates BOTH the hub and the package page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { UpdatePackageInput } from "../package-schemas";
import { updatePackage } from "./update-package.action";
import type { SubmitPackageResult } from "./submit-create-package.action";

export async function submitUpdatePackage(
  formData: FormData,
): Promise<SubmitPackageResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: UpdatePackageInput = {
    id: String(formData.get("id") ?? ""),
    ...readPackageScalars(formData),
    studyIds: formData.getAll("studyIds").map((value) => String(value)),
  };

  try {
    await updatePackage(input, {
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

  revalidatePath("/configuracion/paquetes");
  revalidatePath("/configuracion");
  return { ok: true };
}

/**
 * Maps the shared Package `FormData` contract to the scalar half of
 * `UpdatePackageInput` (`studyIds` and the hidden `id` are read by the
 * caller). `patientConditions` `""`/missing → `null`; `processDays` and
 * `price` stay raw strings so the shared schema owns coercion/validation.
 */
function readPackageScalars(formData: FormData) {
  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    patientConditions: emptyToNull(formData.get("patientConditions")),
    processDays: String(formData.get("processDays") ?? ""),
    price: String(formData.get("price") ?? ""),
  };
}

function toErrorResult(error: AppError): SubmitPackageResult {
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

/** `""`/missing `patientConditions` → `null`. */
function emptyToNull(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
