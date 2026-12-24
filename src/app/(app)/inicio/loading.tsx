/**
 * Route-level loading skeleton for `/inicio` (inside the persistent `(app)`
 * shell). Mirrors the PageHeader + hero + quick-access grid layout so the
 * transition after sign-in feels immediate instead of blank. Purely visual:
 * no data fetching, no business logic, and `sr-only` text announces loading.
 */
export default function InicioLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
    >
      <span className="sr-only">Cargando inicio…</span>

      <div className="space-y-3">
        <div className="h-3 w-14 animate-pulse rounded-full bg-brand-border motion-reduce:animate-none" />
        <div className="h-7 w-64 max-w-full animate-pulse rounded-md bg-brand-border/80 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-xl animate-pulse rounded-full bg-brand-border/60 motion-reduce:animate-none" />
      </div>

      <div className="h-44 animate-pulse rounded-xl border border-brand-border bg-brand-surface shadow-card motion-reduce:animate-none" />

      <div className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-5 w-36 animate-pulse rounded-md bg-brand-border/80 motion-reduce:animate-none" />
            <div className="h-3.5 w-48 animate-pulse rounded-full bg-brand-border/60 motion-reduce:animate-none" />
          </div>
          <div className="h-3 w-16 animate-pulse rounded-full bg-brand-border/60 motion-reduce:animate-none" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1].map((index) => (
            <div
              key={index}
              className="flex animate-pulse flex-col gap-5 rounded-lg border border-brand-border bg-brand-surface p-5 shadow-soft motion-reduce:animate-none sm:p-6"
            >
              <div className="size-11 rounded-md bg-brand-accent-lt" />
              <div className="space-y-2">
                <div className="h-4 w-32 rounded-full bg-brand-border/80" />
                <div className="h-3.5 w-full rounded-full bg-brand-border/60" />
                <div className="h-3.5 w-2/3 rounded-full bg-brand-border/60" />
              </div>
              <div className="h-4 w-28 rounded-full bg-brand-border/70" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
