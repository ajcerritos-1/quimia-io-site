"use server";

/**
 * Server Action wrapper for the inline per-range "Eliminar" button (Story 2.4,
 * slice 2/2 — Phase 4). Resolves headers/tenant/request-id, maps the hidden
 * `id` field to `{ id }`, calls `deleteAnalyteRange()`, and translates a
 * thrown `AppError` into `SubmitAnalyteRangeResult`. On success it revalidates
 * the analytes page so the removed range disappears from the inline editor.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { SubmitAnalyteRangeResult } from "../analyte-range-schemas";
import { deleteAnalyteRange } from "./delete-analyte-range.action";

export async function submitDeleteAnalyteRange(
  formData: FormData,
): Promise<SubmitAnalyteRangeResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  try {
    await deleteAnalyteRange(
      { id: String(formData.get("id") ?? "") },
      {
        headers: requestHeaders,
        tenantId,
        requestId,
      },
    );
  } catch (error) {
    if (error instanceof AppError) {
      return toErrorResult(error);
    }
    throw error;
  }

  revalidatePath("/configuracion/analitos");
  return { ok: true };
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
