# Quimia IO

Sistema de Información de Laboratorio (LIS) para laboratorios clínicos en México: SaaS multi-tenant, PWA y mobile-first, con interfaz en español (México) y montos en MXN.

- **Fase 1:** sistema completo para el laboratorio del primer cliente (17 semanas, presupuesto fijo).
- **Fase 2:** plataforma SaaS replicable por laboratorio como `labname.quimiaio.com`.
- **Fase 3:** backlog (citas/agenda, imagenología, apps nativas, modo offline).

Diferenciadores del producto: el **Pipeline Kanban** de órdenes con alertas por tiempo (45/90 min) y los **rangos de referencia ajustados por altitud/edad/sexo**.

> Documentación de referencia: [`documentation/quimiaio-prompt-maestro.md`](documentation/quimiaio-prompt-maestro.md) (spec funcional v2.0), [`_bmad-output/planning-artifacts/prds/`](_bmad-output/planning-artifacts/prds/) (PRD), [`_bmad-output/planning-artifacts/architecture/`](_bmad-output/planning-artifacts/architecture/) (Architecture Spine, AD-1 a AD-21), [`_bmad-output/planning-artifacts/epics.md`](_bmad-output/planning-artifacts/epics.md) (épicas y stories) y [`openspec/`](openspec/) (specs y cambios SDD archivados).

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 16 (App Router) |
| Lenguaje | TypeScript 6, `strict` |
| UI | Tailwind CSS v4 + shadcn/ui sobre Base UI |
| Base de datos | PostgreSQL en Neon con Row-Level Security (`FORCE ROW LEVEL SECURITY`) |
| ORM | Prisma 7 + `@prisma/adapter-pg` |
| Autenticación | Better Auth (sesiones por tenant, cookie firmada) |
| Validación | Zod 4 |
| Logging | pino (JSON estructurado con `tenant_id` / `request_id`) |
| Tests | Vitest (unitarias e integración) + Playwright (e2e) |
| Deploy | Vercel |

## Arquitectura

Monolito modular por *vertical slices*: cada dominio vive en `src/modules/<nombre>/` y es dueño de sus modelos Prisma, server actions y lógica de dominio. El acceso entre módulos es solo mediante interfaces explícitas (AD-1).

- **Acceso a BD:** única vía a través del wrapper de `src/shared/db`, con dos modos (AD-3):
  - `scoped()` — modo por defecto; abre la transacción y fija `app.tenant_id` / `app.role` con `SET LOCAL` antes de cualquier query, para que apliquen las políticas RLS.
  - `bootstrap` — solo para resolver el tenant antes de que exista sesión (subdominio, token de portal, API key de instrumento), seguido de inmediato de una transacción `scoped()`.
  - Las queries directas con `prisma.<modelo>` fuera del wrapper están prohibidas.
- **Roles y RLS:** el rol de ejecución `quimia_app` (no owner, sin privilegios de DDL) es el único que usa la app en runtime; las migraciones corren con el rol owner (`DIRECT_DATABASE_URL`). Prisma CLI no carga `.env` automáticamente: `prisma.config.ts` lo hace con `@next/env`.
- **Auditoría:** `audit_log` es inmutable a nivel Postgres (el rol de la app solo tiene `SELECT`/`INSERT`); toda escritura pasa por `writeAuditLog()` del wrapper (AD-10).
- **Autenticación:** Better Auth es el único gestor de sesión/contraseña (AD-8). Unicidad de `email` y `nickname` por `(tenantId, email)` / `(tenantId, nickname)`.
- **Multi-tenant:** el tenant se resuelve en `src/middleware.ts` a partir del subdominio (`{lab}.quimiaio.com` en prod, `{lab}.localhost:3000` en local) y se propaga por headers `x-tenant-id` / `x-request-id`. También rechaza ahí sesiones de un tenant reproducidas contra otro host.
- **Interfacing de equipos (Fase posterior):** los analizadores Mindray (BC-5150, BS-240Pro) se integran con un agente local Node 24 por instrumento que empuja resultados por HTTPS saliente con API key + firma HMAC (AD-5, AD-7).

## Estructura del repositorio

