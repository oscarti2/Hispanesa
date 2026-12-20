# Réplica de los datos de producción en Hispanesa (entorno B).
#
# IMPORTANTE: trata datos personales reales de clientes. Úsalo solo con el visto bueno
# del responsable de los datos. El envío de correos está desactivado en Hispanesa.
#
# Qué hace:
#   1. (opcional -Exenciones) Exime de la indexación SOLO los campos grandes (>1500 bytes) en
#      hispanesabd, dejando la indexación general activada para que las consultas funcionen.
#      La importación nativa de Google aplica el límite de 1500 bytes aunque el campo esté
#      exento, por eso NO se usa; se copia con el SDK, que sí respeta las exenciones.
#      Solo hace falta la primera vez; es idempotente, se puede repetir sin problema.
#   2. Copia todas las colecciones de producción (baffer-main) a hispanesabd con el Admin SDK.
#      Sobrescribe los documentos; no borra los que ya no estén en producción.
#   3. Copia las fotos del bucket de producción al de Hispanesa (rsync, sin borrar extras).
#   4. Restaura tu usuario administrador (el vaciado/copia no lo recrea).
#
# Uso (con el entorno aislado cargado):
#   . C:\Oscar\Coches\Aplicación\tools\hispanesa-entorno.ps1
#   .\scripts\hispanesa\sincronizar-con-produccion.ps1 -Admin tu-correo@dominio [-Exenciones] [-SinFotos]
param(
  [string]$Admin = 'ocuevasti2@gmail.com',
  [switch]$Exenciones,
  [switch]$SinFotos
)
$ErrorActionPreference = 'Continue'
$PROD = 'ai-studio-applet-webapp-cdd3a'
$PROD_BUCKET = 'gs://ai-applet-storage-cdd3a'
$HIS_BUCKET = 'gs://hispanesa.firebasestorage.app'
$RAIZ = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

# Candado: solo contra la configuración aislada de Hispanesa
if ($env:CLOUDSDK_CONFIG -notmatch 'hispanesa-config') { Write-Host '[CANDADO] Carga antes tools\hispanesa-entorno.ps1'; exit 1 }
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:CLOUDSDK_CONFIG\application_default_credentials.json"

if ($Exenciones) {
  # IMPORTANTE: hispanesabd NO permite desactivar la indexación globalmente (como sí hace
  # producción), así que la indexación automática queda ACTIVADA y solo se eximen los campos
  # grandes concretos (>1500 bytes). Eximir colecciones enteras rompería las consultas que
  # necesitan índice (Logística, errores, etc.). Idempotente: se puede repetir sin efectos.
  Write-Host '==> Eximiendo solo los campos grandes (la indexación general sigue activa)'
  $camposGrandes = @(
    @{ g = 'appraisals'; f = 'checklist.observations' },
    @{ g = 'appraisals'; f = 'market_recommendation.reasoning' },
    @{ g = 'appraisals'; f = 'photos.url' },
    @{ g = 'appraisals'; f = 'vehicle_history.changes.checklist.new.observations' },
    @{ g = 'appraisals'; f = 'vehicle_history.changes.checklist.old.observations' },
    @{ g = 'appraisals'; f = 'vehicle_history.snapshot.checklist.observations' },
    @{ g = 'vehicles';   f = 'photos.url' },
    @{ g = 'settings';   f = 'revisionPrompt' }
  )
  $token = gcloud auth print-access-token 2>$null
  foreach ($c in $camposGrandes) {
    $campoId = [uri]::EscapeDataString($c.f)
    $uri = "https://firestore.googleapis.com/v1/projects/hispanesa/databases/hispanesabd/collectionGroups/$($c.g)/fields/$campoId`?updateMask=indexConfig"
    try { Invoke-RestMethod -Method Patch -Uri $uri -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body '{"indexConfig":{"indexes":[]}}' | Out-Null; Write-Host "    exento: $($c.g).$($c.f)" } catch { Write-Host "    (ya exento o error) $($c.g).$($c.f)" }
  }
  Write-Host '    Esperando a que se apliquen las exenciones...'
  for ($i = 0; $i -lt 30; $i++) {
    $pend = (gcloud firestore operations list --database hispanesabd --project hispanesa --format json 2>$null | ConvertFrom-Json | Where-Object { -not $_.done } | Measure-Object).Count
    if ($pend -eq 0) { break }
    Start-Sleep -Seconds 20
  }
}

Write-Host '==> Copiando datos de producción a hispanesabd (Admin SDK)'
node "$PSScriptRoot\copiar-datos.cjs"
if ($LASTEXITCODE -ne 0) { Write-Host '[ERROR] Falló la copia de datos.'; exit 1 }

if (-not $SinFotos) {
  Write-Host '==> Copiando fotos del bucket de producción'
  gcloud storage rsync -r $PROD_BUCKET $HIS_BUCKET --project hispanesa 2>&1 | Select-Object -Last 2
}

Write-Host "==> Restaurando administrador ($Admin)"
Push-Location $RAIZ
npx tsx scripts/hispanesa/crear-superadmin.ts --email=$Admin
Pop-Location

Write-Host '==> Réplica completada.'
