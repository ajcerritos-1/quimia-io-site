# Design: Study Catalog CRUD (Story 2.2, Slice 2/2)

> Technical design for the Study admin CRUD surface (`/configuracion/estudios`) plus
> `Container.color` authoring in the existing Recipientes engine. No schema/migration —
> slice 1/2 (`study-schema`) shipped `Study`, `StudyContainer`, and `Container.color`.
> Every structural decision is traced to its bound AD (`ARCHITECTURE-SPINE.md`).

## Technical Approach

Ship `Study` as a **separate `STUDY` definition inside `src/modules/catalog/`** with a
**static `/configuracion/estudios` route**, leaving `CATALOGS`/`CatalogSlug`/`catalogHref`
and the generic 2.1 engine (form/table/actions) untouched. Study gets its own
registry/schemas/queries/actions/wrappers/UI (the generic `CatalogForm`/`CatalogTable`
cannot express selects, booleans, Decimal, or M2M — `CatalogFieldDef` is `text|date` only).
`Container.color` is added to the *generic* engine as a fifth optional `text` field on
`recipientes`, because that engine already renders `name` and needs no structural change.

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Separate `STUDY`, not a sixth `CATALOGS` key | `study-registry.ts` exports `STUDY` + `studyHref()`; `CATALOGS` stays 5 keys | (a) 6th `CATALOGS` key + generalized engine — breaks `registry.test.ts:5-6`, forces selects/boolean/Decimal/M2M into a text-only form framework, 14-field branch in every 2.1 switch; (b) new `src/modules/study/` slice — duplicates guard/query/UI boilerplate | Smallest blast radius; 2.1 tests stay green. AD-1: `catalog/` already owns Study (spine source-tree). AD-6: Study is a catalog-driven entity |
| Module boundary stays `src/modules/catalog/` | All study files under `src/modules/catalog/{study-*.ts, server/*, ui/*}` | new module dir | AD-1; reuses `requireCatalogAdmin`, `writeAuditLog`, `scoped()`, primitives, harness |
| Static route precedence | `/configuracion/estudios/page.tsx` wins over `[catalog]`; `[catalog]` stays the 5-slug catch-all | rely on `[catalog]` (would 404) | App Router resolves static segments before dynamic; unknown slugs keep 404ing through `[catalog]` |
| `Container.color` in the generic engine | `color` as optional `text` field on `recipientes` | dedicated color UI | registry-driven form/table auto-render it; no new migration/grant (column exists; table-level GRANT covers new columns; RLS is per-table). AD-21 |
| Decimal-as-string across the boundary | `price` validated `^\d{1,8}(\.\d{1,2})?$`, passed to Prisma as string; `toFixed(2)` out | import `Prisma.Decimal` into React/audit JSON | Decimal is not React-serializable nor valid `InputJsonValue`. NFR-9 |
| Explicit boolean preprocess | `z.preprocess(v => v === "on" \|\| v === true, z.boolean())`; equipment `""`→null | `z.coerce.boolean()` (turns `"false"` into `true`) | FormData booleans arrive as `"on"`/absent |
| P2003 → 400 helper | add `isForeignKeyConstraintViolation` to `src/shared/db/errors.ts`, export from `index.ts` | document 500 as accepted | tampered cross-tenant catalog/container id → composite-FK 23503 → 400 (spec "Cross-Tenant References Are Rejected… 400") |

## File Changes

