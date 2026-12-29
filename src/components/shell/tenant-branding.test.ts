import { describe, expect, it } from "vitest";
import {
  DEFAULT_BRANDING,
  LITICC_BRANDING,
  TENANT_BRANDINGS,
  brandThemeStyle,
  brandingForSlug,
} from "./tenant-branding";

describe("tenant branding presets", () => {
  it("resolves the liticc slug (case-insensitive, trimmed) to the LÍTICC preset", () => {
    expect(brandingForSlug("liticc")).toBe(LITICC_BRANDING);
    expect(brandingForSlug("  LITICC  ")).toBe(LITICC_BRANDING);
    expect(TENANT_BRANDINGS.liticc).toBe(LITICC_BRANDING);
  });

  it("falls back to the default Quimia IO branding for unknown, empty, or missing slugs", () => {
    for (const slug of [null, undefined, "", "   ", "otro-lab", "liticc-2"]) {
      expect(brandingForSlug(slug), String(slug)).toBe(DEFAULT_BRANDING);
    }
  });

  it("exposes the LÍTICC identity assets and display copy", () => {
    expect(LITICC_BRANDING).toMatchObject({
      slug: "liticc",
      name: "LÍTICC",
      subtitle: "Laboratorio Clínico",
      fullName: "LÍTICC Laboratorio Clínico",
      logoSrc: "/branding/liticc/logo.png",
      logoLargeSrc: "/branding/liticc/logo-large.jpg",
      isCustom: true,
    });
    expect(LITICC_BRANDING.theme?.navy).toBe("#164887");
    expect(DEFAULT_BRANDING.isCustom).toBe(false);
    expect(DEFAULT_BRANDING.logoSrc).toBeNull();
  });

  it("brandThemeStyle is undefined for the default brand and overrides tokens for LÍTICC", () => {
    expect(brandThemeStyle(DEFAULT_BRANDING)).toBeUndefined();
    const style = brandThemeStyle(LITICC_BRANDING) as Record<string, string>;
    expect(style["--brand-navy"]).toBe("#164887");
    expect(style["--brand-navy-topbar"]).toBe("#123c73");
    expect(style["--brand-accent-lt"]).toBe("#e7f1fb");
    expect(style["--primary"]).toBe("#164887");
    expect(style["--ring"]).toBe("#1a5fa8");
    expect(style["--background"]).toBe("#f3f8fd");
  });
});
