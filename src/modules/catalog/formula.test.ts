import { describe, expect, it } from "vitest";
import { validateFormulaSyntax } from "./formula";

describe("validateFormulaSyntax (Story 2.3 — calculated analyte formulas)", () => {
  it("accepts a ratio of two analyte codes and extracts references in order", () => {
    const result = validateFormulaSyntax("(GLU * 175) / CREA");
    expect(result).toEqual({ ok: true, references: ["GLU", "CREA"] });
  });

  it("accepts a numeric literal with no references", () => {
    expect(validateFormulaSyntax("2.5")).toEqual({ ok: true, references: [] });
  });

  it("accepts unary plus/minus and nested parentheses", () => {
    expect(validateFormulaSyntax("-GLU + (+2 * (CREA - 1.5))")).toEqual({
      ok: true,
      references: ["GLU", "CREA"],
    });
  });

  it("accepts identifiers containing digits and underscores", () => {
    expect(validateFormulaSyntax("_CTRL2 + A_1")).toEqual({
      ok: true,
      references: ["_CTRL2", "A_1"],
    });
  });

  it("dedupes repeated references in first-appearance order", () => {
    expect(validateFormulaSyntax("GLU + GLU * 2 + CREA / GLU")).toEqual({
      ok: true,
      references: ["GLU", "CREA"],
    });
  });

  it("rejects an empty or whitespace-only formula", () => {
    const result = validateFormulaSyntax("   ");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe("Ingresa la fórmula.");
  });

  it.each([
    ["unknown character", "GLU + @"],
    ["unbalanced open parenthesis", "(GLU + CREA"],
    ["unbalanced close parenthesis", "GLU + CREA)"],
    ["trailing operator", "GLU +"],
    ["consecutive operators", "GLU + * 2"],
    ["function call", "ROUND(GLUB)"],
    ["adjacent identifiers", "GLU CREA"],
    ["empty parentheses", "()"],
    ["dangling decimal point", "1."],
    ["double decimal point", "1..2"],
    ["missing right operand", "(GLU + )"],
  ])("rejects malformed formula: %s (%s)", (_label, formula) => {
    const result = validateFormulaSyntax(formula);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
  });

  it("names the rejected character in the message", () => {
    const result = validateFormulaSyntax("GLU @ CREA");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("Carácter no permitido");
  });

  it("does not evaluate the expression (division by zero is still syntactically valid)", () => {
    expect(validateFormulaSyntax("GLU / 0")).toEqual({
      ok: true,
      references: ["GLU"],
    });
  });
});
