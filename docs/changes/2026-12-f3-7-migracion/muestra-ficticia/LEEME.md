# Muestras ficticias del corte (F3.7 PR B, D-151)

Pasadas por Agus el 04/12/2026, con **todos los datos inventados** (establecimientos `11111111` y `22222222`, tarjetas
enmascaradas). Los reportes reales no se copian al repo (CLAUDE.md, regla 1).

## Movimientos de Payway (`payway-movimientos-ficticio.csv`)
- Una fila por operación, separado por `;`, con encabezado en la primera línea.
- Columnas que usa el corte: `TID` (**texto**: mezcla números y letras), `Fecha Acreditado`, `Estado actual`,
  `Medio de pago` (por ejemplo, "Visa Debito"), `Monto bruto`, `Establecimiento`, `Cant de cuotas`, `QR ID` y
  `Billetera`. Las demás se ignoran.
- Montos con punto decimal (`25000.0`).
- **Estados:** solo se conoce `ACREDITADO`. Un estado desconocido se rechaza y se informa en el acta.

## Liquidaciones de Payway (`payway-liquidaciones-ficticio.csv`)
- Una fila por día y marca, separado por `,`. **La primera línea es un título; el encabezado está en la segunda.**
- `TOTAL_BRUTO`, `COSTO_DE_SERVICIO`, `IMPUESTOS` (en negativo) y `TOTAL_NETO`, con punto decimal.

## Cruce entre los dos
`Fecha Acreditado` + `Establecimiento` del movimiento = `FECHA` + `ESTABLECIMIENTO` de la liquidación, y la suma de los
brutos coincide. En la muestra cierran el 19/11, establecimiento 22222222: 10.000 + 8.000 = 18.000, y el 20/11, establecimiento 11111111: 25.000. Las
filas del 17/11 y del 18/11 de la liquidación no tienen movimientos en la muestra.

## Pendientes del corte
Las operaciones de movimientos **sin `Fecha Acreditado`** o que se acreditan **después de la fecha del corte**.
