/**
 * Public landing page, served at `/` for ANY host — the bare root domain,
 * an unknown subdomain, any tenant's subdomain, with or without a session.
 * It is public BY CHOICE: it never calls `resolveActor()` and never reads
 * tenant context, so it renders unconditionally — the tenant model itself
 * is untouched (the workspace stays protected and tenant-scoped at
 * `/inicio`, inside the `(app)` shell, which still resolves the actor).
 *
 * Redesigned (2026-12-27) to match the light minimalist design system of the
 * sign-in and workspace screens: client palette tokens, dot-grid + soft glow
 * backdrop, the "Quimia IO" wordmark as the page's single `h1`, a value
 * proposition with three platform pillars, and a single sign-in CTA (a
 * single link keeps `app-shell.spec.ts`'s `/iniciar sesión/i` locator
 * unambiguous). A purely decorative workspace preview sits on the right on
 * desktop. Professional Spanish voice (UX-DR22/NFR-9). Static — no images,
 * no client JS, no data access beyond the sign-in URL env.
 */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  ArrowUpRight,
  FileText,
  Settings2,
  ShieldCheck,
  Users,
  UsersRound,
} from "lucide-react";
import { APP_NAME } from "@/components/shell/brand";
import { BrandLogo } from "@/components/shell/brand-logo";
import { brandThemeStyle } from "@/components/shell/tenant-branding";
import { getTenantBranding } from "@/components/shell/tenant-branding-server";
import { env } from "@/shared/config/env";

/**
 * Sign-in target for the landing CTA. Falls back to the relative `/sign-in`,
 * which is correct for local dev and the e2e suite (tenant subdomains like
 * `{slug}.localhost:3100` resolve the tenant fine). On a deployed preview or
 * production, set `SIGN_IN_URL` to the client's tenant host — e.g.
 * `https://liticc.dev.quimiaio.com/sign-in` — because the bare-root
 * `/sign-in` can never complete a sign-in (no tenant slug on the apex host).
 */
const SIGN_IN_HREF = env.SIGN_IN_URL ?? "/sign-in";

interface Pillar {
  icon: LucideIcon;
  title: string;
  description: string;
}

const PILLARS: Pillar[] = [
  {
    icon: ShieldCheck,
    title: "Datos aislados por laboratorio",
    description: "Cada laboratorio opera solo sobre su propia información.",
  },
  {
    icon: Users,
    title: "Roles y permisos claros",
    description: "Accesos por responsabilidad para todo el equipo.",
  },
  {
    icon: FileText,
    title: "Trazabilidad y auditoría",
    description: "Registro de las operaciones sensibles.",
  },
];

