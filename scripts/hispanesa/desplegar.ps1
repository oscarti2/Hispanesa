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
  [string]$Memoria = '2Gi',
  # Hispanesa es un entorno de pruebas: se enciende solo cuando se usa (coste casi cero en reposo).
  [int]$MinInstancias = 0,
  [int]$MaxInstancias = 2,
  # Con CPU solo durante las peticiones los procesos automaticos no se ejecutan,
  # asi que se desactivan (DISABLE_BACKGROUND_CRONS) y Ayvens/renting se lanzan a mano.
  [bool]$CpuSiempreActiva = $false
)

# 'Continue': gcloud escribe avisos por stderr y PowerShell 5.1 los trataria como errores.
# Cada paso comprueba su resultado y se detiene con Fallo si algo va mal.
$ErrorActionPreference = 'Continue'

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
  "GOOGLE_CLOUD_PROJECT=$PROYECTO",
  # Gemini por Vertex AI (como produccion): se cobra en la facturacion del proyecto,
  # con la cuenta de servicio del servidor. La clave GEMINI_API_KEY queda de reserva.
  "VERTEX_PROJECT_ID=$PROYECTO",
  'VERTEX_LOCATION=global'
)
if (-not $CpuSiempreActiva) { $envVars += 'DISABLE_BACKGROUND_CRONS=true' }
$envVars = $envVars -join ','

# Secretos guardados en Secret Manager (scripts/hispanesa/guardar-secreto.ps1): solo los que existan.
$SECRETOS = @('GEMINI_API_KEY', 'ALD_FEED_URL', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'SERPER_API_KEY', 'CARFAX_CLIENT_ID', 'CARFAX_CLIENT_SECRET', 'JATO_API_USER', 'JATO_API_PASSWORD')
$nombresSecretos = @()
foreach ($s in $SECRETOS) {
  gcloud secrets describe $s --project $PROYECTO --format 'value(name)' *> $null
  if ($LASTEXITCODE -eq 0) { $nombresSecretos += $s }
}
$secretos = @($nombresSecretos | ForEach-Object { "$_=$($_):latest" })
if ($nombresSecretos.Count) { Write-Host ("    Secretos que usara el servidor: " + ($nombresSecretos -join ", ")) } else { Write-Host "    Secretos que usara el servidor: (ninguno)" }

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
  '--timeout', '900',
  '--update-env-vars', $envVars,
  '--quiet'
)
if ($CpuSiempreActiva) { $argsDeploy += '--no-cpu-throttling' } else { $argsDeploy += '--cpu-throttling' }
if ($secretos.Count) { $argsDeploy += @('--update-secrets', ($secretos -join ',')) }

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
