#!/usr/bin/env python3
import os
import sys
import json
import urllib.request
import subprocess

def main():
    token = os.environ.get('GITHUB_TOKEN') or (sys.argv[1] if len(sys.argv) > 1 else None)
    if not token:
        print("ERROR: GITHUB_TOKEN no proporcionado. Pásalo por variable de entorno o como argumento.")
        sys.exit(1)

    repo_dir = "/tmp/repo_git_work"
    branch = "feat/stock-photos-genericas"
    remote_url = f"https://{token}@github.com/Apraivia/bafer-ai.git"

    print(f"Configurando remote origin para {branch}...")
    subprocess.run(["git", "-C", repo_dir, "remote", "remove", "origin"], capture_output=True)
    res = subprocess.run(["git", "-C", repo_dir, "remote", "add", "origin", remote_url], capture_output=True, text=True)
    if res.returncode != 0:
        print(f"Error configurando remote: {res.stderr}")

    print("Haciendo push de la rama...")
    push_res = subprocess.run(["git", "-C", repo_dir, "push", "-u", "origin", branch, "--force"], capture_output=True, text=True)
    if push_res.returncode != 0:
        print(f"Error en git push: {push_res.stderr}")
        sys.exit(push_res.returncode)

    print("Rama subida con éxito. Creando Pull Request en GitHub...")

    pr_payload = {
        "title": "feat: Fotos de stock genéricas para maquetación y subida desde configuración",
        "body": """## Descripción de Cambios

### 1. Catálogo Oficial de Fotos de Stock en GCS
- Integración con el bucket `ai-applet-storage-cdd3a` bajo `stock-photos/GENERICAS/`.
- Motor de parsing tolerante (`parsePackDir`) para estructuras de rutas existentes:
  - `MARCA / MODELO / AÑO / VERSIÓN / COLOR`
  - `MARCA / MODELO / AÑO / VERSIÓN / COLOR / MATRICULA`
  - `MARCA / MODELO / VERSIÓN / COLOR`
  - `MARCA / MODELO / COLOR`
- Caché en memoria del catálogo con auto-invalidación tras nuevas subidas.
- Algoritmo de sugerencia inteligente (`suggestStockPack`) que compara marca, modelo, año (o año de fecha de matriculación `reg_date`), versión y color del coche.

### 2. Maquetación Automática en la Ficha del Coche (AppraisalDetailsModal)
- Botón **«Cargar Fotos de Stock (GCS)»** en la cabecera de la pestaña de fotos maquetadas.
- Banner explicativo destacado en la sección de maquetación.
- Modal interactivo (`StockPhotosSelectorModal`):
  - Preselección automática del lote recomendado con badge de mejor coincidencia.
  - Selectores en cascada manuales (`Marca` ➔ `Modelo` ➔ `Año` ➔ `Versión` ➔ `Color`).
  - Previsualización en grid de miniaturas con número de orden (#01, #02... #16) y modal a pantalla completa para inspección.
  - Opciones de asignación: **«Reemplazar fotos maquetadas actuales»** o **«Añadir al final»**.
  - Asignación en orden numérico natural estricto (`01` a `N`) a la colección `maquetadas` en Firestore con registro de histórico (`vehicle_history`).

### 3. Configuración y Subida de Nuevos Lotes (UserManagement)
- Nueva pestaña **«Fotos de Stock»** visible para administradores y personal autorizado en Configuración.
- Componente `StockPhotosManager`:
  - **Explorador:** Búsqueda en tiempo real por modelo/versión/color y filtrado por marca entre los 260+ lotes disponibles.
  - **Subida:** Formulario con conversión forzada a **MAYÚSCULAS** (`sanitizeUpper`), dropzone multiarchivo para formatos JPG, PNG y WEBP, previsualización ordenada por nombre de archivo y barra de progreso de subida a Cloud Storage.

### 4. Endpoints Backend en server.ts
- `GET /api/stock-photos/catalog`: Catálogo completo y agrupado por marcas y modelos.
- `GET /api/stock-photos/photos`: Listado ordenado naturalmente de fotos dentro de un lote.
- `POST /api/stock-photos/suggest`: Sugerencia del lote más afín al vehículo evaluado.
- `POST /api/stock-photos/upload`: Subida y almacenamiento seguro en GCS con control de acceso (`requireAdmin`).

### 5. Permisos y Tests Automatizados
- Enrutamiento y subida protegidos mediante middleware `requireAdmin` y comprobación `hasPermission(rolePermissions, user.role, 'maquetar_with_ia')`.
- Suite completa en `src/test/StockPhotos.test.ts` (20 tests) y `src/test/StockPhotosComponents.test.tsx` (4 tests).
- Verificación de tipos `tsc --noEmit` y compilación de applet completadas con 0 errores.
""",
        "head": branch,
        "base": "main"
    }

    req = urllib.request.Request(
        "https://api.github.com/repos/Apraivia/bafer-ai/pulls",
        data=json.dumps(pr_payload).encode("utf-8"),
        headers={
            "Authorization": f"token {token}",
            "Content-Type": "application/json",
            "User-Agent": "Bafer-AI-Applet"
        }
    )

    try:
        with urllib.request.urlopen(req) as response:
            pr_data = json.loads(response.read().decode("utf-8"))
            print(f"✓ ¡Pull Request creada exitosamente!")
            print(f"URL: {pr_data.get('html_url')}")
            print(f"PR #{pr_data.get('number')}: {pr_data.get('title')}")
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8")
        print(f"Error en la API de GitHub ({e.code}): {err_body}")
        sys.exit(1)

if __name__ == "__main__":
    main()
