import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-full border border-input bg-brand-surface px-3.5 py-1.5 text-base text-brand-text transition-[border-color,box-shadow,background-color] duration-200 outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-brand-muted/65 hover:border-brand-muted/55 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-brand-surface-sunken disabled:opacity-60 aria-invalid:border-brand-error aria-invalid:ring-3 aria-invalid:ring-brand-error/15 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
