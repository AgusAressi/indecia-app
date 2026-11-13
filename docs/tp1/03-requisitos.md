# 03 · Funcionalidad y reglas

> Estado: **completo** · Responsable: Agus (D-011) · Versión: **v1.22** (2026-11-13)
> Cambios v1.21 → v1.22 (13/11/2026, TP2, editado por la IA de Agus con el ok de Agus): §9, RF-MIG-02 (historial) antes del corte, no antes de la convivencia (D-79 (dudas)).
> Cambios v1.20 → v1.21 (13/11/2026, TP2, editado por la IA de Agus con el ok de Agus): §9, tandas modificadas por D-027 (12 requisitos pasan a la tanda 2; convivencia con Loguisoft hasta el corte)..
> Cambios v1.19 → v1.20 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): tabla de cambios del prototipo, fila RF-CLI-10: el envío del ticket por email solo a pedido está implementado (F1.6, `docs/changes/2026-11-ticket-email/`); el consentimiento para mensajes se implementa en F3.1. El envío sigue apagado hasta configurarlo (D-29 (dudas)).
> Cambios v1.18 → v1.19 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): lo implementado y decidido en la Fase 1 del TP2, citado como "(dudas)" (`docs/changes/2026-11-tp2-fase-0/dudas.md`, para no mezclarlo con D-001 a D-026). RF-CAJ-05 con conteo a ciegas y su CA-CAJ-05 (D-27 (dudas)); RF-COB-03 con "Entregó", advertencia de vuelto, entregado vacío y botón "Dejar a cuenta corriente" (D-37 a D-39 y D-44 (dudas)); RF-PRE-04 con el tope de la vendedora (D-40 (dudas)); RN-PRE-07 con reglas configurables por día, % y mínimo, efectivo y transferencia como un medio, y la regla del día del comprobante (D-5, D-41 y D-46 (dudas)); RN-VEN-05 nueva, fecha del comprobante por rol (D-30 (dudas)); RF-CLI-02 "vegano" sensible (D-25 (dudas)); RF-COM-07 y RF-COM-08 en la tanda 1 (D-11 (dudas)), con la recepción de la vendedora y la fecha obligatoria en F2.2 (D-12 (dudas)); RF-VEN-10 agrupado por la fecha de cada evento, a implementar en F3.5 (D-48 (dudas)); §9 con lo que va en F3.9 (D-28 y D-46 (dudas)); tabla de cambios del prototipo: RF-CAJ-05 (D-27 (dudas)) y RF-CLI-10, a implementar en F3.1 (D-29 (dudas)).
> Cambios: v1 → v1.1, S-VEN-01 confirmado con el contador. v1.1 → v1.2, D-013 decidida con la dueña (RF-PRE-05, RF-PRE-08, RF-PRE-09, RN-PRE-04/05). v1.2 → v1.3, S-MIG-01 confirmado. v1.3 → v1.4, necesidades nuevas de los audios de la dueña del 04/11 (conservación de frescos, pedidos programados, novedades). v1.4 → v1.5, casos límite encontrados al modelar `04-logica` (RF-VTO-07, 08, 14; RN-VTO-08). v1.5 → v1.6, casos límite de compras en `04` (RF-COM-02, 06, 07; RN-PRE-06). v1.6 → v1.7, ajustes de M-06/M-08 (RF-COM-02, 07). v1.7 → v1.8, casos límite de venta y caja en `04` (RF-CLI-11, RF-COB-03, RF-CAJ-04/05, RN-PRE-07, RN-VEN-04). v1.8 → v1.9, casos límite de clientes y take away en `04` (RF-CLI-04, RF-REC-01, RF-TKA-02 a 04; RN-CLI-05, RN-TKA-02). v1.9 → v1.10, panel de números del local para la administración (RF-PAN-01 a 03, RN-PAN-01/02), pedido de Agus al revisar el prototipo. v1.10 → v1.11, RN-CLI-04: DNI opcional y único cuando está cargado (Agus, al revisar `05-datos`). v1.11 → v1.12, RF-VTO-02: no se aceptan ingresos con fecha de vencimiento anterior a hoy (Agus, al revisar `05-datos`; CA-VTO-02c, CU-04). v1.12 → v1.13, tabla "Decisiones del prototipo modificadas": alojamiento (D-019) y fecha pasada en RF-VTO-02. v1.13 → v1.14, quién registra la baja por merma (S-ARQ-03 de `06`, confirmado por Agus el 06/11): RF-VTO-10 y CU-06. v1.14 → v1.15, correcciones del **red-team** (06/11, `2026-11-06_mati+agus.md`): D-022 aplicada a las etiquetas del cliente (RF-CLI-01/02/04/06, CA-CLI-04, RN-CLI-06, CU-07; RT-01, RT-15), resumen por email con nombres de producto (RF-MSJ-01), umbral por producto (RF-VTO-03; RT-30), código de lote opcional (RF-VTO-02; RT-26), baja sin "vendido bajo costo" (RF-VTO-10; RT-11), ajuste de stock por conteo (RF-VTO-15 nuevo; RT-10), venta de vencidos como riesgo aceptado (RN-VTO-03, RF-VTO-14; RT-07/08). v1.15 → v1.16, prioridad 1 dividida en dos tandas (§9, D-025; red-team RT-24). v1.16 → v1.17, errores encontrados en la Fase 0 del TP2: CA-CLI-04 (el ejemplo seguía con compras sin TACC) y la fila de RF-VTO-08 de la tabla de cambios del prototipo (el prototipo no sugiere el lote). v1.17 → v1.18, tabla de cambios del prototipo ampliada con lo que el código hacía distinto y no figuraba (Fase 0 del TP2, D-1 de `docs/changes/2026-11-tp2-fase-0/dudas.md`, decidido por Agus): RF-CAJ-04, RF-CAJ-05, RF-COB-03, RF-PRE-04, M-13 (RF-VEN-09) y envío del ticket por email (RF-CLI-10).
> Fuentes: `01-problema.md` v2.3; audios de la dueña del 04/11 (`cowork/relevamiento/audios-duena-2026-11-04.md`); criterios de aceptación del prototipo (`docs/12-criterios-aceptacion.md`, antecedente según D-003); bitácora `2026-11-04_agus.md`.
> **Origen** de cada ítem: **A** = Agus · **D** = dueña · **P** = prototipo (ratificado o pulido) · **IA** = propuesta de la IA. "mod." = propuesta modificada por quien se indica.
> Lo que depende de `02-alternativas` o `06-arquitectura` se marca como **supuesto** (D-010). Todos los datos de los ejemplos son **ficticios**.

## Qué tiene que responder (consigna)
Actores, requisitos funcionales y no funcionales priorizados, reglas de negocio, casos de uso, excepciones y criterios de aceptación comprobables. (Día 3)

## Plan de trabajo por tandas
1. ✅ Vencimientos y stock
2. ✅ Compras y proveedores
3. ✅ Clientes
4. ✅ Ventas, caja y cobros
5. ✅ Precios y promociones, etiquetas, Payway y migración
6. ✅ Prioridad 2 (tareas, objetivos sugeridos, mensajes, fidelización, take away)
7. ✅ Requisitos no funcionales, casos de uso y lista priorizada

## Actores
| Actor | Rol en el sistema | Notas |
|---|---|---|
| Dueña | Administrador | Vende, compra y organiza el local; ve finanzas y costos. |
| Vendedora | Vendedor | Atiende y vende; no ve costos, márgenes ni saldos sensibles. |
| Agus | Superadmin | Configuración global, usuarios y mantenimiento. |
| Contador | Externo (no usa el sistema) | Recibe las ventas para facturar. |
| Proveedores | Externos (no usan el sistema) | Reciben pedidos por WhatsApp o por su web. |
| Payway | Externo | Sus liquidaciones se importan. |

---

## 1. Vencimientos y stock

