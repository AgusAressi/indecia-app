# F2.1 · Tipo de vencimiento y umbrales · Plan

> Estado: **aprobado por Agus (13/11/2026) con las 5 recomendaciones.** No espera a D-9: la migración no usa nombres y
> los valores se cargan desde la pantalla; Agus carga D-9 antes de la convivencia. Umbral general provisorio: **30 días**
> (editable). Decisiones en `dudas.md`, D-85 a D-87.
>
> **Decidido al aprobar:**
> - tipo obligatorio en el rubro y el subrubro hereda (D-85, pregunta 1);
> - los valores desde la pantalla (pregunta 2);
> - editan A y S (pregunta 4);
> - el % de promoción va con F2.8 (pregunta 5);
> - "no vence" con umbral: **se ignora** (D-87).
> Rama: `tp2/f2-1-tipos-vencimiento`, desde `main` (`87ed9ea`). Fase 2 del TP2.

## Qué cubre
**Requisitos:**
- **RF-VTO-01:** cada producto tiene un tipo de vencimiento (corto, normal o no vence) y por defecto lo hereda de su
  categoría.
- **RF-VTO-03:** el umbral de "próximo a vencer" va por categoría, con un general por defecto y excepción por producto.
- **RN-VTO-02:** el umbral se busca primero en el producto, después en la categoría y por último en el general.
- **RN-VTO-01:** un lote sin fecha nunca da vencido. Acá solo entra el cálculo; los lotes son de F2.3.
- **CA-VTO-03:** el criterio de aceptación del umbral.

**Diseño:** `05` (`CATEGORIA` y `PRODUCTO`: `tipo_vencimiento` y `umbral_proximo_dias`; `PARAMETRO`: umbral general);
`04` M-01 (Vigente → Próximo a vencer cuando faltan ≤ umbral días → Vencido cuando pasó la fecha); `08` §4.2
(parámetros: administración).

**Decisiones:** D-9 (tipos por categoría, de la dueña); D-12 y D-14 (dudas); D-027 (alcance de la opción B).

**Fuera de alcance:**
- el % de promoción por categoría (RN-VTO-08): va con F2.8, que D-027 pasó a la tanda 2;
- los días de heladera (RF-VTO-12): tanda 2;
- el estado de freezer y la tolerancia (RN-VTO-07): van con F2.3 y F2.4;
- el calendario (RF-VTO-04 y 05): tanda 2.

## Lo que hay hoy
- **`Category`:** `id`, `name` y `parentId`. Son dos niveles importados de Loguisoft: 14 rubros y 75 subrubros. Cada
  producto apunta a un subrubro.
- **`Product.categoryId`:** puede ser nulo.
- **`Parameter`:** una lista cerrada en `commerce/discount-config.ts`, con los tipos `PERCENT` y `DECIMAL`. Lo cambia
  administración desde "Descuentos y parámetros", con motivo y auditoría (D-43).
- **Permisos:** `inventory.manage` corresponde a administración y superadmin (`auth/policy.ts`).
- **Fecha comercial:** `businessDate()` en `America/Argentina/Cordoba` (`commerce/calculation.ts`).

## Cambio

### Datos (migración aditiva `2026111x0001_expiry_types`)
- **Enum `ExpiryType`:** `SHORT`, `NORMAL` y `NONE`, para corto, normal y no vence.
- **`Category`:**
  - `expiryType ExpiryType?`;
  - `nearExpiryDays Int?`, con CHECK de mayor que 0 y como máximo 365.
- **`Product`:**
  - `expiryType ExpiryType?` (nulo = hereda);
  - `nearExpiryDays Int?`, con el mismo CHECK.
- **Valores iniciales:**
  - los rubros, es decir las categorías sin padre, quedan en `NORMAL`;
  - los subrubros y los productos quedan en nulo, o sea que heredan.

  No hay ningún nombre de categoría en la migración, porque los nombres salen de los datos reales. Los valores de D-9
  se cargan desde la pantalla (ver la pregunta 2).