| File | Action | Purpose |
|---|---|---|
| `src/modules/catalog/study-registry.ts` | Create | `STUDY`, `StudySlug`, `studyHref()` — client-safe, no imports |
| `src/modules/catalog/study-schemas.ts` | Create | `studyCreateSchema`/`studyUpdateSchema`/`studyIdSchema` + input types — client-safe (zod only) |
| `src/modules/catalog/server/study-queries.ts` | Create | `listStudyRows`, `getStudyFormOptions`, `countActiveStudies` — server-only |
| `src/modules/catalog/server/create-study.action.ts` | Create | `createStudy` — validate→guard→transaction→study+links+audit |
| `src/modules/catalog/server/update-study.action.ts` | Create | `updateStudy` — replace links atomically, before/after snapshots |
| `src/modules/catalog/server/deactivate-study.action.ts` | Create | `deactivateStudy` — no-op guard + `STUDY_DEACTIVATED` |
| `src/modules/catalog/server/reactivate-study.action.ts` | Create | `reactivateStudy` — mirror + `STUDY_REACTIVATED` |
| `src/modules/catalog/server/submit-{create,update,deactivate,reactivate}-study.action.ts` | Create | 4 file-level `"use server"` FormData wrappers |
| `src/modules/catalog/ui/study-form.tsx` | Create | Create/edit form (selects, checkbox flags, multi-select, textarea); defines client `StudyRow` |
| `src/modules/catalog/ui/study-create-dialog.tsx` | Create | Header trigger + `ModalDialog` + `StudyForm` |
| `src/modules/catalog/ui/study-edit-dialog.tsx` | Create | Per-row trigger + pre-filled `StudyForm` |
| `src/modules/catalog/ui/study-table.tsx` | Create | Compact table + `StatusBadge` + row actions |
| `src/components/ui/checkbox.tsx` | Create | New primitive (see UI) |
| `src/app/(app)/configuracion/estudios/page.tsx` | Create | Static route: admin gate + options load + table + create dialog |
| `src/app/(app)/configuracion/page.tsx` | Modify | Append "Estudios" card + `countActiveStudies` |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modify | Widen `CatalogAttemptedAction` with `STUDY_*` (additive) |
| `src/modules/catalog/registry.ts` | Modify | `recipientes.fields.color` (optional text) |
| `src/modules/catalog/schemas.ts` | Modify | `color` in `recipientes` branches (empty→null) |
| `src/modules/catalog/server/catalog-queries.ts` | Modify | `listCatalogRows` recipientes branch includes `color` |
| `src/modules/catalog/server/create-catalog.action.ts` | Modify | recipientes branch writes `color` + audit after |
| `src/modules/catalog/server/update-catalog.action.ts` | Modify | recipientes branch writes `color` + audit before/after |
| `src/modules/catalog/server/submit-create-catalog.action.ts` | Modify | map `color` empty→null for recipientes |
| `src/modules/catalog/server/submit-update-catalog.action.ts` | Modify | same |
| `src/shared/db/errors.ts` | Modify | add `isForeignKeyConstraintViolation` (P2003) |
| `src/shared/db/index.ts` | Modify | export it |
| `src/modules/catalog/study-registry.test.ts` | Create | `STUDY` shape + `CATALOGS` still 5 keys |
| `src/modules/catalog/study-schemas.test.ts` | Create | full/partial payloads, price, booleans, dedupe/min-1 |
| `src/modules/catalog/registry.test.ts` | Modify | recipientes now has `name`+`color` |
| `src/modules/catalog/schemas.test.ts` | Modify | recipientes color accept/null cases |
| `tests/integration/catalog/study-crud.test.ts` | Create | action-level CRUD + audit + isolation (real Neon) |
| `tests/integration/catalog/catalog-crud.test.ts` | Modify | Container color create/update/audit case |
| `tests/e2e/estudios.spec.ts` | Create | hub card, CRUD, edit pre-fill, lifecycle, duplicate, non-admin 404 |

## Interfaces / Contracts

```typescript
// study-registry.ts (client-safe)
export type StudySlug = "estudios";
export interface StudyKindDef {
  slug: StudySlug; label: "Estudios"; entity: "Study";
  actionPrefix: "STUDY"; href: "/configuracion/estudios";
}
export const STUDY: StudyKindDef = { slug: "estudios", label: "Estudios",
  entity: "Study", actionPrefix: "STUDY", href: "/configuracion/estudios" };
export const studyHref = () => "/configuracion/estudios" as const;
```

```typescript
// study-schemas.ts (client-safe)
const price = z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "Precio inválido.");
const flag  = z.preprocess((v) => v === "on" || v === true, z.boolean());
const optId = z.preprocess((v) => (v === "" || v == null ? null : v), z.string().nullable());
const containerIds = z.array(z.string().min(1))
  .transform((ids) => [...new Set(ids)])
  .refine((ids) => ids.length >= 1, "Selecciona al menos un recipiente.");
const base = {
  code: z.string().min(1, "Ingresa el código."),
  name: z.string().min(1, "Ingresa el nombre."),
  area: z.string().min(1, "Ingresa el área."),
  sampleTypeId: z.string().min(1), methodId: z.string().min(1), techniqueId: z.string().min(1),
  equipmentId: optId,
  patientConditions: z.preprocess((v) => (v === "" || v == null ? null : v), z.string().nullable().optional()),
  processDays: z.coerce.number().int().min(0).default(1),
  price, tax: flag.default(false),
  printMethod: flag.default(false), printTechnique: flag.default(false),
  printEquipment: flag.default(false), printSample: flag.default(false),
};
export const studyCreateSchema = z.object({ ...base, containerIds });
export const studyUpdateSchema = z.object({ id: z.string().min(1), ...base, containerIds });
export const studyIdSchema   = z.object({ id: z.string().min(1) });
export type CreateStudyInput = z.input<typeof studyCreateSchema>;
export type UpdateStudyInput = z.input<typeof studyUpdateSchema>;
export type StudyIdInput     = z.input<typeof studyIdSchema>;
```

