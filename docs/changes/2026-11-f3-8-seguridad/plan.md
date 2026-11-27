# F3.8 · Endurecimiento de seguridad para salir · plan

> Carril normal (toca auth, permisos, caja y datos personales: pasa por `seguridad`) · 26/11/2026 · Rama
> `tp2/f3-8-seguridad` · Orden de Agus (D-135, paso 3; retomado el 26/11) · Estado: **aprobado por Agus el 26/11/2026**
> (las 8 decisiones de §3 como se propusieron, con un agregado a la 8), después de la revisión de `seguridad`

## 1. Origen
- **Qué es F3.8:** "Endurecimiento de seguridad para salir" (`08` §4.3 y §12; D-24), según
  `2026-11-tp2-fase-0/plan.md`. Tiene cinco puntos:
  - auditar los 403;
  - sesión de 30 min de inactividad y 12 h como máximo;
  - bloqueo tras 5 intentos fallidos, con auditoría;
  - sin `DELETE /admin/users`;
  - purga de las filas crudas de importación.
- **Es condición antes del primer dato real** (D-80; guía de instalación, "Antes del primer dato real"; hito H5).
- **Lo que se le fue sumando:**
  - D-26: el cierre de sesión al confirmar la caja;
  - lo pendiente de OPS-04b (D-136);
  - la auditoría de contactos de personas, hoy anotada para F3.1;
  - lo que encontró `seguridad` al revisar este plan (§2).

## 2. Estado actual (verificado en el código el 26/11)
| Tema | Hoy | `08` / decisión |
|---|---|---|
| Sesión | 8 h fijas desde el login (`auth/routes.ts:9`). `Session` no guarda el último uso | 30 min de inactividad y 12 h como máximo (D-24) |
| Cierre de sesión con la caja | No existe. Con el turno compartido no está decidido a quién se le cierra (D-26) | CP-SEG-05 |
| Bloqueo | 5 por usuario y 30 por IP cada 15 min, reservados **antes** de verificar (atómico, `auth/store.ts:43-54`). **Cuenta también los ingresos correctos** y no audita | 5 fallidos, bloqueo auditado (CP-SEG-06) |
| 403 | No se audita ninguno: ni los del hook (`auth/routes.ts:42-58`) ni los del dominio (`treasury/operation.ts:19,21`; cierre de caja) | Auditados (CP-SEG-02) |
| Auditoría de accesos | `auth.login` va a `AuditEvent` (`auth/store.ts:28`), con 10 años de retención. `AuditEvent.actorId` es obligatorio | Accesos aparte, 1 año y se purgan (`05` §6.4, H-SEG-04) |
| Usuarios | `DELETE /admin/users` hace una baja lógica (`auth/store.ts:92-107`). No hay "reiniciar contraseña" ni "cerrar sesiones" sin desactivar | Se desactivan (D-24); S reinicia contraseñas y revoca sesiones (`08` §4.2 y §4.3, H-SEG-08, CP-SEG-07) |
| Auditoría de personas | `person.created` guarda el nombre (`people.ts:44`); `person.contacts.updated` guarda nombre, documento, correo y teléfono completos (`people.ts:83`) | La auditoría nunca guarda valores personales (D-020) |
| Filas crudas de importación | `PersonImportRow.raw` y `ProductImportRow.raw` (`Json` obligatorio) no se purgan | Se borran a los 90 días (`05` §6.4, CA-SEG-08) |
| Sesiones vencidas | Las filas de `Session` no se purgan nunca | Retención razonable |
| IP real y HSTS | En el código desde OPS-04b (`TRUST_PROXY_LOOPBACK`, `SEND_HSTS`, con tests). Se prenden según la prueba de Serve de Agus (guía 10.1) | D-136 |

## 3. Decisiones que necesito de Agus
1. **D-26: a quién se le cierra la sesión al confirmar el cierre de caja.**
   - **Propuesta:** a todas las sesiones de usuarios con rol **Vendedor**, a quien **abrió** el turno, a quien **empezó**
     el cierre y a quien lo **confirma**, aunque sean de Administración.
   - Las otras sesiones de Administración y Superadmin siguen abiertas: la dueña puede estar en su casa.
   - **Supuesto:** una sola caja de mostrador. Con dos cajas habría que revisarlo.
