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

## Entrega 1: completada e importada

La migración `202611030001_sales_history` crea exclusivamente `HistoricalSale`, sin claves foráneas a entidades operativas. Fue aplicada en la base local para verificar SQL. En el primer checkpoint estaba vacía; después de la confirmación del usuario se cargaron las cabeceras del archivo.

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

Aplicación confirmada y ejecutada por indicación del usuario:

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

## Importación confirmada

Resultado: todas las cabeceras insertadas, 0 existentes. Una segunda ejecución del mismo archivo y checksum no insertó nada y las reconoció sin cambios. Los importes y el período coinciden con la previsualización. El archivo privado no se copió al repositorio.

## Entrega 2: listado y detalle

- `Sales.tsx` pasa a ser la entrada a Ventas. Distingue sistema/histórico y muestra filtros de período, estado, cliente, vendedor y comprobante; consulta paginada de 25 filas y totalizados del servidor, separados entre vigentes y anuladas.
- Administración comienza en el mes actual. SELLER comienza en su día de Córdoba, sin selector de histórico, vendedor ni edición de fechas. La API mantiene la restricción independientemente del navegador.
- `features/sales/` contiene tipos, cliente API, lectura cancelable y acción de anulación. Los resultados obsoletos se ignoran. CSRF, cookies y 401 siguen pasando por el cliente común.
- El detalle se abre en un modal accesible y muestra los renglones solo para ventas operativas. El histórico informa expresamente que no hay detalle y no ofrece acciones financieras.
- La anulación operativa conserva endpoint, motivo, CSRF y una clave idempotente por intento lógico. Una respuesta incierta conserva cuerpo y clave y bloquea cierre/navegación hasta reintentar. No se anularon ventas reales durante la verificación.
- Nueva venta abre el editor actual en una vista independiente. Al volver se conservan filtros y página y se actualiza la consulta. El editor de Commerce no se modificó; su reorganización y el escaneo pertenecen a la entrega 3.
- El histórico se ordena por fecha y número de comprobante descendente, evitando invertirlo por el orden en que se insertaron las cabeceras.

### Verificación de la entrega 2

- Build web (incluye typecheck): correcto. Typecheck web separado también correcto.
- `node --import tsx --test apps/web/test/*.test.ts`: 18 aprobadas, 0 fallos. Incluye fechas de Córdoba y año bisiesto, importes sin conversión a float, filtros, CSRF, idempotencyKey, 401 y cancelación.
- Pruebas de consultas y MySQL: 5 aprobadas. La fixture MySQL se revierte; verifica totalizado independiente de página, orden por comprobante, anuladas y restricción del vendedor.
- Navegador, SUPERADMIN: consulta de todas las cabeceras del archivo en varias páginas, con el total vigente estable entre páginas e igual a la sumatoria de origen (cifras no versionadas); una anulada; filtro por vendedor; búsqueda por comprobante; estado vacío del origen sistema; apertura/cierre de detalle; regreso desde nueva venta conservando filtros.
- Móvil a 375 × 812: controles sin desbordamiento de página, tabla con scroll propio, modal a pantalla completa, Escape restaura foco al comprobante. Se restauró el viewport.
- No hay ventas operativas disponibles para una prueba visual de detalle/anulación real. Se conserva pendiente la prueba autenticada con ADMIN y SELLER por falta de credenciales; no se cambiaron contraseñas ni se crearon usuarios.
- Capturas fuera del repositorio, en el directorio de artefactos de esta sesión: `ventas-listado-escritorio.jpg`, `ventas-listado-detalle.jpg`, `ventas-listado-mobile.jpg`, `ventas-detalle-mobile.jpg`.

## Pendiente

- Revisión del listado por el usuario.
- Entrega 3: los tres bloques de nueva venta y carga por lector. Validación final visual y con roles reales.

## Ajustes solicitados sobre el listado

- Totales del período reubicados inmediatamente después de los filtros, antes de la tabla.
- Fondo general verde suave `#EEF4EC`, compartido por todos los módulos y las pantallas de acceso. Formularios, tablas y tarjetas conservan superficies blancas.
- Acceso rápido «Esta semana», con lunes y domingo incluidos según la fecha de Córdoba. Conserva el comportamiento de los otros accesos rápidos: completa el período y «Buscar ventas» aplica la consulta. SELLER mantiene la consulta propia del día.
- Build web correcto y 19 tests aprobados, incluida cobertura de lunes, domingo, cambio de año y medianoche UTC respecto de Córdoba. Se verificaron el rango 02/11–08/11, la posición del total y el fondo en Ventas, Personas y Compras.
- Captura: `ventas-ajustes-listado.jpg` en el directorio de artefactos de la sesión.

Por indicación del usuario, se detiene el trabajo aquí hasta su OK para la ventana de Nueva venta.

### Corrección de contraste

El usuario descartó el fondo verde: se restauró el fondo blanco en todas las vistas y el acceso. Se reforzaron ligeramente los grises compartidos de encabezados, separadores, bordes y textos auxiliares para distinguir los componentes sobre blanco. Se mantienen los totales arriba de la tabla y «Esta semana». Nueva venta sigue pendiente de su OK.

