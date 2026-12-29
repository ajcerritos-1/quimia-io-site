/**
 * Configuración hub route — `/configuracion` (Story 2.1, change 2/6 — Phase 5;
 * extended by Stories 2.2, 2.3, 2.5, and 2.6). The admin-only landing page for
 * the five supporting catalogs plus the Study, Analyte, Package, and PDF
 * header surfaces. Gated by `requireCatalogAdmin()` at the page level, exactly
 * like `/usuarios` uses `requireAdmin()`: an unauthenticated visitor is
 * redirected to sign in, a non-admin gets a 404 (do not reveal the route to a
 * caller who isn't allowed to use it).
 *
 * The cards are driven by `CATALOGS` (the five catalog kinds) plus the separate
 * `STUDY`, `ANALYTE`, `PACKAGE`, and `PDF_HEADER` registry entries: one card
 * per registry entry, labeled with its Spanish `label` and showing its count.
 * Catalog counts come from `getCatalogStats()`; Study/Analyte/Package counts
 * from `countActiveStudies()`/`countActiveAnalytes()`/`countActivePackages()`;
 * the PDF header card shows 0 or 1 via `countPdfHeaders()` (whether the tenant
 * has configured its `PdfHeader`). A zero count renders the spec's literal "0
 * elementos"; each card links to its page via `catalogHref(slug)`,
 * `studyHref()`, `analyteHref()`, `packageHref()`, or `pdfHeaderHref()`.
 * Verify against the specs "Hub Page Lists All Five Catalog Kinds With Active
 * Counts" and the Study/Analyte/Package/PDF-header hub-card scenarios.
 *
 * UI pass (2026-12-27): shared `PageContainer`, icon + arrow affordances and
 * soft hover lift on the cards, matching the Inicio quick-access pattern. Server
 * logic and every user-facing string/route are unchanged.
 */
import "server-only";
import { Suspense } from "react";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Atom,
  BookOpenCheck,
  Droplets,
  FileText,
  FlaskConical,
  Microscope,
  Package as PackageIcon,
  TestTubes,
  Wrench,
} from "lucide-react";
import { UNRESOLVED_TENANT } from "@/middleware";
import { AppError } from "@/shared/http/errors";
import { requireCatalogAdmin } from "@/modules/catalog/server/require-catalog-admin";
import { getCatalogStats } from "@/modules/catalog/server/catalog-queries";
import { countActiveStudies } from "@/modules/catalog/server/study-queries";
import { countActiveAnalytes } from "@/modules/catalog/server/analyte-queries";
import { countActivePackages } from "@/modules/catalog/server/package-queries";
import { countPdfHeaders } from "@/modules/pdf-header/server/pdf-header-queries";
import {
  CATALOGS,
  catalogHref,
  type CatalogSlug,
} from "@/modules/catalog/registry";
import { STUDY, studyHref } from "@/modules/catalog/study-registry";
import { ANALYTE, analyteHref } from "@/modules/catalog/analyte-registry";
import { PACKAGE, packageHref } from "@/modules/catalog/package-registry";
import { PDF_HEADER, pdfHeaderHref } from "@/modules/pdf-header/pdf-header-registry";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { PageContainer } from "@/components/ui/page-container";
import { PageHeader } from "@/components/ui/page-header";
import { PageSkeleton } from "@/components/ui/page-skeleton";

interface HubData {
  stats: Record<CatalogSlug, number>;
  activeStudies: number;
  activeAnalytes: number;
  activePackages: number;
  pdfHeaders: number;
}

interface HubCard {
  key: string;
  label: string;
  href: string;
  count: number;
}

const CARD_ICONS: Record<string, LucideIcon> = {
  metodos: FlaskConical,
  tecnicas: Microscope,
  equipos: Wrench,
  recipientes: TestTubes,
  "tipos-de-muestra": Droplets,
  [STUDY.slug]: BookOpenCheck,
  [ANALYTE.slug]: Atom,
  [PACKAGE.slug]: PackageIcon,
  [PDF_HEADER.slug]: FileText,
};

/** Gate first, before the Suspense boundary, so non-admin access is a real
 *  HTTP 404 instead of a streamed 200 that later shows the not-found UI. */
async function authorizeHub() {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => ({ tenantId: actor.tenantId, role: actor.role }),
      { entity: "Catalog" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

async function loadHub(ctx: Awaited<ReturnType<typeof authorizeHub>>): Promise<HubData> {
  const [stats, activeStudies, activeAnalytes, activePackages, pdfHeaders] =
    await Promise.all([
      getCatalogStats(ctx),
      countActiveStudies(ctx),
      countActiveAnalytes(ctx),
      countActivePackages(ctx),
      countPdfHeaders(ctx),
    ]);
  return { stats, activeStudies, activeAnalytes, activePackages, pdfHeaders };
}

async function HubContent({
  ctx,
}: {
  ctx: Awaited<ReturnType<typeof authorizeHub>>;
}) {
  const { stats, activeStudies, activeAnalytes, activePackages, pdfHeaders } =
    await loadHub(ctx);
  const slugs = Object.keys(CATALOGS) as CatalogSlug[];

  const cards: HubCard[] = [
    ...slugs.map((slug) => ({
      key: slug,
      label: CATALOGS[slug].label,
      href: catalogHref(slug),
      count: stats[slug],
    })),
    {
      key: STUDY.slug,
      label: STUDY.label,
      href: studyHref(),
      count: activeStudies,
    },
    {
      key: ANALYTE.slug,
      label: ANALYTE.label,
      href: analyteHref(),
      count: activeAnalytes,
    },
    {
      key: PACKAGE.slug,
      label: PACKAGE.label,
      href: packageHref(),
      count: activePackages,
    },
    {
      key: PDF_HEADER.slug,
      label: PDF_HEADER.label,
      href: pdfHeaderHref(),
      count: pdfHeaders,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Administración"
        title="Configuración"
        description="Administra los catálogos que usa el laboratorio."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card, index) => {
          const Icon = CARD_ICONS[card.key] ?? BookOpenCheck;
          const countLabel =
            card.count === 0
              ? "0 elementos"
              : `${card.count} ${card.count === 1 ? "elemento" : "elementos"}`;
          return (
            <Link
              key={card.key}
              href={card.href}
              style={{ animationDelay: `${index * 50}ms` }}
              className="group animate-fade-up rounded-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:animate-none"
            >
              <Card className="h-full gap-0 py-5 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-brand-accent/50 group-hover:shadow-card motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
                <CardHeader className="flex flex-row items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <CardTitle>{card.label}</CardTitle>
                    <p className="text-sm text-brand-muted">{countLabel}</p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-accent-lt text-brand-accent-text ring-1 ring-brand-accent/20 ring-inset transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  >
                    <Icon className="size-[18px]" />
                  </span>
                </CardHeader>
                <div className="mt-4 px-6">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-accent-text">
                    Administrar
                    <ArrowRight
                      aria-hidden="true"
                      className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
                    />
                  </span>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </PageContainer>
  );
}

export default async function ConfiguracionPage() {
  const ctx = await authorizeHub();

  return (
    <Suspense
      fallback={<PageSkeleton label="Cargando configuración…" variant="grid" />}
    >
      <HubContent ctx={ctx} />
    </Suspense>
  );
}
