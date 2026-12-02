<#
.SYNOPSIS
  OPS-04b · Instala o actualiza Indecia en la PC servidor a una versión APROBADA (un commit o una etiqueta de main),
  y deja registrado qué versión quedó instalada. Guía: docs/operacion/instalacion.md.

.DESCRIPTION
  Orden (CLAUDE.md: migración antes que el código):
    1. Controles (no cambian nada): Node 24, git, .env de producción, código sin cambios a mano, versión aprobada
       (un commit de la línea principal de origin/main: los merges, no los commits sueltos de una rama).
    2. Confirmación del respaldo (o, en la primera instalación, de que la base es nueva).
    3. Deja el bloqueo del respaldo nocturno (C:\Indecia-respaldo\instalacion-en-curso.lock, D-146; frena si hay un
       respaldo corriendo y lo borra al terminar), detiene el
       servicio, pone el código en esa versión, instala dependencias y compila.
    4. Migraciones con el usuario de migraciones (la clave se pide en el momento y no se guarda).
    5. Registra la versión (apps/api/version.json e instalaciones.log).
    6. Arranca el servicio y espera /api/health con el commit nuevo y /api/ready (la API llega a la base).
  -Volver: instala una versión ANTERIOR sin migraciones; solo si el PR dice que volver el código es compatible.

.EXAMPLE
  .\scripts\ops\instalar.ps1 -Version v0.2.0
.EXAMPLE
  .\scripts\ops\instalar.ps1 -Version 1a2b3c4 -Volver
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [switch]$Volver,
  [string]$Servicio = 'Indecia',
  [string]$UsuarioMigraciones = 'indecia_migrate',
  # Sin servicio de Windows: solo la primera instalación, antes de crear el servicio (guía, paso 8).
  [switch]$SinServicio,
  # Solo para el ensayo en una PC de desarrollo: permite responder las preguntas con variables INDECIA_ENSAYO_*.
  [switch]$Ensayo
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$RamaAprobada = 'main' # fija: la versión aprobada es la que está en main (`seguridad`)
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$api = Join-Path $raiz 'apps\api'
$envFile = Join-Path $api '.env'
$versionFile = Join-Path $api 'version.json'
$logFile = Join-Path $raiz 'instalaciones.log'
$patronVersion = '^[A-Za-z0-9_][A-Za-z0-9_./-]{0,99}$' # el mismo que acepta apps/api/src/version.ts

function Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Registrar($texto) { Add-Content -Path $logFile -Encoding utf8 -Value ("{0} | {1} | {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Version, $texto) }
function Frenar($texto) { Write-Host "`nNO SE INSTALÓ NADA NUEVO: $texto" -ForegroundColor Red; Registrar "FRENADO: $texto"; exit 1 }
function Ejecutar([string]$que, [scriptblock]$bloque) {
  & $bloque
  if ($LASTEXITCODE -ne 0) { throw "Falló: $que (código $LASTEXITCODE)" }
}
function LeerEnv([string]$nombre) {
  $linea = Get-Content $envFile | Where-Object { $_ -match "^\s*$nombre\s*=" } | Select-Object -Last 1
  if (-not $linea) { return $null }
  return ($linea -replace "^\s*$nombre\s*=\s*", '').Trim().Trim('"')
}
function Ensayo([string]$nombre) {
  $valor = [Environment]::GetEnvironmentVariable($nombre)
  if ($valor) { Remove-Item "Env:$nombre" } # se usa una vez y se borra del proceso
  return $valor
}

# ---------------------------------------------------------------- 1. Controles (no cambian nada)
Paso '1/6 Controles'
# Las variables de ensayo nunca valen en la PC del local (`seguridad`): si están definidas sin -Ensayo, se frena.
if (-not $Ensayo -and (Get-ChildItem Env: | Where-Object { $_.Name -like 'INDECIA_ENSAYO_*' })) { Frenar 'hay variables INDECIA_ENSAYO_* definidas; son solo para el ensayo. Cerrá esta ventana y abrí otra.' }
if ($Ensayo -and -not $SinServicio) { Frenar '-Ensayo va siempre con -SinServicio.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Frenar 'falta Node 24 (guía, paso 4).' }
$node = & node -v
if ($node -notmatch '^v24\.') { Frenar "hace falta Node 24 (hay: $node)." }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Frenar 'falta git (guía, paso 4).' }
if (-not (Test-Path $envFile)) { Frenar "falta $envFile (guía, paso 7)." }
foreach ($nombre in 'NODE_ENV', 'PUBLIC_ORIGIN', 'WEB_DIST', 'DATABASE_URL') { if (-not (LeerEnv $nombre)) { Frenar "falta $nombre en apps\api\.env." } }
if ((LeerEnv 'NODE_ENV') -ne 'production') { Frenar 'NODE_ENV tiene que ser production en apps\api\.env.' }
if ((LeerEnv 'PUBLIC_ORIGIN') -notmatch '^https://[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$' -and -not $Ensayo) { Frenar 'PUBLIC_ORIGIN tiene que ser la dirección https://<pc>.<tailnet>.ts.net de Tailscale (guía, paso 6).' }
# Si DATABASE_URL está mal escrita, no se muestra (tiene la clave de la app).
try { $appUrl = [Uri](LeerEnv 'DATABASE_URL'); $appUser = [Uri]::UnescapeDataString(($appUrl.UserInfo -split ':')[0]) }
catch { Frenar 'DATABASE_URL de apps\api\.env está mal escrita (revisala sin mostrarla; guía, paso 7).' }
if ($appUser -in @('root', $UsuarioMigraciones)) { Frenar "DATABASE_URL usa '$appUser'; la app va con su usuario de solo datos (D-136)." }
if (& git -C $raiz status --porcelain --untracked-files=no) { Frenar 'hay cambios a mano en el código; la PC servidor no se edita a mano.' }
if ($SinServicio -and (Get-Service $Servicio -ErrorAction SilentlyContinue)) { Frenar "ya existe el servicio ${Servicio}: corré el script sin -SinServicio." }

# La versión: una etiqueta o un commit (nunca una rama), en la línea principal de origin/main.
if ($Version -notmatch $patronVersion) { Frenar "'$Version' no es una versión válida (una etiqueta o un commit)." }
Ejecutar 'git fetch' { & git -C $raiz fetch --quiet --tags --force origin }
& git -C $raiz show-ref --quiet --verify "refs/heads/$Version"; $esRamaLocal = ($LASTEXITCODE -eq 0)
& git -C $raiz show-ref --quiet --verify "refs/remotes/origin/$Version"; $esRamaRemota = ($LASTEXITCODE -eq 0)
if ($esRamaLocal -or $esRamaRemota) { Frenar "'$Version' es una rama; pasá la etiqueta o el commit aprobado." }
$commit = & git -C $raiz rev-parse --verify --quiet "$Version^{commit}"
if (-not $commit) { Frenar "no existe la versión '$Version'." }
$principal = & git -C $raiz rev-list --first-parent "origin/$RamaAprobada"
if ($principal -notcontains $commit) { Frenar "la versión '$Version' no está en ${RamaAprobada}: no está aprobada." }

$anterior = $null
if (Test-Path $versionFile) { $anterior = Get-Content $versionFile -Raw | ConvertFrom-Json }
if ($anterior) {
  Write-Host "Instalada: $($anterior.ref) ($($anterior.commit.Substring(0, 7))), desde el $($anterior.installedAt)."
  if ($anterior.commit -eq $commit) {
    if ($Volver) { Frenar "'$Version' es la versión instalada; para reinstalarla, corré el mismo comando sin -Volver." }
    Write-Host 'Es la misma versión: se reinstala.'
  } else {
    & git -C $raiz merge-base --is-ancestor $commit $anterior.commit
    $esAnterior = ($LASTEXITCODE -eq 0)
    if ($esAnterior -and -not $Volver) { Frenar "'$Version' es anterior a la instalada; para volver, usá -Volver (guía, paso 13)." }
    if (-not $esAnterior -and $Volver) { Frenar "'$Version' no es anterior a la instalada; -Volver es solo para volver atrás." }
  }
} elseif ($Volver) { Frenar 'no hay versión instalada a la que volver.' }
Write-Host "A instalar: $Version ($($commit.Substring(0, 7)))$(if ($Volver) { ', volviendo atrás, sin migraciones' })."

# ---------------------------------------------------------------- 2. Respaldo
Paso '2/6 Respaldo'
$pregunta = if ($anterior) { '¿Hiciste y comprobaste el respaldo de hoy? Escribí SI para seguir' }
            else { 'Primera instalación: ¿la base es nueva, sin datos? (si tiene datos, hacé antes el respaldo). Escribí SI para seguir' }
$respuesta = if ($Ensayo) { Ensayo 'INDECIA_ENSAYO_RESPALDO' } else { Read-Host $pregunta }
if ($respuesta -cne 'SI') { Frenar 'sin respaldo (o sin confirmar que la base es nueva) no se instala.' }

# Bloqueo para el respaldo nocturno (D-146): mientras exista este archivo, respaldo.mjs no vuelca (INSTALL_IN_PROGRESS),
# porque un ALTER de una migración en medio del volcado rompe la foto.
# - Va en C:\Indecia-respaldo (no en C:\Indecia, que el usuario de la tarea no puede leer). Si esa carpeta no existe,
#   todavía no hay respaldo instalado y no hace falta.
# - Se crea recién acá, después de la pregunta del respaldo, para que se pueda correr el respaldo a mano mientras el
#   script espera el SI.
# - Primero se crea el bloqueo y DESPUÉS se mira si hay un respaldo corriendo (la tarea, o el respaldo-en-curso.lock que
#   deja respaldo.mjs en su workDir); respaldo.mjs hace lo mismo al revés. Así, si arrancan a la vez, uno ve al otro.
# - Se borra al terminar, también si falla o se frena (el finally del final corre aunque haya un exit).
$baseRespaldo = 'C:\Indecia-respaldo'
$bloqueoRespaldo = $null
if (Test-Path $baseRespaldo) {
  $bloqueoRespaldo = Join-Path $baseRespaldo 'instalacion-en-curso.lock'
  Set-Content -Path $bloqueoRespaldo -Encoding ascii -Value ("instalando {0} desde {1}" -f $Version, (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
  $trabajoRespaldo = Join-Path $baseRespaldo 'trabajo'
  try {
    $cfgRespaldo = Get-Content -Raw -Encoding UTF8 (Join-Path $baseRespaldo 'config\respaldo.json') | ConvertFrom-Json
    if ($cfgRespaldo.workDir) { $trabajoRespaldo = [string]$cfgRespaldo.workDir }
  } catch { } # sin configuración legible queda la carpeta por defecto
  $tareaRespaldo = Get-ScheduledTask -TaskName 'Indecia respaldo' -ErrorAction SilentlyContinue
  $tareaCorriendo = [bool]($tareaRespaldo -and $tareaRespaldo.State -eq 'Running')
  if ($tareaCorriendo -or (Test-Path (Join-Path $trabajoRespaldo 'respaldo-en-curso.lock'))) {
    Remove-Item -Path $bloqueoRespaldo -Force -ErrorAction SilentlyContinue
    Frenar ("hay un respaldo corriendo; esperá a que termine y volvé a correr el script. Si no hay ninguno (Programador de tareas, " +
      '"Indecia respaldo") y el archivo respaldo-en-curso.lock de la carpeta de trabajo del respaldo tiene más de 1 hora, es de una corrida cortada: borralo.')
  }
}
try { # hasta el final del script (sin sangría extra, para no mover todo lo que sigue)

# ---------------------------------------------------------------- 3. Código
Paso '3/6 Código, dependencias y compilación'
$servicioExiste = (-not $SinServicio) -and [bool](Get-Service $Servicio -ErrorAction SilentlyContinue)
if ($servicioExiste) { Stop-Service $Servicio; Write-Host "Servicio $Servicio detenido." }
Registrar "INICIO desde $(if ($anterior) { $anterior.commit } else { 'nada' })"
try {
  Ejecutar 'git checkout' { & git -C $raiz checkout --quiet --detach $commit }
  Push-Location $raiz
  try {
    Ejecutar 'npm ci' { & npm ci --no-audit --no-fund }
    Ejecutar 'prisma generate' { & npm run db:generate }
    Ejecutar 'npm run build' { & npm run build }
  } finally { Pop-Location }

  # -------------------------------------------------------------- 4. Migraciones (antes de arrancar el código nuevo)
  Paso '4/6 Migraciones'
  if ($Volver) {
    Write-Host 'Volviendo atrás: no se corren migraciones. La base queda como está.' -ForegroundColor Yellow
  } else {
    $bstr = [IntPtr]::Zero
    try {
      $clave = if ($Ensayo) { Ensayo 'INDECIA_ENSAYO_CLAVE_MIGRACIONES' } else {
        $segura = Read-Host "Clave de $UsuarioMigraciones (no se ve al escribir y no se guarda)" -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
      }
      $migrar = New-Object UriBuilder $appUrl
      $migrar.UserName = [Uri]::EscapeDataString($UsuarioMigraciones)
      $migrar.Password = [Uri]::EscapeDataString($clave)
      $env:DATABASE_URL = $migrar.Uri.AbsoluteUri
      Push-Location $api
      try { Ejecutar 'prisma migrate deploy' { & npx prisma migrate deploy } } finally { Pop-Location }
    } finally {
      Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
      if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
      $clave = $null; $migrar = $null
    }
  }

  # -------------------------------------------------------------- 5. Registro de la versión
  Paso '5/6 Registro de la versión'
  $instalada = [ordered]@{ commit = $commit; ref = $Version; installedAt = (Get-Date).ToUniversalTime().ToString('o', [Globalization.CultureInfo]::InvariantCulture); previous = $(if ($anterior) { $anterior.commit } else { $null }) }
  [IO.File]::WriteAllText($versionFile, ($instalada | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
} catch {
  Write-Host "`nFALLÓ LA INSTALACIÓN: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'La versión registrada sigue siendo la anterior y el servicio quedó detenido. Guía, paso 14.' -ForegroundColor Red
  Registrar "FALLÓ: $($_.Exception.Message)"
  exit 1
}

# ---------------------------------------------------------------- 6. Arranque y salud
Paso '6/6 Arranque y salud'
if ($SinServicio) {
  Registrar "OK sin servicio $commit"
  Write-Host "`nInstalado sin servicio: $Version ($($commit.Substring(0, 7))). Seguí con el paso 9 de la guía (el servicio)." -ForegroundColor Green
  exit 0
}
if (-not $servicioExiste) {
  Registrar "INSTALADO SIN SERVICIO $commit"
  Write-Host "`nEl código y las migraciones quedaron instalados, pero no existe el servicio $Servicio. Guía, paso 9." -ForegroundColor Yellow
  exit 1
}
$puerto = if (LeerEnv 'PORT') { LeerEnv 'PORT' } else { '3001' }
Start-Service $Servicio
$hasta = (Get-Date).AddSeconds(90)
$ok = $false
do {
  Start-Sleep -Seconds 2
  try {
    $salud = Invoke-RestMethod -Uri "http://127.0.0.1:$puerto/api/health" -TimeoutSec 5
    $listo = Invoke-RestMethod -Uri "http://127.0.0.1:$puerto/api/ready" -TimeoutSec 5
    $ok = $salud.PSObject.Properties['version'] -and $salud.version.commit -eq $commit -and $listo.status -eq 'ready'
  } catch { $ok = $false }
} until ($ok -or (Get-Date) -gt $hasta)
if (-not $ok) {
  Registrar 'FALLÓ: /api/health o /api/ready no respondieron con la versión nueva'
  Write-Host "`nLa versión nueva quedó registrada, pero la API no respondió lista en 90 s. Guía, paso 14." -ForegroundColor Red
  exit 1
}
Registrar "OK $commit"
Write-Host "`nListo: Indecia $Version ($($commit.Substring(0, 7))) instalado, respondiendo y con la base." -ForegroundColor Green
} finally {
  # El respaldo nocturno vuelve a correr. Si este script se cortó a la fuerza (ventana cerrada), el archivo queda y la app
  # avisa que el respaldo falló con INSTALL_IN_PROGRESS: se borra a mano (C:\Indecia-respaldo\instalacion-en-curso.lock).
  if ($bloqueoRespaldo) { Remove-Item -Path $bloqueoRespaldo -Force -ErrorAction SilentlyContinue }
}
