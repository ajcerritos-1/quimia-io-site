"use client";

/**
 * Light topbar (redesign of Story 1.5 Task 4). Visible on every breakpoint —
 * epics.md AC 1's "sidebar and topbar" applies to desktop/tablet too, not just
 * phone. On phone, this is where the off-canvas drawer's trigger lives
 * (`NavDrawer` renders it, hidden via its own `md:hidden` on desktop/tablet).
 *
 * DOM order matters for e2e (`app-shell.spec.ts`): the drawer trigger stays
 * the FIRST focusable element inside the topbar so the first Tab on phone
 * lands on it and renders the visible focus ring. The wordmark on phone and
 * the section label on desktop are non-interactive spans, never links.
 *
 * Scope boundary: no Caja status chip (Epic 5 doesn't exist yet — there's no
 * state to show), no branch switcher (`UX-DR25`, explicitly `[PHASE 2]`).
 */
import { usePathname } from "next/navigation";
import type { UserRole } from "@/shared/db";
import { ROLE_LABELS } from "@/modules/auth/role-labels";
import { BrandLogo } from "./brand-logo";
import { NAV_ITEMS } from "./nav-items";
import { NavDrawer } from "./nav-drawer";
import { DEFAULT_BRANDING, type TenantBranding } from "./tenant-branding";

export interface TopbarProps {
  role: UserRole;
  /** Tenant identity preset for the phone brand lockup + drawer. */
  branding?: TenantBranding;
}

function sectionLabel(pathname: string): string {
  if (pathname === "/inicio" || pathname.startsWith("/inicio/")) {
    return "Inicio";
  }
  const match = NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return match?.label ?? "Espacio de trabajo";
}

export function Topbar({ role, branding = DEFAULT_BRANDING }: TopbarProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-brand-border/80 bg-brand-surface/85 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-brand-surface/75 sm:px-6">
      <NavDrawer role={role} branding={branding} />

      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="md:hidden">
          <BrandLogo size="sm" branding={branding} />
        </span>
        <span className="hidden truncate text-sm font-semibold tracking-tight text-brand-navy md:inline">
          {sectionLabel(pathname)}
        </span>
      </div>

      <span className="hidden shrink-0 items-center gap-2 rounded-full border border-brand-border bg-brand-surface-sunken px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-brand-muted sm:inline-flex">
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-brand-accent"
        />
        {ROLE_LABELS[role]}
      </span>
    </header>
  );
}
