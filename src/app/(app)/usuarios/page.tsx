/**
 * Usuarios admin route (Story 1.2 Task 7, AC 1/2/3). Moved into the `(app)`
 * shell route group by Story 1.5 Task 7 — a pure filesystem move, no
 * behavior change: the URL is unchanged (`/usuarios`, route groups add no
 * path segment), and nothing inside this file's own logic, its
 * `requireAdmin()` gate, its `loadUsers()` function, or its rendered markup
 * was touched. Gated by `requireAdmin()` at the page level: an
 * unauthenticated visitor is redirected to sign in; a non-admin gets a 404
 * (do not reveal the route exists to a caller who isn't allowed to use it).
 *
 * (2026-09-06 UI polish, Epic 2 pattern seed) Layout refactored onto the
 * shared catalog primitives: `PageHeader` (title + description + actions)
 * with the create-user flow moved into the `CreateUserDialog` modal (its
 * trigger button lives in the header actions), and `UsersTable` wrapped in
 * a `Card`. Server logic, the `requireAdmin()` gate, and `loadUsers()`
 * are untouched — UI only.
 */
import "server-only";
import { Suspense } from "react";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { UNRESOLVED_TENANT } from "@/middleware";
import { scoped } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { requireAdmin } from "@/modules/auth/server/require-admin";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { CreateUserDialog } from "@/modules/auth/ui/create-user-dialog";
import { UsersTable, type UserRow } from "@/modules/auth/ui/users-table";

/**
 * Authorization runs BEFORE the Suspense boundary so a non-admin/unknown
 * request is a real HTTP 404 response (not a streamed 200 that later renders
 * the not-found UI). Data loading streams behind the skeleton afterwards.
 */
async function authorizeUsers() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({
        ctx: { tenantId: actor.tenantId, role: actor.role },
        /** Story 1.3 Task 5 (AC 6): the signed-in admin's own id, threaded
         * down so `UsersTable` renders their self-action controls disabled. */
        viewerUserId: actor.userId,
      }),
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadUsers(
  ctx: Awaited<ReturnType<typeof authorizeUsers>>["ctx"],
): Promise<UserRow[]> {
  return scoped({
    tenantId: ctx.tenantId,
    role: ctx.role,
  }).user.findMany({
    select: {
      id: true,
      name: true,
      nickname: true,
      email: true,
      role: true,
      isActive: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

async function UsersContent({
  ctx,
  viewerUserId,
}: Awaited<ReturnType<typeof authorizeUsers>>) {
  const users = await loadUsers(ctx);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Administración"
        title="Usuarios"
        description="Administra los usuarios y sus roles de acceso."
        actions={<CreateUserDialog />}
      />

      <UsersTable users={users} viewerUserId={viewerUserId} />
    </PageContainer>
  );
}

export default async function UsuariosPage() {
  const authorized = await authorizeUsers();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando usuarios…" variant="table" />}
    >
      <UsersContent {...authorized} />
    </Suspense>
  );
}
