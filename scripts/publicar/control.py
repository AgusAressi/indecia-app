"""Control de todo el historial reescrito: cada versión de cada archivo, más mensajes y autores.

No imprime ningún valor completo: todo sale enmascarado, con commit, archivo y línea para ubicarlo.
Cada hallazgo lleva además un `id`: un HMAC del valor completo con una clave local fuera del repo
(`~/.indecia-publicar/clave-control`). Así `sincronizar.sh` distingue dos valores con la misma máscara sin que el
valor quede escrito en ningún lado.
Uso: python control.py <repo_publico> <mapa.json> <salida.json>
"""
import hashlib, hmac, json, os, re, subprocess, sys
from collections import defaultdict

repo, mapa_path, out = sys.argv[1:4]
mapa = json.load(open(mapa_path, encoding='utf-8'))
HERE = os.path.dirname(os.path.abspath(__file__))
key_path = os.environ.get('CONTROL_CLAVE', os.path.expanduser('~/.indecia-publicar/clave-control'))
if not os.path.exists(key_path):
    sys.exit('FRENAR: falta la clave local del control (CONTROL_CLAVE).')
KEY = open(key_path, 'rb').read().strip()

def hid(v):
    return hmac.new(KEY, v.strip().encode('utf-8'), hashlib.sha256).hexdigest()[:16]

from reglas import (CUIT, DB_URL, DNI_CTX, FICTICIO, LOGUISOFT_ANY_ARS, LOGUISOFT_ARS, MAIL, NAME, OK_DB_PASS,
                    OK_MAIL, PHONE, RULES, STOP, cuit_ok, mask)

def git(*args, data=None):
    return subprocess.run(['git', '-C', repo, *args], input=data, capture_output=True, check=True).stdout

tokens = [t for t in mapa['tokens']] + mapa['author_emails'] + [real for real, _ in mapa['address']]
# Nombres reemplazados (D-150, 04/12): no pueden quedar como palabra suelta en ningún archivo ni mensaje.
LETTER = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_'
NAMES_GONE = re.compile(rf"(?<![{LETTER}])({'|'.join(re.escape(n) for n in mapa['nombres'])})(?![{LETTER}])")
findings = defaultdict(lambda: {'valor': '', 'n': 0, 'ej': []})
names = defaultdict(lambda: {'n': 0, 'en_ficticios': False, 'ej': []})
def add(kind, value, where):
    f = findings[(kind, hid(value))]
    f['valor'] = mask(value)
    f['n'] += 1
    if len(f['ej']) < 3 and where not in f['ej']:
        f['ej'].append(where)

# Primera aparición de cada blob (commit, ruta) en orden cronológico.
first = {}
for c in git('rev-list', '--reverse', 'main').decode().split():
    for row in git('ls-tree', '-r', c).decode('utf-8').splitlines():
        meta, path = row.split('\t', 1)
        sha = meta.split()[2]
        if sha not in first:
            first[sha] = (c[:8], path)

# Los reemplazos de archivo completo se aplicaron (el blob original no está) y no queda ninguna captura.
overrides = json.load(open(os.path.join(HERE, 'reemplazos', 'indice.json'), encoding='utf-8'))
for path, rule in overrides.items():
    if rule['original'] in first:
        add('reemplazo_no_aplicado', rule['original'], path)
for sha, (c, path) in first.items():
    if re.search(r'(^|/)capturas[^/]*/', path):
        add('captura', path, f'{c} {path}')
MONTOS = [re.compile(r'(?<![\d.,])' + re.escape(v) + r'(?![\d]|[.,]\d)')
          for v in [v for v, _ in mapa['montos']] + mapa['montos_control']]

