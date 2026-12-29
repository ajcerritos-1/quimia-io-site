/**
 * Tenant identity presets for the app shell, sign-in, and public landing
 * (LÍTICC test tenant branding). Client-safe, zero server/DB imports: presets
 * are keyed by tenant slug (resolved by middleware into `x-tenant-slug`) and
 * consumed by both server components (`getTenantBranding`) and client shell
 * components (`Sidebar`, `Topbar`, `NavDrawer`, `BrandLogo`).
 *
 * Non-branded tenants keep the default Quimia IO wordmark and palette exactly
 * as before. A branded tenant swaps the wordmark for its logo lockup and
 * overrides the CSS custom properties used by the brand/semantic Tailwind
 * tokens (`--brand-*`, `--primary`, `--ring`, ...) on a single wrapper element,
 * so every descendant (shell, cards, buttons, focus rings) inherits the
 * tenant's identity without touching global styles.
 */
import type { CSSProperties } from "react";

export interface TenantBrandTheme {
  navy: string;
  navyTopbar: string;
  accent: string;
  accentText: string;
  accentLt: string;
  bg: string;
  surfaceSunken: string;
  muted: string;
  border: string;
  input: string;
}

export interface TenantBranding {
  slug: string | null;
  /** Short brand name shown next to the logo mark. */
  name: string;
  /** Secondary line under the brand name. */
  subtitle: string;
  /** Full display name used in accessible labels, headings, and footers. */
  fullName: string;
  /** Compact logo mark (header/sidebar/drawer). */
  logoSrc: string | null;
  /** Large logo artwork for the landing showcase. */
  logoLargeSrc: string | null;
  isCustom: boolean;
  theme: TenantBrandTheme | null;
}

export const DEFAULT_BRANDING: TenantBranding = {
  slug: null,
  name: "Quimia IO",
  subtitle: "Plataforma para laboratorios clínicos",
  fullName: "Quimia IO",
  logoSrc: null,
  logoLargeSrc: null,
  isCustom: false,
  theme: null,
};

/**
 * LÍTICC — Laboratorio Clínico. Primary blue sampled from the supplied logo
 * artwork (#164887); accent shades are AA-contrast derivatives for text/fills.
 */
export const LITICC_BRANDING: TenantBranding = {
  slug: "liticc",
  name: "LÍTICC",
  subtitle: "Laboratorio Clínico",
  fullName: "LÍTICC Laboratorio Clínico",
  logoSrc: "/branding/liticc/logo.png",
  logoLargeSrc: "/branding/liticc/logo-large.jpg",
  isCustom: true,
  theme: {
    navy: "#164887",
    navyTopbar: "#123c73",
    accent: "#3d8bd9",
    accentText: "#1a5fa8",
    accentLt: "#e7f1fb",
    bg: "#f3f8fd",
    surfaceSunken: "#f7fafe",
    muted: "#5a6f88",
    border: "#dce7f3",
    input: "#c7d7e8",
  },
};

export const TENANT_BRANDINGS: Record<string, TenantBranding> = {
  liticc: LITICC_BRANDING,
};

/** Resolves a tenant slug to its branding preset (default = Quimia IO). */
export function brandingForSlug(slug: string | null | undefined): TenantBranding {
  const normalized = slug?.trim().toLowerCase();
  if (normalized && TENANT_BRANDINGS[normalized]) {
    return TENANT_BRANDINGS[normalized];
  }
  return DEFAULT_BRANDING;
}

/**
 * Inline CSS-variable overrides for a branded tenant. Returns undefined for
 * the default brand so global tokens stay untouched. Applied on the outermost
 * wrapper of the shell/landing/sign-in screens; custom properties inherit to
 * every descendant and feed Tailwind's inline `@theme` utilities.
 */
export function brandThemeStyle(branding: TenantBranding): CSSProperties | undefined {
  const theme = branding.theme;
  if (!theme) return undefined;
  const vars: Record<string, string> = {
    "--brand-navy": theme.navy,
    "--brand-navy-topbar": theme.navyTopbar,
    "--brand-navy-chrome": theme.navyTopbar,
    "--brand-accent": theme.accent,
    "--brand-accent-text": theme.accentText,
    "--brand-accent-lt": theme.accentLt,
    "--brand-bg": theme.bg,
    "--brand-surface": "#ffffff",
    "--brand-surface-sunken": theme.surfaceSunken,
    "--brand-muted": theme.muted,
    "--brand-border": theme.border,
    "--background": theme.bg,
    "--foreground": "#0f172a",
    "--card": "#ffffff",
    "--card-foreground": "#0f172a",
    "--popover": "#ffffff",
    "--popover-foreground": "#0f172a",
    "--primary": theme.navy,
    "--primary-foreground": "#ffffff",
    "--secondary": theme.accentLt,
    "--secondary-foreground": theme.navy,
    "--muted": theme.surfaceSunken,
    "--muted-foreground": theme.muted,
    "--accent": theme.accentLt,
    "--accent-foreground": theme.navy,
    "--border": theme.border,
    "--input": theme.input,
    "--ring": theme.accentText,
    "--sidebar": "#ffffff",
    "--sidebar-foreground": "#0f172a",
    "--sidebar-primary": theme.navy,
    "--sidebar-primary-foreground": "#ffffff",
    "--sidebar-accent": theme.accentLt,
    "--sidebar-accent-foreground": theme.navy,
    "--sidebar-border": theme.border,
    "--sidebar-ring": theme.accentText,
    "--chart-1": theme.navy,
    "--chart-2": theme.accentText,
    "--chart-3": theme.accent,
  };
  return vars as CSSProperties;
}