- **Umbral general:** el parámetro `expiry.nearDays.default` se suma a la lista cerrada.
  - Se valida como entero de 1 a 365, con el tipo `DECIMAL` que ya existe, para no tocar el enum `ParameterKind`.
  - Valor inicial: **30** (provisorio, D-86).
- **Reversión:** las columnas y el enum son nuevos y el código anterior no los lee. Para volver atrás alcanza con
  desplegar el código anterior. Un `DROP` de las columnas va documentado en `rollback.sql`, sin ejecutarse.

### Lógica (`apps/api/src/inventory/expiry.ts`, funciones puras)
- **`resolveExpiry(product, subcategory, category, generalDays)`** devuelve `{ type, nearDays, typeSource, daysSource }`.
  - **El tipo** se busca en este orden: producto, subrubro, rubro y, si no hay nada, `NORMAL`. Un producto sin categoría
    queda en `NORMAL`.
  - **El umbral** se busca en este orden: producto, subrubro, rubro y general (RN-VTO-02, con el nivel del subrubro
    agregado).
- **`dateStatus(expiryDate | null, today, nearDays)`**, con `today` igual a la fecha comercial del local:
  - **sin fecha:** `UNKNOWN`, que nunca es vencido (RN-VTO-01);
  - **la fecha es anterior a hoy:** `EXPIRED`;
  - **faltan como mucho `nearDays` días:** `NEAR`. El día del vencimiento todavía es `NEAR`, porque M-01 dice "pasó la
    fecha";
  - **si no:** `VALID`.

  - **"No vence" (D-87):** si el tipo efectivo es `NONE`, el umbral se ignora. `resolveExpiry` devuelve
    `nearDays: null` y `dateStatus` nunca da `NEAR`: da `UNKNOWN` sin fecha, `EXPIRED` si la fecha pasó y `VALID`
    si no. La API acepta y guarda un umbral aunque el tipo sea "no vence" (no da 400), porque el tipo puede venir
    heredado y validarlo complicaría la escritura. La pantalla muestra "no aplica" en lugar del campo.

  Es la parte de M-01 sin freezer. La usan F2.2 (CA-VTO-02), F2.3 y F2.4.

