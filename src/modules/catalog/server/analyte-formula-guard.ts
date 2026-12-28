/**
 * Save-time validation of a `CALCULATION` analyte formula (Story 2.3, change
 * 2/2 — D2/D3). Runs INSIDE the create/update `transaction()`, so the
 * existence query executes under the tenant's RLS context (AD-2/AD-3): a code
 * that exists only in another tenant is treated as unknown.
 *
 * Checks, in order: syntax (whitelist grammar, `formula.ts`), self-reference
 * (the formula must not name the analyte's own code), then every referenced
 * code exists among the tenant's analytes, excluding the row being edited.
 * Nothing is evaluated — evaluation belongs to Epic 7's capture screen.
 */
import "server-only";
import { AppError } from "../../../shared/http/errors";
import { validateFormulaSyntax } from "../formula";

export interface ValidateCalculatedFormulaParams {
  formula: string | null;
  code: string;
  /** On update, the analyte row being edited (excluded from the code lookup). */
  excludeId?: string;
  /**
   * Returns the subset of `codes` that exist in the tenant (RLS-scoped tx).
   * `excludeId` MUST be excluded from the lookup so an edited analyte that
   * references its own previous code is rejected as missing/self-referential.
   */
  findExistingCodes: (
    codes: string[],
    excludeId?: string,
  ) => Promise<string[]>;
}

function formulaError(message: string): AppError {
  return new AppError("VALIDATION_ERROR", "Datos del analito inválidos.", {
    status: 400,
    details: {
      formErrors: [],
      fieldErrors: { formula: [message] },
    },
  });
}

export async function assertValidCalculatedFormula({
  formula,
  code,
  excludeId,
  findExistingCodes,
}: ValidateCalculatedFormulaParams): Promise<void> {
  if (!formula) {
    throw formulaError("Ingresa la fórmula para un analito calculado.");
  }

  const syntax = validateFormulaSyntax(formula);
  if (!syntax.ok) throw formulaError(syntax.message);

  const { references } = syntax;

  if (references.includes(code)) {
    throw formulaError(
      "La fórmula no puede referenciar el propio código del analito.",
    );
  }

  if (references.length === 0) return;

  const existing = new Set(await findExistingCodes(references, excludeId));
  const missing = references.filter((ref) => !existing.has(ref));
  if (missing.length > 0) {
    throw formulaError(
      `La fórmula referencia códigos inexistentes: ${missing.join(", ")}.`,
    );
  }
}
