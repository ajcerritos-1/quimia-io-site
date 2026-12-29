import { describe, expect, it } from "vitest";
import {
  PDF_HEADER_LOGO_MAX_BYTES,
  LOGO_INVALID_MESSAGE,
  LOGO_TOO_LARGE_MESSAGE,
  sniffLogoMimeType,
  validateLogoBytes,
} from "./pdf-header-logo";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 1,
]);

describe("pdf-header-logo (Story 2.6)", () => {
  it("exposes the 512 KB cap", () => {
    expect(PDF_HEADER_LOGO_MAX_BYTES).toBe(512 * 1024);
  });

  it("sniffs PNG, JPEG, and WebP by magic bytes", () => {
    expect(sniffLogoMimeType(PNG)).toBe("image/png");
    expect(sniffLogoMimeType(JPEG)).toBe("image/jpeg");
    expect(sniffLogoMimeType(WEBP)).toBe("image/webp");
  });

  it("returns null for unknown, text, or truncated signatures", () => {
    expect(sniffLogoMimeType(new Uint8Array())).toBeNull();
    expect(sniffLogoMimeType(new TextEncoder().encode("not an image"))).toBeNull();
    expect(sniffLogoMimeType(PNG.slice(0, 7))).toBeNull();
    expect(sniffLogoMimeType(WEBP.slice(0, 11))).toBeNull();
    expect(
      sniffLogoMimeType(
        new TextEncoder().encode("RIFF1234WAVE"),
      ),
    ).toBeNull();
  });

  it("validates good bytes and returns the detected MIME type", () => {
    for (const [bytes, mime] of [
      [PNG, "image/png"],
      [JPEG, "image/jpeg"],
      [WEBP, "image/webp"],
    ] as const) {
      expect(validateLogoBytes(bytes)).toEqual({ ok: true, mimeType: mime });
    }
  });

  it("rejects empty bytes", () => {
    expect(validateLogoBytes(new Uint8Array())).toEqual({
      ok: false,
      message: LOGO_INVALID_MESSAGE,
    });
  });

  it("rejects non-image bytes with the Spanish invalid message", () => {
    expect(
      validateLogoBytes(new TextEncoder().encode("<svg></svg>")),
    ).toEqual({ ok: false, message: LOGO_INVALID_MESSAGE });
  });

  it("accepts exactly the max size and rejects one byte over", () => {
    const atMax = new Uint8Array(PDF_HEADER_LOGO_MAX_BYTES);
    atMax.set(PNG);
    expect(validateLogoBytes(atMax)).toEqual({
      ok: true,
      mimeType: "image/png",
    });

    const over = new Uint8Array(PDF_HEADER_LOGO_MAX_BYTES + 1);
    over.set(PNG);
    expect(validateLogoBytes(over)).toEqual({
      ok: false,
      message: LOGO_TOO_LARGE_MESSAGE,
    });
  });
});
