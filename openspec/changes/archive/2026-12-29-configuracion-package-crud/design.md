# Design: Package/Profile CRUD (Story 2.5, Slice 2/2)

> Technical design for the admin authoring surface of `Package` inside
> `/configuracion`: client-safe registry + Zod schemas, tenant-scoped queries,
> four audited actions, four `"use server"` wrappers, client form/dialogs/table,
> static `/configuracion/paquetes` route, and the eighth hub card. Slice 1/2
> (`package-schema`) ships the tables, composite FKs, and RLS. Every structural
> decision traces to a bound AD in `ARCHITECTURE-SPINE.md`.

## Technical Approach

Mirror the Study CRUD slice (`configuracion-study-crud`). A separate
`package-registry.ts` (zero imports, client-safe) keeps `CATALOGS` at five
keys. `package-schemas.ts` imports only `zod` and defines create/update/id
contracts with a deduped `studyIds` array requiring at least two distinct
studies. Server queries in `package-queries.ts` run through `scoped(ctx)`
only and serialize `price` with `toFixed(2)`. Plain actions follow
`parse → requireCatalogAdmin → transaction → writeAuditLog` and map P2002 →
409 `CODE_IN_USE`, P2003 → 400 `VALIDATION_ERROR`, missing/cross-tenant id →
404. Thin file-level `"use server"` wrappers map FormData → input and
`AppError` → `SubmitPackageResult`, revalidating `/configuracion/paquetes` and
`/configuracion`. The client form/dialogs/table mirror Study, and the static
page runs the admin gate before an explicit `<Suspense>` (no route-level
`loading.tsx`, so non-admin is a real 404 — Story 2.3 soft-404 fix).

## Architecture Decisions

| Decision | Choice | Alternatives rejected | Rationale / AD |
|---|---|---|---|
| Registry separation | `PACKAGE = { slug:"paquetes", label:"Paquetes", entity:"Package", actionPrefix:"PACKAGE", href:"/configuracion/paquetes" }` in `package-registry.ts` | adding a sixth key to `CATALOGS` | `CATALOGS` is the five-kind generic text/date engine (AD-1/Analyte/Study precedent); Package has selects, M2M, Decimal and booleans |
| Client-safe schemas | `package-schemas.ts` imports only `zod`; `price` regex `^\d{1,8}(\.\d{1,2})?$`; `studyIds` dedupe + ≥2 refine; `patientConditions` `""`/null → null; `processDays` coerced int ≥ 0 default 1 | decimal as JS number; `z.coerce.boolean()` (no booleans here) | Avoids float rounding; matches `Decimal(10,2)`; same contract client and server (AD-3: no Prisma in client bundle) |
| Minimum studies | At least 2 distinct studies required on create and update | ≥1; DB trigger | Story 2.5 AC: bundle (≥2) existing studies sold as one package; single-study package is redundant; app-level rule mirrors StudyContainer ≥1 |
| Queries | `listPackageRows(ctx)` name-ordered, `price.toFixed(2)` string, studies `{id, code, name}` name-ordered; `getPackageFormOptions(ctx, current?)` active-only + current ids labeled `(inactivo)`; `countActivePackages(ctx)` | nested per-row queries; returning Prisma Decimals | Mirrors `study-queries.ts`; Decimal is not serializable across RSC; deterministic ordering |
| Actions + audit | One `transaction()` per mutation; `writeAuditLog` entity `"Package"`, entityId package id, actions `PACKAGE_CREATED/UPDATED/DEACTIVATED/REACTIVATED`; snapshots `{code,name,patientConditions,processDays,price: toFixed(2),studyIds: sorted}`; lifecycle snapshots `{isActive}` with no-op skip | separate link mutation actions | Atomic audit AD-4/AD-10; mirrors Study; sorted `studyIds` make before/after deterministic |
| M2M update | Read existing links (for before snapshot), `deleteMany({packageId, tenantId})`, `createMany` deduped sorted links, then update scalars — all in the same transaction | diff-based link updates | Join has no timestamps or identity; Study precedent; dedupe guarantees unique links |
| Error mapping | P2002 → 409 `CODE_IN_USE` "Ya existe un paquete con este código."; P2003 → 400 `VALIDATION_ERROR` "La referencia seleccionada no es válida."; missing/cross-tenant → 404 "Paquete no encontrado." | raw 500 | Cross-tenant study ids rejected by composite FKs surface as 400, never 500 |
| Guard + denial audit | Extend `CatalogAttemptedAction` with `PACKAGE_CREATE/UPDATE/DEACTIVATE/REACTIVATE`; entity `"Package"`; denial action `CATALOG_ADMIN_ACTION_DENIED` | reuse `STUDY_*`/`CATALOG_*` | Accurate attempted action (AD-10/FR-3) |
| UI route/table | Static `/configuracion/paquetes`; guard before `<Suspense>`; table columns Código · Nombre · Estudios · Días de proceso · Precio · Estado · Acciones; `Package` lucide icon on the 8th hub card | dynamic `[catalog]` slug; modal-only surface | Static route wins over catch-all and keeps unknown-slug 404; compact table mirrors Study/Analyte; guard-before-Suspense avoids soft-404 regression |
| Form UX | Uncontrolled `defaultValue`/`defaultSelected`, native multiple `<select name="studyIds">`, client `safeParse` before server action, `useActionState`, `useEffect(state.ok)` auto-close, inactive current studies merged client-side with `(inactivo)` suffix | controlled state synced from props | Mirrors `study-form.tsx`; shared server helper also supports current ids |
| Hub card | Append eighth card "Paquetes" with `countActivePackages(ctx)` alongside the 7 existing cards; `0 elementos` when zero | separate route/nav item | Configuración nav entry already covers sub-routes; UX source lists "Paquetes" under Configuración |

