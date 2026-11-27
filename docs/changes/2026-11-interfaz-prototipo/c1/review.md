# C1 · Cierre de la serie · review

> Carril rápido (solo docs y capturas) · 21/11/2026 · Rama `tp2/ui-c1-cierre` · Plan general: `../plan.md` (fila C1,
> §6 y §7)

## Plan acordado
- **Recorrida final** de todas las secciones contra DESIGN.md, en escritorio y celular, con la dueña y la vendedora.
- **Lista consolidada** de las diferencias entre DESIGN.md y el prototipo, y de las preguntas abiertas de G1 a P9.
- **Pantallas fuera del orden del TP1** (§7): qué les falta y cuántas horas lleva.
- **Pendientes técnicos** de la serie, como PR aparte.
- **No cambia código.**

## 1. Recorrida final (`capturas/`)
Capturas de las 15 secciones y de Nueva venta, con datos ficticios (`indecia_flow_ui_dev`):
- **Medidas:** escritorio (1280 × 860) y celular (390 × 844).
- **Roles:** dueña y vendedora. La vendedora ve 8 de las 15 secciones.
- **Nombre de los archivos:** `<medida>-<rol>-<nn>-<sección>`.

En cada pantalla se midió:

| Medida | Resultado |
|---|---|
| Desborde a lo ancho | **Ninguno**, en las 50 pantallas |
| Controles de menos de 44 px en el celular | **Ninguno** |
| Controles de menos de 24 px en escritorio | Solo los enlaces de texto dentro de las tablas: el número de comprobante en Ventas y el nombre en Clientes y proveedores, de 15 px. Cada uno va solo en una fila de 47 px, así que entran en la excepción por espaciado de WCAG 2.5.8 |

**Visto en las capturas:** con la dueña, en escritorio (860 px de alto), el menú es más alto que la pantalla. Al entrar a
una sección de abajo, como Pérdida por mermas, la barra no se desplaza hasta el ítem activo y queda fuera de la vista.
Es lógica (desplazar al ítem): va como pregunta 13.

**Usuarios** no se capturó: no aparece en el menú de la dueña de prueba. No hay un Superadmin de prueba en
`indecia_flow_ui_dev`.

Los contrastes se midieron en cada PR (ver sus `review.md`). Quedan abiertos los tres de las etiquetas (pregunta 5).

## 2. Para que decidas
Manda DESIGN.md. Estas son las preguntas que quedaron abiertas en la serie, agrupadas.

### Diseño general
1. **Marco de la app** (G1): el prototipo la enmarca en una tarjeta redondeada con un panel de notas; la app ocupa toda la
   pantalla. Propuesta: dejarlo así (es el marco de presentación del prototipo).
2. **Menú en el celular** (G1): el prototipo no tiene; la app mantiene ☰ y el panel. Propuesta: dejarlo así.
3. **Sombra de las tablas** (G5): DESIGN.md §3.4 la pide; el prototipo no la tiene. Hoy van sin sombra.
4. **Foco** (G3 y G7): contorno verde de 2 px en todo `ui/`, no el `--ring` que nombran DESIGN.md §3.1 y §8. ¿Se acepta
   como equivalente?
5. **Contraste de las etiquetas** (G4, P3): verde 4,36:1, amarillo 4,15:1 y naranja 3,87:1, debajo de 4,5:1. DESIGN.md
   §5 dice "sin cambios de color" y §3.1 pide 4,5:1. Propuesta: oscurecer los tres tokens en un PR chico propio.
6. **Borde de los campos** (G4): 1,38:1, debajo del 3:1 de WCAG 1.4.11. Lo fijan DESIGN.md y el prototipo.
7. **Capturas de referencia** (plan §6.2): DESIGN.md §11, paso 6, compara contra `07-interfaz/capturas/`, que no está en
   el repo. Toda la serie comparó contra el prototipo HTML. ¿Se corrige DESIGN.md para que diga eso?

### Por pantalla
8. **Inicio** (P1): ¿la vendedora ve el antetítulo "Hoy · revisión de las 06:00"?
9. **Vender** (P2):
   - ¿te sirve que el cliente vaya después de los productos?
   - ¿la fecha del comprobante va arriba del total?
   - ¿el encabezado muestra la cuenta del turno ("Caja") o el turno ("mañana")?
