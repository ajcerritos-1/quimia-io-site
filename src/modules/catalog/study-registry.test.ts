import { describe, expect, it } from "vitest";
import { CATALOGS } from "./registry";
import { STUDY, studyHref } from "./study-registry";

describe("STUDY registry (Story 2.2, Phase 1 — separate from the five catalogs)", () => {
  it("exposes the locked Study definition", () => {
    expect(STUDY).toEqual({
      slug: "estudios",
      label: "Estudios",
      entity: "Study",
      actionPrefix: "STUDY",
      href: "/configuracion/estudios",
    });
  });

  it("builds the Study href", () => {
    expect(studyHref()).toBe("/configuracion/estudios");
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
