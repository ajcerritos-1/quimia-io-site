"use server";

/**
 * Server Action wrapper for `PdfHeaderEditor` (Story 2.6, slice 2/2). Mirrors
 * the `submit-*-*.action.ts` split used by earlier configuration slices:
 * `savePdfHeader()` stays a plain, directly-testable function — this file's
 * ONLY job is resolving the incoming request's headers/tenant/request-id,
 * mapping `FormData` → `SavePdfHeaderInput` (including reading the `logo` File
 * into bytes), and translating a thrown `AppError` into a plain
 * `SubmitPdfHeaderResult`.
 *
 * Kept in its OWN file (file-level `"use server"`) so Prisma/`pg` from the
 * plain action module are never pulled into the client bundle (AD-3).
 *
 * On success it revalidates BOTH the PDF header page and the hub (the
 * "Plantilla PDF" card count changes from `0 elementos` to `1 elemento` on
 * first save).
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { SubmitPdfHeaderResult } from "../pdf-header-schemas";
import {
  savePdfHeader,
  type SavePdfHeaderInput,
} from "./save-pdf-header.action";

export async function submitSavePdfHeader(
  formData: FormData,
): Promise<SubmitPdfHeaderResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: SavePdfHeaderInput = {
    labName: String(formData.get("labName") ?? ""),
    address: String(formData.get("address") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    legalCaptions: String(formData.get("legalCaptions") ?? ""),
    responsibleName: String(formData.get("responsibleName") ?? ""),
    responsibleLicense: String(formData.get("responsibleLicense") ?? ""),
    removeLogo: formData.get("removeLogo") === "on",
  };

  const file = formData.get("logo");
  if (file && typeof file !== "string" && file.size > 0) {
    const data = new Uint8Array(await file.arrayBuffer());
    input.logo = { data, fileName: file.name || null };
  }

  try {
    await savePdfHeader(input, {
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

  revalidatePath("/configuracion/plantilla-pdf");
  revalidatePath("/configuracion");
  return { ok: true };
}

function toErrorResult(error: AppError): SubmitPdfHeaderResult {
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
