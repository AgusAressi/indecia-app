# ABM y correcciones auditadas

> **Nota del 10/11/2026 (TP2, editado por la IA de Agus con el ok de Agus):** esta guía es del prototipo y quedó **desactualizada** en el turno por responsable (ahora hay un solo turno en la caja menor y vende cualquiera), la apertura bloqueante (ahora se abre con conteo a ciegas y la diferencia se registra con motivo), la anulación en dos pasos (ahora una venta pagada se anula en un paso; revertir solo un cobro exige cuenta corriente y que la venta no tenga descuento por medio) y el borrado de usuarios (el TP1 lo reemplaza por desactivarlos, D-24 (dudas); se implementa en F3.8). **Manda `docs/tp1/`** (`03`, `04` M-13 y M-14, `06` §4). "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`.

Entrega del 02/11/2026 reconstruida desde `main`, commit base `4baa8ac8bd68686f5e26f7c57e6f8c60e3bdf438`. El checkout previo se conserva sin modificaciones. No se cargaron saldos ni datos reales.

## BICA: corregir el tipo conservando la apertura

En **Cuentas**, como superadmin, elegir **Editar** en BICA, seleccionar **Banco**, ingresar un motivo y confirmar. Se permite cambiar `PROCESSOR_PENDING` a `BANK` mientras no haya operaciones vinculadas. La apertura genérica, su movimiento inicial y el saldo permanecen intactos; no crear otra apertura ni borrar/recrear la cuenta. Los pendientes específicos del procesador, cobros, turnos, transferencias, ajustes o liquidaciones bloquean el cambio de tipo. La API revalida permisos y bloquea la cuenta dentro de la transacción; los reintentos usan la misma clave.

## Maestros

| Módulo | Permiso | Gestión |
|---|---|---|
| Cuentas | Superadmin | Crear, editar código/nombre/tipo, deshabilitar/reactivar y borrar |
| Personas | Admin/superadmin | Crear cliente/proveedor, editar identidad/contacto, deshabilitar/reactivar y borrar |
| Productos | Admin/superadmin | Crear, editar código/nombre/marca/modalidad/precio/código de barras, deshabilitar/reactivar y borrar |
| Usuarios | Superadmin | Crear, editar usuario/rol, deshabilitar/reactivar y borrar |

El borrado es lógico: quita del listado y de nuevas operaciones, conserva las filas y referencias históricas. Deshabilitar permite reactivar; borrar no ofrece restauración desde la interfaz. Los identificadores únicos de cuentas, productos y usuarios siguen reservados. Las sesiones de usuarios modificados se revocan; no se puede borrar/desactivar/rebajar el acceso propio ni dejar el sistema sin superadmin activo. Los precios se versionan; cambiar modalidad de producto exige ausencia de stock e historial. No se puede retirar una cuenta con turno abierto. El borrado de cuentas con cobros vigentes se rechaza para mantener disponible su reversión: primero revertirlos o usar deshabilitación temporal, que admite reactivación.

Las acciones quedan auditadas. Deshabilitación y borrado exigen motivo; las operaciones financieras siempre exigen motivo e identificador de reintento. El vendedor conserva los permisos anteriores de contacto y consulta sin recibir administración, costos ni saldos bancarios.

## Ventas, cobros y turnos

Los originales no se borran ni se reescriben. Administración y superadmin disponen de correcciones con motivo en Ventas y Cobros:

1. **Revertir cobro:** devuelve todas las aplicaciones del recibo y registra movimientos monetarios opuestos. Conserva recibo, componentes y aplicaciones originales. Una devolución en efectivo exige turno propio abierto en la misma caja; se registra en ese turno, dejando intacto el cierre anterior. Se exige saldo suficiente. Un cobro con acreditaciones del procesador requiere conciliación y se rechaza en este circuito.
2. **Anular venta:** exige revertir antes sus cobros vigentes. Conserva importe, renglones y precios originales; marca la anulación, compensa stock y excluye la deuda de nuevos cobros. Para cambiar productos, cantidades o importes, anular y registrar una venta nueva.
3. **Corregir turno cerrado:** registra ajuste firmado en el turno actual del administrador, en la misma caja, con referencia auditada al cierre original. No modifica contado, esperado ni fondo retenido históricos. No permite saldo de caja negativo.

Las correcciones conservan la clave cuando la respuesta es incierta: reintentar no duplica dinero ni stock. Un intento nuevo de revertir/anular un original ya corregido se rechaza. No se implementan devoluciones parciales, reapertura de turnos ni conciliación de acreditaciones Payway en esta entrega.

## Migración y pruebas

La migración `20261102110000_abm_soft_deletion` agrega campos opcionales de borrado/anulación/reversión; conserva filas existentes. La instalación requiere regenerar Prisma y aplicar migraciones antes de iniciar la API. Ninguna configuración privada de entorno forma parte de esta entrega.

Verificación: typecheck, compilación, 57 pruebas unitarias/API y `scripts/verify-abm.mjs` contra MySQL descartable. El script exige una base local nueva `indecia_abm_<id>_dev`; verifica BICA, ciclos de los cuatro ABM, permisos, auditoría, sesiones y compensaciones. CI ejecuta esa integración en una base independiente del circuito comercial existente. Chromium verificó crear, editar, deshabilitar, reactivar y borrar en los cuatro módulos, incluyendo el cambio de tipo de BICA con apertura intacta. El recorrido reproducible está en `scripts/verify-abm-browser.mjs`, con Playwright indicado por `ABM_BROWSER_MODULE`. Las pruebas usan exclusivamente datos sintéticos. La aceptación operativa y conciliación de saldos reales continúan pendientes.