### Requisitos funcionales (todos prioridad 1)
| ID | Requisito | Origen |
|---|---|---|
| RF-VTO-01 | Cada producto tiene un **tipo de vencimiento**: *vencimiento corto*, *normal* o *no vence*. Por defecto lo hereda de su categoría. | A (mod. IA) |
| RF-VTO-02 | No se puede confirmar un ingreso de stock de un producto *de vencimiento corto* o *normal* sin **fecha de vencimiento**. El **código de lote es opcional**: si el envase no lo trae, el sistema genera un **lote interno** (red-team RT-26, decisión de Agus). Los productos *no vence* quedan exentos. La regla aplica a ingresos nuevos; el stock existente sin fecha sigue RF-VTO-11. Tampoco se confirma un ingreso con **fecha de vencimiento anterior a hoy**: se bloquea, no se advierte. | A (mod. IA); fecha pasada y lote opcional: A |
| RF-VTO-03 | El umbral de "próximo a vencer" se define **por categoría**, con un valor general por defecto y **excepción por producto** (RN-VTO-02). | IA, aceptado por A |
| RF-VTO-04 | La pantalla de inicio muestra un **calendario de vencimientos**. Los lotes de vencimiento corto se destacan. | A |
| RF-VTO-05 | **ABM de vencimientos**, al que se entra desde el ABM de productos (no desde la barra lateral). Permite consultar lotes, corregir la fecha con motivo y registrar bajas. | A |
| RF-VTO-06 | Cuando hay lotes que entran en "próximo a vencer", el sistema **crea una tarea** en la lista compartida (D-005): **una por día, agrupando los lotes**. | IA, aceptado por A |
| RF-VTO-07 | Para cada lote próximo a vencer, el sistema **siempre sugiere una promoción**, con un **% por defecto según su categoría**, editable antes de aprobar; si el precio con descuento queda **bajo el costo**, avisa. La sugerencia aparece en el ABM de vencimientos y en la tarea automática, y **solo la puede aprobar el Administrador o el Superadmin**; sin aprobación no se aplica. | A + IA |
| RF-VTO-08 | Al vender, el stock se descuenta del lote que vence primero (**FEFO**), sin elegir lote. Los lotes **sin fecha se venden primero**; si no alcanza el stock, el faltante queda **sin lote** hasta conciliarlo. | IA, aceptado por A; completa INV-05 (P) |
| RF-VTO-09 | Si el lote descontado está vencido o próximo a vencer, el detalle de la venta **siempre muestra una advertencia**, sin bloquear. | A |
| RF-VTO-10 | **Baja por merma** con motivo (*vencido*, *roto*) y costo. Lo vendido bajo costo **no es una baja** (ya salió del stock con la venta): esa pérdida se mide desde las ventas con promoción por vencimiento (red-team RT-11). La registran la **administración y la vendedora**; la vendedora **no ve el costo** (lo calcula el servidor con el costo del lote). Hay un informe mensual de pérdida por vencimiento. | IA, aceptado por A; mide el objetivo O1. Quién la registra: S-ARQ-03, confirmado por A |
| RF-VTO-11 | El stock sin fecha queda como **desconocido**. Desde el celular hay una **recorrida guiada** por categoría crítica para cargar las fechas. | IA, aceptado por A; ratifica INV-04/06 (P) |
| RF-VTO-12 | **Plan de conservación** de frescos por categoría, con excepción por producto: **días en heladera** desde la recepción antes de freezar (ejemplo: 7 días). | D (audio 04/11) + IA |
| RF-VTO-13 | Cuando se cumple el plazo, la revisión diaria crea una **tarea "freezar lote X"**. Al marcarlo como freezado, **todo el lote** pasa a *congelado*. | D + IA, aceptado por A |
| RF-VTO-14 | Un lote **congelado conserva la fecha del envase**. Al pasar esa fecha queda como *vencido según envase, en tolerancia de freezer* hasta **3 meses después** (configurable); antes de cumplirse se **avisa con el umbral de la categoría** para venderlo, y al cumplirse se crea una tarea de baja por merma. Si se puede **vender** en ese período depende de la normativa alimentaria: **riesgo aceptado** por Agus en el red-team (RT-08), a consultar (`08`); la venta advierte (RF-VTO-09). | A + IA |
| RF-VTO-15 | **Ajuste de stock por conteo:** la administración registra el conteo físico de un producto (y del lote, si se conoce); el sistema genera un **movimiento de ajuste** por la diferencia, con **motivo obligatorio** y auditoría. Concilia los faltantes vendidos sin lote (M-03) y las diferencias de granel. Solo administración. | A (red-team RT-10) |

### Reglas de negocio
- **RN-VTO-01** · Desconocido no es vencido: un lote sin fecha nunca dispara alertas de vencido. *(P, ratificada)*
- **RN-VTO-02** · El umbral se resuelve en orden: el del producto, si existe; si no, el de la categoría; si no, el general. *(IA)*
- **RN-VTO-03** · Vender un lote vencido no se bloquea, pero queda registrado que se vendió con advertencia. *(A)* **Riesgo aceptado** en el red-team (RT-07/08, decisión de Agus): el FEFO puede descontar un lote vencido aunque se entregue uno fresco (se corrige con el conteo, RF-VTO-15), y la normativa alimentaria sobre vender vencidos queda a consultar (`08`).
- **RN-VTO-04** · Corregir la fecha de un lote exige motivo y queda auditado, con autor y fecha. *(IA)*
- **RN-VTO-05** · Una promoción sugerida no modifica precios hasta que la aprueba el Administrador o el Superadmin. *(A + IA)*
- **RN-VTO-06** · Un lote se freeza **completo**; no se divide. *(A)*
- **RN-VTO-08** · El % de la promoción sugerida sale de la **categoría** (valor por defecto configurable) y la administración lo puede editar; un precio bajo costo se avisa pero no se bloquea. *(IA, aceptado por A)*
- **RN-VTO-07** · Tolerancia de freezer = fecha del envase + 3 meses (configurable). Un lote congelado no pasa a "vencido" para baja hasta que termina la tolerancia. *(A)*

### Criterios de aceptación
- **CA-VTO-02a** · *Dado* un budín (*vencimiento corto*), *cuando* se carga un ingreso de 10 unidades sin fecha, *entonces* el sistema no lo confirma e indica que falta la fecha.
- **CA-VTO-02b** · *Dado* un producto *no vence*, *cuando* se carga un ingreso sin fecha, *entonces* se confirma normalmente.
- **CA-VTO-02c** · *Dado* un yogur (*vencimiento corto*), *cuando* se carga un ingreso con fecha de vencimiento de ayer, *entonces* el sistema no lo confirma e indica que la fecha ya pasó.
- **CA-VTO-03** · *Dado* que la categoría "Panificados" tiene un umbral de 7 días, *cuando* un lote de budín vence el 11/11 y hoy es 04/11, *entonces* aparece como "próximo a vencer" en el calendario.
- **CA-VTO-06** · *Dado* que hoy entran 4 lotes en "próximo a vencer", *cuando* el sistema hace la revisión diaria, *entonces* crea **una** tarea con los 4 lotes, no cuatro tareas.
- **CA-VTO-07** · *Dado* un lote próximo a vencer con promoción sugerida, *cuando* la vendedora consulta el ABM de vencimientos, *entonces* ve la sugerencia pero no puede aprobarla; *cuando* la aprueba la dueña, *entonces* la promoción queda vigente.
- **CA-VTO-08** · *Dado* un producto con un lote A (5 u., vence 10/11) y un lote B (8 u., vence 30/11), *cuando* se venden 7 unidades, *entonces* se descuentan 5 del A y 2 del B.
- **CA-VTO-09** · *Dado* que el lote A está vencido, *cuando* se vende, *entonces* el detalle de la venta muestra la advertencia y la venta se confirma igual.
- **CA-VTO-10** · *Dado* que se dan de baja 3 budines vencidos con costo ficticio de $1.000 c/u, *cuando* se consulta el informe del mes, *entonces* la pérdida por vencimiento suma $3.000.
- **CA-VTO-12** · *Dado* un lote de yogures recibido el 04/11 cuya categoría tiene 7 días de heladera, *cuando* llega el 11/11, *entonces* aparece la tarea "freezar lote X".
- **CA-VTO-14** · *Dado* un lote congelado con fecha de envase 01/12, *entonces* desde el 02/12 figura como *vencido según envase, en tolerancia de freezer*, con límite el 01/03; *cuando* llega el 02/03, *entonces* se crea la tarea de baja por merma.
- **CA-VTO-15** · *Dado* un producto con stock 12 en el sistema, *cuando* la administración cuenta 10 y registra el motivo "faltante sin lote", *entonces* se genera un ajuste de −2 con autor y motivo; *cuando* lo intenta la vendedora, *entonces* el servidor lo rechaza.

