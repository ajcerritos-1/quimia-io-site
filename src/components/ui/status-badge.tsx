/**
 * StatusBadge pill primitive (Epic 2 catalog pattern seed, 2026-09-06).
 * Small colored status pill for table cells ("Activo"/"Inactivo" today).
 * Variants now consume the client semantic tokens (`brand-ok`/`brand-ok-text`,
 * `brand-error`/`brand-error-text`) so the palette stays centralized instead
 * of hardcoding Tailwind emerald shades.
 */
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const statusBadgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset",
  {
    variants: {
      variant: {
        neutral:
          "bg-brand-surface-sunken text-brand-muted ring-brand-border",
        success:
          "bg-brand-ok/10 text-brand-ok-text ring-brand-ok/25",
        destructive:
          "bg-brand-error/10 text-brand-error-text ring-brand-error/25",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
)

function StatusBadge({
  className,
  variant = "neutral",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusBadgeVariants>) {
  return (
    <span
      data-slot="status-badge"
      className={cn(statusBadgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { StatusBadge, statusBadgeVariants }
