"use client";

/**
 * Light, minimalist sidebar (redesign of Story 1.5's dark chrome). Renders
 * `visibleNavItems()` for the signed-in actor's role — hides a nav item
 * entirely when the role can't use it (epics.md AC 1's literal "showing only
 * nav items my role permits"), never wraps it in `DisabledHint` (that
 * primitive is for an action on a reachable screen, not top-level navigation).
 *
 * Always visible on desktop/tablet; becomes the off-canvas drawer's content
 * on phone (`nav-drawer.tsx`) — same component, two different containers, not
 * two different nav-list implementations. The caller controls which container
 * it renders in via `className` (e.g. `(app)/layout.tsx` passes
 * `hidden md:flex` for the persistent placement). `showBrand` lets the drawer
 * omit the repeated wordmark because its own header already carries it.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { UserRole } from "@/shared/db";
import { cn } from "@/lib/utils";
import { BrandLogo } from "./brand-logo";
import { navItemMeta } from "./nav-meta";
import { visibleNavItems } from "./nav-items";
import { DEFAULT_BRANDING, type TenantBranding } from "./tenant-branding";

export interface SidebarProps {
  role: UserRole;
  className?: string;
  /** Tenant identity preset for the sidebar brand lockup. */
  branding?: TenantBranding;
  /** Optional callback fired after a nav `<Link>` is activated — lets a
   * container that shows the sidebar in a transient overlay (the phone
   * `NavDrawer`) close itself on navigation (code review P1). Ignored when
   * unset (desktop/tablet persistent placement). */
  onNavigate?: () => void;
  /** Render the wordmark header inside the sidebar (default true). The phone
   * drawer passes false because its popup header already shows the brand next
   * to the close control. */
  showBrand?: boolean;
}

export function Sidebar({
  role,
  className,
  branding = DEFAULT_BRANDING,
  onNavigate,
  showBrand = true,
}: SidebarProps) {
  const pathname = usePathname();
  const items = visibleNavItems(role);

  return (
    <nav
      aria-label="Navegación principal"
      className={cn(
        "w-64 shrink-0 flex-col bg-brand-surface",
        showBrand && "border-r border-brand-border",
        className,
      )}
    >
      {showBrand ? (
        <div className="flex h-16 shrink-0 items-center border-b border-brand-border/70 px-5">
          <BrandLogo size="md" branding={branding} />
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.09em] text-brand-muted/80">
          Navegación
        </p>

        <div className="flex flex-col gap-1">
          {items.map((item) => {
            const { icon: Icon } = navItemMeta(item.href);
            // Exact match or nested route — e.g. `/configuracion/metodos`
            // highlights "Configuración"; `/usuarios` has no sub-routes.
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  // Same focus-visible treatment as `button.tsx` (Task 9, AC 2):
                  // one consistent, always-visible focus ring app-wide.
                  "group/nav relative flex items-center gap-3 rounded-md border border-transparent px-3 py-2.5 text-sm font-medium outline-none transition-all duration-200 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                  isActive
                    ? "bg-brand-accent-lt text-brand-navy shadow-[inset_0_0_0_1px_rgba(0,196,224,0.18)]"
                    : "text-brand-muted hover:bg-brand-surface-sunken hover:text-brand-navy",
                )}
              >
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-accent"
                  />
                ) : null}
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "size-[18px] shrink-0 transition-colors duration-200",
                    isActive
                      ? "text-brand-accent-text"
                      : "text-brand-muted/75 group-hover/nav:text-brand-navy",
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {items.length === 0 ? (
          <p className="px-3 py-2 text-xs leading-relaxed text-brand-muted">
            Tu rol todavía no tiene secciones administrativas disponibles.
          </p>
        ) : null}

        <div className="mt-auto px-3 pt-6">
          <p className="flex items-center gap-2 text-[11px] font-medium text-brand-muted/80">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-brand-ok"
            />
            Plataforma segura y auditable
          </p>
        </div>
      </div>
    </nav>
  );
}
