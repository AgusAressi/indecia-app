#!/usr/bin/env bash
# Sincroniza el repo público indecia-app con `main` del privado (D-150, docs/entrega-2/plan.md).
# Uso: sincronizar.sh <carpeta_de_trabajo> [--subir]
# Sin --subir hace todo menos el push. Cualquier control que falle corta con FRENAR y no sube nada.
# Nunca usa push --force.
set -euo pipefail
W="$(mkdir -p "$1" && cd "$1" && pwd)"; SUBIR="${2:-}"; HERE="$(cd "$(dirname "$0")" && pwd)"
PUBLICO_URL='https://github.com/AgusAressi/indecia-app.git'
APROBADO="$HERE/../../docs/entrega-2/control-aprobado.json"
[ -f "$APROBADO" ] || { echo 'FRENAR: falta docs/entrega-2/control-aprobado.json (el control aprobado por Agus).'; exit 1; }
# Una rama que no es main (ORIGEN_RAMA, para verificar un PR) nunca se sube.
if [ -n "$SUBIR" ] && [ "${ORIGEN_RAMA:-main}" != main ]; then echo 'FRENAR: --subir solo con main (sin ORIGEN_RAMA).'; exit 1; fi

# Al terminar, pase lo que pase, se borran el mapa (valores reales) y el clon privado.
trap 'rm -rf "$W/mapa.json" "$W/privado"' EXIT

bash "$HERE/reescribir.sh" "$W"
cd "$W/publico"

# 1. Continuidad: lo ya publicado tiene que ser ancestro de la main reescrita (si no, pediría push --force).
git remote add publico "$PUBLICO_URL"
# ls-remote distingue "no existe main" (código 2) de un error de red o de credenciales (otro código): ese frena.
set +e; git ls-remote --exit-code publico refs/heads/main >/dev/null 2>&1; RC=$?; set -e
if [ "$RC" -ne 0 ] && [ "$RC" -ne 2 ]; then echo 'FRENAR: no se pudo leer el repo público (red o credenciales).'; exit 1; fi
if [ "$RC" -eq 0 ]; then
  git fetch -q publico main
  git merge-base --is-ancestor publico/main main \
    || { echo 'FRENAR: lo publicado no es ancestro de la main reescrita. Avisarle a Agus; no forzar.'; exit 1; }
  echo "continuidad: ok ($(git rev-parse --short publico/main) -> $(git rev-parse --short main))"
else
  echo 'continuidad: el repo público todavía no tiene main (primera publicación)'
fi

# 2. Control: ningún hallazgo que no esté en el control aprobado.
python "$HERE/control.py" "$W/publico" "$W/mapa.json" "$W/control.json"
python - "$APROBADO" "$W/control.json" "$HERE" <<'EOF'
import json, sys
ok = json.load(open(sys.argv[1], encoding='utf-8'))
now = json.load(open(sys.argv[2], encoding='utf-8'))
key = lambda h: (h['tipo'], h['id'])
# Tipos que nunca se aprueban: si aparecen, frena aunque estén en el control aprobado por error.
sys.path.insert(0, sys.argv[3])
from reglas import PROHIBIDOS  # la misma lista que usa control_pr.py en el CI
malos = sorted({(h['tipo'], h['valor']) for h in now['hallazgos'] if h['tipo'].startswith(PROHIBIDOS)
                and not (h['tipo'].startswith('secreto:') and key(h) in {key(x) for x in ok['hallazgos']})})
if malos:
    print(f'FRENAR: {len(malos)} hallazgo(s) de un tipo que nunca se aprueba:')
    for t, v in malos: print(f'  {t}: {v}')
    sys.exit(1)
nuevos = sorted({key(h) for h in now['hallazgos']} - {key(h) for h in ok['hallazgos']})
nuevos += [('nombre', n['valor']) for n in now['nombres_a_revisar'] if n['id'] not in {m['id'] for m in ok['nombres_a_revisar']}]
nuevos += [('autor', a) for a in now['autores'] if a not in ok['autores']]
nuevos += [('binario', b) for b in now['binarios'] if b not in ok['binarios']]
if nuevos:
    print(f'FRENAR: {len(nuevos)} hallazgo(s) nuevo(s), enmascarados:')
    masks = {key(h): h['valor'] for h in now['hallazgos']}
    for t, v in nuevos: print(f'  {t}: {masks.get((t, v), v)}')
    sys.exit(1)
print('control: sin hallazgos nuevos')
EOF

# 3. Push común (avance rápido), solo con --subir.
if [ "$SUBIR" = '--subir' ]; then
  git push publico main
else
  echo "listo para subir $(git rev-parse --short main); repetir con --subir"
fi
