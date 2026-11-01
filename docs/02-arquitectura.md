# Arquitectura propuesta, pendiente de aprobación

Elegir un monolito modular: frontend React + TypeScript, API Node.js + TypeScript y MySQL 8.4 LTS. Propuesta de herramientas: Vite, Fastify y Prisma. Confirmar experiencia y compatibilidad antes de crear dependencias. Un repositorio con apps/web, apps/api y documentación; base de datos central. No son decisiones implementadas.

Tres usuarios no requieren microservicios. Usar transacciones InnoDB para confirmar venta, descontar stock y registrar cobros de forma atómica. Claves de idempotencia para reintentos desde celular y controles de concurrencia de stock. Importes y cantidades con DECIMAL y política explícita de redondeo; no calcular dinero con float. Zona de negocio America/Argentina/Cordoba; guardar instantes UTC y fechas comerciales explícitas.

Autenticación propuesta: cuentas individuales por invitación, sin registro público; contraseñas con Argon2id; sesión en cookie HttpOnly, Secure y SameSite, protección CSRF, límites de intentos y revocación. MFA para usuarios privilegiados a evaluar. Permisos por operación y campos en servidor. Auditoría de precios, descuentos, cobros, correcciones y cierres. No registrar contraseñas ni datos completos de tarjetas. Roles comerciales separados de personas/clientes: habilitar cuenta corriente a un cliente no le crea una cuenta de acceso.

## Operación y alojamiento

Recomendación inicial: hosting externo de bajo costo con HTTPS, base no expuesta públicamente, copias cifradas fuera del servidor y ensayo de restauración. Comparar costo total antes de contratar; no hay cotizaciones verificadas ni proveedor elegido. Producción y pruebas con bases separadas y datos anonimizados.

La PC vieja puede servir para desarrollo o pruebas. Usarla como servidor de una app online requiere evaluar hardware, internet, cortes de luz, acceso remoto seguro, respaldo y mantenimiento; todavía no se validó esa opción. No abrir puertos ni instalar servicios públicos antes de decidir arquitectura.

Definir objetivos de pérdida y recuperación de datos con la dueña. Propuesta: copias diarias con recuperación adicional de movimientos durante el día según hosting; probar restauración antes de lanzar. Git conserva código, no reemplaza respaldo de datos.
