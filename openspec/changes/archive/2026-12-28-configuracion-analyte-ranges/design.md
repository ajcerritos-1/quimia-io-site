# Design: Inline Reference Range Authoring With Audit (Story 2.4, Slice 2/2)

> Technical design for the `AnalyteRef` admin surface: client-safe schemas and
> labels, serialized list query, audited create/update/delete actions, FormData
> wrappers, inline editor in `/configuracion/analitos`, and the analyte type
> change guard. Slice 1/2 (`analyte-range-schema`) shipped the table, enums,
> RLS, pure helpers (`analyte-range-utils.ts`), and resolution queries. Every
> structural decision traces to a bound AD in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Extend the existing `/configuracion/analitos` surface instead of adding a new
route or registry entry. Keep pure Zod contracts and Spanish labels in
`analyte-range-schemas.ts` (client-safe, imports only `zod` and slice 1's pure
helpers). Server actions live in `src/modules/catalog/server/`, follow the
Story 2.3 pattern (`parse → requireCatalogAdmin → transaction → audit`), and
thin `"use server"` wrappers map `FormData` and `AppError` to
`SubmitAnalyteRangeResult`. The page loads analytes and all tenant ranges in
parallel via scoped reads, serializes decimals to strings, and passes them to
`AnalyteTable`, which expands a client-only `AnalyteRangesInline` editor inside
an extra `<tr>` for `REFERENCED` rows.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Surface placement | Inline expandable row inside existing `/configuracion/analitos` `AnalyteTable` | Separate `/configuracion/analitos/[id]/rangos` route; modal dialog | FR-10 explicitly says edit inline from the analyte list; avoids new route/registry/`CATALOGS` changes (AD-1 module boundary preserved) |
| Client-safe contract | `analyte-range-schemas.ts` imports only `zod` + `analyte-range-utils.ts`; Spanish labels (`Días`/`Semanas`/`Años`, `Ambos`/`Masculino`/`Femenino`) exported there | Server-only schema imported by client | Mirrors `analyte-schemas.ts`; no `shared/db`/Prisma in client bundle (AD-3) |
| Decimal input storage | `vrLow`/`vrHigh` submitted as strings; Zod regex validates `Decimal(14,6)` (≤8 integer, ≤6 fraction digits) and numeric ordering; Prisma stores string into `Decimal(14,6)` | JS `number`/`parseFloat` | Avoids float rounding/clinical precision loss; matches `Decimal(14,6)` column; normalized string crosses Server→Client boundary |
| Normalized decimal serialization | `formatDecimalString` strips trailing zeros from Prisma `Decimal.toFixed(6)` (keeping `"0"`, negative values) for rows and audit snapshots | Raw `Decimal` object; fixed 6 decimals | Consistent before/after audit values and clean Spanish UI; one pure helper reused by query and audit snapshots |
| Overlap validation | In each create/update transaction, load the parent analyte's ranges, run slice 1 `rangesOverlap` against candidate (excluding self on update) → 409 `RANGE_OVERLAP` | DB exclusion constraint; app check outside transaction | Units mix + nullable sex scope cannot be expressed cleanly in a simple unique index; same-transaction check mirrors formula guard; deterministic tests |
| Non-overlap rule scope | Compatible sex scopes (same sex or either `null`) + intersecting inclusive day intervals overlap; `M` and `F` same interval allowed | Reject all same brackets regardless of sex | Clinically labs define different male/female ranges for same age; matches FR-7 |
| Target analyte type | Actions require `analyte.type === "REFERENCED"` (create/update; delete works on existing range); `updateAnalyte` blocks switching away from `REFERENCED` when ranges exist with 409 `ANALYTE_HAS_RANGES` | Allow ranges on any analyte; cascade delete ranges on type change | Enforces Story 2.4 "given a referenced-type analyte" invariant without destroying child data or changing 2.3 semantics for analytes without ranges |
| Audit entity/id | `writeAuditLog` inside mutation `transaction()` with `entity: "Analyte"`, `entityId: analyteId`, action `ANALYTE_RANGE_CREATED/UPDATED/DELETED`, before/after snapshot `{ id, analyteId, ageMin, ageMax, ageUnit, sex, vrLow, vrHigh }` | `entity: "AnalyteRef"`, entityId range id | FR-10 "historial de cambios por analito": querying `audit_log` by the existing `entityId` index yields all analyte and range history in one list; range id stays inside snapshots. Uses single write path AD-10 |
| Delete semantics | Hard delete child row + `ANALYTE_RANGE_DELETED` audit with before snapshot | `isActive` on `AnalyteRef` | Ratified maestro §9 `AnalyteRef` has no `isActive`; value-set rows are replaceable/removable, and the append-only audit keeps traceability (ADR-6 applies to catalog entities, not value-set children) |
| Guard actions | Extend `requireCatalogAdmin` `CatalogAttemptedAction` with `ANALYTE_RANGE_CREATE/UPDATE/DELETE`, entity `"Analyte"` | Reuse `ANALYTE_CREATE` | Denial audit accurately names attempted range action (AD-10/FR-3) |
| Server→Client data shape | `listAnalyteRangeRows(ctx)` returns `SerializedAnalyteRangeRow[]` with decimal strings, sorted deterministically (analyte id, normalized age start, end, sex null→M→F) | Pass Prisma rows directly | `Decimal` is not serializable across RSC boundary; mirrors `listAnalyteRows` serialization pattern (`analyte-queries.ts`) |
| Page loading | `Promise.all([listAnalyteRows(ctx), listAnalyteRangeRows(ctx)])` inside existing guarded `AnalytesContent` behind `Suspense` | N+1 per-analyte range read | Single scoped query, keeps real 404 status (guard before Suspense, Story 2.3 e2e fix), existing page skeleton preserved |
| Inline editor state | `AnalyteRangesInline` client component renders per-range `<form>` with uncontrolled `defaultValue`s, `useActionState` for submit, row `key` derived from snapshot values so successful revalidate remounts inputs with persisted values; errors show message and preserve inputs | Fully controlled state synced from props; optimistic local rows | Matches existing `AnalyteForm` uncontrolled + `useActionState` pattern; avoids stale state after `revalidatePath`; simpler component |
| UI placement of expanded row | Extra `<tr><td colSpan={9}>` directly after the expanded analyte row | Side panel/drawer | Visually inline in list, no modal; accessible toggle button `aria-expanded`/`aria-controls` with "Rangos (N)" label |
| Range ordering | Normalize to days: `ageMin` asc, `ageMax` asc, sex null first then `M`, then `F` | Lexicographic unit/age | Stable across mixed units (e.g. 30 DAYS before 2 YEARS) |
| Hub/nav | Unchanged (7 cards, 5-key `CATALOGS`) | Add card/count for ranges | Story 2.4 has no hub AC; range count lives on each referenced analyte row |

