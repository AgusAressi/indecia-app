# F3.8 · PR B: usuarios, personas, purga de importaciones, temporizador y docs · review

> Carril normal · 27/11/2026 · Rama `tp2/f3-8-seguridad-b` · Plan: `plan.md` (aprobado el 26/11, agregados del 27/11)
> · Lo hicieron `datos-migraciones` (migración), `backend` (API, tests y `verify`), `frontend` (web) y la sesión
> principal (docs, textos y navegador) · Sigue a `review-pr-a.md` (#69)

## Qué cambió
**Datos** (migración aditiva `202611270001_f3_8_import_raw_purge`)
- `PersonImportRow.raw` y `ProductImportRow.raw` pasan a admitir NULL.
- Los dos batch suman `rawPurgedAt`.

**API**
- **Sin `DELETE /admin/users`.** Los usuarios se desactivan (D-24). Las bajas viejas siguen sin poder entrar ni
  editarse.
- **"Cerrar sesiones"** (`POST /admin/users/:id/sessions/revoke`, decisión 7, CP-SEG-07):
  - solo Superadmin y nunca sobre su propia cuenta;
  - no desactiva;
  - pide motivo y queda auditado (`user.sessions.revoked` y un `SESSION_REVOKED`/`ADMIN` por sesión).
- **"Reiniciar contraseña"** (`POST /admin/users/:id/password-reset`, decisión 8 y D-140):
  - Superadmin con cualquier usuario; Administración, con el permiso nuevo `users.reset_seller_password`, solo con una
    Vendedora;
  - nunca sobre la propia cuenta;
  - lo decide el servidor con el rol vigente en la base;
  - en una transacción: contraseña temporal, cambio obligatorio al entrar y cierre de sus sesiones;
  - la auditoría (`user.password.reset`) no guarda la contraseña ni el hash.
- **No se puede ascender una cuenta con una contraseña temporal pendiente** (`TEMPORARY_PASSWORD_PENDING`, `seguridad`
  M-1). Si no, quien la reinició como Administración se quedaría con la contraseña de una cuenta Administrador o
  Superadmin.
- **`GET /admin/users/sellers`:** las vendedoras que no están dadas de baja, para Administración.
- **Auditoría de personas sin valores** (decisión 4, D-20):
  - `person.created` guarda solo si es cliente o proveedor;
  - `person.contacts.updated` guarda qué campos cambiaron y esos indicadores, nunca los valores.
- **Purga de las filas crudas de importación** (decisión 5, CA-SEG-08):
  - en la tarea `RETENTION_PURGE`, a los 90 días de aplicada la importación;
  - en tandas y retomando si se corta;
  - no toca el informe ni las referencias, y la reimportación sigue igual.
- **Cierre de caja** (de `seguridad`, PR A):
  - bloquea primero los `User` afectados, en orden;
  - la segunda pasada no revoca las sesiones creadas en el medio ni bloquea usuarios nuevos.

**Web**
- **Temporizador de inactividad** (Agus, 27/11):
  - la web vuelve sola al ingreso y deja de mostrar los datos a los **28 min 45 s** sin respuestas correctas de la
    API. Así sale antes que el servidor, que cuenta 30 min desde un `lastSeenAt` que puede ser hasta 1 min anterior;
  - nunca llama al servidor;
  - conserva los reintentos pendientes.
- **Usuarios y accesos:**
  - **Superadmin:** un menú "…" por fila con "Editar acceso", "Reiniciar contraseña" y "Cerrar sesiones". No hay
    "Borrar".
  - **Administración:** un modo restringido, con solo las vendedoras y solo "Reiniciar contraseña".
  - **Vendedora:** no tiene la pantalla.
- **Textos** para los códigos de error nuevos de Usuarios.
- **La contraseña temporal** no se ofrece para guardar en el navegador (`autoComplete="off"`).

**Docs**
- **`dudas.md`:**
  - D-26 decidida y hecha;
  - D-136: el paso es el 10.1;
  - D-24 y D-140 en "Pendiente de llevar al diseño", para Mati.
- **Rótulos:** el "F3.8" de UI-P7, P7 y C1 era la sugerencia de compra y pasa a "tanda 2".
- **`PLAN_IMPLEMENTACION.md`:** el párrafo que estaba pegado en la fila de F3 pasa a texto aparte.

## Trazabilidad CP-SEG-01 a 20 (CA-SEG-01)
| Caso | Qué prueba | Dónde | Estado |
|---|---|---|---|
| 01 | La vendedora no recibe costos | `write-offs.test.ts`, `receipts-seller.test.ts`, `products.test.ts`, `verify-procurement` | Cubierto |
| 02 | 403 de la vendedora, auditado | `auth.test.ts`, `verify-auth`, `verify-shared-shift` (PR A) | Cubierto. El panel y la exportación son de la tanda 2 |
| 03 | 403 en acciones sensibles de la vendedora | `verify-abm`, `verify-shared-shift`, `verify-auth`, `auth.test.ts` | Cubierto en lo que existe. Las promociones y la red local son de la tanda 2 o la prioridad 2 |
| 04 | Pedido por WhatsApp sin costos | — | Tanda 2 (D-11) |
| 05 | 30 min de inactividad y cierre con la caja | `auth.test.ts`, `verify-shared-shift`, `verify-cash-commerce` (navegador) (PR A); `idle.test.ts` (PR B) | Cubierto |
| 06 | 5 intentos y bloqueo auditado | `auth.test.ts`, `verify-auth`, con las carreras desde una y desde varias IP (PR A) | Cubierto |
| 07 | Superadmin revoca sesiones → 401 | `auth.test.ts`, `verify-abm-browser` (PR B) | Cubierto |
| 08 | El servidor usa su propio cálculo o responde 409 | `commerce.test.ts`, `quote-changes.test.ts`, `verify-cash-commerce` | Cubierto |
| 09 a 11 | Etiquetas y consentimiento | — | F3.2 o tanda 2 (D-027, D-84) |
| 12 y 13 | Anonimización | — | F3.1 |
| 14 y 15 | Exportaciones | — | Tanda 2 |
| 16 | Corte de luz a mitad de la venta | Transacciones con reversión (`verify-procurement`), sin prueba de matar el proceso | Parcial: queda para el ensayo de corte (GO-01) |
| 17 | Idempotencia | `verify-cash-commerce`, `verify-shared-shift` | Cubierto |
| 18 | Importación de Payway | — | Tanda 2 |
| 19 y 20 | Respaldo al arrancar y aviso de falla | — | Paso 4, respaldo cifrado (D-69) |

## Lista de salida (antes de instalar o del primer dato real)
- [ ] **Prueba de Serve 10.1 antes de instalar,** para decidir `TRUST_PROXY_LOOPBACK` y `SEND_HSTS` en el `.env`.
  Mientras `TRUST_PROXY_LOOPBACK` esté apagado, el bloqueo "por equipo" no distingue equipos y el límite por IP es para
  todos juntos.
- [ ] Control mensual del certificado de Serve (S-ARQ-02).
- [ ] Access controls de Tailscale solo al 443 (`08` §8). Acota también el bloqueo a propósito de una cuenta.
- [ ] Cuenta propia del servicio (guía 9.5), disco cifrado y la lista de `08` §8 firmada (CA-SEG-04).
- [ ] **Borrar los archivos crudos de Loguisoft de la PC a los 90 días** de conciliar (CA-SEG-08; la base ya se purga
  sola).
- [ ] Respaldo cifrado y restauración probados (paso 4; CP-SEG-19 a 22).
- [ ] Antes de llevar D-140 a `08` §4.2, dejar escrito el riesgo aceptado: quien reinicia una contraseña la conoce y
  puede entrar como esa vendedora antes que ella. Lo cubre la auditoría, con el autor del reinicio y el cambio hecho
  por la propia cuenta.

## Verificación (Node 24, con el código final)
- `npm run typecheck`: pasa.
- `npm test`: API 210 pasan y 8 omitidos; web 182 de 182.
- `npm run build`: pasa.
- **Contra el MySQL de prueba,** cada base reseteada: `verify-auth`, `verify-cash-commerce`, `verify-shared-shift`,
  `verify-abm` y `verify-procurement`. Pasan. `verify-auth` suma:
  - 12 rondas del reinicio de Administración y el ascenso de Superadmin en paralelo, con los dos órdenes vistos. Nunca
    queda un Administrador con una contraseña temporal puesta por Administración;
  - la reimportación sobre un batch purgado.
  - **Nota:** en una corrida intermedia, `verify-shared-shift` dio una vez un 503 en sus 20 cotizaciones en paralelo,
    que ya existían antes (el pool de conexiones, P2028), y pasó al repetirlo. En la corrida final pasó a la primera.
- **Navegador:** `verify-abm-browser` pasa con el código final: crear, editar, desactivar y reactivar, "Cerrar
  sesiones", "Reiniciar contraseña" y desactivar, sin borrar.
  - Con `playwright-core` **1.65.1** temporal, ya borrado, y el Chrome instalado con perfil temporal, solo contra
    `127.0.0.1`.
- **Capturas** (`capturas-pr-b/`), con datos ficticios: Usuarios con Superadmin (menú y "Cerrar sesiones"), con la
  dueña (modo restringido y "Reiniciar contraseña") y con la vendedora (sin la pantalla), en escritorio y en el celular.
  Para Superadmin se creó un usuario ficticio `super_demo` en la base de prueba de la pantalla.

## Revisión
- **`seguridad`: sin bloqueantes.**
  - **Sobre el agregado de la decisión 8: cumple lo pedido.** El servidor decide con el rol vigente y no se puede
    escalar por la vía del rol. La contraseña no queda en ningún lado y las sesiones se cierran en la misma
    transacción.
  - **Mejoras aplicadas:**
    - M-1: no se asciende con una contraseña temporal pendiente;
    - M-2: el orden de bloqueo de quien lo pide y del destino;
    - M-3: la segunda pasada del cierre;
    - M-4: la purga confirma cada tanda;
    - el `autoComplete` de la contraseña temporal.
  - **Segunda pasada: un bloqueante nuevo (B-1 y B-1b), corregido.** El reordenamiento de M-2 dejaba leer el rol del
    destino desde una foto vieja de la base (REPEATABLE READ). Así, Administración podía reiniciar una cuenta que un
    Superadmin acababa de ascender. Ahora los dos bloqueos van antes de cualquier lectura común, también en
    `updateUser`.
  - **Tercera pasada: sin bloqueantes.** El ciclo que queda (Administración que intenta reiniciar a un Superadmin
    mientras este la edita, o dos Superadmin entre sí) termina en un 1213 que revierte todo. Es un riesgo aceptado.
  - **Opcional, no hecho:** que `applyPrepared*` controle también el checksum aprobado. Choca con la prueba de
    reimportación de `verify-auth`, y ningún camino de producción lo llama sin validar.
- **`revisor`: 2 bloqueantes, corregidos.**
  - **B1:** la web podía salir hasta unos 75 s **después** que el servidor. Ahora corta a los 28 min 45 s, con un test
    del peor caso.
  - **B2:** faltaba este `review-pr-b.md`, con la trazabilidad y la lista de salida.
  - **Mejoras aplicadas:**
    - la prueba real de que reimportar después de la purga no cambia nada;
    - el test del orden de bloqueos del cierre;
    - CSRF en las rutas de administración;
    - Administración no puede averiguar qué ids existen;
    - "sobre la propia cuenta" responde 409 en las dos rutas;
    - la auditoría de personas suma los indicadores;
    - el nombre de un test y las referencias a D-20.

## Para Agus
- **P1 del `revisor`, resuelta por Agus (27/11):** `08` RT-14 decía "sacar Usuarios del rol A". Administración
  sigue con la pantalla en modo restringido (solo vendedoras, solo "Reiniciar contraseña"), pero en el menú y en el
  título se llama **"Contraseñas de vendedoras"**. Superadmin sigue viendo "Usuarios y accesos". Queda en D-140, y
  Mati actualiza RT-14: "Administración no administra usuarios; solo reinicia la contraseña de una vendedora desde
  'Contraseñas de vendedoras'". Las capturas de Administración se rehicieron con el nombre nuevo.
- **D-26:** una sesión que se abre justo mientras se confirma el cierre, en los milisegundos entre la primera y la
  segunda pasada, queda abierta. Así no hay deadlock (`seguridad`). Quedó aclarado en D-26.

## Anotado
- **Con dos pestañas abiertas,** la que no se usa vuelve sola al ingreso antes que la otra. Si la otra mantuvo viva la
  sesión, al recargar vuelve a entrar sin pedir la contraseña.
- **Reiniciar la contraseña no libera el bloqueo del login:** si la vendedora quedó bloqueada por intentos, espera los
  15 min.
- **En la captura del celular de Superadmin,** el usuario "duena_demo" se corta en dos renglones.
