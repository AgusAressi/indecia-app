<#
.SYNOPSIS
  Respaldo cifrado (D-146) · Registra (o actualiza) la tarea de Windows "Indecia respaldo", que corre todas las noches
  respaldo.mjs con el usuario indecia-respaldo. Guía: docs/operacion/respaldo.md, pasos 3 y 6.

.DESCRIPTION
  1. Controles (no cambian nada): administrador, hora, Node 24, el usuario existe y NO es administrador, la configuración
     y sus carpetas (workDir y logDir dentro de C:\Indecia-respaldo; la copia local, en un lugar razonable).
  2. Permisos de C:\Indecia-respaldo, sin herencia: Administradores y SYSTEM control total, indecia-respaldo solo lectura
     y ejecución. Modificar solo en workDir, logDir y la carpeta de la copia local (a esa también se le saca la herencia).
     La carpeta "secreto" no se toca (ya queda sin herencia en el paso 3 de la guía).
  3. Copia respaldo.mjs y respaldo-lib.mjs a C:\Indecia-respaldo\bin: la tarea corre desde ahí, porque C:\Indecia es solo
     para Administradores y SYSTEM (instalacion.md) y así no se toca. Después de instalar una versión nueva que cambie
     estos scripts, se vuelve a correr este script.
  4. Registra la tarea:
     - todos los días a la hora pedida (por defecto 23:00), también domingos;
     - "Ejecutar la tarea lo antes posible si se omitió un inicio programado" (D-69, CP-SEG-19);
     - si ya está corriendo, no arranca otra; se detiene si dura más de 1 hora;
     - no exige corriente alterna ni red (sin red, igual hace la copia local y lo anota);
     - "Ejecutar tanto si el usuario inició sesión como si no", con indecia-respaldo, sin privilegios elevados.
  -CopiaLocal actualiza localCopyDir en la configuración; sin -CopiaLocal queda como está; -SinCopiaLocal la saca.
  La contraseña del usuario se pide en el momento, no se muestra y no se guarda en ningún archivo (la guarda Windows,
  como en cualquier tarea "tanto si inició sesión como si no").

.EXAMPLE
  .\scripts\ops\instalar-respaldo.ps1
.EXAMPLE
  .\scripts\ops\instalar-respaldo.ps1 -Hora 22:30 -CopiaLocal D:\Indecia-respaldo\copias
