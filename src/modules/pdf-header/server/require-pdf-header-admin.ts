/**
 * PDF-header admin guard (Story 2.6, slice 2/2). Thin wrapper over the shared
 * `requireRole()` guard (same pattern as `require-admin.ts` /
 * `require-catalog-admin.ts`), writing accurate denial audit rows:
 * `entity: "PdfHeader"`, `action: "PDF_HEADER_ADMIN_ACTION_DENIED"`, and the
 * attempted mutation action when known.
 */
import "server-only";
import { UserRole } from "../../../shared/db";
import type {
  Actor,
  CurrentActorRequest,
} from "../../auth/server/get-current-actor";
import { requireRole } from "../../auth/server/require-role";

export type PdfHeaderAttemptedAction = "PDF_HEADER_SAVE";

export interface RequirePdfHeaderAdminOptions {
  attemptedAction?: PdfHeaderAttemptedAction;
  entityId?: string;
}

export async function requirePdfHeaderAdmin<T>(
  request: CurrentActorRequest,
  fn: (actor: Actor) => Promise<T>,
  options: RequirePdfHeaderAdminOptions = {},
): Promise<T> {
  return requireRole(request, [UserRole.admin], fn, {
    entity: "PdfHeader",
    action: "PDF_HEADER_ADMIN_ACTION_DENIED",
    attemptedAction: options.attemptedAction,
    entityId: options.entityId,
  });
}