## Interfaces / Contracts

```ts
// src/modules/catalog/analyte-range-schemas.ts (client-safe)
export const AGE_UNIT_VALUES = ["DAYS", "WEEKS", "YEARS"] as const;
export const AGE_UNIT_LABELS = { DAYS: "Días", WEEKS: "Semanas", YEARS: "Años" };
export const SEX_VALUES = ["M", "F"] as const;
export const SEX_LABELS = { M: "Masculino", F: "Femenino" };
export const SEX_FILTER_OPTIONS = [
  { value: "", label: "Ambos" }, // normalizes to null
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
] as const;

// Field errors are Spanish (ageMin, ageMax, ageUnit, sex, vrLow, vrHigh, analyteId).
export const analyteRangeCreateSchema = z.object({
  analyteId: z.string().min(1),
  ageMin: z.coerce.number().int().min(0),
  ageMax: z.coerce.number().int().min(0),
  ageUnit: z.enum(AGE_UNIT_VALUES),
  sex: z.preprocess(/* "" | null | undefined -> null */, z.enum(SEX_VALUES).nullable()),
  vrLow: decimalStringSchema,
  vrHigh: decimalStringSchema,
}).superRefine(/* ageMax >= ageMin, vrLow <= vrHigh */);

export const analyteRangeUpdateSchema = z.object({
  id: z.string().min(1),
  ...rangeFields, // same age/sex/VR fields as create; analyteId is derived from the stored range
}).superRefine(/* same cross-field rules */);

export const analyteRangeIdSchema = z.object({ id: z.string().min(1) });

export type AnalyteRangeRow = {
  id: string;
  analyteId: string;
  ageMin: number;
  ageMax: number;
  ageUnit: AgeUnitValue;
  sex: SexValue | null;
  vrLow: string;
  vrHigh: string;
};
export type SubmitAnalyteRangeResult = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};
```

```ts
// src/modules/catalog/server/analyte-range-queries.ts (server-only)
export type SerializedAnalyteRangeRow = AnalyteRangeRow;
export async function listAnalyteRanges(ctx: TenantContext, analyteId: string): Promise<SerializedAnalyteRangeRow[]>;
export async function resolveAnalyteRange(ctx: TenantContext, input: {...}): Promise<SerializedAnalyteRangeRow | null>; // slice 1
export async function listAnalyteRangeRows(ctx: TenantContext): Promise<SerializedAnalyteRangeRow[]>;
```