Se excluyeron los botones del refuerzo de grises para recuperar su aspecto anterior (bordes, estados y textos). El verde de los botones primarios no había cambiado.

## Entrega 3: nueva venta

El usuario aprobó el listado y autorizó esta entrega. Para granel confirmó seleccionar el producto y pedir el peso real, sin asumir un kilogramo.

- Editor independiente con Datos generales y Carga de productos a la izquierda y Detalle de la venta a la derecha. Conserva cliente y condiciones existentes; fecha y vendedor son del sistema.
- Búsqueda manual y lectura de código de barras con Enter. Unidad agrega uno; repetir suma en el mismo renglón. Granel abre un modal con peso vacío y admite hasta tres decimales. La suma usa milésimos enteros, sin errores de coma flotante.
- Ampliación puntual de GET `/products`: filtro opcional `barcode` exacto, conservando permisos, productos activos para SELLER y exclusión de costos. No hay cambios de esquema ni dependencias nuevas.
- Cantidad y descuento editables, eliminación de renglones y previsualización cancelable mediante la cotización existente del servidor. La previsualización no registra ventas ni genera claves de operación.
- Cobro y revisión en modal, con los medios existentes. La confirmación conserva hash de cotización, CSRF, turno, clave idempotente, recuperación de resultado incierto, 401 y bloqueo de navegación. Las correcciones auditadas siguen en el listado.
- Cobros, su editor de pagos y las correcciones no se reorganizaron. Una comparación del AST verificó que sus funciones y las 14 llamadas anteriores a `request` en Commerce se conservaron.

### Verificación de la entrega 3

- Typecheck web, build web y build API: correctos.
- `node --import tsx --test apps/web/test/*.test.ts apps/api/test/products.test.ts apps/api/test/commerce.test.ts`: 44 aprobadas, 0 fallos. Incluye cantidades exactas, repetición, límites, granel, búsqueda exacta, permisos del catálogo y reglas financieras existentes. Continúa la incompatibilidad del flag del script npm con Node 22.14; no se modificó el script.
- Navegador SUPERADMIN: dos escaneos agregan una sola fila con cantidad 2; búsqueda manual, peso inicialmente vacío, carga de 0,125 kg, precios y total del servidor, revisión y confirmación deshabilitada sin turno/sin cobro. Escape cierra el modal y devuelve el foco a Cobrar y revisar.
- Móvil 375 × 812: página sin desbordamiento horizontal y modal de cobro a pantalla completa. Viewport restaurado al terminar.
- No se confirmó ninguna venta ni se movieron stock, caja o cuentas corrientes. La lectura se simuló con teclado/Enter; falta probar el dispositivo físico. Continúa pendiente la comprobación visual autenticada con ADMIN y SELLER por falta de credenciales.
- Capturas externas al repositorio: `nueva-venta-escritorio.jpg` y `nueva-venta-cobro-mobile.jpg`, en el directorio de artefactos de la sesión.

Se detiene aquí para la revisión visual del usuario antes de continuar con otros cambios.

## Ajustes de Nueva venta aprobados el 03/11/2026

- Cobro y revisión pasan al panel lateral derecho. Al abrir un cobro nuevo aparece el primer medio en efectivo, con cuenta del turno y total calculado precargados, editables. Se conservan medios combinados y cuenta corriente. Se quitó «Calcular importe sin cobro»; la vista previa recalcula automáticamente y la confirmación exige una nueva revisión del servidor.
- Cliente y producto muestran coincidencias automáticamente desde tres caracteres, con espera de 250 ms, cancelación e ignorando respuestas anteriores. Productos usa un único campo: Enter consulta el código de barras exacto; la búsqueda por nombre solo ofrece opciones para seleccionar. Granel mantiene el peso obligatorio.
- El detalle ocupa menos ancho; la columna izquierda gana espacio. Se oculta el vendedor no editable. El estado normal de turno no se muestra; errores, falta de turno o cuentas siguen visibles y bloquean según las reglas existentes.
- Se elimina la configuración de reglas generales desde el editor. Todos los perfiles con permiso de venta pueden aplicar un porcentaje a esta venta desde el panel de cobro. Compite por renglón con lista, descuento manual y regla de pago: solo gana el mayor. El servidor lo valida y conserva su origen y autor en los ajustes de precio, más el porcentaje solicitado en auditoría.
- Todos esos perfiles pueden elegir hoy o cualquier fecha pasada para un comprobante nuevo. No edita ventas confirmadas. No hay límite comercial de antigüedad; se respeta el rango técnico de MySQL DATE desde 1000-01-01. Se rechazan fechas imposibles y futuras en el servidor.
- Fecha elegida y descuento forman parte de la cotización y de la identidad del intento. Stock, recibo y movimientos mantienen sus instantes actuales y el turno abierto del operador. Se conserva `Sale.createdAt` y se auditan fecha de comprobante, instante de carga y usuario. El detalle de la consulta expone la fecha real de registro.
- SELLER consulta solo lo registrado por él en el día real de carga de Córdoba, incluyendo comprobantes que acaba de cargar con fecha anterior. No accede al histórico externo ni amplía el alcance mediante filtros. La misma distinción evita rechazar el cobro inmediato de un consumidor final con comprobante fechado en el pasado.
- Los formatos y etiquetas monetarias del frontend muestran `$` en Ventas, Cobros, Caja, Compras/Gastos y Productos. La moneda interna y los contratos de API siguen siendo ARS.
- Se usan los campos existentes de Sale y PriceAdjustment: no hace falta migración ni se agregan dependencias. Se mantienen CSRF, expiración de sesión, permisos, turno, validación de cuentas, idempotencia y bloqueo de navegación ante un resultado financiero incierto.

