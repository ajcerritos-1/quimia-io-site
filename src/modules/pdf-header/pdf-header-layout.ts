/**
 * Shared results-PDF header layout contract (Story 2.6, slice 2/2 — FR-11).
 * Pure and client-safe (zero imports): the admin preview (`PdfHeaderPreview`)
 * renders from these exact tokens + `buildPdfHeaderViewModel`, and Epic 7's
 * results PDF template MUST consume the same constants/view-model so what the
 * admin previews matches what the final PDF prints ("exactly as it will
 * render"). The width is A4 at 96 dpi (210 mm ≈ 794 px) with print margins.
 */
export const PDF_HEADER_LAYOUT = {
  pageWidthPx: 794,
  pagePaddingPx: 48,
  columnGapPx: 24,
  logoHeightPx: 72,
  logoMaxWidthPx: 200,
  labNameFontSizePx: 22,
  bodyFontSizePx: 12,
  captionFontSizePx: 11,
  lineHeight: 1.35,
  fontFamily: "Arial, Helvetica, sans-serif",
  navy: "#0D1B36",
  accent: "#00C4E0",
  text: "#0F172A",
  muted: "#64748B",
  divider: "#E2E8F0",
  paper: "#FFFFFF",
} as const;

export const PDF_HEADER_LAB_NAME_PLACEHOLDER = "Nombre del laboratorio";

export interface PdfHeaderViewData {
  labName: string;
  address: string | null;
  phone: string | null;
  legalCaptions: string | null;
  responsibleName: string | null;
  responsibleLicense: string | null;
  hasLogo: boolean;
}

export interface PdfHeaderViewModel {
  labName: string;
  addressLines: string[];
  phone: string | null;
  legalCaptionLines: string[];
  responsibleName: string | null;
  responsibleLicense: string | null;
  hasLogo: boolean;
}

/** Splits a multiline text field into trimmed non-empty lines. */
export function splitLines(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** Normalizes stored/edited header data into the exact render model. */
export function buildPdfHeaderViewModel(data: PdfHeaderViewData): PdfHeaderViewModel {
  return {
    labName: data.labName.trim(),
    addressLines: splitLines(data.address),
    phone: data.phone?.trim() || null,
    legalCaptionLines: splitLines(data.legalCaptions),
    responsibleName: data.responsibleName?.trim() || null,
    responsibleLicense: data.responsibleLicense?.trim() || null,
    hasLogo: data.hasLogo,
  };
}