10. **Vender en el celular** (P4): quedaron fijos el total y "Cobrar"; el carrito se desplaza. ¿Era eso?
11. **Cobrar** (P3): ¿el modal "Cambió un precio" va en un PR aparte por el carril normal?
12. **Tareas** (P9):
    - ¿"Abrir" cada tarea va en un PR del carril normal?
    - ¿hace falta la prioridad? Es un cambio de modelo.
13. **Barra lateral** (esta recorrida): ¿la barra se desplaza sola hasta el ítem activo cuando el menú no entra en la
    pantalla?

### Ya decididas en la serie
- **"Clientes y proveedores" y "Gestión"** en la barra (G1).
- **Indicador de etapa en Caja** en lugar de un selector (P8, lo viste el 20/11).
- **"Costo pendiente" en Recibir para la vendedora:** no. Lo contestaste en el chat el 19/11, al cerrar P5. En este PR
  quedan al día `p5/review.md`, la fila UI-P5 del plan y `DESIGN.md` §6 ("Celular: recibir"), que todavía lo pedía.
- **Tareas sin `CheckList`,** con la confirmación de siempre (P9): diste el ok al merge el 20/11, después de ver la
  pantalla en el navegador.
- **Alto de los campos** (G4): 38 px, dentro de los 36 a 40 px de DESIGN.md. Sin decisión pendiente.

## 3. Lo que necesita lógica o API (no entra en el carril rápido)
Se juntan acá desde las tablas "No entra" de cada PR.

| Qué | Pantalla | Carril |
|---|---|---|
| Contadores con datos en la barra lateral | Todas | Normal (decisión 2 del plan general) |
| Ítems Take away, Precios a confirmar y Migración en la barra | Barra lateral | Su funcionalidad |
| Grilla de medios de pago 2 × 3 | Vender en el celular | Normal (decisión 4 del plan general) |
| Pestaña "Consultar precio" y botones − y + de la cantidad | Vender en el celular | Normal |
| Cobrar y Vencimientos de un producto como pantallas propias, con su ruta | Cobrar, Vencimientos | Normal (cambia la navegación) |
| Aviso de límite de cuenta corriente | Cobrar | No hay límite en el modelo |
| Números del local | Inicio | Prioridad 2 |
| "Recibir mercadería" en el encabezado de Compras | Compras | Normal (navegación) |
| "Precio sugerido recalculado" en el resumen de la recepción | Recibir | Fase 3 |
| "Marcar freezado", "Cargar fecha" y "Corregir fecha" | Vencimientos de un producto | Fase 2 |
| Modal "Cambió un precio" | Cobrar | Normal (pregunta 11) |
| Pendientes de a uno, "Turno mañana" y "Nueva venta" en el encabezado | Inicio | Normal |
| Calendario de vencimientos y próximos 7 días | Inicio | Con alertas (Fase 2) |
| DNI del cliente en la tarjeta | Vender | Normal (API) |
| Etiquetas del producto, categoría y stock total arriba | Vencimientos de un producto | Normal |
| Vincular la recepción a un pedido | Recibir | Con los pedidos de Compras (tanda 2, D-11) |
| Efectivo por persona y movimientos del turno | Caja | Normal (API) |
| "Abrir" cada tarea y prioridad | Tareas | Normal (pregunta 12) |
| Preferencias del cliente, promociones, sugerencia de compra, cámara, Precios a confirmar | Varias | Su funcionalidad |

## 4. Pantallas fuera del orden del TP1 (§7)
Todas tomaron el estilo de G1 a G5. Lo que les falta, mirado en las capturas:

| Pantalla | Cómo está | Qué le falta | Horas |
|---|---|---|---|
| **Productos y stock** | Es la más atrasada | Las filas quedan muy altas por las seis acciones apiladas (G3). Hace falta un menú "…" como en Clientes y proveedores. La tabla se desplaza a lo ancho también en escritorio: a 1280 px, Vencimiento se corta y las acciones no se ven. El buscador va en un panel blanco sin radio. En el celular, la tabla tendría que pasar a tarjetas. Además, el color legacy de `.products-edit-help` (4,19:1, DESIGN.md §3.1). Conviene en dos PR: menú y escritorio, y después tarjetas en el celular | 2,5 |
| **Ventas (listado)** | P2 cubrió solo Nueva venta | Las pestañas "Ventas del sistema / Histórico Loguisoft" no van en píldora como en Compras y Tareas. La pestaña elegida pierde su fondo con el mouse encima (G3; `.sales-sources` en `sales.css` pierde contra el hover de `.ui-button`) | 0,5 |
| **Cobros** | Bien en general | El turno va en una tarjeta con un botón de texto chico. El `!important` de `commerce.css` todavía les gana a las tarjetas de los medios de pago (P3) | 1 |
| **Pérdida por mermas** | Bien | Los tres totales a `KpiCard`. Falta aire entre los totales y "Bajas con costo" | 0,5 |
| **Clientes y proveedores** | Al día | Nada | 0 |
| **Gastos y pagos** | Al día: pestañas en píldora (P7) | Nada | 0 |
| **Cuentas** | Al día (P8) | Nada | 0 |
| **Descuentos y parámetros** | Al día | Nada | 0 |
| **Vencimientos por categoría** | Al día | Nada | 0 |
| **Control de stock** | Al día | Nada | 0 |
| **Usuarios** | Sin capturar | Hace falta un Superadmin de prueba para verla | — |

