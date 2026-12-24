/**
 * Native `<select>` primitive (Epic 2 catalog pattern seed, 2026-09-06).
 * Styled to match `input.tsx` (pill control, border-input, focus-visible ring,
 * aria-invalid state) so form selects and inline table selects share one
 * visual language.
 *
 * Deliberately a NATIVE select, not Base UI's `Select` popover — the
 * `/usuarios` e2e drives both role controls with Playwright's
 * `selectOption()`, which only works on a real `<select>`. Epic 2 catalog
 * forms needing a fancier dropdown can revisit Base UI Select later; the
 * visual surface is identical either way.
 */
import * as React from "react"

import { cn } from "@/lib/utils"

function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "h-10 w-full min-w-0 rounded-full border border-input bg-brand-surface px-3.5 text-sm text-brand-text transition-[border-color,box-shadow,background-color] duration-200 outline-none placeholder:text-brand-muted hover:border-brand-muted/55 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-brand-surface-sunken disabled:opacity-60 aria-invalid:border-brand-error aria-invalid:ring-3 aria-invalid:ring-brand-error/15",
        className
      )}
      {...props}
    />
  )
}

export { Select }