2. **H-SEG-07: ¿PIN para volver a entrar rápido?** **Propuesta:** no por ahora. Con 30 min de inactividad, la vendedora
   vuelve a poner su contraseña. Si molesta en el local, el PIN va a la tanda 2, con su propio bloqueo.
3. **Auditoría de accesos en una tabla aparte, `AccessEvent`.**
   - **Propuesta:** tabla nueva, con 1 año de retención.
   - **Por qué aparte:** `AuditEvent` exige un autor y guarda 10 años. Hacerlo opcional debilitaría la garantía de que
     toda operación tiene autor (RNF-05).
   - **Qué guarda:** el tipo, el `userId` si se conoce, la **IP**, la **plantilla** de la ruta (nunca la URL real, que
     puede llevar búsquedas por nombre o documento), el código HTTP, el `code` del error y la fecha.
   - **Qué no guarda nunca:** el texto del login de un intento fallido (puede ser la contraseña escrita en el campo
     equivocado), la contraseña, el cuerpo, la query, la cookie, el CSRF ni el navegador completo.
   - **Pregunta: ¿la IP en claro o cifrada?**
     - **Propuesta: en claro.** Identifica el equipo de Tailscale, no a la persona, y sirve para saber qué equipo sacar
       ante un incidente (H-SEG-08).
     - Un hash simple de una IP de Tailscale se revierte en segundos, así que no protege nada. La alternativa es un HMAC
       con un secreto del `.env`.
4. **Auditoría de personas sin valores (pasa de F3.1 a F3.8).**
   - **Propuesta:** `person.created` y `person.contacts.updated` registran **qué campos** cambiaron y si es cliente o
     proveedor, nunca los valores (D-020).
   - Todavía no entró ningún dato real, así que no hay filas que limpiar en producción.
   - La **anonimización** (CP-SEG-12 y 13) sigue en F3.1.
5. **Purga de las filas crudas de importación.**
   - **Propuesta:** a los 90 días de **aplicada** la importación, porque se aplica después de conciliar
     (`imports/personas.ts:81`).
   - Va en una tarea diaria **aparte** de la revisión de vencimientos, para que una falla no la marque FAILED (D-115), y
     borra en tandas.
   - `raw` pasa a opcional y cada batch suma `rawPurgedAt` (migración aditiva), así la purga queda explícita.
   - **Constancia:** la cantidad de filas purgadas queda en el registro de la tarea (`ScheduledRun`), sin datos y sin un
     evento de auditoría con autor. La tarea no tiene usuario, y crear un "usuario de sistema" no aporta.
6. **Bloqueo del login.**
   - **Propuesta:**
     - el intento se sigue reservando **antes** de verificar la contraseña. Si es correcta, se descuenta. Así 50 intentos
       en paralelo no se saltean el límite (bloqueante B1 de `seguridad`);
     - **5 fallidos por usuario y equipo** en 15 min, y **20 por usuario** desde cualquier equipo. Así un error en el
       mostrador no bloquea a la dueña en otro equipo;
     - **30 por IP;**
     - con la cuenta bloqueada, hasta la contraseña correcta da 429 hasta que pase la ventana;
     - un usuario que existe y uno que no responden exactamente igual: no se pueden adivinar los usuarios;
     - el bloqueo se audita una vez por ventana;
     - el cambio de contraseña conserva su límite actual.
   - **Dependencia de la prueba de Serve:** mientras `TRUST_PROXY_LOOPBACK` esté apagado, todas las conexiones llegan
     como `127.0.0.1`. En ese caso "por equipo" no distingue equipos y el límite por IP es global.
7. **Cerrar las sesiones de un usuario sin desactivarlo** (celular perdido; CP-SEG-07, H-SEG-08).
   - **Propuesta:** sí, una acción "Cerrar sesiones" en Usuarios, solo para Superadmin, con motivo y auditada.
   - Hoy pasa de costado: cualquier cambio del usuario revoca sus sesiones, sin estar documentado.
