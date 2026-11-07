# 02 · Alternativas y decisión inicial

> Estado: **v1.2, decidido** · Responsable: Mati (D-011) · Versión: v1.2 (2026-11-06; v1.2: K3 de D y S-ALT-04 cerrados con `06`, 6.4, red-team RT-09) · antes: v1.1 (2026-11-05; v1.1: D-015 ratificada y S-ALT-01/02 confirmados por Agus en la sesión conjunta con Mati)
> Decisión resultante: **D-015, `decidido (Mati+Agus)`** (ver `decisiones.md`).
> Bitácora: `cowork/bitacora/2026-11-05_mati.md` (I-1 a I-3).

## Nota de contexto (honestidad del proceso)
- Este artefacto corresponde al Día 2, pero se escribió el 05/11, **después** de `03-requisitos`,
  `04-logica` y `07-interfaz` (orden flexible, D-010).
- El prototipo de Agus (antecedente declarado, D-003) ya había tomado un camino: **desarrollo propio**
  (monolito modular React/TS + Node/Fastify + MySQL/Prisma). Ese camino **no estaba decidido
  formalmente** por el equipo: D-003 dice que las decisiones del prototipo se ratifican o se pulen en co-work.
- Riesgo asumido: que este documento quede como justificación a posteriori. Para mitigarlo, los
  criterios salen de `01-problema.md` (no del prototipo), las alternativas de mercado se buscaron con
  productos reales y se registra dónde el desarrollo propio **pierde**.
- Alcance: acá se compara el **enfoque de solución**. Base de datos y arquitectura se eligen en
  `05-datos` y `06-arquitectura`.

## Criterios (de `01-problema.md`)
| ID | Criterio | Origen |
|---|---|---|
| K1 | Cubre la prioridad 1, sobre todo **stock por lote con vencimiento y alertas** | Problema 1, O1 |
| K2 | Cubre lo que el sistema aporta de propio: conservación de frescos, sugerencia de compra por proveedor, preferencias de cliente, pedidos programados | Problemas 2 y 3, O2, O3 |
| K3 | Costo mensual menor al del sistema actual | O5, S5 |
| K4 | Capacidad de adaptarse al negocio (y de sumar análisis o IA) | Problema 4 |
| K5 | Tiempo hasta poder usarlo | — |
| K6 | Esfuerzo y riesgo de mantenimiento (Agus solo) | S5 |
| K7 | Dependencia del proveedor y control sobre los datos | Problema 4, Día 8 |

## Alternativas descartadas de entrada
- **A. Seguir con Loguisoft y complementar con una planilla.** Descartada: no resuelve el problema 4
  (sistema cerrado) y obliga a cargar dos veces (ventas en Loguisoft, lotes en la planilla), justo en
  el mostrador con clientes esperando. **Confirmado por Agus:** Loguisoft, en el plan que usan, no maneja lotes
  ni vencimientos (S-ALT-01).
- **E. Híbrido: Loguisoft para ventas y caja + módulo propio.** Descartada: sin integración con
  Loguisoft, el stock por lote no se descuenta con cada venta, y sin eso las alertas de vencimiento no
  son confiables. Además se mantiene el costo de Loguisoft más el del módulo propio.

## Alternativas comparadas

### B. Comprar un sistema de gestión del mercado (SaaS)
Se relevaron dos sistemas argentinos en la nube (consultados el 2026-11-05):

| | Dietaly (para dietéticas) | Commercy (comercio general) |
|---|---|---|
| Lotes y vencimientos | **No** (solo alerta de stock bajo) | **Sí**, desde el plan Professional: "Cargá la mercadería por lote con su fecha y el sistema te avisa antes de que venza" |
| Granel por peso | Sí ("por peso, por unidad o fraccionado") | No lo menciona |
| Cuenta corriente / caja | Sí / Sí | Sí (Professional) / Sí |
| Plan que alcanza para ~2.000 productos y 3 usuarios | Profesional, USD 99/mes (hasta 2.000 productos: en el límite) | Professional, USD 79/mes (precio de lanzamiento) |

- **Beneficios:** disponible ya (prueba gratis de 14 días en ambos); sin desarrollo; soporte del proveedor.
  Commercy resuelve K1 desde el primer día.
- **Límites:** ninguno de los dos menciona conservación de frescos, sugerencia de compra por proveedor
  ni preferencias de cliente (K2). No se adaptan al negocio (K4). Commercy: granel por peso sin confirmar.
- **Dependencias:** el proveedor (precios en USD, "de lanzamiento"; continuidad del servicio); migración desde Loguisoft.
- **Riesgos:** aumento de precio; los datos quedan en el proveedor (exportación limitada o solo al
  cancelar, en el caso de Dietaly); repetir el problema 4 con otro sistema cerrado.
- **Costo de Loguisoft (S-ALT-02, Agus):** costo mensual actual (dato del negocio). La comparación con B (en USD) queda sin convertir hasta tener una cotización verificada y citada.

### C. Herramienta sin código (AppSheet sobre planilla o base propia)
- **Beneficios:** Agus la arma sin programar todo; app web y celular incluidas; costo bajo
  (USD 5 / 10 / 20 por usuario por mes; Core viene en la mayoría de los planes pagos de Google Workspace).
  Más adaptable que B (K4 parcial).