```
src/
  app/                    Rutas Next.js (App Router)
    page.tsx              Landing pública en `/`
    sign-in/              Inicio de sesión
    (app)/                Shell autenticado: `/inicio`, `/usuarios`, `/configuracion`, `/configuracion/[catalog]`, `/configuracion/estudios`, `/configuracion/analitos`
    api/auth/[...all]/    Handler de Better Auth
  components/
    shell/                Sidebar, topbar, drawer móvil, registro de navegación (`nav-items.ts`)
    ui/                   Primitivas shadcn/Base UI (button, field, input, table, dialog, etc.)
  modules/
    auth/                 Sesión, roles, RBAC, política de contraseñas, blockout por intentos
    catalog/              Catálogos de configuración, estudios y analitos (schema, queries, actions, fórmula, UI)
  shared/
    config/               Carga y validación tipada de variables de entorno (Zod)
    context/              Contexto de request (tenant, rol, requestId) con AsyncLocalStorage
    db/                   Wrapper Prisma (scoped / bootstrap / audit) — única vía de acceso a BD
    http/                 Errores de API y parsing de subdominio
    logging/              Logger pino con contexto de request
prisma/
  schema.prisma           Modelos y políticas RLS
  migrations/             Migraciones SQL (incluye GRANTs y políticas RLS escritas a mano)
scripts/
  db/provision-app-role.ts  Asigna LOGIN + contraseña al rol `quimia_app`
  e2e/start-server.ts       Harness e2e (rama efímera de Neon + build + next start)
tests/
  e2e/                    Pruebas Playwright
  integration/            Pruebas de integración contra rama efímera de Neon
  setup/                  Helpers de Neon API y entorno de tests
docs/                     Notas operativas (e2e en Windows, limpieza de ramas Neon)
documentation/            Prompt maestro, cronograma y specs del cliente
_bmad-output/             Artefactos de planeación (PRD, arquitectura, épicas) y seguimiento
openspec/                 Specs canónicas y cambios SDD (proposal, design, tasks, verify-report)
```

## Requisitos

- **Node.js 24 LTS** y npm
- Un proyecto de **Neon** (PostgreSQL) con dos cadenas de conexión: la del rol owner/migraciones y la del rol de app (`quimia_app`)
- (Para tests de integración y e2e) una **API key de Neon** con permiso para crear/borrar ramas

## Configuración local

1. Instalar dependencias (el `postinstall` ejecuta `prisma generate`):

   ```bash
   npm install
   ```

2. Crear `.env` a partir de `.env.example` y completar las variables:

   | Variable | Uso |
   |---|---|
   | `DATABASE_URL` | Conexión **pooled** a Neon como rol `quimia_app` (la usa la app en runtime) |
   | `DIRECT_DATABASE_URL` | Conexión **directa** como rol owner/migraciones (solo Prisma CLI y scripts) |
   | `BETTER_AUTH_SECRET` | Secreto para firmar sesiones; mínimo 32 caracteres (`openssl rand -base64 32`) |
   | `BETTER_AUTH_URL` | URL base de Better Auth (local: `http://localhost:3000`) |
   | `SIGN_IN_URL` | Opcional. URL de `/sign-in` para el botón de la landing en deploys (p. ej. `https://liticc.dev.quimiaio.com/sign-in`). En local se usa `/sign-in` relativo |
   | `NEON_API_KEY` | Solo tests: gestión de ramas efímeras |
   | `NEON_PROJECT_ID` | Solo tests: id del proyecto Neon |
   | `NEON_PARENT_BRANCH_ID` | Solo tests: rama padre desde la que se bifurcan las ramas de prueba |
   | `APP_DB_PASSWORD` | Solo para `db:provision-app-role`: contraseña que se asigna a `quimia_app` (debe coincidir con la de `DATABASE_URL`) |

3. Aplicar migraciones (incluyen las políticas RLS) y provisionar el rol de la app:

   ```bash
   npx prisma migrate deploy
   npm run db:provision-app-role
   ```

