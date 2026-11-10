/**
 * Native checkbox primitive (Story 2.2, change 2/2 — Phase 6). Mirrors
 * `select.tsx`'s deliberate choice of the NATIVE control over the Base UI
 * equivalent: the five Study boolean flags are driven by Playwright's
 * `check()`/`uncheck()`, which only operate on a real `<input type="checkbox">`.
 * Styled to match `input.tsx` (border-input, focus-visible ring, aria-invalid
 * state) so checkboxes share the same visual language as the other form
 * controls.
 */
import * as React from "react"

import { cn } from "@/lib/utils"

function Checkbox({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type="checkbox"
      data-slot="checkbox"
      className={cn(
        "size-4 shrink-0 cursor-pointer rounded border border-input bg-transparent accent-primary outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30",
        className
      )}
      {...props}
    />
  )
}

export { Checkbox }
