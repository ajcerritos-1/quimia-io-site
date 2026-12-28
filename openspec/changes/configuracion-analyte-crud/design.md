# Design: Analyte Catalog CRUD (Story 2.3, Slice 2/2)

> Technical design for the Analyte admin CRUD surface (`/configuracion/analitos`),
> its separate registry, formula validation, atomic audit, and the seventh hub
> card. No schema/migration — slice 1/2 (`analyte-schema`) shipped `Analyte` and
> `AnalyteType`. Every structural decision is traced to a bound AD.

## Technical Approach

Ship `Analyte` as a **separate `ANALYTE` definition inside
`src/modules/catalog/`** with a **static `/configuracion/analitos` route**,
leaving `CATALOGS`/`CatalogSlug`/`catalogHref` and the generic 2.1 engine
untouched. Analyte gets its own registry/schemas/pure formula parser/queries/
actions/wrappers/UI — the generic `CatalogForm`/`CatalogTable` only supports
`text|date` fields and cannot express a type select, conditional formula field,
integers, or decimals.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Registry | Separate `analyte-registry.ts` exporting `ANALYTE` + `analyteHref()`; `CATALOGS` stays 5 keys | sixth `CATALOGS` key | Mirrors Study (Story 2.2); keeps 2.1 `registry.test.ts` green; avoids generalizing the generic engine. AD-1 module `catalog/` |
| Route | Static `/configuracion/analitos/page.tsx` (wins over `[catalog]`) | reuse `[catalog]` | `[catalog]` stays the 5-slug catch-all; unknown slugs keep 404ing |
| Formula grammar (D1) | Whitelist arithmetic expression: identifiers `[A-Za-z_][A-Za-z0-9_]*`, numeric literals `\d+(\.\d+)?`, binary `+ - * /`, unary `+/-`, parentheses. Recursive-descent parser; no functions, no `eval`/`new Function` | JS expression via `eval`/`Function`; full math library; storing a JSON AST | No code-injection surface; deterministic, unit-testable; enough for FR-6/FR-28 calculated ratios (e.g. `(GLU * 175) / CREA`). Evaluation deferred to Epic 7 — only syntax + references are checked here |
| Formula reference checks (D2) | At save (inside scoped transaction): parse → reject self-reference (`refs.includes(code)`) → query `analyte.findMany({ where: { code: { in: refs } } })` under RLS → every ref must exist in the same tenant. Unknown refs listed in a Spanish 400 `formula` field error | validate only syntax; global lookup; validate outside transaction | Story 2.3 AC: "validated against existing analyte codes at save time". Tenant-scoped query means a code that exists only in another tenant is "unknown" (AD-2/AD-3). No evaluation |
| Transitive cycles (D3) | Not checked in 2.3 (direct self-reference is rejected) | full dependency cycle detection + graph load | Cycle resolution belongs to Epics' capture-time evaluation; direct self-reference is the cheap must-have guard. Documented as deferred |
| Formula vs type | Zod `superRefine`: `CALCULATION` requires trimmed formula; any other type rejects a non-null formula; wrapper maps `""`/absent → null | silently clear formula on non-calculated | Prevents stale data and makes the contract explicit; the UI unmounts the formula field for non-calculated types so the normal flow never sends one |
| Identifier/code matching | Exact, case-sensitive match against `Analyte.code`; codes used in formulas must match the identifier pattern | case-insensitive lookup; normalize codes to uppercase | Matches Postgres `(tenantId, code)` uniqueness (case-sensitive); avoids surprising alias collisions |
| Include `vrLow/vrHigh` / `AnalyteRef`? | No — no range columns or tables in 2.3 | add simple ranges now | Story 2.4 owns all reference ranges (FR-7/FR-10) and inline edit audit |
| `Study` ↔ `Analyte` link? | Out of scope, deferred (not in 2.3 ACs) | add `StudyAnalyte` now | Keeps 2.3 focused on the analyte catalog; link can be added when Epic 7/6 needs it without touching Analyte columns |
| Optional text handling | Shared preprocessing: trim; `""`/null → `null`; max lengths (`unit` 50, `description` 500, `defaultValue` 100, `formula` 500) | store empty strings | Matches Study optional-field semantics; avoids `""` vs `NULL` ambiguity in formula storage |
| `decimals` | `z.coerce.number().int().min(0).max(6).default(2)` | Postgres CHECK / unbounded | Field-level 400 with `decimals` error; DB stays permissive |
| Audit | `writeAuditLog(tx, …)` inside the same `transaction()`: `ANALYTE_CREATED/UPDATED/DEACTIVATED/REACTIVATED` with entity `Analyte`, full snapshots on create/update, `{ isActive }` on lifecycle; no-op lifecycle writes nothing | separate audit calls | AD-4/AD-10; mirrors Study |
| Duplicate code | Catch `isUniqueConstraintViolation` → 409 `CODE_IN_USE` "Ya existe un analito con este código." | pre-check SELECT only | Race-safe (unique index is the source of truth) |
| Non-admin | `requireCatalogAdmin` with `ANALYTE_*` attempted actions, entity `Analyte` | new guard | Reuses existing guard; denial audit row stays `CATALOG_ADMIN_ACTION_DENIED` |
| Hub card | Append `Analitos` card after `Estudios`, count `countActiveAnalytes(ctx)`, icon `Atom` | fold into `CATALOGS` | Minimal hub change; e2e `configuracion.spec.ts` "0 elementos" count updated 6 → 7 |
| Row ordering | `orderBy: { name: "asc" }` | code order | Consistent with Study and all supporting catalogs |