binaries = []
for sha, (c, path) in first.items():
    raw = git('cat-file', 'blob', sha)
    if b'\0' in raw[:8000]:
        binaries.append(f'{path} {sha}'); continue
    text = raw.decode('utf-8', errors='replace')
    for t in tokens:
        # Un número corto (4 dígitos o menos) solo es sensible dentro de los cinco archivos de 65e0c2e.
        if len(t) <= 4 and path not in mapa['pairs']:
            continue
        if t in text:
            add('dato_quitado_o_correo_de_autor', t, f'{c} {path}')
    for m in NAMES_GONE.finditer(text):
        add('nombre_reemplazado', m.group(1), f'{c} {path}')
    for rx in MONTOS:
        for m in rx.finditer(text):
            add('dato_quitado_monto', m.group(0), f'{c} {path}')
    for i, line in enumerate(text.splitlines(), 1):
        if LOGUISOFT_ARS.search(line):
            add('costo_loguisoft', line, f'{c} {path}:{i}')
        # Cualquier importe en ARS en una línea que nombra a Loguisoft (por ejemplo, el tope de presupuesto): se
        # aprueba a mano en el control aprobado; uno nuevo frena.
        if 'loguisoft' in line.lower():
            for m in LOGUISOFT_ANY_ARS.finditer(line):
                add('ars_en_linea_loguisoft', m.group(0), f'{c} {path}:{i}')
    for i, line in enumerate(text.splitlines(), 1):
        where = f'{c} {path}:{i}'
        for kind, rx in RULES.items():
            for m in rx.finditer(line):
                add(kind, m.group(m.lastindex or 0), where)
        for m in DB_URL.finditer(line):
            if m.group(3) not in OK_DB_PASS and not m.group(3).startswith(('$', '<', '{', '%')):
                add('secreto:url_de_base', m.group(3), where)
        for m in MAIL.finditer(line):
            if not OK_MAIL.search(m.group(0)):
                add('correo', m.group(0), where)
        for m in CUIT.finditer(line):
            add('cuit_valido' if cuit_ok(m.group(0)) else 'cuit_formato_no_valido', m.group(0), where)
        for m in DNI_CTX.finditer(line):
            add('dni', m.group(2), where)
        for m in PHONE.finditer(line):
            add('telefono', m.group(0), where)
        for m in NAME.finditer(line):
            full = f'{m.group(1)} {m.group(2)}'
            e = names[full]
            e['n'] += 1
            e['en_ficticios'] |= bool(FICTICIO.match(path)) or m.group(2).split()[0] in STOP
            if len(e['ej']) < 3: e['ej'].append(where)

# Mensajes y autores.
log = git('log', '--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e', 'main').decode('utf-8')
people = set()
for rec in filter(None, (r.strip() for r in log.split('\x1e'))):
    h, an, ae, cn, ce, body = rec.split('\x1f', 5)
    people |= {(an, ae), (cn, ce)}
    for t in tokens:
        if len(t) > 4 and t in body: add('dato_en_mensaje', t, h[:8])
    for m in NAMES_GONE.finditer(body): add('nombre_en_mensaje', m.group(1), h[:8])
    for rx in MONTOS:
        for m in rx.finditer(body): add('dato_en_mensaje', m.group(0), h[:8])
    for line in body.splitlines():
        if 'loguisoft' in line.lower():
            for m in LOGUISOFT_ANY_ARS.finditer(line): add('ars_loguisoft_en_mensaje', m.group(0), h[:8])
    for m in MAIL.finditer(body):
        if not OK_MAIL.search(m.group(0)): add('correo_en_mensaje', m.group(0), h[:8])
    for m in CUIT.finditer(body): add('cuit_en_mensaje', m.group(0), h[:8])

res = {
    'commits': int(git('rev-list', '--count', 'main')),
    'blobs_revisados': len(first),
    'binarios': sorted(set(binaries)),
    # Un autor que no es noreply sale enmascarado: si la reescritura fallara, el JSON no lo mostraría en claro.
    'autores': sorted(f'{n} <{e}>' if OK_MAIL.search(e) else f'{mask(n)} <{mask(e)}>' for n, e in people),
    'hallazgos': [{'tipo': k, 'id': i, **d} for (k, i), d in sorted(findings.items())],
    # Nombres fuera de tests, scripts, semillas y muestras: enmascarados con iniciales.
    'nombres_a_revisar': sorted(
        ({'valor': ' '.join(p[:1] + '***' for p in k.split()), 'id': hid(k), 'n': d['n'], 'ej': d['ej']}
         for k, d in names.items() if not d['en_ficticios']), key=lambda x: -x['n']),
    'nombres_en_ficticios': sum(1 for d in names.values() if d['en_ficticios']),
}
json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"commits {res['commits']} | blobs {res['blobs_revisados']} | binarios {len(res['binarios'])} | hallazgos {len(res['hallazgos'])}")
