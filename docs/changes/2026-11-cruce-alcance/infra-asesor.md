# Puesta en marcha en el local: infraestructura, respaldo y acceso (`asesor-infra`)

> **Borrador, sin subir (12/11/2026).** Informe del agente `asesor-infra` para el cruce de alcance (`cruce.md`). Solo
> explica y propone: nada lo ejecuta un agente (D-018, D-019).
> Es una **primera instalación**: en la PC del local no hay nada funcionando. Corte el 30/11 y uso en el local el 01/12.

## 0. Dos huecos del repo
1. **Hoy no hay forma de servir la app en producción.**
   - En desarrollo, Vite (puerto 5173) le pasa `/api/...` a la API y le saca el prefijo (`vite.config.ts`). La API
     (puerto 3001) no sirve la web compilada y sus rutas no llevan `/api`.
   - `06` §2 pide "API y frontend compilado servidos desde el mismo proceso", y eso no está programado.
   - **Recomendado:** que la API sirva `apps/web/dist` y acepte el prefijo `/api`, con una dependencia del estilo
     `@fastify/static` (hay que aprobarla y fijar la versión), revisada por `revisor` y `seguridad`.
   - **La otra opción,** resolverlo con rutas de Tailscale Serve, se aparta de "un solo proceso", y no está
     confirmado cómo maneja Serve el prefijo.
2. **No existe el programador del respaldo dentro de Node** (`06` §2.2, tabla `EJECUCION_PROGRAMADA`, H-SEG-02).
   Hay que decidir si se hace así o con una tarea programada de Windows.

**Lo que ya sirve:**
- `GET /health` y `GET /ready` (este último consulta la base);
- las cookies seguras con `NODE_ENV=production` y HTTPS;
- la fecha comercial fija en `America/Argentina/Cordoba`.

## 1. OPS-04 · Instalación repetible, migraciones controladas y control de salud
**(a) Lo que prepara un agente en el repo:**
- servir la web desde la API;
- la sección "producción" de `.env.example`, sin valores: `NODE_ENV=production`, `HOST=127.0.0.1`,
  `PUBLIC_ORIGIN=https://<pc>.<tailnet>.ts.net`, `DATABASE_URL` con un usuario propio, `TICKET_EMAIL_ENABLED=false`;
- el script de instalación y actualización. Corta ante cualquier error y hace, en orden:
  - muestra el commit;
  - `npm ci`, `db:generate` y `migrate status`;
  - recuerda el respaldo;
  - `migrate deploy` y build;
  - reinicia el servicio;
  - espera a que `/ready` responda;
- la configuración del servicio de Windows (WinSW o NSSM): arranque automático, reinicio ante caída, cuenta sin
  privilegios y registro con rotación;
- el borrador de puesta en marcha reescrito como "primera instalación", con `auth:bootstrap` y un usuario por persona;
- el script de verificación de salud.

**(b) Lo que hace Agus en la PC del local:**
- Windows actualizado, con horas activas;
- energía sin suspensión;
- la cuenta de Windows sin privilegios;
- Node 24 (`>=24.19.0 <25`) y Git, o un zip del commit;
- MySQL 8.4 como servicio nativo, escuchando solo en 127.0.0.1, con el usuario de la app y el de respaldo;
- el código, el `.env` y el script;
- el servicio, y un reinicio para comprobar que el sistema abre desde otro equipo sin iniciar sesión;
- `auth:bootstrap` y los usuarios.

**Horas:** (a) 10–18 · (b) 5–9.
**Lo que puede estirar el tiempo:**
- las pruebas de servir la web y la revisión de `seguridad`;
- una PC lenta;
- el instalador de MySQL;
- `argon2` sin binario precompilado.

**Decisiones:**
- **D-OPS-1:** qué PC, qué edición de Windows y si tiene TPM, memoria y disco;
- **D-OPS-2:** el envoltorio del servicio (se recomienda WinSW o NSSM, verificándolos antes);
- **D-OPS-3:** MySQL nativo o Docker (se recomienda nativo);
- **D-OPS-4:** si la PC queda prendida de noche;
- **D-OPS-5:** `git clone` con clave de solo lectura o un zip.

## 2. Respaldo D-023 (OPS-05 y OPS-06)
**Cifrado asimétrico:** la PC tiene solo la clave pública. La privada queda en el gestor de contraseñas de Agus y en
el sobre de la dueña (`08` §7.3). Con 7-Zip y contraseña, la contraseña quedaría guardada en la PC.

