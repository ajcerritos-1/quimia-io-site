/**
 * Pure, client-safe logo validation for the results PDF header (Story 2.6,
 * slice 2/2). The logo must be a PNG, JPEG, or WebP image of at most 512 KB,
 * identified server-side from its magic bytes (never trusting the declared
 * MIME type or file extension). SVG is deliberately not accepted: it can carry
 * script and is unnecessary for a print logo.
 */
export const PDF_HEADER_LOGO_MAX_BYTES = 512 * 1024;
export const PDF_HEADER_LOGO_ACCEPT = "image/png,image/jpeg,image/webp";
export const PDF_HEADER_LOGO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export type PdfHeaderLogoMimeType = (typeof PDF_HEADER_LOGO_TYPES)[number];

export const LOGO_INVALID_MESSAGE =
  "El logo debe ser una imagen PNG, JPG o WebP válida.";
export const LOGO_TOO_LARGE_MESSAGE = "El logo no debe exceder 512 KB.";

function startsWith(
  bytes: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function ascii(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
const RIFF_SIGNATURE = ascii("RIFF");
const WEBP_SIGNATURE = ascii("WEBP");

/** Detects the image MIME type from magic bytes, or null when unrecognized. */
export function sniffLogoMimeType(
  bytes: Uint8Array,
): PdfHeaderLogoMimeType | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return "image/png";
  if (startsWith(bytes, JPEG_SIGNATURE)) return "image/jpeg";
  if (
    startsWith(bytes, RIFF_SIGNATURE, 0) &&
    startsWith(bytes, WEBP_SIGNATURE, 8)
  ) {
    return "image/webp";
  }
  return null;
}

export type LogoValidationResult =
  | { ok: true; mimeType: PdfHeaderLogoMimeType }
  | { ok: false; message: string };

/** Validates size first, then magic bytes; returns detected MIME or a Spanish error. */
export function validateLogoBytes(bytes: Uint8Array): LogoValidationResult {
  if (bytes.length === 0) {
    return { ok: false, message: LOGO_INVALID_MESSAGE };
  }
  if (bytes.length > PDF_HEADER_LOGO_MAX_BYTES) {
    return { ok: false, message: LOGO_TOO_LARGE_MESSAGE };
  }
  const mimeType = sniffLogoMimeType(bytes);
  if (!mimeType) {
    return { ok: false, message: LOGO_INVALID_MESSAGE };
  }
  return { ok: true, mimeType };
}
