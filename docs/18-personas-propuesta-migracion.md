# Personas: propuesta para aprobación antes de migrar

**Estado: propuesta aprobada con cinco selecciones explícitas de duplicados; ver [ejecución y uso local](19-personas-importacion-aprobada.md).** Análisis estático del archivo recibido. Durante este análisis previo no se ejecutó importación ni se cambió el esquema. La ejecución posterior está documentada en 19-personas-importacion-aprobada.md. El original y la vista previa identificable están fuera del repositorio. Este documento solo contiene estructura, estadísticas y ejemplos ficticios.

## Fuente y cobertura

personas.txt contiene tres arrays JSON concatenados, de 100, 100 y 90 objetos; no es un único documento JSON. Se decodificaron los tres sin descartar bloques. Total: 290 filas con 49 campos. Hay 290 PersonaID únicos y positivos; Codigo vale cero en todos y no sirve como identificador. SHA-256 de fuente: 6b777633d2eeb0818ca0aa05e799083207e330e69d661cbc607c89215b16c3b2.

| Perfil de origen | Personas | Perfil cliente destino | Perfil proveedor destino |
|---|---:|---:|---:|
| CLIENTE, TipoPersonaID=2 | 149 | 149 | 0 |
| PROVEEDOR, TipoPersonaID=3 | 53 | 0 | 53 |
| CLIENTE Y PROVEEDOR, TipoPersonaID=4 | 88 | 88 | 88 |
| Total | 290 | 237 | 141 |

Los 88 perfiles dobles no se duplican como personas. El total y distribución coinciden con el XLS de personas activas recibido antes, pero eso no demuestra cobertura de personas inactivas, histórico completo ni relaciones contables.

## Calidad y excepciones

- Cinco grupos de nombres repetidos, dos personas por grupo, con IDs distintos. En dos grupos hay documentos informados distintos; los otros no tienen documento útil ni teléfono. No fusionar por nombre. La vista privada permite revisar cada grupo.
- 146 documentos numéricos de ocho dígitos y únicos; 144 son texto "0". Números se guardan como texto. No se verificó identidad ni validez legal. Un documento tiene todos los dígitos iguales: posible valor de ejemplo que requiere revisión, no se borra automáticamente.
- TipoDocumentoID=96 en 145 filas y 99 en 145; TipoDocumentoNombre es nulo. Una fila tiene tipo99 pero número de ocho dígitos distinto de cero. No afirmar equivalencia definitiva DNI/sin identificar solo por esos códigos.
- 94 teléfonos informados, 93 distintos. Un número se repite en dos personas; eso no prueba duplicidad. Un teléfono tiene un solo dígito: conservar original y marcar incompleto para revisión, sin inventar prefijo/código de área.
- No hay domicilio, nombre de fantasía, correo de contacto, ingresos brutos ni observaciones informados. Las 290 localidades son SIN LOCALIDAD, con ID cero. Vacíos y etiquetas genéricas se convierten en nulo en campos operativos, conservando fuente privada.
- Las tres fechas de movimiento/cobro/pago tienen el mismo centinela /Date(-62135586000000)/; las versiones alternativas son nulas. No son fechas reales ni deben poblar fechas de negocio.
- TipoContribuyenteNombre figura Consumidor Final en todos; no asumir que proveedores tengan realmente esa situación fiscal. PersonaConsumidorFinal=false en todos tampoco identifica un consumidor genérico exportado. Mantener clasificación fiscal de origen sin tratarla como verificada.
- ListaID=0 y SoloContado=false en todos: pueden ser defaults de esta respuesta. No asignar descuentos ni habilitar crédito masivo sin confirmación.
- No hay campo activo inequívoco. Desvinculado/Editar/Eliminar no se interpretan como prueba de estado activo. Propuesta de importar activos basada en el listado anterior debe confirmarse.

## Modelo propuesto

Una `Person` por PersonaID de Loguisoft, con ID interno independiente. Perfiles `Customer` y `Supplier` según clasificación. Referencia externa separada con sistema/entidad/idOrigen únicos para importación repetible. No crear ni vincular cuentas `User`: son personas del negocio, no credenciales de Agustín/la dueña/la vendedora.

El esquema actual ya dispone de Person/Customer/Supplier, pero aún faltan campos de contacto/fiscales y trazabilidad para conservar todo de manera estructurada. Su incorporación requiere una migración de esquema futura, **después de aprobar este modelo**, no se realizó ahora.

