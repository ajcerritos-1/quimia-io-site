/**
 * Client-safe calculated-analyte formula syntax validator (Story 2.3, change
 * 2/2 — D1). Whitelist arithmetic grammar only:
 *
 *   expression := term (('+' | '-') term)*
 *   term       := unary (('*' | '/') unary)*
 *   unary      := ('+' | '-') unary | primary
 *   primary    := NUMBER | IDENT | '(' expression ')'
 *
 * IDENT is an analyte code (`[A-Za-z_][A-Za-z0-9_]*`). Function calls are NOT
 * part of the grammar, so `ROUND(X)` is rejected as trailing tokens. There is
 * no `eval`/`Function` anywhere. This module checks SYNTAX and extracts code
 * references only; existence against a tenant and evaluation happen at the
 * server action / Epic 7 capture respectively.
 */

export type FormulaValidationResult =
  | { ok: true; references: string[] }
  | { ok: false; message: string };

type Operator = "+" | "-" | "*" | "/";

type Token =
  | { type: "number"; value: string }
  | { type: "identifier"; value: string }
  | { type: "operator"; value: Operator }
  | { type: "lparen" }
  | { type: "rparen" };

class FormulaSyntaxError extends Error {}

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;
const WHITESPACE = /\s/;

function tokenize(formula: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < formula.length) {
    const char = formula[index];

    if (WHITESPACE.test(char)) {
      index += 1;
      continue;
    }

    if (DIGIT.test(char)) {
      let end = index + 1;
      while (end < formula.length && DIGIT.test(formula[end])) end += 1;
      if (formula[end] === ".") {
        end += 1;
        const fractionStart = end;
        while (end < formula.length && DIGIT.test(formula[end])) end += 1;
        if (end === fractionStart) {
          throw new FormulaSyntaxError("Fórmula inválida.");
        }
      }
      tokens.push({ type: "number", value: formula.slice(index, end) });
      index = end;
      continue;
    }

    if (IDENT_START.test(char)) {
      let end = index + 1;
      while (end < formula.length && IDENT_PART.test(formula[end])) end += 1;
      tokens.push({ type: "identifier", value: formula.slice(index, end) });
      index = end;
      continue;
    }

    if (char === "+" || char === "-" || char === "*" || char === "/") {
      tokens.push({ type: "operator", value: char });
      index += 1;
      continue;
    }

    if (char === "(") {
      tokens.push({ type: "lparen" });
      index += 1;
      continue;
    }

    if (char === ")") {
      tokens.push({ type: "rparen" });
      index += 1;
      continue;
    }

    throw new FormulaSyntaxError(`Carácter no permitido: "${char}".`);
  }

  return tokens;
}

function parse(tokens: Token[]): string[] {
  let position = 0;
  const references: string[] = [];
  const seen = new Set<string>();

  function peek(): Token | undefined {
    return tokens[position];
  }

  function isOperator(token: Token | undefined, wanted: Operator[]): token is {
    type: "operator";
    value: Operator;
  } {
    return (
      token?.type === "operator" && wanted.includes(token.value)
    );
  }

  function parseExpression(): void {
    parseTerm();
    while (isOperator(peek(), ["+", "-"])) {
      position += 1;
      parseTerm();
    }
  }

  function parseTerm(): void {
    parseUnary();
    while (isOperator(peek(), ["*", "/"])) {
      position += 1;
      parseUnary();
    }
  }

  function parseUnary(): void {
    if (isOperator(peek(), ["+", "-"])) {
      position += 1;
      parseUnary();
      return;
    }
    parsePrimary();
  }

  function parsePrimary(): void {
    const token = peek();
    if (!token) throw new FormulaSyntaxError("Fórmula inválida.");

    if (token.type === "number") {
      position += 1;
      return;
    }

    if (token.type === "identifier") {
      position += 1;
      if (!seen.has(token.value)) {
        seen.add(token.value);
        references.push(token.value);
      }
      return;
    }

    if (token.type === "lparen") {
      position += 1;
      parseExpression();
      const closing = peek();
      if (closing?.type !== "rparen") {
        throw new FormulaSyntaxError("Fórmula inválida.");
      }
      position += 1;
      return;
    }

    throw new FormulaSyntaxError("Fórmula inválida.");
  }

  parseExpression();
  if (position !== tokens.length) {
    throw new FormulaSyntaxError("Fórmula inválida.");
  }
  return references;
}

export function validateFormulaSyntax(
  formula: string,
): FormulaValidationResult {
  if (formula.trim() === "") {
    return { ok: false, message: "Ingresa la fórmula." };
  }

  try {
    const tokens = tokenize(formula);
    return { ok: true, references: parse(tokens) };
  } catch (error) {
    if (error instanceof FormulaSyntaxError) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}
