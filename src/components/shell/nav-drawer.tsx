"use client";

/**
 * Off-canvas drawer for phone (Story 1.5 Task 5, AC 2), restyled for the
 * light minimalist shell. Built directly on `@base-ui/react/dialog` — already
 * an installed dependency `button.tsx`/other primitives wrap — rather than
 * adding a new dialog library.
 *
 * `Dialog.Root`'s default `modal={true}` gives focus-trapping, an Escape-key
 * dismissal, and outside-press dismissal for free (Task 5's "focus-trapped,
 * closable via an explicit close control and the overlay/backdrop,
 * dismissible via Escape").
 *
 * Drawer content is `Sidebar` reused as-is (same `visibleNavItems()` call,
 * same nav list) — not a second, parallel nav-rendering implementation.
 *
 * The drawer is a controlled dialog (code review P1): the open state is
 * owned here so it can be closed not only by the explicit close control /
 * Escape / backdrop (all still provided by `Dialog.Root`), but also
 * (a) when a nav `<Link>` inside the reused `Sidebar` is tapped
 * (`onNavigate={() => setOpen(false)}` — otherwise tapping "Usuarios y
 * Roles" navigates while the backdrop + drawer keep covering the page), and
 * (b) when the viewport crosses up to desktop (`matchMedia`'s 768px
 * `change` listener — otherwise resizing phone->tablet leaves the
 * `fixed inset-0 z-40` backdrop overlaying the now-persistent sidebar). The
 * listener is cleaned up on unmount.
 */
import { useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import type { UserRole } from "@/shared/db";
import { BrandLogo } from "./brand-logo";
import { Sidebar } from "./sidebar";
import { DEFAULT_BRANDING, type TenantBranding } from "./tenant-branding";

export interface NavDrawerProps {
  role: UserRole;
  /** Tenant identity preset for the drawer brand lockup. */
  branding?: TenantBranding;
}

// Shared focus-visible treatment (Task 9, AC 2) — same ring pattern as
// `button.tsx`, reused for the drawer's trigger and close control. The trigger
// keeps `focus-visible:ring-3` (3px box-shadow spread) because
// `app-shell.spec.ts` asserts a real, visible focus ring on first Tab.
const triggerClassName =
  "inline-flex size-10 items-center justify-center rounded-full border border-transparent text-brand-navy outline-none transition-colors hover:bg-brand-surface-sunken focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden";

const closeClassName =
  "inline-flex size-9 items-center justify-center rounded-full border border-transparent text-brand-muted outline-none transition-colors hover:bg-brand-surface-sunken hover:text-brand-navy focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function NavDrawer({
  role,
  branding = DEFAULT_BRANDING,
}: NavDrawerProps) {
  const [open, setOpen] = useState(false);

  // Close the drawer when the viewport crosses up to the desktop/tablet
  // breakpoint (768px) while it's open — otherwise the persistent sidebar
  // appears underneath a leftover `fixed inset-0 z-40` backdrop (P1). The
  // listener is removed on unmount.
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {/* Trigger only appears on phone (Task 4: "On desktop/tablet, the
       * trigger is hidden — sidebar is already persistent, no drawer to
       * trigger"). */}
      <Dialog.Trigger
        aria-label="Abrir menú de navegación"
        className={triggerClassName}
      >
        <Menu aria-hidden="true" className="size-5" />
      </Dialog.Trigger>
      <Dialog.Portal>
        {/* NOTE (code review): the e2e `getByRole("navigation", ...)` locator
         * in `app-shell.spec.ts` resolves to exactly one element only because
         * of two stacked defaults: `Dialog.Portal`'s `keepMounted={false}`
         * (the popup is unmounted while closed) and the desktop `Sidebar`'s
         * Tailwind `hidden md:flex` (removed from the a11y tree on phone). If
         * a future "exit animation" change sets `keepMounted`, this test will
         * break with a confusing strict-mode-violation error — read this
         * comment before touching either. */}
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-brand-navy/35 backdrop-blur-[2px]" />
        <Dialog.Popup
          aria-label="Menú de navegación"
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-brand-border bg-brand-surface shadow-lift outline-none"
        >
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-brand-border/70 px-5">
            <BrandLogo size="md" branding={branding} />
            <Dialog.Close
              aria-label="Cerrar menú de navegación"
              className={closeClassName}
            >
              <X aria-hidden="true" className="size-5" />
            </Dialog.Close>
          </div>
          <Sidebar
            role={role}
            branding={branding}
            onNavigate={() => setOpen(false)}
            showBrand={false}
            className="flex min-h-0 flex-1"
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