| Fuente | Destino propuesto | Regla |
|---|---|---|
| PersonaID | Referencia externa de persona | Guardar como texto, único por origen; no usar nombre ni Codigo=0 como clave |
| NombreCompleto | Person.name | Recortar espacios externos, conservar escritura, tildes y original privado |
| NombreFantasia | Person.tradeName | Nullable; hoy todos vacíos |
| DireccionReal | Person.address | Nullable; hoy vacía |
| LocalidadID/Nombre, ZonaID | Localidad/zona de persona y referencia de origen | No crear una localidad real llamada SIN LOCALIDAD; guardar IDs crudos en trazabilidad |
| Telefono | Person.phone | Texto; no eliminar símbolos/prefijos sin una normalización aprobada; marcar excepciones |
| CorreoElectronico | Person.email | Email de contacto, hoy nulo. No confundir con Email de acceso del origen |
| TipoDocumentoID/Nombre, NroTipoDocumento | Person.documentType / document | "0" → nulo; tipo desconocido/pending hasta validar catálogo; conservar código fuente |
| TipoContribuyenteID/Nombre | Perfil fiscal de persona | Conservar valor heredado como no verificado; no emitir conclusiones fiscales |
| IngresosBrutos | Perfil fiscal de persona | Nullable; hoy nulo |
| Observacion | Person.notes | Nullable; hoy nulo |
| TipoPersonaID/Nombre | Customer y/o Supplier | Cliente2, proveedor3, ambos4 según evidencia del archivo |
| ListaID | Customer.priceListId + referencia heredada | Cero no identifica lista real; sin asignación confirmada |
| SoloContado | Customer.creditEnabled | Posible inverso, pero requiere confirmar que campo refleja configuración real; no aplicar automáticamente |
| Morosos/Incobrables | Estado comercial/restricciones cliente | Todos falsos; no excluir deudas ni generar bloqueos automáticos |
| ComisionPorVenta/PorcentajeComisionPorVenta | Metadatos comerciales de origen | Todos false/0; preservar en trazabilidad, no crear empleado/vendedor ni regla salarial |
| AplicaRetencionGanancia/FechaHastaExencion… | Perfil fiscal heredado | False/nulo; preservar sin activar reglas impositivas |
| UsuarioID/PermisoID/PermisoNombre/Email/Contraseña | No migrar acceso | Vacíos o cero. No crear sesiones ni reutilizar contraseñas/permisos de Loguisoft |
| Resultado/Editar/Eliminar/Desvinculado | Metadatos técnicos de fuente | No convertir en permisos de Indecia App ni borrar personas |
| Fechas y listados de cuotas | Área de trazabilidad/conciliación | Centinelas/nulos no crean historial ni vencimientos |
| Campos de saldo | Conciliación financiera separada | No crear movimientos ni saldos en esta importación de maestros |

## Ejemplo ilustrativo de una persona con ambos perfiles

Valores ficticios, no un cliente real. Los IDs internos se generan al importar; no existen todavía. Es una vista conceptual para aprobación, no un payload ejecutable ni el esquema ya migrado.

```json
{
  "origen": { "sistema": "Loguisoft", "entidad": "persona", "id": "ID_ORIGEN" },
  "persona": {
    "nombre": "Persona de ejemplo",
    "nombreFantasia": null,
    "documento": null,
    "tipoDocumento": null,
    "telefono": null,
    "email": null,
    "domicilio": null,
    "localidad": null,
    "zona": null,
    "observaciones": null,
    "activo": "POR_CONFIRMAR"
  },
  "cliente": { "cuentaCorriente": "POR_CONFIRMAR", "listaDePrecios": null },
  "proveedor": { "habilitado": true },
  "usuarioDeAcceso": null,
  "saldosMigrados": false
}
```

Solo cliente: mismo esquema sin perfil proveedor. Solo proveedor: sin perfil cliente, cuenta corriente cliente ni lista de cliente. Los valores POR_CONFIRMAR son marcadores de revisión, no valores aceptados por la base ni decisiones aplicadas. Los tres usuarios de acceso existentes quedan intactos.

## Saldos: conservar para revisión, sin importarlos todavía

SaldoActual tiene 67 registros no cero: 40 positivos y 27 negativos. SaldoProveedor tiene nueve no cero, todos negativos. SaldoClienteActual es cero en los 290. En todas las filas se verifica SaldoGral = SaldoActual + SaldoProveedor. La relación algebraica no demuestra qué significa cada signo ni reemplaza detalle abierto de cuentas corrientes.

Propuesta: esta aprobación cubre únicamente maestros de personas. Saldos iniciales, cuotas, historial y movimientos deben aprobarse por separado con semántica y fecha de corte confirmadas. No sumar saldos de clientes/proveedores ni netear deudas entre perfiles para crear un único saldo de persona. Se preserva el archivo completo para ese trabajo posterior.

## Decisiones solicitadas

1. Aprobar una persona por ID de origen, con perfiles cliente/proveedor y sin acceso automático al sistema.
2. Aprobar mantener separados los cinco pares repetidos, o indicar correcciones concretas desde la vista privada. No perder referencias históricas aunque luego se fusionen con un procedimiento explícito.
3. Confirmar si los 290 deben quedar activos; no se infiere automáticamente de flags técnicos.
4. Elegir política de cuenta corriente: confirmar si SoloContado=false es fiel al sistema y habilita a los 237 clientes, o indicar habilitación selectiva. No establecer decisión por defecto antes de respuesta.
5. Aprobar lista de precios sin asignación hasta obtener relaciones correctas, o entregar exportación que las identifique. No aplicar automáticamente descuentos de la captura.
6. Revisar número/tipo de documento y teléfono incompleto señalados en la vista; los demás documentos tampoco se consideran validados legalmente.
7. Aprobar exclusión de saldos/historial de esta primera migración de maestros.

Después de aprobación: ampliar esquema conservando campos y referencias, construir importador con staging/dry-run e idempotencia, entregar conciliación de filas/perfiles/incidencias y recién ejecutar la importación autorizada. No se presume aprobación por no responder. Productos sigue pendiente hasta cerrar Personas.
