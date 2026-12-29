/**
 * Client-safe Package definition (Story 2.5, slice 2/2). Deliberately separate
 * from `registry.ts`: Package has a multi-select M2M (studies), a Decimal and
 * integers, so it cannot ride the five-catalog `CatalogFieldDef` engine.
 * Zero imports keeps it safe in a "use client" bundle and in plain unit tests.
 */
export type PackageSlug = "paquetes";

export interface PackageKindDef {
  slug: PackageSlug;
  label: "Paquetes";
  entity: "Package";
  actionPrefix: "PACKAGE";
  href: "/configuracion/paquetes";
}

export const PACKAGE: PackageKindDef = {
  slug: "paquetes",
  label: "Paquetes",
  entity: "Package",
  actionPrefix: "PACKAGE",
  href: "/configuracion/paquetes",
};

export const packageHref = () => "/configuracion/paquetes" as const;
