import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Pill-shaped, light-first buttons (DESIGN.md "Shapes": interactive controls
// take the pill radius; containers take the card radius scale). Primary CTA is
// navy with white copy for a sober minimal look; the brand cyan stays reserved
// for focus/accent details via the shared ring tokens.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-all duration-200 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-soft hover:bg-brand-navy-topbar",
        outline:
          "border-border bg-brand-surface text-brand-navy shadow-soft hover:border-brand-accent/60 hover:bg-brand-surface-sunken aria-expanded:bg-brand-surface-sunken",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-brand-accent/20 aria-expanded:bg-brand-accent/20",
        ghost:
          "text-brand-muted hover:bg-brand-surface-sunken hover:text-brand-navy aria-expanded:bg-brand-surface-sunken aria-expanded:text-brand-navy",
        destructive:
          "bg-destructive text-white shadow-soft hover:bg-destructive/90 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        link: "rounded-md text-brand-accent-text underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-10 gap-2 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-7 gap-1 px-2.5 text-xs",
        sm: "h-8 gap-1.5 px-3 text-[0.8rem]",
        lg: "h-11 gap-2 px-5 text-sm",
        icon: "size-10",
        "icon-xs": "size-7",
        "icon-sm": "size-8",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
