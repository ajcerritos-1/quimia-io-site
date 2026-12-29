/**
 * Shell home page, served at `/inicio` (moved from `(app)/page.tsx`, which
 * served `/`, when the public landing page took over the root route).
 *
 * Still the role-agnostic authenticated home, NOT a role-conditional redirect
 * (see Story 1.5 Dev Notes: recepcionista/quimico have nowhere else to go
 * until Epics 2-11 ship). Redesigned (2026-12-24) as a light minimalist
 * launcher:
 * - `PageHeader` keeps the `h1` "Bienvenido a Quimia IO" (e2e contract).
 * - The "Accesos rápidos" cards are derived from `visibleNavItems(actor.role)`
 *   — the single RBAC source of truth — and enriched with presentation-only
 *   icon/description metadata (`nav-meta.ts`). Each card's link label is
 *   "Ir a {label}", so the admin shortcut still reads "Ir a Usuarios y Roles"
 *   (matching the existing /ir a usuarios/i e2e locator) while non-admin roles
 *   correctly see no admin shortcut.
 * - When a role has no visible modules, a dedicated empty state explains that
 *   modules will appear here once enabled. No fake KPIs or placeholder metrics:
 *   the real dashboard (FR-51) lands with Epic 10.
 *
 * Server logic is unchanged: `resolveActor()` still redirects unauthenticated
 * visitors before this body renders; the shell layout already does the same.
 */
import "server-only";
import Link from "next/link";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { ROLE_LABELS } from "@/modules/auth/role-labels";
import { resolveActor } from "@/modules/auth/server/resolve-actor";
import { navItemMeta } from "@/components/shell/nav-meta";
import { visibleNavItems } from "@/components/shell/nav-items";
import { getTenantBranding } from "@/components/shell/tenant-branding-server";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";

export default async function HomePage() {
  const [actor, branding] = await Promise.all([
    resolveActor(),
    getTenantBranding(),
  ]);
  const items = visibleNavItems(actor.role);
  const roleLabel = ROLE_LABELS[actor.role];

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Inicio"
        title={
          branding.isCustom
            ? `Bienvenido a ${branding.fullName}`
            : "Bienvenido a Quimia IO"
        }
        description="Sesión iniciada correctamente. Consulta los accesos disponibles para tu rol y entra al módulo que necesites."
      />

      {/* Session summary hero */}
      <section
        aria-label="Resumen de tu sesión"
        className="relative isolate animate-fade-up overflow-hidden rounded-xl border border-brand-border bg-brand-surface p-6 shadow-card sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-20 -z-10 size-72 rounded-full bg-brand-accent/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 left-1/3 -z-10 size-72 rounded-full bg-brand-navy/5 blur-3xl"
        />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
              Tu espacio de trabajo
            </p>
            <h2 className="font-heading text-xl leading-snug font-bold tracking-tight text-brand-navy sm:text-2xl">
              Todo listo para tu jornada.
            </h2>
            <p className="text-sm leading-relaxed text-brand-muted">
              Tu sesión está activa como{" "}
              <span className="font-semibold text-brand-navy">
                {roleLabel}
              </span>
              . Usa los accesos rápidos para entrar a las secciones disponibles
              para tu rol.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 self-start rounded-lg border border-brand-border bg-brand-surface-sunken px-4 py-3 sm:self-center">
            <span
              aria-hidden="true"
              className="relative flex size-2.5 shrink-0"
            >
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-ok/50 motion-reduce:hidden" />
              <span className="relative inline-flex size-2.5 rounded-full bg-brand-ok" />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold tracking-[0.06em] text-brand-muted uppercase">
                Rol activo
              </p>
              <p className="text-sm font-semibold text-brand-navy">
                {roleLabel}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Quick access */}
      <section aria-labelledby="accesos-rapidos" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h2
              id="accesos-rapidos"
              className="font-heading text-lg font-bold tracking-tight text-brand-navy"
            >
              Accesos rápidos
            </h2>
            <p className="text-sm text-brand-muted">
              Módulos habilitados para tu rol.
            </p>
          </div>
          <span className="text-[11px] font-semibold tracking-[0.08em] text-brand-muted uppercase">
            {items.length} {items.length === 1 ? "módulo" : "módulos"}
          </span>
        </div>

        {items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {items.map((item, index) => {
              const { icon: Icon, description } = navItemMeta(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{ animationDelay: `${index * 70}ms` }}
                  className="group flex animate-fade-up flex-col gap-5 rounded-lg border border-brand-border bg-brand-surface p-5 shadow-soft outline-none transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-accent/60 hover:shadow-card focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:animate-none motion-reduce:transition-none sm:p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <span className="inline-flex size-11 items-center justify-center rounded-md bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset transition-transform duration-200 group-hover:scale-105 motion-reduce:transform-none">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex size-8 items-center justify-center rounded-full border border-brand-border text-brand-muted transition-all duration-200 group-hover:border-brand-accent/50 group-hover:bg-brand-accent-lt group-hover:text-brand-accent-text"
                    >
                      <ArrowRight className="size-4" />
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-heading text-base font-bold tracking-tight text-brand-navy">
                      {item.label}
                    </h3>
                    <p className="text-sm leading-relaxed text-brand-muted">
                      {description}
                    </p>
                  </div>

                  <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-brand-accent-text">
                    Ir a {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex animate-fade-up flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-brand-border bg-brand-surface/70 px-6 py-12 text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
              <LayoutGrid aria-hidden="true" className="size-5" />
            </span>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-heading text-base font-bold tracking-tight text-brand-navy">
                Aún no tienes módulos disponibles
              </h3>
              <p className="text-sm leading-relaxed text-brand-muted">
                Cuando se habiliten nuevas secciones para tu rol, aparecerán
                aquí como accesos rápidos.
              </p>
            </div>
          </div>
        )}
      </section>

      <p className="text-xs leading-relaxed text-brand-muted/80">
        ¿Necesitas acceso a otra sección? Contacta al administrador de tu
        laboratorio.
      </p>
    </PageContainer>
  );
}