### Para otros artefactos
- **04-logica:** diagrama de estados del lote (vigente → próximo a vencer → vencido → dado de baja; y desconocido) y flujo de la revisión diaria.
- **07-interfaz:** calendario de inicio y acceso al ABM de vencimientos desde el ABM de productos.
- **Supuesto (depende de 02/06):** existe un proceso diario automático que genera las tareas y las sugerencias de promoción.

---

## 2. Compras y proveedores

### Requisitos funcionales
| ID | Requisito | Prior. | Origen |
|---|---|---|---|
| RF-COM-01 | Un producto puede tener **varios proveedores**, uno marcado como **preferido**. Por cada proveedor se guarda el último costo y el **código o descripción que usa ese proveedor**. | 1 | IA, aceptado por A |
| RF-COM-02 | **Stock mínimo dinámico:** el sistema calcula el punto de reposición de cada producto con sus ventas recientes (promedio de las últimas semanas × días de cobertura) y lo **recalcula a medida que cambian las ventas**. El promedio se calcula **solo con los días en que hubo stock** (con menos de 7 días con stock en el período, vale solo el mínimo manual), y al faltante se le descuenta lo que ya está **en camino** en pedidos enviados. Opcionalmente se carga un mínimo manual, que funciona como piso. | 1 | IA, mod. A |
| RF-COM-03 | **Sugerencia de compra agrupada por proveedor**, con el total de cada uno, a partir de los productos que están por debajo del punto de reposición. | 1 | IA, aceptado por A; dolor de la dueña |
| RF-COM-04 | **Monto mínimo de pedido** configurable por proveedor. Si no se alcanza, los ítems quedan como *"esperar y juntar con el próximo pedido"*, salvo los **urgentes** (stock en cero). | 1 | IA, aceptado por A |
| RF-COM-05 | Cada proveedor tiene un **canal de pedido** (web / WhatsApp / otro) y un link a su web. | 1 | A (mod. IA) |
| RF-COM-06 | El pedido se arma desde la sugerencia, se puede editar y tiene estados: *borrador → enviado → recibido parcial / recibido total*. Se muestra como **lista para tildar** mientras se carga en la web del proveedor; para WhatsApp, se puede **copiar como texto**. Si llega solo una parte, la administración puede **cerrarlo con faltante**, y lo que faltó vuelve a la próxima sugerencia. | 1 | A (mod. IA) |
| RF-COM-07 | Al registrar una recepción se puede **vincular al pedido**, y el estado del pedido se actualiza según lo recibido. La **recepción sin pedido** está permitida y es el caso más común; si hay un pedido enviado al mismo proveedor, el sistema **sugiere vincularla** (no obliga). **Tanda 1:** recepción sin pedido y vínculo a factura; el vínculo a pedido y la sugerencia de vincular van en la tanda 2 (D-11 (dudas)). | 1 | IA |
| RF-COM-08 | La **vendedora** ve la sugerencia, arma pedidos y **registra recepciones** con cantidades, lote y fecha, **sin ver costos**. El costo lo completa la administración. **Tanda 1:** las recepciones; la sugerencia y los pedidos van en la tanda 2 (D-11 (dudas)). **Hoy** recibe solo A S, con lote y vencimiento opcionales; la recepción de la vendedora y la fecha obligatoria van en F2.2 (D-12 (dudas)). | 1 | IA, aceptado por A; dueña (pregunta 5) |
| RF-COM-09 | Documento de proveedor, recepción física y pago son **tres efectos separados**: generan deuda, stock y dinero, respectivamente. | 1 | P, ratificado |
| RF-COM-10 | Cuenta corriente del proveedor, agenda de pagos por vencimiento y pagos **parciales y combinados**, aplicados a una o varias obligaciones. | 1 | P, ratificado |
| RF-COM-11 | Gastos con rubros y subrubros. El gasto y su pago son operaciones distintas. | 1 | P, ratificado |
| RF-COM-12 | Correcciones auditadas: revertir pago, anular recepción y anular documento, con motivo y sin borrar el historial. | 1 | P, ratificado |
| RF-COM-13 | La dueña puede **registrar un pago a proveedor o un gasto desde el celular**. | 1 | D (pregunta 7) |
| RF-COM-14 | Sugerir un **producto alternativo** en el proveedor principal cuando el faltante es de un proveedor que no llega al mínimo. | 2 | IA, aceptado por A |
| RF-COM-15 | **Informe de baja rotación y bajo margen** ("qué dejar de pedir"), solo para la administración. | 2 | A (relevamiento) + IA |
| RF-COM-16 | **Pedido programado** por proveedor: frecuencia (semanal o cada 15 días), **día de llegada** y productos base con **cantidad base**. Pensado para que los frescos lleguen frescos. | 1 | D (audio 04/11) + IA |
| RF-COM-17 | Cada proveedor tiene su **cierre de pedido** (cuántos días antes de la llegada hay que pedir). Ese día el sistema arma el **borrador** y crea la tarea "hacer pedido a [proveedor]". | 1 | D + A |
| RF-COM-18 | La cantidad sugerida del pedido programado **no es fija**: parte de la cantidad base y **se ajusta según lo vendido desde el último pedido**; se puede editar. Una ocurrencia se puede **saltar o mover** a mano (feriados). | 1 | IA, aceptado por A; D |

### Reglas de negocio
- **RN-COM-01** · El punto de reposición es el mayor entre el cálculo por ventas y el mínimo manual, si hay uno. *(IA, mod. A)*
- **RN-COM-02** · Un producto sin ventas en el período no genera sugerencia por cálculo, solo por mínimo manual. Si no tiene ninguno de los dos, no se sugiere. *(IA)*
- **RN-COM-03** · Recibir mercadería no vuelve a crear deuda, y pagar no vuelve a crear un gasto. *(P, ratificada)*
- **RN-COM-04** · La vendedora nunca recibe costos, deuda ni pagos de proveedores, ni por pantalla ni por API. *(P, ratificada; amplía el acceso de la vendedora a pedidos y recepciones)*
- **RN-COM-06** · En el pedido programado se repone según lo vendido en el último ciclo, descontando el stock vigente; la cantidad base se usa cuando no hay historial. La fórmula exacta se define en `04-logica`. *(IA, aceptado por A)*
- **RN-COM-05** · Un proveedor inactivo conserva su historial y puede recibir pagos de deudas existentes, pero no nuevos pedidos ni recepciones. *(P, ratificada)*

### Criterios de aceptación
- **CA-COM-02** · *Dado* un producto que vendió 20 u. por semana en el último mes, con 14 días de cobertura, *entonces* su punto de reposición es 40 u. *Cuando* las ventas bajan a 10 u. por semana, *entonces* pasa a 20 u., sin que nadie lo edite.
- **CA-COM-02b** · *Dado* ese mismo producto con un mínimo manual de 30 u. y ventas de 10 u. por semana, *entonces* el punto de reposición es **30** (el mínimo funciona como piso).
- **CA-COM-04** · *Dado* el proveedor X con un mínimo de $50.000 y un faltante sugerido de $8.000 que no está en cero, *cuando* se genera la sugerencia, *entonces* ese ítem aparece como *"esperar"* y no arma un pedido. *Si* el producto está en cero, *entonces* aparece como *urgente* igual.
- **CA-COM-06** · *Dado* un pedido al proveedor Y (canal web), *cuando* se abre, *entonces* muestra el link a su web y la lista de productos con el código de Y y una casilla para tildar cada uno.
- **CA-COM-08** · *Dado* que la vendedora registra una recepción de 12 u. con lote y fecha, *entonces* la recepción se guarda sin costo y queda **pendiente de costo** para la administración. La vendedora no ve el costo en ningún momento.
- **CA-COM-17** · *Dado* un pedido programado de yogures con llegada los lunes y cierre 2 días antes, *cuando* es sábado, *entonces* el sistema arma el borrador y crea la tarea "hacer pedido a [proveedor]". *Si* el lunes es feriado, *entonces* se puede saltar esa ocurrencia.

