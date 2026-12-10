"""Control de publicación para cada PR del repo privado (D-150, Agus 10/12), sin valores reales.

Revisa solo lo que agrega el PR (líneas nuevas, archivos binarios nuevos y mensajes de sus commits) con las reglas de
`reglas.py`, para que un hallazgo se corrija en la rama y no en el historial publicado. Las reglas que necesitan los
valores reales (`mapa.json`) siguen solo en la sincronización (`control.py`).

- Un tipo de `PROHIBIDOS` (por ejemplo `infra:tailnet` o `secreto:`) hace fallar el CI: se corrige en la rama (otro
  nombre o un valor que la regla no tome por real). Los `secreto:` no se pueden aprobar acá porque la aprobación usa la
  clave local del control.
- Los demás tipos (correo, teléfono, DNI, nombre, binario nuevo) salen como aviso: la sincronización va a frenar hasta
  que Agus los apruebe en `docs/entrega-2/control-aprobado.json`, así que conviene corregirlos en la rama si se puede.

No imprime ningún valor completo: todo sale enmascarado, con archivo y línea.
Uso: python scripts/publicar/control_pr.py <base>   (por ejemplo, origin/main)
"""
import os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reglas import (CAPTURAS, CUIT, DB_URL, DNI_CTX, FICTICIO, LOGUISOFT_ANY_ARS, LOGUISOFT_ARS, MAIL, NAME, OK_DB_PASS,
                    OK_MAIL, PHONE, PROHIBIDOS, RULES, STOP, FICTICIOS_APROBADOS, cuit_ok, mask)

base = sys.argv[1]
def git(*args):
    # quotePath=false: una ruta con tildes sale tal cual y no entre comillas (si no, se saltearía el archivo).
    return subprocess.run(['git', '-c', 'core.quotePath=false', *args], capture_output=True, check=True).stdout.decode('utf-8', errors='replace')

findings = []  # (tipo, valor enmascarado, archivo, línea)
def add(kind, value, path, line=None):
    if kind.startswith('secreto:') and value.strip() in FICTICIOS_APROBADOS:
        return
    findings.append((kind, mask(value), path, line))

def check_line(path, n, line):
    for kind, rx in RULES.items():
        for m in rx.finditer(line):
            add(kind, m.group(m.lastindex or 0), path, n)
    for m in DB_URL.finditer(line):
        if m.group(3) not in OK_DB_PASS and not m.group(3).startswith(('$', '<', '{', '%')):
            add('secreto:url_de_base', m.group(3), path, n)
    for m in MAIL.finditer(line):
        if not OK_MAIL.search(m.group(0)):
            add('correo', m.group(0), path, n)
    for m in CUIT.finditer(line):
        add('cuit_valido' if cuit_ok(m.group(0)) else 'cuit_formato_no_valido', m.group(0), path, n)
    for m in DNI_CTX.finditer(line):
        add('dni', m.group(2), path, n)
    for m in PHONE.finditer(line):
        add('telefono', m.group(0), path, n)
    for m in NAME.finditer(line):
        if not FICTICIO.match(path) and m.group(2).split()[0] not in STOP:
            add('nombre_a_revisar', f'{m.group(1)} {m.group(2)}', path, n)
    if LOGUISOFT_ARS.search(line):
        add('costo_loguisoft', line, path, n)
    if 'loguisoft' in line.lower():
        for m in LOGUISOFT_ANY_ARS.finditer(line):
            add('ars_en_linea_loguisoft', m.group(0), path, n)

rango = f'{base}...HEAD'
# Archivos agregados o modificados (sin borrados); los binarios salen en numstat con '-'.
for row in git('diff', '--numstat', '--no-renames', '--diff-filter=AM', rango).splitlines():
    added, _deleted, path = row.split('\t', 2)
    if CAPTURAS.search(path):
        add('captura', path, path)
    if added == '-':
        add('binario_nuevo', path, path)

path, n, left = None, 0, 0
for line in git('diff', '--unified=0', '--no-color', '--no-ext-diff', '--no-renames', '--diff-filter=AM', rango).splitlines():
    if left > 0 and line.startswith('+'):
        if path:
            check_line(path, n, line[1:])
        n += 1; left -= 1
    elif line.startswith('+++ '):
        if line.startswith('+++ "'):
            sys.exit(f'FRENAR: ruta con comillas en el diff, no se puede revisar: {line[4:]}')
        path = line[6:].rstrip('	') if line.startswith('+++ b/') else None
    elif line.startswith('@@'):
        m = re.match(r'@@ -\S+ \+(\d+)(?:,(\d+))?', line)
        n, left = int(m.group(1)), int(m.group(2) or 1)

for rec in filter(None, git('log', '--format=%h%x1f%B%x1e', f'{base}..HEAD').split('\x1e')):
    h, body = rec.strip().split('\x1f', 1) if '\x1f' in rec else (rec.strip(), '')
    for m in MAIL.finditer(body):
        if not OK_MAIL.search(m.group(0)): add('correo_en_mensaje', m.group(0), f'commit {h}')
    for m in CUIT.finditer(body): add('cuit_en_mensaje', m.group(0), f'commit {h}')

malos = [f for f in findings if f[0].startswith(PROHIBIDOS)]
avisos = [f for f in findings if not f[0].startswith(PROHIBIDOS)]
gh = os.environ.get('GITHUB_ACTIONS') == 'true'
for kind, value, path, line in malos + avisos:
    level = 'error' if (kind, value, path, line) in malos else 'warning'
    where = f'{path}:{line}' if line else path
    if gh and line:
        print(f'::{level} file={path},line={line}::{kind}: {value}')
    else:
        print(f'{level.upper()} {kind}: {value} ({where})')
print(f'control de publicación: {len(malos)} que se corrigen en la rama, {len(avisos)} aviso(s)')
if malos:
    print('Corregilo en la rama (otro nombre, un host o valor ficticio que la regla no tome por real). Ver scripts/publicar/control_pr.py.')
    sys.exit(1)
