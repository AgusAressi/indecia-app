# P8 · Caja · review

> Carril rápido · 20/11/2026 · Rama `tp2/ui-p8-caja` · Plan general: `../plan.md` (fila P8)

## Plan acordado
- **Tarjetas y tabla de efectivo, contado, y diferencia con motivo.**
- **La etapa (apertura o cierre) la decide el estado del turno.** El `SegmentedControl` solo se usa si no cambia ese
  flujo; si no, queda como indicador.

## Qué cambió (`Treasury.tsx`, solo la pantalla Caja y turnos, y `treasury.css`)
**Indicador de etapa en el encabezado**
- Dice "Apertura · Turno abierto · Cierre", con la etapa actual en `ink`.
- **No es un selector:** la etapa sale del estado del turno que la pantalla ya cargaba. Sin turno, es Apertura; con el
  turno en cierre, es Cierre; si no, Turno abierto.
- Por eso no es un `SegmentedControl` (plan, P8). Es una lista con la etapa actual marcada (`aria-current="step"`).
- **Agus lo vio en el navegador** el 20/11 y dijo que está bien así.

**Resumen del turno**
- Caja, quién abrió, apertura, fondo, diferencia de apertura y efectivo esperado pasan a tarjetas chicas, con el número
  más grande.
- En el celular, de a dos.
- Lo mismo vale para el resumen de "Abrir turno": contaste, esperado y diferencia.

**Diferencia del cierre**
- "Diferencia con lo esperado: $ …" pasa a un aviso: verde si da 0, amarillo si no.
- El texto y el cálculo son los mismos.

**CSS**
- `treasury.css` pasa de la capa `legacy`, con colores fijos, a `components`, con tokens.
- La regla global de `textarea` se reemplaza por una de disposición con especificidad 0. Así no pisa los estados de G4:
  inválido, deshabilitado y foco.
- **Cuentas usa el mismo archivo,** así que también se capturó. Ahí cambian dos cosas chicas:
  - las ayudas pasan de 13 a 12,5 px;
  - la columna "Saldo registrado" va alineada a la derecha, también en su encabezado.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Tabla del cierre: fondo inicial más cobros en efectivo por persona igual a efectivo esperado | La pantalla recibe solo el total esperado. El desglose por persona es API |
| "Movimientos del turno" (ventas con hora e importe) | Mismo motivo: no hay una consulta de los movimientos del turno en esta pantalla |
| "Fondo que queda para la tarde" y "Traslado a caja mayor" como renglones del resumen | Hoy son campos del formulario de cierre ("Fondo que quedará en caja menor" y la caja mayor del retiro) |
| Selector Apertura o Cierre que se puede tocar | La etapa la decide el turno: queda como indicador (plan, P8) |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app, en escritorio (1280 × 860) y celular (390 × 844). Para mostrar las tres etapas se recorrió un ciclo
completo en la base de prueba, con datos ficticios: empezar el cierre, contar con diferencia y sin diferencia, confirmar,
y abrir de nuevo. Al terminar, el turno quedó abierto.

| Qué | Prototipo | App |
|---|---|---|
| Turno abierto | | `*-1-app-turno-vendedora` y `*-2-app-turno-duena` |
| Cierre | `*-0b-prototipo-cierre` | `escritorio-3-app-cierre`, `-4-app-cierre-diferencia` (amarillo) y `-4b-app-cierre-coincide` (verde) |
| Apertura | `*-0-prototipo-apertura` | `escritorio-5-app-apertura` y `-6-app-apertura-diferencia` |
| Cuentas (mismo CSS) | | `*-7-app-cuentas` |

**Medido:** sin desborde. La etapa del indicador acompaña cada paso: Turno abierto, Cierre, Apertura y Turno abierto.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que `stage` sale solo de lo que ya estaba cargado y no cambia qué formulario se muestra;
- que la vendedora no recibe nada nuevo (RN-COM-04);
- la semántica del indicador (lista con `aria-current="step"`) y su contraste: 5,3:1 y más de 12:1;
- que el aviso de la diferencia se anuncia igual que antes (`role="status"`);
- que los tres `textarea` de la app siguen con el estilo de G4.

**Corregido**
- **Montos a la derecha también en el encabezado:** en "Turnos registrados" (Esperado, Contado, Fondo retenido) y en
  Cuentas (Saldo registrado).
- **La regla del `textarea`** queda con especificidad 0 de verdad (`:where(textarea)`).
- **En el aviso de la diferencia,** el monto ya no lleva un `<strong>` dentro del título, que ya va en negrita.

**Anotado**
- **El cierre dice "Diferencia con lo esperado: $ 0,00"** (en verde) y la apertura, "Sin diferencia". La diferencia de
  texto ya existía.
- **El aviso de la diferencia se anuncia con cada tecla,** igual que antes. Anunciarlo al salir del campo sería lógica.