8. **Reiniciar la contraseña de otro usuario** (`08` §4.2; H-SEG-08; la vendedora que se olvida la contraseña). Hoy no
   existe y la única salida es tocar la base.
   - **Propuesta:** que entre en F3.8. Superadmin pone una contraseña temporal; el usuario tiene que cambiarla al entrar
     (`mustChangePassword`) y se cierran sus sesiones. Se audita, sin la contraseña.
   - **Agregado de Agus (26/11):** **Administración también puede reiniciar la contraseña de una Vendedora**, con las
     mismas reglas. No puede reiniciar la de otro Administrador ni la de un Superadmin.
     - **Por qué:** el único Superadmin es Agus; si él no está, la vendedora queda sin entrar.
     - **Matriz:** cambia la de `08` §4.2. Está anotado en D-140 para que lo lleve Mati. Lo revisa `seguridad` en el PR
       B.

## 4. Cambio propuesto (dos PR, en este orden)
### PR A · Sesión, bloqueo, accesos y cierre con la caja
- **Datos** (`datos-migraciones`), migración aditiva:
  - `Session.lastSeenAt`, obligatorio, con la fecha actual por defecto;
  - la tabla `AccessEvent`, con índices por fecha y por usuario.
- **API:**
  - **Sesión:**
    - Vence a los 30 min sin uso (contra `lastSeenAt`) o a las 12 h del login (contra `createdAt`), lo que pase primero.
      Siempre se recalcula en el servidor.
    - `lastSeenAt` se actualiza como máximo una vez por minuto y nunca pisa una revocación. Si esa escritura falla, el
      pedido sigue.
    - Al vencer responde 401 con `SESSION_IDLE` o `SESSION_EXPIRED`. La cookie dura 12 h.
    - Reloj inyectable para los tests.
  - **Bloqueo:** como en la decisión 6.
  - **`AccessEvent`:** el login correcto, el fallido, el bloqueo, la sesión vencida y la revocada. `auth.login` deja de
    escribirse en `AuditEvent`.
  - **403 auditados:** un hook `onResponse` registra todo 403, también los del dominio. Corre fuera de toda transacción,
    así un rollback no lo borra. Nunca cambia la respuesta y tiene un tope por usuario o IP por minuto.
  - **Cierre con la caja** (decisión 1):
    - las sesiones se revocan **dentro** de la operación idempotente del cierre: un cierre que falla no revoca, y un
      reintento con la misma clave devuelve el resultado guardado sin volver a revocar;
    - si se cierra la sesión de quien confirma, la respuesta borra la cookie.
  - **Purga diaria:** `AccessEvent` de más de 1 año y `Session` vencidas de más de 1 año, en tandas, en la tarea nueva
    de retención.
- **Web:** el login muestra por qué se cerró la sesión: "Tu sesión se cerró por inactividad" o "Cerraste la caja: tu
  sesión se cerró". Sin consultas periódicas que mantengan viva la sesión.
- **Tests y `verify`** (contra MySQL `verify-auth.mjs` y `verify-shared-shift.mjs`):
  - CP-SEG-02, 05 y 06 completos, con los casos que pidió `seguridad`: el 403 del dominio con rollback, 29 y 31 min,
    las 12 h con actividad, la carrera de 20 logins en paralelo, las respuestas iguales con un usuario inexistente, y
    el cierre con la vendedora, la dueña y el reintento;
  - la búsqueda del login y la contraseña ficticios en las filas de `AccessEvent`, para comprobar que no están.

### PR B · Usuarios, personas, purga de importaciones y docs
- **Usuarios:**
  - se quita `DELETE /admin/users` y el botón "Borrar", web y API juntas; se mantienen los controles de las bajas que ya
    existen;
  - "Cerrar sesiones" (decisión 7) y "Reiniciar contraseña" (decisión 8), con sus tests (CP-SEG-07):
    - Superadmin, para cualquier usuario;
    - Administración, solo para una Vendedora. Con el test de que un Administrador no puede con otro Administrador ni
      con un Superadmin, ni consigo mismo por esta vía;
  - se actualizan `auth.test.ts`, `user-store.test.ts`, `verify-abm.mjs` y `verify-abm-browser.mjs`.
- **Personas:** la auditoría sin valores (decisión 4), con un test que busca el nombre, el correo y el documento
  ficticios.
