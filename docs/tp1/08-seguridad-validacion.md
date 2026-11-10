# 08 · Seguridad, riesgos y validación

> Estado: **v1.5 (Días 8 y 9 completos)** · Responsable: Mati (D-011) · Versión: v1.5 (2026-11-10)
> Cambios v1.4 → v1.5 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): matriz 4.2 con cancelar o confirmar un cierre ajeno (F1.2), fecha del comprobante por rol (D-30 (dudas)), cargar costo pendiente y corregir fecha de lote (D-14 (dudas)), tope de la vendedora y parámetros (D-40, D-43 y D-49 (dudas)); nueva 4.4, qué guarda el navegador en la PC compartida: el reintento pendiente y el importe de una transferencia sin respuesta (D-53 y D-54 (dudas)); "vegano" sensible (3, D-25 (dudas)); recibir mercadería hoy solo A S, la vendedora en F2.2 (D-12 (dudas)); sugerencia y pedidos en la tanda 2 (D-11 (dudas)); CP-SEG-09 con 400 en lugar de 422 (D-4 (dudas)). "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`, no las D-0xx del TP1.
> Cambios v1.3 → v1.4 (07/11, errores encontrados en la Fase 0 del TP2; editado por la IA de Agus con el ok de Mati): F-03 alineado con D-024; el consentimiento de etiquetas va en `CLIENTE`, como en `05`.
> Cambios v1.2 → v1.3 (Día 10, sesión conjunta): RT-21 cerrado en los artefactos de Mati (`05` v1.6, `06` v1.4).
> Cambios v1.1 → v1.2 (red-team del 06/11, sesión conjunta, con Mati presente): hallazgos RT-01 a RT-30 clasificados (14); excepción del asesor IA (1.1, RT-05); permisos de migración y ajuste de stock (4.2, RT-14, RT-10); revocaciones al restaurar (7.4, RT-17); restauración trimestral (7.5, D-023, RT-23); contingencia por red local a prioridad 2 (9, D-024, RT-22); H-SEG-06 como riesgo aceptado (RT-15); riesgos R-SEG-15 y 16 y supuesto S-SEG-09 (RT-07/08, RT-27).
> Cambios v1 → v1.1 (sesión conjunta del 06/11, editado con permiso de Mati): respuestas de Agus. Pérdida máxima y tiempo de recuperación confirmados (7.1); destino externo del respaldo: Google Drive (7.2); PC servidor con Windows, probablemente Pro (8, S-SEG-04).
> Cambios v0.2 → v1: casos de prueba, riesgos priorizados, criterios de aceptación y búsqueda de huecos (tanda 3);
> retención de la auditoría fijada (pendiente de `05`, 6.4).
> Cambios v0.1 → v0.2: amenazas, fallos y continuidad, respaldo y restauración, endurecimiento de la PC servidor,
> contingencia por red local (tanda 2); H-SEG-01 pasa a D-022 (decidida por Mati y Agus). Ajustes por lo que Agus
> decidió el 06/11 en D-020 (`2026-11-06_agus.md`, I-1): contingencia por red local aceptada (sección 9 pasa a
> controles obligatorios) y S-ARQ-03 confirmado (matriz 4.2).
> Cambios v0 → v0.1: clasificación de datos, base legal verificada (S-DAT-02 y S-DAT-03), hallazgo H-SEG-01
> (etiquetas de preferencia y datos sensibles) y matriz de permisos por rol (tanda 1).
> Bitácora: `cowork/bitacora/2026-11-06_mati.md`.

## Qué tiene que responder (consigna)
Datos sensibles, permisos, amenazas, fallos, backup y recuperación, casos de prueba, riesgos priorizados y
criterios de aceptación. Hallazgos del red-team (Día 9). Cierre del Día 8: lista priorizada de riesgos, controles
y criterios de aceptación.

## Plan de trabajo por tandas
| Tanda | Contenido | Estado |
|---|---|---|
| 1 | Datos sensibles y clasificación, base legal (S-DAT-02, S-DAT-03), permisos por rol | **hecha (v0.1)** |
| 2 | Amenazas, fallos, respaldo y restauración (controles obligatorios de `06`), contingencia por red local | **hecha (v0.2)** |
| 3 | Casos de prueba, riesgos priorizados, criterios de aceptación, búsqueda de huecos | **hecha (v1)** |
| Día 9 | Hallazgos del red-team (sección 14) | **hecho el vie 06/11, juntos (v1.2)** |

> **Aviso:** las referencias legales de este documento son una lectura técnica de los textos citados, no un
> asesoramiento legal. Lo que depende de la interpretación queda marcado **a consultar**.

---

## 1. Qué datos son sensibles

### 1.1 Niveles de clasificación
| Nivel | Qué es | Quién lo ve | Ejemplos |
|---|---|---|---|
| **N3 · Personal sensible** | Datos que pueden revelar, directa o indirectamente, salud, religión o convicciones (Ley 25.326, art. 2) | Solo con un control específico (ver H-SEG-01) | Etiquetas de preferencia **asignadas a un cliente** identificado; sugerencias de etiqueta |
| **N2 · Personal** | Identifica a una persona | Administración; la vendedora, lo necesario para atender | Nombre, DNI, teléfono, email, consentimiento para mensajes, cuenta corriente y saldo |
| **N2 · Confidencial del negocio** | Le sirve a un competidor o a un proveedor | Solo administración y superadmin (`06`, 4.3) | Costos, márgenes, deuda y pagos a proveedores, caja mayor, bancos, Payway, panel de números, exportación al contador |
| **N2 · Secretos** | Dan acceso al sistema o a los respaldos | Nadie lo lee en pantalla; solo Agus los administra | Contraseñas (guardadas con hash), clave de cifrado del respaldo, credenciales de MySQL, cuenta de Tailscale |
| **N1 · Interno** | Operación diaria, sin dato personal ni costo | Todos los usuarios | Catálogo con precio de venta, stock, lotes y vencimientos, tareas, pedidos sin importes |
| **N0 · Público** | Ya está a la vista del cliente | — | Precio de góndola, etiquetas impresas de los productos, "por qué ofrecerlo" (RF-NOV-01) |

Regla general: cada dato se guarda **una sola vez** en la PC del local (D-019) y sale de ahí solo por los cruces de
`06`, 5.1. Un nivel N3 o N2 **nunca** sale en claro: ni al respaldo (se cifra antes), ni al contador (recibe solo
totales, RF-VEN-10), ni a un servicio externo, **salvo la excepción del asesor IA** que sigue.

**Excepción explícita: asesor con IA** (prioridad 2; D-020, opción b; red-team RT-05). Es la **única** salida de
datos N2 en claro, y solo como **números agregados**: totales por categoría, margen promedio por categoría y ventas
del mes. Nunca datos de clientes, ni el costo o margen de un producto o proveedor puntual. Se activa a pedido y se
puede apagar. Antes de usarlo, Agus revisa y acepta la política de uso y retención del proveedor elegido (TP2).

### 1.2 Inventario de datos personales
| Dato | Entidad (`05`) | Para qué | Base legal (Ley 25.326) | Obligatorio | Nivel |
|---|---|---|---|---|---|
| Nombre | `PERSONA` | Identificar al cliente en la venta | Relación contractual (art. 5, inc. 2 d) | sí (si hay ficha) | N2 |
| DNI | `PERSONA.documento` | Buscar sin ambigüedad (RF-CLI-05) | Relación contractual | **no** (RN-CLI-04) | N2 |
| Teléfono, email | `PERSONA` | Avisar de un take away; mensajes con consentimiento | Contractual para avisos de su pedido; **consentimiento** para campañas (RF-CLI-10) | no | N2 |
| Cuenta corriente, saldo, límite | `CLIENTE`, cuentas (v1) | Fiado | Relación contractual | solo si la habilita | N2 |
| Historial de compras | `VENTA` | Habituales, recompra, contabilidad | Contractual + obligación de conservar (art. 328 CCyC) | — | N2 |
| Etiquetas de preferencia del cliente | `CLIENTE_ETIQUETA` | Ofrecer productos aptos (D-006) | **Ver H-SEG-01** | **no** | **N3** |
| Sugerencias de etiqueta | `SUGERENCIA_ETIQUETA` | RF-CLI-04 | **Ver H-SEG-01** | — | **N3** |
| Usuarios del sistema | `USUARIO` (v1) | Autoría y auditoría | Relación laboral / contractual | sí | N2 |

---

## 2. Base legal verificada

### 2.1 S-DAT-02 · Conservación por 10 años (CCyC, art. 328)
**Texto verificado:** *"Excepto que leyes especiales establezcan plazos superiores, deben conservarse por diez
años: a) los libros, contándose el plazo desde el último asiento; b) los demás registros, desde la fecha de la
última anotación practicada sobre los mismos; c) los instrumentos respaldatorios, desde su fecha."*

| Qué quedó verificado | Qué sigue siendo supuesto |
|---|---|
| El plazo es de **10 años** y se cuenta desde la fecha de cada comprobante o desde la última anotación del registro. Ninguna ley especial lo acorta: el art. 328 fija un **mínimo** ("excepto que leyes especiales establezcan plazos superiores"). | Que el local esté **obligado** a llevar contabilidad (art. 320 del CCyC; depende de su forma jurídica y su régimen, que no se pasan a la IA por la regla 7). Sigue **a consultar con el contador**. |

**Decisión de diseño (no cambia con la respuesta del contador):** el sistema conserva ventas, cobros, pagos,
movimientos y su auditoría **10 años desde su fecha**, como ya dice `05`, 6.4. Si el local no está obligado, el
costo de conservarlos es despreciable (S-DAT-01: unas 6.000 ventas por año) y la información sirve igual para
habituales, objetivos y la contabilidad. **S-DAT-02 pasa a "verificado en el texto; aplicabilidad a consultar"**
y deja de condicionar el diseño.

