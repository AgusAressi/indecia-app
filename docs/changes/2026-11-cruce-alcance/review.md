# Review · Respuestas de Agus al PR #25 (carril rápido, solo docs)

**Plan acordado:** anotar en `dudas.md` las respuestas de Agus a D-79 a D-83, y la confirmación de RF-CLI-01, que
queda como D-84. Rehacer el calendario de `cruce.md` §0 con ese orden nuevo. Es un PR chico de docs.

**Lo que cambia el orden:**
- **Antes de la primera importación:**
  - disco cifrado;
  - respaldo cifrado;
  - F3.8;
  - una prueba del script con datos del día.
- **Antes del corte:**
  - el historial (MIG-04/05);
  - la restauración probada;
  - la jornada simulada, la semana anterior.
- **El corte:** fuera de las fiestas y con un cambio de mes. Por eso, con cualquiera de los tres ritmos (10, 15 o 20 h
  por semana), el corte es el **01/02**, salvo que se acepte cortar sin cambio de mes.

**Desvíos menores (decididos por la sesión principal):**
- Ajusté los hitos H5 y H6 y MIG-04 en `PLAN_IMPLEMENTACION.md`.
- Ajusté la línea de RF-MIG-02 en `03` §9, que decía "historial, en diciembre".

Los dos dejaban de ser ciertos con D-79, D-80 y D-82.

**Revisor (una pasada):** aprobado con observaciones. Corregí:
- los cortes sin cambio de mes con 15 y 20 h;
- quité "Loguisoft contratado hasta fin de enero", que no tenía fuente;
- quedaba "en diciembre" en MIG-05, D-78 y D-65.

Subí `03` a v1.22 y dejé como estaba la fila histórica del 13/11 del plan.

**Supuestos del calendario, para que Agus los confirme:**
- **P1.** MIG-09 y MIG-10, el manual, la capacitación y el guion del corte (QA-04, GO-01) van durante la convivencia.
  Agus solo movió la restauración, la jornada simulada y el historial.
- **P2.** La semana sin diferencias corre en paralelo con lo que se construye durante la convivencia.
- **P3.** Las ~3 h por semana de operación no se descuentan de las 10, 15 o 20 h. Si se descuentan, "listo para el
  corte" se corre.
- **P4.** Propuesta: que MIG-11 pueda reimportar desde cero, para que valga el argumento de D-80.

**Comandos:** no hay código, así que no corrí typecheck, build ni los tests de la web. Lo cubre el CI del PR.
`git diff --check` está limpio y los archivos quedan en LF.

**Capturas:** no aplica.
