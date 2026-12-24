/**
 * Presentation metadata for shell nav destinations (icon + short description).
 * Visibility stays owned by `nav-items.ts` (`visibleNavItems`/`isRoleAllowed`);
 * this file only enriches destinations that already exist in the registry, so
 * adding a future module is a matter of adding its nav entry plus its visual
 * metadata here. Client-safe: `lucide-react` icons only.
 */
import { Settings2, UsersRound, type LucideIcon } from "lucide-react";

export interface NavItemMeta {
  icon: LucideIcon;
  description: string;
}

export const NAV_ITEM_META: Record<string, NavItemMeta> = {
  "/usuarios": {
    icon: UsersRound,
    description:
      "Da de alta al personal, asigna roles y controla quién puede iniciar sesión.",
  },
  "/configuracion": {
    icon: Settings2,
    description:
      "Administra los catálogos y estudios que utiliza el laboratorio.",
  },
};

const FALLBACK_META: NavItemMeta = {
  icon: Settings2,
  description: "Accede a este módulo de tu espacio de trabajo.",
};

export function navItemMeta(href: string): NavItemMeta {
  return NAV_ITEM_META[href] ?? FALLBACK_META;
}