### Para otros artefactos
- **04-logica:** cálculo del punto de reposición; flujo pedido → recepción → documento → pago.
- **05-datos:** relación producto–proveedor con código y costo; estados del pedido.
- **Supuestos a definir en los Días 4 y 5:** período de ventas y días de cobertura (propuesta: 4 semanas y 14 días, configurables); tratamiento de productos nuevos sin ventas.

---

## 3. Clientes

### Requisitos funcionales
| ID | Requisito | Prior. | Origen |
|---|---|---|---|
| RF-CLI-01 | Ficha de cliente: nombre, **DNI**, teléfono, email, etiquetas de preferencia, **consentimiento para etiquetas** (propio, con fecha; D-022), consentimiento para mensajes y cuenta corriente habilitada sí/no. Sin consentimiento de etiquetas no se guardan etiquetas. | 1 | P + A + IA |
| RF-CLI-02 | **Etiquetas de preferencia** configurables (sin TACC, sin azúcar, sin lactosa, keto, vegano, kosher, orgánico…). Son **las mismas que usan los productos**. Un cliente puede tener varias. Las que revelan salud, religión o convicciones (sin TACC, sin lactosa, sin azúcar, kosher y **vegano**, D-25 (dudas)) se marcan como **sensibles** (D-022). Se implementa en F3.2. | 1 | IA, aceptado por A; D-006; D-25 (dudas): A |
| RF-CLI-03 | **Productos habituales**: se calculan solos con el historial de compras del cliente (los que más lleva). | 1 | IA + A |
| RF-CLI-04 | **Sugerencia de etiqueta** a partir de las compras (al menos 5 compras y 80 % de renglones con esa etiqueta). Se guarda solo si un usuario la confirma; si se rechaza, no se vuelve a sugerir por 30 días. **No se sugieren etiquetas sensibles** ni a clientes sin consentimiento de etiquetas (D-022). | 1 | A + IA |
| RF-CLI-05 | Búsqueda de cliente por **nombre o DNI**. Por defecto, la venta es a **consumidor final**. | 1 | A; P ratificado |
| RF-CLI-06 | Con un cliente elegido en la venta, un botón **"preferencias del cliente"** abre un tooltip con: etiquetas, productos habituales, **habituales sin stock o por debajo del punto de reposición** y productos aptos según sus etiquetas. La información **no se muestra sola** al elegir el cliente; el botón muestra un **indicador chico** cuando hay un habitual sin stock. **Sin consentimiento de etiquetas**, el tooltip no muestra etiquetas, habituales ni aptos (RN-CLI-06). | 1 | A (mod. IA) |
| RF-CLI-07 | La **vendedora** ve etiquetas y habituales **sin importes**. El historial con montos y la cuenta corriente son de la administración. El saldo pendiente lo ve **solo al cobrar**. | 1 | IA, aceptado por A; amplía SEG-02 (P) |
| RF-CLI-08 | Cuenta corriente: se habilita por cliente; los cobros se aplican a una o varias ventas; sin anticipos ni saldos a favor en la primera versión. | 1 | P, ratificado |
| RF-CLI-09 | **Límite de deuda** opcional por cliente. Si una venta lo supera, **se advierte sin bloquear**. | 1 | IA, aceptado por A |
| RF-CLI-10 | **Consentimiento para mensajes** (WhatsApp / email) con la fecha en que se otorgó o revocó. Sin consentimiento, el cliente no entra en campañas. | 1 | IA, aceptado por A |
| RF-CLI-11 | La administración puede **suspender la cuenta corriente** de un cliente: mientras está suspendida, puede comprar al contado y pagar lo que debe, pero no sumar deuda nueva. | 1 | IA, aceptado por A; cierra un pendiente del prototipo |

### Reglas de negocio
- **RN-CLI-01** · Las etiquetas de un cliente nunca se asignan solas: el sistema solo las sugiere. *(IA; refuerza D-006)*
- **RN-CLI-02** · Un producto es "apto" para un cliente si tiene **todas** sus etiquetas. *(IA)*
- **RN-CLI-03** · Un cliente sin cuenta corriente habilitada no puede dejar deuda. *(P, ratificada; COB-04)*
- **RN-CLI-04** · El DNI es **opcional**; cuando está cargado, es único por cliente. *(IA; mod. A: opcional)*
- **RN-CLI-05** · Valores configurables de habituales y etiquetas: ventana de 3 meses, habitual con ≥ 2 compras, 5 en el tooltip, ≥ 5 compras y 80 % para sugerir etiqueta, 30 días sin re-sugerir una rechazada. *(IA, aceptado por A)*
- **RN-CLI-06** · Los **productos habituales** revelan lo mismo que las etiquetas (por ejemplo, "budín sin TACC"): se muestran **solo si el cliente dio el consentimiento de etiquetas**. *(A, red-team RT-15)*

### Criterios de aceptación
- **CA-CLI-03** · *Dado* un cliente que en los últimos 3 meses compró yerba 6 veces y budín sin TACC 4 veces, *cuando* se abren sus preferencias, *entonces* esos dos productos aparecen primero en los habituales.
- **CA-CLI-04** · *Dado* que el 80 % de las compras del cliente son productos orgánicos, *entonces* el sistema sugiere la etiqueta "orgánico". *Cuando* nadie la confirma, *entonces* el cliente sigue sin etiqueta.
- **CA-CLI-04b** · *Dado* que el 80 % de las compras del cliente son productos sin TACC (etiqueta **sensible**), *entonces* el sistema **no** sugiere esa etiqueta. *Dado* un cliente sin consentimiento de etiquetas, *entonces* no se le sugiere ninguna y su tooltip no muestra etiquetas ni habituales.
- **CA-CLI-06** · *Dado* un cliente con la yerba como habitual y la yerba sin stock, *cuando* se elige el cliente, *entonces* solo aparece el indicador en el botón; *cuando* se abre "preferencias del cliente", *entonces* el tooltip muestra *"habitual sin stock"*.
- **CA-CLI-07** · *Dado* que la vendedora abre las preferencias de un cliente, *entonces* ve etiquetas y habituales sin importes. *Cuando* va a cobrarle, *entonces* ve su saldo pendiente.
- **CA-CLI-09** · *Dado* un cliente con un límite de $30.000 y una deuda de $25.000, *cuando* se le vende $10.000 a cuenta corriente, *entonces* aparece la advertencia y la venta se puede confirmar.

### Para otros artefactos
- **07-interfaz:** botón "preferencias del cliente", tooltip e indicador.
- **08-seguridad:** el DNI es un dato personal identificatorio y las etiquetas son sensibles por cercanía (D-006): definir quién los ve y cómo se protegen.

---

## 4. Ventas, caja y cobros