```ts
// src/modules/catalog/server/{create,update,delete}-analyte-range.action.ts
export async function createAnalyteRange(
  input: CreateAnalyteRangeInput,
  request: CurrentActorRequest,
): Promise<{ id: string }>;

export async function updateAnalyteRange(
  input: UpdateAnalyteRangeInput,
  request: CurrentActorRequest,
): Promise<{ id: string }>;

export async function deleteAnalyteRange(
  input: { id: string },
  request: CurrentActorRequest,
): Promise<{ id: string }>;
```

Action contracts:

- Parse input with Zod → invalid: 400 `VALIDATION_ERROR` with
  `details: z.flattenError(error)` (Spanish field errors).
- `requireCatalogAdmin(request, fn, { entity: "Analyte", attemptedAction:
  "ANALYTE_RANGE_*", entityId })` → non-admin 403 + denial audit.
- Inside `transaction({ tenantId, role })`:
  - Create: `tx.analyte.findUnique({ where: { id } })` → null = 404; type not
    `REFERENCED` = 400 field error `analyteId`; `tx.analyteRef.findMany({ where:
    { analyteId } })` + `rangesOverlap` → 409 `RANGE_OVERLAP` "Ya existe un rango
    de referencia traslapado para este analito y sexo."; `tx.analyteRef.create`
    with `tenantId: actor.tenantId`; audit `ANALYTE_RANGE_CREATED` `before:null`
    `after:snapshot`.
  - Update: `tx.analyteRef.findUnique({ where: { id } })` → null = 404; load
    parent analyte; require `REFERENCED`; overlap check excluding `id`; update;
    audit `ANALYTE_RANGE_UPDATED` `before:snapshot(existing)`
    `after:snapshot(updated)`.
  - Delete: `tx.analyteRef.findUnique({ where: { id } })` → null = 404; delete;
    audit `ANALYTE_RANGE_DELETED` `before:snapshot(existing)` `after:null`.
  - Snapshot: `{ id, analyteId, ageMin, ageMax, ageUnit, sex, vrLow:
    formatDecimalString(vrLow), vrHigh: formatDecimalString(vrHigh) }`.
- `requireCatalogAdmin` union gains `ANALYTE_RANGE_CREATE`,
  `ANALYTE_RANGE_UPDATE`, `ANALYTE_RANGE_DELETE`.

`update-analyte.action.ts` change: inside the existing transaction, before
updating, when `existing.type === "REFERENCED"` and `data.type !== "REFERENCED"`
and `await tx.analyteRef.count({ where: { analyteId: data.id } }) > 0` → throw
`AppError("ANALYTE_HAS_RANGES", "No puedes cambiar el tipo de un analito que
tiene rangos de referencia.", { status: 409 })` (no update/audit).

## Sequence: Inline Range Create With Audit (FR-10)

