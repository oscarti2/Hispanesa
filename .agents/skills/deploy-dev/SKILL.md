---
name: deploy-dev
description: >-
  Despliega el código actual (rama activa o main) en el entorno de pruebas/dev de Cloud Run
  (`bafer-test` en `europe-west2`), aislado contra Firestore `baffer-test`, fotos de stock
  `stock-photos-test/` y con crons automáticos desactivados. Usar cuando el usuario pida
  desplegar en dev, test, staging o preproducción.
---

# Despliegue en entorno Dev / Test (`bafer-test`)

## Configuración del entorno
- **Servicio Cloud Run:** `bafer-test` (`europe-west2`, proyecto `ai-studio-applet-webapp-cdd3a`)
- **URL fija:** `https://bafer-test-vdnrcvhzaa-nw.a.run.app` (alternativa: `https://bafer-test-837947889924.europe-west2.run.app`)
- **Base de datos Firestore:** `baffer-test` (tanto servidor como navegador vía `window.__BAFER_RUNTIME_CONFIG__`)
- **Fotos de stock en GCS (`ai-applet-storage-cdd3a`):** `stock-photos-test/GENERICAS/` y `stock-photos-test/maquetadas/`
- **Crons automáticos:** desactivados (`DISABLE_BACKGROUND_CRONS=true`) para no duplicar emails ni sincronizaciones de producción

## Procedimiento paso a paso

1. **Comprobar rama y validaciones previas (incluyendo permisos):**
   - Se permite desplegar desde `main` o desde una rama de feature/PR para probar antes de mergear.
   - Ejecutar verificación previa:
     ```bash
     npm run lint && npm run lint:strict && npm run test:permissions
     ```
   - Si hay cambios relevantes adicionales, ejecutar también `npm test`.

2. **Desplegar nueva revisión in-place en `bafer-test`:**
   - Ejecutar el script reutilizable [deploy-cloud-run.ts](../../../scripts/deploy-cloud-run.ts):
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=test
     ```
   - El script automáticamente:
     1. Comprueba permisos IAM (`run.services.update`) y que `bafer-test` existe.
     2. **Ejecuta obligatoriamente `npm run test:permissions` y `scripts/verify-firestore-rules.ts --check-live=baffer-test`** (bloquea el despliegue si falla algún permiso de rol, falla alguna regla en el motor de Firebase o si `firestore.rules` está desincronizado respecto a `baffer-test`).
     3. Compila `npm run build` (`vite build` + `dist/server.cjs`).
     3. Empaqueta el tarball limpio (sin `.env`, sin `firebase-service-account.json`, sin excluir `src/` dentro de `node_modules`).
     4. Sube el tarball a `gs://run-sources-ai-studio-applet-webapp-cdd3a-europe-west2/services/bafer-test/`.
     5. Actualiza el servicio **in-place** (`PUT`) preservando la URL fija y el acceso público, fijando `FIRESTORE_DATABASE_ID=baffer-test`, `STOCK_PHOTOS_PREFIX=stock-photos-test` y `DISABLE_BACKGROUND_CRONS=true`, y moviendo el 100 % del tráfico a la nueva revisión solo cuando pasa el health check.
     6. Verifica en vivo `/api/health`, `window.__BAFER_RUNTIME_CONFIG__` en `/` y protección `401` en `/api/appraisals?page=1`.

3. **Dry-run o rollback (si hace falta):**
   - Comprobar permisos y estado actual sin desplegar:
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=test --dry-run
     ```
   - Volver instantáneamente a una revisión anterior:
     ```bash
     npx tsx scripts/deploy-cloud-run.ts --env=test --rollback=<nombre-revision-anterior>
     ```

## Reglas de seguridad
- **Nunca** borrar el servicio `bafer-test` para recrearlo (se perdería la configuración de acceso público y dominios autorizados).
- **Nunca** apuntar `bafer-test` a `baffer-main` ni a `stock-photos/`.
- **Nunca** incluir `.env` ni `firebase-service-account.json` en el tarball.
