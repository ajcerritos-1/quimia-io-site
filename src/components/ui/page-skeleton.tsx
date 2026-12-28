/**
 * Shared loading skeleton for the authenticated admin screens (Usuarios,
 * Configuración hub, per-catalog pages and Estudios). Purely visual — no data
 * fetching and no business logic; it mirrors the PageHeader + content layout
 * so route transitions feel immediate. `sr-only` + `aria-live` announce the
 * loading state to assistive tech, and motion is disabled under
 * `prefers-reduced-motion` (global rule + `motion-reduce:animate-none`).
 */
import { PageContainer } from "./page-container";
import { cn } from "@/lib/utils";

export interface PageSkeletonProps {
  /** Human-readable loading announcement (Spanish). */
  label: string;
  /** `grid` mirrors the Configuración hub card grid; `table` mirrors a Card
   *  with a table/list inside. */
  variant?: "grid" | "table";
}

const cardGrid = [0, 1, 2, 3, 4, 5];

function PageSkeleton({ label, variant = "table" }: PageSkeletonProps) {
  return (
    <PageContainer aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>

      <div className="space-y-3">
        <div className="h-3 w-14 animate-pulse rounded-full bg-brand-border motion-reduce:animate-none" />
        <div className="h-7 w-56 max-w-full animate-pulse rounded-md bg-brand-border/80 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-lg animate-pulse rounded-full bg-brand-border/60 motion-reduce:animate-none" />
      </div>

      {variant === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cardGrid.map((index) => (
            <div
              key={index}
              className="flex animate-pulse flex-col gap-4 rounded-lg border border-brand-border bg-brand-surface p-5 shadow-soft motion-reduce:animate-none"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="h-4 w-28 rounded-full bg-brand-border/80" />
                  <div className="h-3.5 w-20 rounded-full bg-brand-border/60" />
                </div>
                <div className="size-10 rounded-full bg-brand-accent-lt" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex animate-pulse flex-col rounded-lg border border-brand-border bg-brand-surface shadow-card motion-reduce:animate-none">
          <div className="space-y-2 border-b border-brand-border/70 px-6 py-5">
            <div className="h-4 w-40 rounded-full bg-brand-border/80" />
            <div className="h-3.5 w-56 rounded-full bg-brand-border/60" />
          </div>
          <div className="divide-y divide-brand-border/70">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="flex items-center justify-between gap-6 px-6 py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <div className="size-9 shrink-0 rounded-full bg-brand-surface-sunken" />
                  <div className={cn("h-3.5 rounded-full bg-brand-border/70", index % 2 === 0 ? "w-2/5" : "w-1/3")} />
                </div>
                <div className="h-6 w-20 shrink-0 rounded-full bg-brand-surface-sunken" />
              </div>
            ))}
          </div>
        </div>
      )}
    </PageContainer>
  );
}

export { PageSkeleton };
