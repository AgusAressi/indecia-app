# Respaldo · aviso leve y colores · review

> Cambio chico · 02/12/2026 · Rama `tp2/respaldo-aviso-leve` · D-147. El plan está en `plan.md`.

## Qué cambió
- **`06` v1.12, §4.9:** `problem` nuevo, `PARTIAL_OK`, con la prioridad más baja.
  - **Cuándo:** el último `OK` llegó entero a Drive (`uploaded: true`) y su `errorCode` es `LOCAL_COPY_FAILED` o
    `RETENTION_FAILED`.
  - **Colores:** rojo para los graves; amarillo para `NOT_UPLOADED` y `PARTIAL_OK`.
- **`apps/api/src/backup-status.ts`:** la regla.
- **`apps/web/src/features/tasks/backup.ts`:**
  - el texto de Agus;
  - el título "El respaldo se hizo, con un detalle pendiente";
  - tono `danger` para NEVER, STUCK, FAILED, STALE y SMALL, y `warning` para los leves.

  El aviso sigue con `blocking={false}`, así que el rojo no bloquea la pantalla.
- **Tests:**
  - **API:** cuándo da `PARTIAL_OK`. Con `uploaded` en `false` manda `NOT_UPLOADED`, y con `null` no avisa. Solo
    cuenta el último OK, y SMALL y FAILED le ganan.
  - **Web:** el texto y el tono de cada aviso. "Drive" se permite solo en `PARTIAL_OK`.
- **Docs:** D-147 en `dudas.md`, y la guía (`operacion/respaldo.md`) con qué mirar en el log ante el aviso amarillo.

## Respaldo "bueno" = llegó a Drive (Agus, al aprobar el PR)
- **Antes:** el aviso rojo "más de un día sin un respaldo bueno" (`STALE`) contaba **cualquier** `OK`, incluido uno que
  solo hizo la copia local.
- **Ahora:** cuenta solo un `OK` con `uploaded: true`. La respuesta suma `lastGood`, y los textos "el último respaldo
  bueno es del…" (falló, trabado, más de un día) usan esa fecha. "Salió muy chico" y "no llegó a la nube" siguen
  hablando del último `OK`.
- **Si la ventana de 10 filas no trae ninguno bueno,** se busca aparte el último `OK` con `detail.uploaded = true`
  (filtro JSON de Prisma, probado contra el MySQL de prueba).
- **Efecto:** con el respaldo a las 23:00, el último bueno es el de ayer a las 23:00. Si esta noche solo queda la copia
  local, el aviso es amarillo hasta la 01:00 (26 h después del último bueno) y **después rojo**, todo el día de atención,
  hasta que un respaldo llegue a Drive. O sea: un solo día sin Drive ya da rojo al día siguiente. El amarillo de "no
  llegó a la nube" casi no se va a ver en horario de atención.
- **Límite:** `uploaded` es `true` solo si subió todo (diaria y, si tocaba, mensual o anual). Si la diaria llegó y falló
  la mensual, ese día tampoco cuenta como bueno, y al día siguiente sale el rojo "Hace más de un día que no hay un
  respaldo bueno", aunque la diaria esté en Drive. La mensual se reintenta esa noche. Pregunta abierta para Agus: si
  "bueno" debería ser "la diaria llegó a Drive" (pide un campo nuevo en `detail`, cambio de script y de `06`).

## Desvío
- **El título lo puse yo:** D-147 fija el texto, no el título. Si Agus prefiere otro, es un cambio de una línea.

## Verificación (Node 24)
- `npm run typecheck` y `npm run build`: pasan.
- `npm test`: ver la descripción del PR.
- **Navegador**, con la base desechable y filas de respaldo ficticias, como la dueña: el aviso amarillo `PARTIAL_OK` y
  el rojo de una falla.
- **Los `verify-*` no hacen falta:** no cambia nada de lo que prueban.

## Revisión
- **`revisor`:** sin bloqueantes. Confirmó que la regla coincide con lo que anota `respaldo-lib.mjs` en los tres casos:
  - falla la copia local;
  - falla el borrado de las copias locales viejas;
  - falla la retención de Drive.

  Aplicado:
  - en la guía, `LOCAL_COPY_FAILED` cubre también el borrado de las copias locales viejas;
  - "Drive" se permite solo en `PARTIAL_OK`;
  - ancho del renglón en `06`.
- **Nota:** en una corrida completa de `npm test` con la máquina cargada (corrían en paralelo las pruebas de
  `verify-auth`), falló una vez el test de punta a punta de `restaurar.test.mjs`. Solo, pasa 19 de 19. Se sigue en la
  investigación de las intermitencias.