### 2.2 S-DAT-03 · Anonimización de clientes (Ley 25.326)
**Textos verificados:**
- Art. 4, inc. 7: *"Los datos deben ser destruidos cuando hayan dejado de ser necesarios o pertinentes a los
  fines para los cuales hubiesen sido recolectados."*
- Art. 16, inc. 2: la supresión se hace *"en el plazo máximo de cinco días hábiles de recibido el reclamo del
  titular de los datos"*.
- Art. 16, inc. 5: *"La supresión no procede cuando pudiese causar perjuicios a derechos o intereses legítimos de
  terceros, o cuando existiera una obligación legal de conservar los datos."*
- Art. 6: al recabar datos hay que informar la finalidad, el responsable, si la respuesta es obligatoria o
  facultativa y los derechos de acceso, rectificación y supresión.

**Qué resuelve:**
| Pregunta de S-DAT-03 | Respuesta |
|---|---|
| ¿La ley fija un plazo de inactividad? | **No.** Fija un criterio: destruir cuando el dato deja de ser necesario (art. 4, inc. 7). El plazo lo define el responsable. |
| ¿Se pueden borrar las ventas de un cliente que pide la baja? | **No hace falta, y no se debe:** la obligación de conservar (art. 328 CCyC) es la excepción del art. 16, inc. 5. Se **anonimiza la persona** y la venta queda (como ya dice `05`, 6.4). |
| ¿Cuánto hay para cumplir un pedido? | **5 días hábiles** (art. 16, inc. 2). Con un botón en la ficha alcanza (CA-SEG-03, tanda 3). |
| ¿Qué se borra y qué se anonimiza? | Se **borran**: etiquetas, sugerencias, teléfono, email, consentimiento. Se **reemplazan**: nombre por "Cliente anonimizado #id", DNI por nulo. Se **conserva**: ventas y cobros con su `cliente_id`. |
| ¿Y si tiene saldo deudor? | No se anonimiza hasta saldarlo o darlo de baja como incobrable (interés legítimo del local, art. 16, inc. 5). |

**Propuesta (de la IA, falta Mati y Agus):** anonimizar **de oficio** a los clientes con **24 meses sin compras y
sin saldo**, con una tarea mensual que lista los candidatos y la administración confirma. Motivo: los habituales
miran 3 meses (RN-CLI-05) y la recompra se basa en el intervalo medio; pasados 2 años, el dato ya no sirve para
el fin con el que se pidió. **S-DAT-03 pasa a "verificado"**; queda abierto solo el número de meses.

### 2.3 Otras obligaciones encontradas
| Tema | Texto | Qué implica para el diseño | Estado |
|---|---|---|---|
| Informar al titular (art. 6) | Ver 2.2 | Leyenda corta al crear la ficha (impresa en el mostrador y en el ticket o la web): para qué, quién es responsable, que todo es facultativo salvo el nombre, y cómo pedir la baja | Propuesta de la IA, a redactar en el TP2 |
| Seguridad (art. 9) | *"…medidas técnicas y organizativas que resulten necesarias para garantizar la seguridad y confidencialidad…"* | Es lo que cubren las tandas 2 y 3 de este documento | — |
| Confidencialidad (art. 10) | Quienes tratan los datos están *"obligados al secreto profesional"*, aun después de terminar la relación | Vale para la vendedora y para cualquier ayuda técnica futura: acuerdo de confidencialidad simple | Propuesta de la IA, decide Agus |
| Inscripción de la base (arts. 21 y 24) | El art. 24 dice que las bases privadas que *"no sean para un uso exclusivamente personal deberán registrarse"*; el trámite oficial habla de bases *"destinadas a dar informes"*. Es gratuito, en línea (TAD) y no vence | **No queda claro** si una base de clientes de un comercio debe inscribirse | **A consultar** (contador o abogado). No cambia el diseño |
| Reforma de la ley | Hay proyectos en el Congreso (1751-D-2026, 1948-D-2025, 644-S-2025) que derogarían la Ley 25.326 | Con lo publicado hasta junio de 2026 siguen siendo proyectos; el diseño se hace con la ley vigente | Supuesto: no se verificó el estado a noviembre de 2026 |

---

## 3. Hallazgo H-SEG-01 · Las etiquetas de preferencia pueden ser datos sensibles

> **Problema serio (regla 9).** D-006 resolvió guardar *preferencias de producto* en lugar de *condiciones de
> salud* y dejó la verificación para hoy. La verificación **no lo cierra del todo**.

**Lo que dice la ley:**
- Art. 2: son sensibles los datos que *"revelan … convicciones religiosas, filosóficas o morales … e información
  referente a la salud"*.
- Art. 7, inc. 1: *"Ninguna persona puede ser obligada a proporcionar datos sensibles."*
- Art. 7, inc. 2: *"sólo pueden ser recolectados y objeto de tratamiento cuando medien razones de interés general
  autorizadas por ley"*, o con fines estadísticos cuando el titular no puede ser identificado.
- Art. 7, inc. 3: *"Queda prohibida la formación de archivos … que almacenen información que **directa o
  indirectamente** revele datos sensibles."*

**Por qué D-006 no alcanza:** "busca sin TACC" en la ficha de una persona identificada **revela indirectamente**
que probablemente es celíaca; "kosher", su religión; "vegano", quizás una convicción moral. El cambio de nombre
(preferencia en vez de condición) reduce el riesgo, pero el art. 7, inc. 3 habla justamente de lo indirecto. Peor
aún: **RF-CLI-04 infiere la etiqueta a partir de las compras**, o sea que el sistema *deduce* el dato sin que el
cliente lo diga. Y el consentimiento del art. 5 **no aparece** como base en el art. 7, inc. 2.

**Etiquetas afectadas** (de RF-CLI-02): sin TACC, sin lactosa, sin azúcar → salud · kosher → religión · vegano →
convicción (discutible; **se trata como sensible**, decisión de Agus, D-25 (dudas)). **No afectadas:** orgánico, keto (preferencia de consumo), y cualquier etiqueta de
producto que no apunte a una persona.

**Opciones:**
| Opción | Qué cambia | A favor | En contra |
|---|---|---|---|
| **A · Dejar D-006 como está** | Nada | La dueña conserva toda la función | Riesgo legal abierto en el núcleo del módulo de clientes; la sugerencia automática deduce datos sensibles |
| **B · Mitigar** | (1) Las etiquetas de cliente son **facultativas y con consentimiento expreso** registrado (como RF-CLI-10), separado del de mensajes; (2) **RF-CLI-04 se apaga** para las etiquetas sensibles: el sistema no deduce salud ni religión; (3) las etiquetas de cliente **nunca salen** del sistema (ni exportación, ni asesor IA, ni respaldo en claro); (4) se **borran** con un clic y al anonimizar | Conserva la función que pidió la dueña; reduce mucho la exposición; casi no cambia el diseño | No elimina la duda del art. 7, inc. 2 (el consentimiento no figura como base). Riesgo residual **a consultar** |
| **C · Separar** | Las etiquetas sensibles quedan **solo en los productos**. En la ficha del cliente, solo las no sensibles. En el mostrador, la vendedora pregunta y filtra los productos aptos en el momento | Elimina el problema | Se pierde lo que pidió la dueña para esas etiquetas, que son justamente las más usadas en una dietética |

**Recomendación de la IA:** **B**, con la consulta legal antes del TP2. Si la consulta dice que no alcanza, se
pasa a C sin rediseñar nada (C es B con menos etiquetas). Afecta: `03` (RF-CLI-01/02/04, RF-NOV-03), `05`
(consentimiento en `CLIENTE.consiente_etiquetas` con su fecha; las etiquetas, en `CLIENTE_ETIQUETA`), D-006.

**Estado:** **D-022, decidida (Mati+Agus)** el 2026-11-06. Mati eligió B con dos condiciones: las
etiquetas del cliente son **opcionales** y se **mantiene el cruce** entre etiquetas del cliente y de los productos
(productos aptos, RF-CLI-06). Lo que se apaga es solo la **deducción automática** de etiquetas sensibles
(RF-CLI-04); el usuario las puede seguir cargando a mano con el consentimiento del cliente.

---

## 4. Permisos por rol

### 4.1 Roles y principios
| Rol | Quién | Principio |
|---|---|---|
| **V · Vendedor** | Vendedora | Lo mínimo para atender: vende, cobra, recibe mercadería, ve vencimientos. Nunca costos, deuda a proveedores ni dinero fuera de su turno (RN-COM-04, `06`, 4.3) |
| **A · Administrador** | Dueña | Todo lo del negocio, incluidas las correcciones (auditadas) |
| **S · Superadmin** | Agus | Configuración, usuarios y mantenimiento. Ve lo mismo que A (`06`, 4.3) |
| Sistema | Revisión diaria, respaldo | Cuenta técnica sin inicio de sesión; solo las operaciones programadas |
| Externos | Contador, proveedores, Payway | **No tienen usuario.** Reciben o entregan archivos (`06`, 5.2) |

**Principios de control de acceso** (los de `06`, 4.1 y 5.1, hechos operativos):
1. **El servidor decide** el permiso en cada operación y arma la respuesta según el rol (RNF-04). Un 403 se
   audita.
2. **Una persona, un usuario.** Tailscale autentica el equipo, no a la persona (`06`, 5.1).
3. **Menor privilegio también abajo:** la aplicación usa un usuario de MySQL **sin** permisos de estructura
   (sin `DROP`, `ALTER` ni `GRANT`); las migraciones usan otro, solo durante el mantenimiento; el respaldo usa uno
   de **solo lectura**. *(Propuesta de la IA)*
