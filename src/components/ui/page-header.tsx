/**
 * PageHeader primitive (Epic 2 catalog pattern seed, 2026-09-06). Standard
 * admin-screen header: optional eyebrow, `h1` title + optional description on
 * the left, optional action cluster (primary buttons, dialogs) on the right.
 * Server-safe (no hooks) — pages pass client components (e.g.
 * `CreateUserDialog`) through `actions` as children. Every admin screen starts
 * with this.
 *
 * `title` is typed `string` (NOT `ReactNode`), deliberately: it renders
 * inside an `<h1>`, and a public primitive must not accept arbitrary nodes
 * there (invalid-nesting risk). Description/actions stay `ReactNode`.
 */
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export interface PageHeaderProps {
  title: string
  description?: ReactNode
  /** Optional small uppercase kicker shown above the title. */
  eyebrow?: string
  actions?: ReactNode
  className?: string
}

function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? (
          <p className="text-[11px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-heading text-2xl leading-tight font-bold tracking-tight text-brand-navy sm:text-[28px]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-brand-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

export { PageHeader }
