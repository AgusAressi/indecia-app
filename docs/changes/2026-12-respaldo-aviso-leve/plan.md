# Respaldo · aviso leve y colores · plan

> Cambio chico · 02/12/2026 · Pedido de Agus al mergear el PR del respaldo (#76), con el texto del aviso y la decisión
> de los colores (D-147).

## Qué pidió Agus
- **Aviso amarillo** en el inicio de A y S cuando la copia llega a Drive pero falla la copia local o el borrado de las
  viejas. Texto: "El respaldo está en Drive, pero no se pudo guardar la copia local o borrar las viejas. Avisale a quien
  mantiene el sistema."
- **Los graves en rojo**, para que el amarillo sea distinto (respuesta a la pregunta de los colores).

## Cambio
- **`06` §4.9 (v1.12):** `problem` nuevo, `PARTIAL_OK`, el de menor prioridad.
  - **Cuándo:** el último `OK` tiene `uploaded: true` y un `errorCode` que es `LOCAL_COPY_FAILED` o
    `RETENTION_FAILED`.
  - **Colores:** rojo para `NEVER`, `STUCK`, `FAILED`, `STALE` y `SMALL`; amarillo para `NOT_UPLOADED` y `PARTIAL_OK`.
- **API (`backup-status.ts`):** la regla, con tests de prioridad y de borde (`uploaded` en `false` o en `null`).
- **Web (`backup.ts`):** el texto de Agus, título "El respaldo se hizo, con un detalle pendiente", y los tonos. Ningún
  aviso bloquea la pantalla.
- **Guía:** qué significa el aviso amarillo y qué mirar en el log.
- **Sin migración.** El script no cambia: ya anota esos códigos.
