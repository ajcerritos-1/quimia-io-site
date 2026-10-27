# Delta for Catalog Administration

## MODIFIED Requirements

### Requirement: Equipment Form Field Contract

The Equipment catalog form MUST require `name`, `model`, and `serialNumber`, and
MUST render `calibrationDate` as an optional date picker. The Recipientes
(Container) form MUST require `name` and MUST expose an optional free-text
`color` field (tube colour, e.g. "lila"). The three other catalogs MUST require
`name` only and MUST NOT expose `model`, `serialNumber`, `calibrationDate`, or
`color`.
(Previously: the four non-Equipment catalogs required `name` only; Recipientes
had no `color` field.)

#### Scenario: Equipment requires the full field set

- GIVEN an admin on `/configuracion/equipos`
- WHEN the create form is rendered
- THEN `name`, `model`, and `serialNumber` are required and `calibrationDate` is an optional date picker

#### Scenario: Uniform catalogs expose name only

- GIVEN an admin on `/configuracion/metodos`
- WHEN the create form is rendered
- THEN only the `name` field is exposed and no `color` field appears

#### Scenario: Recipientes exposes optional color

- GIVEN an admin on `/configuracion/recipientes`
- WHEN the create form is rendered
- THEN `name` is required and an optional free-text `color` field is exposed

#### Scenario: Recipientes color may be left empty

- GIVEN an admin creates a non-tube container such as "Frasco"
- WHEN the form is submitted without a color
- THEN the container is accepted with no color value

### Requirement: Hub Page Lists All Five Catalog Kinds With Active Counts

The `/configuracion` hub page MUST render five catalog-kind cards, one per
catalog kind, each showing its Spanish label and the count of active items. The
labels MUST be "Métodos", "Técnicas", "Equipos", "Recipientes", and "Tipos de
Muestra". Each card MUST link to the corresponding per-catalog CRUD page. When a
catalog has zero active items, the card MUST show "0 elementos". The hub MUST
additionally render the "Estudios" card defined by `study-administration`; the
five-card contract applies to catalog kinds and MUST NOT be read as prohibiting
that sixth card.
(Previously: the hub rendered exactly five cards with no provision for an
Estudios card.)

#### Scenario: Hub renders five catalog-kind cards

- GIVEN an admin on `/configuracion`
- WHEN the page is rendered
- THEN five catalog cards appear with labels "Métodos", "Técnicas", "Equipos", "Recipientes", "Tipos de Muestra"

#### Scenario: Card links to its catalog page

- GIVEN the hub page rendered
- WHEN the "Métodos" card is activated
- THEN navigation goes to `/configuracion/metodos`

#### Scenario: Active count is shown per catalog

- GIVEN the `Method` catalog has 3 active rows
- WHEN the hub page is rendered
- THEN the "Métodos" card shows the count 3

#### Scenario: Empty catalog shows zero

- GIVEN the `Equipment` catalog has no active rows
- WHEN the hub page is rendered
- THEN the "Equipos" card shows "0 elementos"

#### Scenario: Estudios card coexists with the five catalog cards

- GIVEN an admin on `/configuracion`
- WHEN the page is rendered
- THEN the five catalog cards and the "Estudios" card are all present

## ADDED Requirements

### Requirement: Container Color Authoring

The system MUST persist an optional free-text `color` on a Container and MUST
store NULL when the submitted value is empty. Non-tube containers MAY leave
`color` empty. The Recipientes table MUST display the color. A
`CONTAINER_UPDATED` audit entry MUST include the `before`/`after` color values.
Validation MUST be limited to free-text length and shape; no hexadecimal format
requirement MAY be imposed. Color authoring MUST NOT require a new `GRANT` or a
new RLS policy — the existing table-level grant and tenant isolation policy cover
the column, and all reads/writes remain tenant-scoped (AD-2/AD-3).

#### Scenario: Create persists color and shows it in the table

- GIVEN an admin creates Container "tubo lila EDTA" with color "lila"
- WHEN the create commits and the table reloads
- THEN the row stores `color` "lila" and the Recipientes table displays "lila"

#### Scenario: Empty color is stored as NULL

- GIVEN an admin submits a Container with an empty color
- WHEN the create commits
- THEN `color` is NULL

#### Scenario: Update audit includes before and after color

- GIVEN Container "tubo EDTA" has color "lila"
- WHEN an admin changes it to "rojo"
- THEN a `CONTAINER_UPDATED` audit entry records `before.color` "lila" and `after.color` "rojo"

#### Scenario: Any free-text color is accepted

- GIVEN an admin submits color "azul cielo"
- WHEN the form is saved
- THEN the value is accepted without a hexadecimal-format check

#### Scenario: Existing tenant isolation still applies

- GIVEN tenant A and tenant B each have Containers with colors
- WHEN tenant A lists Recipientes
- THEN only tenant A's rows and colors appear