### Comprobaciones

- Builds de web y API correctos (incluyen TypeScript). Suite conjunta: 110 aprobadas, 0 fallos y 1 prueba MySQL omitida por defecto. Prueba específica de consultas repetida tras ampliar el rango de fechas: 4 aprobadas.
- La nueva prueba del store ejecuta confirmación, cobro anónimo, auditoría y reintento contra un doble de persistencia, sin escribir en la base del usuario. Comprueba fechas de movimientos actuales, descuento no acumulado y conflicto idempotente al alterar la fecha.
- Navegador SUPERADMIN: coincidencias de clientes/productos sin botón de búsqueda; dos caracteres no muestran resultados; código exacto + Enter; cliente seleccionado; granel con 0,250 kg; cobro precargado; descuento de 10 % y total recalculado; fecha del comprobante elegida en la revisión. No se confirmó ninguna venta real ni se alteraron reglas generales.
- Móvil 375 × 812: panel a pantalla completa, foco restaurado al cerrar y página sin desbordamiento horizontal; el scroll de productos queda dentro de su tabla. Viewport restaurado.
- Capturas externas al repositorio: `ventas-ajustes-nueva-venta.jpg`, `ventas-ajustes-panel-cobro.jpg` y `ventas-ajustes-panel-mobile.jpg`. La comprobación manual con cuentas ADMIN/SELLER y lector físico sigue pendiente por falta de acceso a esas sesiones/dispositivo.

Se detiene para revisión del usuario.

### Resumen de descuentos y medios de pago

- El panel de cobro muestra el total sin descuentos tachado, los descuentos realmente cotizados destacados y el total final. El total original suma neto y descuento de los renglones del servidor con enteros de precisión fija y redondea una sola vez; no cambia los cálculos de la venta. Si todos los renglones tienen el mismo porcentaje se muestra ese porcentaje; en otro caso se indica «Descuentos aplicados».
- Control de descuento compacto, con etiqueta e importe en una línea y una explicación breve debajo.
- La revisión final muestra cada medio, cuenta destino, importe y cuotas cuando corresponda, usando el cuerpo congelado de la cotización. Informa también saldo a cuenta corriente o ausencia de cobro.
- Typecheck y build web correctos; 25 pruebas de frontend aprobadas, incluyendo importes de alta precisión, descuentos mixtos, ausencia de descuento y redondeo conjunto del total original. Sin cambios de API, esquema ni dependencias.
- Verificación visual sobre un borrador: total original, descuento del 10 % y total final coherentes; control de 72 px de alto; revisión con Efectivo / Caja Ventas y el total final. No se confirmó la venta ni se modificaron sus productos o pagos.
- Capturas externas: `ventas-descuento-compacto.jpg` y `ventas-revision-medios.jpg`.

## Ticket final y correo (04/11/2026)

Implementados el cierre con ticket en la misma pantalla, consulta del ticket desde el listado y serie propia `0001-00000001` para ventas nuevas. Las ventas anteriores y el histórico conservan sus números. Se agregó un snapshot inmutable y una cola de correo transaccional; el envío ocurre después de confirmar la venta.

El destinatario se toma del cliente o se indica solo para ese ticket cuando falta. Remitente acordado: `tickets@example.com`. Se autorizaron e instalaron `nodemailer@10.3.1` y `@types/nodemailer@8.0.2`. El envío real queda deshabilitado hasta completar la credencial local de Gmail; no se enviaron correos de prueba.

Prisma válido y migración aditiva disponible/aplicada en la base local. Builds web/API correctos. Suite conjunta: 119 pruebas aprobadas, 0 fallos y 2 pruebas MySQL omitidas por defecto. La integración MySQL de tickets se ejecutó aparte y pasó, con todos sus datos sintéticos revertidos. Verifica correlativos consecutivos, idempotencia, lectura desde el listado del vendedor, snapshot de cliente y destinatario individual sin modificar Personas.

Diseño revisado con datos ficticios en escritorio y móvil 375 × 812, sin desbordamiento de página; el detalle tiene scroll propio en móvil. Capturas externas: `ticket-indecia-escritorio.jpg` y `ticket-indecia-mobile.jpg`. No se confirmó ninguna venta real durante la verificación. Continúa pendiente probar Gmail con un destinatario controlado después de autenticar el remitente.

Detalle de diseño, estados y activación: [tickets.md](tickets.md).
