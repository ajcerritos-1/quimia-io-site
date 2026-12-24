/**
 * Wordmark lockup for the product ("Quimia" 300 + "IO" 800), per DESIGN.md
 * ("the one non-negotiable brand mark; never reweight or recolor it").
 * On light surfaces the "IO" uses accent-text (#067484), the WCAG-safe form
 * of the brand cyan — raw #00C4E0 is reserved for fills, dots and icons.
 *
 * Server-safe, zero hooks — shared by the persistent sidebar, the phone
 * drawer, the topbar on phone, the sign-in page and the loading skeletons.
 */
import { APP_NAME } from "./brand";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizeClasses: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  sm: "text-[17px]",
  md: "text-xl",
  lg: "text-3xl sm:text-[2.5rem] sm:leading-none",
};

export function BrandLogo({ className, size = "md" }: BrandLogoProps) {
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