- **Límites:** según la tabla de la página oficial, Starter y Core admiten **2.500 filas por base de datos**
  (lectura nuestra de la tabla, **a confirmar**): no alcanza para ~2.000 productos más el historial de
  ventas desde 2025. Obligaría al plan Enterprise Plus (USD 20/usuario/mes) o a una base externa.
  Lógica compleja (precio sugerido con jerarquía de margen D-013, conciliación Payway, sugerencia de
  compra) se vuelve difícil de expresar y de probar.
- **Dependencias:** Google (cuenta Workspace o Cloud Identity); conectores según plan.
- **Riesgos:** quedar a mitad de camino (plataforma cerrada para lo difícil); el trabajo hecho en el
  prototipo React/Node no se aprovecha; cambios de precio (un sitio de terceros reporta una suba del
  plan superior en febrero de 2026, **sin confirmar** en la fuente oficial).

### D. Desarrollo propio (camino del prototipo)
- **Beneficios:** cubre K1 y K2 tal como están diseñados en `03` y `04`; adaptable (K4) y abierto a
  análisis o IA; los datos quedan bajo control del negocio (K7). Aprovecha el prototipo, que ya
  implementa autenticación, catálogo, caja/turnos, ventas/cobros y compras/gastos (D-003).
- **Límites:** es la opción **más lenta** para llegar al mostrador (K5): falta implementar vencimientos,
  alertas y lo propio del TP1. Hay que resolver hosting, backups y seguridad (`06` y `08`).
- **Dependencias:** Agus como único desarrollador y mantenedor; hosting (costo **supuesto**, se cierra en `06`).
- **Riesgos:** **una sola persona** sostiene el sistema (si Agus no puede, nadie lo mantiene); atraso
  del TP2 mientras sigue la pérdida por vencimiento; sobreingeniería por el alcance completo (D-008).

## Comparación
Escala: ✔ cumple · ◐ parcial · ✘ no cumple · ? sin datos.

| Criterio | B. Mercado (Commercy / Dietaly) | C. Sin código (AppSheet) | D. Desarrollo propio |
|---|---|---|---|
| K1 Lotes y vencimientos | ✔ Commercy / ✘ Dietaly | ◐ se puede armar | ✔ diseñado (`03`, `04`) |
| K2 Frescos, compras por proveedor, preferencias | ✘ | ◐ difícil de expresar | ✔ diseñado |
| K3 Costo mensual | ? USD 79–99 contra costo mensual actual (dato del negocio) de Loguisoft (sin convertir) | ◐ bajo si entra en Core; si no, USD 20/usuario | ✔ USD 24/mes (Tailscale Standard, 3 usuarios), sin hosting; menor que Loguisoft mientras el dólar esté por debajo de cierto valor (`06`, 6.4) |
| K4 Adaptable | ✘ | ◐ | ✔ |
| K5 Tiempo hasta usarlo | ✔ inmediato | ◐ semanas | ✘ el más lento |
| K6 Mantenimiento | ✔ el proveedor | ◐ Agus, con menos código | ✘ todo en Agus |
| K7 Control de datos | ✘ en el proveedor | ◐ en Google | ✔ propio |

## Decisión inicial (D-015, decidida por Mati y Agus el 2026-11-05)
**D. Desarrollo propio**, ratificando el camino del prototipo. Argumentos:
1. Es la única opción que cubre K2, que es justamente lo que el sistema aporta frente a lo que existe
   (sección "Antecedente" de `01`).
2. B resuelve vencimientos (Commercy), pero repite el problema 4 con otro sistema cerrado; C choca con
   límites de datos y de lógica en los mismos módulos que hacen falta.
3. El prototipo ya cubre buena parte de lo que exige el reemplazo de Loguisoft.

**Lo que se acepta perder:** D es la más lenta (K5) y concentra todo en Agus (K6).
**Mitigaciones:**
- **Plan de contingencia:** si el TP2 se atrasa y la pérdida por vencimiento sigue, evaluar Commercy
  (u otro SaaS con lotes) como solución transitoria, probando antes la venta a granel en la prueba gratis.
- Riesgo de una sola persona: documentación y backups se tratan en `06` y `08`.
- Sobreingeniería: el TP2 implementa por prioridad (D-008); el red-team (Día 9) revisa el alcance.

## Supuestos y pendientes
- ~~S-ALT-01~~. Loguisoft no maneja lotes ni vencimientos en el plan que usan. **Confirmado por Agus (2026-11-05).**
- ~~S-ALT-02~~. Costo mensual de Loguisoft (referencia de O5): **costo mensual actual (dato del negocio)** (Agus, 2026-11-05).
- S-ALT-03. Límite de 2.500 filas en AppSheet Starter/Core: lectura de la tabla oficial, **a confirmar**.
- ~~S-ALT-04~~. Costo de D: **cerrado en `06`, 6.4** (red-team RT-09): sin hosting (PC del local, D-019) y USD 24/mes de Tailscale.
- Dux Software (otro sistema para dietéticas) no se pudo consultar (la página rechazó la lectura automática).

## Fuentes (consultadas el 2026-11-05)
- Dietaly: https://dietaly.com/
- Commercy, control de stock y planes: https://commercy.com.ar/control-de-stock
- AppSheet, precios oficiales: https://about.appsheet.com/pricing/
- Suba de AppSheet en 2026 (terceros, sin confirmar): https://costbench.com/changelog/appsheet-price-increase-2026-02/
