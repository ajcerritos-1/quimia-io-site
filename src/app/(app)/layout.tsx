/**
 * The app shell, redesigned as a light minimalist frame: a white sidebar on
 * desktop/tablet + a sticky translucent topbar over the pale brand canvas.
 *
 * Structure and behavior are unchanged from Story 1.5 Task 6:
 * - The route group `(app)` adds no URL segment; every route nested inside it
 *   keeps its URL (`/inicio`, `/usuarios`, `/configuracion/*`).
 * - Resolves the actor via `resolveActor()`. An `AppError` with `status === 401`
 *   (no session / inactive user) redirects to `/sign-in`. The shell does NOT
 *   handle 403 — a nested page (like `/usuarios`) enforces its OWN role gate.
 * - Desktop/tablet (>= Tailwind's `md`, 768px) gets the persistent sidebar
 *   (`Sidebar`'s `hidden md:flex`); phone gets the off-canvas drawer (`NavDrawer`,
 *   composed inside `Topbar`).
 * - Layout and nested page each resolve the actor independently; the underlying
 *   `getCurrentActor()` resolution is memoized per request.
 */
import "server-only";
import { resolveActor } from "@/modules/auth/server/resolve-actor";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";

export default async function AppShellLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const actor = await resolveActor();

  return (
    <div className="flex min-h-full flex-1 bg-background">
      <Sidebar role={actor.role} className="hidden md:flex" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar role={actor.role} />
        <main className="flex flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
