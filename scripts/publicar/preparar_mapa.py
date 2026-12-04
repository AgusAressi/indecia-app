"""Arma el mapa de reemplazos desde el repo privado, sin imprimir ningún valor.

- Líneas: los pares (línea vieja -> línea nueva) del commit 65e0c2e, que quitó las cifras reales del
  histórico y el correo del negocio (D-31).
- Tokens sensibles: los números y correos de las líneas viejas que no quedan en las nuevas. El control
  posterior exige que no aparezcan en ningún archivo ni mensaje del historial reescrito.
- Correos de autor que no son noreply.

Uso: python preparar_mapa.py <repo_privado> <salida.json>
"""
import json, os, re, subprocess, sys

repo, out = sys.argv[1], sys.argv[2]
SANITIZE = '65e0c2e'

def git(*args):
    return subprocess.run(['git', '-C', repo, *args], capture_output=True, check=True).stdout.decode('utf-8')

diff = git('show', '--format=', '--unified=0', SANITIZE)
pairs = {}  # path -> [[old, new], ...]
path, minus, plus = None, [], []

def flush():
    global minus, plus
    if path and (minus or plus):
        if len(minus) != len(plus):
            sys.exit(f'hunk desparejo en {path}: {len(minus)} vs {len(plus)}')
        pairs.setdefault(path, []).extend([[a, b] for a, b in zip(minus, plus) if a != b])
    minus, plus = [], []

for line in diff.splitlines():
    if line.startswith('+++ b/'):
        flush(); path = line[6:]
    elif line.startswith('@@'):
        flush()
    elif line.startswith('-') and not line.startswith('---'):
        minus.append(line[1:])
    elif line.startswith('+') and not line.startswith('+++'):
        plus.append(line[1:])
flush()

TOK = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\d[\d.,]{2,}\d')
tokens = set()
for lst in pairs.values():
    for old, new in lst:
        newt = set(TOK.findall(new))
        tokens |= {t for t in TOK.findall(old) if t not in newt}

# Correspondencia token viejo -> token nuevo, solo donde la línea vieja y la nueva tienen la misma cantidad de tokens.
# Cubre las versiones donde la línea cambió un poco y el reemplazo por línea no la encuentra.
token_map = {}
for lst in pairs.values():
    for old, new in lst:
        a, b = TOK.findall(old), TOK.findall(new)
        if len(a) == len(b):
            for x, y in zip(a, b):
                if x != y and x in tokens:
                    token_map[x] = y
# Un token que también está en una línea ya corregida es genérico (por ejemplo, un año): no es sensible.
tokens = {t for t in tokens if not any(t in new for lst in pairs.values() for _, new in lst)}
token_map = {k: v for k, v in token_map.items() if k in tokens}

authors = git('log', '--format=%ae%n%ce').split()
emails = sorted({e for e in authors if not e.endswith('noreply.github.com') and e != 'noreply@github.com'})
# Solo se reescriben los correos de autor aprobados (D-150): los que ya estaban hasta 2e33c8e, que son de Agus.
# Un correo nuevo (por ejemplo, de otra persona que comitea a main) frena todo, para no ponerlo a nombre de Agus.
APPROVED_BASE = '2e33c8e'
base = set(git('log', '--format=%ae%n%ce', APPROVED_BASE).split())
nuevos = [e for e in emails if e not in base]
if nuevos:
    sys.exit(f'FRENAR: {len(nuevos)} correo(s) de autor nuevo(s) desde {APPROVED_BASE}. Avisarle a Agus antes de publicar.')

# Rutas de usuario de la PC de desarrollo (C:/Users/<usuario>/...): se buscan los archivos que alguna vez las tuvieron,
# y filtro.py reemplaza el usuario por <usuario> en todas sus versiones.
USER_PATH = r'[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9._-]|/c/Users/[A-Za-z0-9._-]'
user_path_files = sorted({p for p in git('log', '--format=', '--name-only', '-E', '-G', USER_PATH, 'main').split('\n') if p})

def files_matching(*args):
    return sorted({p for p in git('log', '--format=', '--name-only', *args, 'main').split('\n') if p})

# Dirección del local (Agus, 04/12): calle y número -> ficticios. El valor se toma de la primera versión de la leyenda
# de consentimiento, así sigue funcionando cuando la dirección pase a configuración. Localidad y provincia quedan.
value = ''
for c in git('log', '--reverse', '--format=%H', '-G', 'CONSENT_LEGEND_ADDRESS', 'main', '--', 'apps/web/src/features/people/customers.ts').split():
    m = re.search(r"CONSENT_LEGEND_ADDRESS\s*=\s*(['\"`])(.*?)\1", git('show', f'{c}:apps/web/src/features/people/customers.ts'))
    if m and m.group(2).strip():
        value = m.group(2).strip()
        break
