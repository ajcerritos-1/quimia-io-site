import { describe, expect, it } from "vitest";
import { CATALOGS } from "../catalog/registry";
import { PDF_HEADER, pdfHeaderHref } from "./pdf-header-registry";

describe("PDF_HEADER registry (Story 2.6 — separate from the five catalogs)", () => {
  it("exposes the locked PDF header definition", () => {
    expect(PDF_HEADER).toEqual({
      slug: "plantilla-pdf",
      label: "Plantilla PDF",
      entity: "PdfHeader",
      actionPrefix: "PDF_HEADER",
      href: "/configuracion/plantilla-pdf",
    });
  });

  it("builds the PDF header href", () => {
    expect(pdfHeaderHref()).toBe("/configuracion/plantilla-pdf");
  });

  it("leaves CATALOGS at exactly the five catalog slugs", () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([
      "equipos",
      "metodos",
      "recipientes",
      "tecnicas",
      "tipos-de-muestra",
    ]);
  });
});
