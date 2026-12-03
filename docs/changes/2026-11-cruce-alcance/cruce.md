# Cruce de alcance y fechas · lo P0 que falta

> **Actualizado el 13/11/2026 con las decisiones de H0** (Agus con Mati: D-027 de `docs/tp1/decisiones.md`, D-60 a
> D-84 de `changes/2026-11-tp2-fase-0/dudas.md`, con las respuestas de Agus al PR #25), y el 03/12/2026 con D-149
> (convivencia desde principios de enero, supuestos confirmados). La sección 0 es el calendario vigente. Las secciones 1 a 7 son el
> cruce del 12/11, que sirvió para decidir; sus estimaciones siguen valiendo, pero el corte del 30/11 ya no aplica.
> No cambia código.

## 0. Calendario después de H0 (opción B + convivencia con importación diaria)

**Qué cambió el 13/11:**
- **Sin fecha fija.** Indecia arranca cuando esté terminado.
- **Convivencia con Loguisoft.** Loguisoft sigue siendo el sistema oficial y la carga diaria la hace un script (MIG-11).
- **Corte:** después de una semana completa sin diferencias en caja y stock, con la apertura de Payway (PAY-05).
- **Alcance:** la opción B del §6 (D-025 modificada por D-027). PAY-01 a 04 van en la tanda 2.
- **Respaldo:** con tarea programada de Windows. Ya no se suman las 8 a 16 h del respaldo en Node.
- **Infraestructura:** dos PC, la servidor prendida de noche y un solo usuario de Tailscale.

**Respuestas de Agus al PR #25 (D-79 a D-84 de dudas), que cambian el orden:**
- **El historial (MIG-04/05) va antes del corte**, no antes de la convivencia (D-79). Si entra en diciembre, mejor.
- **Antes de la primera importación:** disco cifrado, respaldo cifrado y F3.8 (D-80).
- **Antes del corte, no antes de la convivencia:**
  - la restauración probada (D-80);
  - la jornada simulada, que va la semana anterior al corte (D-82).
- **Antes de la convivencia** alcanza con una prueba del script con datos del día (D-82).
- **El corte evita la semana de fiestas**, y preferentemente coincide con un cambio de mes (D-81).
- **Las ~78 h de Agus son de construcción.** La operación de la convivencia, unas 3 h por semana, va aparte (D-83).

**Confirmado por Agus (13/11; anotado el 03/12, D-149 de dudas):**
- **La convivencia arranca unas 4 semanas antes del corte, a principios de enero.** En diciembre solo se construye.
- **Las ~3 h semanales de operación se suman** a las horas de construcción de Agus; no se descuentan.
- **Supuestos P1, P2 y P4 de `review.md`, confirmados** (ver §0.2 y §0.4); el P4, con matiz.
- **Regla de la convivencia (D-94, D-122, D-148):** en Indecia solo se cargan recepciones y bajas por merma, y las dos
  también en Loguisoft. En Indecia no se cargan documentos de compra, gastos ni pagos.

### 0.1 Horas, por etapa
| Bloque | Mis horas | Agus, antes de la convivencia | Agus, durante la convivencia (construcción) |
|---|---|---|---|
| F2 y F3 de la opción B (F2.1 a F2.4, F2.6, F3.1, F3.4 solo etiquetas A4, F3.6 solo impresión, F3.7, F3.8) | 31–44 | 9–14 | — |
| MIG de la opción B: 02, 03, 06, 07 y 08 antes; 09 y 10 durante | 4–7 | 5–8 | 2–3 |
| **MIG-11, importación diaria**, con la prueba con datos del día | 8–14 | 2–4 (exportación real, D-70 a D-77, tablas de clientes y vendedores) | — |
| **MIG-04/05, historial** (antes del corte, D-79) | 9–15 | — | 5–8 |
| Instalación: servicio, HTTPS, Tailscale, disco cifrado, respaldo cifrado, endurecimiento | 18–33 | 14–26 | — |
| Restauración de prueba, manual, capacitación y guion del corte (QA-04, GO-01) | 3–5 | — | 7–12 |
| INV-01/02 (la dueña cuenta y aprueba la apertura) y QA-03 (jornada simulada, la semana anterior al corte) | 2–3 | 4–6 | 2–3 |
| Ok de cada plan y lectura de resultados | — | 4–6 | 1–2 |
| **Total** | **75–121** | **38–64** | **17–28** |

- **Construcción de Agus, en total: de 55 a 92 h.** Las ~78 h alcanzan para el rango medio.
- **Operación de la convivencia, aparte (D-83):** unas 3 h por semana, para correr el script cada día, cargar las
  recepciones en Indecia (D-94) y comparar caja y stock una vez por semana. Se suman a las horas de construcción, no se
  descuentan (D-149).
- **MIG-11 depende de D-70 a D-77.** Las 8 a 14 h suponen que hay una exportación por cada cosa (ventas, cobros,
  compras), todas con un formato parecido al de la muestra.
- **Mi ritmo:** de 25 a 30 h activas por semana, como en la Fase 1, siempre que las decisiones no frenen.

### 0.2 Calendario según las horas de Agus
Desde el lunes 16/11. "Listo para el corte" quiere decir: construcción terminada, historial cargado, restauración
probada, jornada simulada hecha y al menos una semana completa sin diferencias.

> **Corrección (03/12, D-149):** la columna del medio es cuándo la construcción queda lista para la convivencia, no
> cuándo arranca. La convivencia arranca unas 4 semanas antes del corte, a principios de enero; en diciembre solo se
> construye.

| Agus por semana | Construcción lista para la convivencia | Listo para el corte | Corte con cambio de mes (D-81) |
|---|---|---|---|
| **10 h** | 12/12 a 30/12 | 24/12 a 19/01 | **01/02** |
| **15 h** | 03/12 a 15/12 | 11/12 a 28/12 | **01/02** (sin cambio de mes: de mediados de diciembre a principios de enero) |
| **20 h** | 30/11 a 13/12 (a este ritmo mi parte va a la par) | 07/12 a 23/12 | **01/02** (sin cambio de mes: mediados de diciembre, o principios de enero si cae en fiestas) |

- **El 01/01 cae en la semana de fiestas**, así que el primer cambio de mes posible es el **01/02**.
  - Con la preferencia del cambio de mes, **los tres ritmos llegan al 01/02**. A 10 h llega justo, en el peor caso.
  - Más horas solo adelantan el corte si se acepta cortar sin cambio de mes: con 20 h, a mediados de diciembre (o a
    principios de enero si cae en fiestas); con 15 h, de mediados de diciembre a principios de enero.
  - Lo deciden ustedes.
- **El historial entra en diciembre con 15 y 20 h.** Con 10 h, probablemente en enero, igual antes del corte.
- ~~**Un corte el 01/02 alarga la convivencia.** Con 10 h dura de 5 a 7 semanas; con 20 h, de 7 a 9.~~ **La
  convivencia dura unas 4 semanas, desde principios de enero (D-149).** Son unas 3 h por semana de operación de Agus,
  y Loguisoft sigue contratado mientras dure (D-60).
- **Supuestos de este calendario, confirmados por Agus (D-149):**
  - MIG-09 y MIG-10, el manual, la capacitación y el guion del corte (QA-04, GO-01) van durante la convivencia;
  - la semana sin diferencias corre en paralelo con lo que se construye durante la convivencia;
  - las ~3 h por semana de operación se suman a las 10, 15 o 20 h; no se descuentan.

### 0.3 Camino crítico
```
D-9 (dueña) ─► F2.1 ─► F2.2 ─► F2.3 (lotes y FEFO) ─► F2.4, F2.6
D-70 a D-77 + exportación real (Agus) ─┐
F2.3 ──────────────────────────────────┴─► MIG-11 + prueba con datos del día ───────────────────┐
F2.3 + F3.1 ─► F3.7 + INV-01/02 (la dueña cuenta) ─► apertura aprobada ──────────────────────────┤
Servir la web desde la API (yo) ─┐                                                             │
PC + MySQL + Tailscale (Agus) ───┴─► instalación ─► disco cifrado + respaldo cifrado ──────────┤
F3.8 (endurecimiento) ──────────────────────────────────────────────────────────────────────────┤
                                                                                                ▼
                                                                          convivencia (MIG-11 diario)
                                                                                                │
     MIG-04/05 (historial) ─┐                                                                   │
     restauración probada ──┼─► jornada simulada (semana anterior) ─► 1 semana sin diferencias ─┴─► corte + PAY-05
     manual y capacitación ─┘                                                   (cambio de mes, fuera de fiestas)
```
- **El camino más largo hasta la convivencia es D-9 → F2.1 → F2.2 → F2.3 → MIG-11.** F2.3 sigue siendo el riesgo
  técnico más alto, y el script lo necesita.
- **Lo que frena hoy, y es de Agus:**
  - **D-9**, con la dueña: sin eso no arranca F2.1;
  - **D-70 a D-77**, con la exportación real: sin eso no arranca MIG-11;
  - **los datos de la PC** (Windows, TPM, memoria y disco): sin eso no hay instalación.
- **Lo que puedo hacer mientras espero D-9** (no depende de vencimientos), en este orden:
  1. servir la web desde la API (OPS-04), que destraba la instalación;
  2. F3.8, endurecimiento;
  3. F3.1, clientes;
  4. el script de respaldo con tarea de Windows.

  Cada uno con su plan y tu ok, como siempre.

### 0.4 Riesgos de la convivencia
- **D-77 era el más serio.** Si solo se importan ventas y nadie carga a mano, el stock de Indecia solo baja y la
  comparación semanal da diferencias desde la primera semana. **Resuelto:** las recepciones y las bajas por merma se
  cargan en los dos sistemas (D-94, D-122); gastos y retiros, solo en Loguisoft (D-77, D-148).
- **Una convivencia larga cuesta.** Son semanas de operación de Agus (unas 3 h cada una) y de diferencias que hay que
  explicar. Con D-149 se acota a unas 4 semanas.
- **Datos reales sin restauración probada durante las primeras semanas:** se acepta porque Loguisoft es el oficial y el
  script puede volver a importar (D-80). **Confirmado (D-149), con matiz:** MIG-11 puede reimportar desde cero, pero
  solo antes del corte y con un respaldo justo antes.

> Base: `docs/PLAN_IMPLEMENTACION.md`, `docs/changes/2026-11-tp2-fase-0/plan.md` (F2 y F3), `docs/tp1/03` §9 (D-025),
> decisiones D-019 y D-023, y el informe del agente `asesor-infra` para la instalación (`infra-asesor.md`).

## Cómo se estimó

**Mis horas son de trabajo activo de la sesión.** Están calibradas con lo que llevó la Fase 1 (del 07/11 al 12/11).

- **Total:** unas 20 a 24 h activas, en 5 días de calendario, para F1.1 a F1.6, D-44, el pool, D-59 y UI-T, UI-14 y UI-C.
- **Ejemplos:**
  - F1.4 + F1.5: ~2–3 h activas;
  - F1.6: ~2 h;
  - D-44: ~2 h;
  - UI-14: ~1 h.
- **Lo que alargó el calendario fue esperar decisiones y revisiones, no mis horas.** Por ejemplo, D-44 llevó 30 h de
  calendario para 2 h activas.

**Las horas de Agus son aparte y no las puedo hacer yo:**
- decisiones del negocio y ok de cada plan;
- trabajo en la PC del local;
- corridas con datos reales;
- conciliación con la dueña;
- pruebas físicas (lector, impresora, celulares).

**Supuesto de capacidad:** el plan habla de unas 12 h semanales de Agus. Del 12/11 al 29/11 son unas 2,5 semanas, o
sea **unas 30 h de Agus**. Si la capacidad real es otra, cambia todo lo que sigue.

## 1. Funcionalidades (Fase 2 y Fase 3)

| ID | Qué | Mis horas | Horas de Agus | Depende de | Para el 30/11 |
|---|---|---|---|---|---|
| F2.1 | Tipo de vencimiento y umbrales | 1,5–2 | 0,5 (D-9 con la dueña) + ok del plan | **D-9** | Sí |
| F2.2 | Recepción del TP1 (vendedora sin costo, costo pendiente) | 3–4 | 0,5 | F2.1 | Sí |
| F2.3 | Stock por lote y FEFO, con lote de apertura "desconocido" | 6–8 | 1–1,5 (ver la conciliación de totales) | F2.2 | Sí (crítico) |
| F2.4 | Tareas y revisión diaria a las 6:00 | 3–4 | 0,5 | F2.3 | Sí |
| F2.5 | ABM de vencimientos y calendario | 2–3 | 0,5 | F2.3 | Movible |
| F2.6 | Baja por merma, informe y ajuste por conteo | 3–4 | 0,5 | F2.3 | Sí (el ajuste por conteo sirve para la apertura) |
| F2.7 | Recorrida guiada desde el celular | 1,5–2 | 0,5 (probar en el celular) | F2.5 | Movible |
| F2.8 | Motor de promociones y promoción por vencimiento | 4–6 | 0,5–1 | F2.4 | Movible |
| F3.1 | Clientes: cuenta corriente, DNI, ficha, consentimiento y auditoría `person.contacts.updated` | 3–4 | 0,5–1 (DNI duplicados en los datos reales) | — | Sí |
| F3.2 | Etiquetas de preferencia con consentimiento | 3–4 | 0,5 | F3.1 | Movible |
| F3.3 | Listas de precios con vigencia | 3–4 | 0,5 (**D-21**) | D-21 | Movible |
| F3.4 | Producto–proveedor, precio manual y etiquetas A4 | 4–5 | 1 (formato actual, impresora y lector) | ETQ-01 | Parcial: etiquetas A4 sí; producto–proveedor movible |
| F3.5 | Exportación al contador | 2–3 | 0,5 (formato con el contador) | — | Movible a la 1.ª semana de diciembre (el primer mes cerrado es noviembre de Loguisoft) |
| F3.6 | Celular y comprobante (cámara, impresión del ticket, bloqueo de stock negativo) | 3–5 | 1–1,5 (iPhone, Android, impresora) | — | Parcial: impresión sí; cámara movible si hay lector |
| F3.7 | Migración para salir (saldos y lotes de apertura, CLI, acta) | 5–8 | **4–8** (corrida real, conciliación con la dueña, acta) | F2.3, F3.1 | Sí (crítico) |
| F3.8 | Endurecimiento de seguridad (403 auditados, sesión, bloqueo, sin `DELETE /admin/users`, purga) | 3–4 | 0,5 | — | Sí (`08` §12) |
| F3.9 | Informe de diferencias de caja | 2 | 0,5 | — | Movible |
| **Total F2 + F3** | | **52–72** | **~14–19** | | |

## 2. Migración (MIG-*)

**Restricción que pesa en todas:** los agentes no ven datos reales (CLAUDE.md, regla 1). Para hacer un importador
necesito el formato de cada archivo, es decir columnas y tipos, y una muestra ficticia o anonimizada armada por Agus.
La corrida real, los rechazos y la conciliación los hace Agus.

| ID | Qué | Mis horas | Horas de Agus | Depende de | Para el 30/11 |
|---|---|---|---|---|---|
| MIG-02 | Inventario de exportaciones y cobertura | 0,5 (plantilla) | 1–2 | — | Sí (define el resto) |
| MIG-03 | Seis códigos vendidos sin catálogo y perfiles descartados | 0,5 | 0,5–1 | MIG-02 | Sí, si se carga historial |
| MIG-04 | Historial de ventas y cobros, compras y pagos, sin doble contabilización (RF-MIG-02) | 6–10 | 3–5 | MIG-02, MIG-03, formatos | **No entra** con todo lo demás: propongo diciembre (ver §6) |
| MIG-05 | Google Sheets: estructura, entradas y salidas, acreditaciones | 3–5 | 2–3 | formato | Movible (va con MIG-04) |
| MIG-06 | Conexión a Sheets/Drive o exportación final | 0,5 (decisión) | 0,5 | — | Sí: decidir "exportación final" y listo |
| MIG-07 | Aperturas de clientes, proveedores, cuentas, stock y Payway | dentro de F3.7 | dentro de F3.7 + INV-01/02 con la dueña | F2.3, F3.7 | Sí (crítico) |
| MIG-08 | Ensayo completo con repetición y reporte de rechazos | 1–2 | 2–3 | F3.7 | Sí |
| MIG-09 | Acceso y retención de Loguisoft después de la baja | 0,5 (texto) | 1 (hablar con Loguisoft) | — | Sí (es la vuelta atrás) |
| MIG-10 | Corte, delta y plan de vuelta | 1–2 | 1–2 | MIG-08 | Sí |
| MIG-11 | **Nuevo (13/11):** importación diaria desde Loguisoft durante la convivencia (D-61 a D-63, D-70 a D-78) | 8–14 | 2–4 + ~3 por semana de convivencia | F2.3, D-70 a D-77 | Ver §0 |
| **Total MIG** | | **13–21** (con MIG-04/05) · **4–7** (sin ellas) | **~12–19** · **~7–11** | | |

**Ligado a MIG-07 y fuera de tu lista, pero P0 en el plan:**
- **INV-01/INV-02:** conciliar los saldos heredados de stock (negativos, unidades fraccionadas) y crear la apertura de
  inventario. Lo decide y aprueba la dueña; sin eso, F2.3 crea lotes "desconocidos" sobre números que no cierran.
- **PAY-05:** la apertura de los pendientes de Payway, con datos reales el 30/11.

## 3. Instalación y operación (OPS-04, D-023, D-019, QA-04, GO-01)

> **13/11:** el respaldo va con tarea programada de Windows (D-027); se descartó pasarlo a Node después.

Resumen del informe del agente `asesor-infra`. El informe completo está en `infra-asesor.md`, en esta misma carpeta.

**Dos huecos del repo que hay que saber antes de planificar:**
1. **Hoy la app no se puede servir en producción.** En desarrollo, Vite le pasa `/api` a la API. En producción hace
   falta que la API sirva la web compilada y acepte el prefijo `/api`, como dice `06` §2 ("un solo proceso").
   - Es código nuevo, con una dependencia nueva del estilo `@fastify/static`.
   - Pasa por `revisor` y `seguridad`, porque toca las cookies y el origen.
   - Está en el camino crítico: sin esto no hay primera instalación.
2. **El programador del respaldo dentro de Node (`06` §2.2, H-SEG-02) no existe.** Las opciones:
   - hacerlo como está diseñado: suma de 8 a 16 h mías;
   - usar una tarea de Windows: más rápido, pero contradice lo aceptado por Mati;
   - la variante intermedia: tarea de Windows para el 01/12 y Node en las primeras semanas, registrado como temporal.

| Ítem | Mis horas (repo) | Horas de Agus (en el local) | Qué hace Agus |
|---|---|---|---|
| OPS-04: servir la web desde la API, `.env.example` de producción, script de instalación, servicio de Windows, verificación de salud, primera instalación | 10–18 | 5–9 | Windows actualizado, sin suspensión, cuenta sin privilegios, Node 24, MySQL 8.4 nativo solo en 127.0.0.1, servicio, `auth:bootstrap` |
| Respaldo D-023: script de `mysqldump`, cifrado y Drive; restauración; consultas de verificación | 5–9 (con tarea de Windows) · +8–16 (en Node) | 6–10 | Cuenta de Google solo para el respaldo, par de claves (la privada fuera de la PC), programar, CP-SEG-22, **simulacro CP-SEG-21 en otra PC, en menos de 4 h** |
| Tailscale D-019: guía, borrador de la política de acceso, CP-SEG-24 | 2–4 | 3–6 | Cuenta y plan, Serve con HTTPS, Funnel apagado, modo desatendido, equipos y celulares con la dueña y la vendedora |
| Endurecimiento (`08` §8): listas para firmar | 1–2 | 3–5 | Disco cifrado, router sin puertos, firewall, uso exclusivo |
| QA-04 y GO-01 (instalación): manual de una página, guion del ensayo y del corte, criterio de "no salimos" | 3–5 | 4–8 | Capacitación, ensayo de corte completo, limpieza, aprobación de la dueña |
| **Total** | **21–38** (29–54 con el respaldo en Node) | **21–38** | |

**Hitos que propone el asesor:**

| Fecha | Hito |
|---|---|
| 13/11 | H0: decisiones y datos de la PC |
| 14–16/11 | H1: PC lista |
| 18/11 | H2: primera instalación con datos ficticios |
| 20/11 | H3: primer respaldo automático (confirmar si el 20/11 es feriado) |
| 23/11 | H4: restauración de prueba |
| 24–26/11 | H5: ensayo de corte |
| 27/11 | H6: congelamiento y decisión |
| 30/11 | Corte |

**Decisiones que frenan, todas de Agus:**
- **D-OPS-1:** qué PC, qué edición de Windows y si tiene TPM;
- **D-OPS-2:** WinSW o NSSM para el servicio;
- **D-OPS-3:** MySQL nativo, que es lo que recomienda el asesor;
- **D-OPS-4:** si la PC queda prendida de noche;
- **D-OPS-5:** cómo llega el código a la PC;
- **D-BK-1 a 5:** herramienta de cifrado (recomienda age), forma de subir a Drive, dónde corre el respaldo, a qué hora y en qué PC se hace el simulacro;
- **D-TS-1 a 3:** plan de Tailscale (Standard, USD 24 por mes según D-019; releer los precios), cuenta y usuarios;
- **D-HW-1:** **si hay dos PC en el local.** Con una sola no se cumple el "uso exclusivo" ni hay PC para el simulacro;
- **D-HW-2 y 3:** UPS y qué hacer si la PC no se puede cifrar;
- **D-GO-1:** base de ensayo aparte;
- **D-GO-2:** si Loguisoft sigue contratado en diciembre como plan B.

**Lo que, si se mueve, contradice algo ya decidido** (lo decide Agus, y en algunos casos con Mati):
- salir sin la restauración de prueba (D-023, CA-SEG-02);
- el disco sin cifrar (CA-SEG-04);
- usar la PC servidor también como mostrador (`08` §8);
- el respaldo con tarea de Windows en lugar de Node (`06` §2.2, H-SEG-02).

## 4. Dependencias (camino crítico)

```
D-9 (dueña) ─► F2.1 ─► F2.2 ─► F2.3 ─┬─► F2.4 ─► (F2.8)
                                      ├─► F2.6 (ajuste por conteo) ─┐
INV-01/02 (la dueña) ──────────────────┤                              │
F3.1 ─────────────────────────────────┴─► F3.7 / MIG-07 ─► MIG-08 ─► MIG-10 ─► GO-01
F3.8 ───────────────────────────────────────────────────────────────────────────► GO-01
Servir la web desde la API (yo) ─┐
PC + Tailscale + MySQL (Agus) ───┴─► primera instalación ─► respaldo ─► restauración de prueba ─► QA-03/QA-04 ─► GO-01
```

- **El camino crítico es F2.1 → F2.3 → F3.7 → ensayo de corte**, más la conciliación de saldos con la dueña. En paralelo
  corre la instalación en la PC, que depende de Agus y no de mí.
- **F2.3 es el riesgo técnico más alto:** cambia cómo se calcula el stock, con una migración de datos que se concilia
  antes y después.
- **El ensayo de corte (GO-01, 24 a 26/11) necesita la tanda 1 terminada.** Las funcionalidades que se queden tienen
  que estar mergeadas hacia el **23/11**, no hacia el 30/11.
- **Decisiones que frenan hoy:**
  - D-9 (tipos de vencimiento con la dueña);
  - D-21 (listas con recargo);
  - qué PC y qué plan de Tailscale;
  - la cuenta de Google Drive para el respaldo;
  - si el historial (RF-MIG-02) entra el 30/11 o después.

## 5. ¿Entra todo antes del 30/11? (12/11; reemplazado por §0)

**No. Con el alcance completo no entra, y con la opción recortada (B) entra solo si Agus le dedica mucho más tiempo.**

| | Mis horas | Horas de Agus |
|---|---|---|
| F2 + F3 completas | 52–72 | 14–19 |
| MIG completo | 13–21 | 12–19 |
| Instalación y operación (§3, respaldo con tarea de Windows) | 21–38 | 21–38 |
| QA-03 (jornada simulada) e INV-01/02 (apertura de stock con la dueña) | 2–3 | 6–9 |
| Ok de cada plan y lectura de resultados (~15 funcionalidades) | — | 7–10 |
| **Total del alcance completo** | **88–134** | **60–95** |
| **Total de la opción B (§6)** | **58–91** | **46–78** |

- **Capacidad de Agus:** unas 30 h hasta el 29/11, a 12 h por semana. Ni la opción B entra en eso: pide entre 18 y
  30 h por semana durante dos semanas y media.
- **Capacidad mía:** al ritmo de la Fase 1, de 4 a 5 h activas por día, son unas 70 h hasta el 29/11.
  - La opción B entra justo.
  - El alcance completo no entra.
  - Lo que cambia la cuenta es la fecha: para el ensayo del 24/11, el código tiene que estar listo el 23/11, y en 11 días
    entran unas 45 a 55 h.
- **El cuello de botella son las horas de Agus en el local y sus decisiones, no el código.** En la Fase 1, las 2 h
  activas de D-44 llevaron 30 h de calendario, esperando decisiones.

## 6. Qué recortaría o movería (12/11; **se aprobó la opción B**, D-027, con convivencia en lugar de corte directo)

**Opción B: salir el 01/12 con lo indispensable y mover lo demás a las dos primeras semanas.**
Sirve solo si Agus puede dedicar unas 20 a 25 h por semana hasta el 30/11 y las decisiones de H0 se toman el 13/11.

**Queda para el 30/11:**
- F2.1, F2.2, F2.3, F2.4 y F2.6;
- F3.1;
- F3.4, solo las etiquetas A4;
- F3.6, solo la impresión del ticket;
- F3.7 y F3.8;
- MIG-02, 03, 06, 07, 08, 09 y 10;
- INV-01/02 y PAY-05;
- lo indispensable de instalación del §3: servicio, HTTPS, disco cifrado, respaldo diario cifrado, restauración
  probada, usuarios y manual.

**Se mueve a las semanas 1 y 2 de diciembre:**
- F2.5, F2.7 y F2.8;
- F3.2, F3.3, F3.5 y F3.9;
- de F3.4, la parte de producto–proveedor; de F3.6, la cámara;
- MIG-04 y MIG-05: el historial se carga en diciembre, sin descontar stock ni generar cobros (RF-MIG-02);
- ~~el respaldo dentro de Node~~ (descartado por D-027: queda con tarea de Windows): el 01/12 va con tarea de Windows y pasa a Node en las primeras semanas. Esto tiene que
  aceptarlo Mati, por H-SEG-02;
- del §3: la copia 2 en disco local, el borrado automático de copias viejas y la UPS.

**Lo que cambia:**
- **D-025:** pasan de la tanda 1 a "primeras semanas" RF-VTO-04/05/07/11, RF-PRE-01/02/03, RF-CLI-01/02/07, RF-VEN-10
  y RF-MIG-02. **Es una decisión de Agus y Mati;** yo no la tomo.
- **Riesgos:**
  - sin historial, los informes y el stock mínimo dinámico arrancan vacíos las primeras semanas, y mientras tanto se
    consulta Loguisoft en modo lectura (MIG-09);
  - el ensayo de corte se hace con el código justo, sin margen para una segunda vuelta.

**Opción A (la que recomiendo si Agus no llega a 20 h por semana): mover la salida a mediados de diciembre.**
- **Fechas:** uso en el local alrededor del 15/12 y corte la víspera.
- **Alcance:** la tanda 1 completa, salvo, si hace falta, el historial (MIG-04/05), que igual puede ir después.
- **Costos:**
  - otro mes de Loguisoft;
  - se corre la fecha de Payway (PAY-05), que el plan ya ata a la fecha de salida.
- **Ganancias:**
  - un ensayo de corte con margen para repetirlo;
  - la restauración probada sin apuro;
  - el respaldo en Node como está diseñado.

**Opción C: transición gradual,** con Loguisoft y el sistema en paralelo una o dos semanas. No la recomiendo: duplica
la carga en el mostrador de un local de tres personas y genera diferencias entre los dos sistemas.

**Decisión que conviene tomar el 13/11 (H0),** porque la mitad del calendario del §3 depende de ella: A o B, y en B,
cuántas horas por semana puede poner Agus.

## 7. Otros P0 del plan que no estaban en tu lista

Conviene confirmar si siguen siendo P0 o si los cubre otra cosa:

| ID | Qué | Comentario |
|---|---|---|
| PAY-01 a PAY-04 | Comisiones, liquidaciones y conciliación de Payway | RF-PAY-01 está en la tanda 2 (D-025). Propongo dejar solo PAY-05 (apertura) para el 30/11 |
| CTA-04, PER-04, PER-06 | Consulta de movimientos, alta de cuenta corriente, estado de cuenta | En parte los cubre F3.1 |
| REP-05 | Reportes y exportaciones con los permisos de la API | Va con F3.5 y F3.8 |
| QA-01 a QA-03 | Pruebas de dinero y stock, tres usuarios, jornada simulada | QA-03 es condición del plan para salir: 2–3 h mías y 3–4 de Agus con la dueña y la vendedora |
| UX-03, UX-05 | Prueba del mostrador y validación con la dueña y la vendedora | Van dentro de QA-03 y QA-04 |
| OPS-07 | Monitoreo y procedimiento de incidente | Ver §3 |
| GO-02 | Seguimiento de los primeros turnos | Después del 01/12 |
