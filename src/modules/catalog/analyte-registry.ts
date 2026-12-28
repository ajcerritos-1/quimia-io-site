/**
 * Client-safe Analyte definition (Story 2.3, change 2/2). Deliberately
 * separate from `registry.ts` (mirrors `study-registry.ts`): Analyte has a
 * result-type enum, integer decimals, optional text fields and a conditional
 * formula, so it cannot ride the five-catalog `CatalogFieldDef` (text|date)
 * engine. Zero imports keeps it safe in a "use client" bundle and in plain
 * unit tests.
 */
export type AnalyteSlug = "analitos";

export interface AnalyteKindDef {
  slug: AnalyteSlug;
  label: "Analitos";
  entity: "Analyte";
  actionPrefix: "ANALYTE";
  href: "/configuracion/analitos";
}

export const ANALYTE: AnalyteKindDef = {
  slug: "analitos",
  label: "Analitos",
  entity: "Analyte",
  actionPrefix: "ANALYTE",
  href: "/configuracion/analitos",
};

export const analyteHref = () => "/configuracion/analitos" as const;
