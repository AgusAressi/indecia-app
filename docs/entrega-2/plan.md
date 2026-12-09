# Entrega 2 del curso · plan

> 03/12/2026 · Prioridad de la Entrega 2 (Agus y Mati, en conjunto). QA-PROC y el PR B de F3.7 quedan en pausa hasta
> que estén terminadas la demo y la función con IA (ver "Pendientes", cambiado el 04/12). Cada paso tiene un plan corto y el ok de Agus antes de crear algo con costo o de publicar.
>
> **Cambio de fecha (Agus, 04/12):** la Entrega 2 cierra el **martes 22/12/2026 a las 23:59** y se entrega el
> **21/12**. Las fechas de la tabla eran objetivos para el 08/12.

| Paso | Qué | Fecha | Estado |
|---|---|---|---|
| 1 | Repo público `indecia-app` con el historial reescrito, sin datos reales | 03/12 | **Publicado el 04/12:** `main` en `fa75fe0`, con la regla de `main` activa (ver el informe). Se sincroniza hasta la entrega (21/12) |
| 2 | Demo pública con datos ficticios, desplegada desde el repo público | 04/12 | Falta el plan (plataforma y costo, con el ok de Agus) |
| 3 | Promoción sugerida con IA para lotes que vencen pronto (RF-VTO-07) | 04/12 | Falta el plan corto; pasa por `seguridad` |
| 4 | Evidencia en `docs/entrega-2/evidencia/` (capturas y logs de la demo) | 05/12 | Pendiente |

## Paso 1 · repo público con el historial reescrito (D-150)

**Aprobado por Agus el 03/12/2026, con las tres recomendaciones.**
- Nombre: `indecia-app`.
- Se publica **solo `main`**: los mismos commits, en el mismo orden y con sus fechas de autor y de commit.
  - Las demás ramas no se publican.
  - Los PRs y sus descripciones no viajan. Los mensajes "Merge pull request #N" quedan como texto, y en el repo
    público esos números no llevan a nada. La sección "Cómo se desarrolló" del README apunta a los `plan.md` y
    `review.md`.
- **Qué cambia la reescritura** (`scripts/publicar/`, con `git filter-branch`, que viene con git):
  1. Se sacan de todo el historial las carpetas `capturas*` de `docs/changes/`. Las primeras se sacaron contra la base
     local con la importación real, y revisarlas una por una sería mirar datos reales.
  2. En los cinco archivos que corrigió `65e0c2e` (D-31: cifras reales del histórico de Loguisoft y el correo del
     negocio), cada línea vieja se reemplaza por la nueva de ese commit, en todas las versiones anteriores.
  3. Los autores y committers que no son `noreply` pasan a "Agustin Aressi" con su dirección `noreply` de GitHub.
     Los merges hechos por GitHub (`noreply@github.com`) quedan como están.
- **Los valores reales nunca se escriben en ningún archivo del repo.** `preparar_mapa.py` los toma del historial
  privado mientras corre (el diff de `65e0c2e` y los autores) y los guarda en un JSON temporal fuera del repo.
- **Control** (`control.py`), sobre cada versión de cada archivo y sobre los mensajes y autores:
  - secretos;
  - los valores que quitó `65e0c2e` y los correos de autor;
  - correos que no sean de dominios de ejemplo;
  - CUIT, con su dígito verificador;
  - DNI y teléfonos;
  - nombres de personas fuera de tests, scripts, semillas y muestras.

  Todo sale enmascarado. El informe está en [`informe-historial.md`](informe-historial.md).
- **Después del ok de Agus sobre el informe:** se crea `indecia-app` **privado** y se sube `main`. Agus lo mira, y
  solo con otro ok se hace público.

### Sincronización hasta la entrega (21/12)
El repo privado sigue siendo donde se trabaja. Al público pasa lo que ya está mergeado en `main`, con
`bash scripts/publicar/sincronizar.sh <carpeta> [--subir]`. `<carpeta>` va fuera de cualquier repo y de OneDrive: el
script lo controla. Hace esto, y cualquier paso que falle corta con `FRENAR` y no sube nada:
1. **Reescribe `main` completa desde cero** (`reescribir.sh`). Es determinista: la misma entrada da los mismos
   hashes, y se comprobó con dos corridas sobre la misma `main`. Los valores reales salen de `mapa.json` y del archivo
   local de nombres; el control usa una clave local (`~/.indecia-publicar/clave-control`) para comparar hallazgos sin
   escribir sus valores. Si aparece un correo de autor que no estaba hasta
   `2e33c8e` (por ejemplo, de Mati), frena en lugar de ponerlo a nombre de Agus.
2. **Continuidad:** lo publicado tiene que ser ancestro de la `main` reescrita (`git merge-base --is-ancestor`). Si
   no lo es, subirlo pediría un `push --force`: **se frena y se le avisa a Agus.**
3. **Control con diferencia:** corre `control.py` y lo compara con `docs/entrega-2/control-aprobado.json`, que es el
   control aprobado y está enmascarado. Frena ante cualquier hallazgo, nombre, autor o **binario nuevo**. Un binario
   se compara por su hash, así que toda imagen nueva frena, también las de la evidencia (paso 4). Para aprobar
   algo nuevo, Agus lo mira y se actualiza `control-aprobado.json` en un PR.
4. **Push común**, solo con `--subir`: avance rápido, nunca `-f` ni `+`. Para la segunda ronda del 04/12, ver
   "Lo que sigue" en el informe.
5. **Al terminar**, se borran el clon privado y `mapa.json`, que tiene los valores reales.

**En el repo público:** una regla (ruleset) sobre `main` que bloquee el force push y el borrado, para que no dependa
solo del script. GitHub no permite rulesets en un repo privado con el plan gratuito, así que se crea inmediatamente
después de hacerlo público, en la misma corrida (Agus, 04/12).

Se publica antes de cada despliegue de la demo y al cerrar la entrega. La reescritura completa tarda unos 22 minutos
en Windows (`filter-branch` corre una vez por commit), así que se corre en segundo plano.

Las capturas de la evidencia salen del navegador del panel o de Playwright, en PNG sin datos de cámara ni de
ubicación. Igual frenan la sincronización hasta que Agus las apruebe.

**Decisiones del 04/12 (con el ok de la dueña):** ver el informe. Los reemplazos de la dirección, los nombres, el costo
de Loguisoft y las cifras de `docs/11` y `docs/12` corren dentro de la reescritura. Los nombres se leen de
`~/.indecia-publicar/nombres.json`, un archivo local fuera del repo que no se publica: sin él, la reescritura frena.

**Pendientes que arrancan cuando estén terminadas la demo (paso 2) y la función con IA (paso 3)** (Agus, 04/12; si
algo se cruza, la entrega tiene prioridad):
- MIG-11 (importación diaria);
- el PR B de F3.7 (apertura del corte);
- QA-PROC;
- la dirección del local pasa a configuración de la instalación, para que el código no la tenga.

El orden entre ellos lo propone la sesión principal después del PR de docs de D-151.

**Pendiente para después de la entrega (21/12):**
- los correos de prueba con dominios reales (`@gmail.com`, `@hotmail.com`, `@Hotmail.com.ar` y otros de los tests)
  pasan a `@example.com`, en el código (Agus, 04/12).

## Paso 2 · demo (pendiente de plan)
Se despliega **desde el repo público** (Agus, 03/12). El resto, en su plan corto: plataforma, costo, semilla
ficticia, usuarios por rol, correos apagados, reinicio nocturno, secretos en la plataforma y logs.
