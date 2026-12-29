import { describe, expect, it } from "vitest";
import {
  PDF_HEADER_LAYOUT,
  PDF_HEADER_LAB_NAME_PLACEHOLDER,
  buildPdfHeaderViewModel,
  splitLines,
} from "./pdf-header-layout";

describe("pdf-header-layout (Story 2.6)", () => {
  it("exposes the locked A4-preview layout constants", () => {
    expect(PDF_HEADER_LAYOUT.pageWidthPx).toBe(794);
    expect(PDF_HEADER_LAYOUT.pagePaddingPx).toBe(48);
    expect(PDF_HEADER_LAYOUT.logoHeightPx).toBe(72);
    expect(PDF_HEADER_LAYOUT.logoMaxWidthPx).toBe(200);
    expect(PDF_HEADER_LAYOUT.navy).toBe("#0D1B36");
    expect(PDF_HEADER_LAYOUT.paper).toBe("#FFFFFF");
    expect(PDF_HEADER_LAB_NAME_PLACEHOLDER).toBe("Nombre del laboratorio");
  });

  it("splitLines splits on LF/CRLF, trims each line, and drops blanks", () => {
    expect(splitLines("Av. Reforma 123\r\n\r\n  CDMX  \n")).toEqual([
      "Av. Reforma 123",
      "CDMX",
    ]);
    expect(splitLines("")).toEqual([]);
    expect(splitLines(null)).toEqual([]);
    expect(splitLines(undefined)).toEqual([]);
  });

  it("builds the view-model with trimmed optional values and line arrays", () => {
    const vm = buildPdfHeaderViewModel({
      labName: "  Laboratorio Clínico Quimia  ",
      address: "Av. Reforma 123\n\n  CDMX  ",
      phone: "  55 1234 5678 ",
      legalCaptions: "Leyenda 1\n \nLeyenda 2",
      responsibleName: " Dra. Ana Pérez ",
      responsibleLicense: " 1234567 ",
      hasLogo: true,
    });
    expect(vm).toEqual({
      labName: "Laboratorio Clínico Quimia",
      addressLines: ["Av. Reforma 123", "CDMX"],
      phone: "55 1234 5678",
      legalCaptionLines: ["Leyenda 1", "Leyenda 2"],
      responsibleName: "Dra. Ana Pérez",
      responsibleLicense: "1234567",
      hasLogo: true,
    });
  });

  it("normalizes blank optional values to null and empty arrays", () => {
    const vm = buildPdfHeaderViewModel({
      labName: "LAB",
      address: "   ",
      phone: "",
      legalCaptions: "\n \n",
      responsibleName: null,
      responsibleLicense: "  ",
      hasLogo: false,
    });
    expect(vm).toEqual({
      labName: "LAB",
      addressLines: [],
      phone: null,
      legalCaptionLines: [],
      responsibleName: null,
      responsibleLicense: null,
      hasLogo: false,
    });
  });
});
