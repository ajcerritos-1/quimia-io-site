# Delta for Catalog Administration

## MODIFIED Requirements

### Requirement: Hub Page Lists All Five Catalog Kinds With Active Counts

The `/configuracion` hub page MUST render five catalog-kind cards, one per
catalog kind, each showing its Spanish label and the count of active items. The
labels MUST be "Métodos", "Técnicas", "Equipos", "Recipientes", and "Tipos de
Muestra". Each card MUST link to the corresponding per-catalog CRUD page. When a
catalog has zero active items, the card MUST show "0 elementos". The hub MUST
additionally render the "Estudios" card defined by `study-administration`, the
"Analitos" card defined by `analyte-administration`, the "Paquetes" card
defined by `package-administration`, and the "Plantilla PDF" card defined by
`pdf-header-administration`; the five-card contract applies to catalog kinds
and MUST NOT be read as prohibiting those additional cards.
(Previously: the hub additionally rendered the "Estudios" card, the "Analitos"
card, and the "Paquetes" card beside the five catalog cards.)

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

#### Scenario: Estudios, Analitos, Paquetes, and Plantilla PDF cards coexist with the five catalog cards

- GIVEN an admin on `/configuracion`
- WHEN the page is rendered
- THEN the five catalog cards, the "Estudios" card, the "Analitos" card, the "Paquetes" card, and the "Plantilla PDF" card are all present