4. Levantar el servidor de desarrollo:

   ```bash
   npm run dev
   ```

   La app queda en `http://localhost:3000`. Los tenants se resuelven por subdominio: para un tenant con slug `liticc`, entrar a `http://liticc.localhost:3000/sign-in` (Chromium resuelve `*.localhost` a loopback sin tocar `hosts`). Tras iniciar sesión se aterriza en `/inicio`; `/` es la landing pública.

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor Next.js en desarrollo |
| `npm run build` | Build de producción |
| `npm run start` | Sirve el build de producción |
| `npm run lint` | ESLint |
| `npm run test` | Tests unitarios (Vitest) |
| `npm run test:watch` | Tests unitarios en modo watch |
| `npm run test:integration` | Tests de integración (crean rama efímera en Neon) |
| `npm run test:e2e` | Tests e2e con Playwright (rama efímera + build + `next start`) |
| `npm run db:provision-app-role` | Provisiona LOGIN y contraseña para `quimia_app` |

## Testing

- **Unitarios:** no requieren base de datos.
- **Integración:** `tests/setup/neon-global-setup.ts` crea una rama efímera de Neon por corrida, aplica migraciones, provisiona `quimia_app` y la borra al terminar. Se requiere `NEON_API_KEY`, `NEON_PROJECT_ID` y `NEON_PARENT_BRANCH_ID`.
- **E2E:** `scripts/e2e/start-server.ts` hace lo mismo para una rama propia, corre `next build` y levanta `next start` en el puerto `3100`; Playwright apunta ahí. Detalles y consideraciones para Windows en [`docs/e2e-testing.md`](docs/e2e-testing.md).
- **Límite de ramas:** el plan gratuito de Neon permite 10 ramas. Si una corrida se interrumpe pueden quedar ramas `test-*` huérfanas; ver [`docs/neon-branch-cleanup.md`](docs/neon-branch-cleanup.md).

## Ramas y deploy

- `main`: línea base estable (último commit 2026-08-31, cierre de Epic 1).
- `dev`: rama de desarrollo activa; contiene Epic 2 en curso (catálogos de configuración).
- Deploy de preview para `dev` en Vercel: **https://liticc.dev.quimiaio.com** (landing pública en `/`, workspace en `/inicio`, admin en `/usuarios` y `/configuracion`).
- **Migraciones en el deploy:** Vercel no corre migraciones. Cada vez que un cambio agregue una migración en `prisma/migrations/`, hay que aplicarla a la rama persistente de Neon **`dev`** (la que usa el preview) antes de probarlo, usando la cadena directa del rol owner en `DIRECT_DATABASE_URL`:

  ```bash
  npx prisma migrate status   # ver pendientes
  npx prisma migrate deploy   # aplicar
  ```

  Si se olvida, las pantallas que consultan las tablas nuevas fallan con el error genérico de servidor de Next.js (p. ej. `/configuracion` tras la migración `study`). No aplica a `production` ni a `vercel-dev` salvo que ese entorno lo requiera.

## Estado del proyecto

Seguimiento en [`_bmad-output/implementation-artifacts/sprint-status.yaml`](_bmad-output/implementation-artifacts/sprint-status.yaml).

- **Epic 1 — Fundación:** completo (sign-in, usuarios y roles, RBAC, política de contraseñas y bloqueo por intentos, app shell responsivo).
- **Epic 2 — Catálogos de configuración:** completo.
  - 2.1 Catálogos de soporte (métodos, técnicas, equipos, recipientes, tipos de muestra): terminada.
  - 2.2 Catálogo de estudios: terminada.
  - 2.3 Catálogo de analitos (incluye fórmulas de cálculo): terminada.
  - 2.4 Rangos de referencia por edad/sexo con edición inline y auditoría: terminada.
  - 2.5 Paquetes/perfiles: terminada.
  - 2.6 Personalización del encabezado del PDF de resultados: terminada.
- **Epics 3 a 11:** pendientes (pacientes, doctores, caja, órdenes, captura de resultados, agente de equipos, Kanban, entrega y portal, dashboard/reportes, auditoría).
- **Branding por tenant:** el subdominio `liticc` usa la identidad LÍTICC (logos en `public/branding/liticc/` y preset en `src/components/shell/tenant-branding.ts`); el resto de los tenants conserva la marca Quimia IO.

A partir del Epic 2 el trabajo se documenta como cambios OpenSpec en `openspec/changes/archive/` (propuesta, diseño, specs, tareas y reporte de verificación por cambio).