**(a) Lo que prepara un agente en el repo:**
- **Script de respaldo.** Hace, en orden:
  - `mysqldump --single-transaction`;
  - controla `-- Dump completed`;
  - cifra el archivo;
  - lo guarda en la carpeta local y en la de Drive, un archivo por día;
  - borra el archivo sin cifrar;
  - deja un renglón en el registro;
  - termina con error si algo falló.

  No guarda contraseñas: usa un archivo de opciones de MySQL que crea Agus.
- El procedimiento de restauración de una página.
- Las consultas de verificación de CP-SEG-21.
- La planilla del registro de mantenimiento.
- Si se elige el diseño de `06` §2.2: el programador dentro de Node, más una alerta en el inicio cuando falle.

**(b) Lo que hace Agus:**
- crear la cuenta de Google solo para el respaldo;
- generar el par de claves en su PC (la privada, en el gestor y en el sobre);
- instalar la sincronización con Drive y la herramienta de cifrado;
- programar el respaldo;
- **CP-SEG-22:** borrar un respaldo y comprobar que se recupera;
- **CP-SEG-21:** el simulacro cronometrado en otra PC, en menos de 4 h.

**Horas:**

| | Agente | Agus |
|---|---|---|
| Con tarea de Windows | 5–9 | 6–10 (el simulacro, 2–4) |
| Si es en Node | +8–16 | — |

**Decisiones:**
- **D-BK-1:** age (recomendado), GnuPG o 7-Zip;
- **D-BK-2:** Drive para escritorio o rclone;
- **D-BK-3:** en Node como está diseñado o con tarea de Windows. Lo segundo contradice H-SEG-02;
- **D-BK-4:** la hora (20:30 de lunes a viernes, 13:30 los sábados);
- **D-BK-5:** qué PC se usa para el simulacro.

No está verificado cuánto tiempo y cuántas versiones guarda Drive: por eso CP-SEG-22 se hace de verdad.

## 3. Tailscale D-019
**Conceptos:**
- **tailnet:** la red privada de la cuenta del local;
- **MagicDNS:** el nombre `ts.net`;
- **vencimiento de la clave:** conviene desactivarlo en el servidor;
- **modo desatendido:** para que Tailscale ande sin sesión iniciada;
- **política de acceso:** que los equipos lleguen solo al 443 del servidor.

**(a) Lo que prepara un agente en el repo:**
- la guía paso a paso;
- el borrador de la política de acceso;
- la lista de CP-SEG-24;
- cómo queda `PUBLIC_ORIGIN`.

**(b) Lo que hace Agus:**
- crear la cuenta y elegir el plan;
- en el servidor: Tailscale en modo desatendido y sin vencimiento de la clave;
- Serve hacia `127.0.0.1:3001`, con HTTPS y **Funnel apagado**;
- instalar en el mostrador y en los celulares, con la dueña y la vendedora;
- pegar la política;
- cargar `PUBLIC_ORIGIN`;
- **CP-SEG-24:** probar con datos móviles y sin Tailscale.

**Horas:** (a) 2–4 · (b) 3–6.

**Decisiones:**
- **D-TS-1:** el plan. D-019 presupuesta Standard, USD 8 por usuario, USD 24 con 3 usuarios. Que el plan gratis no
  sirva para uso comercial no está confirmado textualmente: releer los precios al contratar;
- **D-TS-2:** con qué cuenta se crea y quién la administra;
- **D-TS-3:** cuántos usuarios;
- **D-TS-4:** si el certificado HTTPS de Serve se renueva solo (supuesto S-ARQ-02, sin confirmar).

## 4. Endurecimiento de la PC (`08` §8)
**(a) Lo que prepara un agente en el repo:**
- la lista de verificación para firmar (CA-SEG-04);
- la lista de la revisión mensual;
- una nota sobre BitLocker y el cifrado de dispositivo de Windows Home.

**(b) Lo que hace Agus:**
- cifrar el disco (BitLocker en Pro; en Home, el cifrado de dispositivo, que pide TPM, Secure Boot y WinRE), con la
  clave de recuperación en dos lugares;
- uso exclusivo de la PC;
- cuentas sin privilegios;
- MySQL solo local;
- router sin puertos redirigidos y sin UPnP;
- firewall activo;
- actualizaciones fuera del horario;
- decidir la UPS.

**Horas:** (a) 1–2 · (b) 3–5.

**Decisiones:**
- **D-HW-1:** **si hay dos PC.** Usar una sola para servidor y mostrador contradice `08` §8;
- **D-HW-2:** la UPS;
- **D-HW-3:** una PC Home que no se puede cifrar. Dejar el disco sin cifrar contradice CA-SEG-04.

## 5. QA-04 y GO-01 (parte de instalación)
**(a) Lo que prepara un agente en el repo:**
- el manual de una página: cómo entrar, qué hacer si no anda y cuándo pasar al papel (D-024);
- el guion del ensayo de corte: instalación limpia, importación de prueba, controles, respaldo y restauración, y la
  limpieza;
