/**
 * Safe, zero-downtime, in-place Cloud Run deployment script for Bafer AI.
 *
 * Uses Cloud Run's GCS source tarball mechanism (`run.googleapis.com/sources` +
 * `run.googleapis.com/base-images`), matching how both prod and test services run.
 * NEVER deletes an existing service — always performs an in-place PUT update so
 * URLs and custom domain mappings (apraivia.grupobafer.com) never change.
 *
 * Usage:
 *   npx tsx scripts/deploy-cloud-run.ts --env=test
 *   npx tsx scripts/deploy-cloud-run.ts --env=prod
 *   npx tsx scripts/deploy-cloud-run.ts --env=prod --dry-run
 *   npx tsx scripts/deploy-cloud-run.ts --env=prod --rollback=<revisionName>
 */
import crypto from 'crypto';
import fs from 'fs';
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';
import { Storage } from '@google-cloud/storage';
import { GoogleAuth } from 'google-auth-library';

dotenv.config();

type TargetEnv = 'prod' | 'test';

interface EnvTargetConfig {
  env: TargetEnv;
  serviceId: string;
  location: string;
  firestoreDatabaseId: string;
  stockPhotosPrefix: string;
  disableBackgroundCrons: boolean;
  verifyBaseUrl: string;
  appUrl: string;
  checkXmlFeed: boolean;
}

const TARGETS: Record<TargetEnv, EnvTargetConfig> = {
  prod: {
    env: 'prod',
    serviceId: 'tasaci-n-inteligente-vo-grupo-bafer',
    location: 'europe-west2',
    firestoreDatabaseId: 'baffer-main',
    stockPhotosPrefix: 'stock-photos',
    disableBackgroundCrons: false,
    verifyBaseUrl: 'https://apraivia.grupobafer.com',
    appUrl: 'https://apraivia.grupobafer.com',
    checkXmlFeed: true,
  },
  test: {
    env: 'test',
    serviceId: 'bafer-test',
    location: 'europe-west2',
    firestoreDatabaseId: 'baffer-test',
    stockPhotosPrefix: 'stock-photos-test',
    disableBackgroundCrons: true,
    verifyBaseUrl: 'https://bafer-test-vdnrcvhzaa-nw.a.run.app',
    appUrl: 'https://bafer-test-vdnrcvhzaa-nw.a.run.app',
    checkXmlFeed: false,
  },
};

function parseArgs(argv: string[]) {
  let envArg: string | undefined;
  let dryRun = false;
  let skipBuild = false;
  let rollbackRev: string | undefined;

  for (const arg of argv) {
    if (arg.startsWith('--env=')) envArg = arg.slice('--env='.length).trim().toLowerCase();
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--skip-build') skipBuild = true;
    else if (arg.startsWith('--rollback=')) rollbackRev = arg.slice('--rollback='.length).trim();
  }

  if (envArg === 'dev') envArg = 'test';
  if (envArg !== 'prod' && envArg !== 'test') {
    throw new Error('Debes indicar --env=test (o --env=dev) o --env=prod');
  }
  return { target: TARGETS[envArg], dryRun, skipBuild, rollbackRev };
}

function stripReadOnlyAnnotations(svc: any) {
  const readOnly = [
    'serving.knative.dev/creator',
    'serving.knative.dev/lastModifier',
    'run.googleapis.com/operation-id',
    'run.googleapis.com/urls',
    'run.googleapis.com/ingress-status',
  ];
  if (svc.metadata?.annotations) {
    for (const k of readOnly) delete svc.metadata.annotations[k];
  }
}

