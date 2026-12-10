"""index-filter de la reescritura (D-150): corre una vez por commit, sobre el índice de ese commit.

Qué hace, en este orden, con cada archivo afectado:
1. Saca toda carpeta `capturas*` (las capturas viejas podían tener datos reales).
2. Reemplazos de archivo completo (`reemplazos/indice.json`), de dos clases:
   - `reemplazo` (archivo en `reemplazos/`): docs con importes que pasan a ficticios. Si el archivo tiene una versión
     que no es la original conocida, FRENA (hay que hacer un reemplazo nuevo y aprobarlo).
   - `reemplazo_blob` (D-150, Agus 10/12): una sola versión (`original`) se cambia por otra versión del mismo archivo
     que ya está en el repo privado (la corregida en una rama). Las demás versiones siguen el camino normal. Sirve para
     sacar del historial un falso positivo del control que ya se mergeó, sin tocar lo publicado: solo se usa para
     versiones que aparecen después de lo publicado (lo controla la continuidad de `sincronizar.sh`).
3. En los archivos que corrigió 65e0c2e: cada línea vieja por la nueva de ese commit y, después, cada token viejo
   que quede por su par de la misma línea.
4. Rutas de usuario de la PC de desarrollo -> `<usuario>`.
5. La calle y el número del local -> "Calle Ficticia 123" (Agus, 04/12).
6. En las líneas que nombran a Loguisoft, el costo mensual en ARS -> "costo mensual actual (dato del negocio)".
7. Nombres de pila de la dueña y de la vendedora -> "la dueña" / "la vendedora" (con mayúscula al empezar oración).
8. Montos del negocio (Agus, 04/12, segunda ronda), en cualquier línea: el tope mensual -> "tope mensual definido por
   la dueña", el costo de Loguisoft -> "costo mensual actual de Loguisoft (dato del negocio)" y los valores derivados
   (divididos por 24) -> "cierto valor". Va antes de los nombres, después del paso 6.

Los valores reales vienen de `mapa.json` (fuera del repo); acá no hay ninguno. Determinista: la misma entrada da el
mismo índice y, por lo tanto, los mismos hashes. La caché por hash de blob solo evita repetir el mismo cálculo.
"""
import json, os, re, subprocess, sys

mapa = json.load(open(os.environ['MAPA_JSON'], encoding='utf-8'))
CACHE = os.environ['FILTRO_CACHE']
HERE = os.path.dirname(os.path.abspath(__file__))
CAPTURAS = re.compile(r'(^|/)capturas[^/]*/')
USER_PATH = re.compile(r'(?i)([a-z]:[\\/]Users[\\/]|/c/Users/)(?!<usuario>)[A-Za-z0-9._~-]+')
# El costo de Loguisoft siempre es un rango ("entre ARS x y y", "ARS x a y", "ARS x–y"). Un importe suelto en la misma
# línea (por ejemplo, el tope de presupuesto del repo) no se toca. El umbral del dólar se deriva del costo: se tapa.
ARS = re.compile(r'(?:entre )?ARS ?\d[\d.,]* ?(?:y|a|al|–|-) ?(?:ARS ?)?\d[\d.,]*(?: por mes)?')
DOLAR = re.compile(r'(dólar esté por debajo de )ARS ?\d[\d.,]*')
CAPITAL_BEFORE = re.compile(r'(^\s*(?:[-*>#]+\s+|\d+\.\s+)?(?:\*\*)?|[.!?]\s+(?:\*\*)?|\|\s*(?:\*\*)?)$')
LETTER = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_'

def git(*args, data=None):
    return subprocess.run(['git', *args], input=data, capture_output=True, check=True).stdout

overrides = json.load(open(os.path.join(HERE, 'reemplazos', 'indice.json'), encoding='utf-8'))
pairs_by_path = {p: {old: new for old, new in lst} for p, lst in mapa['pairs'].items()}
name_rx = [(re.compile(rf'(?<![{LETTER}]){re.escape(n)}(?![{LETTER}])'), repl) for n, repl in sorted(mapa['nombres'].items())]
targets = (set(overrides) | set(mapa['pairs']) | set(mapa['user_path_files']) | set(mapa['address_files'])
           | set(mapa['loguisoft_files']) | set(mapa['name_files']) | set(mapa['montos_files']))