4. **Lo que hace S también se audita.** El acceso directo a la base, por fuera de la aplicación, se hace solo para
   mantenimiento, fuera del horario del local, y se anota en un registro de mantenimiento. *(Propuesta de la IA)*

### 4.2 Matriz
✔ = puede · ◐ = puede con límite (ver nota) · — = no puede (el servidor responde 403 y no manda el dato)

| Área | Operación | V | A | S | Nota |
|---|---|---|---|---|---|
| Venta | Vender, cobrar, consultar precio | ✔ | ✔ | ✔ | RF-VEN, RF-COB |
| Venta | Ver ventas | ◐ | ✔ | ✔ | V: las propias del día; una anterior solo para cobrarla (RF-VEN-08) |
| Venta | Descuento manual | ◐ | ✔ | ✔ | V: hasta el % configurado (15 %, D-40 (dudas)), por renglón y a toda la venta; siempre con motivo (RF-PRE-04) |
| Venta | Fecha del comprobante anterior a hoy | ◐ | ✔ | ✔ | V: solo ayer, con motivo; A S: cualquier fecha no futura, con motivo; nadie en un mes ya pasado al contador (RN-VEN-05, D-30 (dudas)) |
| Venta | Anular o corregir una venta | — | ✔ | ✔ | Con motivo y auditoría (RNF-05) |
| Caja | Abrir y cerrar su turno | ✔ | ✔ | ✔ | RF-CAJ. Al abrir, el esperado se ve después de cargar lo contado (D-27 (dudas)) |
| Caja | Cancelar o confirmar un cierre que empezó otra persona | — | ✔ | ✔ | V cancela o confirma solo el cierre que empezó ella (F1.2, M-14) |
| Caja | Corregir un turno confirmado, retiro a caja mayor | — | ✔ | ✔ | RF-CAJ-02/03 |
| Clientes | Buscar, crear ficha básica | ✔ | ✔ | ✔ | — |
| Clientes | Ver etiquetas y habituales | ✔ | ✔ | ✔ | Sin importes (RF-CLI-07); etiquetas según H-SEG-01 |
| Clientes | Confirmar o quitar etiquetas | ◐ | ✔ | ✔ | V: solo si consta el consentimiento (D-022) |
| Clientes | Ver historial con montos, cuenta corriente | ◐ | ✔ | ✔ | V: el saldo, solo al cobrar (RF-CLI-07) |
| Clientes | Habilitar o suspender cuenta corriente, límite | — | ✔ | ✔ | RF-CLI-08/09/11 |
| Clientes | **Anonimizar** (baja a pedido o de oficio) | — | ✔ | ✔ | Sección 2.2; con auditoría |
| Clientes | Exportar datos personales | — | — | — | **Nadie** desde la aplicación. Un pedido de acceso del titular (derecho que menciona el art. 6, inc. e) se responde con una vista imprimible de su ficha (A) |
| Stock | Ver stock, lotes y vencimientos; recibir mercadería | ✔ | ✔ | ✔ | Recepción sin costo para V (RF-COM-08). **Hoy recibir es solo de A S, con lote y vencimiento opcionales; la vendedora y la fecha obligatoria: F2.2 (D-12 (dudas))** |
| Stock | Aprobar promoción por vencimiento | — | ✔ | ✔ | RN-VTO-05 |
| Stock | Registrar baja por merma | ◐ | ✔ | ✔ | V: sin ver el costo, que calcula el servidor (S-ARQ-03, confirmado por Agus el 06/11; `03` v1.14, RF-VTO-10) |
| Stock | Ajuste por conteo | — | ✔ | ✔ | Motivo obligatorio, auditado (RF-VTO-15, RT-10) |
| Stock | Cargar el costo pendiente de una recepción | — | ✔ | ✔ | D-14 (dudas); V recibe sin costo (RF-COM-08, RN-COM-04). Se implementa en la Fase 2 |
| Stock | Corregir la fecha de un lote | — | ✔ | ✔ | Motivo obligatorio, auditado (RN-VTO-04); D-14 (dudas). Se implementa en la Fase 2 |
| Compras | Ver sugerencia, armar pedidos | ◐ | ✔ | ✔ | V: sin costos ni totales en pesos. Tanda 2 (D-11 (dudas)) |
| Compras | Costos, pagos a proveedores, gastos | — | ✔ | ✔ | RN-COM-04 |
| Precios | Confirmar precios, reglas de margen, colchón | — | ✔ | ✔ | RF-PRE-05 |
| Informes | Panel de números, informes, exportación al contador | — | ✔ | ✔ | RN-PAN-01, RF-VEN-10 |
| Integraciones | Importar Payway | — | ✔ | ✔ | — |
| Migración | Aprobar saldos de apertura | — | ✔ | ✔ | RF-MIG-01 |
| Migración | Ejecutar etapa de importación | — | — | ✔ | Solo con saldos aprobados; igual que `06` 4.2 (RT-14) |
| Tareas | Ver y marcar tareas | ✔ | ✔ | ✔ | RF-TAR-01 |
| Configuración | Parámetros (`PARAMETRO`) | — | ◐ | ✔ | A: los del negocio (colchón, márgenes, % de descuento). S: todos. Hoy A cambia el tope de la vendedora, el umbral del vuelto y las reglas de descuento por medio, con motivo y auditoría (D-43 (dudas)); si un parámetro nuevo es solo de S, se decide al crearlo (D-49 (dudas)) |
| Usuarios | Crear, desactivar, reiniciar contraseña | — | — | ✔ | Los usuarios se desactivan, no se borran (`05`, 6.4) |
| Auditoría | Consultar | — | ✔ | ✔ | Nadie la edita ni la borra |
| Mantenimiento | Respaldo manual, restaurar, actualizar | — | — | ✔ | Tanda 2 |

### 4.3 Sesión y contraseñas *(propuesta de la IA, a validar con Agus)*
| Control | Propuesta | Por qué |
|---|---|---|
| Contraseña | Mínimo 12 caracteres; sin reglas de composición; se guarda con **Argon2id** (o bcrypt si el stack del prototipo ya lo usa) | Recomendación de OWASP para el almacenamiento de contraseñas |
| Intentos fallidos | Bloqueo temporal tras 5 intentos seguidos | La red ya es privada (Tailscale); alcanza con frenar adivinanzas desde un equipo autorizado |
| Vencimiento de sesión | Por inactividad: **30 min** en la PC del mostrador; duración máxima: **12 h** | R-ARQ-12: la PC del mostrador la usan dos personas |
| Cierre de turno | Al confirmar el cierre de caja, la sesión se cierra | Evita vender con el usuario de otra |
| Revocación | S puede cerrar todas las sesiones de un usuario (por ejemplo, si se va la vendedora) | Art. 10 y R-ARQ-12 |
| Celular de la dueña | Mismas reglas, más bloqueo de pantalla del teléfono y quitar el equipo de Tailscale si se pierde | El equipo autorizado es el teléfono (`06`, 5.1) |

### 4.4 Qué guarda el navegador en la PC compartida *(TP2, implementado; D-53 y D-54 (dudas))*
Si una confirmación queda sin respuesta (sin red, error 5xx o sesión vencida, 401), la pantalla guarda el reintento
para no duplicar la operación ni perderla (`06` 2.3). Como la PC del mostrador la usan dos personas, se acota así:
- **Dónde:** en `sessionStorage` (se pierde al cerrar la pestaña), un lugar por tipo: venta, cobro, anulación y caja.
- **Atado al usuario:** se guarda con el usuario que lo generó. Si vuelve el mismo usuario, la pantalla muestra **qué
  se va a reintentar** (operación, pagos cargados o importe, cantidad de productos o comprobantes y hora) antes de
  "Reintentar la misma confirmación" o "Descartar"; el reintento usa la sesión actual y se corta si el usuario no
  coincide. Si entra otra persona, se borra y se le avisa que revise si se registró.
- **Qué contiene:** solo `POST` a rutas permitidas por tipo, y del cuerpo solo claves permitidas con formato válido:
  ids numéricos (por ejemplo `customerId`, `shiftId`, `skuId`), importes, cantidades, fecha, medio de pago de una
  lista cerrada, `installments` (un número), `idempotencyKey` y `quoteHash`. Son ids y números, no datos personales.
  **Nunca** motivos, referencias ni datos del cliente: si el cuerpo los trae, se guarda sin cuerpo y queda solo el
  aviso.
- **Lo que nunca se reenvía:** la anulación y la transferencia. De la anulación queda solo el aviso con la operación
  y la hora, **sin importe**. Entre las operaciones sin cuerpo, solo la transferencia guarda un importe (si es un
  decimal válido): **se acepta guardar el importe de una transferencia sin respuesta (solo administración)** hasta
  que se abre Caja; es un solo número, sin motivo ni identidad, y ayuda a encontrarla sin hacerla dos veces (D-54
  (dudas)).
- **Cuándo se borra:** con una respuesta definitiva, cuando la persona **confirma o descarta el aviso** en esa
  pantalla (abrirla no lo borra), o con el **logout** explícito. Con un 401 no se borra, para poder reintentar después
  de volver a entrar.
- **Riesgo residual aceptado:** alguien podría plantar a mano un pendiente con el usuario de otra persona; por eso el
  aviso muestra qué se reintenta antes del botón. La hora del aviso no es una garantía (se puede editar).

---

## 5. Amenazas

Análisis por los cruces de `06`, 5.1, con las categorías de STRIDE (suplantación, manipulación, repudio,
divulgación, denegación de servicio, elevación de privilegios). Los ejemplos son **ficticios**. La prioridad de
cada riesgo se fija en la tanda 3.

