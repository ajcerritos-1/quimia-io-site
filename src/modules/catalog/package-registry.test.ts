import { describe, expect, it } from "vitest";
import { CATALOGS } from "./registry";
import { PACKAGE, packageHref } from "./package-registry";

describe("PACKAGE registry (Story 2.5 — separate from the five catalogs)", () => {
  it("exposes the locked Package definition", () => {
    expect(PACKAGE).toEqual({
      slug: "paquetes",
      label: "Paquetes",
      entity: "Package",
      actionPrefix: "PACKAGE",
      href: "/configuracion/paquetes",
    });
  });

  it("builds the Package href", () => {
    expect(packageHref()).toBe("/configuracion/paquetes");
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