## Interfaces / Contracts

```typescript
// analyte-registry.ts (client-safe, zero imports)
export type AnalyteSlug = "analitos";
export interface AnalyteKindDef {
  slug: AnalyteSlug; label: "Analitos"; entity: "Analyte";
  actionPrefix: "ANALYTE"; href: "/configuracion/analitos";
}
export const ANALYTE: AnalyteKindDef;
export const analyteHref = () => "/configuracion/analitos" as const;
```

```typescript
// formula.ts (client-safe, zero imports)
export type FormulaValidationResult =
  | { ok: true; references: string[] }
  | { ok: false; message: string };
export function validateFormulaSyntax(formula: string): FormulaValidationResult;
```

```typescript
// analyte-schemas.ts (client-safe, zod only)
export const ANALYTE_TYPE_VALUES = ["NUMERIC","TEXT","CALCULATION","IMAGE","DOCUMENT","REFERENCED"] as const;
export type AnalyteTypeValue = (typeof ANALYTE_TYPE_VALUES)[number];
export const ANALYTE_TYPE_LABELS: Record<AnalyteTypeValue, string>;
export const analyteCreateSchema; // code, name, description?, type, unit?, decimals, defaultValue?, formula?
export const analyteUpdateSchema; // id + same base
export const analyteIdSchema;     // { id }
export type CreateAnalyteInput = z.input<typeof analyteCreateSchema>;
export type UpdateAnalyteInput = z.input<typeof analyteUpdateSchema>;
export type AnalyteIdInput = z.input<typeof analyteIdSchema>;
```

```typescript
// server/analyte-queries.ts (server-only)
export interface SerializedAnalyteRow {
  id: string; code: string; name: string; description: string | null;
  type: AnalyteTypeValue; unit: string | null; decimals: number;
  defaultValue: string | null; formula: string | null; isActive: boolean;
}
export function listAnalyteRows(ctx: TenantContext): Promise<SerializedAnalyteRow[]>;
export function countActiveAnalytes(ctx: TenantContext): Promise<number>;
```

## Data Flow (create/update with formula)

