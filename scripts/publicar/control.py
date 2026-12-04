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

def git(*args, data=None):
    return subprocess.run(['git', '-C', repo, *args], input=data, capture_output=True, check=True).stdout

GENERIC_DOMAINS = re.compile(r'^(gmail|hotmail|outlook|yahoo|live|icloud)\.[a-z.]+$|^(example|ejemplo|correo)\.|\.(test|invalid|example)$|(^|\.)(anthropic|openai)\.com$|noreply\.github\.com$', re.I)

def mask(v):
    v = v.strip()
    if re.fullmatch(r'[\d.,\s$]+', v):
        return '***'
    if '@' in v:
        local, dom = v.split('@', 1)
        # Un dominio propio puede identificar a alguien: se enmascara salvo que sea genérico.
        dom = dom if GENERIC_DOMAINS.search(dom) else f'{dom[:1]}***.{dom.rsplit(".", 1)[-1]}'
        return f'{local[:1]}***@{dom}'
    return f'{v[:2]}***{v[-1:]}' if len(v) > 4 else '***'

OK_MAIL = re.compile(r'(@|\.)(example\.(com|org|net|test|invalid)|[a-z0-9-]+\.(test|invalid|example|localhost)|users\.noreply\.github\.com)$|^noreply@github\.com$', re.I)
OK_DB_PASS = {'ci-only-password', 'ci-only-root-password', 'password', 'contraseña', 'pass', 'secret', 'CAMBIAR', 'cambiar', 'xxxx', 'usuario', 'clave', 'PASSWORD', '***'}

RULES = {
    'secreto:clave_aws': re.compile(r'AKIA[0-9A-Z]{16}'),
    'secreto:token_github': re.compile(r'\b(ghp|gho|ghu|ghs)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}'),
    'secreto:clave_api_sk': re.compile(r'\bsk-(ant-)?[A-Za-z0-9_-]{20,}'),
    'secreto:slack': re.compile(r'xox[abpr]-[A-Za-z0-9-]{10,}'),
    'secreto:llave_privada': re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'),
    'secreto:jwt': re.compile(r'\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'),
    'secreto:google_api': re.compile(r'AIza[0-9A-Za-z_-]{35}'),
    'secreto:age': re.compile(r'AGE-SECRET-KEY-1[0-9A-Z]{58}'),
    'secreto:tailscale': re.compile(r'\btskey-[A-Za-z0-9-]{10,}'),
    'secreto:token_oauth': re.compile(r'"(access|refresh)_token"\s*:\s*"[^"<]{8,}'),
    'secreto:mysql_identified': re.compile(r"(?i)IDENTIFIED BY '[^<'][^']*'"),
    'secreto:mercadopago': re.compile(r'\b(APP_USR|TEST)-\d{6,}-[0-9a-f-]{10,}'),
    'infra:tailnet': re.compile(r'\b(?!servidor\.tail1234\b)[a-z0-9-]+\.(?!tailnet\b)[a-z0-9-]+\.ts\.net\b'),
    'ruta_de_usuario': re.compile(r'([A-Za-z]:[\\/]Users[\\/]|/c/Users/|/Users/)(?![<$%])[A-Za-z0-9._-]{2,}'),
    'secreto:asignacion': re.compile(r'(?i)\b(password|passwd|secret|token|api[_-]?key|client[_-]?secret)\b["\']?\s*[:=]\s*["\']([^"\'\s]{12,})["\']'),
}
DB_URL = re.compile(r'(mysql|postgres(?:ql)?)://([^:/\s@]+):([^@\s]+)@')
MAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')
CUIT = re.compile(r'\b(20|23|24|27|30|33|34)-?(\d{8})-?(\d)\b')
DNI_CTX = re.compile(r'(?i)\b(dni|documento)\b[^\n]{0,25}?\b(\d{1,2}\.?\d{3}\.?\d{3})\b')
PHONE = re.compile(r'(?<![\d.])(?:\+?54\s?9?\s?)?\(?0?(?:3562|351|11|341|3564|3572)\)?[\s-]?(?:15[\s-]?)?\d{2,4}[\s-]?\d{4}(?![\d.])')

def cuit_ok(s):
    d = re.sub(r'\D', '', s)
    if len(d) != 11: return False
    w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
    r = 11 - sum(int(a) * b for a, b in zip(d, w)) % 11
    r = 0 if r == 11 else 9 if r == 10 else r
    return r == int(d[10])

tokens = [t for t in mapa['tokens']] + mapa['author_emails'] + [real for real, _ in mapa['address']]
# Nombres reemplazados (D-150, 04/12): no pueden quedar como palabra suelta en ningún archivo ni mensaje.
LETTER = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_'
NAMES_GONE = re.compile(rf"(?<![{LETTER}])({'|'.join(re.escape(n) for n in mapa['nombres'])})(?![{LETTER}])")
LOGUISOFT_ARS = re.compile(r'(?i)(?=.*loguisoft)(?:.*ARS ?\d[\d.,]* ?(?:y|a|al|–|-) ?(?:ARS ?)?\d|.*dólar esté por debajo de ARS ?\d)')
findings = defaultdict(lambda: {'valor': '', 'n': 0, 'ej': []})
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

NOMBRES = ('Agustín Agustin Alejandro Alejandra Ana Andrea Andrés Ariel Beatriz Bruno Carla Carlos Carolina Claudia '
           'Cristian Daniel Daniela Diego Eduardo Elena Emilia Esteban Eugenia Facundo Federico Fernanda Fernando '
           'Florencia Franco Gabriel Gabriela Graciela Guillermo Gustavo Héctor Hugo Ignacio Javier Jorge José Josefina '
           'Juan Julia Julián Laura Leandro Lorena Lucas Lucía Luis Luciana Marcela Marcelo María Mariana Mario Marta '
           'Martín la dueña Matías Mauricio Micaela Miguel Mónica Natalia Nicolás Norma Pablo Patricia Paula Pedro '
           'Ramiro Raúl Ricardo Roberto Rocío Rodrigo Romina Rosa Ruben Santiago Sebastián Silvia Sofía Susana Tomás '
           'Valentina Valeria Verónica Victoria Walter Ximena').split()
NAME = re.compile(r'\b(' + '|'.join(NOMBRES) + r')\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})?)\b')
FICTICIO = re.compile(r'^(apps/[^/]+/test/|scripts/|apps/api/prisma/seed|docs/changes/[^ ]*muestra)')
STOP = {'Pérez', 'Gómez', 'García', 'González', 'Rodríguez', 'López', 'Fernández', 'Martínez', 'Ejemplo', 'Prueba', 'Test'}
names = defaultdict(lambda: {'n': 0, 'en_ficticios': False, 'ej': []})

# Los reemplazos de archivo completo se aplicaron (el blob original no está) y no queda ninguna captura.
overrides = json.load(open(os.path.join(HERE, 'reemplazos', 'indice.json'), encoding='utf-8'))
for path, rule in overrides.items():
    if rule['original'] in first:
        add('reemplazo_no_aplicado', rule['original'], path)
for sha, (c, path) in first.items():
    if re.search(r'(^|/)capturas[^/]*/', path):
        add('captura', path, f'{c} {path}')
LOGUISOFT_ANY_ARS = re.compile(r'ARS ?\d[\d.,]*')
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