### Requisitos funcionales
| ID | Requisito | Prior. | Origen |
|---|---|---|---|
| RF-VEN-01 | Carga de productos por búsqueda o por código de barras: unidad entera o kg con 3 decimales. En la PC del local, con **lector USB**. | 1 | P, ratificado; A |
| RF-VEN-02 | Desde el **celular**: consultar precios, cargar la venta y **escanear códigos con la cámara**. | 1 | D (pregunta 7) + A |
| RF-VEN-03 | El precio lo calcula el servidor y queda fijado en la venta: un cambio posterior de precio no la modifica. | 1 | P, ratificado |
| RF-VEN-04 | El total se redondea a pesos enteros **siempre a favor del cliente**, es decir, hacia abajo. | 1 | **A, modifica DEC-01 (P)** |
| RF-VEN-05 | **Stock negativo permitido con advertencia.** Se puede configurar el bloqueo cuando el inventario esté conciliado. | 1 | P, ratificado |
| RF-VEN-06 | La venta es a consumidor final o a un cliente identificado (ver sección 3). | 1 | P, ratificado |
| RF-VEN-07 | **Comprobante no fiscal**, imprimible o para compartir. | 1 | IA, aceptado por A |
| RF-VEN-08 | La vendedora ve sus ventas del día y puede recuperar una venta anterior **solo para cobrarla**. La administración ve todas. | 1 | P, ratificado |
| RF-VEN-09 | Correcciones auditadas: anular una venta (si está pagada, revierte sus cobros en el mismo paso; F1.5) y revertir solo el cobro de un cliente con cuenta corriente cuando la venta no tiene descuento por medio de pago (M-13; D-42, D-47, D-50 y D-51 (dudas)). | 1 | P, ratificado |
| RF-VEN-10 | **Exportación para el contador:** total de ventas del mes, con **desglose por semana** y **subtotal por medio de pago**, solo para la administración. Los primeros días del mes se crea una **tarea** en la lista compartida (D-005): *"pasar las ventas al contador"*. **A implementar en F3.5:** la exportación agrupa por la fecha de **cada evento** (la venta en su mes, la anulación en el suyo), no por el estado actual de la venta (D-48 (dudas)); un mes exportado ya no admite ventas con esa fecha (RN-VEN-05). | 1 | A + IA; D-48 (dudas): A |
| RF-COB-01 | Cobros parciales y múltiples, con medios combinados: efectivo, transferencia, débito, crédito y QR. | 1 | P, ratificado |
| RF-COB-02 | Un cobro se puede aplicar a varias ventas del mismo cliente. | 1 | P, ratificado |
| RF-COB-03 | **Vuelto:** en un cobro en efectivo se registra el efectivo entregado y el sistema calcula el vuelto; a la caja entra solo lo que cubre la venta. Lo entregado **se guarda** (D-7 (dudas)); si no se carga, queda vacío y no hay vuelto (D-39 (dudas)). Con solo "Entregó", lo entregado tiene que **cubrir lo que falta**: si no alcanza, no se confirma y se muestra cuánto falta; la deuda nunca sale de un efectivo corto (D-37 (dudas)). Si el vuelto supera N veces lo aplicado (N configurable por la administración, 5 por defecto), la revisión advierte sin bloquear (D-38 (dudas)). Para dejar saldo a un cliente con cuenta corriente con un único efectivo, botón **"Dejar a cuenta corriente"**: la vendedora indica lo que se aplica (0 = todo a cuenta) y con saldo no corresponde el descuento por medio de pago (RN-PRE-07; D-44 (dudas)). | 1 | IA, aceptado por A; D-37 a D-39 y D-44 (dudas): A |
| RF-CAJ-01 | Turnos de caja: apertura con fondo, movimientos y cierre contando **solo efectivo**. Si hay diferencias, se registran con motivo. | 1 | P, ratificado |
| RF-CAJ-02 | Las dos usan la misma caja física, con fondo variable entre turnos. El retiro a caja mayor lo hace solo la administración. | 1 | P, ratificado |
| RF-CAJ-03 | La vendedora no puede editar un turno que ya confirmó. Las correcciones las hace la administración, con auditoría. | 1 | P, ratificado |
| RF-CAJ-04 | **Un solo turno abierto por caja.** Cualquier usuario puede vender y cobrar en efectivo dentro de ese turno; queda registrado quién cobró. | 1 | IA, aceptado por A |
| RF-CAJ-05 | El turno abre con el fondo que dejó el anterior como **efectivo esperado**; quien abre lo cuenta y lo confirma, y una diferencia se registra con motivo. **Conteo a ciegas** (D-27 (dudas)): quien abre carga lo contado y recién después ve el esperado y la diferencia. Puede **recontar**, y cada conteo declarado queda auditado con autor y hora. La diferencia no bloquea la apertura. | 1 | IA, aceptado por A; cierra un pendiente del prototipo; D-27 (dudas): A |

### Reglas de negocio
- **RN-VEN-01** · El redondeo se aplica **una sola vez, al total**, y siempre hacia abajo. *(A, modifica DEC-01)*
- **RN-VEN-02** · Ante un reintento o un doble clic, la venta, el cobro y el stock no se duplican. *(P, ratificada; TX-02)*
- **RN-VEN-03** · Si falla una parte de la confirmación, no queda nada confirmado a medias. *(P, ratificada; TX-01)*
- **RN-VEN-04** · Si un precio cambió entre la vista previa y la confirmación, se muestra el total nuevo y se pide revisión; no se cobra otro importe en silencio. *(P, ratificada)*
- **RN-VEN-05** · **Fecha del comprobante por rol:** la vendedora carga la fecha de hoy, o la de ayer con motivo obligatorio; la administración, cualquier fecha que no sea futura, con motivo y auditoría si no es hoy. Nunca una fecha de un mes ya pasado al contador. La venta va igual al **turno abierto actual** (stock y cobro), con la fecha comercial elegida. *(A, D-30 (dudas))*
- **RN-CAJ-01** · Los cobros con transferencia o tarjeta no suman al efectivo esperado del turno. *(P, ratificada; CAJ-02)*

### Criterios de aceptación
- **CA-VEN-04** · *Dado* un total de $12.345,80, *cuando* se confirma la venta, *entonces* se cobran **$12.345**. *Dado* $12.345,50, *entonces* también $12.345.
- **CA-VEN-02** · *Dado* que la dueña usa el celular, *cuando* escanea el código de un producto con la cámara, *entonces* el producto se agrega a la venta.
- **CA-VEN-10** · *Dado* que es 1 de diciembre, *entonces* aparece la tarea *"pasar las ventas al contador"*. *Cuando* la administración exporta noviembre, *entonces* obtiene el total del mes con el subtotal de cada semana y de cada medio de pago.
- **CA-CAJ-05** · *Dado* que el turno anterior dejó $10.000 en la caja, *cuando* la vendedora va a abrir, *entonces* no ve el esperado hasta cargar lo contado. *Cuando* carga $9.900, *entonces* ve el esperado y una diferencia de −$100, y abre el turno con un motivo. *Si* recuenta antes de abrir, *entonces* los dos conteos quedan en la auditoría con autor y hora. *(D-27 (dudas))*
- Criterios de cobros y caja: se toman del prototipo (`docs/12-criterios-aceptacion.md`: COB-01 a 04, CAJ-01 a 04, TX-01/02), **ratificados**. Única excepción: el redondeo (RN-VEN-01).

### Supuestos
- ~~**S-VEN-01**~~ · **Confirmado (2026-11-04):** el contador usa el subtotal por medio de pago. Era un agregado de la IA; Agus lo consultó con él.

---

## 5. Precios y promociones, etiquetas, Payway y migración

