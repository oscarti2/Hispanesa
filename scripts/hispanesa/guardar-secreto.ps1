# Guarda (o actualiza) una clave en Secret Manager del proyecto Hispanesa sin mostrarla.
#
# Uso (con el entorno aislado cargado):
#   .\scripts\hispanesa\guardar-secreto.ps1 -Nombre GEMINI_API_KEY
# Pide la clave con asteriscos, la guarda sin saltos de linea y borra el fichero temporal.

param([Parameter(Mandatory = $true)][string]$Nombre)

# 'Continue': gcloud escribe avisos por stderr y PowerShell 5.1 los trataria como errores.
$ErrorActionPreference = 'Continue'
$PROYECTO = 'hispanesa'

if (-not $env:CLOUDSDK_CONFIG -or $env:CLOUDSDK_CONFIG -notlike '*hispanesa-config*') {
  Write-Host 'Carga antes el entorno aislado: . "C:\Oscar\Coches\Aplicacion\tools\hispanesa-entorno.ps1"' -ForegroundColor Red; exit 1
}
if ((gcloud config get-value project 2>$null) -ne $PROYECTO) {
  Write-Host "gcloud no apunta a '$PROYECTO'." -ForegroundColor Red; exit 1
}
if ($Nombre -notmatch '^[A-Z0-9_]+$') { Write-Host 'Nombre no valido (usa MAYUSCULAS_Y_GUIONES_BAJOS).' -ForegroundColor Red; exit 1 }

$seguro = Read-Host "Pega el valor de $Nombre (no se mostrara)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
$temporal = [IO.Path]::GetTempFileName()
try {
  $valor = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim()
  if (-not $valor) { Write-Host 'Valor vacio: no se guarda nada.' -ForegroundColor Yellow; exit 1 }
  [IO.File]::WriteAllText($temporal, $valor, (New-Object Text.UTF8Encoding $false))
  $valor = $null

  gcloud secrets describe $Nombre --project $PROYECTO --format 'value(name)' *> $null
  $existe = ($LASTEXITCODE -eq 0)
  if (-not $existe) {
    gcloud secrets create $Nombre --project $PROYECTO --replication-policy automatic --data-file $temporal --quiet *> $null
  } else {
    gcloud secrets versions add $Nombre --project $PROYECTO --data-file $temporal --quiet *> $null
  }
  if ($LASTEXITCODE -ne 0) { Write-Host 'No se pudo guardar el secreto.' -ForegroundColor Red; exit 1 }
  Write-Host "Guardado: $Nombre (proyecto $PROYECTO). El valor no se ha mostrado." -ForegroundColor Green
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  Remove-Item $temporal -Force -ErrorAction SilentlyContinue
}
