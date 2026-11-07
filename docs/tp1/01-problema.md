# 01 · Problema, usuarios y alcance

> Estado: **revisado por Mati (2026-11-03)** · Responsable: Ambos (relevamiento: Agus) · Versión: v2.4 (2026-11-06; v2.4: S1 a validar en la primera recepción real, red-team RT-26)
> Cambios v1 → v2: alcance completado y corregido tras leer el prototipo existente (bitácora 2026-11-03_agus, I-7 e I-8).
> Cambios v2 → v2.1: D-003, D-004 y D-008 decididas entre los dos; se actualizan sus menciones (bitácora 2026-11-03_mati+agus, I-1, I-2 e I-4). Sin cambios de contenido.
> Ajuste sin cambio de versión (Agus, 2026-11-03): se aclara que el 01/12/2026 del prototipo era tentativo.
> Cambios v2.1 → v2.2 (Agus, 2026-11-04): la lista de tareas **básica** pasa a prioridad 1, porque dos requisitos de prioridad 1 dependen de ella (RF-VTO-06, RF-VEN-10). Objetivos sugeridos: método explicable, de ventas y de margen. Inconsistencia detectada por la IA al escribir `03-requisitos` (bitácora 2026-11-04_agus, I-16).
> Cambios v2.2 → v2.3 (Agus, 2026-11-04): se suman al alcance el ciclo de conservación de frescos y los pedidos programados (prioridad 1) y las novedades (prioridad 2), a partir de audios espontáneos de la dueña (`cowork/relevamiento/audios-duena-2026-11-04.md`; bitácora 2026-11-04_agus, I-21).
> Fuentes: relevamiento con Agus (bitácora 2026-11-03_agus, I-1 e I-2) y con la dueña
> (`cowork/relevamiento/cuestionario-duena.md`, I-5); documentación del prototipo de Agus (I-7). La vendedora no fue relevada.

## Nombre provisional
**Indecia App**: sistema de gestión para una dietética, con módulo de clientes (D-007).
El tema se encuadra como "sistema de gestión" y no solo como "CRM" (D-004, decidido).

## Contexto
- Dietética de barrio en una ciudad del interior de Córdoba. Rubros: granel, envasados,
  sin TACC, suplementos, refrigerados, congelados, keto/low carb, orgánicos, kosher.
- Canal principal: el local físico. Secundarios: Instagram, WhatsApp, envíos y take away.
- Atienden dos personas en turnos separados: la dueña a la mañana y la vendedora a la tarde
  y los sábados. Agus es dueño y será el desarrollador y el que mantenga el sistema.
- Escala: ~2.000 productos (unos 190 a granel por kg, el resto por unidad), ~230 clientes
  (~150 frecuentes), ~140 proveedores. Una sucursal y un depósito.
- Hoy usan un sistema de gestión comercial (Loguisoft) que cubre todo menos la facturación.
  Esa la hace el contador a partir de las ventas que le pasan.
- Cobros: transferencias por Mercado Pago y tarjetas por Payway.

## Antecedente: prototipo existente
Agus empezó a diseñar y programar el sistema antes del TP1 (documentación propia del
31/10 al 02/11/2026, repositorio privado). Ya define arquitectura, roles, modelo de datos,
circuito de venta y criterios de aceptación, e implementa autenticación, personas, catálogo,
caja/turnos, ventas/cobros y compras/gastos. Su plan menciona una puesta en marcha el
01/12/2026 como fecha **tentativa** (aclarado por Agus el 2026-11-03); la fecha real
de lanzamiento es la entrega del TP2, a definir.
El TP1 lo toma como **antecedente declarado** (D-003, decidido): sus decisiones se
contrastan con alternativas en cada dimensión para **ratificarlas o pulirlas**; no se dan
por válidas solo por existir.

**Dos criterios de prioridad, a propósito:**
- Por **valor** (este documento): vencimientos es el problema n.º 1 según los usuarios.
- Por **dependencia** (prototipo): caja, ventas y cobros van primero, porque sin ellos no se
  puede reemplazar el sistema actual.
No se contradicen. El aporte principal del TP1 está en lo que el prototipo todavía no
resolvió: alertas de vencimiento y stock sin fecha, sugerencia de compra por proveedor,
preferencias de cliente y objetivos sugeridos.

## Problema
1. **Vencimientos sin control.** No se registra el vencimiento de ningún producto. La
   mercadería vencida se descubre tarde (ej.: freezer, budines sin conservantes) y se tira o
   se vende bajo costo. La dueña la señala como "la principal pérdida del local".
   No hay medición actual de cuánto se pierde.
2. **Compras fragmentadas.** Los pedidos se arman a ojo ("qué falta, qué se pide mucho").
   Un faltante suelto que solo tiene un proveedor obliga a hacer muchos pedidos chicos.
   No hay registro de qué proveedor tiene cada producto, ni de qué conviene dejar de pedir.
3. **Atención poco personalizada.** No está a mano qué compra cada cliente ni qué tipo de
   producto busca (sin TACC, sin azúcar, sin lactosa), para ofrecerle productos aptos y que
   no falte lo que compra siempre.
4. **Sistema actual cerrado.** No se puede adaptar al negocio ni aprovecha análisis de datos
   o IA (resúmenes, objetivos, sugerencias).
