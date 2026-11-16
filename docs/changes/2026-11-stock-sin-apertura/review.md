# Review · D-109: sin aviso de faltante en productos sin apertura (PR chico después de F2.3)

**Plan acordado (Agus, 16/11):** "no mostrar el aviso de 'no alcanza el stock de los lotes' en productos sin apertura".
En `dudas.md` también se anotan D-106 (aprobada) y D-107, D-108, D-110 y D-111, que son para F3.7.

## Qué se hizo
- **`skusWithOpening`:** dice qué productos tienen al menos una línea de apertura.
- **`planFefo` y `allocateFefo`:** sin apertura propia, el faltante sin lote se registra igual, pero sin `NO_STOCK`. Vale para la vista previa y para el movimiento. El total del SKU sigue exacto.
- **La anulación de una recepción (D-106)** sigue marcando `NO_STOCK`, porque es para el control de stock.

## Desvíos y por qué
- **El test de MySQL** le da una apertura en 0 al producto principal, para que su faltante siga avisando. Además suma el caso de un producto sin apertura.
- **El comentario de `saleLotLines`** (web) ahora menciona el caso de D-109.

## Comandos
- **typecheck:** OK.
- **Tests:** con MySQL de prueba incluido.
- **build:** OK.
- **Los 5 `verify`:** pasan.

El resultado exacto está en la descripción del PR.

## Revisión
**`revisor`:** sin bloqueantes. La interpretación es fiel a la letra de D-109.
- **Corregido:** el comentario de la web.
- **Pregunta para Agus (D-112):** un producto sin apertura pero con lotes recibidos (nuevo, D-110, o no contado, D-103), ¿tiene que avisar cuando se agotan sus lotes?
- **Nota para F2.6 (D-113):** los faltantes se buscan por `lotId` nulo, no por la advertencia.