async function getAccessToken(sa: Record<string, any>): Promise<string> {
  const auth = new GoogleAuth({
    credentials: sa,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const { token } = await (await auth.getClient()).getAccessToken();
  if (!token) throw new Error('No se pudo obtener access token de Google Cloud.');
  return token;
}

async function verifyLiveService(target: EnvTargetConfig): Promise<void> {
  const healthRes = await fetch(`${target.verifyBaseUrl}/api/health`);
  const healthText = await healthRes.text();
  if (!healthRes.ok) {
    throw new Error(`Health check falló (${healthRes.status}): ${healthText.slice(0, 200)}`);
  }
  const health = JSON.parse(healthText);
  console.log(`[VERIFY] GET ${target.verifyBaseUrl}/api/health -> ${healthRes.status}`, health);

  if (health.databaseId !== target.firestoreDatabaseId) {
    throw new Error(`databaseId inesperado: "${health.databaseId}" (esperado "${target.firestoreDatabaseId}")`);
  }
  if (health.stockPhotosPrefix !== target.stockPhotosPrefix) {
    throw new Error(
      `stockPhotosPrefix inesperado: "${health.stockPhotosPrefix}" (esperado "${target.stockPhotosPrefix}")`
    );
  }

  const htmlRes = await fetch(`${target.verifyBaseUrl}/`);
  const html = await htmlRes.text();
  const cfgMatch = html.match(/window\.__BAFER_RUNTIME_CONFIG__=([^<]+);/);
  if (!htmlRes.ok || !cfgMatch) {
    throw new Error(`No se detectó __BAFER_RUNTIME_CONFIG__ en ${target.verifyBaseUrl}/ (HTTP ${htmlRes.status})`);
  }
  const runtimeCfg = JSON.parse(cfgMatch[1]);
  console.log(`[VERIFY] GET ${target.verifyBaseUrl}/ runtimeConfig:`, runtimeCfg);
  if (runtimeCfg.firestoreDatabaseId !== target.firestoreDatabaseId) {
    throw new Error(`Runtime config cliente incorrecta: ${JSON.stringify(runtimeCfg)}`);
  }

  const unauthRes = await fetch(`${target.verifyBaseUrl}/api/appraisals?page=1&pageSize=10`);
  console.log(`[VERIFY] GET ${target.verifyBaseUrl}/api/appraisals?page=1 (unauth) -> ${unauthRes.status}`);
  if (unauthRes.status !== 401) {
    throw new Error(`Se esperaba HTTP 401 sin autenticación en /api/appraisals, se obtuvo ${unauthRes.status}`);
  }

  if (target.checkXmlFeed) {
    const xmlRes = await fetch(`${target.verifyBaseUrl}/export/inventory.xml`);
    const xml = await xmlRes.text();
    console.log(`[VERIFY] GET ${target.verifyBaseUrl}/export/inventory.xml -> ${xmlRes.status} (${xml.length} bytes)`);
    if (!xmlRes.ok || !xml.includes('<vehicles>')) {
      throw new Error(`Feed XML inválido en ${target.verifyBaseUrl}/export/inventory.xml`);
    }
  }
}

async function main() {
  const { target, dryRun, skipBuild, rollbackRev } = parseArgs(process.argv.slice(2));
  const rawCreds = process.env.VERTEX_CREDENTIALS_JSON;
  if (!rawCreds) {
    throw new Error('VERTEX_CREDENTIALS_JSON no está configurada en .env');
  }
  const sa = JSON.parse(rawCreds);
  const projectId: string = sa.project_id;
  const token = await getAccessToken(sa);

  const svcBaseUrl = `https://${target.location}-run.googleapis.com/apis/serving.knative.dev/v1/namespaces/${projectId}/services/${target.serviceId}`;
  const v2SvcUrl = `https://run.googleapis.com/v2/projects/${projectId}/locations/${target.location}/services/${target.serviceId}`;

  // 1. Check IAM permissions on target service
  const permRes = await fetch(`${v2SvcUrl}:testIamPermissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ permissions: ['run.services.get', 'run.services.update'] }),
  });
  const permJson: any = await permRes.json();
  const granted: string[] = permJson.permissions || [];
  console.log(`[IAM] ${target.serviceId} permissions:`, granted);
  if (!granted.includes('run.services.update')) {
    throw new Error(
      `La cuenta ${sa.client_email} no tiene run.services.update sobre ${target.serviceId}. Asigna roles/run.developer o roles/run.admin.`
    );
  }

  // 2. Fetch existing live service (ensures service exists and preserves URL/domain/env)
  const getRes = await fetch(svcBaseUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (!getRes.ok) {
    throw new Error(`No se encontró el servicio existente ${target.serviceId} (HTTP ${getRes.status}).`);
  }
  const currentSvc: any = await getRes.json();
  const prevUrl = currentSvc.status?.url;
  const activeTraffic = currentSvc.status?.traffic || [];
  const prevActiveRev = activeTraffic[0]?.revisionName || currentSvc.status?.latestReadyRevisionName;

  console.log(`[CURRENT] Service: ${target.serviceId} (${target.env.toUpperCase()})`);
  console.log(`[CURRENT] URL: ${prevUrl}`);
  console.log(`[CURRENT] Active traffic:`, JSON.stringify(activeTraffic));

  // Rollback mode: route 100% traffic back to a specified existing revision (emergency fast-path)
  if (rollbackRev) {
    if (dryRun) {
      console.log(`[DRY-RUN] Rollback target=${target.serviceId}, revision=${rollbackRev}`);
      return;
    }
    console.log(`[ROLLBACK] Routing 100% traffic on ${target.serviceId} to ${rollbackRev}...`);
    const updated = JSON.parse(JSON.stringify(currentSvc));
    delete updated.status;
    stripReadOnlyAnnotations(updated);
    updated.spec.traffic = [{ revisionName: rollbackRev, percent: 100 }];

    const putRes = await fetch(svcBaseUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    if (!putRes.ok) {
      throw new Error(`Rollback PUT falló (${putRes.status}): ${await putRes.text()}`);
    }
    console.log(`[ROLLBACK] Traffic switched to ${rollbackRev}. Verifying live service...`);
    await new Promise((r) => setTimeout(r, 5000));
    await verifyLiveService(target);
    return;
  }

  // 2.5 Mandatory Pre-Deploy Permissions & Firestore Rules Verification Gate
  console.log(`[PERMISSIONS] Running security & RBAC test suite (npm run test:permissions)...`);
  execFileSync('npm', ['run', 'test:permissions'], { stdio: 'inherit' });

  console.log(`[RULES] Evaluating firestore.rules in Firebase Rules Engine & checking sync with "${target.firestoreDatabaseId}"...`);
  execFileSync('npx', ['tsx', 'scripts/verify-firestore-rules.ts', `--check-live=${target.firestoreDatabaseId}`], {
    stdio: 'inherit',
  });

  if (dryRun) {
    console.log(`[DRY-RUN] OK! Target env=${target.env}, DB=${target.firestoreDatabaseId}, StockPrefix=${target.stockPhotosPrefix}, CronsDisabled=${target.disableBackgroundCrons}`);
    return;
  }

  // 3. Build project unless --skip-build
  if (!skipBuild) {
    console.log('[BUILD] Running npm run build...');
    execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
  }
  if (!fs.existsSync('dist/server.cjs') || !fs.existsSync('dist/index.html')) {
    throw new Error('Faltan dist/server.cjs o dist/index.html. Ejecuta npm run build.');
  }

  // 4. Package runtime tarball cleanly (NEVER use --exclude='src' because node_modules packages contain src/ dirs!)
  const tarballPath = `/tmp/bafer-${target.env}-deploy-${Date.now()}.tar.gz`;
  try {
    const tarEntries = ['./dist', './package.json', './firebase-applet-config.json', './node_modules'];
    if (fs.existsSync('assets')) tarEntries.push('./assets');
    if (fs.existsSync('public')) tarEntries.push('./public');

    console.log('[TAR] Packaging runtime tarball...');
    execFileSync(
      'tar',
      ['--exclude=./assets/uploads', '--exclude=./public/assets/aistudio', '-czf', tarballPath, ...tarEntries],
      { stdio: 'inherit' }
    );
    const stat = fs.statSync(tarballPath);
    console.log(`[TAR] Created ${tarballPath} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`);

    // 5. Upload tarball to Cloud Run sources bucket
    const storage = new Storage({ credentials: sa });
    const srcBucketName = `run-sources-${projectId}-${target.location}`;
    const objectName = `services/${target.serviceId}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.tar.gz`;
    console.log(`[GCS] Uploading to gs://${srcBucketName}/${objectName}...`);
    await storage.bucket(srcBucketName).upload(tarballPath, {
      destination: objectName,
      contentType: 'application/octet-stream',
    });
    const sourceUri = `gs://${srcBucketName}/${objectName}`;

    // 6. Submit in-place PUT update creating a new revision AND routing 100% traffic to latestRevision
    const updatedSvc = JSON.parse(JSON.stringify(currentSvc));
    delete updatedSvc.status;
    if (updatedSvc.spec?.template?.metadata?.name) {
      delete updatedSvc.spec.template.metadata.name;
    }
    stripReadOnlyAnnotations(updatedSvc);

    updatedSvc.spec.template.metadata.annotations = {
      ...(updatedSvc.spec.template.metadata.annotations || {}),
      'run.googleapis.com/sources': JSON.stringify({ 'app-container': sourceUri }),
      'generativelanguage.googleapis.com/nonce': crypto.randomUUID(),
    };

    const container = updatedSvc.spec.template.spec.containers[0];
    const envMap = new Map<string, any>();
    for (const e of container.env || []) envMap.set(e.name, e);
    envMap.set('NODE_ENV', { name: 'NODE_ENV', value: 'production' });
    envMap.set('FIRESTORE_DATABASE_ID', { name: 'FIRESTORE_DATABASE_ID', value: target.firestoreDatabaseId });
    envMap.set('STOCK_PHOTOS_PREFIX', { name: 'STOCK_PHOTOS_PREFIX', value: target.stockPhotosPrefix });
    envMap.set('APP_URL', { name: 'APP_URL', value: target.appUrl });
    if (target.disableBackgroundCrons) {
      envMap.set('DISABLE_BACKGROUND_CRONS', { name: 'DISABLE_BACKGROUND_CRONS', value: 'true' });
    } else {
      envMap.delete('DISABLE_BACKGROUND_CRONS');
    }
    container.env = Array.from(envMap.values());

    container.startupProbe = {
      timeoutSeconds: 2,
      periodSeconds: 2,
      failureThreshold: 30,
      tcpSocket: { port: 3000 },
    };

    // Route 100% to latestRevision once healthy (prevents getting stuck on a pinned old revision!)
    updatedSvc.spec.traffic = [{ latestRevision: true, percent: 100 }];

    console.log(`[DEPLOY] Submitting in-place PUT to ${target.serviceId}...`);
    const putRes = await fetch(svcBaseUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedSvc),
    });
    const putText = await putRes.text();
    if (!putRes.ok) {
      throw new Error(`Cloud Run PUT falló (${putRes.status}): ${putText}`);
    }

    // 7. Poll until new revision is Ready AND serving 100% traffic
    let newRevName = '';
    for (let i = 0; i < 48; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      const pollRes = await fetch(svcBaseUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (!pollRes.ok) continue;
      const svc: any = await pollRes.json();
      const ready = (svc.status?.conditions || []).find((c: any) => c.type === 'Ready');
      const createdRev = svc.status?.latestCreatedRevisionName;
      const readyRev = svc.status?.latestReadyRevisionName;
      const traffic = svc.status?.traffic || [];
      console.log(
        `[POLL ${i + 1}] Ready=${ready?.status} | Created=${createdRev} | ReadyRev=${readyRev} | Traffic=${JSON.stringify(traffic)}`
      );

      if (
        ready?.status === 'True' &&
        readyRev &&
        readyRev !== prevActiveRev &&
        traffic.some((t: any) => t.revisionName === readyRev && t.percent === 100)
      ) {
        newRevName = readyRev;
        if (svc.status?.url !== prevUrl) {
          console.warn(`[WARN] URL changed from ${prevUrl} to ${svc.status?.url}`);
        }
        break;
      }
      if (ready?.status === 'False') {
        throw new Error(
          `Despliegue fallido (la revisión previa ${prevActiveRev} sigue sirviendo tráfico): ${JSON.stringify(svc.status?.conditions)}`
        );
      }
    }

    if (!newRevName) {
      throw new Error('Timeout esperando a que la nueva revisión reciba 100 % del tráfico.');
    }

    // 8. Live post-deploy verification
    await verifyLiveService(target);

    console.log('========================================');
    console.log(`DEPLOY ${target.env.toUpperCase()} COMPLETADO OK`);
    console.log(`  Service:           ${target.serviceId}`);
    console.log(`  New revision:      ${newRevName}`);
    console.log(`  Previous revision: ${prevActiveRev} (rollback disponible)`);
    console.log(`  URL:               ${target.verifyBaseUrl}`);
    console.log(`  Firestore DB:      ${target.firestoreDatabaseId}`);
    console.log(`  Stock Photos:      ${target.stockPhotosPrefix}/`);
    console.log('========================================');
  } finally {
    if (fs.existsSync(tarballPath)) {
      fs.unlinkSync(tarballPath);
    }
  }
}

main().catch((err) => {
  console.error('[DEPLOY ERROR]', err?.message || err);
  process.exit(1);
});