| ID | Tipo | Amenaza | Dónde (`06`, 5.1) | Control | Origen del control |
|---|---|---|---|---|---|
| T-01 | Suplantación | La vendedora vende o corrige con la sesión de la dueña que quedó abierta en la PC del mostrador | Cruce 1 | Sesión individual que vence por inactividad y se cierra con el turno (4.3) | `06` R-ARQ-12 |
| T-02 | Suplantación | Se pierde o roban un celular con Tailscale y la sesión abierta | Cruce 1 | Bloqueo de pantalla; S **quita el equipo** de Tailscale y **revoca las sesiones** del usuario (4.3) | IA |
| T-03 | Manipulación | El navegador manda un precio, descuento o total alterado | Cruce 1 | El servidor recalcula todo; lo del navegador es solo intención | `06` 4.1 |
| T-04 | Manipulación | Un archivo de Payway o Loguisoft malformado o con contenido inesperado | Cruce 2 | Validar antes de escribir, área de preparación, tamaño máximo, importación idempotente | `06` 5.1, F-3 |
| T-05 | Manipulación | La **planilla para el contador** abre con fórmulas: un texto cargado en el sistema que empieza con `=`, `+`, `-` o `@` se ejecuta como fórmula al abrirse | Salida al contador | Al exportar, toda celda de texto que empiece con esos caracteres se antepone con un apóstrofo. La planilla lleva solo totales (RF-VEN-10), así que el riesgo es bajo | IA |
| T-06 | Repudio | "Yo no hice esa corrección de caja" | Zona 3 | Auditoría de dinero, stock, precios y correcciones con quién, cuándo y por qué (RNF-05). La auditoría solo admite altas: nadie la edita, tampoco S | RNF-05, IA |
| T-07 | Divulgación | La vendedora obtiene costos o deudas llamando a la API directamente | Cruce 1 | La respuesta se arma según el rol en el servidor; pruebas de permisos (tanda 3) | `06` 4.3, RNF-04 |
| T-08 | Divulgación | Alguien lee el respaldo en el destino externo | Cruce 3 | Cifrado **antes** de salir; la clave no está en el destino (7.3) | `06` 5.1 |
| T-09 | Divulgación | Roban la PC servidor y leen el disco | Zona 3 | Cifrado del disco (8) | `06` R-ARQ-11 |
| T-10 | Divulgación | El sistema queda expuesto a internet (Funnel activado o un puerto abierto en el router) | Zona 2 | Funnel prohibido (D-019); MySQL solo local; revisión mensual (8) | `06` R-ARQ-06 |
| T-11 | Divulgación | Datos de clientes o etiquetas salen a un servicio externo | Cruce 4 | Solo números agregados (`06`, sección 7); las etiquetas nunca salen (D-022) | `06`, D-022 |
| T-12 | Denegación | **Ransomware** u otro malware cifra la PC servidor, **y también los respaldos** que puede alcanzar | Zona 3 | PC servidor de uso exclusivo (8); el destino externo guarda **versiones** que la PC no puede borrar (7.2); restauración probada (7.5) | IA |
| T-13 | Elevación | La vendedora se da permisos de administración | Zona 3 | Solo S crea usuarios y cambia roles; el rol se lee del servidor en cada operación | 4.2 |
| T-14 | Elevación | Una dependencia de npm comprometida entra con una actualización | Zona 3 | Versiones fijadas (archivo de bloqueo), revisión de vulnerabilidades antes de actualizar, los agentes nunca tocan producción | D-018, IA |
| T-15 | Error humano | En un mantenimiento, S borra o modifica datos por error | Zona 3 | Respaldo manual **antes** de cada mantenimiento o actualización; acceso directo a la base solo fuera de horario y anotado (4.1) | IA |

## 6. Fallos y continuidad
| ID | Fallo | Qué pasa con los datos | Qué se hace | Vuelta a la normalidad (objetivo) |
|---|---|---|---|---|
| F-01 | Corte de luz durante una venta | La venta en curso **no queda a medias**: o se confirmó entera o no existe (F-2). InnoDB se recupera solo al reiniciar | Se repite la venta si no aparece confirmada | Cuando vuelve la luz |
| F-02 | Corte de luz largo | Ninguno | **Ventas en papel** (talonario con fecha, productos, medio de pago) y se cargan al volver; con 15 a 20 ventas por día (S-DAT-01) es manejable | Al volver la luz, carga del papel en el día |
| F-03 | Corte de internet en el local | Ninguno | **Ventas en papel**, como en F-02. La contingencia por red local pasó a prioridad 2, a evaluar (D-024, red-team RT-22) | Al volver internet, carga del papel en el día |
| F-04 | **Se rompe la PC servidor** | Se pierde lo cargado desde el último respaldo (7.1) | Restaurar el último respaldo en la **PC del mostrador** (plan B) o en la de Agus, con el procedimiento escrito (7.5); cargar lo perdido desde los tickets y las liquidaciones de Payway | **Mismo día hábil** (propuesta, 7.1) |
| F-05 | Ransomware (T-12) | Igual que F-04 | Igual que F-04, desde una versión anterior al ataque, en un equipo limpio | Igual que F-04 |
| F-06 | El proceso Node.js se cae | Ninguno | Lo reinicia el gestor de procesos (`06`, R-ARQ-07) | Minutos |
| F-07 | Disco casi lleno | Riesgo de que fallen escrituras y respaldos | Aviso en el inicio para A y S por debajo de un umbral (propuesta: 10 % libre) | Antes de que falle |
| F-08 | Falla el respaldo diario | Riesgo de perder más de una jornada | Aviso en el inicio para A y S (`06`, 5.2) y respaldo manual ese día | Mismo día |
| F-09 | Una actualización rompe el sistema | Ninguno, si se hizo el respaldo previo | Volver a la versión anterior; si cambió la base, restaurar el respaldo previo | Antes de abrir el local (el mantenimiento es fuera de horario) |
| F-10 | Error de carga (venta, cobro o stock equivocados) | Queda auditado | Se **compensa**, no se edita (`05`, 6.4); la corrección la hace A | En el momento |
| F-11 | Cae la coordinación de Tailscale | Ninguno | Las conexiones existentes siguen (`06`, 2.1); no se pueden sumar equipos | Lo resuelve Tailscale |

## 7. Respaldo y restauración (RNF-07)

### 7.1 Objetivos
`03` (RNF-07) dejó para este documento la **pérdida máxima tolerable**.

| Objetivo | Propuesta de la IA (**confirmada por Agus el 2026-11-06**) | Por qué |
|---|---|---|
| **Pérdida máxima (RPO)** | **Una jornada**: respaldo completo al cierre de cada día y uno manual antes de cada mantenimiento | Con 15 a 20 ventas por día (S-DAT-01), lo perdido se vuelve a cargar desde los tickets y Payway en menos de una hora. Un esquema más fino (registro binario de MySQL copiado cada hora, que el manual describe como *"the set of incremental backups"*) baja la pérdida a minutos, pero suma algo más que mantener y que probar (RNF-11). Queda como **mejora opcional**: el registro binario se deja **activado** desde el inicio para poder adoptarla sin cambios |
| **Tiempo de recuperación (RTO)** | **El mismo día hábil**: restaurar en otra PC en **menos de 4 h** | El procedimiento se prueba cada tres meses (7.5, D-023); la PC del mostrador sirve de reemplazo |

**Decisión de Agus (2026-11-06):** "se puede perder como máximo un día de carga", y el sistema "tendría que volver el
mismo día". **Supuesto S-SEG-06:** esa jornada se vuelve a cargar desde los tickets y las liquidaciones de Payway
(Agus aceptó la pérdida de una jornada; la reconstrucción en sí no se probó).

### 7.2 Dónde se guardan las copias (regla 3-2-1)
La regla 3-2-1 pide *"three copies of your data (the original plus two backups) stored on two different types of
media … with one backup file kept off-site"* (U.S. Chamber of Commerce).

| Copia | Dónde | Para qué |
|---|---|---|
| 1 · Original | MySQL en la PC servidor | Operación |
| 2 · Local | Volcado cifrado en un **disco externo o segundo disco** conectado a la PC servidor | Restauración rápida (rotura de software, F-09) |
| 3 · Fuera del local | Volcado cifrado en un servicio en la nube, **con versiones** que la PC servidor no puede borrar | Robo, incendio, rotura física, ransomware (F-04, F-05) |

**Destino fuera del local (decide Agus):**
| Opción | A favor | En contra |
|---|---|---|
| (a) Almacenamiento de objetos con retención o versiones (tipo S3) | Automático; la retención impide borrar las copias desde la PC | Una cuenta más; costo **no cotizado** (con volcados de pocos MB se estima bajo, **supuesto S-SEG-05**) |
| (b) Nube que ya usa la dueña o Agus (Google Drive, OneDrive) con historial de versiones | Sin costo extra probable; conocida | La PC servidor queda con acceso a esa cuenta: hay que usar una cuenta o carpeta **solo para el respaldo**; revisar que las versiones resistan un borrado masivo |
| (c) Pendrive que se lleva a casa una vez por semana | Simple, sin cuentas | Depende de que alguien se acuerde; pérdida de hasta una semana |

**Recomendación de la IA:** (a) o (b) automáticos, y (c) **no** como única copia externa.

**Decisión de Agus (2026-11-06): opción (b), Google Drive.** Condiciones: una **cuenta o carpeta solo para el
respaldo** (la PC servidor no tiene acceso al resto de la cuenta) y el volcado **cifrado antes de subirlo** (7.3).
**A verificar en el TP2:** que el historial de versiones y la papelera de Drive permitan recuperar las copias si
se borran o se cifran todas desde la PC servidor (ransomware, F-05); si no alcanza, se suma la copia (c) o se pasa a (a).

### 7.3 Cifrado y clave
- El volcado se cifra **en la PC servidor, antes** de copiarse a 2 y 3 (`06`, 5.1). Herramienta a elegir en el
  TP2 (por ejemplo, age o GnuPG).