### Requisitos funcionales
| ID | Requisito | Prior. | Origen |
|---|---|---|---|
| RF-PRE-01 | Listas de precios con vigencia, asignables a clientes. | 1 | P, ratificado |
| RF-PRE-02 | Promociones por **porcentaje**, **2x1** y **segunda unidad al X %**, por días, vigencia, producto o categoría. | 1 | P + A |
| RF-PRE-03 | **Promoción por vencimiento** (ver RF-VTO-07): se aplica al producto hasta agotar las unidades del lote o hasta su vencimiento, lo que pase primero. | 1 | IA, aceptado por A |
| RF-PRE-04 | Descuento manual: la vendedora hasta un % máximo configurable, la administración sin límite. Siempre con motivo y auditado. El tope de la vendedora es **15 %**, por renglón y a toda la venta, y lo controla el servidor (D-40 (dudas)); se configura en la pantalla "Descuentos y parámetros" de la administración, con motivo y auditoría (D-43 (dudas)). | 1 | IA, aceptado por A; D-40 y D-43 (dudas): A |
| RF-PRE-05 | **Precio sugerido = costo × (1 + colchón de seguridad) × (1 + margen)**. El colchón (hoy 30 %) es **único para todos los productos** y configurable en un solo lugar. El margen sale de la regla de D-013 (RN-PRE-04). El **costo base** es el mayor último costo entre los proveedores activos del producto (RN-PRE-05). **Sin redondeo automático:** la administración ajusta el precio al confirmarlo. Al cambiar el costo en una recepción, el precio sugerido se recalcula y **lo confirma la administración**. | 1 | A + D (D-013) + IA |
| RF-PRE-06 | Actualización masiva de precios por proveedor, marca o categoría, con vista previa. | 1 | IA |
| RF-PRE-07 | Lista de **etiquetas a reimprimir** cada vez que cambia un precio. | 1 | IA, aceptado por A |
| RF-PRE-08 | **Etapa 2:** actualización **automática** del precio al cambiar el costo, con un aviso diario en el inicio de los precios que cambiaron y opción de reimprimir. Los productos con **precio manual** (RF-PRE-09) no se actualizan solos: el sistema avisa que bajó su margen. | 2 | A + D |
| RF-PRE-09 | **Precio manual** por producto (para premium cuyo precio fija el mercado o la marca): el sistema **muestra el margen real** que queda y **avisa** si queda por debajo de un margen mínimo configurable. | 1 | D + IA (D-013) |
| RF-ETQ-01 | Etiquetas A4 con código de barras; para granel, precio por 100 g. | 1 | P, ratificado |
| RF-PAY-01 | Conciliación Payway por importación de liquidaciones: bruto, arancel y neto; la acreditación cancela el pendiente sin crear ventas ni cobros nuevos. | 1 | P, ratificado (PAY-01 a 03) |
| RF-MIG-01 | Migración de clientes, productos, proveedores y saldos con el método del prototipo (analizar → mapear → aprobar → ensayar → importar → conciliar). La dueña aprueba los saldos antes de operar. | 1 | P, ratificado |
| RF-MIG-02 | **Migración del historial de ventas** (hay datos desde el 01/01/2025; como mínimo, el último año) como historial para cálculos e informes (stock mínimo dinámico, habituales, informes), **sin descontar stock ni generar cobros**. | 1 | A + IA; ratifica MIG-03 (P) |

### Reglas de negocio
- **RN-PRE-01** · Se aplica el mayor descuento elegible por renglón, sin acumular. *(P, ratificada; DEC-02)*
- **RN-PRE-02** · Un cambio de precio no altera ventas anteriores. *(P, ratificada)*
- **RN-PRE-03** · Colchón y margen se aplican **uno sobre el otro**, no se suman. *(A)*
- **RN-PRE-04** · El margen se toma de la regla **más específica**: producto > marca > categoría > general. No hay nivel por proveedor. *(D-013: IA, simplificada con las respuestas de la dueña)*
- **RN-PRE-06** · Si el costo usado para el precio sugerido tiene **más de 30 días**, el sistema avisa que está **desactualizado**. Si no hay costos de los últimos 90 días, usa el último disponible con ese aviso. *(A + IA)*
- **RN-PRE-07** · El descuento por medio de pago entra en la comparación de descuentos **solo si toda la venta se paga con ese medio**; en un pago mixto no aplica. Efectivo y transferencia cuentan como **un mismo medio**: un pago mixto entre los dos califica; con tarjeta o QR, no. Si queda saldo a cuenta corriente, no corresponde (D-44 (dudas)). Las reglas son **configurables** por la administración (días de la semana, % y monto mínimo, que el bruto antes de otras promociones tiene que superar); hoy: jueves y viernes 5 %, miércoles 10 % si la compra supera $30.000, el resto de los días sin descuento (D-5 (dudas)). Se aplica la regla del día de la **fecha del comprobante**, también con fecha anterior (D-41 y D-46 (dudas)). *(IA, aceptado por A; cierra un pendiente del prototipo; D-5, D-41, D-44 y D-46 (dudas): A)*
- **RN-PRE-05** · El costo base para el precio sugerido es el **mayor** de los últimos costos de los proveedores activos del producto, **considerando solo costos de los últimos 90 días**. *(D + IA)*

### Criterios de aceptación
- **CA-PRE-01** · *Dado* un renglón con lista 10 %, promoción 15 % y descuento por efectivo 5 %, *entonces* se aplica **solo el 15 %**. *(P, DES-01)*
- **CA-PRE-05a** · *Dado* un costo de $1.000, colchón 30 % y margen 40 %, *entonces* el precio sugerido es **$1.820**.
- **CA-PRE-05c** · *Dado* un producto con último costo $1.000 (proveedor X) y $1.100 (proveedor Y), ambos de los últimos 90 días, *entonces* el precio sugerido usa **$1.100**. *Si* el costo de Y tiene más de 90 días, *entonces* usa $1.000.
- **CA-PRE-09** · *Dado* una granola premium con costo base $1.000 y precio manual $1.500, *entonces* el sistema muestra un margen real del 15,4 % sobre costo con colchón ($1.500 / $1.300 − 1) y avisa si el mínimo configurado es mayor.
- **CA-PRE-05b** · *Cuando* una recepción cambia ese costo a $1.200, *entonces* el sistema sugiere **$2.184**; *cuando* la administración lo confirma, *entonces* el producto entra en la lista de etiquetas a reimprimir.
- **CA-PRE-03** · *Dado* un lote de 6 budines próximo a vencer con la promoción aprobada, *cuando* se venden las 6 unidades, *entonces* la promoción deja de aplicarse.

### Supuestos
- ~~**S-MIG-01**~~ · **Confirmado por Agus (2026-11-04):** Loguisoft exporta el historial de ventas desde el 01/01/2025.

---

## 6. Tareas, objetivos, recompra, mensajes, fidelización, take away y novedades

### Requisitos funcionales
| ID | Requisito | Prior. | Origen |
|---|---|---|---|
| RF-TAR-01 | **Lista de tareas compartida (básica):** tareas manuales y automáticas (vencimientos, contador); marcar como hecha registra quién la hizo (D-005). | **1** | IA, aceptado por A (sube desde prioridad 2; `01-problema` v2.2) |
| RF-TAR-02 | Tareas **recurrentes** por día de la semana, con **asignación opcional** a una persona. | 2 | D + IA; D-005 |
| RF-OBJ-01 | Objetivo mensual **sugerido** de **ventas y de margen**, por total y por categoría, con un método **simple y explicable** (promedio de los últimos meses o mismo mes del año anterior, ajustado por un % que carga la administración). La dueña lo puede editar; el avance se ve en el inicio. | 2 | A + IA (nivel 1, "sí o sí") |
| RF-OBJ-02 | **A evaluar:** asesor con IA que redacta recomendaciones a partir de los números del sistema, sin inventar cifras. Su costo y el envío de datos del negocio a un servicio externo se evalúan en `06-arquitectura` y `08-seguridad`. | 2 (a evaluar) | IA, A lo deja para evaluar (nivel 3) |
| RF-REC-01 | **Recordatorio de recompra:** lista de clientes que no vinieron cuando se esperaba según sus habituales (pasó 1,5 veces su intervalo medio de compra), con un botón para escribirles por WhatsApp a mano (solo con consentimiento, RF-CLI-10). | 2 | IA, aceptado por A |
| RF-MSJ-01 | Mensajes y promociones a clientes por **WhatsApp manual** (el sistema abre el chat con el texto armado) y por **email**, solo a clientes con consentimiento. Incluye el envío del resumen de compra, **con los nombres reales de los productos** (el cliente tiene que saber qué compró; decisión de Agus, red-team RT-15). | 2 | A |
| RF-FID-01 | **Descuento por frecuencia** (ejemplo ficticio: 5 compras en el mes → 10 % en la siguiente), con el motor de promociones. | 2 | IA, aceptado por A |
| RF-TKA-01 | **Pedidos take away** cargados a mano, con estados *pendiente → armado → retirado / cancelado*. | 2 | IA + A |
| RF-TKA-02 | Al pasar a *armado*, el stock **queda reservado** (por producto). Si se cancela, **vuelve al stock**. | 2 | A (mod. IA) |
| RF-TKA-03 | Los clientes **pagan antes de retirar**: pagar **convierte el pedido en venta** en ese momento (sin anticipos); queda *pagado, a retirar*. | 2 | A + IA |
| RF-TKA-04 | A los **2 días** sin retirar: si pagó, se crea la tarea "contactar al cliente"; si no pagó, el pedido **se cancela solo** y se libera la reserva. | 2 | A + IA |
| RF-NOV-01 | En la ficha del producto, campo **"por qué ofrecerlo"** (argumentos de venta), visible para la dueña y la vendedora en el mostrador. | 2 | D (audio 04/11) + IA |
| RF-NOV-02 | Un producto recibido **por primera vez** queda marcado como **novedad durante 30 días**, y se crea la tarea "cargar por qué ofrecerlo y presentarlo" (también sirve de recordatorio para redes; la gestión de redes sigue fuera de alcance). | 2 | D + IA, aceptado por A |
| RF-NOV-03 | El tooltip de preferencias del cliente (RF-CLI-06) muestra las **novedades aptas** según sus etiquetas. | 2 | IA, aceptado por A |
| RF-PAN-01 | **Números del local en el Inicio (ventas)** — orden en pantalla (Agus, I-30): caja, cuentas y gastos → ventas → dinero a cobrar y a pagar: ventas de hoy (total, cantidad y ticket promedio), ventas del mes contra el mismo período del mes anterior, en pesos y ajustadas por el % que carga la administración (RN-OBJ-01), y gráfico de ventas diarias de los últimos 30 días. | 2 | A |
| RF-PAN-02 | **Caja, cuentas y gastos:** saldos de caja menor, caja mayor, Mercado Pago y banco, y gastos del mes por rubro. | 2 | A |
| RF-PAN-03 | **Dinero a cobrar y a pagar:** total en cuentas corrientes de clientes y cuántos superan su límite; pagos a proveedores que vencen en los próximos 7 días; pendiente de acreditar de Payway. | 2 | A |

