/**
 * Wordmark lockup for the product ("Quimia" 300 + "IO" 800), per DESIGN.md
 * ("the one non-negotiable brand mark; never reweight or recolor it").
 * On light surfaces the "IO" uses accent-text (#067484), the WCAG-safe form
 * of the brand cyan — raw #00C4E0 is reserved for fills, dots and icons.
 *
 * Tenant-branded hosts (e.g. `liticc`) pass their `TenantBranding` preset
 * and get their logo mark + brand name/subtitle instead; unbranded hosts keep
 * the exact Quimia IO wordmark above.
 *
 * Server-safe, zero hooks — shared by the persistent sidebar, the phone
 * drawer, the topbar on phone, the sign-in page and the landing page.
 */
import { APP_NAME } from "./brand";
import { DEFAULT_BRANDING, type TenantBranding } from "./tenant-branding";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  /** Tenant identity preset; defaults to the Quimia IO wordmark. */
  branding?: TenantBranding;
}

const sizeClasses: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "text-[17px]",
  md: "text-xl",
  lg: "text-3xl sm:text-[2.5rem] sm:leading-none",
};

const logoSizes: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "size-8 rounded-lg",
  md: "size-10 rounded-xl",
  lg: "size-14 rounded-2xl",
};

const brandNameSizes: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "text-[15px]",
  md: "text-lg",
  lg: "text-3xl",
};

const brandSubtitleSizes: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "hidden",
  md: "text-[9px]",
  lg: "text-[11px]",
};

export function BrandLogo({
  className,
  size = "md",
  branding = DEFAULT_BRANDING,
}: BrandLogoProps) {
  if (branding.isCustom && branding.logoSrc) {
    return (
      <span
        className={cn(
          "inline-flex select-none items-center gap-2.5 leading-none",
          className,
        )}
        data-testid="tenant-brand"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={branding.logoSrc}
          alt={`Logo de ${branding.fullName}`}
          className={cn(
            "shrink-0 object-cover shadow-soft ring-1 ring-brand-border/70",
            logoSizes[size],
          )}
        />
        <span
          aria-hidden="true"
          className="flex flex-col justify-center gap-0.5"
        >
          <span
            className={cn(
              "font-heading font-extrabold tracking-tight text-brand-navy",
              brandNameSizes[size],
            )}
          >
            {branding.name}
          </span>
          <span
            className={cn(
              "font-semibold uppercase tracking-[0.14em] text-brand-muted",
              brandSubtitleSizes[size],
            )}
          >
            {branding.subtitle}
          </span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex select-none items-baseline whitespace-nowrap font-heading leading-none tracking-tight",
        sizeClasses[size],
        className,
      )}
      aria-label={APP_NAME}
    >
      <span aria-hidden="true" className="font-light text-brand-navy">
        Quimia
      </span>
      <span
        aria-hidden="true"
        className="ml-1 font-extrabold text-brand-accent-text"
      >
        IO
      </span>
    </span>
  );
}