- el guion del día del corte;
- el criterio de "no salimos".

**(b) Lo que hace Agus:**
- los accesos directos;
- la capacitación;
- el ensayo de corte completo;
- la limpieza;
- la aprobación de la dueña.

**Horas:** (a) 3–5 · (b) 4–8.

**Decisiones:**
- **D-GO-1:** una base de ensayo aparte (recomendado);
- **D-GO-2:** si Loguisoft sigue contratado en diciembre como plan B.

## 6. Totales
| Ítem | Agente | Agus en el local |
|---|---|---|
| OPS-04 | 10–18 | 5–9 |
| Respaldo, con tarea de Windows | 5–9 | 6–10 |
| Respaldo, si es en Node | +8–16 | — |
| Tailscale | 2–4 | 3–6 |
| Endurecimiento | 1–2 | 3–5 |
| QA-04 y GO-01 | 3–5 | 4–8 |
| **Total** | **21–38** (29–54 con el respaldo en Node) | **21–38** |

## 7. Hitos
| Fecha | Hito |
|---|---|
| Jue 12 – Vie 13 | H0: decisiones y datos de la PC; pedir el acceso al router |
| Vie 13 – Mié 18 | Preparación en el repo |
| Sáb 14 – Lun 16 | H1: PC lista (Windows, energía, cifrado, cuentas, Node, MySQL, Tailscale, router) |
| Mié 18 | H2: primera instalación con datos ficticios, HTTPS desde el mostrador y el celular, CP-SEG-24 |
| Vie 20 | H3: primer respaldo automático en Drive y CP-SEG-22 (confirmar si el 20/11 es feriado) |
| Lun 23 | H4: restauración de prueba cronometrada (CP-SEG-21) |
| Mar 24 – Jue 26 | H5: ensayo de corte, manual explicado y lista de `08` §8 firmada |
| Vie 27 | H6: congelamiento, se borra la base de ensayo y se decide si se sale |
| Sáb 28 – Dom 29 | Margen |
| Lun 30 | Corte: respaldo, importación real, controles y primer respaldo con datos reales |

## 8. Lo indispensable para el 01/12 y lo que se puede mover
**Indispensable:**
- servicio con la web servida, HTTPS por Serve y Funnel apagado;
- MySQL solo local, router sin puertos y disco cifrado;
- respaldo diario cifrado en Drive, con la clave en dos lugares;
- CP-SEG-22;
- restauración en otra PC en menos de 4 h;
- un usuario por persona, con la contraseña inicial cambiada;
- el manual con el pase a papel.

**Se puede mover sin contradecir D-023 ni `08` §12:**
- el borrado automático de copias viejas;
- la copia 2 en disco local (es un apartamiento menor de `08` §7.2; registrarlo);
- la UPS;
- el respaldo cada hora con el registro binario (igual hay que dejar el registro binario activado);
- la primera revisión mensual.

**Moverlo contradice algo ya decidido** (lo decide Agus):
- salir sin la restauración de prueba (D-023, CA-SEG-02);
- el disco sin cifrar (CA-SEG-04);
- la PC servidor usada también como mostrador (`08` §8);
- el respaldo con tarea de Windows en lugar de Node (`06` §2.2, H-SEG-02). Hay una variante intermedia, temporal y
  registrada;
- postergar la política de acceso de Tailscale (lleva unos 30 minutos: mejor no moverla);
- salir sin el aviso de respaldo fallido (F-08). Si se posterga, Agus revisa el respaldo todos los días.

## 9. Riesgos de cronograma
1. Se pisa con el desarrollo de las Fases 2 y 3: el ensayo necesita la tanda 1 terminada.
2. La PC resulta inadecuada (Home sin TPM, poca memoria, disco viejo).
3. Hay una sola PC en el local.
4. Servir la web desde la API es código nuevo que pasa por revisión y frena H2.
5. La restauración de prueba falla la primera vez: por eso H4 está el 23/11.
6. Dependencias de terceros: el pago en dólares de Tailscale, el acceso al router y la disponibilidad de la dueña y la
   vendedora.
7. Una sola persona hace todo (R-SEG-03).
8. Feriados de noviembre, sin confirmar.
9. No hay versión anterior a la que volver: si falla algo grave, queda el papel (D-024) o Loguisoft (D-GO-2).

**Datos que hacen falta de Agus:**
- la edición y versión de Windows de la PC, si tiene TPM, y su memoria y disco;
- cuántas PC hay en el local;
- si la PC queda prendida de noche;
- si tiene acceso al router;
- con qué cuenta se crearía Tailscale.