**Total:** unas 4,5 h, en cinco PR del carril rápido. Decidís vos si siguen.

## 5. Pendientes técnicos (PR aparte)
| Qué | Por qué aparte | Carril |
|---|---|---|
| **Estado deshabilitado de las pestañas de Compras:** la opción no elegida no se ve gris mientras se guarda. Es la misma idea de P9, en `procurement.css`, con el selector de los botones viejos (`.procurement-tabs button.secondary-button:disabled:not([aria-pressed=true])`) | Es CSS, pero C1 es solo docs | Rápido, unos minutos |
| **Limpieza de `styles.css`:** las reglas de la capa `legacy` que ya nadie usa, incluidas las del panel de bienvenida (P1) | Lo usan muchas pantallas: necesita capturas de todas las secciones | Rápido, 1 h |
| **`scripts/verify-cash-commerce.mjs`:** el paso del navegador (renglones 313 a 315) usa textos de la venta vieja ("Buscar productos", "Calcular importe sin cobro", "Revisar antes de confirmar") que ya no existen. Solo corre con `FINANCIAL_BROWSER_MODULE` | Es un script de verificación | Normal (chico) |
| **"Desc. %"** en el carrito: el texto visible no coincide con el nombre del campo (WCAG 2.5.3) | Es un cambio de texto en la pantalla | Rápido |
| **`commerce.css`:** los `!important` de la capa legacy sobre las tarjetas de los medios de pago | Va con Cobros (sección 4) | Rápido |

**Ya corregido en este PR (docs):** `DESIGN.md` §5 nombra `ui-empty-state` para el estado vacío, como quedó en G6.

**Accesibilidad anotada en la serie, para más adelante:**
- G1: el contador no se ve con la barra colapsada.
- G4: el `role="alert"` del mensaje de error se monta junto con su texto.
- P1: la carga como texto y no como esqueleto, y el `aria-live` sobre todo el bloque.
- P4: falta probar con VoiceOver en un iPhone real.
- P6: el contenedor de la tabla de lotes recibe el foco en el celular.
- P8: el aviso de la diferencia se anuncia con cada tecla.

## Comandos
No cambia código: no se corrieron typecheck, build ni tests. Solo la recorrida de capturas.

## Revisión
**`revisor`:** un bloqueante y mejoras, todo de docs. Confirmó que no cambió código y que las 50 capturas coinciden con
el review. También corrió typecheck y los tests con Node 24: api sin fallas, web 148 de 148.

**Corregido**
- **Bloqueante:** "costo pendiente" figuraba como decidido sin fuente, y el resto del repo lo daba como abierto. Ahora
  cita la respuesta de Agus del 19/11, y quedan al día `p5/review.md`, la fila UI-P5 y `DESIGN.md` §6.
- **Sección 3:** se sumaron las filas que faltaban de "No entra" (G1, P1, P3, P4, P5, P6 y P7).
- **Sección 4:**
  - se sumó Ventas (el listado);
  - Productos y stock incluye el desborde en escritorio y el color legacy, y pasa a 2,5 h en dos PR.
- **Sección 5:**
  - `verify-cash-commerce` (313 a 315), "Desc. %" sin test y el selector correcto para Compras;
  - la lista de accesibilidad anotada;
  - `DESIGN.md` §5 con `ui-empty-state`.
- **Sección 2:**
  - foco con las dos citas de DESIGN.md;
  - el alto de los campos pasa a "decididas";
  - las capturas de referencia como pregunta 7;
  - la barra que no muestra el ítem activo como pregunta 13.
- **Otros:**
  - la excepción de WCAG 2.5.8 citada es la de espaciado;
  - "decisión 2 y 4 del plan general";
  - la fecha del encabezado de `PLAN_IMPLEMENTACION.md`.