```
FormData → submit wrapper (headers→tenant/requestId, map ""→null)
  → plain action: zod safeParse (static contract + formula presence/type rule)
  → requireCatalogAdmin (403 + CATALOG_ADMIN_ACTION_DENIED)
  → transaction(ctx):
      if type === CALCULATION:
        validateFormulaSyntax(formula)          // syntax + refs
        reject self-reference (refs ∋ code)
        tx.analyte.findMany({ code in refs })   // RLS-scoped existence
        reject unknown refs (400 formula fieldError)
      create/update analyte (tenantId from actor)
      writeAuditLog(tx, ANALYTE_CREATED|UPDATED, before/after snapshot)
  → submit wrapper revalidatePath('/configuracion/analitos') + revalidatePath('/configuracion')
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `src/modules/catalog/analyte-registry.ts` | Create | `ANALYTE`, `AnalyteSlug`, `analyteHref()` |
| `src/modules/catalog/formula.ts` | Create | Tokenizer + recursive-descent syntax validator, reference extraction |
| `src/modules/catalog/analyte-schemas.ts` | Create | Zod create/update/id schemas, type values/labels, input types |
| `src/modules/catalog/server/analyte-queries.ts` | Create | `listAnalyteRows`, `countActiveAnalytes` |
| `src/modules/catalog/server/create-analyte.action.ts` | Create | validate → guard → transaction → formula check → insert + `ANALYTE_CREATED` |
| `src/modules/catalog/server/update-analyte.action.ts` | Create | 404 lookup → formula check → update + `ANALYTE_UPDATED` before/after |
| `src/modules/catalog/server/deactivate-analyte.action.ts` | Create | no-op guard + `ANALYTE_DEACTIVATED` |
| `src/modules/catalog/server/reactivate-analyte.action.ts` | Create | no-op guard + `ANALYTE_REACTIVATED` |
| `src/modules/catalog/server/submit-{create,update,deactivate,reactivate}-analyte.action.ts` | Create | 4 file-level `"use server"` FormData wrappers + `SubmitAnalyteResult` |
| `src/modules/catalog/ui/analyte-form.tsx` | Create | Uncontrolled form + `useState` type select + conditional formula field; client `AnalyteRow` |
| `src/modules/catalog/ui/analyte-create-dialog.tsx` | Create | Header trigger + `ModalDialog` + `AnalyteForm` |
| `src/modules/catalog/ui/analyte-edit-dialog.tsx` | Create | Per-row trigger + pre-filled `AnalyteForm` |
| `src/modules/catalog/ui/analyte-table.tsx` | Create | Compact table + empty state + `StatusBadge` + row actions |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modify | Add `ANALYTE_CREATE/UPDATE/DEACTIVATE/REACTIVATE` to `CatalogAttemptedAction` |
| `src/app/(app)/configuracion/analitos/page.tsx` | Create | Static admin-gated route: rows + table + create dialog |
| `src/app/(app)/configuracion/analitos/loading.tsx` | Create | `PageSkeleton` loading state |
| `src/app/(app)/configuracion/page.tsx` | Modify | Seventh "Analitos" card + `countActiveAnalytes` + `Atom` icon |
| `src/modules/catalog/{analyte-registry,formula,analyte-schemas}.test.ts` | Create | Unit tests |
| `tests/integration/catalog/analyte-{fixtures,crud}.test.ts` | Create | Action-level CRUD, formula validation, audit, lifecycle, isolation on real Neon branch |
| `tests/e2e/analitos.spec.ts` | Create | Hub card, create numeric, calculated formula error/success, edit pre-fill, lifecycle, duplicate code, non-admin 404, anonymous redirect |
| `tests/e2e/configuracion.spec.ts` | Modify | Fresh hub now shows 7 × "0 elementos" (6 → 7) |

## Testing Strategy (strict TDD: RED first)

- Unit (`vitest run`, no DB): formula syntax/refs/malformed/self edge cases;
  schema valid/invalid payloads (numeric unit+decimals, calculated formula
  required, non-calc formula rejected, decimals bounds, empty→null); registry
  shape + `CATALOGS` 5 keys.
- Integration (real ephemeral Neon branch, no mocks): create numeric persists
  unit/decimals + audit; calculated valid/invalid formula, unknown code,
  cross-tenant code, self-reference, malformed, no-evaluation; update formula
  revalidation + before/after audit; duplicate code 409; lifecycle + no-op;
  non-admin 403 + denial audit; list/count tenant-scoped; cross-tenant 404.
  Authored in this slice; executed when `NEON_API_KEY`/`NEON_PROJECT_ID`/
  `NEON_PARENT_BRANCH_ID` are present in the environment.
- E2E: authored following `tests/e2e/estudios.spec.ts`; requires the Windows
  manual server harness (`npx tsx scripts/e2e/start-server.ts` +
  `E2E_REUSE_SERVER=1 npx playwright test`).

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Formula parser accepts something unsafe | Low | No `eval`/`Function`; strict token whitelist + parser unit tests |
| Formula validation happens outside RLS context | Med | Runs inside `transaction()` after `set_config` (AD-2/AD-3) |
| Hub e2e breaks on 7th card | Certain | Update `configuracion.spec.ts` 6 → 7, extend `analitos.spec.ts` |
| Stale formula submitted for non-calc type | Low | Schema rejects; UI unmounts the field |
| `react-hooks/static-components` lint | Med | Hoist `FieldErrorFor` to module scope (Study remediation precedent) |

## Rollback Plan

`git revert` — pure addition; no schema/migration (slice 1/2 owns DDL). Optionally
delete `entity: "Analyte"` audit rows. Hub returns to six cards via revert of
`configuracion/page.tsx` and `configuracion.spec.ts`.