# Paso 8. "tope de ARS x/mes" y "tope del repo: ARS x por mes" -> el texto entero, para no repetir "tope".
TOPE_FRASE = re.compile(r'tope (?:de |del repo: )?ARS ?' + re.escape(mapa['tope']) + r'(?: por mes|/mes| mensuales)?(?![\d])')
montos_rx = [(re.compile(r'(?:ARS ?)?(?<![\d.,])' + re.escape(v) + r'(?![\d]|[.,]\d)'
                         + (r'(?: por mes|/mes| mensuales)?' if repl != 'cierto valor' else '')), repl)
             for v, repl in mapa['montos']]

def replace_names(text):
    for rx, repl in name_rx:
        out, last = [], 0
        for m in rx.finditer(text):
            line_start = text.rfind('\n', 0, m.start()) + 1
            word = repl[0].upper() + repl[1:] if CAPITAL_BEFORE.search(text[line_start:m.start()]) else repl
            out += [text[last:m.start()], word]
            last = m.end()
        text = ''.join(out) + text[last:]
    # "la dueña (dueña)" -> "la dueña"
    return re.sub(r'([Ll]a (dueña|vendedora)) \((?:la )?\2\)', r'\1', text)

def transform(path, text):
    if path in pairs_by_path:
        table, lines = pairs_by_path[path], []
        for line in text.splitlines(keepends=True):
            body = line.rstrip('\r\n')
            lines.append(table[body] + line[len(body):] if body in table else line)
        text = ''.join(lines)
        for tok in sorted(mapa['token_map'], key=len, reverse=True):
            text = text.replace(tok, mapa['token_map'][tok])
    if path in mapa['user_path_files']:
        text = USER_PATH.sub(r'\1<usuario>', text)
    if path in mapa['address_files']:
        for real, fake in mapa['address']:
            text = text.replace(real, fake)
    if path in mapa['loguisoft_files']:
        text = ''.join(DOLAR.sub(r'\1cierto valor', ARS.sub('costo mensual actual (dato del negocio)', l)) if 'loguisoft' in l.lower() else l
                       for l in text.splitlines(keepends=True))
    if path in mapa['montos_files']:
        text = TOPE_FRASE.sub('tope mensual definido por la dueña', text)
        for rx, repl in montos_rx:
            text = rx.sub(repl, text)
    if path in mapa['name_files']:
        text = replace_names(text)
    return text

def new_blob(path, sha):
    cache = os.path.join(CACHE, sha + '-' + path.replace('/', '~'))
    if os.path.exists(cache):
        return open(cache).read()
    if path in overrides and 'reemplazo_blob' in overrides[path]:
        rule = overrides[path]
        replaced = sha == rule['original']
        text = git('cat-file', 'blob', rule['reemplazo_blob'] if replaced else sha).decode('utf-8')
        new = transform(path, text)
        # La versión reemplazada siempre cambia de blob; las demás, solo si `transform` cambió algo.
        result = sha if not replaced and new == text else git('hash-object', '-w', '--stdin', data=new.encode('utf-8')).decode().strip()
    elif path in overrides:
        rule = overrides[path]
        if sha != rule['original']:
            sys.exit(f'FRENAR: {path} tiene una versión nueva ({sha[:8]}); hace falta un reemplazo ficticio aprobado.')
        data = open(os.path.join(HERE, 'reemplazos', rule['reemplazo']), encoding='utf-8').read()
        result = git('hash-object', '-w', '--stdin', data=transform(path, data).encode('utf-8')).decode().strip()
    else:
        raw = git('cat-file', 'blob', sha)
        text = raw.decode('utf-8')
        new = transform(path, text)
        result = sha if new == text else git('hash-object', '-w', '--stdin', data=new.encode('utf-8')).decode().strip()
    open(cache, 'w').write(result)
    return result

rows = git('ls-files', '-s', '-z').decode('utf-8').split('\0')
updates = []
for row in filter(None, rows):
    meta, path = row.split('\t', 1)
    mode, sha, _stage = meta.split()
    if CAPTURAS.search(path):
        updates.append(f'0 {"0" * 40}\t{path}')
    elif path in targets:
        new_sha = new_blob(path, sha)
        if new_sha != sha:
            updates.append(f'{mode} {new_sha}\t{path}')
if updates:
    git('update-index', '-z', '--index-info', data=('\0'.join(updates) + '\0').encode('utf-8'))
