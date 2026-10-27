"use server";

/**
 * Server Action wrapper for `StudyTable`'s "Reactivar" row button (Story 2.2,
 * change 2/2 — Phase 5). Mirror of `submit-reactivate-catalog.action.ts` and
 * of `submit-deactivate-study.action.ts`: resolves the request's
 * headers/tenant/request-id, maps the hidden `{ id }` input →
 * `StudyIdInput`, and translates a thrown `AppError` into a plain
 * `SubmitStudyResult`. `reactivateStudy()` itself stays a plain,
 * directly-testable function (Phase 4's integration tests call it directly).
 * See `submit-create-study.action.ts`'s header comment for why this lives in
 * its own `"use server"` file.
 *
 * On success it revalidates BOTH the hub (active count) and the study page.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { StudyIdInput } from "../study-schemas";
import { reactivateStudy } from "./reactivate-study.action";
import type { SubmitStudyResult } from "./submit-create-study.action";

export async function submitReactivateStudy(
  formData: FormData,
): Promise<SubmitStudyResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: StudyIdInput = { id: String(formData.get("id") ?? "") };

  try {
    await reactivateStudy(input, {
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
