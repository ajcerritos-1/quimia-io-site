import { describe, expect, it } from "vitest";
import { CATALOGS } from "./registry";
import { ANALYTE, analyteHref } from "./analyte-registry";

describe("ANALYTE registry (Story 2.3, separate from the five catalogs)", () => {
  it("exposes the locked Analyte definition", () => {
    expect(ANALYTE).toEqual({
      slug: "analitos",
      label: "Analitos",
      entity: "Analyte",
      actionPrefix: "ANALYTE",
      href: "/configuracion/analitos",
    });
  });

  it("builds the Analyte href", () => {
    expect(analyteHref()).toBe("/configuracion/analitos");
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
