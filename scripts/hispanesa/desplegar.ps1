# Despliegue de Hispanesa (entorno B) en Cloud Run.
#
# Uso (en una terminal con el entorno aislado cargado):
#   . "C:\Oscar\Coches\Aplicacion\tools\hispanesa-entorno.ps1"     (con tilde en Aplicacion)
#   .\scripts\hispanesa\desplegar.ps1 -SoloComprobar      # comprueba todo sin desplegar
#   .\scripts\hispanesa\desplegar.ps1                     # despliega
#
# Candado: se detiene si algo apunta a produccion (Grupo Bafer).

param(
  [switch]$SoloComprobar,
  [string]$Cpu = '1',
  [string]$Memoria = '1Gi',
  [int]$MinInstancias = 1,
  [int]$MaxInstancias = 2,
  # CPU siempre activa: necesaria para que los procesos automaticos (Ayvens, renting,
  # recordatorios) se ejecuten aunque nadie este usando la aplicacion.
  [bool]$CpuSiempreActiva = $true
)

$ErrorActionPreference = 'Stop'

$PROYECTO   = 'hispanesa'
$REGION     = 'europe-west1'
$SERVICIO   = 'hispanesa'
$BASE_DATOS = 'hispanesabd'
$BUCKET     = 'hispanesa.firebasestorage.app'
$CUENTA_APP = "hispanesa-app@$PROYECTO.iam.gserviceaccount.com"
$URL_APP    = 'https://hispanesa.web.app'

function Fallo($msg) { Write-Host "[CANDADO] $msg" -ForegroundColor Red; exit 1 }
function Paso($msg)  { Write-Host "==> $msg" -ForegroundColor Cyan }

$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $repo

# ---------- 1. Candado ----------
Paso 'Comprobando que todo apunta a Hispanesa y nada a produccion'

if (-not $env:CLOUDSDK_CONFIG -or $env:CLOUDSDK_CONFIG -notlike '*hispanesa-config*') {
  Fallo 'No esta cargado el entorno aislado. Ejecuta antes: . "C:\Oscar\Coches\Aplicacion\tools\hispanesa-entorno.ps1"'
}
$proyectoGcloud = (gcloud config get-value project 2>$null)
if ($proyectoGcloud -ne $PROYECTO) { Fallo "gcloud apunta a '$proyectoGcloud', no a '$PROYECTO'." }

$cfg = Get-Content 'firebase-applet-config.json' -Raw | ConvertFrom-Json
if ($cfg.projectId -ne $PROYECTO)            { Fallo "firebase-applet-config.json tiene projectId '$($cfg.projectId)'." }
if ($cfg.firestoreDatabaseId -ne $BASE_DATOS) { Fallo "firebase-applet-config.json tiene la base '$($cfg.firestoreDatabaseId)'." }
if ($cfg.storageBucket -ne $BUCKET)          { Fallo "firebase-applet-config.json tiene el bucket '$($cfg.storageBucket)'." }

foreach ($f in @('firebase.json', '.firebaserc', 'firebase-applet-config.json')) {
  if ((Get-Content $f -Raw) -match 'cdd3a|837947889924|baffer-|tasaci-n-inteligente') {
    Fallo "$f contiene referencias a produccion."
  }
}
Write-Host '    OK: proyecto, base de datos, bucket y configuracion son de Hispanesa.'

# ---------- 2. Pruebas ----------
Paso 'Pruebas del candado, del correo y de permisos'
npx vitest run src/test/hispanesa src/test/security
if ($LASTEXITCODE -ne 0) { Fallo 'Las pruebas han fallado. No se despliega.' }

$envVars = @(
  'NODE_ENV=production',
  "FIRESTORE_DATABASE_ID=$BASE_DATOS",
  "FIREBASE_STORAGE_BUCKET=$BUCKET",
  'STOCK_PHOTOS_PREFIX=stock-photos',
  'CORREO_DESACTIVADO=true',
  "APP_URL=$URL_APP",
  "PUBLIC_APP_URL=$URL_APP",
  "GOOGLE_CLOUD_PROJECT=$PROYECTO"
) -join ','

$argsDeploy = @(
  'run', 'deploy', $SERVICIO,
  '--source', '.',
  '--project', $PROYECTO,
  '--region', $REGION,
  '--service-account', $CUENTA_APP,
  '--allow-unauthenticated',
  '--port', '8080',
  '--cpu', $Cpu,
  '--memory', $Memoria,
  '--min-instances', "$MinInstancias",
  '--max-instances', "$MaxInstancias",
  '--timeout', '300',
  '--update-env-vars', $envVars,
  '--quiet'
)
if ($CpuSiempreActiva) { $argsDeploy += '--no-cpu-throttling' } else { $argsDeploy += '--cpu-throttling' }

if ($SoloComprobar) {
  Paso 'Solo comprobacion: este seria el despliegue'
  Write-Host ('    gcloud ' + ($argsDeploy -join ' '))
  Write-Host 'Todo correcto. No se ha desplegado nada.' -ForegroundColor Green
  exit 0
}

# ---------- 3. Despliegue ----------
Paso "Desplegando el servicio '$SERVICIO' en $REGION (proyecto $PROYECTO)"
gcloud @argsDeploy
if ($LASTEXITCODE -ne 0) { Fallo 'El despliegue ha fallado.' }

# ---------- 4. Verificacion ----------
$urlRun = (gcloud run services describe $SERVICIO --project $PROYECTO --region $REGION --format 'value(status.url)')
Paso "Verificando $urlRun/api/health"
$salud = Invoke-RestMethod "$urlRun/api/health"
if ($salud.databaseId -ne $BASE_DATOS) { Fallo "El servicio responde con la base '$($salud.databaseId)'." }
Write-Host "    OK: el servicio usa la base '$($salud.databaseId)'." -ForegroundColor Green
Write-Host "Despliegue completado: $urlRun" -ForegroundColor Green