```mermaid
sequenceDiagram
  participant U as Admin (browser)
  participant C as AnalyteRangesInline (client)
  participant W as submitCreateAnalyteRange ("use server")
  participant A as createAnalyteRange (server)
  participant G as requireCatalogAdmin
  participant DB as transaction (scoped) + RLS
  participant PG as Neon Postgres
  U->>C: Fill age/sex/VR inputs, click Guardar
  C->>W: FormData (analyteId, ageMin, ageMax, ageUnit, sex, vrLow, vrHigh)
  W->>A: input + request {headers, tenantId, requestId}
  A->>A: Zod parse → valid
  A->>G: requireCatalogAdmin(entity "Analyte", attemptedAction ANALYTE_RANGE_CREATE)
  G->>DB: getCurrentActor (session + RLS user lookup)
  alt non-admin
    G->>DB: transaction → writeAuditLog(CATALOG_ADMIN_ACTION_DENIED)
    G-->>A: AppError 403
  else admin
    A->>DB: transaction(ctx)
    DB->>PG: BEGIN; SET LOCAL app.tenant_id/app.role
    A->>DB: analyte.findUnique(id)
    alt missing/cross-tenant
      A-->>A: 404, rollback (no audit)
    else non-REFERENCED
      A-->>A: 400 fieldErrors.analyteId, rollback (no audit)
    else REFERENCED
      A->>DB: analyteRef.findMany(analyteId) → rangesOverlap?
      alt overlap
        A-->>A: 409 RANGE_OVERLAP, rollback (no audit)
      else no overlap
        A->>DB: analyteRef.create + writeAuditLog(ANALYTE_RANGE_CREATED, before null, after snapshot)
        DB->>PG: COMMIT
        A-->>W: { id }
        W->>W: revalidatePath("/configuracion/analitos")
        W-->>C: { ok: true }
        C->>U: Page refresh shows new range; feedback "Rango guardado correctamente."
      end
    end
  end
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `src/modules/catalog/analyte-range-schemas.ts` | Create | Spanish labels, enum values, Zod create/update/delete validation, field-error contract |
| `src/modules/catalog/analyte-range-schemas.test.ts` | Create | Unit TDD for coercion, bounds, decimals, sex null, ordering |
| `src/modules/catalog/server/analyte-range-queries.ts` | Modify | Add `listAnalyteRangeRows(ctx)` returning serialized sorted ranges |
| `src/modules/catalog/server/create-analyte-range.action.ts` | Create | Validate, guard, type/overlap checks, create + `ANALYTE_RANGE_CREATED` audit |
| `src/modules/catalog/server/update-analyte-range.action.ts` | Create | 404 lookup, guard, overlap excluding self, update + `ANALYTE_RANGE_UPDATED` before/after audit |
| `src/modules/catalog/server/delete-analyte-range.action.ts` | Create | 404 lookup, guard, delete + `ANALYTE_RANGE_DELETED` before audit |
| `src/modules/catalog/server/submit-{create,update,delete}-analyte-range.action.ts` | Create | FormData → input, `AppError` → `SubmitAnalyteRangeResult`, `revalidatePath("/configuracion/analitos")` |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modify | Add `ANALYTE_RANGE_CREATE/UPDATE/DELETE` union members |
| `src/modules/catalog/server/update-analyte.action.ts` | Modify | 409 `ANALYTE_HAS_RANGES` when changing away from `REFERENCED` with ranges |
| `src/modules/catalog/ui/analyte-ranges-inline.tsx` | Create | Client inline editor (existing rows, add form, edit/delete, Spanish labels, feedback) |
| `src/modules/catalog/ui/analyte-table.tsx` | Modify | Accept `ranges`, group by analyte, `Rangos (N)` toggle + expanded row for `REFERENCED` only |
| `src/app/(app)/configuracion/analitos/page.tsx` | Modify | Load rows + ranges in guarded `Promise.all`, pass ranges to `AnalyteTable` |
| `tests/integration/catalog/analyte-range-crud.test.ts` | Create | Real-DB action/audit/overlap/type-guard/denial tests |
| `tests/e2e/analitos.spec.ts` | Modify | Inline add/edit/delete + audit row check + non-referenced no control |

## Testing Strategy (strict TDD: RED first)

- Unit: `analyte-range-schemas.test.ts` covers enum labels/values, FormData
  coercion (`""`→null sex, strings→ints), `ageMax >= ageMin`, decimal regex and
  precision limits, `vrLow <= vrHigh`, missing required fields, id schemas.
- Integration (`analyte-range-crud.test.ts`): seed tenants/users via owner
  client, sign in once per role, invoke plain actions; assert rows, audit_log
  rows (entity `Analyte`, entityId analyteId, action, before/after, actorUserId,
  createdAt non-null), overlap 409, non-referenced 400, unknown/cross-tenant
  404, non-admin 403 + denial audit, type-change 409 `ANALYTE_HAS_RANGES`,
  `listAnalyteRangeRows` serialization/order/tenant scope.
- E2E (`analitos.spec.ts`): admin creates a `Referenciado` analyte, expands
  `Rangos`, adds a range inline, edits it inline, attempts overlapping add and
  sees error, deletes a range, verifies audit rows in DB via owner client; a
  `Numérico` row has no `Rangos` control. Existing 404/redirect tests stay green.
- Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npx next build`,
  integration suite against real DB, Playwright e2e against built server.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Overlap check misses mixed-unit or null-sex conflict | Med | Reuse slice 1 `rangesOverlap` (unit-tested); integration tests for `0..30 DAYS` vs `2..4 WEEKS` and null-vs-M |
| Decimal strings rejected/rounded inconsistently | Low | Pure regex + `formatDecimalString`; integration asserts `Decimal(14,6)` roundtrip and audit strings |
| Existing analyte table tests break from new button/row | Med | `Rangos` control only for `REFERENCED`; existing locators unchanged; rerun full e2e suite |
| Inline form state stale after revalidate | Low | Row keys derived from snapshot fields + uncontrolled defaults; success feedback; error path keeps DOM inputs |
| Type-change guard blocks legitimate edits | Low | Only when existing type `REFERENCED` AND changing type AND ranges count > 0; referenced-without-ranges update test proves normal switch |
| `entity: "Analyte"` audit rows confuse `ANALYTE_UPDATED` history | Low | Distinct action names `ANALYTE_RANGE_*`; snapshots carry range `id`/`analyteId`; documented |

## Rollback Plan

`git revert` this slice's code/tests; `AnalyteRef` table/RLS/helpers from slice 1
remain unused and harmless. No schema rollback required; owner-only cleanup of
`ANALYTE_RANGE_*` audit rows is optional (append-only audit otherwise keeps them
as historical record). Revert removes `ANALYTE_RANGE_*` from
`CatalogAttemptedAction` and restores `updateAnalyte`/`AnalyteTable`/page
behavior.
