# Ticket de compra y correo automático

## Alcance acordado

Al confirmar una venta nueva se reemplaza el editor por el ticket de Indecia en la misma pantalla. Incluye la marca, número, fecha, cliente, productos, cantidades, precios, descuentos, total y medios de pago. «Nueva venta» abre una carga limpia. El ticket también se consulta desde las acciones del listado.

Las ventas nuevas reciben números propios `0001-00000001`, `0001-00000002`, etc., sin reinicio diario. No se renumeran ventas existentes ni se mezcla la serie con el archivo Loguisoft. Es un resumen de compra, no una integración de facturación fiscal.

El correo se prepara automáticamente para el email guardado del cliente. Si falta, la pantalla permite indicar un destinatario solo para ese ticket, sin modificar Personas. Remitente acordado: `tickets@example.com`.

## Persistencia y envío

- Migración aditiva `202611030002_sale_tickets`: `SaleSequence`, `SaleTicket` y `TicketEmail`. La secuencia se incrementa bajo bloqueo transaccional y el número conserva la restricción única de Sale. No se deduce de la cantidad de ventas ni de sus IDs.
- Venta, correlativo, ticket inmutable y fila de correo se guardan en la misma transacción. Un reintento idempotente devuelve el mismo ticket y no crea otra fila de correo. El ticket conserva nombres, precios, descuentos y pagos del momento de la compra.
- SMTP trabaja después del commit. Una falla de correo no revierte ni repite stock, caja o venta. Un único proceso reclama cada fila con estado, contador y token. Los errores transitorios explícitos de SMTP se reintentan con espera creciente y hasta cinco intentos.
- Cuando SMTP acepta el correo se marca enviado; esto no garantiza lectura o entrega en bandeja de entrada. Si una conexión o caída deja un resultado incierto se marca UNKNOWN y no se reenvía solo: la UI pide revisar antes de un reintento que podría duplicar el correo. SMTP no ofrece una garantía general de envío exactamente una vez.
- Una venta anulada se muestra como tal y no admite nuevas solicitudes de correo. La cola omite anuladas conocidas antes del envío.
- Consulta y solicitud de correo requieren sesión y permiso `sales.write`; POST mantiene CSRF y cuerpo estricto. SELLER conserva acceso únicamente a lo registrado por él en el día real de carga. No hay enlaces públicos ni datos internos de cuentas de caja dentro del ticket del cliente.

## Activar Gmail en la computadora

La integración está instalada, pero el envío queda deshabilitado hasta completar la autenticación local. No se guardaron ni solicitaron contraseñas por chat.

En `apps/api/.env` (archivo local ignorado por Git), completar:

```dotenv
TICKET_EMAIL_ENABLED=true
TICKET_FROM_EMAIL=tickets@example.com
TICKET_SMTP_HOST=smtp.gmail.com
TICKET_SMTP_PORT=465
TICKET_SMTP_USER=tickets@example.com
TICKET_SMTP_PASSWORD=COMPLETAR_SOLO_EN_TU_PC
```

Para esta autenticación SMTP se usa una contraseña de aplicación de Google, no la contraseña normal. Google exige verificación en dos pasos y algunas cuentas no ofrecen esta opción: [documentación oficial](https://support.google.com/accounts/answer/185833?hl=es). La creación de esa credencial debe hacerla el titular de la cuenta. Si la opción no existe, queda por elegir OAuth2 u otro servicio; no se debilita la seguridad de la cuenta para habilitarla.

Reiniciar la API después de completar la configuración. Al habilitar el envío se procesarán automáticamente los tickets pendientes con destinatario. Para suspenderlo, usar `TICKET_EMAIL_ENABLED=false` y reiniciar. Se conserva la cola y el ticket sigue disponible.

El transporte requiere TLS (465 o STARTTLS en 587), verifica certificados y desactiva lecturas de archivos/URLs en los mensajes. No registra contraseñas, cuerpos de correo ni respuestas privadas de SMTP en logs. Referencia: [transporte SMTP de Nodemailer](https://nodemailer.com/smtp).

Dependencias autorizadas e instaladas con versión exacta: `nodemailer@10.3.1` y `@types/nodemailer@8.0.2` (desarrollo).

## Verificación

Pruebas unitarias de numeración, snapshots, escape HTML, importes de alta precisión, cola concurrente y resultados inciertos; pruebas HTTP de sesión y CSRF. Prueba MySQL optativa con fixtures sintéticas en una transacción revertida: confirma dos ventas de prueba, verifica correlativos, idempotencia, alcance del vendedor, persistencia del ticket y destinatario individual. No conserva usuarios, ventas ni correos de prueba.

```powershell
$env:TICKET_DB_TEST='1'
node --env-file=apps/api/.env --import tsx --test apps/api/test/ticket-db.test.ts
Remove-Item Env:TICKET_DB_TEST
```

Vista de diseño, solo en desarrollo: `http://127.0.0.1:5173/?ticket-preview`. Usa el componente real con datos ficticios y no registra una venta ni envía correos. No forma parte del build de producción. El envío a Gmail real queda pendiente de configurar la credencial y probar con un destinatario controlado.