- **La clave no vive en la PC servidor sola ni en el destino.** Se guarda en el gestor de contraseñas de Agus y en
  una **copia impresa en sobre cerrado** en poder de la dueña. Sin la clave, el respaldo no sirve: este punto es tan
  crítico como el respaldo mismo.
- Si la clave se compromete (por ejemplo, se va alguien que la conocía), se cambia y se hace un respaldo completo
  con la clave nueva.

### 7.4 Cuánto tiempo se guardan las copias *(propuesta de la IA)*
| Copias | Se guardan |
|---|---|
| Diarias | 30 días |
| Mensuales (la del último día del mes) | 12 meses |
| Anuales (la del 31/12) | 10 años (alineado con el art. 328, sección 2.1) |

Una copia contiene datos de clientes que después se anonimizaron. Al restaurar una copia vieja, se vuelve a correr
la anonimización de los clientes dados de baja (registro de bajas en la auditoría) **y los borrados de etiquetas**
("etiquetas del cliente modificadas" o revocación del consentimiento, también en la auditoría), para que una copia
vieja no devuelva etiquetas que el cliente pidió borrar (red-team RT-17). La leyenda del art. 6 aclara que las copias
cifradas conservan datos por un tiempo. *(Propuesta de la IA.)*

### 7.5 Restauración probada
- **Antes de salir a producción** (TP2): simulacro completo de F-04, cronometrado.
- **Cada tres meses** (D-023; era mensual, red-team RT-23), fuera del horario: restaurar la última copia externa en otra PC y comparar contra la base
  viva: cantidad de ventas del último día, stock total de 5 productos al azar, saldo de 3 clientes y total del
  último turno de caja. Se anota en el registro de mantenimiento (fecha, quién, duración, resultado).
- **Procedimiento escrito** de una página (TP2): instalar, obtener la copia, descifrar, cargar, verificar, apuntar
  Tailscale al nuevo equipo.
- Si un simulacro falla, se trata como F-08: hasta corregirlo, el sistema **no tiene respaldo**.

### 7.6 Cómo se hace el volcado
- `mysqldump --single-transaction`: según el manual de MySQL, *"uses a consistent read and guarantees that data
  seen by mysqldump does not change"*, sin trabar lecturas ni escrituras. **Matiz del manual:** al empezar toma un
  bloqueo global breve y puede demorarse si hay actualizaciones largas en curso. Por eso corre **después del cierre**
  (lunes a viernes 20:30, sábados 13:30; propuesta).
- Usuario de MySQL **solo para el respaldo**, de lectura (4.1, principio 3).
- Registro binario activado (`--log-bin`, recomendado por el manual) para la mejora opcional de 7.1.

## 8. Endurecimiento de la PC servidor (controles obligatorios de `06`, 6.2)
| Control | Detalle | Verificación |
|---|---|---|
| **Cifrado del disco** | En Windows Pro: BitLocker. En Windows Home: el "cifrado de dispositivo" de Microsoft, que está disponible en Home si el equipo cumple los requisitos (TPM usable, WinRE configurado, Secure Boot). **Ojo:** con una cuenta local, no se activa solo. En Linux: el cifrado de disco de la distribución. Depende de S-ARQ-01 (sistema operativo, lo define Agus). La **clave de recuperación** se guarda como la del respaldo (7.3) | En la instalación y en la revisión mensual |
| **Uso exclusivo** | La PC servidor no se usa para navegar, correo ni como PC del mostrador | Revisión mensual |
| **Cuenta sin privilegios** | El proceso Node.js y MySQL corren con usuarios del sistema operativo sin permisos de administrador | Instalación |
| **MySQL solo local** | Escucha solo en la propia PC (`06`, 2) | Instalación y revisión mensual |
| **Tailscale** | Serve sí, **Funnel no** (D-019). Reglas de acceso de Tailscale para que los equipos solo lleguen al puerto HTTPS del servidor (función a verificar en el TP2) | Revisión mensual en la consola de Tailscale |
| **Router** | Sin puertos abiertos hacia la PC servidor | Instalación y revisión mensual |
| **Actualizaciones** | Del sistema operativo y del sistema, fuera del horario y con respaldo previo (T-15) | Registro de mantenimiento |
| **Energía** | **UPS: recomendada** para la PC servidor, el módem y el router, para soportar microcortes y apagar ordenadamente en un corte largo. Costo **no cotizado**; decide Agus | — |

**Revisión mensual** (lista de verificación de 10 minutos; el simulacro de 7.5 es trimestral): Funnel apagado, router
sin puertos abiertos, cifrado del disco activo, equipos de Tailscale que ya no se usan dados de baja, usuarios del
sistema que ya no corresponden desactivados, espacio en disco, último respaldo externo con fecha de ayer.

## 9. Contingencia por red local (prioridad 2, a evaluar: D-024)
> **Red-team (06/11, RT-22):** la contingencia se pasó a **prioridad 2, a evaluar** (D-024, modifica D-020). Hasta
> entonces, ante un corte de internet se vende **en papel** (F-02). Lo que sigue queda como diseño de referencia: los
> controles C-LAN son los mínimos si en algún momento se habilita.

Si se corta internet, la PC del mostrador entra al servidor por la red local, sin Tailscale (`06`, 2.1). Agus la
aceptó y dejó para este documento **resolver su costo de seguridad**.

**Costo de seguridad (sin controles):**
- Sin el túnel de Tailscale **no hay HTTPS**: las contraseñas y los datos viajarían sin cifrar por la red del
  local. Si los clientes usan el mismo wifi, cualquiera conectado podría verlos.
- El servidor pasa a escuchar en la red local: cualquier equipo conectado llega a la pantalla de inicio de sesión.
- Es un **segundo camino** de acceso que hay que mantener y probar, y que se usa pocas veces al año.

**Controles obligatorios para habilitarla** *(propuesta de la IA, a validar con Agus)*:
| ID | Control | Contra qué |
|---|---|---|
| C-LAN-01 | La PC del mostrador y la PC servidor se conectan por **cable** o por un wifi **separado** del de clientes (red de invitados en el router) | Que otro equipo del local vea el tráfico o llegue al servidor |
| C-LAN-02 | **HTTPS también en la red local**, con un certificado propio instalado como confiable en la PC del mostrador | Contraseñas y datos sin cifrar |
| C-LAN-03 | El firewall de la PC servidor acepta conexiones de la red local **solo desde la PC del mostrador** (dirección fija reservada en el router) | Cualquier otro equipo conectado |
| C-LAN-04 | El acceso por red local está **apagado por defecto**: lo activa la dueña o Agus durante el corte y se apaga al volver internet (o solo, al cabo de 12 h) | Dejar abierto un segundo camino permanente |
| C-LAN-05 | Activar y desactivar queda en la **auditoría**, con quién y cuándo | Repudio; saber cuándo estuvo abierto |
| C-LAN-06 | Se prueba **cada tres meses**, junto con el simulacro de 7.5 | Que el día del corte no funcione |
| C-LAN-07 | Durante el corte no se puede usar desde los celulares (no tienen el certificado ni la dirección permitida) | Ampliar la superficie sin necesidad |

Si alguno de C-LAN-01 a 03 no se puede cumplir en el local, la contingencia **no se habilita** y se vuelve a las
ventas en papel (F-02). **Supuesto S-SEG-07:** el router del local permite una red de invitados y reservar una
dirección fija (a confirmar con Agus).

---

## 10. Casos de prueba de seguridad y continuidad
Complementan los criterios de aceptación funcionales de `03` (CA-…), que ya cubren reglas de negocio. Formato
*dado / cuando / entonces*, con **datos ficticios** (RNF-12). Se corren en el TP2: los de permisos e integridad,
automatizados; los de respaldo y red local, como simulacro manual. **Cubre** indica la amenaza, el fallo o el
control que prueba.

### 10.1 Permisos y sesión
| ID | Dado / cuando / entonces | Cubre |
|---|---|---|
| CP-SEG-01 | *Dado* un usuario vendedora, *cuando* llama directo a la API de detalle de producto, sugerencia de compra, recepción y baja por merma, *entonces* ninguna respuesta trae costo, margen, precio sugerido ni totales en pesos de compras | T-07, RN-COM-04, `06` 4.3 |
| CP-SEG-02 | *Dado* un usuario vendedora, *cuando* pide el panel de números, la exportación al contador, la caja mayor o la cuenta corriente de un cliente fuera de un cobro, *entonces* recibe 403 y queda auditado | T-07, RN-PAN-01, RF-CLI-07 |
| CP-SEG-03 | *Dado* un usuario vendedora, *cuando* intenta aprobar una promoción, corregir un turno confirmado, cambiar un rol o habilitar la red local, *entonces* recibe 403 | T-13, 4.2 |
| CP-SEG-04 | *Dado* un pedido a proveedor armado por la vendedora, *cuando* lo copia como texto para WhatsApp (RF-COM-06), *entonces* el texto lleva productos y cantidades, **sin costos** | RN-COM-04 |
| CP-SEG-05 | *Dado* que la dueña dejó la sesión abierta en la PC del mostrador, *cuando* pasan 30 min sin uso, *entonces* la sesión se cierra; *y cuando* la vendedora confirma su cierre de caja, *entonces* también se cierra la suya | T-01, 4.3 |
| CP-SEG-06 | *Dado* 5 contraseñas erróneas seguidas, *cuando* se intenta la sexta, *entonces* la cuenta queda bloqueada por un tiempo y el intento queda auditado | 4.3 |
| CP-SEG-07 | *Dado* que S revoca las sesiones de un usuario, *cuando* ese usuario hace cualquier operación desde un equipo con sesión abierta, *entonces* recibe 401 | T-02 |
| CP-SEG-08 | *Dado* que la vendedora manda un precio o un total distinto del calculado, *cuando* confirma la venta, *entonces* el servidor usa su propio cálculo (o responde 409 si el precio cambió) | T-03, `06` 4.1 |