### API
Todo pasa por `runOperation` (rol leído de la base, idempotencia, una sola transacción) y deja `AuditEvent` con el antes
y el después.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /catalog/categories` | A, S (`inventory.manage`) | Rubros y subrubros, con el tipo y el umbral propios y los efectivos. Paginado no hace falta: son unas 90 filas, con `take` 500 |
| `PATCH /catalog/categories/:id/expiry` | A, S | `{ expiryType?, nearExpiryDays?, reason, idempotencyKey }`. `null` vuelve a heredar, salvo el tipo de un rubro, que es obligatorio |
| `PATCH /products/:id/expiry` | A, S | La excepción del producto, igual. `null` vuelve a heredar |
| `GET /products` y `GET /products/:id` | Los mismos de hoy | Suman `expiry: { type, nearDays, typeSource, daysSource }` con los valores efectivos |

- **La vendedora sí lo ve:** el tipo y el umbral no son datos sensibles, ni costos, ni márgenes, ni saldos (RN-COM-04).
  Lo necesita en F2.2 para saber si la fecha es obligatoria.
- **Errores:** 400 `INVALID_EXPIRY_TYPE`, `INVALID_NEAR_DAYS` y `REASON_REQUIRED`; 404 si no existe; 409 si la
  idempotencia choca.

### Pantalla (`apps/web`)
- **"Vencimientos por categoría"**, en el menú de administración, al lado de "Descuentos y parámetros":
  - una tabla de rubros con sus subrubros debajo;
  - en cada fila, el tipo (selector) y el umbral en días;
  - el valor heredado se muestra en gris con "(hereda de …)";
  - cada cambio pide motivo, como en "Descuentos y parámetros".
- **En la ficha del producto:** una sección "Vencimiento" que muestra el valor efectivo y su origen, y que deja cargar
  una excepción (solo A y S).
- **Diseño:** según `DESIGN.md` y los componentes de `apps/web/src/ui/`; textos en lenguaje del mostrador ("Vence
  pronto: avisar con X días de anticipación").

## Tests (a partir de los criterios de aceptación)
- **Unitarios de `resolveExpiry`:**
  - los cuatro niveles del umbral (RN-VTO-02);
  - el tipo heredado del rubro, del subrubro y del producto;
  - un producto sin categoría, que queda `NORMAL` y con el umbral general.
- **Unitarios de `dateStatus`:**
  - **CA-VTO-03, en el borde:** umbral de 7 días, vence el 11/11 y hoy es 04/11, así que da `NEAR`;
  - vence el 12/11 y hoy es 04/11: da `VALID`;
  - vence hoy: da `NEAR`; vencía ayer: da `EXPIRED`;
  - sin fecha: da `UNKNOWN`;
  - el cambio de día a las 00:00 de Córdoba, no en UTC.
- **API, con MySQL de prueba:**
  - 403 para la vendedora en los tres `PATCH` y en `GET /catalog/categories`;
  - motivo obligatorio;
  - una repetición con la misma clave no duplica nada, y la misma clave con otro cuerpo da 409;
  - la auditoría registra el antes y el después;
  - `null` en el tipo de un rubro da 400;
  - el producto devuelve el valor efectivo después de cambiar el rubro.
- **Migración:** con `indecia-test-db`, se migra desde `main`, los rubros quedan en `NORMAL` y lo demás en nulo.
- **Web:** la tabla muestra lo heredado y lo propio, y el cuerpo del `PATCH` lleva `null` al volver a heredar.
- **Navegador**, con datos ficticios, en escritorio y celular:
  - cambiar un rubro y ver que lo hereda un producto;
  - cargar la excepción de un producto;
  - la vendedora no ve la pantalla.

## Flujo
- **Carril chico.** Lo hace la sesión principal en este orden: migración → lógica → API → pantalla → tests.
- **Revisión:** el `revisor`. No hace falta `seguridad`: no toca dinero, datos personales ni permisos nuevos, porque
  usa `inventory.manage`, que ya existe.
- **Verificación completa una sola vez:** `typecheck`, `npm test`, `build`, los `verify-*.mjs` contra el MySQL de
  prueba y el navegador.
- **Docs:**
  - `review.md`;
  - F2.1 terminado en `PLAN_IMPLEMENTACION.md`;
  - `05` si se acepta la pregunta 1 (es de Mati).
- **Estimación:** de 3 a 4 h mías y 0,5 h de Agus, más el ok de este plan y D-9.

## Preguntas para Agus (con lo que recomiendo)
1. **En qué nivel va el tipo.** `05` lo pone obligatorio en cada categoría, que son 89.
   - **Recomiendo:** obligatorio en el rubro (14), y que el subrubro herede si queda vacío.
   - Si estás de acuerdo, lo anoto en `dudas.md` para que Mati lo lleve a `05`.
2. **Cómo se cargan los valores de D-9.**
   - **Recomiendo:** desde la pantalla, que después se sigue usando.
   - La alternativa es un comando con prueba en seco que corrés vos con una lista de rubros. Sale más rápido, pero
     después igual hace falta la pantalla.
3. **Qué traer junto con D-9 de la dueña:**
   - qué rubros son de vencimiento corto y cuáles no vencen;
   - el umbral general, en días;
   - si algún rubro tiene un umbral propio. CA-VTO-03 usa 7 días para panificados.
4. **Quién edita:** recomiendo administración y superadmin (`inventory.manage`), y que la vendedora solo vea el valor
   efectivo en el producto.
5. **El % de promoción por categoría (RN-VTO-08):** recomiendo dejarlo fuera y que vaya con F2.8 (tanda 2, D-027).
