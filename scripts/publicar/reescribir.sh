#!/usr/bin/env bash
# Reescritura completa de `main` del repo privado para el repo público indecia-app (D-150).
# Uso: reescribir.sh <carpeta_de_trabajo>
# Clona `main` desde GitHub, arma el mapa y reescribe. Siempre desde cero: la misma `main` da los mismos hashes.
# ORIGEN_RAMA=<rama> reescribe esa rama del privado en lugar de `main`, solo para verificar un PR antes del merge
# (D-150, Agus 10/12); `sincronizar.sh --subir` no la acepta.
set -euo pipefail
W="$(mkdir -p "$1" && cd "$1" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"
# La carpeta de trabajo va a tener el clon privado y mapa.json (con los valores reales): nunca dentro de un repo
# ni de una carpeta sincronizada con la nube.
mkdir -p "$W"
if git -C "$W" rev-parse >/dev/null 2>&1; then echo 'FRENAR: la carpeta de trabajo está dentro de un repo git.'; exit 1; fi
case "$(cd "$W" && pwd -W 2>/dev/null || pwd)" in *OneDrive*|*Dropbox*|*"Google Drive"*) echo 'FRENAR: carpeta sincronizada con la nube.'; exit 1;; esac
NOREPLY_NAME='Agustin Aressi'
NOREPLY_MAIL='106116168+AgusAressi@users.noreply.github.com'

rm -rf "$W/privado" "$W/publico" "$W/cache"
mkdir -p "$W/cache"
# Nombres a reemplazar: archivo local fuera del repo (D-150). Sin él, preparar_mapa.py frena.
export NOMBRES_JSON="${NOMBRES_JSON:-$HOME/.indecia-publicar/nombres.json}"
ORIGEN_RAMA="${ORIGEN_RAMA:-main}"
git clone -q --single-branch -b "$ORIGEN_RAMA" --no-tags https://github.com/AgusAressi/Indecia.git "$W/privado"
[ "$ORIGEN_RAMA" = main ] || git -C "$W/privado" branch -q -m "$ORIGEN_RAMA" main
python "$HERE/preparar_mapa.py" "$W/privado" "$W/mapa.json"
git clone -q --no-local --single-branch -b main --no-tags "$W/privado" "$W/publico"
cd "$W/publico"
git remote remove origin

export MAPA_JSON="$W/mapa.json" FILTRO_CACHE="$W/cache" NOREPLY_NAME NOREPLY_MAIL
export AUTHOR_MAILS="$(python -c "import json,sys;print(' '.join(json.load(open(sys.argv[1],encoding='utf-8'))['author_emails']))" "$W/mapa.json")"
export FILTER_BRANCH_SQUELCH_WARNING=1
git filter-branch -f \
  --env-filter '
    for m in $AUTHOR_MAILS; do
      if [ "$GIT_AUTHOR_EMAIL" = "$m" ]; then GIT_AUTHOR_NAME="$NOREPLY_NAME"; GIT_AUTHOR_EMAIL="$NOREPLY_MAIL"; fi
      if [ "$GIT_COMMITTER_EMAIL" = "$m" ]; then GIT_COMMITTER_NAME="$NOREPLY_NAME"; GIT_COMMITTER_EMAIL="$NOREPLY_MAIL"; fi
    done
    export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL' \
  --index-filter "python '$HERE/filtro.py'" \
  -- main > "$W/filter-branch.log" 2>&1 || { grep -h FRENAR "$W/filter-branch.log" || tail -5 "$W/filter-branch.log"; exit 1; }
rm -rf .git/refs/original
git reflog expire --expire=now --all
git gc -q --prune=now --aggressive
echo "main reescrita: $(git rev-parse HEAD) | commits: $(git rev-list --count HEAD)"
echo "Ojo: $W/mapa.json y $W/privado tienen valores reales. sincronizar.sh los borra al terminar; si corriste esto solo, borralos vos."