### 10.2 Datos personales (D-022 y anonimización)
| ID | Dado / cuando / entonces | Cubre |
|---|---|---|
| CP-SEG-09 | *Dado* un cliente ficticio **sin** consentimiento para etiquetas, *cuando* un usuario intenta guardarle "sin TACC", *entonces* se rechaza (400, regla de negocio: no se usa 422, D-4 (dudas); se implementa en F3.2); *y cuando* tiene ≥ 5 compras con 90 % de productos sin TACC, *entonces* **no** aparece la sugerencia | D-022 |
| CP-SEG-10 | *Dado* un cliente con consentimiento y compras con 85 % de productos "orgánico" (no sensible), *entonces* aparece la sugerencia; *si* el 85 % fuera "sin TACC" (sensible), *entonces* **no** aparece | D-022, RF-CLI-04 |
| CP-SEG-11 | *Dado* un cliente con etiquetas, *cuando* revoca el consentimiento, *entonces* sus etiquetas y sugerencias se borran y la auditoría registra "etiquetas borradas" **sin** nombrarlas | D-022, H-SEG-03 |
| CP-SEG-12 | *Dado* un cliente que pide la baja sin saldo, *cuando* la administración lo anonimiza, *entonces* nombre, DNI, teléfono, email y etiquetas desaparecen, sus ventas siguen sumando en los informes y el pedido se resuelve dentro de 5 días hábiles | 2.2 |
| CP-SEG-13 | *Dado* un cliente con saldo deudor, *cuando* se intenta anonimizarlo, *entonces* se rechaza con el motivo | 2.2 |
| CP-SEG-14 | *Dado* cualquier exportación del sistema (contador, informes), *cuando* se revisa el archivo, *entonces* no contiene etiquetas de clientes ni datos de clientes | 1.1, D-022 |
| CP-SEG-15 | *Dado* un producto cargado con el nombre `=1+1` (ficticio), *cuando* se exporta una planilla, *entonces* la celda se ve como texto, no como fórmula | T-05 |

### 10.3 Integridad y fallos
| ID | Dado / cuando / entonces | Cubre |
|---|---|---|
| CP-SEG-16 | *Dado* una venta en curso, *cuando* se corta la luz (se mata el proceso) antes de la confirmación, *entonces* al reiniciar no hay venta, ni movimiento de stock, ni cobro a medias | F-01, F-2 |
| CP-SEG-17 | *Dado* un reintento de confirmar la misma venta con la misma clave de idempotencia, *entonces* hay una sola venta | RNF-03, `06` 4.1 |
| CP-SEG-18 | *Dado* un archivo de Payway con columnas de más, una fila con fecha inválida y otro ya importado, *cuando* se importa, *entonces* no se escribe nada hasta revisar los errores y el ya importado no se duplica | T-04 |
| CP-SEG-19 | *Dado* que la PC estuvo apagada al horario del respaldo, *cuando* arranca, *entonces* hace el respaldo que faltaba antes de seguir (H-SEG-02) | F-08 |
| CP-SEG-20 | *Dado* que falla la copia al destino externo, *cuando* la dueña abre el inicio, *entonces* ve el aviso | F-08 |

### 10.4 Respaldo, red local y exposición (simulacros)
| ID | Dado / cuando / entonces | Cubre |
|---|---|---|
| CP-SEG-21 | *Dado* la última copia externa y la clave del sobre, *cuando* se restaura en la PC del mostrador, *entonces* en **menos de 4 h** coinciden: ventas del último día, stock de 5 productos, saldo de 3 clientes y último turno | F-04, 7.5 |
| CP-SEG-22 | *Dado* el destino externo, *cuando* se intenta borrar una copia desde la cuenta que usa la PC servidor, *entonces* la versión anterior sigue disponible | T-12 |
| CP-SEG-23 | *Dado* que se activa la red local, *cuando* se entra desde la PC del mostrador, *entonces* funciona por HTTPS; *y cuando* se entra desde un celular conectado al wifi, *entonces* no conecta; *y* a las 12 h se apaga sola | C-LAN-01 a 07 |
| CP-SEG-24 | *Dado* un equipo fuera de la red de Tailscale, *cuando* intenta abrir la dirección del sistema o el puerto de MySQL, *entonces* no responde | T-10 |
| CP-SEG-25 | *Dado* el disco de la PC servidor conectado a otra PC, *cuando* se intenta leer, *entonces* pide la clave de recuperación | T-09 |

## 11. Riesgos priorizados
Probabilidad e impacto: 1 = bajo, 2 = medio, 3 = alto. **Puntaje = P × I** (sin controles). Incluye los de `06`
(R-ARQ) que se tratan acá, para tener una sola lista.

| # | ID | Riesgo | P | I | Puntaje | Controles | Riesgo que queda |
|---|---|---|---|---|---|---|---|
| 1 | R-SEG-01 | Se rompe la PC servidor, la roban o la cifra un ransomware (R-ARQ-01, R-ARQ-11, T-12) | 2 | 3 | **6** | Respaldo 3-2-1 versionado, cifrado del disco, restauración trimestral, PC de reemplazo (7, 8) | Hasta una jornada de carga (7.1) |
| 2 | R-SEG-02 | **El respaldo existe pero no se puede restaurar** (clave perdida, copia corrupta, procedimiento olvidado) | 2 | 3 | **6** | Clave en dos lugares (7.3), simulacro trimestral (CP-SEG-21), procedimiento escrito | Bajo, si el simulacro se hace de verdad |
| 3 | R-SEG-03 | Una sola persona (Agus) sabe mantener y restaurar todo (R-ARQ-09) | 3 | 2 | **6** | Procedimiento escrito, revisión mensual de 10 min, la dueña tiene la clave del respaldo | Medio: aceptado por el tamaño del local |
| 4 | R-SEG-04 | Etiquetas de clientes tratadas como datos sensibles sin base legal suficiente (H-SEG-01) | 2 | 3 | **6** | D-022: consentimiento, sin deducción automática, nunca salen, borrado | **A consultar** antes del TP2; plan C listo |
| 5 | R-SEG-05 | Sesión ajena en la PC del mostrador (R-ARQ-12, T-01) | 3 | 2 | **6** | Vencimiento por inactividad, cierre con el turno, auditoría | Bajo |
| 6 | R-SEG-06 | La vendedora ve costos o finanzas por una falla de permisos (T-07) | 2 | 2 | 4 | Respuestas según rol en el servidor, CP-SEG-01 a 04 en cada versión | Bajo |
| 7 | R-SEG-07 | La contingencia por red local queda abierta o mal configurada (sección 9; prioridad 2, D-024: hoy no se habilita) | 2 | 2 | 4 | C-LAN-01 a 07, apagado automático a las 12 h, auditoría | Bajo; si no se cumplen los controles, no se habilita |
| 8 | R-SEG-08 | Corte de luz o de internet en horario (R-ARQ-02/03) | 2 | 2 | 4 | Transacción única, UPS (a decidir), red local, papel | Ventas cargadas tarde |
| 9 | R-SEG-09 | El respaldo no corre porque la PC se apaga al cerrar (H-SEG-02) | 3 | 1 | 3 | Respaldo al arrancar si falta (CP-SEG-19), aviso | Bajo |
| 10 | R-SEG-10 | Dependencia de npm comprometida (T-14) | 1 | 3 | 3 | Versiones fijadas, revisión antes de actualizar, D-018 | Bajo |
| 11 | R-SEG-11 | El sistema queda expuesto a internet (R-ARQ-06, T-10) | 1 | 3 | 3 | Funnel prohibido, router sin puertos, revisión mensual, CP-SEG-24 | Bajo |
| 12 | R-SEG-12 | Error de S en mantenimiento (T-15) | 1 | 3 | 3 | Respaldo previo, fuera de horario, registro de mantenimiento | Bajo |
| 13 | R-SEG-13 | Archivo de Payway o Loguisoft que rompe la importación (T-04) | 2 | 1 | 2 | Validación previa, área de preparación, idempotencia | Bajo |
| 14 | R-SEG-14 | Planilla para el contador con fórmulas (T-05) | 1 | 1 | 1 | Escapar celdas, solo totales | Muy bajo |
| 15 | R-SEG-15 | Se venden lotes vencidos o en tolerancia de freezer y la normativa alimentaria no lo permite (red-team RT-07/08) | 2 | 2 | 4 | Advertencia en el renglón y registro de quién vendió (RN-VTO-03); consulta pendiente (S-SEG-09) | **Aceptado por Agus** en el red-team |
| 16 | R-SEG-16 | La vendedora entra desde su celular fuera del local o fuera de horario (red-team RT-27) | 2 | 1 | 2 | Sesión individual que vence, permisos de vendedor (4.2), su equipo se da de baja en Tailscale al dejar el trabajo | **Aceptado** en el red-team |

**Lectura:** los cinco primeros (puntaje 6) son los que justifican el esfuerzo del TP2 en seguridad. Cuatro
dependen de **disciplina operativa** (simulacro, revisión mensual, clave guardada), no de código: si nadie hace el
simulacro, el diseño no los cubre. Por eso los criterios de aceptación (12) piden evidencia de que se hicieron.