5. **Coordinación informal.** Las tareas del local (redes, limpieza, orden, vencimientos) se
   reparten de palabra entre dos personas que no coinciden en el horario.

## Usuarios
| Perfil | Qué hace | Dónde | Acceso |
|---|---|---|---|
| Dueña | Vende, compra, organiza el local | PC y celular | Todo |
| Vendedora | Atiende y vende | PC y celular | Clientes y ventas, sin finanzas ni costos |
| Agus (dueño / admin) | Gestión, análisis, mantenimiento | PC | Todo, más administración |

**Contexto de uso:** mostrador con clientes esperando, a veces con las manos ocupadas, y
uso simultáneo de varios dispositivos. Wifi estable.
**En el celular:** consultar precios con el cliente, cargar la venta, gastos, pagos a
proveedores y cobros. **En la PC:** todo lo demás.

## Objetivos
- O1. Reducir la pérdida por vencimiento. Primero hay que **empezar a medirla**, porque hoy
  no hay línea de base.
- O2. Reducir el tiempo y la cantidad de pedidos a proveedores.
- O3. Mejorar la atención personalizada y la fidelización; subir el ticket promedio.
- O4. Ahorrar tiempo de operación diaria (ventas, cobros, tareas).
- O5. Costo mensual menor al del sistema actual.

## Alcance
Decisión de Mati y Agus: **todo lo que sigue se diseña en el TP1** (D-008). La prioridad indica el
orden de implementación previsto para el TP2, no si se diseña o no.

### Prioridad 1: primera versión
- **Stock por lote con fecha de vencimiento** y alertas de "próximo a vencer".
- **Ciclo de conservación de frescos:** días de heladera, aviso para freezar y tolerancia de freezer.
- **Pedidos programados** por proveedor (semanales o quincenales, con día fijo de llegada).
- Productos y precios, por unidad y a granel (kg), con **consulta rápida desde el celular**.
- Códigos de barras y uso de lector.
- Listas de precios, descuentos y promociones configurables (por días, vigencia, productos o categorías).
- Etiquetas A4 (con precio por 100 g para granel).
- Registro de ventas (PC y celular).
- **Caja y turnos:** apertura, movimientos, cierre contando efectivo y diferencias con motivo.
- Clientes: ficha, historial de compras, **preferencias de producto** (D-006).
- Cuenta corriente / fiado y registro de cobros.
- Conciliación de cobros con tarjeta y QR (Payway) **por importación de liquidaciones**.
- Proveedores: **qué productos tiene cada uno** y **sugerencia de compra agrupada por proveedor**.
- Registro de gastos y pagos a proveedores.
- Usuarios con permisos por rol.
- Importación de clientes, productos y saldos desde el sistema actual.
- **Lista de tareas compartida (básica):** tareas manuales y automáticas (vencimientos, contador), marcando quién las hizo (D-005).

### Prioridad 2: segunda versión
- Recordatorio de recompra ("compra yerba cada 15 días y no vino"). Depende de tener historial acumulado.
- Tareas recurrentes por día de la semana y asignación opcional (D-005).
- Resúmenes mensuales de ventas, compras y gastos.
- **Objetivos sugeridos de ventas y de margen** (total y por categoría), con un método simple y
  explicable, y seguimiento del avance. A evaluar: un asesor con IA que recomiende acciones a
  partir de esos números.
- Promociones y mensajes a grupos de clientes (email / WhatsApp); envío del resumen de compra.
- Fidelización (puntos, descuentos por frecuencia).
- Pedidos de clientes para take away.
- **Novedades:** argumentos de venta ("por qué ofrecerlo"), marca de novedad por 30 días y recordatorio para presentarlas.

### Fuera de alcance
- **Facturación electrónica.** La sigue haciendo el contador; el sistema solo le entrega las ventas.
- **Envío automático de pedidos a proveedores.** El sistema sugiere el pedido y se sigue
  enviando por WhatsApp o por la web del proveedor.
- Integración **por API** con Mercado Pago o Payway: los cobros se registran en el sistema
  y las liquidaciones se importan (ver prioridad 1).
- Devoluciones y cambios comerciales completos (sí se corrigen errores de forma auditada).
- Sueldos, asistencia y liquidación de empleados.
- Operación sin conexión.
- Tienda online / catálogo público. Gestión de redes sociales.

## Supuestos iniciales
- S1. Los envases traen lote y fecha legibles (según Agus). **A validar en la primera recepción real** (red-team RT-26); si un producto no trae código de lote, el sistema genera un lote interno (`03`, RF-VTO-02).
- S2. Hipótesis: no todos los productos necesitan el mismo control de vencimiento. Los de vida
  corta y los congelados son los críticos. A validar el Día 3.
- S3. La vendedora usa el sistema como la dueña, pero sin finanzas. No fue relevada.
- S4. Wifi estable en el local (por eso la operación sin conexión queda fuera de alcance).
- S5. Agus mantiene el sistema; el costo de referencia es el mensual del sistema actual.

## Preguntas abiertas
- ¿Le resulta cómodo a la dueña preguntarle la dieta al cliente y anotarla?
- ¿Cómo se va a medir la pérdida por vencimiento para saber si O1 se cumple?