```typescript
// study-queries.ts (server-only)
export interface SerializedStudyRow {
  id: string; code: string; name: string; area: string;
  sampleType: { id: string; name: string }; method: { id: string; name: string };
  technique: { id: string; name: string }; equipment: { id: string; name: string } | null;
  patientConditions: string | null; processDays: number;
  price: string; // toFixed(2)
  tax: boolean; printMethod: boolean; printTechnique: boolean; printEquipment: boolean; printSample: boolean;
  containers: { id: string; name: string; color: string | null }[];
  isActive: boolean;
}
export interface StudyFormOptions {
  sampleTypes: { id: string; name: string; isActive: boolean }[];
  methods: { id: string; name: string; isActive: boolean }[];
  techniques: { id: string; name: string; isActive: boolean }[];
  equipment: { id: string; name: string; isActive: boolean }[];
  containers: { id: string; name: string; color: string | null; isActive: boolean }[];
}
export async function listStudyRows(ctx: TenantContext): Promise<SerializedStudyRow[]>;
export async function getStudyFormOptions(ctx: TenantContext,
  current?: { sampleTypeId; methodId; techniqueId; equipmentId; containerIds: string[] },
): Promise<StudyFormOptions>; // active-only + current ids labeled "(inactivo)"
export async function countActiveStudies(ctx: TenantContext): Promise<number>;
```

```typescript
// plain actions (server-only)
createStudy(input: CreateStudyInput, request: CurrentActorRequest): Promise<{ id: string }>;
updateStudy(input: UpdateStudyInput, request: CurrentActorRequest): Promise<{ id: string }>;
deactivateStudy(input: StudyIdInput, request: CurrentActorRequest): Promise<{ id: string }>;
reactivateStudy(input: StudyIdInput, request: CurrentActorRequest): Promise<{ id: string }>;
// wrappers ("use server")
export interface SubmitStudyResult { ok: boolean; message?: string; fieldErrors?: Record<string, string>; }
submitCreateStudy(formData: FormData): Promise<SubmitStudyResult>; // + update/deactivate/reactivate
```

Client-safe `StudyRow` (defined in `study-form.tsx`, structurally identical to `SerializedStudyRow`
plus `containerIds: string[]` for edit pre-selection and `sampleTypeId/methodId/techniqueId/equipmentId`
string ids for `defaultValue` — mirroring the `CatalogRow` twin pattern).

## Data Flow

```
CREATE (submit-create-study.action.ts → create-study.action.ts)
  headers() → tenantId (UNRESOLVED_TENANT→error) → requestId
  FormData → CreateStudyInput  (containerIds = formData.getAll("containerIds"),
                                 equipmentId ""→null, patientConditions ""→null, flags "on"/absent)
  studyCreateSchema.safeParse → 400 + z.flattenError on failure
  requireCatalogAdmin(request, fn, { entity:"Study", attemptedAction:"STUDY_CREATE" })
  transaction({ tenantId, role }, async (tx) =>          ◀── ONE transaction (AD-3/AD-10)
    1. row = tx.study.create({ data: { tenantId, ...scalars, price: <string> } })
    2. tx.studyContainer.createMany({ data: containerIds.map(id => ({ tenantId, studyId: row.id, containerId: id })) })
    3. writeAuditLog(tx, { entity:"Study", entityId:row.id, action:"STUDY_CREATED",
                           before:null, after:{ ...scalars, price: row.price.toFixed(2),
                                                containerIds: [...ids].sort() } })
  )
  catch isUniqueConstraintViolation → AppError CODE_IN_USE 409
  catch isForeignKeyConstraintViolation → AppError VALIDATION_ERROR 400
  revalidatePath("/configuracion"); revalidatePath("/configuracion/estudios")
```

