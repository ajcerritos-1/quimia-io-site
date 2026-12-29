/**
 * Sign-in route (Phase 6.6) — UI redesign, no logic change.
 *
 * Desktop: a two-panel composition — a light brand panel on the left (client
 * palette from DESIGN.md, minimal dot grid + soft cyan/navy glows) and the
 * white sign-in card on the right. Mobile: a single centered column with the
 * wordmark above the card. The form itself owns all auth behavior; this page
 * remains a pure server component with no data dependencies.
 */
import type { LucideIcon } from "lucide-react";
import { FileText, ShieldCheck, Users } from "lucide-react";
import { BrandLogo } from "@/components/shell/brand-logo";
import { brandThemeStyle } from "@/components/shell/tenant-branding";
import { getTenantBranding } from "@/components/shell/tenant-branding-server";
import { SignInForm } from "@/modules/auth/ui/sign-in-form";

interface Highlight {
  icon: LucideIcon;
  title: string;
  description: string;
}

const HIGHLIGHTS: Highlight[] = [
  {
    icon: ShieldCheck,
    title: "Datos aislados por laboratorio",
    description:
      "Cada espacio de trabajo opera únicamente sobre su propia información.",
  },
  {
    icon: Users,
    title: "Roles y permisos claros",
    description:
      "Accesos definidos por responsabilidad para todo el equipo del laboratorio.",
  },
  {
    icon: FileText,
    title: "Trazabilidad y auditoría",
    description:
      "Registro de las operaciones sensibles de tu organización.",
  },
];

export default async function SignInPage() {
  const branding = await getTenantBranding();

  return (
    <div
      className="relative flex min-h-dvh flex-1 bg-background"
      data-tenant-brand={branding.slug ?? "default"}
      style={brandThemeStyle(branding)}
    >
      {/* Brand panel — desktop/wide tablet only */}
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden border-r border-brand-border bg-brand-surface-sunken p-10 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(13, 27, 54, 0.09) 1px, transparent 0)",
            backgroundSize: "24px 24px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-brand-accent/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-brand-navy/6 blur-3xl"
        />

        <div className="relative">
          <BrandLogo size={branding.isCustom ? "lg" : "md"} branding={branding} />
        </div>

        <div className="relative max-w-md animate-fade-up">
          <p className="text-[11px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
            {branding.isCustom
              ? branding.fullName
              : "Plataforma para laboratorios clínicos"}
          </p>
          <h2 className="mt-3 font-heading text-3xl leading-tight font-bold tracking-tight text-brand-navy xl:text-4xl">
            El sistema de laboratorio que sí funciona.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-brand-muted">
            Un solo lugar para la operación diaria de tu laboratorio: usuarios,
            catálogos y trazabilidad con una interfaz clara y sin ruido.
          </p>

          <ul className="mt-9 space-y-5">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3.5">
                  <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-brand-navy">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-brand-muted">
                      {item.description}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative text-xs text-brand-muted/80">
          {branding.isCustom
            ? `${branding.fullName} · Plataforma para laboratorios clínicos.`
            : "Quimia IO · Gestión multi-tenant para clínicas y laboratorios."}
        </p>
      </aside>

      {/* Sign-in column */}
      <main className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-brand-accent/8 to-transparent"
        />

        <div className="relative w-full max-w-md animate-fade-up">
          <div className="mb-7 flex justify-center lg:hidden">
            <BrandLogo
              size={branding.isCustom ? "lg" : "md"}
              branding={branding}
            />
          </div>

          <div className="rounded-xl border border-brand-border bg-brand-surface p-6 shadow-card sm:p-8">
            <div className="mb-7 space-y-1.5">
              <p className="text-[11px] font-bold tracking-[0.09em] text-brand-accent-text uppercase">
                Acceso seguro
              </p>
              <h1 className="font-heading text-2xl leading-tight font-bold tracking-tight text-brand-navy">
                Iniciar sesión
              </h1>
              <p className="text-sm leading-relaxed text-brand-muted">
                Ingresa con tu correo o nickname y tu contraseña para continuar.
              </p>
            </div>

            <SignInForm />
          </div>

          <p className="mt-6 text-center text-xs leading-relaxed text-brand-muted">
            Acceso exclusivo para personal autorizado del laboratorio.
          </p>
        </div>
      </main>
    </div>
  );
}
