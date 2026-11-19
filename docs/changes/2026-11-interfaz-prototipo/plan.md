# Interfaz al estilo del prototipo (DESIGN.md §11, pasos 2 a 6) · plan general

> Estado: **aprobado por Agus (18/11/2026) con las recomendaciones de §9 y el cambio de textos de §6.1** · Rama `tp2/ui-plan-prototipo`
> Pedido de Agus (18/11/2026): la interfaz al estilo del prototipo pasa a ser la prioridad hasta que él pueda dedicarle
> horas al local. **F3.8 queda en pausa.** Cuando avise que puede ir al local, se retoman F3.8, F3.1 y F3.7, que tienen
> que estar antes de la apertura.

## 1. Punto de partida
- **Paso 1 de §11 (tokens y fondo):** terminado en UI-T (PR #21), UI-14 y UI-C. `theme.css` ya tiene `ink`, `ink-2`,
  `sidebar`, `surface-2/3`, los radios `lg/xl/2xl/full` y `shadow-soft/raised`.
- **Lo que falta del paso 2 al 6:**
  - **La barra lateral** usa hoy `tone="accent"` (verde). DESIGN.md pide `neutral` (clara), con la sección activa en
    píldora `ink` y contadores.
  - **Los componentes de `src/ui/`** siguen con radios de 4 px, alturas de 32 px y el primario en `accent`.
  - **Faltan los componentes nuevos:** `Card`, `KpiCard`, `AttentionList`, `SegmentedControl`, `CheckList`, `Toast` y
    `LockNote`.
  - **Las pantallas mezclan dos estilos:**
    - `ui-*`;
    - clases viejas (`.primary-button`, `.secondary-button`, `.text-button`, `input`, `table`, `.form-panel`,
      `.message`, `.error-message`), en `styles.css`, `modules.css` y `login.css`. Las usan Commerce, Procurement,
      Products, Treasury, UserManagement y `main.tsx`. `.message` y `.error-message` aparecen también en Sales,
      SaleTicket, DiscountSettings, ExpirySettings, Tasks y WriteOffReport. Dentro de la app, `modules.css` ya las lleva
      a Inter y a los tokens; Georgia queda solo en el ingreso.
- **Las 36 capturas de `07-interfaz/capturas/`** que nombra DESIGN.md no están en el repo. Para comparar se usa el
  prototipo HTML (`docs/tp1/07-interfaz/prototipo/indecia-prototipo.html`), que tiene las 21 pantallas y el selector de
  rol.

## 2. Criterio
- **Primero lo global.** Los PR globales cambian los componentes de `ui/` y, en el mismo PR, las clases viejas
  equivalentes. Así cada pantalla toma el estilo nuevo de una vez, aunque todavía no se haya rehecho, y nada queda a
  mitad de camino entre dos estilos.
- **Después, las pantallas, en el orden del TP1:** Inicio, Vender/Cobrar, Recibir, Vencimientos, Compras, Caja, Tareas
  y Precios. Cada PR de pantalla cambia la estructura (tarjetas, encabezado, disposición en celular) y usa los
  componentes nuevos.
- **Carril rápido en cada PR**, solo pantalla:
  - sin `plan.md`, con un `review.md` corto;
  - una pasada del `revisor`;
  - `npm run typecheck`, `npm run build` y `npm test -w apps/web`;
  - capturas solo del después.
- **Tope de 1 hora por PR** (regla del carril rápido). Por eso los PR son chicos: si uno se pasa, freno y aviso con lo
  que falta.
- **Si algo toca lógica**, ese PR va por el **carril normal**. Abajo lo marco donde ya se ve venir.
  - **Carril rápido:** solo se mueve el markup y el CSS. No cambian el estado, los efectos, los handlers ni las llamadas
    a la API, aunque la pantalla tenga estado.
  - **Carril normal:** si cambia alguno de esos, o si el componente nuevo tiene estado propio.
- **No se quita nada que la app ya hace.** Si el prototipo no lo tiene, se mantiene con el estilo nuevo.
- **Lo que el prototipo muestra y la app todavía no tiene** (porque depende de datos o funciones de otras fases):
  - no se agrega en estos PR;
  - queda anotado en la tabla de §5.
- **Si DESIGN.md y el prototipo no coinciden, manda DESIGN.md.** La diferencia queda anotada en el `review.md` de ese
  PR y en la lista de §6 para que decidas.

## 3. Cómo se compara (en cada PR)
- **El prototipo:** en el navegador del panel, con la pantalla y el rol correspondientes.
- **La app:** `npm run dev` contra `indecia_flow_ui_dev` en `indecia-test-db`, con datos ficticios. La base se usa
  solo para tener datos en las capturas; la verificación del carril rápido sigue sin MySQL.
- **Tamaños:**
  - escritorio, 1280 × 800;
  - celular, 390 × 844 (iPhone), y 375 × 812 cuando haga falta ver el caso más angosto.
- **En el `review.md`:** capturas del prototipo y de la app lado a lado, en escritorio y celular, y en dueña y
  vendedora cuando la pantalla cambia por rol. Van en `docs/changes/2026-11-interfaz-prototipo/<pr>/`, una tanda al
  final de cada PR.

## 4. PR, en orden

Horas estimadas de trabajo mío, verificación y revisión incluidas. Total aproximado: **17 h en 17 PR**. `Toast` (G8) queda diferido (decisión 3): si una pantalla lo necesita, suma
1,5 h.

### Cambios globales (pasos 2 a 4)
| # | PR | Qué cambia | Carril | Horas |
|---|---|---|---|---|
| G1 | **Barra lateral** | `tone="neutral"`: fondo `sidebar`, ítem activo en píldora `ink` con texto blanco, hover `surface-3`, títulos de sección en mayúsculas `text-3`, avatar `ink`. Prop `count` en el ítem, **solo visual**: el contador se ve si alguien le pasa un número, y en este PR nadie le pasa ninguno (ver decisión 2). Barra superior y panel del celular con el mismo estilo | Rápido | 1 |
| G2 | **Encabezado de módulo** | `ModuleHeader` con antetítulo, título 28/700, metadato a la derecha y breadcrumb opcional. Dentro de `.ui-main`, `.page-heading h1` pasa de 20/600 a 28/700 y `.eyebrow` (hoy oculto) vuelve como antetítulo verde. `main` toma el relleno de §3.6 | Rápido | 1 |
| G3 | **Botones** | `Button`: píldora, primario `ink` con hover `accent`, secundario blanco con `border-strong`, peligro con borde y texto rojo, alto 38 px y tamaño nuevo `lg` de 44 px. Las clases viejas `.primary-button`, `.secondary-button` y `.text-button` toman los mismos valores | Rápido | 1 |
| G4 | **Campos y etiquetas** | `TextInput`: radio `lg`, fondo `surface-2`, borde `border-strong`, error en rojo con ícono y variante `search` en píldora. `Badge` en píldora y `Checkbox`. Las reglas viejas de `input`, `select` y `label` toman lo mismo | Rápido | 1 |
| G5 | **Tablas y superficies** | `RecordTable`: radio de 18 px, encabezado `surface-2` sin mayúsculas, hover. `Modal` (24 px, relleno de 22 px), `SidePanel`, popups de `Dropdown` (20 px). El 18 y el 20 van como px fijos, con DESIGN.md §3.3 citado, sin tokens nuevos. Las clases viejas `table`, `th`, `td`, `.form-panel` (como tarjeta), `.message` y `.error-message` toman lo mismo | Rápido | 1 |
| G6 | **Componentes nuevos, parte 1** | `Card`, `KpiCard` (`default` y `hero`), `LockNote` y estado vacío (ícono 28 px más título más una línea). Sin estado, con su entrada en el Playground | Rápido | 1 |
| G7 | **Componentes nuevos, parte 2** | `AttentionList`, `CheckList` y `SegmentedControl`, controlados por el padre y sin estado propio, con Playground y tests de teclado | Rápido | 1 |
| G8 | **`Toast`** (diferido, decisión 3) | Tiene temporizador y foco, así que es un componente con estado. Se hace cuando lo necesite una pantalla | Normal (chico) | (1,5) |

### Pantallas (paso 5), en el orden del TP1
| # | PR | Qué cambia | Carril | Horas |
|---|---|---|---|---|
| P1 | **Inicio** | Encabezado con antetítulo y fecha. `HomeTasks` toma la forma de "Qué pide atención" (`AttentionList`, el mismo contenido y la misma carga). El panel de bienvenida pasa a `Card` y conserva "Administrar usuarios". Dueña y vendedora | Rápido | 1 |
| P2 | **Vender, escritorio** | Buscador en píldora arriba, tabla de renglones con avisos por renglón, panel derecho con cliente y total, y el primario "Cobrar $…" | Rápido | 1 |
| P3 | **Cobrar** | Medios de pago, efectivo con "entregó" y vuelto, resumen con "Confirmar venta", modal de cambio de precio y comprobante. El modal es lógica nueva: en P3 no entra y queda pendiente de la decisión de Agus para un PR aparte, por el carril normal (ver `p3/review.md`) | Rápido | 1 |
| P4 | **Vender, celular** | Disposición de una columna, carrito y total fijos abajo, botones de 44 a 48 px. La grilla de medios de pago 2 × 3 del prototipo cambia la forma de elegir, así que va aparte (decisión 4) | Rápido | 1 |
| P5 | **Recibir** | Celular primero: tarjeta por producto con lote y fecha, error si falta la fecha, "costo pendiente" para la vendedora. También el escritorio | Rápido | 1 |
| P6 | **Vencimientos de un producto** | `ProductLots`: etiquetas del producto, tabla de lotes con su estado y sus acciones, y la baja con el estilo nuevo | Rápido | 1 |
| P7 | **Compras** | `Procurement` (compras): tarjetas por proveedor y pedido con el estilo nuevo, con lo que existe hoy | Rápido | 1 |
| P8 | **Caja** | Tarjetas y tabla de efectivo, contado, y diferencia con motivo. La etapa (apertura o cierre) la decide el estado del turno: el `SegmentedControl` solo se usa si no cambia ese flujo, y si no, queda como indicador | Rápido | 1 |
| P9 | **Tareas** | Formulario para agregar en `Card` y lista con `CheckList`, con sus etiquetas (automática, asignada) | Rápido | 1 |
| — | **Precios a confirmar** | La pantalla **todavía no existe**. No hay PR: se hace directamente con el estilo nuevo cuando llegue su funcionalidad | — | 0 |

### Cierre (paso 6)
| # | PR | Qué cambia | Carril | Horas |
|---|---|---|---|---|
| C1 | **Verificación y docs** | Recorrida final de las pantallas del TP1 contra DESIGN.md en escritorio y celular. Lista consolidada de diferencias entre DESIGN.md y el prototipo para que decidas. `PLAN_IMPLEMENTACION.md`. Pantallas que quedan solo con el estilo global (§7) | Rápido (solo docs y capturas) | 1 |

## 5. Lo que el prototipo muestra y la app no tiene (no entra en estos PR)
| Del prototipo | Por qué no entra | Cuándo |
|---|---|---|
| Números del local y objetivos en Inicio | Prioridad 2; no hay datos | Prioridad 2 |
| Calendario de vencimientos y próximos 7 días en Inicio | Necesita una consulta de lotes por fecha, que es API | Con alertas de vencimiento (Fase 2) o como PR de carril normal, si lo pedís |
| Contadores con datos en la barra lateral | Hay que leerlos de la API. El componente queda listo en G1 | Decisión 2 |
| "Preferencias del cliente" en Vender | F3.1 (clientes con consentimientos) | F3.1 |
| Promoción sugerida en Vencimientos | Funcionalidad de Fase 2 sin pantalla todavía | Su funcionalidad |
| Sugerencia de compra por proveedor, mínimo y pedido programado | Funcionalidad de Compras que no existe | Su funcionalidad |
| Escáner con cámara en el celular | DESIGN.md lo deja para la cámara real | Su funcionalidad |
| Precios a confirmar | La pantalla no existe | Su funcionalidad |

## 6. Diferencias entre DESIGN.md y el prototipo ya detectadas (manda DESIGN.md; decidís vos)
1. **Nombres de la barra:**
   - el prototipo usa "Clientes y proveedores" y la sección "Gestión";
   - la app usa "Personas" y "Administración".

   El LEEME de `07` dice que el cambio a "Clientes y proveedores" está aceptado, pero DESIGN.md no lo menciona.
   **Propuesta:** en G1 se cambian solo los textos, porque es carril rápido. Si preferís, quedan como están.
2. **Capturas de referencia:** DESIGN.md §11, paso 6, compara contra `07-interfaz/capturas/`, que no está en el repo. Se
   compara contra el prototipo HTML.
3. **Las demás** se anotan en el `review.md` de cada PR y se juntan en C1.

## 7. Pantallas fuera del orden del TP1
Personas, Productos y stock, Cobros de ventas anteriores, Gastos y pagos, Cuentas, Descuentos y parámetros,
Vencimientos por categoría, Control de stock, Pérdida por mermas y Usuarios:
- toman el estilo nuevo con los PR globales G1 a G5;
- no tienen un PR propio en este plan;
- en C1 se lista qué les falta, con las horas, para que decidas si siguen.

## 8. Riesgos
- **Las clases viejas** se usan en muchas pantallas. Un cambio global puede romper una disposición que no se mira.
  - **Mitigación:** en G2 a G5, captura del después de **todas** las secciones, en escritorio y celular, no solo de
    las del PR. Si eso hace pasar el PR de la hora, aviso y no corto la revisión.
- **El tope de 1 hora:** Vender y Cobrar son las pantallas más cargadas (`Sales.tsx`, `features/sales/`). Si P2 o P3 no
  entran en una hora, se dividen. Por ejemplo, la revisión antes de confirmar va aparte.
- **Contraste:** el texto blanco sobre `ink` y sobre el degradé tiene que pasar 4,5:1. Se mide en G1 y en G6.
- **Sin cambios de API, datos ni permisos** en ningún PR. La decisión 4 (grilla de medios de pago) va aparte, por el carril normal.

## 9. Decisiones que necesito
1. **El plan en general:** el orden, la división y las horas.
2. **Contadores de la barra:**
   - **Mi recomendación:** hacerlos después, en un PR de carril normal que lea solo el de Tareas pendientes, porque ya
     hay datos para eso.
   - **Alternativa:** dejarlos para cuando existan Compras y Precios.
3. **`Toast`:**
   - **Mi recomendación:** hacerlo cuando lo necesite una pantalla, porque hoy ninguna lo pide: Precios todavía no
     existe.
   - **Alternativa:** hacerlo ahora, en G8, por el carril normal.
4. **Grilla de medios de pago en el celular (2 × 3):** cambia cómo se elige el medio de pago.
   - **Mi recomendación:** un PR aparte de carril normal, después de P4.
   - **Alternativa:** dejarlo como está hoy, con el estilo nuevo.
