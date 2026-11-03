# Ventas: plan aprobado

Fecha: 03/11/2026. Alcance acordado en el chat, posterior al piloto de UI.

## Decisiones

- Ventas comienza con un listado, filtros, paginación y totales de la consulta completa.
- ADMIN y SUPERADMIN comienzan en el mes actual; SELLER consulta únicamente sus ventas del día, con la restricción aplicada en el servidor.
- Histórico externo separado, de solo consulta para administración. No crea ventas operativas, usuarios, deuda, cobros ni movimientos de caja o stock. No se asignan vendedores externos a usuarios actuales.
- Nueva venta abre una pantalla independiente: Datos generales y Carga de productos a la izquierda; Detalle amplio a la derecha.
- Sin campos generales nuevos, impresión ni edición de ventas confirmadas. Se conservan los circuitos actuales de cálculo, descuentos, stock, turno, cobros, anulación auditada e idempotencia.
- Escanear agrega una unidad, modificable. Se conservan las reglas de cantidades enteras por unidad y decimales para granel.
- Se autorizaron cambios puntuales en API y Prisma, con migración revisable.

## Entregas

1. Histórico y consultas: esquema, importador con previsualización, filtros y totalizados. Revisar la previsualización antes de importar.
2. Listado principal y detalle: origen sistema/histórico, filtros, totalizado y acciones según permisos. El histórico no ofrece anulación ni productos inexistentes.
3. Pantalla de nueva venta y carga rápida. Verificar permisos y circuito financiero, revisar el resultado visual con el usuario.

## Entrega 1: preparada

La migración `202611030001_sales_history` crea exclusivamente `HistoricalSale`, sin claves foráneas a entidades operativas. Fue aplicada en la base local para verificar SQL; la tabla permanece vacía.

El endpoint existente `GET /sales` admite `source=system|archive`, `from` y `to` en formato ISO, `state=all|active|cancelled`, `customer`, `seller`, `number`, `page` y `pageSize` (hasta 100). Conserva las propiedades existentes para el historial actual y agrega `summary` con cantidades vigentes/anuladas, importe vigente, anulado y pendiente. Los textos se buscan como fragmentos literales, mediante parámetros SQL. Página y resumen usan la misma transacción RepeatableRead. SELLER no puede consultar archive ni ampliar el alcance propio del día con filtros.

El origen se elige de forma explícita: las ventas históricas nunca se mezclan silenciosamente con las operativas. Los importes pendientes del archivo son informativos, no constituyen cuentas a cobrar.

## Previsualización del archivo suministrado

Fuente privada conservada fuera del repositorio. SHA-256:

`(checksum registrado fuera del repositorio)`

| Dato | Resultado |
| --- | --- |
| Período | (no se versiona) |
| Cabeceras | (no se versiona) |
| Finalizadas | (no se versiona) |
| Total finalizadas | Verificado contra la sumatoria de origen (cifras no versionadas) |
| Anuladas | (no se versiona) |
| Total anulado | Verificado contra la sumatoria de origen (cifras no versionadas) |
| Total incluyendo anuladas | Verificado contra la sumatoria de origen (cifras no versionadas) |
| Sin detalle de productos | Todas |
| Nuevos movimientos financieros/stock | 0 |
| Nuevos usuarios | 0 |

`Sumatoria` coincide exactamente con las finalizadas. Se toma `Fecha`, validada como día de calendario; se ignora el centinela de `FechaVenta`. IDs y nombres de cliente/vendedor se conservan como datos de origen. No se reconstruyen pagos a partir de CONTADO/CTA. CTE. ni se supone que hay detalle.

El importador comprueba checksum, total declarado, fechas, estados, precisión monetaria, pendientes, duplicados de ID y comprobante. Usa una transacción Serializable y restricciones únicas: repetir datos iguales no inserta, y encontrar una cabecera diferente para un ID existente aborta sin sobreescribir. Un conflicto de comprobante también revierte la transacción. Solo permite aplicar desde un archivo externo al checkout contra una base local cuyo nombre termine en `_dev`.

### Comandos

Desde la raíz, previsualización sin conexión a la base:

```powershell
node --import tsx apps/api/src/imports/sales-history-cli.ts C:/Users/<usuario>/Desktop/ventas.txt --dry-run
```

Aplicación, pendiente de revisión del usuario:

```powershell
node --env-file=apps/api/.env --import tsx apps/api/src/imports/sales-history-cli.ts C:/Users/<usuario>/Desktop/ventas.txt --apply --checksum=<sha256-del-archivo>
```

## Verificación de la entrega 1

- Generación del cliente Prisma, typecheck y build de API correctos.
- Suite API existente y pruebas nuevas de importación/consulta y HTTP: 80 aprobadas, 0 fallos; la prueba MySQL queda omitida por defecto.
- Prueba MySQL optativa: 3 cabeceras sintéticas dentro de una transacción revertida. Verifica totalizado independiente de página, filtro de anuladas y rechazo de SELLER al archivo. No conserva fixtures ni importa ventas del usuario.
- SQL real de ambos orígenes y filtros: correcto; histórico vacío confirmado.
- El script npm de tests mantiene su flag previo incompatible con Node 22.14. Se usa `node --import tsx --test apps/api/test/*.test.ts`, sin cambiar el script ni agregar dependencias.

La prueba MySQL se activa con `SALES_HISTORY_DB_TEST=1` y `--env-file=apps/api/.env`; comprueba que sea una base local `_dev` antes de abrirla. No forma parte de las pruebas unitarias por defecto.

## Pendiente

- Aprobación de la previsualización y aplicación del archivo real.
- Entregas 2 y 3, incluida la validación visual y con roles reales. Esta entrega no cambia todavía la pantalla de Ventas.
