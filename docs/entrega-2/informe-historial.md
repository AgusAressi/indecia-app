# Informe del control del historial para el repo público `indecia-app` (D-150)

> 03/12/2026, actualizado el 04/12 con las decisiones de Agus · Para que lo revise Agus antes de crear el repo. **Publicado el 04/12** (ver "Lo que sigue"). **Todo enmascarado:** ningún valor real aparece en este
> informe; cada hallazgo se ubica por commit (hash del historial reescrito) y archivo.

## Qué se controló
- **Historial:** `main` del repo privado, reescrita con `scripts/publicar/`. Son **231 commits**, con las mismas fechas
  de autor y de commit y los mismos mensajes que el original (comparados uno por uno).
- **Determinismo:** dos corridas independientes sobre la misma `main` dan **el mismo hash final**:
  `3ccea42` en la primera versión, sobre `main` privada en `2e33c8e` (el merge del #81). El hash final, con los reemplazos del 04/12, está en "Lo que sigue" (segunda ronda): `fa75fe0`.
- **Alcance del control (`control.py`):** **1.486 versiones distintas de archivos**, es decir, cada versión de cada
  archivo en los 231 commits, más todos los mensajes, autores y committers.

## Qué sacó o cambió la reescritura
| Qué | Resultado |
|---|---|
| Carpetas `capturas*` (unas 700 imágenes en 41 carpetas) | Fuera de todo el historial. En `main` reescrita no queda ninguna |
| Cifras reales del histórico de Loguisoft y correo del negocio (D-31, corregidos en `65e0c2e`) | 11 valores sensibles, en 5 archivos. Se reemplazan en todas las versiones anteriores por los ficticios de ese commit. **El control no encuentra ninguno en ningún archivo ni mensaje** |
| Autores y committers | Quedan solo dos: `Agustin Aressi <…+AgusAressi@users.noreply.github.com>` y `GitHub <noreply@github.com>`, el de los merges. El correo personal y el correo del negocio ("I*** B***") **no aparecen en ningún lado** |

**Desvío encontrado y corregido durante el control:** en la primera corrida, dos versiones de
`apps/web/test/sales-api.test.ts` conservaban 2 cifras reales, porque la línea era un poco distinta de la que corrigió
`65e0c2e` y el reemplazo por línea no la encontraba. Se sumó un reemplazo por token: cada cifra se cambia por su par de
la misma línea de `65e0c2e`. Con eso, 0.

## Hallazgos del control, revisados uno por uno
Son los de la corrida del 03/12 (231 commits). Los conteos de la corrida final están en "Lo que sigue" (segunda ronda) y en
`control-aprobado.json`. **Ninguno es un dato real ni un secreto.** Detalle:

| Tipo | Dónde | Qué es |
|---|---|---|
| Correos `@gmail.com`, `@hotmail.com`, `@Hotmail.com.ar`, `@estudio-garcia.com.ar`, `@juanperez.com`, `@mail.empresa.com`, `@correo.com`, `@b.com`, `@d.com` | `apps/api/test/ticket.test.ts`, `apps/api/test/people.test.ts`, `apps/web/test/ticket-email.test.ts`, `SaleTicket.tsx` (texto de ejemplo) | Casos de prueba del enmascarado del correo (D-022) y de validación, con nombres como `cliente.ficticio@…` y `nuevo.ficticio@…` |
| Correos `@ejemplo.com` | `docs/tp1/07-interfaz/prototipo/indecia-prototipo.html` | Clientes del prototipo, marcados "ficticio" en la misma pantalla |
| Correos en mensajes (`@anthropic.com`, `@openai.com`) | 125 líneas de mensajes de commit | Líneas `Co-Authored-By` de los asistentes. Son direcciones públicas, no personales |
| DNI (4 valores) | `auth.test.ts` y `people.test.ts` (según la versión), `store.ts` (comentario de ejemplo de normalización), prototipo | De prueba: `30.111.222`, `20.123.456`, `30.123.456 · ficticio`, `28.456.789` |
| CUIT (1, con dígito verificador inválido) | `apps/api/test/personas-import.test.ts` | Caso de prueba de documentos repetidos |
| Teléfonos (8 valores, en 46 apariciones) | `Playground.tsx`, `people.test.ts`, `personas-import.test.ts`, prototipo | De prueba, como `+54 3562 000001`, `351 555-0101`, `3564 400111` o `3564999888` |
| "Secretos" (4) | `auth.test.ts`, `scripts/ops/test/helpers.mjs`, `ops.test.ts`, `.env.example` | Ficticios a propósito: `Synthetic-test-password-…`, `SECRETO-MYSQL-no-va-al-log-…`, `TOKEN-FALSO-…`, `ficticio:ficticio`, `CHANGE_ME` |
| Cadenas de conexión | `scripts/verify-*.mjs` y el CI | Las de prueba del CI (`ci-only-password`) o `indecia:...` sin contraseña |
| Nombres de personas (3) | `apps/web/src/ui/Playground.tsx` | "Ágata Fernández", "Bruno Pereyra" y "Elena Álvarez", de la vitrina de componentes, con `@example.com` |
| Tailscale e IP | Docs de instalación y tests | Ejemplos: `<pc>.<tailnet>.ts.net`, `servidor.tail1234.ts.net`, `100.64.x.x`, `192.168.0.10` |

**Rutas de la PC de desarrollo** (`C:/Users/<usuario>/…`) en 3 docs (`ui-estilo-twenty/review.md`,
`ui-unificacion/review.md`, `ventas/plan.md`): la reescritura final cambia el usuario por `<usuario>` en todas sus
versiones, y el control frena si aparece otra.

**Búsquedas sin resultados en todo el historial:** llaves privadas, tokens de GitHub, AWS, Google, Slack o de API, JWT,
el apellido del autor viejo, enlaces de Google Drive o Docs, WhatsApp y CUIT válidos. También, sumados después de la
revisión de `seguridad`: llaves de `age` y de Tailscale, tokens de rclone o Drive, contraseñas en `IDENTIFIED BY`,
credenciales de Mercado Pago y nombres reales de tailnet.

**Revisión de `seguridad` (03/12):**
- solo se borraron dos archivos en toda la historia, y ninguno tiene datos;
- los nombres de rama de los merges son técnicos;
- el CI no usa secretos y es seguro en un repo público;
- los archivos de operación usan marcadores (`<CLAVE…>`, `age1REEMPLAZAR…`).

## Decisiones de Agus (04/12/2026, con el ok de la dueña; B-1 de `seguridad`)
| # | Qué | Decisión | Cómo se aplica en la reescritura |
|---|---|---|---|
| 1 | Nombre del negocio y logo | Se quedan | Nada |
| 2 | Dirección real del local (leyenda de consentimiento) | Ficticia en todo el historial. **Después del 08/12, pasarla a configuración de la instalación** para que el código no la tenga (pendiente en `PLAN_IMPLEMENTACION.md`) | La calle y el número pasan a "Calle Ficticia 123" en los 4 archivos donde aparecen (código, test y dos `review.md`). El valor real se toma de la primera versión de la leyenda mientras corre el script. Localidad y provincia quedan |
| 3 | Nombres de pila de la dueña y de la vendedora | "la dueña" y "la vendedora". Los de Agus y Mati quedan | Palabra completa, con mayúscula solo al empezar oración o celda. Los nombres vienen de un archivo local fuera del repo (`~/.indecia-publicar/nombres.json`): ningún script publicado los contiene |
| 4 | Costo mensual de Loguisoft | "costo mensual actual (dato del negocio)" | En las líneas que nombran a Loguisoft, el importe en ARS se reemplaza por ese texto |
| 4b | Tope mensual de presupuesto (segunda ronda, 04/12) | "tope mensual definido por la dueña" en todo el historial, con el mismo mecanismo | Ver "Segunda ronda" |
| 5 | Cantidades del catálogo | Se quedan | Nada |
| 6a | Cifras de Payway y de la liquidación (`docs/11` y `docs/12`) | Ficticias en todo el historial, sean o no reales: en el repo nuevo todo es ficticio | Cada archivo tiene una sola versión en el historial. Se reemplaza entero por una versión con otros importes, coherentes entre sí (`scripts/publicar/reemplazos/`). Si alguno cambia en el privado, la reescritura frena |
| 6b | Fecha de inicio del histórico (`docs/tp1/03-requisitos.md:256`) | Se queda | Nada |
| 6c | Estado real de la PC del local en los docs de instalación | Confirmado que no está | Nada |
| 7 | Nombres reales sueltos (proveedores, clientes) | **Riesgo residual aceptado por Agus.** No se hace el conteo | El control solo detecta los patrones de arriba y los nombres de la dueña y la vendedora |
| — | `gitleaks` como segundo control | Sí, con versión fija, verificada y borrada al terminar | Ver "Segundo control" |
| — | Regla en `main` del repo público | Sí: sin force push ni borrado | GitHub no la permite en un repo privado del plan gratuito: se crea inmediatamente después de hacerlo público |

## Resultado final
Corrida sobre la `main` privada en `37ca134` (el merge del #82), el 04/12.

> **Primera ronda, superada por la segunda (abajo).** Este control no veía la fuga del costo de Loguisoft en la línea
> del dólar, así que el "0" de "costo de Loguisoft" no era cierto. Además, `control-aprobado.json` se editó a mano
> (sale el hallazgo del tope, 41 en lugar de 42) hasta que la nueva corrida lo reemplace.

- **Reescritura:** dos corridas independientes, en carpetas distintas, dan el mismo hash: `b501eb8`, con 234 commits.
- **Control propio:** 1.502 versiones de archivos en los 234 commits, más mensajes y autores.
  - **Tipos que nunca se aprueban, en 0:** cifras de D-31, nombres de pila reemplazados, dirección del local, costo de
    Loguisoft, rutas de usuario, capturas, reemplazos sin aplicar, nombres de tailnet y CUIT válidos, en archivos y en
    mensajes.
  - **Autores:** solo `Agustin Aressi <…+AgusAressi@users.noreply.github.com>` y `GitHub <noreply@github.com>`.
  - **Quedan 42 hallazgos, todos ficticios:**
    - correos, teléfonos, DNI y CUIT de tests y del prototipo;
    - contraseñas y URLs de base de prueba;
    - el token falso de `rclone` de los tests de `scripts/ops`;
    - el texto de la regla `IDENTIFIED BY` dentro del propio `control.py`;
    - en los mensajes, los correos de las herramientas (Anthropic y OpenAI) de las líneas `Co-Authored-By`;
    - el tope de presupuesto en ARS de las líneas que nombran a Loguisoft. Es el tope que fijó Agus, no el costo.
  - **Nombres a revisar:** "Bruno Pereyra" y "Elena Álvarez", de la vitrina de componentes (`Playground.tsx`). "Ágata
    Fernández", el tercero de la tabla del 03/12, sigue en el mismo archivo pero ya no lo marca el detector, porque su
    nombre de pila no está en la lista de nombres comunes. Los tres son ficticios.
- **Binarios:** el logo (`apps/web/public/brand/indecia-original.png`) y tres `.pyc` de `scripts/publicar/__pycache__`.
  - Los `.pyc` entraron por error en un commit del #82 y se sacaron en el siguiente, así que siguen en el historial.
  - Los revisé uno por uno contra todos los valores reales del mapa y no tienen ninguno.
  - Tampoco tienen rutas de la PC: lo único que contienen es el texto de los scripts que ya están en el repo.
  - Se aceptan en lugar de reescribir otra vez.
- **Segundo control (`gitleaks --redact`):** 10 hallazgos de la regla `generic-api-key`. Los 10 son claves de
  idempotencia fijas de tests (`idempotencyKey: '…'` y una constante `KEY`), no secretos.
  - Recorrió 146 commits: los 147 commits sin merge menos uno que quedó vacío porque solo tenía capturas.
- **`typecheck`, `npm test` y `build` sobre una copia del repo reescrito:** pasan. API: 247 pasan y 13 omitidos; web: 212; ops: 58. Con Node 24 y una `DATABASE_URL` ficticia.
- **`docs/entrega-2/control-aprobado.json`:** el control enmascarado de esta corrida, que `sincronizar.sh` usa como
  base. Tiene valores enmascarados y un HMAC por hallazgo, nunca un valor completo.

## Segunda ronda (04/12): tope de presupuesto y fuga del costo de Loguisoft
**Qué pidió Agus:** después de mirar `indecia-app` privado, que el tope mensual de presupuesto pase a "tope mensual
definido por la dueña" en todo el historial. Con eso autorizó un único push forzado para reemplazar `main` (al final se reemplazó borrando el repo, ver B-1), antes de
publicar.

**Fuga que el control anterior no veía.** Al buscar el tope apareció otra cosa en `docs/tp1/06-arquitectura.md`, en
205 versiones: la línea de la comparación con el dólar tenía el costo mínimo real de Loguisoft y ese costo dividido
por 24.
- **Por qué no se veía:** la línea no nombra a Loguisoft. El reemplazo de la decisión 4 y el control solo miraban
  las líneas que lo nombran.
- **Hasta dónde llegó:** quedó en `indecia-app` mientras era privado. Nunca fue público.

**Cómo se corrige:**
- **`preparar_mapa.py`** toma del historial, mientras corre, cinco valores, y arma la lista de archivos donde
  aparecen alguna vez (7):
  - el tope;
  - el mínimo y el máximo de Loguisoft;
  - el tope y el mínimo divididos por 24.
- **`filtro.py` (paso 8)** los reemplaza en cualquier línea de esos archivos:
  - el tope → "tope mensual definido por la dueña";
  - el costo → "costo mensual actual de Loguisoft (dato del negocio)";
  - los derivados → "cierto valor".
- **`control.py`** busca los cinco valores con borde de número en todas las versiones de todos los archivos y en los
  mensajes, como `dato_quitado_monto` y `dato_en_mensaje`. Los dos son tipos que nunca se aprueban.
- **`sincronizar.sh`** suma `ars_en_linea_loguisoft` a los tipos que nunca se aprueban, y su hallazgo sale de
  `control-aprobado.json`.

El resultado de la nueva corrida y la publicación están en "Lo que sigue" (Hecho, 04/12).

## Segundo control
`gitleaks` 8.30.1 (versión fija), descargado de la publicación oficial y verificado con su `checksums.txt`
(SHA-256). Corre una vez sobre la `main` reescrita, con la salida enmascarada (`--redact`), y después se borra. El
resultado de cada ronda está en "Resultado final" (primera) y en "Lo que sigue" (segunda).

## Lo que sigue
**Hecho (04/12):**
1. Se creó `AgusAressi/indecia-app` privado y se subió `main` con `sincronizar.sh --subir`. La regla de `main` no se
   pudo crear: GitHub no la permite en un repo privado del plan gratuito.
2. **Segunda ronda**, sobre la `main` privada en `386458f` (el merge del #84):
   - **reescritura:** dos corridas independientes dan el mismo hash, `fa75fe0`, con 241 commits;
   - **control propio:** 1.522 versiones de archivos, 41 hallazgos, todos ya en `control-aprobado.json`, y 0 de los
     tipos que nunca se aprueban. Eso incluye los cinco montos, en archivos y en mensajes, y el ARS en líneas de
     Loguisoft. Quedan los mismos dos autores, y no hay binarios ni nombres nuevos;
   - **`gitleaks` 8.30.1:** descargado de nuevo y verificado por SHA-256. Corrió con `--redact` y dio 10 hallazgos
     `generic-api-key`, todos claves de idempotencia de tests. Recorrió 151 de los 152 commits sin merge; el que
     falta es el commit vacío de las capturas;
   - **reemplazo del repo (B-1 de `seguridad`):** Agus eligió borrar `indecia-app` y crearlo de nuevo, en lugar del
     push forzado. Lo borró él, se creó otra vez privado y `sincronizar.sh --subir` subió `fa75fe0` con un push común,
     "sin hallazgos nuevos";
   - **CI de `indecia-app` sobre `fa75fe0`:** en verde.
3. Como todo dio igual que en la primera ronda, en la misma corrida:
   - se hizo **público**;
   - se creó la regla **"main protegida"** sobre `refs/heads/main` (`non_fast_forward` y `deletion`). Se verificó con
     `gh api repos/AgusAressi/indecia-app/rulesets` que está activa.
4. Se borraron los mapas con valores reales, los clones privados y `gitleaks`.

**Hasta el 08/12:** lo que se mergee en el privado pasa con `sincronizar.sh --subir`, siempre como avance rápido. La
regla rechaza cualquier push forzado.