export default async function LandingPage() {
  const branding = await getTenantBranding();

  return (
    <div
      className="relative flex min-h-dvh flex-1 flex-col overflow-hidden bg-background"
      data-tenant-brand={branding.slug ?? "default"}
      style={brandThemeStyle(branding)}
    >
      {/* Backdrop: dot grid + two soft brand glows (decorative only). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(13, 27, 54, 0.08) 1px, transparent 0)",
          backgroundSize: "26px 26px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -left-32 size-[28rem] rounded-full bg-brand-accent/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 -right-40 size-[30rem] rounded-full bg-brand-navy/5 blur-3xl"
      />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-6 sm:px-6 lg:px-8">
        <BrandLogo size="md" branding={branding} />
        <span className="hidden items-center gap-2 rounded-full border border-brand-border bg-brand-surface/80 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.06em] text-brand-muted uppercase backdrop-blur sm:inline-flex">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-brand-accent"
          />
          Plataforma para laboratorios clínicos
        </span>
      </header>

      <main className="relative mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 pt-6 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14 lg:px-8 lg:pt-10 lg:pb-24">
        <section className="flex animate-fade-up flex-col items-start gap-6">
          <p className="text-[11px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
            {branding.isCustom
              ? branding.fullName
              : "Gestión multi-tenant para clínicas y laboratorios"}
          </p>

          <h1 className="max-w-xl font-heading text-3xl leading-[1.1] font-bold tracking-tight text-brand-navy sm:text-4xl lg:text-[2.6rem]">
            <span className="sr-only">{branding.fullName} — </span>
            El sistema de laboratorio que sí funciona.
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-brand-muted">
            Un solo lugar para la operación diaria de tu laboratorio: usuarios,
            catálogos y trazabilidad con una interfaz clara y sin ruido.
          </p>

          <Link
            href={SIGN_IN_HREF}
            className="group mt-1 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-navy px-6 text-sm font-semibold text-white shadow-soft outline-none transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-navy-topbar hover:shadow-card focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            Iniciar sesión
            <ArrowRight
              aria-hidden="true"
              className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </Link>

          <ul className="mt-4 grid w-full gap-6 border-t border-brand-border/80 pt-8 sm:grid-cols-3 sm:gap-5">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <li key={pillar.title} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-brand-navy">
                      {pillar.title}
                    </span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-brand-muted">
                      {pillar.description}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Brand showcase (tenant hosts) + decorative workspace preview — desktop only. */}
        <div className="relative hidden lg:block">
          {branding.isCustom && branding.logoLargeSrc ? (
            <div className="mb-6 flex flex-col items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={branding.logoLargeSrc}
                alt={`Logotipo de ${branding.fullName}`}
                data-testid="brand-hero-logo"
                className="size-44 rounded-3xl object-cover shadow-lift ring-1 ring-brand-border"
              />
              <p className="font-heading text-sm font-bold tracking-tight text-brand-navy">
                {branding.fullName}
              </p>
            </div>
          ) : null}

          <div aria-hidden="true" className="relative">
          <div className="absolute inset-6 -z-10 rounded-[2rem] bg-brand-accent/12 blur-2xl" />

          <div className="relative animate-fade-up rounded-2xl border border-brand-border bg-brand-surface p-3 shadow-lift">
            <div className="rounded-xl border border-brand-border/80 bg-brand-surface-sunken/70">
              <div className="flex items-center justify-between border-b border-brand-border/70 px-5 py-3.5">
                <div className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-brand-border" />
                  <span className="size-2.5 rounded-full bg-brand-border" />
                  <span className="size-2.5 rounded-full bg-brand-accent/60" />
                </div>
                <span className="rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 text-[10px] font-semibold tracking-[0.06em] text-brand-muted uppercase">
                  Inicio
                </span>
              </div>

              <div className="space-y-4 p-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
                      Tu espacio de trabajo
                    </p>
                    <p className="mt-1 font-heading text-lg font-bold tracking-tight text-brand-navy">
                      Todo listo para tu jornada.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-3 py-1.5 text-[10px] font-semibold text-brand-muted">
                    <span className="size-1.5 rounded-full bg-brand-ok" />
                    Sesión activa
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-brand-border bg-brand-surface p-4 shadow-soft">
                    <span className="inline-flex size-9 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
                      <UsersRound className="size-4" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-brand-navy">
                      Usuarios y Roles
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                      Altas, roles y accesos del equipo.
                    </p>
                    <p className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-text">
                      Ir a Usuarios y Roles
                      <ArrowRight className="size-3.5" />
                    </p>
                  </div>
                  <div className="rounded-xl border border-brand-border bg-brand-surface p-4 shadow-soft">
                    <span className="inline-flex size-9 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
                      <Settings2 className="size-4" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-brand-navy">
                      Configuración
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                      Catálogos y estudios del laboratorio.
                    </p>
                    <p className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-accent-text">
                      Ir a Configuración
                      <ArrowRight className="size-3.5" />
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="absolute -right-4 -bottom-5 flex items-center gap-3 rounded-xl border border-brand-border bg-brand-surface px-4 py-3 shadow-card">
            <span className="inline-flex size-9 items-center justify-center rounded-full bg-brand-ok/10 text-brand-ok-text ring-1 ring-brand-ok/25 ring-inset">
              <ShieldCheck className="size-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-brand-navy">
                Acceso seguro y auditable
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-brand-muted">
                Trazabilidad en cada operación
                <ArrowUpRight className="size-3" />
              </p>
            </div>
          </div>
          </div>
        </div>
      </main>

      <footer className="relative border-t border-brand-border/70 bg-brand-surface/60 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-brand-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>
            {branding.isCustom
              ? `${branding.fullName} · Gestión para laboratorios clínicos.`
              : `${APP_NAME} · Gestión multi-tenant para clínicas y laboratorios.`}
          </p>
          <p>Acceso exclusivo para personal autorizado.</p>
        </div>
      </footer>
    </div>
  );
}