## 12. Criterios de aceptación de seguridad (para salir a producción en el TP2)
| ID | Criterio | Evidencia |
|---|---|---|
| CA-SEG-01 | Pasan CP-SEG-01 a 20 | Reporte de las pruebas automatizadas |
| CA-SEG-02 | Se hizo el simulacro de restauración (CP-SEG-21) en menos de 4 h, con la clave del sobre | Registro de mantenimiento, cronometrado |
| CA-SEG-03 | La copia externa resiste un borrado (CP-SEG-22) | Captura del historial de versiones |
| CA-SEG-04 | Disco cifrado, MySQL solo local, router sin puertos abiertos y Funnel apagado (CP-SEG-24 y 25) | Lista de verificación de la sección 8 firmada por Agus |
| CA-SEG-05 | Si se habilita la red local: C-LAN-01 a 07 verificados (CP-SEG-23) | Lista de verificación |
| CA-SEG-06 | Leyenda informativa del art. 6 visible al crear la ficha del cliente, con los dos consentimientos (mensajes y etiquetas) | Captura de la pantalla |
| CA-SEG-07 | Consulta legal sobre D-022 (H-SEG-01) y sobre la inscripción de la base (S-SEG-02) hecha, con su respuesta registrada | Nota en `decisiones.md` |
| CA-SEG-08 | Migración probada **solo con datos ficticios** antes de la real; archivos crudos de Loguisoft borrados a los 90 días de conciliar | Registro de la migración (`05`, 6.4) |
| CA-SEG-09 | Usuarios: uno por persona, roles correctos, contraseñas cambiadas desde la inicial | Listado de usuarios revisado por la dueña |

## 13. Búsqueda de huecos (pedido de la consigna para el Día 8)
La IA revisó el diseño completo buscando lo que se escapa entre artefactos. Lo que **no** se pudo resolver dentro
de `08` va a quien es responsable del artefacto. El red-team del Día 9 hace una pasada más amplia.

| ID | Hueco encontrado | Gravedad | Qué se hace | Dónde · quién |
|---|---|---|---|---|
| H-SEG-01 | Etiquetas de cliente como datos sensibles | Alta | D-022 (decidida) | `03` (Agus), `05` (hecho) |
| H-SEG-02 | **El respaldo nocturno no corre si la PC se apaga al cerrar.** La revisión diaria tenía recuperación al arrancar (R-ARQ-08); el respaldo, no. Nadie definió si la PC servidor queda prendida de noche | Media | Igual que la revisión diaria: al arrancar, si el último respaldo completo tiene más de 24 h, se hace antes de abrir la venta (CP-SEG-19). Queda la pregunta a Agus: ¿la PC se apaga de noche? | **Hecho:** `06` v1.2 (2.2, R-ARQ-13) y `05` v1.4 · pregunta a Agus |
| H-SEG-03 | **La auditoría guarda lo que D-022 manda borrar.** Si la auditoría registra "se agregó *sin TACC* al cliente X", al revocar el consentimiento la etiqueta se borra pero queda en la auditoría por 10 años | Media | Los cambios de etiquetas de cliente se auditan **sin el valor** ("etiquetas del cliente modificadas", con quién y cuándo). Al anonimizar, la auditoría del cliente también se anonimiza (CP-SEG-11) | **Hecho:** `05` v1.4 (6.4) |
| H-SEG-04 | **La retención de la auditoría estaba "por definir"** (`05`, 6.4 la dejó para `08`) | Baja | Auditoría de operaciones: **igual que la operación** (10 años). Auditoría de accesos (inicios de sesión, 403, sesiones revocadas): **1 año**. *(Propuesta de la IA)* | **Hecho:** `05` v1.4 (6.4) |
| H-SEG-05 | **`04` (M-16) y el prototipo de `07` no reflejan D-022:** la pseudológica de la etiqueta sugerida no filtra las sensibles ni pide consentimiento, y la ficha del cliente no tiene el consentimiento para etiquetas | Media | Ajustar M-16 (agregar: saltear etiquetas sensibles y clientes sin consentimiento) y la ficha del cliente en el prototipo | `04` y `07` (Agus) |
| H-SEG-06 | **Los habituales revelan lo mismo que las etiquetas.** "Budín sin TACC" como habitual dice casi lo mismo que la etiqueta, y lo que lo revela son las **ventas con cliente**, que se guardan 10 años por obligación | Baja (residual) | **Riesgo aceptado** (red-team RT-15, que corrigió la justificación anterior): los habituales se muestran **solo con el consentimiento de etiquetas** (RN-CLI-06, decisión de Agus). Sí salen, **solo al propio cliente**: el resumen por email con los nombres de los productos (decisión de Agus: el cliente tiene que saber qué compró; con consentimiento de mensajes) y el comprobante. Se incluye en la consulta legal (CA-SEG-07) | Riesgo aceptado (RT-15) |
| H-SEG-07 | **Tensión entre seguridad y rapidez:** cerrar la sesión a los 30 min obliga a escribir la contraseña con clientes esperando (RNF-01, RNF-02) | Baja | Opción a evaluar con Agus en el TP2: volver a entrar con un PIN corto **del mismo usuario** en la PC del mostrador, y la contraseña completa solo al iniciar el día | TP2 · Agus |
| H-SEG-08 | **No hay un procedimiento ante incidentes** (robo de la PC o del celular, sospecha de acceso indebido) | Media | Pasos mínimos: (1) quitar el equipo de Tailscale; (2) revocar sesiones y cambiar contraseñas; (3) si se robó la PC, cambiar la clave del respaldo; (4) revisar la auditoría; (5) restaurar en otro equipo si hace falta; (6) consultar si hay que avisar a los clientes (en los artículos leídos de la Ley 25.326 no se encontró una obligación de notificar: **supuesto S-SEG-08**, a consultar) | Este documento y procedimiento escrito del TP2 |
| H-SEG-09 | **Datos de tarjeta en las liquidaciones de Payway:** no se sabe si el archivo trae números de tarjeta parciales | Baja | Al definir el formato (S-ARQ-04), no guardar ningún dato de la tarjeta: solo importe, fecha, arancel y lote de liquidación | TP2 (S-ARQ-04) |

---

## Supuestos de este documento
- **S-SEG-01** · El local puede o no estar obligado a llevar contabilidad (art. 320 del CCyC); no cambia el diseño
  (sección 2.1). A consultar con el contador.
- **S-SEG-02** · No se sabe si la base de clientes debe inscribirse en el Registro Nacional de Bases de Datos
  (arts. 21 y 24). A consultar.
- **S-SEG-03** · Los proyectos de reforma de la Ley 25.326 siguen sin sanción (verificado con publicaciones hasta
  junio de 2026).
