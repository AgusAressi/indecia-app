# CLAUDE.md · Indecia App

Sistema de gestión de la dietética Indecia, con módulo de clientes. Lo usan la dueña (rol Administrador), la vendedora
(rol Vendedor) y Agus (Superadmin, dueño del repo y quien decide). Este repo empezó como prototipo y ahora se completa
con el **diseño del TP1**, que está en `docs/tp1/` y es la **fuente de verdad** de requisitos, reglas y decisiones.

## Idioma y forma de trabajar
- Español rioplatense, técnico y directo. Código, nombres de tablas y de variables, en inglés, como ya está el repo.
- **Primero el plan, después el código.** Para cada funcionalidad: proponé el plan, esperá el ok de Agus y recién ahí
  implementá. Si algo del diseño es ambiguo o choca con el código, preguntá; **no decidas temas del negocio**.
- Cada funcionalidad se documenta como hasta ahora en `docs/changes/AAAA-MM-tema/` (`plan.md` al empezar,
  `review.md` al cerrar; en el carril rápido, solo un `review.md` corto). Cambios chicos: una funcionalidad por rama y por PR.
- Al terminar una funcionalidad, actualizá `docs/PLAN_IMPLEMENTACION.md`.

## Commit, push, PR y merge (regla de Agus, 07/11/2026)
- **Sin pedir ok:** el commit, el push, el PR y el merge los hace siempre la sesión principal.
- **Con el ok de Agus:** el plan de cada funcionalidad (salvo el carril rápido dentro de un orden ya aprobado, ver
  "Flujo según el tamaño del cambio") y las decisiones del negocio.
- **El despliegue al local lo hace siempre Agus.**
- **La descripción de cada PR es el resumen:**
  - qué cambia;
  - qué requisitos (RF/RN/CA) y decisiones (D-…) cubre;
  - riesgos;
  - migraciones;
  - cómo desplegarlo, en orden: control previo, respaldo, migración antes que el código, reversión.
- **Merge siempre con merge commit** (nada de squash ni rebase), y sin automerge.
- **Se mergea solo si:**
  - el CI de GitHub está en verde;
  - la revisión está aprobada: `revisor`, y `seguridad` cuando corresponde.
- **Si algo falla** (CI en rojo, revisión con bloqueantes, conflictos), **frená y avisale a Agus** antes de mergear.
- **PRs encadenados:** se mergean en orden, y antes de cada merge se espera el CI en verde del PR siguiente.

## Dónde está cada cosa del diseño (`docs/tp1/`)
| Archivo | Para qué |
|---|---|
| `03-requisitos.md` | Requisitos (RF/RNF), reglas (RN), criterios de aceptación (CA), casos de uso. **Sección 9: prioridad 1 en dos tandas (D-025). Se implementa primero la tanda 1.** Tabla "Decisiones del prototipo modificadas": lo que el TP1 cambia de este repo |
| `04-logica.md` | Estados, flujos y pseudológica (M-01 a M-17) |
| `05-datos.md` | Modelo de datos (parte del modelo v1 de este repo), diccionario, flujos F-1 a F-5, persistencia y retención |
| `06-arquitectura.md` | Módulos del monolito, contratos de la API (sección 4), límites de confianza, despliegue (D-019) |
| `08-seguridad-validacion.md` | Datos sensibles, **matriz de permisos por rol (4.2)**, amenazas, respaldo, casos de prueba CP-SEG, criterios de salida a producción |
| `decisiones.md` | D-001 a D-026, con su estado. Lo decidido manda |
| `07-interfaz/prototipo/indecia-prototipo.html` | Prototipo navegable de las 21 pantallas (abrir en el navegador) |
| `../../DESIGN.md` | Especificación visual: tokens, componentes y equivalencias con `apps/web/src/ui/` |

Si `docs/tp1/` contradice un documento viejo de `docs/` (00 a 25), **manda `docs/tp1/`**, que es más nuevo y lo decidió
Agus. Si contradice lo que ya está implementado, no lo cambies en silencio: anotalo y preguntá.

## Comandos
```sh
npm run dev            # API (3001) + web (5173)
npm run typecheck
npm test               # node:test en apps/api/test y apps/web/test
npm run build
npm run db:up | db:generate | db:validate | db:migrate | db:stop
```
Tests con `node --test` (no Vitest). Cada regla de negocio nueva lleva su test, escrito a partir de su criterio de
aceptación de `03` (por ejemplo, CA-VTO-08 del FEFO).