#>
[CmdletBinding()]
param(
  [string]$Hora = '23:00',
  [string]$CopiaLocal,
  [switch]$SinCopiaLocal,
  [string]$Usuario = 'indecia-respaldo',
  [string]$Config = 'C:\Indecia-respaldo\config\respaldo.json'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$NombreTarea = 'Indecia respaldo'
$Base = 'C:\Indecia-respaldo'
$Bin = Join-Path $Base 'bin'
$Admins = '*S-1-5-32-544'
$Sistema = '*S-1-5-18'

function Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Frenar($texto) { Write-Host "`nNO SE REGISTRÓ LA TAREA: $texto" -ForegroundColor Red; exit 1 }
function RutaCompleta([string]$ruta) { return [IO.Path]::GetFullPath($ruta).TrimEnd('\') }
# ¿$ruta es $carpeta o está adentro? Con la barra al final, así C:\Indecia-respaldo no cuenta como "dentro de C:\Indecia".
function Dentro([string]$ruta, [string]$carpeta) {
  if (-not $carpeta) { return $false }
  return ((RutaCompleta $ruta) + '\').StartsWith((RutaCompleta $carpeta) + '\', [StringComparison]::OrdinalIgnoreCase)
}
function PonerPermisos([string]$que, [string[]]$argumentos) {
  & icacls.exe @argumentos | Out-Null
  if ($LASTEXITCODE -ne 0) { Frenar "no se pudieron poner los permisos de $que (icacls, código $LASTEXITCODE)." }
}

# ---------------------------------------------------------------- 1. Controles (no cambian nada)
Paso '1/5 Controles'
$identidad = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $identidad.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Frenar 'abrí PowerShell como administrador.' }
if ($Hora -notmatch '^([01][0-9]|2[0-3]):[0-5][0-9]$') { Frenar "la hora '$Hora' no es válida; usá HH:mm, por ejemplo 23:00." }
if ($CopiaLocal -and $SinCopiaLocal) { Frenar 'usá -CopiaLocal o -SinCopiaLocal, no los dos.' }
if ($CopiaLocal -and -not [IO.Path]::IsPathRooted($CopiaLocal)) { Frenar '-CopiaLocal tiene que ser una ruta completa, por ejemplo D:\Indecia-respaldo\copias.' }
foreach ($archivo in 'respaldo.mjs', 'respaldo-lib.mjs') {
  if (-not (Test-Path (Join-Path $PSScriptRoot $archivo))) { Frenar "falta $archivo en $PSScriptRoot." }
}
$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCmd) { Frenar 'falta Node 24 (guía de instalación, paso 4).' }
$node = $nodeCmd.Source
$versionNode = & $node -v
if ($versionNode -notmatch '^v24\.') { Frenar "hace falta Node 24 (hay: $versionNode)." }

try { $cuenta = Get-LocalUser -Name $Usuario } catch { Frenar "no existe el usuario local $Usuario (guía del respaldo, paso 3)." }
# El usuario de la tarea no puede ser administrador (si alguien abusa del script, no toma la PC). Si no se puede
# comprobar, no se sigue.
try {
  $miembros = @(Get-LocalGroupMember -SID 'S-1-5-32-544' -ErrorAction Stop)
} catch {
  Frenar "no se pudo comprobar si $Usuario es administrador (Get-LocalGroupMember falló; suele pasar con cuentas borradas que quedaron en el grupo Administradores: sacalas en 'Usuarios y grupos locales' y volvé a correr)."
}
if ($miembros | Where-Object { $_.SID -and $_.SID.Value -eq $cuenta.SID.Value }) { Frenar "$Usuario es administrador; tiene que ser un usuario estándar (guía del respaldo, paso 3)." }

if (-not (Test-Path $Config)) { Frenar "falta la configuración $Config (copiá scripts\ops\respaldo.ejemplo.json; guía del respaldo, paso 4)." }
try { $cfg = Get-Content $Config -Raw -Encoding UTF8 | ConvertFrom-Json } catch { Frenar "$Config no es un JSON válido." }
foreach ($campo in 'workDir', 'logDir') {
  if (-not $cfg.PSObject.Properties[$campo] -or -not $cfg.$campo) { Frenar "falta $campo en $Config." }
}

# Carpetas, antes de dar ningún permiso.
$reservadas = @('secreto', 'bin', 'config') | ForEach-Object { Join-Path $Base $_ }
foreach ($campo in 'workDir', 'logDir') {
  $ruta = [string]$cfg.$campo
  if (-not [IO.Path]::IsPathRooted($ruta)) { Frenar "$campo tiene que ser una ruta completa." }
  if (-not (Dentro $ruta $Base) -or (RutaCompleta $ruta) -ieq (RutaCompleta $Base)) { Frenar "$campo tiene que ser una carpeta dentro de $Base (por ejemplo $Base\trabajo y $Base\logs)." }
  foreach ($reservada in $reservadas) { if (Dentro $ruta $reservada) { Frenar "$campo no puede estar en $reservada." } }
}
$copia = if ($SinCopiaLocal) { $null } elseif ($CopiaLocal) { $CopiaLocal } elseif ($cfg.PSObject.Properties['localCopyDir'] -and $cfg.localCopyDir) { [string]$cfg.localCopyDir } else { $null }
if ($copia) {
  if (-not [IO.Path]::IsPathRooted($copia)) { Frenar 'la carpeta de la copia local tiene que ser una ruta completa.' }
  $completa = RutaCompleta $copia
  if ([IO.Path]::GetPathRoot($completa).TrimEnd('\') -ieq $completa) { Frenar 'la copia local no puede ser la raíz de un disco: usá una carpeta, por ejemplo D:\Indecia-respaldo\copias.' }
  $prohibidas = @('C:\Indecia', 'C:\Users', 'C:\ProgramData') + $reservadas +
    @($env:windir, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432, $env:ProgramData, (Join-Path $env:SystemDrive 'Users'))
  foreach ($prohibida in $prohibidas) { if ($prohibida -and (Dentro $completa $prohibida)) { Frenar "la copia local no puede estar dentro de $prohibida." } }
  foreach ($campo in 'workDir', 'logDir') { if ($completa -ieq (RutaCompleta ([string]$cfg.$campo))) { Frenar "la copia local no puede ser la misma carpeta que $campo." } }
  # A esa carpeta se le saca la herencia y el respaldo borra ahí sus copias viejas: tiene que no existir, estar vacía o
  # tener solo copias del respaldo (o un .part de una copia cortada). Si tiene otra cosa, es otra carpeta: no se toca.
  if (Test-Path -LiteralPath $completa) {
    if (-not (Test-Path -LiteralPath $completa -PathType Container)) { Frenar "$completa existe y no es una carpeta." }
    $ajenos = @(Get-ChildItem -LiteralPath $completa -Force | Where-Object { $_.PSIsContainer -or $_.Name -notmatch '^indecia-\d{4}-\d{2}-\d{2}-\d{6}\.sql\.gz\.age(\.part)?$' })
    if ($ajenos.Count -gt 0) { Frenar "$completa tiene otros archivos o carpetas ($($ajenos.Count)); usá una carpeta nueva o vacía para la copia local." }
  }
}

# ---------------------------------------------------------------- 2. Permisos
Paso '2/5 Permisos'
if (-not (Test-Path $Base)) { New-Item -ItemType Directory -Path $Base -Force | Out-Null }
# Sin herencia: así no quedan "Usuarios autentificados" con Modificar (lo que hereda una carpeta nueva en C:\). /reset
# primero deja solo lo heredado, y /inheritance:r lo saca; quedan nada más que los tres permisos de abajo.
PonerPermisos $Base @($Base, '/reset')
PonerPermisos $Base @($Base, '/inheritance:r', '/grant:r', "${Admins}:(OI)(CI)F", "${Sistema}:(OI)(CI)F", "${Usuario}:(OI)(CI)RX")
foreach ($carpeta in @([string]$cfg.workDir, [string]$cfg.logDir)) {
  if (-not (Test-Path $carpeta)) { New-Item -ItemType Directory -Path $carpeta -Force | Out-Null; Write-Host "Creada $carpeta." }
  # Modificar (sin control total), heredado por lo que se cree adentro; lo demás lo hereda de C:\Indecia-respaldo.
  PonerPermisos $carpeta @($carpeta, '/grant:r', "${Usuario}:(OI)(CI)M")
}
if ($copia) {
  if (-not (Test-Path $copia)) { New-Item -ItemType Directory -Path $copia -Force | Out-Null; Write-Host "Creada $copia." }
  PonerPermisos $copia @($copia, '/inheritance:r', '/grant:r', "${Admins}:(OI)(CI)F", "${Sistema}:(OI)(CI)F", "${Usuario}:(OI)(CI)M")
}
Write-Host "Permisos listos en $Base$(if ($copia) { " y $copia" }). La carpeta secreto no se tocó."

# ---------------------------------------------------------------- 3. Configuración y scripts
Paso '3/5 Configuración y scripts'
if ($CopiaLocal -or $SinCopiaLocal) {
  if ($cfg.PSObject.Properties['localCopyDir']) { $cfg.localCopyDir = $copia } else { $cfg | Add-Member -NotePropertyName localCopyDir -NotePropertyValue $copia }
  # Sin BOM: así lo lee igual cualquier versión de Node. ConvertTo-Json de PowerShell 5.1 escapa los acentos (\u00e9), y
  # JSON.parse los entiende.
  [IO.File]::WriteAllText($Config, ($cfg | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))
  Write-Host "localCopyDir actualizado en $Config."
}
Write-Host "Copia local: $(if ($copia) { $copia } else { 'no configurada (solo Drive)' })."
if (-not (Test-Path $Bin)) { New-Item -ItemType Directory -Path $Bin -Force | Out-Null }
# respaldo-lib.mjs solo importa módulos node:, así que con estos dos alcanza.
foreach ($archivo in 'respaldo.mjs', 'respaldo-lib.mjs') { Copy-Item -Path (Join-Path $PSScriptRoot $archivo) -Destination $Bin -Force }
$script = Join-Path $Bin 'respaldo.mjs'
Write-Host "Scripts copiados a $Bin (la tarea corre desde ahí)."

# ---------------------------------------------------------------- 4. La tarea
Paso '4/5 Tarea de Windows'
$accion = New-ScheduledTaskAction -Execute $node -Argument ('"{0}" --config "{1}"' -f $script, $Config) -WorkingDirectory $Bin
$inicio = [datetime]::ParseExact($Hora, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$disparador = New-ScheduledTaskTrigger -Daily -At $inicio
# Sin -RunOnlyIfNetworkAvailable ni condiciones de inactividad: sin red, igual hace la copia local y lo anota.
$opciones = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$credencial = Get-Credential -UserName "$env:COMPUTERNAME\$Usuario" -Message "Contraseña de $Usuario (la del gestor; no se muestra ni se guarda en archivos)"
if (-not $credencial) { Frenar 'no se ingresó la contraseña.' }
try {
  # Con usuario y contraseña, la tarea queda "tanto si el usuario inició sesión como si no" y sin privilegios elevados.
  $null = Register-ScheduledTask -TaskName $NombreTarea -Description 'Respaldo cifrado de Indecia (D-146). scripts\ops\instalar-respaldo.ps1' `
    -Action $accion -Trigger $disparador -Settings $opciones -RunLevel Limited `
    -User $credencial.UserName -Password $credencial.GetNetworkCredential().Password -Force
} catch {
  # Sin el detalle: podría repetir datos de la cuenta. El motivo más común es la contraseña.
  Frenar 'Windows rechazó el registro (¿contraseña equivocada?). Volvé a correr el script.'
} finally {
  $credencial = $null
}

# ---------------------------------------------------------------- 5. Cómo comprobarlo
Paso '5/5 Listo'
$tarea = Get-ScheduledTask -TaskName $NombreTarea
Write-Host ("Tarea '{0}' registrada: todos los días a las {1}, con {2}." -f $NombreTarea, $Hora, $Usuario) -ForegroundColor Green
Write-Host @"

Cómo comprobarlo:
  1. icacls $Base  muestra solo Administradores y SYSTEM (control total) e $Usuario (RX).
  2. Programador de tareas → "$NombreTarea": la hora, "Ejecutar tanto si el usuario inició sesión como si no" y, en
     Configuración, "Ejecutar la tarea lo antes posible si se omitió un inicio programado" tildado.
     O en PowerShell:  Get-ScheduledTask -TaskName '$NombreTarea' | Select-Object -ExpandProperty Settings
  3. Correrla ahora:   Start-ScheduledTask -TaskName '$NombreTarea'
  4. Al terminar:      Get-ScheduledTaskInfo -TaskName '$NombreTarea'   (LastTaskResult 0 = OK)
  5. El log del día en $($cfg.logDir) termina en "[fin] OK", y en Drive, en diarios/, está el archivo nuevo.
"@
if ($tarea.State -eq 'Disabled') { Write-Host 'Ojo: la tarea quedó deshabilitada; habilitala en el Programador de tareas.' -ForegroundColor Yellow }