- **S-SEG-04** · La PC servidor tiene **Windows**, probablemente **Pro** (Agus, 2026-11-06: "creo, no estoy
  seguro"). Si es Pro, el disco se cifra con BitLocker; si es Home, con el cifrado de dispositivo, si la PC cumple
  los requisitos (8). A confirmar por Agus mirando la PC.
- **S-SEG-05** · Los volcados de la base pesan pocos MB (por el volumen de S-DAT-01), así que el costo del destino
  externo es bajo. No se cotizó.
- **S-SEG-06** · Las ventas de una jornada se pueden reconstruir desde los tickets y las liquidaciones de Payway
  (7.1). Agus aceptó perder hasta una jornada de carga (2026-11-06); la reconstrucción no se probó.
- **S-SEG-07** · El router del local permite una red de invitados y reservar direcciones fijas (sección 9).
- **S-SEG-08** · En los artículos leídos de la Ley 25.326 no aparece una obligación de notificar incidentes a los
  titulares (H-SEG-08). No se revisó la reglamentación ni las resoluciones de la AAIP. A consultar.
- **S-SEG-09** · No se verificó si la normativa alimentaria permite vender un lote vencido o en tolerancia de
  freezer. Agus mantiene la venta con advertencia (RN-VTO-03) como riesgo aceptado (R-SEG-15). A consultar.

## 14. Red-team (Día 9)
> **Hecho el vie 06/11 por Mati y Agus juntos** (sesión conjunta, `2026-11-06_mati+agus.md`, I-3 a I-5), adelantado
> al sábado. Antes figuraba "lo hace Agus" (`2026-11-06_mati.md`, I-10); al hacerlo juntos se vuelve al reparto de
> D-011 (RT-18). La crítica la hizo **un revisor nuevo**: un agente aparte, sin el contexto de la conversación, con
> solo lectura de los artefactos y la guía de abajo. La clasificación de cada hallazgo la decidieron Mati y Agus.

**Qué pide la consigna (Día 9):** crítica adversarial sobre contradicciones entre diagramas, requisitos olvidados,
datos expuestos, casos límite, sobreingeniería y decisiones no fundamentadas; corregir y registrar cambios.
Resultado: registro de hallazgos, correcciones y decisiones que siguen abiertas.

**Guía propuesta (de la sesión de Mati, para usar o ajustar):**
1. Darle a la IA un rol explícito: evaluador que quiere bajarle la nota al TP; cada hallazgo con **cita exacta** del
   artefacto y la línea o sección.
2. Una pasada por cada tipo de problema, cruzando artefactos de a pares (por ejemplo `03`↔`04`, `04`↔`07`,
   `05`↔`06`, `07`↔`08`, `03`↔`08`), y contra `decisiones.md`.
3. Clasificar cada hallazgo (decisión humana): **real, se corrige** · **real, se acepta como riesgo** (con motivo)
   · **falso positivo, se descarta** (con motivo). Esta evaluación es la evidencia que más vale.
4. Incluir lo que ya quedó marcado para el red-team: H-SEG-06 (habituales como dato sensible residual) y la
   coherencia de D-022 con `03`, `04` (M-16) y `07` (H-SEG-05).

**Dónde se registra (regla 5, D-011):**
- Los hallazgos y su clasificación, en la bitácora de Agus (`2026-11-06_agus.md`), y se pasan a esta sección.
- Correcciones en `01`, `03`, `04`, `07`: las hace Agus. En `02`, `05`, `06`, `08`: Agus las deja anotadas como
  sugerencia (bitácora o `PENDIENTES.md`) y las aplica Mati, salvo que Mati lo habilite.
- Si un hallazgo cambia una decisión: `propuesto por Agus — falta Mati` en `decisiones.md`.

### Hallazgos
| ID | Tipo | Hallazgo (con cita) | Artefactos | Clasificación | Corrección / motivo | Estado |
|---|---|---|---|---|---|---|
| RT-01 | Contradicción | `03` no aplicaba D-022: "el sistema sugiere la etiqueta "sin TACC"" (CA-CLI-04) | 03, D-022 | Real, se corrige | Consentimiento de etiquetas y etiquetas sensibles en RF-CLI-01/02/04/06; ejemplo "orgánico" | Corregido (`03` v1.15) |
| RT-02 | Contradicción | M-16: "si proporción ≥ 80 %: sugerir E", sin consentimiento ni filtro de sensibles | 04, D-022 | Real, se corrige | Dos condiciones nuevas en M-16 | Corregido (`04` v1.2) |
| RT-03 | Contradicción / datos | El prototipo sugiere "Sin lactosa" (sensible) | 07, 05 | Real, se corrige | Ejemplo no sensible y estado del consentimiento | Corregido (`07` v3) |
| RT-04 | Requisito olvidado | Sin ficha de cliente (consentimientos, anonimizar, leyenda art. 6), cuenta corriente, Payway ni gastos | 07, 03, 08 | Real, se corrige (Agus: **todas** las pantallas que falten) | Pantallas nuevas en el prototipo | Corregido (`07` v3) |
| RT-05 | Datos expuestos | `06` §7: el asesor recibe "márgenes", y `08` 1.1: N2 "**nunca** sale en claro" | 06, 08, D-020 | Real, se corrige | Excepción explícita en 1.1 y nota en D-020 | Corregido (v1.2) |
| RT-06 | Caso límite | M-02 "entra hoy" / M-09 "hoy =": un día sin revisión pierde avisos y pedidos | 04, 06 | Real, se corrige | "Desde la última revisión completa", "todavía no se avisó" | Corregido (`04` v1.2) |
| RT-07 | Caso límite | FEFO: "lotes del producto con disponible > 0" incluye vencidos | 04, 03 | **Real, se acepta como riesgo** (Agus mantiene la venta con advertencia) | Riesgo y supuesto en M-03; se corrige con el conteo (RF-VTO-15) | Aceptado |
| RT-08 | No fundamentada | "Supuesto a verificar en `08`" (venta en tolerancia de freezer) nunca se trató | 03, 04, 08 | **Real, se acepta como riesgo** | S-SEG-09 y R-SEG-15 | Aceptado |
| RT-09 | No fundamentada | D-019 daba como hecho el "uso no comercial" que `06` marca como no confirmado; sin costo total | D-019, 02, 06 | Real, se corrige (error de la IA de Agus) | Texto de D-019; `06` 6.4 con umbral de cotización; `02` K3 | Corregido |
| RT-10 | Requisito olvidado | Sin ajuste ni conteo de stock ("pendiente de conciliar en un control de stock") | 03, 04, 05, 06, 08 | Real, se corrige | RF-VTO-15, `AJUSTE_STOCK`, operación y permiso | Corregido |
| RT-11 | Caso límite | Baja "vendido bajo costo" descuenta dos veces | 03, 05 | Real, se corrige | Se quita el motivo; la pérdida se mide desde las ventas | Corregido |
| RT-12 | Contradicción | Anular una venta pagada pasa por "con saldo", prohibido a consumidor final | 04, 05 | Real, se corrige | Revertir y anular en una operación (M-13) | Corregido (`04` v1.2) |
| RT-13 | Contradicción | El prototipo cobra −15 % con la promoción "sugerida" y al 20 % | 07, 03 | Real, se corrige | Promoción aprobada al 15 % | Corregido (`07` v3) |
| RT-14 | Contradicción | Migración: `06` "S" y `08` "A, S"; el prototipo muestra "Usuarios" a la dueña | 06, 08, 07 | Real, se corrige | A aprueba saldos, S ejecuta; sacar "Usuarios" del rol A | Corregido (`06`, `08`, `07` v3) |
| RT-15 | Datos expuestos | H-SEG-06: "se calculan, no se guardan" no protege; el detalle sale por email y comprobante | 08, 03 | Real, se corrige parcialmente | Habituales solo con consentimiento; el resumen **sí** lleva nombres (decisión de Agus) | Corregido; resto aceptado |
| RT-16 | No fundamentada | D-022 se apoya en un consentimiento que `08` §3 dice que podría no alcanzar | D-022, 08 | **Real, se acepta como riesgo** | D-022 condicionada a la consulta legal (CA-SEG-07) | Aceptado |
| RT-17 | Datos expuestos | Copias anuales por 10 años conservan etiquetas borradas | 08 7.4, D-022 | Real, se corrige | Al restaurar se reaplican también los borrados de etiquetas | Corregido (v1.2) |
| RT-18 | No fundamentada | "Lo hace Agus, adelantado" contra el plan "sáb 07/11, juntos" | 08, D-011 | Real, se corrige | Se hizo juntos; sección 14 y plan actualizados | Corregido (v1.2) |
| RT-19 | No fundamentada | Respaldo y C-LAN decididos sin ID en `decisiones.md` | 08, 06 | Real, se corrige (error de la IA de Agus) | D-023 (respaldo) y D-024 (red local) | Corregido |
| RT-20 | Estados | LEEME y DESIGN: "D-014 (falta Mati)"; `05`: revisión diaria "falta Agus" | 07, 05 | Real, se corrige | Estados actualizados | Corregido (`05`, `07` v3) |
| RT-21 | Versiones | Encabezados de `04` y `07` citan `03` v1.9 | 04, 07, 02 | Real, se corrige | Pasada de versiones | Corregido: `04` y `07` citan `03` v1.15; `05` y `06` sin referencias pendientes (Día 10) |
| RT-22 | Sobreingeniería | Red local con CA propia, firewall, red separada y simulacros, "se usa pocas veces al año" | 08 §9, D-020 | Real, se corrige | Prioridad 2, a evaluar; papel como contingencia (D-024) | Corregido |
| RT-23 | Sobreingeniería | "**Todos los meses** … restaurar la última copia" con un solo mantenedor | 08 7.5 | Real, se corrige | Trimestral y una antes de producción (D-023) | Corregido |
| RT-24 | Sobreingeniería | Prioridad 1 con 72 requisitos para un desarrollador | 03 §9, D-012 | Real, se corrige | Subconjunto "salida a mostrador", propuesto por partes y aceptado por Agus | Corregido (D-025, `03` v1.16) |
| RT-25 | Contradicción | `OBJETIVO_MENSUAL`, `PRODUCTO_ETIQUETA`, `OCURRENCIA_PROGRAMADA` sin módulo dueño | 05, 06 | Real, se corrige | Dueños asignados en `06` 3.1 | Corregido |
| RT-26 | No fundamentada | Lote obligatorio sobre S1 sin verificar | 01, 03, 04, 05 | Real, se corrige | Fecha obligatoria, lote opcional con lote interno; S1 a validar | Corregido |
| RT-27 | Datos expuestos | La vendedora entra desde su celular en cualquier lugar y horario | 06, 08 | **Real, se acepta como riesgo** | R-SEG-16 | Aceptado |
| RT-28 | Contradicción | Inicio "Budín sin TACC (2)" contra el detalle de vencimientos | 07 | Real, se corrige | Texto del inicio | Corregido (`07` v3) |
| RT-29 | Caso límite | Cobro en efectivo con el turno "en cierre" no definido | 04 | Real, se corrige | Se rechaza el efectivo en cierre (M-14) | Corregido (`04` v1.2) |
| RT-30 | Contradicción | RF-VTO-03 "por categoría" contra RN-VTO-02 con nivel producto | 03 | Real, se corrige | "Con excepción por producto" | Corregido (`03` v1.15) |

**Resumen:** 30 hallazgos. **Se corrigen 26** (2 de ellos en parte); **se aceptan como riesgo 4** (RT-07, RT-08,
RT-16, RT-27); **falsos positivos: ninguno**. Dos eran errores de la IA de esta sesión (RT-09, RT-19).

## Fuentes (consultadas el 2026-11-06)
- CCyC, art. 328 (fuente secundaria; coincide en dos sitios):
  https://www.conceptosjuridicos.com/ar/articulos/codigo-civil-y-comercial-articulo-328/ ·
  https://codigocivilonline.com.ar/articulo-328/
- Ley 25.326, texto (copia de la Universidad Nacional de Córdoba, impresa de Infoleg el 07/06/2023; conviene
  contrastar con Infoleg antes de la entrega):
  https://www.unc.edu.ar/sites/default/files/Ley-de-Proteccion-de-Datos-Personales-Nro-25326.pdf
- AAIP, inscripción de responsables de bases privadas:
  https://www.argentina.gob.ar/servicio/inscribir-un-responsable-de-bases-de-datos-personales-privadas
- Proyecto 1751-D-2026 (sitio del autor) y nota de IAPP (02/06/2026): https://leydedatospersonales.tech/ ·
  https://iapp.org/news/a/se-impulsa-un-nuevo-proyecto-de-reforma-del-r-gimen-de-protecci-n-de-datos-en-argentina
- OWASP, Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- MySQL 8.4, política de respaldo (`--single-transaction`, registro binario):
  https://dev.mysql.com/doc/refman/8.4/en/backup-policy.html
- Microsoft, cifrado de dispositivo en Windows (Home y BitLocker en Pro):
  https://support.microsoft.com/en-us/windows/security/encryption/device-encryption-in-windows
- U.S. Chamber of Commerce, regla 3-2-1 (02/10/2025): https://www.uschamber.com/co/run/technology/3-2-1-backup-rule
