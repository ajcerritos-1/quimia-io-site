# Proposal: Study Catalog CRUD (Story 2.2, Slice 2/2)

## Intent

Labs cannot author the billable study catalog: nothing references `Study`, Recipientes exposes only `name`, and Epic 6 printing has no color source. This change ships the Study admin CRUD surface plus `Container.color` authoring.

## Scope

### In Scope
- `STUDY` registry + `studyHref()`; Zod schemas; queries; 4 actions + 4 `"use server"` wrappers.
- `STUDY_*` audit, atomic in the mutation.
- Study form/dialogs/table; `/configuracion/estudios` route; hub card.
- `Container.color` authoring in Recipientes.
- Unit + integration + e2e tests.

### Out of Scope
- Study↔Analyte links (2.3); packages (2.5); orders/labels (Epic 6).
- Schema/migration changes — slice 1/2 shipped them.

## Capabilities

### New Capabilities
- `study-administration`: admin-only CRUD for `Study` (registry, validation, queries, audit, route, hub card).

### Modified Capabilities
- `catalog-administration`: Recipientes (Container) gains optional `color`, revising the clause that non-Equipment catalogs expose `name` only.

## Approach

Option 3: Study-specific files in `src/modules/catalog/` with a separate `STUDY` definition + static `/configuracion/estudios` route; `CATALOGS`/`CatalogSlug`/2.1 tests untouched. Active-only selects; M2M ≥1 deduped; `price` as string; explicit boolean parse; audit includes sorted `containerIds`. RLS-safe `scoped()`/`transaction()`; duplicate code → 409; P2003 → 400. Chained PRs (5–6).

## Affected Areas

| Area | Impact |
|------|--------|
| `src/modules/catalog/study-*.ts` (registry/schemas/queries/actions/wrappers/UI) + unit tests | New |
| `src/app/(app)/configuracion/estudios/page.tsx` | New |
| `src/modules/catalog/server/require-catalog-admin.ts` | Modified (`STUDY_*`) |
| `src/modules/catalog/{registry,server/catalog-queries,catalog-actions}` | Modified (`color`) |
| `src/app/(app)/configuracion/page.tsx` | Modified (hub card) |
| `src/shared/db/errors.ts` | Modified (P2003→400) |
| `tests/integration/catalog/study-crud.test.ts`, `tests/e2e/estudios.spec.ts` | New |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Wide form/table | Med | Compact table |
| M2M replace loses identity | Med | dedupe first |
| `Decimal` not serializable | Med | `toFixed(2)` out, string in |
| `z.coerce.boolean()` trap | Med | explicit `"on"` parse |
| P2003 → 500 | Med | map 400 |
| ~1,800–2,300 lines | High | 5–6 chained PRs |

## Rollback Plan

`git revert` — pure addition, no schema/migration here (slice 1/2 shipped them). Optionally delete `entity:"Study"` audit rows.

## Dependencies

- `study-schema` (slice 1/2) complete: `Study`, `StudyContainer`, `Container.color` + migration.
- Reused: `scoped()`/`transaction()`, `writeAuditLog`, `requireCatalogAdmin`, UI primitives, harness.

## Success Criteria

- [ ] CRUD works on `/configuracion/estudios` with atomic `STUDY_*` audit.
- [ ] Active-only selects; current refs on edit; ≥1 deduped container.
- [ ] Duplicate code → 409; tampered id → 400; non-admin → 404.
- [ ] Recipientes authors `color` (Epic 6 source).
- [ ] `vitest`, `tsc --noEmit`, `next build` green; e2e passes.

## Proposal question round

Assumptions (not blocking): `color` free text (format deferred); P2003→400 added; native multi-select over checkbox grid; denial action stays `CATALOG_ADMIN_ACTION_DENIED`.