```
UPDATE (replace links atomically)
  studyUpdateSchema.safeParse → 400
  requireCatalogAdmin(... { attemptedAction:"STUDY_UPDATE", entityId })
  transaction(async (tx) =>
    existing = tx.study.findUnique({ where:{ id } })        → 404 if null (RLS hides cross-tenant)
    tx.studyContainer.deleteMany({ where:{ studyId: id, tenantId } })   // join has no timestamps/identity
    tx.studyContainer.createMany({ data: ids.map(...) })
    updated = tx.study.update({ where:{ id }, data:{ ...scalars } })
    writeAuditLog(tx, { action:"STUDY_UPDATED",
      before:{ ...existingScalars, containerIds: sortedExisting },
      after: { ...updatedScalars, containerIds: sortedIds } })
  )
  catch P2002 → 409; catch P2003 → 400

DEACTIVATE / REACTIVATE (no-op branch)
  existing = tx.study.findUnique({ where:{ id } }) → 404 if null
  if (!existing.isActive) return { id }              // NO-OP: skip mutation AND audit
  tx.study.update({ data:{ isActive:false } })
  writeAuditLog(tx, { action:"STUDY_DEACTIVATED", before:{isActive:true}, after:{isActive:false} })
```

## UI Composition

- **Form fields**: code, name, area (inputs); sampleType/method/technique/equipment (native `Select`,
  equipment optional with empty option); patientConditions (`<textarea>` — no primitive, use plain
  `<textarea className>` inside `Field`); processDays (number input); price (text); tax + 4 print
  flags (checkboxes); containers (native `<select multiple>` — `formData.getAll("containerIds")`).
- **`Checkbox` primitive (new)**: no checkbox primitive exists; add
  `src/components/ui/checkbox.tsx` (styled like `input.tsx`/`select.tsx`, native `<input
  type="checkbox">`, `data-slot="checkbox"`) so the five boolean flags render consistently and are
  e2e-driveable via `check()`/`uncheck()`. Alternative (raw `<input type="checkbox">` inline) rejected
  as it breaks the shared-field visual contract.
- **Dialogs**: `StudyCreateDialog` / `StudyEditDialog` mirror `catalog-create/edit-dialog.tsx`
  (`ModalDialog` + form, auto-close on `state.ok`, uncontrolled `defaultValue` pre-fill).
- **Compact table columns** (full 14-column table unusable): Código · Nombre · Área · Muestra ·
  Método · Técnica · Equipo · Recipientes (names joined) · Precio · IVA · Estado · Acciones. Print
  flags / processDays / patientConditions stay form-only. Row actions = Editar / Desactivar / Reactivar.
- **Hub**: `page.tsx` builds `CONFIGURACION_CARDS = [...CATALOGS cards, STUDY card]`, appends
  `countActiveStudies(ctx)` alongside `getCatalogStats`.

## Container.color in the generic 2.1 engine

Add `color: { label: "Color", type: "text", required: false }` to `CATALOGS.recipientes.fields`
(`registry.ts:76-82`); `CatalogFieldDef.type` already supports `text`. Blast radius:

1. `registry.test.ts:36-43` — "single name field" loop must exempt `recipientes` (now `name`+`color`).
2. `schemas.ts` — `recipientes` branches of both schemas add
   `color: z.preprocess(v => (v === "" || v == null ? null : v), z.string().nullable().optional())`.
3. `catalog-queries.ts` recipientes branch → `values: { name: r.name, color: r.color }`.
4. `create/update-catalog.action.ts` recipientes branch → write `color: data.color ?? null`; audit
   `after`/`before` include `color`.
5. `submit-create/update-catalog.action.ts` map `color` empty→null for recipientes.
6. Generic `CatalogForm`/`CatalogTable` render it automatically (registry-driven) — no component change.
7. Tests: `schemas.test.ts` color accept/null; `catalog-crud.test.ts` color create + `CONTAINER_UPDATED`
   before/after color case.

**No migration/grant/RLS change**: `container.color` column exists (slice 1/2); Postgres
`GRANT ... ON "container"` is table-level and covers new columns; the `tenant_isolation` policy is
per-table. AD-21 / catalog-administration spec "Color authoring MUST NOT require a new GRANT".

