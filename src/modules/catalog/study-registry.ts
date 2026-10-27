/**
 * Client-safe Study definition (Story 2.2, change 2/2). Deliberately separate
 * from `registry.ts`: Study has selects, booleans, a Decimal and an M2M link,
 * so it cannot ride the five-catalog `CatalogFieldDef` (text|date) engine.
 * Zero imports keeps it safe in a "use client" bundle and in plain unit tests.
 */
export type StudySlug = "estudios";

export interface StudyKindDef {
  slug: StudySlug;
  label: "Estudios";
  entity: "Study";
  actionPrefix: "STUDY";
  href: "/configuracion/estudios";
}

export const STUDY: StudyKindDef = {
  slug: "estudios",
  label: "Estudios",
  entity: "Study",
  actionPrefix: "STUDY",
  href: "/configuracion/estudios",
};

export const studyHref = () => "/configuracion/estudios" as const;
