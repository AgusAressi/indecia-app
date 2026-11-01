# Plan propuesto hasta el 1 de diciembre de 2026

> Calendario inicial histórico. Para estados, prioridades y tareas vigentes usar el [plan maestro](PLAN_IMPLEMENTACION.md).

Actualización posterior: ver [reglas vigentes de cajas, precios y capacidad](09-precios-cajas-reglas.md). Las 12 horas son estimativas; EFECTIVO es caja mayor y las cuentas activas son MP/BICA.
Actualización: dedicación confirmada de 12 h/semana. Este calendario debe reestimarse con unas 48–53 horas totales; no es un compromiso validado. Sueldos completos pospuestos; promociones avanzadas solicitadas, pendientes de definición. Ver [decisiones actualizadas](06-decisiones-actualizadas.md).

## 1 al 7 de noviembre

Cerrar alcance, reglas de turnos/cuentas corrientes y modelo; elegir infraestructura; obtener exportaciones faltantes. Crear proyectos, autenticación y permisos. Probar importación de maestros. Documentar decisiones con estado propuesto/aceptado.

## 8 al 14 de noviembre

Personas, productos, variantes, precios, granel e inventario; carga inicial reproducible; recepciones, deuda proveedor y vencimientos mínimos. Probar lector y etiquetas A4. Lotes y caducidad según alcance confirmado.

## 15 al 21 de noviembre

Venta, cobros parciales/múltiples, descuentos, movimientos de cuentas, cierre por turno, gastos/pagos y comisiones. Probar tres usuarios y reintentos sin duplicar operaciones. Ensayar migración completa y conciliación.

## 22 al 30 de noviembre

Prueba diaria con la dueña, corrección de defectos, despliegue HTTPS, respaldo/restauración y ensayo de corte. Dashboards mínimos si los circuitos están estables. Congelar alcance para lanzamiento. El 1 de diciembre se usa en local únicamente si pasan los criterios de salida.

## Criterios de salida

- Maestros completos y saldos iniciales aprobados por la dueña; stock conciliado.
- Venta por unidad y peso, precios/descuentos y cobros parciales correctos; stock se descuenta una sola vez incluso ante reintentos.
- Tres sesiones concurrentes sin perder movimientos; decidir y probar política de stock insuficiente.
- Vendedor sin acceso a información sensible por pantalla, API ni exportación; turno confirmado no editable por vendedor.
- Transferencias no duplican ingresos/gastos; tarjetas distinguen bruto, comisión, neto y acreditación.
- Restauración de copia probada, responsables y procedimiento de incidente definidos.
- Operación practicada en computadora y celular por la dueña y Agustín.

## Prioridad por confirmar

Propuesta: dejar liquidación salarial completa, promociones automáticas avanzadas y dashboards predictivos para después de asegurar la operación. Registrar descuentos manuales auditados y alertas básicas de vencimiento desde el inicio. Confirmar con la dueña, no son exclusiones aprobadas.

## Preguntas para cerrar el diseño

1. ¿Precios de granel por kilo o por 100 gramos? ¿Qué precisión y redondeo usan? ¿Lector USB o cámara, balanza conectada o peso escrito? ¿Permiten stock negativo?
2. ¿Qué aplicaciones/procesadores usan para QR, crédito y débito? ¿Comisiones y plazos por medio/cuotas? ¿Se cobra con medios combinados?
3. ¿Al confirmar turno se cuenta solo efectivo? ¿Saldo inicial/fondo fijo, retiros a caja mayor y tratamiento de diferencias? ¿la dueña puede corregir con motivo auditado?
4. ¿Un cobro puede pagar varias ventas o quedar como anticipo? ¿Cuenta corriente tiene límite y bloqueo? ¿Precios/descuentos se acumulan?
5. ¿Dónde se registran hoy saldos por cuenta, deudas de clientes/proveedores y pendientes de tarjetas? Facilitar exportaciones y hoja, sin credenciales en chat.
6. ¿Vencimientos por lote se pueden cargar al recibir? ¿Existe inventario de lotes actual? ¿Qué hacer con fecha desconocida?
7. ¿Se aprueba posponer sueldos completos y promociones avanzadas? ¿Cuántas horas semanales dispone Agustín y qué días prueba la dueña?
8. ¿Aceptan TypeScript y un monolito modular React/Node/MySQL? ¿Presupuesto mensual máximo y características de la PC? Dominio/proveedor pendientes.

Navegación propuesta: Inicio, Ventas y cobros, Caja/turnos, Personas, Productos/stock, Compras/proveedores, Gastos/pagos, Reportes y Configuración. Empleados y promociones se incorporan según prioridad. Ocultar módulos y campos según permiso, con validación equivalente en API.
