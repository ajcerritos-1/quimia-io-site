/**
 * Client-safe PDF header definition (Story 2.6, slice 2/2). Deliberately
 * separate from `catalog/registry.ts` (mirrors Study/Analyte/Package): the PDF
 * header is a single configuration surface, not a catalog kind, so it cannot
 * ride the five-catalog `CatalogFieldDef` engine. Zero imports keeps it safe in
 * a "use client" bundle and in plain unit tests.
 */
export type PdfHeaderSlug = "plantilla-pdf";

export interface PdfHeaderKindDef {
  slug: PdfHeaderSlug;
  label: "Plantilla PDF";
  entity: "PdfHeader";
  actionPrefix: "PDF_HEADER";
  href: "/configuracion/plantilla-pdf";
}

export const PDF_HEADER: PdfHeaderKindDef = {
  slug: "plantilla-pdf",
  label: "Plantilla PDF",
  entity: "PdfHeader",
  actionPrefix: "PDF_HEADER",
  href: "/configuracion/plantilla-pdf",
};

export const pdfHeaderHref = () => "/configuracion/plantilla-pdf" as const;
