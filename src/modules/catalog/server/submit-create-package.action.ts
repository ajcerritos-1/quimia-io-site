"use server";

/**
 * Server Action wrapper for `PackageForm`'s create mode (Story 2.5, slice
 * 2/2). Mirrors `submit-create-study.action.ts`'s split: `createPackage()`
 * itself stays a plain, directly-testable function — this file's ONLY job is
 * resolving the incoming request's headers/tenant/request-id, mapping
 * `FormData` → `CreatePackageInput`, and translating a thrown `AppError` into
 * a plain `SubmitPackageResult`.
 *
 * Kept in its OWN file (file-level `"use server"`) so Prisma/`pg` from the
 * plain action module are never pulled into the client bundle (AD-3).
 *
 * On success it revalidates BOTH the hub and the package page: the hub shows
 * the active-package count, and `/configuracion/paquetes` is a sibling route
 * that needs its own call.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { CreatePackageInput } from "../package-schemas";
import { createPackage } from "./create-package.action";

export interface SubmitPackageResult {
  ok: boolean;
  message?: string;
  /** Field-level messages (e.g. `{ code: "..." }`). */
  fieldErrors?: Record<string, string>;
}

export async function submitCreatePackage(
  formData: FormData,
): Promise<SubmitPackageResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: CreatePackageInput = {
    ...readPackageScalars(formData),
    studyIds: formData.getAll("studyIds").map((value) => String(value)),
  };

  try {
    await createPackage(input, {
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
 * `CreatePackageInput` (`studyIds` is read by each caller). `patientConditions`
 * maps `""`/missing → `null`; `processDays` and `price` stay raw strings so the
 * shared schema owns coercion/validation.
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