### Reglas de negocio
- **RN-TKA-01** · El stock reservado no está disponible para otras ventas, pero sigue contando como existencia física para el inventario y para FEFO. *(IA)*
- **RN-TKA-02** · La reserva es por producto; el lote se elige con FEFO recién al convertir el pedido en venta. *(IA, aceptado por A)*
- **RN-PAN-01** · El panel de números es **solo para la administración**: el servidor no le envía esos datos a la vendedora (RNF-04). *(IA, aceptado por A)*
- **RN-PAN-02** · Las ventas se cuentan por **fecha de venta, no por cobro**, y lo pendiente de Payway **no** se suma como dinero disponible. *(IA, aceptado por A; evita duplicar ingresos)*
- **RN-OBJ-01** · Los objetivos se comparan con montos ajustados por el % que carga la administración, no en pesos nominales sin ajustar. *(IA)*

### Criterios de aceptación
- **CA-TAR-01** · *Dado* una tarea automática de vencimientos, *cuando* la vendedora la marca como hecha, *entonces* queda registrado que la hizo ella y cuándo.
- **CA-OBJ-01** · *Dado* que las ventas de un mes ficticio fueron $1.000.000 y la administración carga un ajuste del 5 %, *entonces* el objetivo sugerido para el mes siguiente es $1.050.000, y la dueña puede cambiarlo.
- **CA-TKA-02** · *Dado* un pedido take away con 2 budines, *cuando* pasa a *armado*, *entonces* esos 2 budines no se pueden vender en el mostrador; *cuando* se cancela, *entonces* vuelven a estar disponibles.

### Notas
- **Nivel 2 (pronóstico con tendencia y estacionalidad):** descartado por ahora. Con datos desde el 01/01/2025, al momento del lanzamiento habrá casi dos ciclos anuales; se puede reconsiderar más adelante.

---

## 7. Requisitos no funcionales
| ID | Requisito | Origen |
|---|---|---|
| RNF-01 | **Rapidez en el mostrador:** buscar un producto en **menos de 1 s** y confirmar una venta en **menos de 2 s**, con el wifi del local. Objetivo a validar en el TP2. | IA, aceptado por A |
| RNF-02 | **Celular:** consultar precio, agregar un producto y cobrar en **3 toques o menos** desde la pantalla de venta. | D (pregunta 7) + IA, aceptado por A |
| RNF-03 | **3 usuarios a la vez** sin perder ni duplicar movimientos. | P, ratificado |
| RNF-04 | **Permisos validados en el servidor**, incluidas exportaciones e informes. Ocultar un botón no alcanza. | P, ratificado (SEG-01) |
| RNF-05 | **Auditoría** de dinero, stock, precios, descuentos y correcciones: quién, cuándo y por qué. | P, ratificado |
| RNF-06 | **Aplicación online, sin modo offline.** Disponible en el horario del local (lunes a viernes de 8 a 20, sábados de 9 a 13). El mantenimiento se hace fuera de ese horario. | P + A (horarios confirmados) |
| RNF-07 | **Respaldo diario** con restauración probada. La pérdida máxima tolerable se define en `08`. | P, ratificado |
| RNF-08 | **Costo mensual menor** al del sistema actual. | A |
| RNF-09 | **Dinero y cantidades con decimales exactos**, nunca con punto flotante. | P, ratificado |
| RNF-10 | Interfaz en español, responsive (PC y celular) y legible con clientes esperando. Accesibilidad básica (`07`). | IA |
| RNF-11 | **Mantenible por una persona** (Agus). Las tecnologías se eligen en `02` y `06`. | A; supuesto, depende de 02/06 |
| RNF-12 | Datos personales **mínimos** (DNI, contacto y etiquetas) y protegidos según `08`. Pruebas solo con datos ficticios. | IA; D-006 |

## 8. Casos de uso principales
Resumen con excepciones; los flujos completos van en `04-logica`.

| CU | Actor | Requisitos | Excepciones principales |
|---|---|---|---|
| CU-01 · Vender en el mostrador (PC o celular) | Dueña, vendedora | RF-VEN, RF-VTO-08/09, RF-CLI-05/06 | Producto sin stock (advierte); lote vencido (advierte); el cliente supera su límite (advierte); falla la confirmación (nada queda a medias) |
| CU-02 · Cobrar, incluida una venta anterior a cuenta corriente | Dueña, vendedora | RF-COB, RF-CLI-08/09 | Cobro mayor que la deuda (se rechaza); cliente sin cuenta corriente |
| CU-03 · Abrir y cerrar el turno de caja | Dueña, vendedora | RF-CAJ | Diferencia en el efectivo (con motivo); turno ya confirmado (la vendedora no puede editarlo) |
| CU-04 · Recibir mercadería | Dueña, vendedora | RF-COM-07/08, RF-VTO-02 | Falta la fecha o ya pasó (no se confirma); recepción parcial del pedido; falta el costo (queda pendiente para la administración) |
| CU-05 · Armar un pedido desde la sugerencia | Dueña, vendedora | RF-COM-02 a 06 | Proveedor bajo el monto mínimo (los ítems esperan); producto urgente |
| CU-06 · Gestionar los lotes por vencer | Dueña (aprueba promociones y registra bajas), vendedora (ve y registra bajas, sin costo) | RF-VTO-04 a 07/10, RF-PRE-03 | Promoción sugerida sin aprobar; baja por merma |
| CU-07 · Consultar las preferencias del cliente | Dueña, vendedora | RF-CLI-03/04/06/07 | Cliente sin historial; etiqueta sugerida sin confirmar; cliente sin consentimiento de etiquetas (no se muestran etiquetas ni habituales) |
| CU-08 · Exportar las ventas para el contador | Dueña, Agus | RF-VEN-10 | Mes sin ventas; período incompleto |

## 9. Lista priorizada
Requisitos funcionales por módulo y prioridad (prioridad 1 = primera versión; prioridad 2 = segunda versión; D-008: todo se diseña).

