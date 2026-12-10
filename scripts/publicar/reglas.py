"""Reglas del control de publicación (D-150) que no usan valores reales.

Las usan `control.py` (todo el historial reescrito, en la sincronización) y `control_pr.py` (las líneas nuevas de un
PR del privado, en el CI). Las reglas que necesitan los valores reales (`mapa.json`: tokens, nombres reemplazados,
montos y dirección) quedan solo en `control.py`.
"""
import re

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
    'secreto:mysql_identified': re.compile(r"(?i)IDENTIFIED[ ]BY '[^<'][^']*'"),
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

LOGUISOFT_ARS = re.compile(r'(?i)(?=.*loguisoft)(?:.*ARS ?\d[\d.,]* ?(?:y|a|al|–|-) ?(?:ARS ?)?\d|.*dólar esté por debajo de ARS ?\d)')
LOGUISOFT_ANY_ARS = re.compile(r'ARS ?\d[\d.,]*')

NOMBRES = ('Agustín Agustin Alejandro Alejandra Ana Andrea Andrés Ariel Beatriz Bruno Carla Carlos Carolina Claudia '
           'Cristian Daniel Daniela Diego Eduardo Elena Emilia Esteban Eugenia Facundo Federico Fernanda Fernando '
           'Florencia Franco Gabriel Gabriela Graciela Guillermo Gustavo Héctor Hugo Ignacio Javier Jorge José Josefina '
           'Juan Julia Julián Laura Leandro Lorena Lucas Lucía Luis Luciana Marcela Marcelo María Mariana Mario Marta '
           'Martín la dueña Matías Mauricio Micaela Miguel Mónica Natalia Nicolás Norma Pablo Patricia Paula Pedro '
           'Ramiro Raúl Ricardo Roberto Rocío Rodrigo Romina Rosa Ruben Santiago Sebastián Silvia Sofía Susana Tomás '
           'Valentina Valeria Verónica Victoria Walter Ximena').split()
NAME = re.compile(r'\b(' + '|'.join(NOMBRES) + r')\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})?)\b')
# Rutas con datos ficticios a propósito: tests, scripts, semillas (también `demo/seed.ts`, D-152) y muestras.
FICTICIO = re.compile(r'^(apps/[^/]+/test/|scripts/|apps/api/prisma/seed|apps/api/src/demo/seed\.ts$|docs/changes/[^ ]*muestra)')
STOP = {'Pérez', 'Gómez', 'García', 'González', 'Rodríguez', 'López', 'Fernández', 'Martínez', 'Ejemplo', 'Prueba', 'Test'}

# Tipos que nunca se aprueban (o, los `secreto:`, solo con el control aprobado por Agus): `sincronizar.sh` frena.
PROHIBIDOS = ('dato_quitado', 'dato_en_mensaje', 'nombre_reemplazado', 'nombre_en_mensaje', 'costo_loguisoft',
              'ars_loguisoft_en_mensaje', 'secreto:', 'ruta_de_usuario', 'reemplazo_no_aplicado', 'captura',
              'infra:tailnet', 'cuit_valido', 'ars_en_linea_loguisoft')
CAPTURAS = re.compile(r'(^|/)capturas[^/]*/')
# Solo para `control_pr.py`: valores de prueba ficticios que la sincronización ya tiene aprobados en el control
# aprobado. El CI no tiene la clave del control para reconocerlos por su id, así que se listan acá (son públicos y
# ficticios). Uno nuevo no se agrega acá: se corrige en la rama.
FICTICIOS_APROBADOS = {'p', 'ficticio', 'Synthetic-test-password-123!'}
