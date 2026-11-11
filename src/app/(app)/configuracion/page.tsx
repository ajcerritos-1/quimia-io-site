/**
 * Configuración hub route — `/configuracion` (Story 2.1, change 2/6 — Phase 5;
 * extended by Story 2.2, change 2/2 — Unit 6). The admin-only landing page for
 * the five supporting catalogs plus the Study surface. Gated by
 * `requireCatalogAdmin()` at the page level, exactly like `/usuarios` uses
 * `requireAdmin()`: an unauthenticated visitor is redirected to sign in, a
 * non-admin gets a 404 (do not reveal the route to a caller who isn't allowed
 * to use it).
 *
 * The cards are driven by `CATALOGS` (the five catalog kinds) plus the separate
 * `STUDY` registry entry: one card per registry entry, labeled with its Spanish
 * `label` and showing its active-row count. Catalog counts come from
 * `getCatalogStats()`; the Study count comes from `countActiveStudies()`. A zero
 * active count renders the spec's literal "0 elementos"; each card links to its
 * page via `catalogHref(slug)` or `studyHref()`. Verify against the spec
 * "Hub Page Lists All Five Catalog Kinds With Active Counts" and
 * "Hub Shows The Active Study Count" scenarios.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { UNRESOLVED_TENANT } from "@/middleware";
import { AppError } from "@/shared/http/errors";
import { requireCatalogAdmin } from "@/modules/catalog/server/require-catalog-admin";
import { getCatalogStats } from "@/modules/catalog/server/catalog-queries";
import { countActiveStudies } from "@/modules/catalog/server/study-queries";
import {
  CATALOGS,
  catalogHref,
  type CatalogSlug,
} from "@/modules/catalog/registry";
import { STUDY, studyHref } from "@/modules/catalog/study-registry";
import { PageHeader } from "@/components/ui/page-header";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface HubData {
  stats: Record<CatalogSlug, number>;
  activeStudies: number;
}

interface HubCard {
  key: string;
  label: string;
  href: string;
  count: number;
}

async function loadHub(): Promise<HubData> {
  const requestHeaders = await headers();
  const tenantId = requestHeaders.get("x-tenant-id");
  if (!tenantId || tenantId === UNRESOLVED_TENANT) notFound();
  const requestId = requestHeaders.get("x-request-id") ?? randomUUID();

  try {
    return await requireCatalogAdmin(
      { headers: requestHeaders, tenantId, requestId },
      async (actor) => {
        const ctx = { tenantId: actor.tenantId, role: actor.role };
        const [stats, activeStudies] = await Promise.all([
          getCatalogStats(ctx),
          countActiveStudies(ctx),
        ]);
        return { stats, activeStudies };
      },
      { entity: "Catalog" },
    );
  } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/sign-in");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
}

export default async function ConfiguracionPage() {
  const { stats, activeStudies } = await loadHub();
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
  ];

  return (
    <div className="flex flex-1 flex-col gap-8 p-8">
      <PageHeader
        title="Configuración"
        description="Administra los catálogos que usa el laboratorio."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const countLabel =
            card.count === 0
              ? "0 elementos"
              : `${card.count} ${card.count === 1 ? "elemento" : "elementos"}`;
          return (
            <Link
              key={card.key}
              href={card.href}
              className="rounded-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardHeader>
                  <CardTitle>{card.label}</CardTitle>
                  <CardDescription>{countLabel}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