## Interfaces / Contracts

```ts
// package-registry.ts (client-safe, zero imports)
export type PackageSlug = "paquetes";
export interface PackageKindDef {
  slug: PackageSlug;
  label: "Paquetes";
  entity: "Package";
  actionPrefix: "PACKAGE";
  href: "/configuracion/paquetes";
}
export const PACKAGE: PackageKindDef;
export const packageHref = () => "/configuracion/paquetes" as const;
```

```ts
// package-schemas.ts (client-safe, imports only zod)
export const packageCreateSchema = z.object({
  code: z.string().min(1, "Ingresa el código."),
  name: z.string().min(1, "Ingresa el nombre."),
  patientConditions: optionalText,
  processDays: z.coerce.number().int().min(0).default(1),
  price: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/, "Precio inválido."),
  studyIds: z.array(z.string().min(1)).transform(dedupe).refine(ids => ids.length >= 2, "Selecciona al menos dos estudios."),
});
export const packageUpdateSchema = z.object({ id: z.string().min(1), ...same fields });
export const packageIdSchema = z.object({ id: z.string().min(1) });
```

```ts
// server/package-queries.ts (server-only, scoped)
export interface SerializedPackageRow {
  id: string; code: string; name: string; patientConditions: string | null;
  processDays: number; price: string; studies: { id: string; code: string; name: string }[];
  isActive: boolean;
}
export interface PackageFormOption { id: string; code: string; name: string; isActive: boolean; }
export interface PackageFormOptions { studies: PackageFormOption[]; }
export async function listPackageRows(ctx: TenantContext): Promise<SerializedPackageRow[]>;
export async function getPackageFormOptions(ctx: TenantContext, current?: { studyIds: string[] }): Promise<PackageFormOptions>;
export async function countActivePackages(ctx: TenantContext): Promise<number>;
```

Actions:

- `createPackage(input, request): Promise<{ id: string }>` — parse (400
  `VALIDATION_ERROR` "Datos del paquete inválidos."), guard entity `"Package"`
  attempted `PACKAGE_CREATE`, transaction: create `Package`, dedupe+sort
  `studyIds`, `tx.packageStudy.createMany`, audit `PACKAGE_CREATED`
  (`before: null`); P2002 → 409 `CODE_IN_USE`; P2003 → 400 `VALIDATION_ERROR`.
- `updatePackage(input, request): Promise<{ id: string }>` — parse, guard
  `PACKAGE_UPDATE` + `entityId`, transaction: `findUnique` → 404, read existing
  links for before snapshot, delete links, create deduped sorted links, update
  scalars, audit `PACKAGE_UPDATED` before/after; same error mapping.
- `deactivatePackage` / `reactivatePackage(input {id}, request)` — parse id,
  guard `PACKAGE_DEACTIVATE`/`PACKAGE_REACTIVATE` + entityId, transaction:
  `findUnique` → 404, no-op if already in state, update `isActive`, audit
  `PACKAGE_DEACTIVATED`/`PACKAGE_REACTIVATED` with `{isActive}` before/after.

Wrappers (`"use server"`, own files): `headers()` → tenantId
(`UNRESOLVED_TENANT` → `{ ok:false, message:"No se pudo resolver el tenant." }`)
+ requestId; map FormData scalars (`code`, `name`, `patientConditions`
`""`→null, raw `processDays`, raw `price`) + `studyIds = formData.getAll("studyIds").map(String)`; call action; `AppError` →
`SubmitPackageResult { ok, message?, fieldErrors? }`; on success
`revalidatePath("/configuracion/paquetes")` + `revalidatePath("/configuracion")`.

## Sequence: Create Package With Two Studies + Audit

