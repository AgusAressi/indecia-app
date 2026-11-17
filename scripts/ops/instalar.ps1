<#
.SYNOPSIS
  OPS-04b · Instala o actualiza Indecia en la PC servidor a una versión APROBADA (un commit o una etiqueta que ya esté
  en main), y deja registrado qué versión quedó instalada.

.DESCRIPTION
  Orden (CLAUDE.md: migración antes que el código):
    1. Controles: Node 24, git, .env de producción, repo sin cambios locales, versión aprobada (está en origin/main).
    2. Confirmación del respaldo (si la base ya existe).
    3. Detiene el servicio, pone el código en esa versión, instala dependencias y compila.
    4. Migraciones con el usuario de migraciones (la clave se pide en el momento y no se guarda).
    5. Registra la versión (apps/api/version.json e instalaciones.log), arranca el servicio y espera /api/health.
  Para VOLVER a una versión anterior: -Volver. No corre migraciones (son aditivas: la versión anterior funciona con la
  base nueva). Ver la guía, "Volver a la versión anterior".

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
  [string]$RamaAprobada = 'main',
  # Solo para el ensayo en una PC de desarrollo: no toca ningún servicio de Windows.
  [switch]$SinServicio
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$api = Join-Path $raiz 'apps\api'
$envFile = Join-Path $api '.env'
$versionFile = Join-Path $api 'version.json'
$logFile = Join-Path $raiz 'instalaciones.log'

function Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Frenar($texto) { Write-Host "`nNO SE INSTALÓ NADA NUEVO: $texto" -ForegroundColor Red; Registrar "FRENADO: $texto"; exit 1 }
function Registrar($texto) { Add-Content -Path $logFile -Encoding utf8 -Value ("{0} | {1} | {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Version, $texto) }
function Ejecutar([string]$que, [scriptblock]$bloque) {
  & $bloque
  if ($LASTEXITCODE -ne 0) { throw "Falló: $que (código $LASTEXITCODE)" }
}
function GitSalida { $salida = & git -C $raiz @args; if ($LASTEXITCODE -ne 0) { throw "Falló: git $($args -join ' ')" }; return $salida }
function LeerEnv([string]$nombre) {
  $linea = Get-Content $envFile | Where-Object { $_ -match "^\s*$nombre\s*=" } | Select-Object -Last 1
  if (-not $linea) { return $null }
  return ($linea -replace "^\s*$nombre\s*=\s*", '').Trim().Trim('"')
}

# ---------------------------------------------------------------- 1. Controles (no cambian nada)
Paso '1/6 Controles'
$node = (& node -v) 2>$null
if ($node -notmatch '^v24\.') { Frenar "hace falta Node 24 (hay: $node)." }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Frenar 'falta git.' }
if (-not (Test-Path $envFile)) { Frenar "falta $envFile (copialo de .env.example y completalo, ver la guía)." }
foreach ($nombre in 'NODE_ENV', 'PUBLIC_ORIGIN', 'WEB_DIST', 'DATABASE_URL') { if (-not (LeerEnv $nombre)) { Frenar "falta $nombre en apps\api\.env." } }
if ((LeerEnv 'NODE_ENV') -ne 'production') { Frenar 'NODE_ENV tiene que ser production en apps\api\.env.' }
$appUrl = [Uri](LeerEnv 'DATABASE_URL')
$appUser = [Uri]::UnescapeDataString(($appUrl.UserInfo -split ':')[0])
if ($appUser -in @('root', $UsuarioMigraciones)) { Frenar "DATABASE_URL usa '$appUser'; la app va con su usuario de solo datos (D-136)." }
if (GitSalida status --porcelain --untracked-files=no) { Frenar 'hay cambios locales en el código; la PC servidor no se edita a mano.' }

Ejecutar 'git fetch' { & git -C $raiz fetch --quiet --tags origin }
$commit = (& git -C $raiz rev-parse --verify --quiet "$Version^{commit}")
if (-not $commit) { Frenar "no existe la versión '$Version'." }
& git -C $raiz merge-base --is-ancestor $commit "origin/$RamaAprobada"
if ($LASTEXITCODE -ne 0) { Frenar "la versión '$Version' no está en ${RamaAprobada}: no está aprobada." }

$anterior = $null
if (Test-Path $versionFile) { $anterior = Get-Content $versionFile -Raw | ConvertFrom-Json }
if ($anterior) {
  Write-Host "Instalada: $($anterior.ref) ($($anterior.commit.Substring(0, 7))), desde el $($anterior.installedAt)."
  if ($anterior.commit -eq $commit) { Write-Host 'Es la misma versión: se reinstala.' }
  else {
    & git -C $raiz merge-base --is-ancestor $commit $anterior.commit
    $esAnterior = ($LASTEXITCODE -eq 0)
    if ($esAnterior -and -not $Volver) { Frenar "'$Version' es anterior a la instalada; para volver, usá -Volver (ver la guía)." }
    if (-not $esAnterior -and $Volver) { Frenar "'$Version' no es anterior a la instalada; -Volver es solo para volver atrás." }
  }
} elseif ($Volver) { Frenar 'no hay versión instalada a la que volver.' }
Write-Host "A instalar: $Version ($($commit.Substring(0, 7)))$(if ($Volver) { ', volviendo atrás, sin migraciones' })."

# ---------------------------------------------------------------- 2. Respaldo
Paso '2/6 Respaldo'
if ($anterior) {
  $respuesta = if ($env:INDECIA_ENSAYO_RESPALDO) { $env:INDECIA_ENSAYO_RESPALDO } else { Read-Host 'Ya hay una instalación. ¿Hiciste y comprobaste el respaldo de hoy? Escribí SI para seguir' }
  if ($respuesta -cne 'SI') { Frenar 'sin respaldo no se actualiza.' }
} else { Write-Host 'Primera instalación: no hay datos que respaldar.' }

# ---------------------------------------------------------------- 3. Código
Paso '3/6 Código, dependencias y compilación'
if (-not $SinServicio -and (Get-Service $Servicio -ErrorAction SilentlyContinue)) { Stop-Service $Servicio; Write-Host "Servicio $Servicio detenido." }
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
    Write-Host 'Volviendo atrás: no se corren migraciones. La base queda como está (las migraciones son aditivas).' -ForegroundColor Yellow
  } else {
    $clave = if ($env:INDECIA_ENSAYO_CLAVE_MIGRACIONES) { $env:INDECIA_ENSAYO_CLAVE_MIGRACIONES } else {
      $segura = Read-Host "Clave de $UsuarioMigraciones (no se guarda)" -AsSecureString
      [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura))
    }
    $migrar = New-Object UriBuilder $appUrl
    $migrar.UserName = [Uri]::EscapeDataString($UsuarioMigraciones)
    $migrar.Password = [Uri]::EscapeDataString($clave)
    $env:DATABASE_URL = $migrar.Uri.AbsoluteUri
    Push-Location $api
    try { Ejecutar 'prisma migrate deploy' { & npx prisma migrate deploy } }
    finally { Pop-Location; Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue; $clave = $null }
  }

  # -------------------------------------------------------------- 5. Registro de la versión
  Paso '5/6 Registro de la versión'
  $ref = if ($Version -match '^[\w./-]{1,100}$') { $Version } else { $commit.Substring(0, 12) }
  $instalada = [ordered]@{ commit = $commit; ref = $ref; installedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'); previous = $(if ($anterior) { $anterior.commit } else { $null }) }
  [IO.File]::WriteAllText($versionFile, ($instalada | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
} catch {
  Write-Host "`nFALLÓ LA INSTALACIÓN: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'El servicio quedó detenido. Mirá la guía, "Si la instalación falla".' -ForegroundColor Red
  Registrar "FALLÓ: $($_.Exception.Message)"
  exit 1
}

# ---------------------------------------------------------------- 6. Arranque y salud
Paso '6/6 Arranque y salud'
$puerto = if (LeerEnv 'PORT') { LeerEnv 'PORT' } else { '3001' }
if ($SinServicio) { Write-Host 'Ensayo: sin servicio. Arrancá la API a mano y comprobá /api/health.'; Registrar "OK (sin servicio) $commit"; exit 0 }
if (-not (Get-Service $Servicio -ErrorAction SilentlyContinue)) { Frenar "no existe el servicio $Servicio (ver la guía, paso del servicio)." }
Start-Service $Servicio
$hasta = (Get-Date).AddSeconds(60)
do {
  Start-Sleep -Seconds 2
  try { $salud = Invoke-RestMethod -Uri "http://127.0.0.1:$puerto/api/health" -TimeoutSec 5 } catch { $salud = $null }
  $ok = $salud -and $salud.PSObject.Properties['version'] -and $salud.version.commit -eq $commit
} until ($ok -or (Get-Date) -gt $hasta)
if (-not $ok) {
  Write-Host "`nLa API no respondió con la versión nueva en 60 s. Mirá los logs del servicio (guía, 'Si la instalación falla')." -ForegroundColor Red
  Registrar "FALLÓ: sin respuesta de /api/health"
  exit 1
}
Registrar "OK $commit"
Write-Host "`nListo: Indecia $ref ($($commit.Substring(0, 7))) instalado y respondiendo." -ForegroundColor Green
