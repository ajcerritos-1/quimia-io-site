"use server";

/**
 * Server Action wrapper for `StudyForm`'s create mode (Story 2.2, change
 * 2/2 — Phase 5). Mirrors `submit-create-catalog.action.ts`'s split:
 * `createStudy()` itself stays a plain, directly-testable function (Phase 3's
 * integration tests call it without going through this wrapper) — this
 * file's ONLY job is resolving the incoming request's headers/tenant/
 * request-id, mapping `FormData` → `CreateStudyInput`, and translating a
 * thrown `AppError` into a plain `SubmitStudyResult`.
 *
 * Kept in its OWN file (file-level `"use server"`, not an inline directive
 * co-located in `create-study.action.ts`): an inline directive inside a
 * module that also exports plain functions importing `transaction`/
 * `writeAuditLog`/the Prisma client is not tree-shaken out of the CLIENT
 * bundle by Turbopack (see the 2.1 wrapper's header comment). This file is
 * the boundary that keeps Prisma/`pg` out of the client build.
 *
 * `SubmitStudyResult` is defined here exactly once; the other three study
 * wrappers import it as a type only (same pattern as `SubmitCatalogResult`).
 *
 * On success it revalidates BOTH the hub and the study page: the hub shows
 * the active-study count, and `/configuracion/estudios` is a sibling route
 * that needs its own call.
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { UNRESOLVED_TENANT } from "../../../middleware";
import { AppError } from "../../../shared/http/errors";
import type { CreateStudyInput } from "../study-schemas";
import { createStudy } from "./create-study.action";

export interface SubmitStudyResult {
  ok: boolean;
  message?: string;
  /** Field-level messages (e.g. `{ code: "..." }`) — mirrors submit-create-catalog.action.ts. */
  fieldErrors?: Record<string, string>;
}

export async function submitCreateStudy(
  formData: FormData,
): Promise<SubmitStudyResult> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) {
    return { ok: false, message: "No se pudo resolver el tenant." };
  }
  const requestId = requestHeaders.get("x-request-id") ?? crypto.randomUUID();

  const input: CreateStudyInput = {
    ...readStudyScalars(formData),
    containerIds: formData
      .getAll("containerIds")
      .map((value) => String(value)),
  };

  try {
    await createStudy(input, {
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
 * `CreateStudyInput` (`containerIds` is read by each caller). Optional ids and
 * `patientConditions` map `""`/missing → `null`; `processDays` and `price`
 * stay raw strings so the shared schema owns coercion/validation; booleans are
 * true only when the field is present as `"on"` (absent means false).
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