```mermaid
sequenceDiagram
  participant U as Admin (browser)
  participant F as PackageForm (client)
  participant W as submitCreatePackage ("use server")
  participant A as createPackage (server)
  participant G as requireCatalogAdmin
  participant DB as transaction (scoped) + RLS
  U->>F: Fill code/name/conditions/days/price, select 2 studies, click "Crear paquete"
  F->>F: packageCreateSchema.safeParse (>=2 distinct studies)
  F->>W: FormData
  W->>A: input + request
  A->>A: Zod parse
  A->>G: requireCatalogAdmin(entity "Package", attemptedAction PACKAGE_CREATE)
  alt non-admin
    G->>DB: writeAuditLog(CATALOG_ADMIN_ACTION_DENIED)
    G-->>A: 403
  else admin
    A->>DB: transaction: package.create + packageStudy.createMany(studyIds) + writeAuditLog(PACKAGE_CREATED, before null, after snapshot)
    DB-->>A: commit
    A-->>W: { id }
    W->>W: revalidatePath("/configuracion/paquetes") + ("/configuracion")
    W-->>F: { ok: true }
    F->>U: dialog closes; table shows new package row
  end
```

## File Changes

| File | Action | Purpose |
|---|---|---|
| `src/modules/catalog/package-registry.ts` + `.test.ts` | Create | Registry entry, `packageHref`, `CATALOGS` stays 5 keys |
| `src/modules/catalog/package-schemas.ts` + `.test.ts` | Create | Client-safe Zod create/update/id contracts |
| `src/modules/catalog/server/package-queries.ts` | Create | Scoped list/options/count reads, decimal strings |
| `src/modules/catalog/server/{create,update,deactivate,reactivate}-package.action.ts` | Create | Plain audited actions |
| `src/modules/catalog/server/submit-{create,update,deactivate,reactivate}-package.action.ts` | Create | `"use server"` FormData wrappers |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modify | `PACKAGE_*` attempted action union |
| `src/modules/catalog/ui/package-form.tsx` | Create | Client create/edit form |
| `src/modules/catalog/ui/package-create-dialog.tsx`, `package-edit-dialog.tsx` | Create | Modal dialogs |
| `src/modules/catalog/ui/package-table.tsx` | Create | Compact table + lifecycle buttons + empty state |
| `src/app/(app)/configuracion/paquetes/page.tsx` | Create | Static admin-gated route, guard before Suspense |
| `src/app/(app)/configuracion/page.tsx` | Modify | Eighth "Paquetes" card + count |
| `tests/integration/catalog/package-crud.test.ts` | Create | Real-DB action/audit/lifecycle/queries tests |
| `tests/e2e/paquetes.spec.ts` | Create | Browser flow + hub card + gates |
| `tests/e2e/configuracion.spec.ts` | Modify | Hub labels + `0 elementos` count 7 → 8 |

## Testing Strategy (strict TDD: RED first)

- Unit: `package-registry.test.ts` (locked definition, href, CATALOGS 5 keys),
  `package-schemas.test.ts` (valid payload, required fields, price regex,
  processDays defaults/bounds, patientConditions null normalization, studyIds
  dedupe and ≥2 rule, update requires id).
- Integration (`package-crud.test.ts`, real Postgres, no mocks, one sign-in per
  role): create with two studies + audit; defaults; price round-trip; duplicate
  code 409/no audit; same code other tenant; duplicate name; update replaces +
  dedupes links with before/after audit; 404 unknown/cross-tenant; <2 studies
  400; tampered cross-tenant study 400; non-admin 403 + denial audit for all
  four actions; lifecycle deactivate/reactivate/no-op/404; list tenant-scoped,
  name-ordered, price string, studies labels; options active-only + current
  inactive `(inactivo)`; countActivePackages.
- E2E (`paquetes.spec.ts`): hub card active count; create via UI with two
  studies; edit pre-fill + change; deactivate/reactivate badges; duplicate code
  inline error keeps dialog open; inactive current study labeled `(inactivo)`;
  non-admin 404; unauthenticated redirect; existing `configuracion.spec.ts`
  updated for 8 cards / 8 × "0 elementos".
- Gates: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`,
  `npx next build`, targeted integration on disposable DB/role, full Playwright
  e2e.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Existing hub e2e breaks | High | Update `configuracion.spec.ts` count/labels; full e2e run |
| Audit snapshot Decimal or order drift | Med | `toFixed(2)` strings + sorted `studyIds`; integration asserts exact snapshots |
| Soft-404 on new route | Med | Guard before explicit `<Suspense>`, no `loading.tsx`; e2e asserts 404 status |
| Inactive study silently dropped on edit | Med | Server + client merge current study options with `(inactivo)`; e2e test |
| M2M update loses links on error | Low | Single transaction; rollback on P2003/P2002; test proves row unchanged |

## Rollback Plan

`git revert` this slice; `Package`/`PackageStudy` schema (slice 1/2) stays
unused. Optionally delete `entity: "Package"` audit rows as owner (append-only
audit otherwise keeps history). No schema rollback needed.