## RLS / AD-3 path

Every read goes through `scoped(ctx)`; every mutation (study row, join rows, audit) runs inside one
`transaction({ tenantId, role }, fn)`. No bare `prisma.study` / `prisma.studyContainer` access exists.
Cross-tenant `findUnique({ where:{ id } })` returns `null` under RLS → mapped 404. Cross-tenant
catalog/container ids are rejected by the composite FKs (23503) → `isForeignKeyConstraintViolation` → 400.

## Testing Strategy (Strict TDD)

| Layer | Focus | Command |
|---|---|---|
| Unit | `STUDY` shape; `CATALOGS` still exactly 5 keys; schema full/partial, price regex, `""`→null equipment, `"on"`/absent flags, dedupe + `min(1)` containers; color null | `npx vitest run src/modules/catalog/study-registry.test.ts src/modules/catalog/study-schemas.test.ts src/modules/catalog/registry.test.ts src/modules/catalog/schemas.test.ts` |
| Integration | create atomic + `STUDY_CREATED` + N join rows; dup code 409; same code cross-tenant OK; update replace+dedupe + before/after `containerIds`; equipment null; Decimal fidelity; deactivate/reactivate + no-op; non-admin 403 `CATALOG_ADMIN_ACTION_DENIED`; tampered cross-tenant id → 400; zero containers → 400; color in `catalog-crud.test.ts` | `npx vitest run --config vitest.integration.config.ts tests/integration/catalog/study-crud.test.ts tests/integration/catalog/catalog-crud.test.ts` (real Neon branch, serial) |
| E2E | hub card, create (assert selects not free text), edit pre-fill, lifecycle badge, duplicate error, non-admin 404 | manual: `npx tsx scripts/e2e/start-server.ts` then `$env:E2E_REUSE_SERVER=1; npx playwright test tests/e2e/estudios.spec.ts` (Windows `webServer` spawn hangs) |
| Gates | type + build | `npx tsc --noEmit`; `npx next build` |

## Review Workload Forecast

Estimated ~2,150 authored lines (incl. tests) — above the 400-line budget → chained PRs.

**Decision needed before apply: Yes · Chained PRs recommended: Yes · 400-line budget risk: High**

| PR | Slice (start → finish, autonomous) | Est. lines | Rollback |
|---|---|---|---|
| 1 | `study-registry.ts` + `study-schemas.ts` + unit tests | ~230 | `git revert` |
| 2a | `study-queries.ts` + 4 plain actions | ~570 | `git revert` |
| 2b | `tests/integration/catalog/study-crud.test.ts` (+ `errors.ts` P2003) | ~380 | `git revert` |
| 3 | 4 `"use server"` submit wrappers | ~160 | `git revert` |
| 4 | `study-form/dialogs/table.tsx` + `checkbox.tsx` | ~420 | `git revert` |
| 5 | `Container.color` generic-engine changes + test updates | ~220 | `git revert` |
| 6 | `/configuracion/estudios` route + hub card + e2e | ~280 | `git revert` |

PRs 2a and 4 are the budget risks; split before deleting tests. `size:exception` acceptable for
PR 4 (UI + primitive) if the alternative is removing coverage.

## Migration / Rollout

No migration. Rollback = `git revert` (pure addition; optionally delete `entity:"Study"` audit rows).

## Risks / Deviations & Open Questions

- **Deviation (surface, not resolve):** the `study-catalog` spec's "cross-tenant reference
  structurally impossible" already required composite FKs (ADR-3, shipped); this design only
  *translates* the resulting P2003 to 400.
- **Risks:** wide form (mitigated by compact table); M2M replace loses identity (acceptable — no
  timestamps); Decimal serialization (string in/out); `z.coerce.boolean()` trap (explicit preprocess);
  Neon branch cap + Windows Playwright hang (manual e2e).
- **Open questions (non-blocking):**
  - [ ] Compact table column set (Código/Nombre/Área/Muestra/Método/Técnica/Equipo/Recipientes/Precio/IVA/Estado) — confirm with UX.
  - [ ] `Checkbox` primitive vs raw `<input type="checkbox">` (design picks a shared primitive).
  - [ ] `color` free-text length/shape validation (spec forbids hex-only; exact max length TBD at apply).
  - [ ] Tax-inclusive vs exclusive price — still open (NFR-9/D3, deferred to Epic 6).
