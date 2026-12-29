"use server";

/**
 * Server Action wrapper for `PackageTable`'s "Desactivar" row button (Story
 * 2.5, slice 2/2). Mirror of `submit-deactivate-study.action.ts`: resolves
 * headers/tenant/request-id, maps hidden `{ id }` → `PackageIdInput`, calls
 * `deactivatePackage()`, and translates a thrown `AppError` into a plain
 * `SubmitPackageResult`. On success it revalidates BOTH the hub (active count)
 * and the package page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { PackageIdInput } from "../package-schemas";
import { deactivatePackage } from "./deactivate-package.action";
import type { SubmitPackageResult } from "./submit-create-package.action";

export async function submitDeactivatePackage(
  formData: FormData,
): Promise<SubmitPackageResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: PackageIdInput = { id: String(formData.get("id") ?? "") };

  try {
    await deactivatePackage(input, {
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