| Módulo | IDs | Prior. 1 | Prior. 2 | Sección |
|---|---|---|---|---|
| Vencimientos y stock (incluye conservación y ajuste) | RF-VTO | 15 | 0 | §1 |
| Compras y proveedores (incluye pedidos programados) | RF-COM | 16 | 2 | §2 |
| Clientes | RF-CLI | 11 | 0 | §3 |
| Ventas | RF-VEN | 10 | 0 | §4 |
| Cobros | RF-COB | 3 | 0 | §4 |
| Caja y turnos | RF-CAJ | 5 | 0 | §4 |
| Precios y promociones | RF-PRE | 8 | 1 | §5 |
| Etiquetas | RF-ETQ | 1 | 0 | §5 |
| Conciliación Payway | RF-PAY | 1 | 0 | §5 |
| Migración | RF-MIG | 2 | 0 | §5 |
| Tareas | RF-TAR | 1 | 1 | §6 |
| Objetivos | RF-OBJ | 0 | 2 | §6 |
| Recompra | RF-REC | 0 | 1 | §6 |
| Mensajes | RF-MSJ | 0 | 1 | §6 |
| Fidelización | RF-FID | 0 | 1 | §6 |
| Take away | RF-TKA | 0 | 4 | §6 |
| Novedades | RF-NOV | 0 | 3 | §6 |
| Números del local (Inicio) | RF-PAN | 0 | 3 | §6 |
| **Total** | | **73** | **19** | |

### Orden dentro de la prioridad 1 (D-025, red-team RT-24; modificada por D-027, ver abajo)
| Tanda | Cuándo | Requisitos | Cantidad |
|---|---|---|---|
| **1 · Salida a mostrador** | Para reemplazar Loguisoft | RF-VTO-01 a 11 y 15 · RF-VEN-01 a 10 · RF-COB-01 a 03 · RF-CAJ-01 a 05 · RF-CLI-01, 02, 05, 07 a 11 · RF-PRE-01 a 04, 07, 09 · RF-ETQ-01 · RF-COM-01, 07 a 12 · RF-MIG-01, 02 · RF-TAR-01 | 55 |
| **2 · Primeras semanas** | Después de salir, antes de la prioridad 2 | RF-VTO-12 a 14 · RF-CLI-03, 04, 06 · RF-PRE-05, 06 · RF-COM-02 a 06, 13, 16 a 18 · RF-PAY-01 | 18 |

Criterio: la tanda 1 cubre todo lo que hoy hace Loguisoft y el núcleo de vencimientos (problema n.º 1); la tanda 2 ahorra tiempo pero no frena la operación. **Supuesto:** RF-COM-09 a 12 (documentos, cuenta corriente del proveedor y gastos) van en la tanda 1 porque hoy se llevan en Loguisoft; si no, pasan a la tanda 2.

Además: 12 requisitos no funcionales (§7) y 8 casos de uso (§8).

**Pendientes que afectan a este documento:** RF-VTO-14 (si se puede vender en tolerancia de freezer: normativa, `08`); RF-OBJ-02 (asesor con IA, a evaluar en 06 y 08).

**Agregados del TP2 (decididos por Agus; "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`):**
- **RF-COM-07 y RF-COM-08 en la tanda 1:** la recepción sin pedido y el vínculo a factura. El vínculo a pedido, la sugerencia y los pedidos van en la tanda 2 (D-11 (dudas)). Hoy la recepción es solo de A S, con lote y vencimiento opcionales; la vendedora y la fecha obligatoria, en F2.2 (D-12 (dudas)).
- **Informe de diferencias de caja (F3.9, Fase 3 del TP2):** las diferencias de apertura y de cierre (D-28 (dudas)) y, como control posterior, las ventas con fecha anterior y los descuentos manuales, por vendedora (D-46 (dudas)).
- **Exportación al contador (F3.5):** agrupada por la fecha de cada evento (RF-VEN-10, D-48 (dudas)).
- **Tandas modificadas por D-027 (13/11/2026):** pasan de la tanda 1 a la tanda 2 RF-VTO-04, 05, 07 y 11; RF-PRE-01, 02
  y 03; RF-CLI-01, 02 y 07; RF-VEN-10 y RF-MIG-02 (historial: no antes de la convivencia, sí antes del corte, D-79 (dudas)). La tanda 1 queda con **43** requisitos y
  la tanda 2 con **30**. La tanda 1 tiene que estar terminada **antes del inicio de la convivencia** con Loguisoft, que
  dura hasta una semana completa sin diferencias (D-60 a D-65 (dudas)). Se difiere solo lo que el cruce movió (por
  ejemplo, de RF-CLI-01 las etiquetas y no la ficha, que sigue en F3.1; de RF-CLI-07 la vista de etiquetas y
  habituales: la vendedora sigue sin ver importes, deudas ni saldos, RN-COM-04). La tabla de arriba queda como la de
  D-025.

---

## Decisiones del prototipo modificadas en el TP1 (D-003)
Para llevar al prototipo en el TP2.

| Requisito TP1 | Qué hacía el prototipo | Qué cambia |
|---|---|---|
| RF-VTO-02 | La recepción acepta lote y vencimiento nulos ("si se conocen"; doc 25). | Fecha obligatoria salvo productos *no vence* (el código de lote es opcional: si falta, lote interno), y no se acepta una fecha de vencimiento ya pasada. |
| RF-COM-08 / RN-COM-04 | La vendedora no accede a compras (doc 25). | Accede a sugerencia, pedidos y recepciones, sin costos ni deuda. |
| RF-CLI-07 | La vendedora no ve historial general (SEG-02). | Ve etiquetas y productos habituales del cliente, sin importes. |
| RF-VEN-04 / RN-VEN-01 | Redondeo del total con $0,50 hacia arriba (HALF_UP, DEC-01). | Siempre hacia abajo, a favor del cliente. |
| RF-VTO-08 | Descuenta el stock sin lote: el movimiento de venta no lleva lote (`docs/11` proponía sugerirlo, pero no se implementó; verificado en el código en la Fase 0 del TP2). | FEFO automático sin elegir lote; los lotes sin fecha van primero. |
| RF-CAJ-04 | Un turno abierto por caja **y por responsable**; solo quien abrió el turno vende y cobra en él (`docs/23`). | Un solo turno abierto en la caja menor; cualquier usuario vende y cobra en él y queda registrado quién cobró. Cierra quien termina su turno; la administración corrige con auditoría sin turno propio (D-2, D-3 de la Fase 0). |
| RF-CAJ-05 | La apertura se bloquea si el fondo contado no coincide con el saldo de la caja (`docs/23`). | Se abre con el fondo esperado; la diferencia se registra con motivo. Estado "en cierre" que rechaza efectivo mientras se cuenta (RT-29). Conteo a ciegas al abrir (D-27 (dudas)). |
| RF-COB-03 | Sin vuelto: el cobro en efectivo tiene que ser igual a lo aplicado (`docs/23`). | Se registra el efectivo entregado (se guarda) y el sistema calcula el vuelto. |
| RF-PRE-04 | Cualquier rol aplica descuento manual hasta 100 %, sin motivo (`docs/changes/2026-11-ventas`). | La vendedora hasta un % configurable; siempre con motivo y auditado. |
| RF-VEN-09 / M-13 | Anular exige revertir antes los cobros, en dos pasos; se puede revertir cualquier cobro (`docs/24`). | Anular una venta pagada es un solo paso; no se revierte solo el cobro de un consumidor final, de un cliente sin cuenta corriente (D-47 (dudas)) ni de una venta con descuento por medio de pago (D-51 (dudas)). |
| RF-CLI-10 | El ticket se envía por email a cualquier cliente con email. | Se envía solo si el cliente lo pide en el momento o tiene consentimiento de mensajes. **El envío a pedido está implementado (F1.6):** casilla "Enviar el ticket por email", sin marcar, en la venta, o pedido desde el ticket después. **El consentimiento se implementa en F3.1.** El envío sigue apagado hasta configurarlo (D-29 (dudas)). |
| RF-PAN-01 a 03 | "Dashboards" de ventas del mes y comparación como P1 (REP-01). | En el TP1 quedan en prioridad 2, por decisión de Agus. |
| RNF-06 / D-019 | Recomendación inicial: hosting externo de bajo costo; la PC vieja, solo para desarrollo o pruebas y no validada como servidor (`docs/02-arquitectura.md`, OPS-01, OPS-02). | Servidor en una **PC del local**, con acceso remoto por **Tailscale** (sin puertos abiertos, `*.ts.net` con HTTPS por Serve, Funnel prohibido, plan Standard). Detalle en `06` y `08`. |