- **Purga de las filas crudas** (decisión 5): migración aditiva (`raw` opcional y `rawPurgedAt` en cada batch), tarea en tandas, y un test
  de que la reimportación sigue siendo idempotente.
- **Docs:**
  - D-24 a `08` §4.3;
  - el rótulo "F3.8" de UI-P7, P7 y C1, que ahí es la sugerencia de compra, de la tanda 2;
  - en D-136, el paso "9.1", que es el 10.1;
  - la fila F3.1 a F3.8 de `PLAN_IMPLEMENTACION.md`.

### Agregados al PR B (27/11/2026)
- **Temporizador de inactividad en la web** (Agus, 27/11). A los 30 min sin actividad, la web vuelve sola al ingreso y
  deja de mostrar los datos.
  - **Qué cuenta como actividad:** la última respuesta de la API que pasó por la sesión, igual que mide el servidor
    (`lastSeenAt`). Si se midiera el teclado o el mouse, la pantalla podría seguir abierta con la sesión ya vencida en el
    servidor.
  - El temporizador es local y **nunca llama al servidor**, así que no mantiene viva la sesión.
  - **Los reintentos pendientes se conservan.**
  - Es un componente con estado, así que va por el carril normal y con su test.
- **De `seguridad` en el PR A** (ciclos raros que terminan en un error 1213, sin datos a medias):
  - en `revokeSessionsOnCashClose`, bloquear primero los `User` afectados (`FOR SHARE`, ordenados por id);
  - no revocar en la segunda pasada del cierre las sesiones creadas después de la primera, o reintentar el cierre ante
    un 1213.
- **D-24 a `08` §4.3** queda en "Pendiente de llevar al diseño" de `dudas.md` para Mati, como D-140, en lugar de
  editar `docs/tp1/` en este PR.

### En el `review.md` final
- **Tabla de trazabilidad CP-SEG-01 a 20 → test o `verify` → estado** (cubierto, F3.1, tanda 2 o paso 4 de respaldo),
  para que CA-SEG-01 se pueda verificar.
- **Lista de salida para Agus** (fuera del código, D-018 y D-019):
  - prender o no `TRUST_PROXY_LOOPBACK` y `SEND_HSTS` según la prueba de Serve (10.1);
  - el control mensual del certificado de Serve;
  - las Access controls de Tailscale solo al 443;
  - la cuenta propia del servicio;
  - el disco cifrado y la lista de `08` §8 firmada (CA-SEG-04);
  - **borrar los archivos crudos de Loguisoft de la PC a los 90 días** (CA-SEG-08).
- **Condición:** los dos PR mergeados antes de la primera importación real (D-80).

## Prueba de Serve y merge del PR A (Agus, 26/11)
- **Antes del merge del PR A,** Agus hace la prueba de Serve (guía 10.1).
- **Si todavía no la hizo cuando el PR A esté listo,** se le avisa y se mergea igual:
  - con `TRUST_PROXY_LOOPBACK` apagado;
  - con la limitación anotada: el bloqueo "por equipo" no distingue equipos y el límite por IP es global.

## 5. Fuera de F3.8
- **En F3.1:** la anonimización (CP-SEG-12 y 13) y la ficha básica creada por la vendedora (D-24).
- **Tanda 2:** las exportaciones (CP-SEG-14 y 15), las etiquetas (CP-SEG-09 a 11) y el PIN.
- **Paso 4, respaldo:** CP-SEG-19 a 22.

## 6. Riesgos y reversión
- **El PR A toca el cierre de caja (dinero):** pasa por `seguridad` y por `verify-shared-shift`.
- **Las migraciones son aditivas.** Antes del primer dato real, revertirlas no pierde nada. Después, borrar `AccessEvent`
  perdería la auditoría de accesos de 1 año (H-SEG-04): la reversión pasaría a ser "dejar la tabla y revertir el
  código".

## 7. Verificación y despliegue
- **En cada PR,** la verificación completa del carril normal:
  - typecheck, tests y build;
  - todos los `verify-*`;
  - el navegador para el login vencido, el cierre de caja y Usuarios.
- **Revisan `revisor` y `seguridad`.**
- **Despliegue:** no hay por PR, todo entra en la primera instalación. La migración va antes que el código.
