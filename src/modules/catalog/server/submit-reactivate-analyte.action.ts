"use server";

/**
 * Server Action wrapper for `AnalyteTable`'s "Reactivar" row button (Story
 * 2.3, change 2/2 — Phase 4). Mirror of `submit-deactivate-analyte.action.ts`:
 * resolves the request's headers/tenant/request-id, maps the hidden `{ id }`
 * input → `AnalyteIdInput`, and translates a thrown `AppError` into a plain
 * `SubmitAnalyteResult`. On success it revalidates BOTH the hub (active count)
 * and the analyte page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { AnalyteIdInput } from "../analyte-schemas";
import { reactivateAnalyte } from "./reactivate-analyte.action";
import type { SubmitAnalyteResult } from "./submit-create-analyte.action";

export async function submitReactivateAnalyte(
  formData: FormData,
): Promise<SubmitAnalyteResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: AnalyteIdInput = { id: String(formData.get("id") ?? "") };

  try {
    await reactivateAnalyte(input, {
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
