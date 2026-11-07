# Indecia App

**Archivo principal:** [plan de implementación y estado de todas las tareas](PLAN_IMPLEMENTACION.md).

[Guía de cuentas, turnos, ventas y cobros](23-cuentas-turnos-ventas-cobros.md).

Documentación inicial del 31/10/2026. Objetivo de uso en el local: 01/12/2026, sujeto a validación operativa y conciliación. Requisitos confirmados separados de propuestas pendientes de aprobar. Ya existe una base técnica inicial; ver estado actualizado más abajo.

- [Alcance y permisos](01-alcance.md)
- [Arquitectura propuesta](02-arquitectura.md)
- [Modelo de datos inicial](03-modelo-datos.md)
- [Migración y archivos](04-migracion.md)
- [Plan de entrega y decisiones pendientes](05-plan.md)

No incorporar exportaciones originales, datos personales, contraseñas ni respaldos de producción al repositorio. El análisis local y los archivos recibidos permanecen fuera del checkout. Las importaciones aprobadas de personas y productos se documentan en las entregas posteriores; los saldos e históricos financieros reales siguen pendientes.

- [Decisiones actualizadas y análisis de tesorería](06-decisiones-actualizadas.md): actualiza reglas, prioridades y capacidad; prevalece sobre propuestas anteriores.

- [Productos de Loguisoft](07-productos-origen.md)
- [Liquidación de Payway](08-payway-origen.md)
- [Precios, cajas y reglas actualizadas](09-precios-cajas-reglas.md)

## Diseño de primera versión

Documentos de diseño para revisión, sin implementación ni migraciones ejecutadas:

- [Modelo relacional v1 y diagrama](10-modelo-datos-v1.md)
- [Circuito de venta, cobro y cierre con ejemplos](11-circuito-venta-cierre.md)
- [Criterios de aceptación](12-criterios-aceptacion.md)
- [Corte de migración y decisiones de implementación](13-corte-migracion-y-decisiones.md)

Pendientes Payway: migración real el día anterior al uso en local; no son requisito de entrega actual. Las reglas confirmadas posteriores prevalecen sobre preguntas abiertas de los documentos iniciales.

## Implementación inicial

- [Base técnica, validaciones y bloqueo de red](14-base-tecnica.md)
- [Instalación y comandos](../README.md)

- [Validación del entorno publicado: Prisma y MySQL operativos](15-validacion-entorno.md) — estado vigente.

- [Inicio de sesión, permisos y validación](16-autenticacion-permisos.md) — implementación actual de accesos.

- [Instalar en tu computadora y crear primer usuario](17-instalacion-local.md)

- [Personas: análisis previo y modelo aprobado](18-personas-propuesta-migracion.md)

- [Personas: importación aprobada y pasos para tu computadora](19-personas-importacion-aprobada.md)

- [Productos: análisis de2.044 registros y propuesta aprobada](20-productos-analisis-propuesta.md)

- [Productos: importación aprobada y actualización local](21-productos-importacion-aprobada.md)

- [Clasificar los productos entre Granel (kg) y Unidad](22-clasificacion-unidad-granel.md)

[ABM y correcciones auditadas](24-abm-y-correcciones.md).

[Compras, recepciones, proveedores y gastos/pagos](25-compras-recepciones-proveedores-gastos-pagos.md).

## Diseño del TP1 (fuente de verdad desde el 06/11/2026)

- [Diseño completo del TP1](tp1/README.md): requisitos, lógica, datos, arquitectura, interfaz, seguridad y decisiones D-001 a D-026. Si contradice un documento anterior, prevalece el TP1 (ver `CLAUDE.md`).
- [Especificación visual](../DESIGN.md).