if not value:
    sys.exit('FRENAR: no se encontró la dirección en la leyenda de consentimiento.')
street_number = value.split(',')[0].strip()
street = re.sub(r'\s*\d+$', '', street_number)
address = [[street_number, 'Calle Ficticia 123'], [street, 'Calle Ficticia']]
address_files = files_matching('-F', '-S', street)

# Costo de Loguisoft (Agus, 04/12): archivos donde alguna línea nombra a Loguisoft junto a un importe en ARS.
loguisoft_files = files_matching('-i', '-E', '-G', r'loguisoft.*ARS ?[0-9]|ARS ?[0-9].*loguisoft')

# Montos del negocio (Agus, 04/12, segunda ronda): el tope mensual de presupuesto y el costo de Loguisoft, más los
# valores que se derivan de ellos (divididos por los USD 24 de Tailscale), en todos los archivos donde aparezcan,
# nombren o no a Loguisoft. Los valores se toman del historial: acá no hay ninguno.
def first_match(path, rx):
    for c in git('log', '--reverse', '--format=%H', '-E', '-G', rx, 'main', '--', path).split():
        m = re.search(rx, git('show', f'{c}:{path}'))
        if m:
            return m.groups()
    sys.exit(f'FRENAR: no se encontró el monto en {path}.')

def per24(v):
    return f'{round(int(v.replace(".", "")) / 24):,}'.replace(',', '.')

(tope,) = first_match('docs/PLAN_IMPLEMENTACION.md', r'Presupuesto recurrente máximo: \*\*ARS ?([0-9.]+) por mes')
lo, hi = first_match('docs/tp1/06-arquitectura.md', r'\*\*Loguisoft \(referencia, S-ALT-02\)\*\* \| \*\*ARS ([0-9.]+) a ([0-9.]+) por mes')
COSTO = 'costo mensual actual de Loguisoft (dato del negocio)'
montos = [[tope, 'tope mensual definido por la dueña'], [lo, COSTO], [hi, COSTO],
          [per24(tope), 'cierto valor'], [per24(lo), 'cierto valor']]
def times12(v):
    return f'{int(v.replace(".", "")) * 12:,}'.replace(',', '.')
# Derivados que hoy no están en el historial (seguridad, M-2): el control los busca y frena si aparecen.
montos_control = [per24(hi), times12(tope), times12(lo), times12(hi)]
montos_files = set()
for v, _ in montos:
    found = files_matching('-F', '-S', v)
    # Si un valor no está en ningún lado (por ejemplo, el texto redondeó distinto), el reemplazo no taparía el real.
    if not found:
        sys.exit('FRENAR: un monto del negocio no aparece en el historial; revisar cómo se deriva.')
    montos_files |= set(found)
# Solo en documentación: en código, un número corto (por ejemplo, kg con 3 decimales) se rompería sin que el control
# lo vea. Si aparece fuera de docs/, frena para mirarlo a mano.
if any(not f.startswith('docs/') for f in montos_files):
    sys.exit('FRENAR: un monto del negocio aparece fuera de docs/; revisar a mano antes de reemplazarlo.')
montos_files = sorted(montos_files)

# Nombres de pila de la dueña y de la vendedora (Agus, 04/12). Vienen de un archivo local fuera del repo, para que
# ningún script publicado los contenga: {"<nombre>": "la dueña", "<nombre>": "la vendedora"}.
nombres_path = os.environ.get('NOMBRES_JSON', '')
if not nombres_path or not os.path.exists(nombres_path):
    sys.exit('FRENAR: falta NOMBRES_JSON (archivo local con los nombres a reemplazar).')
nombres = json.load(open(nombres_path, encoding='utf-8'))
name_files = files_matching('-E', '-G', '|'.join(re.escape(n) for n in nombres))

json.dump({'pairs': pairs, 'tokens': sorted(tokens), 'token_map': token_map, 'user_path_files': user_path_files,
           'address': address, 'address_files': address_files, 'loguisoft_files': loguisoft_files,
           'nombres': nombres, 'name_files': name_files, 'author_emails': emails, 'montos': montos,
           'tope': tope, 'montos_files': montos_files, 'montos_control': montos_control},
          open(out, 'w', encoding='utf-8'), ensure_ascii=False)
print(f'archivos: {len(pairs)} | pares: {sum(len(v) for v in pairs.values())} | tokens sensibles: {len(tokens)} '
      f'| por token: {len(token_map)} | rutas de usuario: {len(user_path_files)} archivos | dirección: '
      f'{len(address_files)} archivos | Loguisoft: {len(loguisoft_files)} archivos | nombres: {len(nombres)} en '
      f'{len(name_files)} archivos | montos: {len(montos)} en {len(montos_files)} archivos '
      f'| correos de autor a reemplazar: {len(emails)}')
