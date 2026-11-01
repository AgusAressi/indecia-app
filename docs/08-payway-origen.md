# Payway: análisis de muestra de liquidaciones

## Fuente y tratamiento

ZIP recibido: `2026-10-30-daily.zip`. Contiene dos PDF de resumen diario de liquidaciones; no contiene planillas ni detalle individual de cupones. Se listaron sus miembros antes de extraer; solo se extrajeron PDF de nombre simple y tamaño acotado fuera del checkout. Se analizaron como datos, sin ejecutar contenido. Originales y texto extraído quedan fuera del repositorio. Se omiten identificadores personales, fiscales, de establecimiento, cuenta y liquidación.

## Evidencia observada

Ambos resúmenes tienen fecha de emisión y pago 30/10/2026 y presentación 29/10. El pagador informado es Banco BICA y el destino de acreditación coincide en ambos documentos, consistente con lo confirmado por el usuario.

- Un resumen agrupa **dos ventas en un pago**. Su arancel se identifica como tarjeta de crédito al **2,00 %**, más **IVA del 21 % sobre el arancel**. Se verificó con Decimal que el descuento total es exactamente arancel más impuesto y que bruto menos descuento reproduce el neto informado. El arancel coincide con el 2 % del bruto redondeado a centavos.
- El IVA informado es **un centavo menor** que aplicar 21 % al arancel agregado y redondear con ROUND_HALF_UP. Puede haber cálculo por operación, truncamiento u otra regla, pero esta muestra agregada no demuestra la causa. Conservar componentes informados y diferencia de cálculo sin alterar datos para forzar coincidencia; investigar con detalle individual.
- El otro resumen agrupa **una venta de tarjeta de débito**, sin descuentos informados; bruto y neto coinciden. Un día sin descuentos no demuestra que la comisión contractual de débito sea siempre cero.
- No hay detalle de QR, cuotas múltiples, devoluciones, contracargos ni retenciones adicionales. El costo observado del resumen de crédito equivale aproximadamente al **2,42 %** del bruto contando IVA; no es una tarifa universal ni una regla fiscal aprobada.

## Campos disponibles

Emisión, fecha de pago, pagador, moneda, establecimiento, número de resumen, fecha de presentación, número de liquidación y lote, cantidad de ventas, modalidad de crédito/débito, monto presentado, arancel y tasa, deducciones/impuestos y tasas, descuento total, neto percibido y cuenta de acreditación. Los identificadores completos solo deben conservarse en almacenamiento privado de importación.

No se observan aquí referencia individual a cada venta de Loguisoft, fecha/hora de cada operación, número de autorización, cupón por operación ni identificación explícita de QR. Esta muestra sirve para conciliar liquidaciones y acreditaciones por grupo, no para vincular inequívocamente cada venta.

## Modelo propuesto

1. Registrar el cobro de tarjeta/QR contra fondos pendientes del procesador; la deuda del cliente se cancela por el bruto aplicado a sus ventas.
2. Registrar liquidación con operaciones/lotes de origen cuando estén disponibles, bruto, componentes de deducción y neto. Separar fecha de operación/presentación, fecha prevista y fecha efectiva de acreditación.
3. Conciliar la acreditación trasladando neto de pendientes a BICA y registrando deducciones por separado. No crear otra venta ni un segundo cobro del cliente.
4. Conservar centavos en tesorería, comisiones y bancos aunque el importe final de venta se redondee a pesos enteros. No redondear el neto bancario a pesos.
5. Guardar referencia privada de archivo, checksum, establecimiento/resumen/liquidación/lote y moneda para importaciones idempotentes; no deduplicar solo por fecha e importe. Validar claves con más muestras antes de definir unicidad definitiva.
6. Configurar tasas con vigencia, procesador, medio y modalidad/cuotas. Distinguir arancel, IVA, cargos fijos, retenciones, ajustes y redondeos; conservar componentes reales de la liquidación frente a estimaciones.

El tratamiento contable de IVA/comisiones debe acordarse con los contadores; no inferir crédito fiscal ni deducciones fiscales desde el resumen.

## Pendientes y límites

- Exportación individual de operaciones Payway y detalle de pendientes de Loguisoft para mapear cobros sin duplicación.
- Liquidaciones representativas de QR, crédito en cuotas y otros períodos; tabla vigente de comisiones y plazos.
- Extracto BICA para confirmar acreditación efectiva: el resumen informa acreditación pero no sustituye conciliación bancaria.
- Confirmar si los dos establecimientos corresponden a modalidades distintas y cómo identificarlos internamente; no inferirlo solo de dos PDF.
- Se extrajo texto y verificó aritmética; no se importaron datos ni conciliaron contra Loguisoft o banco.
