# F3.7 · Ajustes del acta y localidad de la leyenda · review

> Cambio chico · 02/12/2026 · Rama `tp2/f3-7-ajustes-acta` · Respuestas de Agus al review de F3.7 PR A (D-145).

## Qué pidió Agus
1. **Clientes con saldo y sin cuenta corriente:** en una sección aparte del acta, para que la dueña decida si se les
   habilita.
2. **Planilla del conteo:** arriba, "usá coma para los decimales: 1,5".
3. **Producto inactivo contado:** rechazarlo y listarlo en el acta.
4. **Leyenda del art. 6:** sumar ", Morteros, Córdoba" a la dirección.

## Qué cambió
- **`apps/api/src/imports/opening.ts`:**
  - **Acta:** la sección "Clientes con saldo y sin cuenta corriente habilitada" pasa a ser una sección propia (`##`), con
    la columna "¿Habilitar? (Sí / No)" para que la dueña marque cada cliente. El saldo se carga igual.
  - **Plantilla:** la primera línea es `# Usá coma para los decimales: 1,5` (`COUNT_TEMPLATE_NOTICE`). Las líneas que
    empiezan con `#` antes del encabezado se ignoran, así la planilla completa se lee igual.
  - **Conteo:** un producto inactivo se rechaza con `STOCK_PRODUCT_INACTIVE` y queda en la tabla de rechazos del acta.
- **`apps/web/src/features/people/customers.ts`:** el domicilio pasa a "Calle Ficticia 123, local 1 y 2, Morteros, Córdoba".
- **Tests:** la plantilla con el aviso, la sección aparte con su columna, el rechazo del inactivo, la planilla con el aviso
  leída por la vista previa y la leyenda.
- **Docs:**
  - D-145;
  - las preguntas respondidas en `2026-12-f3-7-migracion/review.md`;
  - el README de las muestras.

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: en la API pasan 233 y se omiten 12 (los de MySQL); en la web, 205 de 205.
- `npm run build`: pasa.
- `opening-db.test.ts` contra el MySQL de prueba, con la base reseteada: pasa. Cubre el inactivo, la planilla con el aviso y la columna
  "¿Habilitar?".
- Los `verify-*` no hacen falta: no cambia nada de lo que prueban (solo el importador de la apertura y un texto de pantalla).

## Revisión
- `revisor`: sin bloqueantes. Aplicado:
  - el texto para la dueña aclara que marcar en el papel no habilita nada;
  - el comentario del encabezado;
  - el README dice que el aviso con `#` vale también para los saldos.
- Queda en la lista de salida de F3.7 su pregunta: quién pasa la marca "¿Habilitar?" al sistema, y cuándo.
- No se sumó su test unitario de `#` después del encabezado: esa fila se lee como un código que no existe y frena la
  apertura (`STOCK_CODE_UNKNOWN`), que ya está probado.
