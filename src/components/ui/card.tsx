/**
 * Card container primitive (Epic 2 catalog pattern seed, 2026-09-06).
 * Light surface card built on the repo's brand tokens (`bg-card`/`border-border`,
 * 16px `rounded-lg` per the DESIGN.md card scale, and the barely-there
 * `shadow-card` token). First consumer was `/usuarios`; Epic 2 catalog screens,
 * the Configuración hub and Inicio reuse it.
 *
 * Note: `CardTitle` renders an `<h2>` — a card is a section landmark in the
 * Epic 2 catalog pattern, so its title is a real heading (a11y). The page keeps
 * its `h1` in `PageHeader`; e2e locators scope headings with `level` (e.g.
 * `{ name: /usuarios/i, level: 1 }`) so the card's h2 never collides with the
 * page title.
 */
import * as React from "react"

import { cn } from "@/lib/utils"

function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-5 rounded-lg border border-brand-border bg-card py-5 text-card-foreground shadow-card transition-shadow duration-200",
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex flex-col gap-1.5 px-6", className)}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="card-title"
      className={cn(
        "font-heading text-base leading-snug font-bold tracking-tight text-brand-navy",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn("text-sm leading-relaxed text-brand-muted", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-6", className)}
      {...props}
    />
  )
}

export { Card, CardHeader, CardTitle, CardDescription, CardContent }
