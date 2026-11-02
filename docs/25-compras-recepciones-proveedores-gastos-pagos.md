# Compras, recepciones, proveedores y gastos/pagos

Entrega del 02/11/2026 sobre `main` tras la recuperación del ABM. Implementación con datos sintéticos y pruebas automatizadas; la aceptación operativa y conciliación de datos reales siguen pendientes.

## Separación de efectos

| Acción | Deuda | Stock | Dinero |
|---|---|---|---|
| Documento de proveedor | Genera una obligación con vencimiento | Sin cambios | Sin cambios |
| Recepción física | Sin cambios | Ingresa las cantidades recibidas | Sin cambios |
| Vincular recepción y documento | Sin cambios | Sin cambios | Sin cambios |
| Gasto devengado | Genera una obligación con vencimiento | Sin cambios | Sin cambios |
| Pago aplicado | Reduce obligaciones pendientes | Sin cambios | Sale de las cuentas elegidas |
| Transferencia entre cuentas | Sin cambios | Sin cambios | Dos movimientos vinculados; no es compra ni gasto |

No registrar una compra de mercadería nuevamente como gasto ni crear otro documento al recibirla. Una recepción puede llegar antes que la factura; se vincula después sin repetir efectos. No se exige que costos de recepción coincidan con el total del documento: el total ingresado es el importe documentado, sin inventar IVA, flete ni tasas.

## Recorrido en la aplicación

Solo administrador y superadmin acceden a **Compras y proveedores** y **Gastos y pagos**. La API también restringe estas consultas y escrituras; el vendedor no recibe costos ni deuda de proveedores.

1. Crear o revisar el perfil proveedor desde **Personas**. Seleccionarlo en el módulo; buscar por nombre cuando no aparezca entre las primeras coincidencias. Los proveedores inactivos conservan historial y pueden recibir pagos de deudas existentes, pero no nuevas compras ni recepciones.
2. En **Documentos**, ingresar referencia, fecha, vencimiento, importe y motivo. La referencia es única por proveedor y permanece reservada al anular. El documento genera una obligación; no altera inventario ni cuentas.
3. En **Recepciones**, buscar productos y registrar cantidades realmente recibidas, costo por unidad/kg con hasta seis decimales, lote y vencimiento si se conocen. Las unidades son enteras; kg admite tres decimales. No se fabrican lotes ni fechas: el desconocimiento se conserva como nulo. La recepción no acepta fecha futura ni productos pendientes de clasificar.
4. Elegir documento del mismo proveedor o dejarlo sin vincular. Se puede buscar por referencia y paginar la selección; más de cien documentos históricos no ocultan el nuevo. **Vincular documento** permite asociar o quitar la relación posteriormente. Desvincular o anular una recepción sigue disponible después de deshabilitar el proveedor.
5. En **Cuenta corriente**, consultar documentos, gastos y pagos del proveedor, con saldo efectivo de todas las páginas. La agenda filtra pendientes por proveedor y fecha de vencimiento. Anulados y revertidos permanecen identificados en el historial.
6. En **Pagos**, buscar por referencia si hace falta e indicar cuánto aplicar a una o varias obligaciones de la misma contraparte y las cuentas de salida. Admite pagos parciales, efectivo y transferencia combinados; no anticipos ni sobrantes. Para gastos sin proveedor, seleccionar la opción sin contraparte. Revisar el pago y confirmar una vez.
7. En **Gastos y pagos → Rubros**, crear rubros/subrubros y activar/desactivar. No deshabilitar un principal con subrubros activos. En **Gastos**, ingresar referencia única, concepto, rubro, fecha, vencimiento e importe; la contraparte proveedor es opcional. Registrar el gasto no lo paga: usar la pestaña Pagos.

## Pagos y correcciones

- Transferencia sale de una cuenta bancaria activa con apertura configurada. Efectivo sale de caja mayor o menor; caja menor exige turno propio abierto en esa misma caja. No se usan pendientes de procesador como dinero disponible.
- Se controla saldo suficiente sumando todos los componentes de la misma cuenta. Las aplicaciones se validan bajo bloqueo; dos administradores no pueden pagar por encima de la deuda. Pago y anulación simultáneos no dejan una obligación anulada con pago vigente.
- **Revertir pago** agrega ingresos compensatorios y vuelve a dejar pendientes sus obligaciones. Conserva componentes, aplicaciones e importes originales. El efectivo de caja menor se registra en el turno actual del administrador, nunca alterando un cierre anterior.
- **Anular recepción** compensa sus movimientos de stock y conserva costos, cantidades, lotes y referencia original. Mantiene la política inicial de permitir stock negativo; no constituye una devolución comercial completa.
- **Anular documento** exige no tener pagos vigentes ni recepciones activas vinculadas. **Anular gasto** exige revertir sus pagos antes. Para corregir importes, anular y registrar el documento/gasto correcto.
- No se puede borrar una cuenta que todavía tenga cobros o pagos vigentes. Deshabilitarla permite reactivarla para corregir operaciones.
- Toda escritura nueva exige motivo y clave de reintento. Ante respuesta incierta, la pantalla conserva exactamente lo enviado, bloquea navegación y permite reintentar sin duplicar dinero ni stock.

## Migración y verificación

La migración aditiva `20261102120000_procurement_expenses` agrega documentos, gastos, rubros, obligaciones y pagos salientes; amplía recepciones y el libro de cuentas sin eliminar históricos. Regenerar Prisma y aplicar migraciones antes de iniciar la nueva API. Si hubiera recepciones heredadas con referencias duplicadas por proveedor, deben revisarse antes de aplicar la restricción única; la migración no las elimina automáticamente.

Pruebas reproducibles: `scripts/verify-procurement.mjs` requiere una base local nueva y descartable `indecia_purchase_<id>_dev`; `scripts/verify-procurement-browser.mjs` usa una base descartable de ese mismo patrón y Playwright indicado por `PURCHASE_BROWSER_MODULE`. CI ejecuta la integración de API en una base independiente. No usar la base habitual para estas pruebas.

Verificación local: 74 pruebas unitarias/API aprobadas, typecheck, compilación y validación de Prisma. Regresiones de autenticación, comercio y ABM aprobadas con la nueva migración.

Verificación de transacciones: deuda/stock/dinero separados, precisión de cantidades y costos, duplicados e idempotencia, pagos mixtos/parciales, agenda y cuenta corriente, sobrepago concurrente, competencia entre pago y anulación, unicidad concurrente de rubros, reversión tras cierre, correcciones compensatorias, saldo insuficiente y permisos/Origin/CSRF. Chromium verifica documento → recepción → pago → reversión → anulación y gasto → pago parcial, además del historial paginado y selección de documentos fuera de los primeros cien.

## Pendientes que esta entrega no cierra

Conciliar y migrar saldos/histórico reales de proveedores; establecer datos fiscales/documentales finos y vencimientos reales; comprobantes imprimibles y adjuntos; listas/promociones; costo/margen operativo consolidado; asignación física FEFO y alertas de vencimiento; devoluciones comerciales completas; Payway y conciliación bancaria; aceptación de la dueña/la vendedora, infraestructura y restauración. No se publican configuración del entorno ni credenciales, y los workspaces originales permanecen intactos.