**Ningún test que venda puede depender del día de la semana** (regla de Agus, 03/12/2026): usa el ayudante
`disablePaymentMethodDiscountRules` (`apps/api/test/support/discount-rules.ts`) o fija la fecha y deja explícitas las
reglas que espera. El `revisor` lo controla. Las reglas de descuento por medio de pago sembradas cambian el total según
el día de la fecha del comprobante (D-5, D-41).

**Cuándo correr qué:**
- **Mientras desarrollás:** solo los tests del módulo que tocás, por ejemplo
  `node --import tsx --test apps/api/test/treasury.test.ts`, y `npm run typecheck`.
- **Una sola vez, antes de pedir el commit:** la verificación completa (salvo en el carril rápido, ver "Flujo según el
  tamaño del cambio"):
  - `npm run typecheck`, `npm test` y `npm run build`;
  - todos los `scripts/verify-*.mjs` contra el MySQL de prueba;
  - el navegador, solo si cambió alguna pantalla.

**MySQL de prueba fijo** (para scripts y navegador; datos siempre ficticios; **nunca `indecia_dev`** ni `.env`):
- Contenedor `indecia-test-db` (`mysql:8.4.7`) en `127.0.0.1:3317`.
- Credenciales: las de prueba de CI (`indecia` / `ci-only-password`, root `ci-only-root-password`).
- **Se crea una vez y no se borra.**
- **Antes de cada corrida se resetea:** `DROP` y `CREATE` de las bases que piden los scripts, con permisos para `indecia`. Después, `prisma migrate deploy` en cada una.
- **Bases:** `indecia_flow_shift_dev`, `indecia_flow_cash_dev`, `indecia_abm_test_dev`, `indecia_purchase_test_dev`, `indecia_auth_test_dev` e `indecia_flow_ui_dev` (navegador).
- `DATABASE_URL` va solo en la línea de comandos.
- Node 24 (`.nvmrc`).

## Reglas no negociables
1. **Datos siempre ficticios.** Nunca leas, copies ni muestres `.env`, `apps/api/.env`, exportaciones de Loguisoft,
   liquidaciones de Payway, respaldos ni datos de clientes reales. No los pidas tampoco por chat.
2. **Producción no se toca.** Ningún agente se conecta a la PC servidor del local, a Tailscale ni a la base real, ni
   ejecuta importaciones `*:apply` contra datos reales. El despliegue lo hace Agus (D-018, D-019).
3. **Dinero y cantidades con `Decimal`** (Prisma), nunca `number` de punto flotante. Granel en kg con 3 decimales.
   Redondeo del total: una sola vez, **hacia abajo** (RN-VEN-01).
4. **Permisos en el servidor**, en cada endpoint, exportaciones incluidas (RNF-04, matriz de `08` 4.2). La vendedora
   **nunca recibe** costos, márgenes, deudas ni saldos de cuentas (RN-COM-04): no basta con ocultarlo en pantalla.
5. **Una transacción por confirmación** (venta, cobro, recepción, cierre de caja) y **clave de idempotencia**: un
   reintento no duplica nada y una falla no deja nada a medias (RN-VEN-02/03).
6. **Nada confirmado se borra.** Las correcciones son movimientos compensatorios con motivo, autor y fecha (RNF-05).
7. **Datos personales (D-022):** las etiquetas de preferencia del cliente solo con consentimiento propio; las
   sensibles (sin TACC, sin lactosa, sin azúcar, kosher) nunca se sugieren; nunca salen del sistema; los cambios de
   etiquetas se auditan **sin el valor**.
8. **Fechas:** instantes en UTC; las fechas comerciales (día de venta, vencimiento) en la zona horaria del local.
9. **Migraciones de base:** aditivas cuando se pueda, revisadas antes de aplicar, nunca editar una migración ya aplicada.

## Agentes (D-018)
La sesión principal es el **orquestador**: arma el plan con Agus, reparte y junta. Los subagentes están en
`.claude/agents/`:

| Agente | Hace | Puede editar |
|---|---|---|
| `backend` | API Fastify, lógica de dominio, permisos, transacciones | `apps/api/src`, `apps/api/test` |
| `datos-migraciones` | `schema.prisma`, migraciones, seeds ficticios, importadores | `apps/api/prisma`, `apps/api/src/imports` |
| `frontend` | Pantallas React según el prototipo y `DESIGN.md` | `apps/web` |
| `qa-ux` | Tests desde los criterios de aceptación y revisión de usabilidad del mostrador | `apps/*/test`, scripts de verificación |
| `revisor` | Revisa cada cambio contra el diseño antes de cerrar. No es quien lo hizo | nada (solo informa) |
| `seguridad` | Solo para cambios críticos: permisos, datos personales, dinero, auth | nada (solo informa) |
| `documentador` | `docs/changes/…`, `PLAN_IMPLEMENTACION.md`, README | `docs/`, `README.md` |
| `asesor-infra` | Explica y propone (Windows, servicio de Node, Tailscale, respaldo). Sin acceso a servidores ni credenciales | nada (solo informa) |

**Flujo según el tamaño del cambio:**
- **Carril rápido** (cambios solo visuales: CSS, tokens, textos de pantalla; regla de Agus, 12/11/2026):
  - plan corto en el chat, con el ok de Agus antes de tocar código. **Dentro de un orden que Agus ya aprobó** (regla de
    Agus, 25/11/2026), no hace falta su ok del plan corto: se hace el PR, se mergea con el CI en verde y se le manda el
    resumen. Se frena solo si cambia el alcance, si aparece una decisión del negocio o si toca lógica o API (eso va por
    el carril normal, con plan);
  - **sin `plan.md`**. El `review.md` va, pero corto: el plan acordado en 2 o 3 líneas, los desvíos y por qué, el
    resultado de los comandos y las capturas;
  - **desvíos menores** (no cambian alcance, lógica, API ni datos): los decide la sesión principal y los cuenta en la
    descripción del PR, sin frenar a esperar el ok de Agus. Se frena solo si el desvío cambia el alcance o si pasa la
    hora;
  - verificación: `npm run typecheck`, `npm run build` y los tests de la web (`npm test -w apps/web`); sin MySQL ni
    `scripts/verify-*.mjs`;
  - una sola pasada del `revisor`;
  - capturas solo del después y solo de las pantallas afectadas, en una sola tanda al final (no después de cada ajuste);
  - si pasa **1 hora**, frenar y avisarle a Agus con lo que falta;
  - si el cambio toca lógica (componentes con estado, API, datos, permisos), **vuelve al carril normal**;
- **Chico** (la mayoría de la Fase 1):
  - lo hace la sesión principal: contrato, migración, lógica, pantalla, tests y docs;
  - antes de pedir el commit, lo revisa el `revisor`.
- **`seguridad`**, sea cual sea el tamaño, **solo** si el cambio toca dinero, permisos o datos personales.
- **Grande** (varios módulos, tablas nuevas con su lógica y pantallas nuevas, por ejemplo lotes y FEFO):
  - flujo completo: **contrato primero** (`06`, 4) → `datos-migraciones` → `backend` + tests → `frontend` → `qa-ux` → `revisor` (y `seguridad` si corresponde) → `documentador`.
- **En todos los casos:** primero el plan con el ok de Agus (salvo el carril rápido dentro de un orden ya aprobado, ver
  arriba), `plan.md` y `review.md` en `docs/changes/` (en el carril rápido, solo un `review.md` corto), y el resultado antes del commit.

## Orden de trabajo acordado
1. **Fase 0:** análisis de brechas entre este repo y la tanda 1 de `03` (§9) y plan por funcionalidad. Sin código.
2. **Fase 1:** cambios del TP1 sobre lo que ya existe ("Decisiones del prototipo modificadas" de `03`).
   **F1.4 y F1.5 van juntas:** un solo plan y un solo ciclo de revisión.
3. **Fase 2:** vencimientos (lotes y estados M-01, revisión diaria con recuperación al arrancar M-02, alertas, tareas,
   promoción sugerida, bajas, ajuste por conteo RF-VTO-15).
4. **Fase 3:** el resto de la tanda 1 (clientes con consentimientos, precios y etiquetas, migración).
5. Antes del uso en el local: verificación de Agus de que el sistema hace todo lo que hoy hace Loguisoft, prueba con la
   dueña y la vendedora, respaldo y restauración probados (D-023). Después, tanda 2 y prioridad 2.
