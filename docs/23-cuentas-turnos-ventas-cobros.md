# Cuentas, turnos, ventas y cobros: primera versión

> **Nota del 10/11/2026 (TP2, editado por la IA de Agus con el ok de Agus):** esta guía es del prototipo y quedó **desactualizada** en el turno por responsable (ahora hay un solo turno en la caja menor y vende cualquiera), la apertura bloqueante (ahora se abre con conteo a ciegas y la diferencia se registra con motivo), la anulación en dos pasos (ahora una venta pagada se anula en un paso) y el borrado de usuarios (el TP1 lo reemplaza por desactivarlos, D-24 (dudas); se implementa en F3.8). **Manda `docs/tp1/`** (`03`, `04` M-13 y M-14, `06` §4). "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`.

Entrega del 01/11/2026. Seguimiento completo en [PLAN_IMPLEMENTACION.md](PLAN_IMPLEMENTACION.md). Implementada y verificada con datos ficticios; pendiente aprobación operativa de la dueña y Agustín. El diseño visual definitivo se hará en su plan aparte.

## Actualizar tu instalación

Con los procesos detenidos, desde la carpeta del repositorio y con Docker iniciado:

```powershell
git pull --ff-only
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run dev
```

Abrir http://127.0.0.1:5173. No volver a importar personas/productos ni recrear usuarios. La migración agrega control de reintentos y política comercial; conserva los datos existentes. GitHub y la nube no comparten la base de tu computadora.

## Preparar y probar el circuito

1. Entrar como Agustín/superadmin a **Cuentas**. Crear una caja menor compartida, caja mayor, MP y BICA de tipo banco, y Payway de tipo pendientes de procesador. Los códigos/nombres se definen al crear; BNA no se activa automáticamente. No se precargaron cuentas ni saldos reales.
2. Registrar una apertura explícita por cuenta, con importe y fecha de corte, incluso para saldo cero. EFECTIVO de la hoja corresponde a caja mayor. El fondo de caja menor debe ser efectivo realmente contado y separado de caja mayor: no duplicarlo. La apertura no importa deudas/historial ni pendientes detallados de Payway.
3. En **Caja y turnos**, abrir el turno con efectivo inicial igual al saldo registrado de esa caja. Solo puede haber un turno abierto por caja y por responsable. Abrir turno no crea dinero.
4. En **Ventas**, buscar productos, agregar cantidades enteras o kg con hasta tres decimales. Elegir cliente para cuenta corriente; sin cliente o sin habilitación, exigir pago completo.
5. Calcular el importe sin cobro si hace falta, agregar medios, calcular y revisar antes de confirmar. Si el descuento por medio cambia el total, ajustar el importe y volver a calcular. No se admiten anticipos ni sobrantes: efectivo ingresado significa importe aplicado, descontando el vuelto entregado.
6. Comprobar el stock actual en Productos: saldo de origen más movimientos operativos. El saldo de origen permanece intacto. Se permite stock negativo inicialmente, con advertencia. No crear una apertura adicional copiando el stock de origen: la conciliación futura deberá sustituir esa base para evitar duplicación.
7. En **Cobros**, buscar cliente o número exacto de venta; aplicar un cobro a una o varias deudas del mismo cliente. Se admiten pagos parciales y medios combinados. La consulta de deuda para cobrar no habilita al vendedor a consultar todo el historial.
8. Cerrar el turno contando efectivo. Diferencias requieren motivo. La vendedora conserva todo el efectivo contado como fondo; la dueña/administración y superadmin pueden registrar retiro explícito a caja mayor y dejar fondo variable. La persona siguiente abre con el fondo retenido. Un turno cerrado no se edita.

Usar cuentas y datos identificados como prueba en una base separada para ensayar antes del corte real: estas operaciones persisten, y la corrección/anulación general todavía no está disponible.

## Reglas implementadas

- Cálculo decimal en servidor; aplicar por renglón el mayor descuento elegible, sin sumarlos. Redondear una sola vez el total al peso más cercano, con $0,50 hacia arriba.
- Compiten lista asignada al cliente, descuento manual por renglón y descuento por efectivo/transferencia. Promociones por día/producto/categoría siguen pendientes.
- Administración configura explícitamente el porcentaje por efectivo/transferencia y motivo del cambio. Inicialmente es 0%; no se supone un 5%. Solo califica un pago completo compuesto íntegramente por efectivo/transferencia.
- QR/débito/crédito incrementan pendiente Payway bruto. No acreditan automáticamente BICA; comisiones, retenciones, liquidaciones y conciliación se implementarán después.
- Permisos aplicados en API: vendedor no recibe saldos bancarios, caja mayor ni costos. Puede cerrar su propio turno con diferencia justificada; no retirar a caja mayor.
- Confirmación atómica de venta, stock, cobro y aplicaciones. Reintentos conservan la misma clave y no duplican dinero ni stock; ante respuesta incierta, la pantalla mantiene la operación para reintentar.

## Verificación y límites

`npm run typecheck`, `npm test` (39 API + 3 cliente) y `npm run build` correctos. Prueba integrada con MySQL: pagos mixtos/parciales, cobro multiventas, competencia por el mismo saldo, reintentos, cotización desactualizada, stock negativo, permisos, cierre con diferencia y retiro autorizado. Regresión de búsqueda con 200 deudas ya pagadas antes de una pendiente. Chromium verificó apertura, venta con descuento y cierre por vendedor.

La prueba integrada está en `scripts/verify-cash-commerce.mjs`; solo admite una base local **nueva y descartable** llamada `indecia_flow_<id>_dev`, migrada previamente. Usa datos ficticios, nunca la base habitual. CI ejecuta ese recorrido de API; la parte Chromium es opcional mediante `FINANCIAL_BROWSER_MODULE` y `CHROMIUM_PATH`.

Pendiente: prueba operativa de mañana/tarde con ustedes, consultas históricas completas en interfaz, estado de cuenta y movimientos detallados, comprobante imprimible, correcciones auditadas, conciliación de inventario, promociones avanzadas y circuito completo Payway. Los saldos/deudas reales no se cargaron en esta entrega. Los pendientes heredados Payway se migrarán el día anterior al uso en el local.

## Después de este bloque

Compras/recepciones y cuenta corriente de proveedores; gastos y pagos; listas/promociones avanzadas; lotes/vencimientos y etiquetas A4; dashboards con comparaciones y objetivos. En paralelo: diseño visual, hosting dentro de tope mensual definido por la dueña, respaldos y ensayo de restauración. Finalmente: ensayo de migración, conciliación y aprobación para el 1 de diciembre. Cada detalle tiene ID y estado en el plan maestro.
