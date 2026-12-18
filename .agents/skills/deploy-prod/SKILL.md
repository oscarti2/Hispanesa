---
name: deploy-prod
description: >-
  Despliega de forma segura e in-place una nueva revisión desde `main` en el entorno de
  producción de Cloud Run (`tasaci-n-inteligente-vo-grupo-bafer` en `europe-west2`), manteniendo
  intactas la URL y el dominio personalizado `https://apraivia.grupobafer.com`, conectado a
  `baffer-main` y `stock-photos/`. Usar cuando el usuario pida desplegar o subir a producción.
---

# Despliegue en Producción (`apraivia.grupobafer.com`)

## Configuración del entorno
- **Servicio Cloud Run:** `tasaci-n-inteligente-vo-grupo-bafer` (`europe-west2`, proyecto `ai-studio-applet-webapp-cdd3a`)
- **Dominio y URLs fijas (INMUTABLES):**
  - `https://apraivia.grupobafer.com`
  - `https://tasaci-n-inteligente-vo-grupo-bafer-vdnrcvhzaa-nw.a.run.app`
- **Base de datos Firestore:** `baffer-main`
- **Fotos de stock en GCS (`ai-applet-storage-cdd3a`):** `stock-photos/GENERICAS/` y `stock-photos/maquetadas/`
- **Crons automáticos:** activos (`DISABLE_BACKGROUND_CRONS` eliminado)

## Reglas críticas (OBLIGATORIAS)
1. **JAMÁS eliminar el servicio `tasaci-n-inteligente-vo-grupo-bafer`** — borrar y recrear rompería la URL y el mapeo del dominio `apraivia.grupobafer.com`. Solo se permite actualización **in-place** (`PUT`).
2. **Desplegar siempre desde `main` limpio y actualizado** (salvo autorización explícita del usuario).
3. **No desplegar si fallan `lint`, `lint:strict`, `npm test`, `npm run test:permissions`, la evaluación de `firestore.rules` o `npm run build`.**
4. **Conservar el nombre de la revisión anterior** que imprime el script para poder hacer rollback en 1 comando si algo fallara.

## Procedimiento paso a paso

1. **Sincronizar y verificar `main`:**
   ```bash
   git status --short
   git branch --show-current
   ```
   - Confirmar que estamos en `main`, sin cambios sin commitear en archivos trackeados y sincronizados con `origin/main` (para fetch/pull con token usar `GITHUB_TOKEN` de `.env` en cabecera de un solo uso sin guardarlo en `.git/config`).

2. **Ejecutar validación completa (incluyendo permisos y reglas Firestore) antes de tocar producción:**
   ```bash
   npm run lint && npm run lint:strict && npm test && npx tsx scripts/verify-firestore-rules.ts --check-live=baffer-main && npm run build
   ```
   - Si algún test de permisos, regla de Firestore o chequeo falla (o si `firestore.rules` local no coincide con el desplegado en `baffer-main`), **detener el despliegue** y reportarlo.

3. **Ejecutar el despliegue in-place en producción:**
   - Usar el script reutilizable [deploy-cloud-run.ts](../../../scripts/deploy-cloud-run.ts) con `--skip-build` (ya compilado en el paso 2):
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=prod --skip-build
     ```
   - El script automáticamente:
     1. Verifica `run.services.update` sobre `tasaci-n-inteligente-vo-grupo-bafer`.
     2. **Ejecuta obligatoriamente `npm run test:permissions` y `scripts/verify-firestore-rules.ts --check-live=baffer-main`** (bloquea el despliegue si falla cualquier permiso de rol, regla en el motor de Firebase o si `firestore.rules` está desincronizado en `baffer-main`).
     3. Empaqueta el tarball limpio (`dist/`, `package.json`, `firebase-applet-config.json`, `node_modules/`, `assets/`, `public/`, sin `.env` ni `firebase-service-account.json`).
     3. Sube el tarball a `gs://run-sources-ai-studio-applet-webapp-cdd3a-europe-west2/services/tasaci-n-inteligente-vo-grupo-bafer/`.
     4. Realiza `PUT` **in-place** creando una nueva revisión con `NODE_ENV=production`, `FIRESTORE_DATABASE_ID=baffer-main` y `STOCK_PHOTOS_PREFIX=stock-photos`, y redirige el 100 % del tráfico a `latestRevision` únicamente tras pasar el health check (sin downtime).
     5. Verifica en vivo `https://apraivia.grupobafer.com`:
        - `/api/health` → `200 OK` con `databaseId: "baffer-main"` y `stockPhotosPrefix: "stock-photos"`
        - `/` → `200 OK` con `window.__BAFER_RUNTIME_CONFIG__` apuntando a `baffer-main`
        - `/api/appraisals?page=1&pageSize=10` (sin token) → `401`
        - `/export/inventory.xml` → `200 OK` con `<vehicles>` válido

4. **Dry-run y Rollback instantáneo:**
   - Comprobar estado/permisos sin desplegar:
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=prod --dry-run
     ```
   - Si tras el despliegue se detecta cualquier anomalía, revertir el 100 % del tráfico a la revisión anterior en segundos:
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=prod --rollback=<nombre-revision-anterior>
     ```
