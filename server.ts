console.log("SERVER.TS EXECUTING");
import express from "express";
import rateLimit from "express-rate-limit";
import { logger } from "./src/server/logger.js";
import { sendEmail, configurarRegistroCorreosBloqueados, COLECCION_CORREOS_BLOQUEADOS, correoDesactivado } from "./src/services/emailService.js";
import { createErrorMonitor } from "./src/server/errorMonitoringService.js";
import {
  APPRAISAL_LIST_SELECT_FIELDS,
  canUserAccessAppraisal,
  listAppraisalsForUser,
  parseAppraisalsPageQuery,
  queryAppraisalsPage,
  serializeFirestoreValue,
  type StoredDoc,
} from "./src/server/appraisalsRepository.js";
import { hasPermission, isFirestoreStaffRole, stripFinancialFieldsIfUnauthorized } from "./src/lib/permissions.js";
import * as seguros from "./src/server/insuranceService.js";
import * as financiacion from "./src/server/financiacionService.js";
import { adaptarDbCliente } from "./src/server/clientDbAdapter.js";
import { adaptarDbRest } from "./src/server/firestoreRestAdapter.js";
import { prepararRecepcion, ErrorRecepcion } from "./src/lib/recepcion.js";
import { esFichaDeStock, fichaStockConMismaMatricula, mensajeMatriculaDuplicada } from "./src/lib/matriculaUnica.js";
import {
  buildVehicleDocFromAppraisal,
  COLLECTION_APPRAISALS,
  COLLECTION_VEHICLES,
  hasValidPhotoEntries,
} from "./src/lib/entityModel.js";
import { calcularCambios, conHistorico } from "./src/lib/historico.js";
import { ofertasActivas, COLECCION_RENTING, AlmacenRenting } from "./src/server/rentingOfertasService.js";
import {
  initVertexCredentialsFile,
  createAiClient,
  PRIMARY_TEXT_MODEL,
  VERTEX_CREDENTIALS_TMP_PATH,
} from "./src/server/aiClient.js";
import { registerMonitoringRoutes } from "./src/server/routes/monitoringRoutes.js";
import { registerSegurosFinanciacionRoutes } from "./src/server/routes/segurosFinanciacionRoutes.js";
import { registerStockPhotosRoutes } from "./src/server/routes/stockPhotosRoutes.js";
import { registerWalcuRoutes } from "./src/server/routes/walcuRoutes.js";
import { registerEmailAuthRoutes } from "./src/server/routes/emailAuthRoutes.js";
import { createPortalBackfillJobs } from "./src/server/jobs/portalBackfillJobs.js";
import { registerGeminiAiRoutes } from "./src/server/routes/geminiAiRoutes.js";
import { registerXmlExportRoutes } from "./src/server/routes/xmlExportRoutes.js";
import { registerCarfaxRoutes } from "./src/server/routes/carfaxRoutes.js";
import { createFirestoreStore } from "./src/server/firestoreStore.js";
import { createProjectedCollectionCache } from "./src/server/projectedCollectionCache.js";
import { registerUsersRoutes } from "./src/server/routes/usersRoutes.js";
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from "./src/server/routes/logisticaRoutes.js";
import { ErrorLogistica } from "./src/lib/logistica.js";
import { registerMediaRoutes, getImageBase64, getOrGenerateShowroomImageBuffer } from "./src/server/routes/mediaRoutes.js";
import { registerAldSyncRoutes } from "./src/server/routes/aldSyncRoutes.js";
import { registerRentingSyncRoutes } from "./src/server/routes/rentingSyncRoutes.js";
import { registerAdminJobsRoutes } from "./src/server/routes/adminJobsRoutes.js";
import { registerJatoRoutes } from "./src/server/routes/jatoRoutes.js";
import { registerAlertsRoutes } from "./src/server/routes/alertsRoutes.js";
import {
  resolveServerFirestoreDatabaseId,
  resolveStockPhotosRootPrefix,
} from "./src/config/firestoreDb.js";
import { comprobarEntornoHispanesa, PROYECTO_HISPANESA, BUCKET_HISPANESA } from "./src/config/entornoHispanesa.js";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import dotenv from "dotenv";
import { completarCambiosReserva, mensajeReservaIncoherente } from './src/lib/reserva';
import crypto from "crypto";
import { Storage } from '@google-cloud/storage';
import admin from 'firebase-admin';
import * as cron from "node-cron";

if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

// Write VERTEX_CREDENTIALS_JSON to a temporary file BEFORE Firebase Admin and GCS Storage initialize
initVertexCredentialsFile();

// Initialize Firebase Admin SDK with proper project settings and Service Account for full access
let fbProjectId = PROYECTO_HISPANESA;
let fbApiKey = process.env.FIREBASE_API_KEY || "";
let useAdminSdk = true;
try {
  const serviceAccountPath = path.join(process.cwd(), 'firebase-service-account.json');
  if (!admin.apps.length) {
    let serviceAccountIntialized = false;
    
    if (fs.existsSync(serviceAccountPath)) {
      try {
        console.log("Service Account file detected. Setting GOOGLE_APPLICATION_CREDENTIALS...");
        process.env.GOOGLE_APPLICATION_CREDENTIALS = serviceAccountPath;
        
        const rawContent = fs.readFileSync(serviceAccountPath, 'utf8');
        const serviceAccount = JSON.parse(rawContent);
        
        // Repair any malformed carriage returns in private key at runtime for absolute stability
        if (serviceAccount.private_key && serviceAccount.private_key.includes('\r')) {
          console.log("Heuristically repairing carriage returns in service account private_key...");
          serviceAccount.private_key = serviceAccount.private_key.split('\r').join('\n');
          fs.writeFileSync(serviceAccountPath, JSON.stringify(serviceAccount, null, 2), 'utf8');
          console.log("firebase-service-account.json private key repaired and written successfully.");
        }
        
        fbProjectId = serviceAccount.project_id || fbProjectId;
        process.env.GOOGLE_CLOUD_PROJECT = fbProjectId;
        
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount)
        });
        console.log(`Firebase Admin SDK successfully initialized using Service Account with projectId: ${fbProjectId}`);
        serviceAccountIntialized = true;
        useAdminSdk = true;
      } catch (certErr) {
        console.warn("Failed to initialize Firebase Admin SDK using Service Account, attempting fallback initialization:", certErr);
      }
    }
    
    if (!serviceAccountIntialized) {
      const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(configPath)) {
        const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (fbConfig.projectId) {
          fbProjectId = fbConfig.projectId;
        }
        admin.initializeApp({
          projectId: fbProjectId
        });
        console.log(`Firebase Admin SDK initialized with projectId ${fbProjectId}`);
        useAdminSdk = true;
      } else {
        admin.initializeApp();
        console.log("Firebase Admin SDK successfully initialized using environment default credentials");
        useAdminSdk = true;
      }
    }
  }
} catch (adminErr) {
  console.warn("Firebase Admin SDK failed to initialize completely:", adminErr);
}

// Unified DB selection: explicit FIRESTORE_DATABASE_ID env var takes precedence over NODE_ENV / applet config
let configDatabaseId: string | undefined;
try {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (fbConfig.apiKey && !fbApiKey) {
      fbApiKey = String(fbConfig.apiKey);
    }
    if (fbConfig.firestoreDatabaseId) {
      configDatabaseId = String(fbConfig.firestoreDatabaseId);
    }
  }
} catch (err) {
  console.warn("Could not read firestoreDatabaseId from config file:", err);
}

const FIRESTORE_DB_ID = resolveServerFirestoreDatabaseId({
  envDatabaseId: process.env.FIRESTORE_DATABASE_ID,
  nodeEnv: process.env.NODE_ENV,
  configDatabaseId,
});

const STOCK_PHOTOS_PREFIX = resolveStockPhotosRootPrefix({
  envPrefix: process.env.STOCK_PHOTOS_PREFIX,
  databaseId: FIRESTORE_DB_ID,
  nodeEnv: process.env.NODE_ENV,
});

console.log(`[BOOT] Environment: ${process.env.NODE_ENV || 'development'}. Using Firestore Database ID: ${FIRESTORE_DB_ID}. Stock Photos Prefix: ${STOCK_PHOTOS_PREFIX}`);

// Cachés en memoria con deadline estricto (25s), invalidación por colección y respaldo stale-while-error.
// Evita releer Firestore en cada cambio de página/filtro e impide bloqueos permanentes (504 en cadena).
const APPRAISALS_CACHE_TTL_MS = 60_000;
const APPRAISALS_STALE_MAX_AGE_MS = 10 * 60_000;
const APPRAISALS_FETCH_TIMEOUT_MS = 25_000;
const projectedCollectionCache = createProjectedCollectionCache<StoredDoc>({
  ttlMs: APPRAISALS_CACHE_TTL_MS,
  staleMaxAgeMs: APPRAISALS_STALE_MAX_AGE_MS,
  fetchTimeoutMs: APPRAISALS_FETCH_TIMEOUT_MS,
});

function invalidateAppraisalsCache() {
  projectedCollectionCache.invalidate(COLLECTION_APPRAISALS);
}

function invalidateVehiclesCache() {
  projectedCollectionCache.invalidate(COLLECTION_VEHICLES);
}

const INTERNAL_CRON_SECRET = crypto.randomBytes(32).toString('hex');
const firestoreStore = createFirestoreStore({
  fbProjectId,
  firestoreDbId: FIRESTORE_DB_ID,
  fbApiKey,
  initialUseAdminSdk: useAdminSdk,
  onWrite: (collectionName, _docId, meta) => {
    if (collectionName === COLLECTION_APPRAISALS || collectionName === COLLECTION_VEHICLES) {
      if (meta?.bulk) {
        // Las sincronizaciones masivas en segundo plano (crons) marcan la caché como vencida
        // en lugar de borrarla para mantener el respaldo stale-while-error ante picos de latencia
        projectedCollectionCache.markStale(collectionName);
      } else if (collectionName === COLLECTION_APPRAISALS) {
        invalidateAppraisalsCache();
      } else {
        invalidateVehiclesCache();
      }
    }
  },
});

const {
  getFirestoreDb,
  requestAuthStorage,
  getRequestRestClient,
  getClientAuthInstance,
  runWithReqAuth,
  runBulkWrite,
  hasFallbackClientCredentials,
  signInFallbackAdmin,
  getClientDb,
  esPermisoDenegado,
  safeSetDoc,
  safeDeleteDoc,
  safeAddDoc,
  safeUpdateDoc,
  safeGetDoc,
  safeGetDocs,
} = firestoreStore;

export { safeAddDoc, safeUpdateDoc, safeGetDoc, safeGetDocs };

// Hispanesa: los correos bloqueados por CORREO_DESACTIVADO se guardan para poder revisarlos.
configurarRegistroCorreosBloqueados((correo) => safeAddDoc(COLECCION_CORREOS_BLOQUEADOS, correo));
console.log(`[BOOT] Correo: ${correoDesactivado() ? 'DESACTIVADO (se registra en correos_bloqueados, no se envía nada)' : 'activado'}`);

export const errorMonitor = createErrorMonitor({
  getDoc: safeGetDoc,
  setDoc: safeSetDoc,
  addDoc: safeAddDoc,
  updateDoc: safeUpdateDoc,
  deleteDoc: safeDeleteDoc,
  getDocs: safeGetDocs,
  sendEmail,
  environment: FIRESTORE_DB_ID,
  appUrl: process.env.APP_URL || '',
});

const storage = new Storage(
  fs.existsSync(VERTEX_CREDENTIALS_TMP_PATH)
    ? { keyFilename: VERTEX_CREDENTIALS_TMP_PATH }
    : {}
);
const bucketName = process.env.FIREBASE_STORAGE_BUCKET || BUCKET_HISPANESA;
const bucket = storage.bucket(bucketName);

// Candado Hispanesa: si algo apunta a producción (proyecto, base de datos o bucket), no arranca.
if (process.env.NODE_ENV !== 'test') {
  comprobarEntornoHispanesa({
    proyecto: fbProjectId,
    baseDatos: FIRESTORE_DB_ID,
    bucket: bucketName,
    proyectoVertex: process.env.VERTEX_PROJECT_ID,
  });
}

async function saveFileWithFallback(fileName: string, base64Data: string, contentType: string): Promise<string> {
  const localDir = path.join(process.cwd(), 'assets', 'uploads');
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }

  const justFileName = path.basename(fileName);
  const localPath = path.join(localDir, justFileName);

  // Always save locally first to guarantee fallback availability
  try {
    fs.writeFileSync(localPath, Buffer.from(base64Data, 'base64'));
  } catch (err: any) {
    console.error("[Storage] Failed to save copy locally:", err.message || err);
  }

  try {
    const file = bucket.file(fileName);
    await file.save(Buffer.from(base64Data, 'base64'), {
      metadata: { contentType }
    });
    // Always return the secure proxy URL which is compatible with Public Access Prevention
    return `/api/gemini/view-image?path=${encodeURIComponent(fileName)}`;
  } catch (gcsErr: any) {
    console.warn(`[Storage Fallback] GCS write failed for ${fileName}. Using local file:`, gcsErr.message || gcsErr);
    return `/assets/uploads/${justFileName}`;
  }
}

// Priority: Initialize the unified Google Gen AI SDK (Vertex with automatic regional->global fallback or API key).
const ai: any = createAiClient();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Cloud Run sits behind Google's load balancer; trust first proxy hop for accurate client IPs & rate limiting
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Baseline HTTP security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
  next();
});

const skipRateLimit = () =>
  process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true';

const createLimiter = (windowMs: number, limit: number, errorMessage: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skip: skipRateLimit,
    message: { error: errorMessage },
  });

app.use('/api/auth/send-password-reset', createLimiter(15 * 60 * 1000, 10, 'Demasiadas solicitudes de restablecimiento. Inténtalo en unos minutos.'));
app.use('/api/carfax', createLimiter(15 * 60 * 1000, 30, 'Demasiadas consultas a CARFAX. Inténtalo en unos minutos.'));
app.use('/api/email', createLimiter(15 * 60 * 1000, 60, 'Demasiados envíos de correo. Inténtalo en unos minutos.'));
app.use('/api/walcu/webhook', createLimiter(15 * 60 * 1000, 120, 'Límite de peticiones del webhook superado.'));

app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Serve the assets folder as static files
app.use('/assets', express.static(path.join(process.cwd(), 'assets'), {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Security: Implementation of Firebase ID Token Verification Middleware
const verifyFirebaseToken = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const path = req.originalUrl.split('?')[0];
  logger.debug(`[AUTH] Checking request: ${req.method} ${path}`);
  
  // Excepción para el proxy de imágenes externas, exportación de feed XML, healthcheck y visualización de imágenes subidas (usado en <img> tags que no pueden enviar headers).
  // Nota: /api/gemini/view-image valida Bearer + view_carfax internamente cuando el archivo es un PDF o pertenece a informes_carfax/.
  if (path === '/api/health' || path === '/health' || path === '/api/gemini/proxy-external-image' || path === '/api/gemini/showroom-bg' || path === '/api/gemini/view-image' || path === '/export/inventory.xml' || path === '/api/export/inventory.xml' || path === '/export/renting.xml' || path === '/api/export/renting.xml' || path === '/export/fullexport.xml' || path === '/api/export/fullexport.xml' || path.startsWith('/api/export/') || path.startsWith('/export/') || path === '/api/auth/send-password-reset' || path === '/api/walcu/webhook') {
    return next();
  }

  if (path === '/api/renting/sync-internal' && req.headers['x-internal-cron-secret'] === INTERNAL_CRON_SECRET) {
    return next();
  }
  
  // Debug Endpoints - Only available in non-production environments
  if (process.env.NODE_ENV !== 'production' && (path === '/api/test-gemini' || path === '/api/debug-env-and-vertex')) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    console.warn(`[AUTH] Missing or malformed token for: ${path}`);
    return res.status(401).json({ error: 'No autorizado: Falta token de autenticación' });
  }

  const idToken = authHeader.split('Bearer ')[1];
  try {
    if (!admin.apps.length) {
      console.error("[AUTH] Firebase Admin not initialized; denying request (fail-closed).");
      return res.status(503).json({ error: 'Servicio de autenticación no disponible' });
    }
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    (req as any).user = decodedToken;
    (req as any).idToken = idToken;
    return requestAuthStorage.run({ idToken, uid: decodedToken.uid }, () => next());
  } catch (error: any) {
    console.error(`[AUTH] Error verifying Firebase ID token for ${path}:`, error.code || error.message);
    res.status(401).json({ 
      error: 'No autorizado: Token inválido o expirado',
      details: error.code || error.message 
    });
  }
};

// Apply authentication to all /api routes
app.use('/api', verifyFirebaseToken);

// Umbral de lentitud por tipo de ruta: IA y sincronizaciones pesadas tardan de forma natural > 5s
function getSlowThresholdForRoute(reqPath: string, baseThresholdMs: number): number {
  if (
    reqPath.startsWith('/api/renting/sync') ||
    reqPath.startsWith('/api/ald/sync') ||
    reqPath.startsWith('/api/admin/')
  ) {
    return Math.max(baseThresholdMs, 120_000);
  }
  if (
    reqPath.startsWith('/api/gemini/') ||
    reqPath.startsWith('/api/carfax/fetch-report') ||
    reqPath.startsWith('/api/stock-photos/replace-plate') ||
    reqPath.startsWith('/api/stock-photos/update-pack') ||
    reqPath.startsWith('/api/stock-photos/save-pack-order') ||
    reqPath.startsWith('/api/stock-photos/delete-pack') ||
    reqPath.startsWith('/api/stock-photos/delete-photo') ||
    reqPath.startsWith('/api/stock-photos/duplicate-pack')
  ) {
    return Math.max(baseThresholdMs, 45_000);
  }
  return baseThresholdMs;
}

// Monitorización automática de respuestas lentas y errores >= 500 en /api
let cachedSlowThresholdMs = 5000;
let lastSlowThresholdSync = 0;
app.use('/api', (req, res, next) => {
  const reqPath = (req.originalUrl || req.url || '').split('?')[0];
  if (reqPath.startsWith('/api/monitoring/') || reqPath === '/api/health') {
    return next();
  }
  const startedAt = Date.now();
  const originalJson = res.json.bind(res);
  res.json = ((body: any) => {
    if (res.statusCode >= 500 && body && typeof body === 'object') {
      const detail = body.error || body.message || body.details;
      if (typeof detail === 'string' && detail.trim()) {
        res.locals.errorDetail = detail.trim().slice(0, 400);
      }
    }
    return originalJson(body);
  }) as any;

  res.on('finish', () => {
    if (process.env.NODE_ENV === 'test' && process.env.TEST_ERROR_MONITOR_MIDDLEWARE !== 'true') {
      return;
    }
    const durationMs = Date.now() - startedAt;
    const status = res.statusCode;
    const user = (req as any).user;

    if (Date.now() - lastSlowThresholdSync > 60_000) {
      lastSlowThresholdSync = Date.now();
      runWithReqAuth(req, () => errorMonitor.getAlertingConfig())
        .then((cfg) => { cachedSlowThresholdMs = cfg.slow_endpoint_threshold_ms || 5000; })
        .catch(() => {});
    }

    if (status >= 500) {
      const errorDetail = typeof res.locals?.errorDetail === 'string' ? res.locals.errorDetail : '';
      void runWithReqAuth(req, () =>
        errorMonitor.recordError({
          severity: reqPath === '/api/appraisals' ? 'critical' : 'error',
          source: 'server',
          category: 'api_5xx',
          message: errorDetail
            ? `${req.method} ${reqPath} respondió HTTP ${status}: ${errorDetail}`
            : `${req.method} ${reqPath} respondió HTTP ${status}`,
          route: `${req.method} ${reqPath}`,
          http_status: status,
          duration_ms: durationMs,
          user_id: user?.uid,
          user_email: user?.email,
          ...(errorDetail ? { context: { errorDetail } } : {}),
        })
      ).catch((err) => console.error('[ErrorMonitor] Middleware recordError failed:', err));
    } else {
      const effectiveThreshold = getSlowThresholdForRoute(reqPath, cachedSlowThresholdMs);
      if (durationMs >= effectiveThreshold) {
        void runWithReqAuth(req, () =>
          errorMonitor.recordError({
            severity: 'warning',
            source: 'server',
            category: 'slow_endpoint',
            message: `Endpoint lento: ${req.method} ${reqPath} tardó ${durationMs} ms (HTTP ${status})`,
            route: `${req.method} ${reqPath}`,
            http_status: status,
            duration_ms: durationMs,
            user_id: user?.uid,
            user_email: user?.email,
          })
        ).catch((err) => console.error('[ErrorMonitor] Slow endpoint recordError failed:', err));
      }
    }
  });
  next();
});

// Health check & error monitoring routes are registered below after requireAdmin is initialized.

// Middleware for Admin only routes
const requireAdmin = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userId = (req as any).user?.uid;
  if (!userId) return res.status(401).json({ error: "No autorizado" });

  try {
    const userDoc = await safeGetDoc('users', userId, req);
    const role = userDoc.exists ? userDoc.data()?.role : undefined;
    if (role === 'admin') {
      return next();
    }
  } catch (err: any) {
    console.error("[AUTH] Error verifying admin role:", err?.message || err);
  }

  return res.status(403).json({ error: "Permisos insuficientes: Se requiere rol Admin" });
};

// Middleware for Staff (admin, tasador, tasador-creador, o rol personalizado con base_role staff) routes
const requireStaff = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userId = (req as any).user?.uid;
  if (!userId) return res.status(401).json({ error: "No autorizado" });

  try {
    const userDoc = await safeGetDoc('users', userId, req);
    const userData = userDoc.exists ? userDoc.data() : undefined;
    if (isFirestoreStaffRole(userData?.role, userData?.base_role)) {
      return next();
    }
  } catch (err: any) {
    console.error("[AUTH] Error verifying staff role:", err?.message || err);
  }

  return res.status(403).json({ error: "Permisos insuficientes: Se requiere rol de Tasador o Admin" });
};

// Middleware for Admin or users with invite_users permission
const requireAdminOrInvitePermission = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userId = (req as any).user?.uid;
  if (!userId) return res.status(401).json({ error: "No autorizado" });
  
  try {
    const [userDoc, permDoc] = await Promise.all([
      safeGetDoc('users', userId, req),
      safeGetDoc('settings', 'role_permissions', req).catch(() => ({ exists: false, data: () => null })),
    ]);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const role = userDoc.data()?.role;
    const permsData = permDoc.exists ? permDoc.data() : null;
    if (hasPermission(permsData, role, 'invite_users')) {
      return next();
    }

    return res.status(403).json({ error: "Permisos insuficientes para invitar usuarios" });
  } catch (err: any) {
    console.error("[requireAdminOrInvitePermission] Error checking permission:", {
      uid: userId,
      status: err?.status,
      code: err?.code,
      message: err?.message,
    });
    res.status(500).json({ error: "Error interno al verificar permisos" });
  }
};

// Middleware for AI Stock Pack Generator: requires global toggle stockPackAiEnabled !== false AND role permission generate_ai_stock_photos
const requireStockPackAiAccess = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userId = (req as any).user?.uid;
  if (!userId) return res.status(401).json({ error: "No autorizado" });

  try {
    const [promptsDoc, userDoc, permDoc] = await Promise.all([
      safeGetDoc('settings', 'ai_prompts', req).catch(() => ({ exists: false, data: () => null })),
      safeGetDoc('users', userId, req),
      safeGetDoc('settings', 'role_permissions', req).catch(() => ({ exists: false, data: () => null })),
    ]);

    if (promptsDoc.exists && promptsDoc.data()?.stockPackAiEnabled === false) {
      return res.status(403).json({
        error: "El Generador IA de Fotos de Stock está desactivado globalmente en Ajustes Globales.",
        code: "STOCK_PACK_AI_DISABLED",
      });
    }

    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const role = userDoc.data()?.role;
    const permsData = permDoc.exists ? permDoc.data() : null;

    if (!hasPermission(permsData, role, 'generate_ai_stock_photos')) {
      return res.status(403).json({
        error: "Permisos insuficientes: se requiere el permiso 'Generar Fotos de Stock con IA'.",
      });
    }

    return next();
  } catch (err: any) {
    console.error("[requireStockPackAiAccess] Error checking access:", {
      uid: userId,
      status: err?.status,
      code: err?.code,
      message: err?.message,
    });
    return res.status(500).json({ error: "Error interno al verificar acceso al Generador IA de Stock" });
  }
};

// Middleware for POST /api/stock-photos/upload: Admin always allowed; non-admin allowed if global toggle is ON and role has generate_ai_stock_photos
const requireAdminOrStockAiUpload = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const userId = (req as any).user?.uid;
  if (!userId) return res.status(401).json({ error: "No autorizado" });

  try {
    const userDoc = await safeGetDoc('users', userId, req);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const role = userDoc.data()?.role;
    if (role === 'admin') {
      return next();
    }

    const [promptsDoc, permDoc] = await Promise.all([
      safeGetDoc('settings', 'ai_prompts', req).catch(() => ({ exists: false, data: () => null })),
      safeGetDoc('settings', 'role_permissions', req).catch(() => ({ exists: false, data: () => null })),
    ]);

    if (promptsDoc.exists && promptsDoc.data()?.stockPackAiEnabled === false) {
      return res.status(403).json({
        error: "El Generador IA de Fotos de Stock está desactivado globalmente en Ajustes Globales.",
        code: "STOCK_PACK_AI_DISABLED",
      });
    }

    const permsData = permDoc.exists ? permDoc.data() : null;
    if (hasPermission(permsData, role, 'generate_ai_stock_photos')) {
      return next();
    }

    return res.status(403).json({ error: "Permisos insuficientes: Se requiere rol Admin o permiso de Generador IA de Stock" });
  } catch (err: any) {
    console.error("[requireAdminOrStockAiUpload] Error checking upload permission:", {
      uid: userId,
      status: err?.status,
      code: err?.code,
      message: err?.message,
    });
    return res.status(500).json({ error: "Error interno al verificar permisos de subida" });
  }
};

// Listado de appraisals para el usuario autenticado (piloto de la capa de datos).
// Aplica en el servidor la misma regla de visibilidad que antes aplicaba el navegador.
async function sendJsonMaybeGzip(req: express.Request, res: express.Response, data: unknown) {
  const payload = JSON.stringify(data);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Vary', 'Accept-Encoding, Authorization');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip')) {
    const compressed = await new Promise<Buffer>((resolve, reject) => {
      zlib.gzip(Buffer.from(payload, 'utf8'), (err, buf) => (err ? reject(err) : resolve(buf)));
    });
    res.setHeader('Content-Encoding', 'gzip');
    return res.send(compressed);
  }
  return res.send(payload);
}

function tagStoredDoc(docSnap: StoredDoc, collectionName: 'appraisals' | 'vehicles', stampEntityType: boolean): StoredDoc {
  const raw = docSnap.data() || {};
  const shouldTag = stampEntityType || collectionName === COLLECTION_VEHICLES;
  const taggedData = {
    ...raw,
    ...(shouldTag ? { _collection: collectionName } : {}),
    ...(shouldTag && !raw.entity_type
      ? { entity_type: collectionName === COLLECTION_VEHICLES ? 'vehiculo' : 'tasacion' }
      : {}),
  };
  return {
    id: docSnap.id,
    data: () => taggedData,
  };
}

function isTimeoutError(err: any): boolean {
  return Boolean(err && (err.code === 'DEADLINE_EXCEEDED' || err.status === 504 || err.name === 'AbortError'));
}

async function getProjectedCollectionDocs(
  collectionName: 'appraisals' | 'vehicles',
  req: express.Request,
  forceFresh: boolean
): Promise<StoredDoc[]> {
  return projectedCollectionCache.get(
    collectionName,
    async () => {
      const snap = await safeGetDocs(collectionName, undefined, req, APPRAISAL_LIST_SELECT_FIELDS);
      return snap.docs as StoredDoc[];
    },
    {
      forceFresh,
      bypassCache: process.env.NODE_ENV === 'test',
    }
  );
}

async function getProjectedVehiclesDocsSafe(
  req: express.Request,
  forceFresh: boolean
): Promise<StoredDoc[]> {
  try {
    return await getProjectedCollectionDocs(COLLECTION_VEHICLES, req, forceFresh);
  } catch (err: any) {
    if (isTimeoutError(err)) throw err;
    console.warn('[ProjectedDocs] Could not read vehicles collection, falling back to empty list:', err?.message || err);
    return [];
  }
}

async function getProjectedAppraisalsDocs(
  req: express.Request,
  forceFresh: boolean,
  entityScope: 'all' | 'tasacion' | 'vehiculo' = 'all'
): Promise<StoredDoc[]> {
  if (entityScope === 'vehiculo') {
    const vDocs = await getProjectedVehiclesDocsSafe(req, forceFresh);
    if (vDocs.length > 0) {
      return vDocs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true));
    }
    // Fallback legacy si `vehicles` aún no está migrado
    return getProjectedCollectionDocs(COLLECTION_APPRAISALS, req, forceFresh);
  }

  if (entityScope === 'tasacion') {
    const [aDocs, vDocs] = await Promise.all([
      getProjectedCollectionDocs(COLLECTION_APPRAISALS, req, forceFresh),
      getProjectedVehiclesDocsSafe(req, forceFresh),
    ]);
    const hasSeparatedVehicles = vDocs.length > 0;
    return aDocs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSeparatedVehicles));
  }

  const [aDocs, vDocs] = await Promise.all([
    getProjectedCollectionDocs(COLLECTION_APPRAISALS, req, forceFresh),
    getProjectedVehiclesDocsSafe(req, forceFresh),
  ]);
  const hasSeparatedVehicles = vDocs.length > 0;
  return [
    ...vDocs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true)),
    ...aDocs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSeparatedVehicles)),
  ];
}

async function loadVisibleProjectedAppraisals(
  uid: string,
  req: express.Request,
  forceFresh: boolean,
  entityScope: 'all' | 'tasacion' | 'vehiculo' = 'all'
): Promise<{
  errorStatus?: number;
  errorMessage?: string;
  role?: string;
  verDatosFinancieros?: boolean;
  rolePermissions?: Record<string, any> | null;
  appraisals?: any[];
}> {
  const [userDoc, permDoc] = await Promise.all([
    safeGetDoc('users', uid, req),
    safeGetDoc('settings', 'role_permissions', req),
  ]);
  if (!userDoc.exists) {
    return { errorStatus: 403, errorMessage: "Permisos insuficientes: Usuario no encontrado" };
  }
  const role = userDoc.data()?.role;
  const verDatosFinancieros = userDoc.data()?.ver_datos_financieros === true;
  const rolePermissions = permDoc.exists ? permDoc.data() : null;

  const appraisals = await listAppraisalsForUser(
    { uid, role },
    rolePermissions,
    {
      getAll: () => getProjectedAppraisalsDocs(req, forceFresh, entityScope),
      getByField: async (field, value) => {
        if (entityScope === 'vehiculo') {
          const vSnap = await safeGetDocs(COLLECTION_VEHICLES, [{ field, op: '==', value }], req, APPRAISAL_LIST_SELECT_FIELDS).catch(() => ({ docs: [] as StoredDoc[] }));
          return vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true));
        }
        if (entityScope === 'tasacion') {
          const aSnap = await safeGetDocs(COLLECTION_APPRAISALS, [{ field, op: '==', value }], req, APPRAISAL_LIST_SELECT_FIELDS);
          return aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, false));
        }
        const [aSnap, vSnap] = await Promise.all([
          safeGetDocs(COLLECTION_APPRAISALS, [{ field, op: '==', value }], req, APPRAISAL_LIST_SELECT_FIELDS),
          safeGetDocs(COLLECTION_VEHICLES, [{ field, op: '==', value }], req, APPRAISAL_LIST_SELECT_FIELDS).catch(() => ({ docs: [] as StoredDoc[] })),
        ]);
        const hasSep = vSnap.docs.length > 0;
        return [
          ...vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true)),
          ...aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSep)),
        ];
      },
    }
  );
  return { role, verDatosFinancieros, rolePermissions, appraisals };
}

// Comprobación segura de duplicados / historial previo por matrícula o VIN.
// Busca en `vehicles` y `appraisals` (o solo la entidad solicitada con ?entity=tasacion|vehiculo).
const handleCheckDuplicate = async (req: express.Request, res: express.Response, defaultEntity: 'all' | 'vehiculo' = 'all') => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  const normPlate = String(req.query.plate || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const normVin = String(req.query.vin || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const excludeId = String(req.query.excludeId || '').trim();
  const rawEntity = String(req.query.entity || defaultEntity).toLowerCase();
  const entityScope: 'all' | 'tasacion' | 'vehiculo' =
    rawEntity === 'vehiculo' || rawEntity === 'tasacion' ? rawEntity : 'all';

  if (normPlate.length < 5 && normVin.length < 5) {
    return res.json({ duplicate: false, duplicateId: null, match: null });
  }

  try {
    const [userDoc, permDoc, docs] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc('settings', 'role_permissions', req),
      getProjectedAppraisalsDocs(req, false, entityScope),
    ]);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const role = userDoc.data()?.role;
    const rolePermissions = permDoc.exists ? permDoc.data() : null;

    const matches = docs
      .filter((d) => d.id !== excludeId)
      .map((d) => ({ id: d.id, ...serializeFirestoreValue(d.data()) }))
      .filter((item: any) => {
        const p = String(item.plate || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        const v = String(item.vin || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        return (normPlate.length >= 5 && p === normPlate) || (normVin.length >= 5 && v === normVin);
      })
      .sort((a: any, b: any) => {
        // Priorizar vehículos de stock cuando existe coincidencia en ambas colecciones
        const va = a._collection === COLLECTION_VEHICLES ? 1 : 0;
        const vb = b._collection === COLLECTION_VEHICLES ? 1 : 0;
        if (vb !== va) return vb - va;
        const ta = new Date(a?.created_at || 0).getTime() || 0;
        const tb = new Date(b?.created_at || 0).getTime() || 0;
        return tb - ta;
      });

    if (matches.length === 0) {
      return res.json({ duplicate: false, duplicateId: null, match: null });
    }

    const best = matches[0];
    const canSeeFull = canUserAccessAppraisal(best, { uid, role }, rolePermissions);
    const verDatosFinancieros = userDoc.data()?.ver_datos_financieros === true;
    const matchPayload = canSeeFull
      ? stripFinancialFieldsIfUnauthorized(best, { role, ver_datos_financieros: verDatosFinancieros })
      : {
          id: best.id,
          _collection: best._collection,
          entity_type: best.entity_type,
          plate: best.plate,
          vin: best.vin,
          brand_model: best.brand_model,
          trim_level: best.trim_level,
          km: best.km,
          fuel: best.fuel,
          color: best.color,
          reg_date: best.reg_date,
          car_type: best.car_type,
          status: best.status,
          bought: best.bought,
          estado_venta: best.estado_venta,
          created_at: best.created_at,
        };

    return res.json({
      duplicate: true,
      duplicateId: best.id,
      collection: best._collection || COLLECTION_APPRAISALS,
      canOverwrite: canSeeFull,
      match: matchPayload,
    });
  } catch (err: any) {
    console.error("[GET check-duplicate] Error:", err);
    return res.status(500).json({ error: err?.message || "Error al comprobar duplicados" });
  }
};

app.get("/api/appraisals/check-duplicate", (req, res) => handleCheckDuplicate(req, res, 'all'));
app.get("/api/vehicles/check-duplicate", (req, res) => handleCheckDuplicate(req, res, 'vehiculo'));

// Contadores y opciones de filtro ligeros (sin descargar registros)
const handleCounts = async (req: express.Request, res: express.Response, defaultEntity: 'all' | 'vehiculo' = 'all') => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  try {
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const rawEntity = String(req.query.entity || defaultEntity).toLowerCase();
    const entityScope: 'all' | 'tasacion' | 'vehiculo' =
      rawEntity === 'vehiculo' || rawEntity === 'tasacion' ? rawEntity : 'all';
    const loaded = await loadVisibleProjectedAppraisals(uid, req, forceFresh, entityScope);
    if (loaded.errorStatus) {
      return res.status(loaded.errorStatus).json({ error: loaded.errorMessage });
    }
    const query = parseAppraisalsPageQuery(req.query as Record<string, any>);
    const pageResult = queryAppraisalsPage(
      loaded.appraisals || [],
      { uid, role: loaded.role },
      loaded.rolePermissions,
      { ...query, page: 1, pageSize: 1 }
    );
    return await sendJsonMaybeGzip(req, res, {
      counts: pageResult.counts,
      filterOptions: pageResult.filterOptions,
    });
  } catch (err: any) {
    console.error("[GET counts] Error computing counts:", err);
    if (isTimeoutError(err)) {
      return res.status(504).json({ error: "Tiempo de espera agotado al calcular los contadores. Inténtalo de nuevo." });
    }
    res.status(500).json({ error: "Error al calcular los contadores" });
  }
};

app.get("/api/appraisals/counts", (req, res) => handleCounts(req, res, 'all'));
app.get("/api/vehicles/counts", (req, res) => handleCounts(req, res, 'vehiculo'));

// Listado unificado / por entidad:
// - Con ?page=... (o ?paginated=true): paginación real en servidor + proyección ligera + counts + filterOptions.
// - Sin ?page: listado completo (soporta ?entity=tasacion|vehiculo|all para Informes y exportación Excel).
const handleListEntities = async (req: express.Request, res: express.Response, defaultEntity: 'all' | 'vehiculo' = 'all') => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  const isPaginated = req.query.page !== undefined || req.query.paginated === 'true';
  const rawEntity = String(req.query.entity || defaultEntity).toLowerCase();
  const entityScope: 'all' | 'tasacion' | 'vehiculo' =
    rawEntity === 'vehiculo' || rawEntity === 'tasacion' ? rawEntity : 'all';

  try {
    if (isPaginated) {
      const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
      const loaded = await loadVisibleProjectedAppraisals(uid, req, forceFresh, entityScope);
      if (loaded.errorStatus) {
        return res.status(loaded.errorStatus).json({ error: loaded.errorMessage });
      }
      const query = parseAppraisalsPageQuery({
        ...req.query,
        ...(defaultEntity === 'vehiculo' && !req.query.tab ? { tab: 'ald' } : {}),
      } as Record<string, any>);
      const pageResult = queryAppraisalsPage(
        loaded.appraisals || [],
        { uid, role: loaded.role },
        loaded.rolePermissions,
        query
      );
      const userFinCtx = { role: loaded.role, ver_datos_financieros: loaded.verDatosFinancieros };
      const sanitizedPageResult = {
        ...pageResult,
        appraisals: (pageResult.appraisals || []).map((item) => stripFinancialFieldsIfUnauthorized(item, userFinCtx)),
      };
      return await sendJsonMaybeGzip(req, res, sanitizedPageResult);
    }

    const [userDoc, permDoc] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc('settings', 'role_permissions', req),
    ]);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const reqUserFinCtx = {
      role: userDoc.data()?.role,
      ver_datos_financieros: userDoc.data()?.ver_datos_financieros === true,
    };

    const appraisals = await listAppraisalsForUser(
      { uid, role: userDoc.data()?.role },
      permDoc.exists ? permDoc.data() : null,
      {
        getAll: async () => {
          if (entityScope === 'vehiculo') {
            const vSnap = await safeGetDocs(COLLECTION_VEHICLES, undefined, req).catch(() => ({ docs: [] as StoredDoc[] }));
            if (vSnap.docs.length > 0) return vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true));
            return (await safeGetDocs(COLLECTION_APPRAISALS, undefined, req)).docs;
          }
          if (entityScope === 'tasacion') {
            const [aSnap, vSnap] = await Promise.all([
              safeGetDocs(COLLECTION_APPRAISALS, undefined, req),
              safeGetDocs(COLLECTION_VEHICLES, undefined, req, ['plate']).catch(() => ({ docs: [] as StoredDoc[] })),
            ]);
            const hasSep = vSnap.docs.length > 0;
            return aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSep));
          }
          const [aSnap, vSnap] = await Promise.all([
            safeGetDocs(COLLECTION_APPRAISALS, undefined, req),
            safeGetDocs(COLLECTION_VEHICLES, undefined, req).catch(() => ({ docs: [] as StoredDoc[] })),
          ]);
          const hasSep = vSnap.docs.length > 0;
          return [
            ...vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true)),
            ...aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSep)),
          ];
        },
        getByField: async (field, value) => {
          if (entityScope === 'vehiculo') {
            const vSnap = await safeGetDocs(COLLECTION_VEHICLES, [{ field, op: '==', value }], req).catch(() => ({ docs: [] as StoredDoc[] }));
            return vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true));
          }
          if (entityScope === 'tasacion') {
            const aSnap = await safeGetDocs(COLLECTION_APPRAISALS, [{ field, op: '==', value }], req);
            return aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, false));
          }
          const [aSnap, vSnap] = await Promise.all([
            safeGetDocs(COLLECTION_APPRAISALS, [{ field, op: '==', value }], req),
            safeGetDocs(COLLECTION_VEHICLES, [{ field, op: '==', value }], req).catch(() => ({ docs: [] as StoredDoc[] })),
          ]);
          const hasSep = vSnap.docs.length > 0;
          return [
            ...vSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_VEHICLES, true)),
            ...aSnap.docs.map((d) => tagStoredDoc(d, COLLECTION_APPRAISALS, hasSep)),
          ];
        },
      }
    );
    const sanitizedAppraisals = appraisals.map((item) => stripFinancialFieldsIfUnauthorized(item, reqUserFinCtx));
    return await sendJsonMaybeGzip(req, res, defaultEntity === 'vehiculo' ? { vehicles: sanitizedAppraisals, appraisals: sanitizedAppraisals } : { appraisals: sanitizedAppraisals });
  } catch (err: any) {
    console.error("[GET entities] Error listing records:", err);
    if (isTimeoutError(err)) {
      return res.status(504).json({ error: "Tiempo de espera agotado al cargar los registros. Inténtalo de nuevo." });
    }
    res.status(500).json({ error: "Error al cargar los registros" });
  }
};

app.get("/api/appraisals", (req, res) => handleListEntities(req, res, 'all'));
app.get("/api/vehicles", (req, res) => handleListEntities(req, res, 'vehiculo'));

// Documento completo de una tasación o vehículo (soporta ?entity=tasacion|vehiculo)
const handleGetSingleRecord = async (req: express.Request, res: express.Response, defaultPreferred?: 'tasacion' | 'vehiculo') => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  const recordId = String(req.params.id || '').trim();
  if (!recordId) return res.status(400).json({ error: "ID de vehículo inválido" });

  const rawEntity = String(req.query.entity || defaultPreferred || '').toLowerCase();
  const preferred: 'tasacion' | 'vehiculo' | '' =
    rawEntity === 'vehiculo' || rawEntity === 'tasacion' ? rawEntity : '';

  try {
    const [userDoc, permDoc] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc('settings', 'role_permissions', req),
    ]);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }

    let docSnap: any = null;
    let foundCollection: 'appraisals' | 'vehicles' = COLLECTION_APPRAISALS;

    if (preferred === 'vehiculo') {
      const vSnap = await safeGetDoc(COLLECTION_VEHICLES, recordId, req).catch(() => ({ exists: false, id: recordId, data: () => null }));
      if (vSnap.exists) {
        docSnap = vSnap;
        foundCollection = COLLECTION_VEHICLES;
      } else {
        const aSnap = await safeGetDoc(COLLECTION_APPRAISALS, recordId, req);
        if (aSnap.exists) {
          docSnap = aSnap;
          foundCollection = COLLECTION_APPRAISALS;
        }
      }
    } else if (preferred === 'tasacion') {
      const aSnap = await safeGetDoc(COLLECTION_APPRAISALS, recordId, req);
      if (aSnap.exists) {
        docSnap = aSnap;
        foundCollection = COLLECTION_APPRAISALS;
      } else {
        const vSnap = await safeGetDoc(COLLECTION_VEHICLES, recordId, req).catch(() => ({ exists: false, id: recordId, data: () => null }));
        if (vSnap.exists) {
          docSnap = vSnap;
          foundCollection = COLLECTION_VEHICLES;
        }
      }
    } else {
      const [vSnap, aSnap] = await Promise.all([
        safeGetDoc(COLLECTION_VEHICLES, recordId, req).catch(() => ({ exists: false, id: recordId, data: () => null })),
        safeGetDoc(COLLECTION_APPRAISALS, recordId, req),
      ]);
      if (aSnap.exists && !vSnap.exists) {
        docSnap = aSnap;
        foundCollection = COLLECTION_APPRAISALS;
      } else if (vSnap.exists) {
        docSnap = vSnap;
        foundCollection = COLLECTION_VEHICLES;
      }
    }

    if (!docSnap || !docSnap.exists) {
      return res.status(404).json({ error: "Vehículo no encontrado" });
    }

    const rawObj = docSnap.data() || {};
    const shouldTagCollection = foundCollection === COLLECTION_VEHICLES || rawObj.entity_type === 'tasacion';
    const rawData: Record<string, any> = {
      id: docSnap.id,
      ...(shouldTagCollection ? { _collection: foundCollection } : {}),
      ...(foundCollection === COLLECTION_VEHICLES && !rawObj.entity_type ? { entity_type: 'vehiculo' } : {}),
      ...serializeFirestoreValue(rawObj),
    };
    const role = userDoc.data()?.role;
    const verDatosFinancieros = userDoc.data()?.ver_datos_financieros === true;
    const rolePermissions = permDoc.exists ? permDoc.data() : null;
    if (!canUserAccessAppraisal(rawData, { uid, role }, rolePermissions)) {
      return res.status(403).json({ error: "Permisos insuficientes para ver este vehículo" });
    }

    if (
      foundCollection === COLLECTION_VEHICLES &&
      !hasValidPhotoEntries(rawData.photos) &&
      (rawData.source_appraisal_id || rawData.from_tasacion === true)
    ) {
      const sourceAppraisalId = String(rawData.source_appraisal_id || recordId).trim();
      if (sourceAppraisalId && !sourceAppraisalId.includes('/')) {
        const sourceSnap = await safeGetDoc(COLLECTION_APPRAISALS, sourceAppraisalId, req).catch(() => ({
          exists: false,
          data: () => null,
        }));
        const sourceData = sourceSnap.exists ? (sourceSnap.data() as Record<string, any> | null) : null;
        if (sourceData && hasValidPhotoEntries(sourceData.photos)) {
          rawData.photos = serializeFirestoreValue(sourceData.photos);
        }
      }
    }

    const safeRecord = stripFinancialFieldsIfUnauthorized(rawData, { role, ver_datos_financieros: verDatosFinancieros });
    return await sendJsonMaybeGzip(req, res, defaultPreferred === 'vehiculo' ? { vehicle: safeRecord, appraisal: safeRecord } : { appraisal: safeRecord });
  } catch (err: any) {
    console.error(`[GET single record ${recordId}] Error loading:`, err);
    res.status(500).json({ error: "Error al cargar el vehículo" });
  }
};

app.get("/api/appraisals/:id", (req, res) => handleGetSingleRecord(req, res));
app.get("/api/vehicles/:id", (req, res) => handleGetSingleRecord(req, res, 'vehiculo'));

// Conversión explícita y atómica de Tasación (`appraisals/{id}`) -> Vehículo en Stock/Compras (`vehicles/{id}`)
// Mantiene el mismo ID para preservar FK (pólizas, financiación, maquetaciones) y deja la tasación histórica intacta.
app.post("/api/appraisals/:id/convert-to-vehicle", async (req, res) => {
  const uid = (req as any).user?.uid;
  const userEmail = (req as any).user?.email || '';
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  const appraisalId = String(req.params.id || '').trim();
  if (!appraisalId || appraisalId.includes('/') || appraisalId.includes('..')) {
    return res.status(400).json({ error: "ID de tasación inválido" });
  }

  try {
    const [userDoc, appraisalSnap] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc(COLLECTION_APPRAISALS, appraisalId, req),
    ]);
    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }
    const userData = userDoc.data() || {};
    const isStaffRole = isFirestoreStaffRole(userData.role, userData.base_role);
    if (!isStaffRole) {
      return res.status(403).json({ error: "Solo personal autorizado puede convertir una tasación en vehículo de Stock" });
    }
    if (!appraisalSnap.exists) {
      return res.status(404).json({ error: "Tasación no encontrada" });
    }

    const appraisalData = appraisalSnap.data() || {};
    const overrides = req.body && typeof req.body === 'object' ? req.body : {};
    const vehicleDoc = buildVehicleDocFromAppraisal(appraisalId, appraisalData, overrides);

    // Validar unicidad de matrícula en `vehicles`
    const existingVehicles = await getProjectedCollectionDocs(COLLECTION_VEHICLES, req, true);
    const duplicado = fichaStockConMismaMatricula(
      existingVehicles.map((d) => ({ id: d.id, ...(d.data() || {}), _collection: COLLECTION_VEHICLES, entity_type: 'vehiculo' })),
      vehicleDoc.plate,
      appraisalId
    );
    if (duplicado) {
      return res.status(409).json({ error: mensajeMatriculaDuplicada(duplicado) });
    }

    const actorName = userData.username || userData.name || userEmail || 'Usuario';
    const existingVehicleSnap = await safeGetDoc(COLLECTION_VEHICLES, appraisalId, req).catch(() => ({ exists: false, data: () => null }));
    const existingVehicleData = existingVehicleSnap.exists ? (existingVehicleSnap.data() || {}) : {};
    const vehiclePayload = conHistorico(existingVehicleData, {
      ...vehicleDoc,
      updated_at: new Date(),
    }, { id: uid, nombre: actorName });

    await safeSetDoc(COLLECTION_VEHICLES, appraisalId, vehiclePayload, { merge: true }, req);

    const appraisalLinkPatch = {
      entity_type: 'tasacion',
      car_type: 'TASACION',
      from_tasacion: true,
      bought: true,
      status: 'comprado',
      bought_date: vehicleDoc.bought_date,
      vehicle_id: appraisalId,
      updated_at: new Date(),
    };
    await safeUpdateDoc(COLLECTION_APPRAISALS, appraisalId, appraisalLinkPatch, req);

    return res.json({
      ok: true,
      id: appraisalId,
      vehicle: serializeFirestoreValue({ id: appraisalId, _collection: COLLECTION_VEHICLES, ...vehiclePayload }),
      appraisal: serializeFirestoreValue({ id: appraisalId, _collection: COLLECTION_APPRAISALS, ...appraisalData, ...appraisalLinkPatch }),
    });
  } catch (err: any) {
    console.error(`[POST /api/appraisals/${appraisalId}/convert-to-vehicle] Error:`, err);
    return res.status(500).json({ error: err?.message || "Error al convertir la tasación en vehículo" });
  }
});

// Campos comerciales (Reserva y Registro de Venta) que un usuario comercial con acceso a Stock
// (p. ej. rol 'vendedor') puede actualizar sobre un vehículo de Stock/DEMO/ALD sin ser propietario
// del documento en Firestore ni poder tocar valoraciones, precios de compra ni campos protegidos.
const ALLOWED_STOCK_COMMERCIAL_FIELDS = new Set([
  // Reserva
  'is_reserved',
  'reservation_date',
  'reservation_seller_id',
  'reservation_receipt_url',
  'facilitea',
  'estado_venta',
  'portal_status',
  'estado_portales',
  'publish_in_portals',
  'fecha_cambio_estado_venta',
  'persona_cambio_estado_venta',
  // Registro de venta
  'status',
  'vendido',
  'bought',
  'comprado',
  'sociedad_venta',
  'seller_user_id',
  'sale_type',
  'comprador_nombre',
  'sale_price',
  'sale_price_added_at',
  'sold_date',
  'fecha_venta',
  'fecha_factura_venta',
  'fecha_provisional_circulacion',
  'entidad_financiera',
  'cantidad_financiada',
  'tarifa_aplicada',
  'meses_financiacion',
  'seguros_aplicados',
  'additional_products',
]);

const handleStockCommercialPatch = async (req: express.Request, res: express.Response) => {
  const uid = (req as any).user?.uid;
  const userEmail = (req as any).user?.email || '';
  if (!uid) return res.status(401).json({ error: "No autorizado" });

  const appraisalId = String(req.params.id || '').trim();
  if (!appraisalId || appraisalId.includes('/') || appraisalId.includes('..')) {
    return res.status(400).json({ error: "ID de vehículo inválido" });
  }

  try {
    const [userDoc, permDoc, vehicleSnap] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc('settings', 'role_permissions', req),
      safeGetDoc(COLLECTION_VEHICLES, appraisalId, req).catch(() => ({ exists: false, id: appraisalId, data: () => null })),
    ]);

    if (!userDoc.exists) {
      return res.status(403).json({ error: "Permisos insuficientes: Usuario no encontrado" });
    }

    let targetCollection: 'vehicles' | 'appraisals' = COLLECTION_VEHICLES;
    let docSnap: any = vehicleSnap;
    if (!docSnap.exists) {
      const legacySnap = await safeGetDoc(COLLECTION_APPRAISALS, appraisalId, req);
      if (legacySnap.exists) {
        docSnap = legacySnap;
        targetCollection = COLLECTION_APPRAISALS;
      }
    }

    if (!docSnap.exists) {
      return res.status(404).json({ error: "Vehículo no encontrado" });
    }

    const userData = userDoc.data() || {};
    const role = userData.role;
    const rolePermissions = permDoc.exists ? permDoc.data() : null;

    if (role === 'invitado' || role === 'usuario') {
      return res.status(403).json({ error: "Permisos insuficientes para actualizar vehículos de Stock" });
    }

    if (!hasPermission(rolePermissions, role, 'manage_stock_sales')) {
      return res.status(403).json({ error: "Permisos insuficientes: se requiere el permiso 'Gestionar Reservas y Ventas en Stock'" });
    }

    const rawExisting = docSnap.data() || {};
    const existingData = {
      id: docSnap.id,
      ...(targetCollection === COLLECTION_VEHICLES
        ? { _collection: COLLECTION_VEHICLES, entity_type: 'vehiculo' }
        : {}),
      ...rawExisting,
    };
    if (!canUserAccessAppraisal(existingData, { uid, role }, rolePermissions)) {
      return res.status(403).json({ error: "Permisos insuficientes para acceder a este vehículo" });
    }

    if (!esFichaDeStock(existingData)) {
      return res.status(403).json({ error: "Esta operación solo está permitida en vehículos de Stock" });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const allowedPatch: Record<string, any> = {};
    for (const [key, value] of Object.entries(body)) {
      if (ALLOWED_STOCK_COMMERCIAL_FIELDS.has(key) && value !== undefined) {
        allowedPatch[key] = value;
      }
    }

    if (Object.keys(allowedPatch).length === 0) {
      return res.status(400).json({ error: "No se proporcionaron campos comerciales válidos para actualizar" });
    }

    if (allowedPatch.status !== undefined && allowedPatch.status !== 'comprado' && allowedPatch.status !== 'vendido') {
      return res.status(400).json({ error: "Estado de vehículo no permitido en actualización comercial de Stock" });
    }

    // La casilla «Reserva de Coche» y el Estado de la Venta «Reservado» van juntos
    Object.assign(allowedPatch, completarCambiosReserva(existingData, allowedPatch, userData.username || userData.name || userEmail || '', uid));
    const errorReserva = mensajeReservaIncoherente({ ...existingData, ...allowedPatch });
    if (errorReserva) {
      return res.status(400).json({ error: errorReserva });
    }

    const changesToSave = calcularCambios(existingData, allowedPatch);
    const updatePayload: Record<string, any> = {
      ...allowedPatch,
      updated_at: new Date(),
    };
    if (Object.keys(changesToSave).length > 0) {
      updatePayload.manually_modified_fields = Array.from(new Set([
        ...(Array.isArray(existingData.manually_modified_fields) ? existingData.manually_modified_fields : []),
        ...Object.keys(changesToSave),
      ]));
    }

    const actorName = userData.username || userData.name || userEmail || 'Usuario';
    const finalPayload = conHistorico(existingData, updatePayload, { id: uid, nombre: actorName });

    await safeUpdateDoc(targetCollection, appraisalId, finalPayload);

    // Sincronizar ficha ALD espejo si cambia el estado vendido <-> comprado
    try {
      const plateVal = existingData.plate;
      const vinVal = existingData.vin;
      const aldCol = targetCollection;
      if (allowedPatch.status === 'vendido' && existingData.status !== 'vendido' && (plateVal || vinVal)) {
        const soldDate = allowedPatch.sold_date || new Date().toISOString().split('T')[0];
        const queries: Promise<{ docs: any[] }>[] = [];
        if (plateVal) queries.push(safeGetDocs(aldCol, [{ field: 'car_type', op: '==', value: 'ALD' }, { field: 'plate', op: '==', value: plateVal }]));
        if (vinVal) queries.push(safeGetDocs(aldCol, [{ field: 'car_type', op: '==', value: 'ALD' }, { field: 'vin', op: '==', value: vinVal }]));
        const snaps = await Promise.all(queries);
        const syncedIds = new Set<string>();
        for (const snap of snaps) {
          for (const d of snap.docs) {
            if (d.id === appraisalId || syncedIds.has(d.id)) continue;
            const dData = d.data();
            if (dData?.status === 'vendido') continue;
            syncedIds.add(d.id);
            await safeUpdateDoc(aldCol, d.id, conHistorico(dData, {
              status: 'vendido',
              sold_date: soldDate,
              updated_at: new Date(),
            }, { id: uid, nombre: actorName }));
          }
        }
      } else if (existingData.status === 'vendido' && allowedPatch.status === 'comprado' && (plateVal || vinVal)) {
        const queries: Promise<{ docs: any[] }>[] = [];
        if (plateVal) queries.push(safeGetDocs(aldCol, [{ field: 'car_type', op: '==', value: 'ALD' }, { field: 'plate', op: '==', value: plateVal }]));
        if (vinVal) queries.push(safeGetDocs(aldCol, [{ field: 'car_type', op: '==', value: 'ALD' }, { field: 'vin', op: '==', value: vinVal }]));
        const snaps = await Promise.all(queries);
        const syncedIds = new Set<string>();
        for (const snap of snaps) {
          for (const d of snap.docs) {
            if (d.id === appraisalId || syncedIds.has(d.id)) continue;
            const dData = d.data();
            if (dData?.status !== 'vendido') continue;
            syncedIds.add(d.id);
            await safeUpdateDoc(aldCol, d.id, conHistorico(dData, {
              status: 'comprado',
              sold_date: null,
              fecha_venta: null,
              vendido: false,
              bought: true,
              comprado: true,
              updated_at: new Date(),
            }, { id: uid, nombre: actorName }));
          }
        }
      }
    } catch (syncErr) {
      console.warn(`[PATCH stock-commercial/${appraisalId}] Error syncing ALD counterpart:`, syncErr);
    }

    return res.json({
      ok: true,
      id: appraisalId,
      collection: targetCollection,
      updatedFields: Object.keys(allowedPatch),
      appraisal: serializeFirestoreValue({ ...existingData, ...finalPayload, id: appraisalId, _collection: targetCollection }),
    });
  } catch (err: any) {
    console.error(`[PATCH stock-commercial/${appraisalId}] Error:`, err);
    return res.status(500).json({ error: err?.message || "Error al actualizar los datos comerciales del vehículo" });
  }
};

app.patch("/api/appraisals/:id/stock-commercial", handleStockCommercialPatch);
app.patch("/api/vehicles/:id/commercial", handleStockCommercialPatch);

// ---------- Health + Monitorización de Errores y Alertas ----------
function computeAppVersion(): string {
  const rev = (process.env.K_REVISION || '').trim();
  const distIndexPath = path.join(process.cwd(), 'dist', 'index.html');
  let bundleHash = '';
  try {
    if (fs.existsSync(distIndexPath)) {
      const raw = fs.readFileSync(distIndexPath, 'utf-8');
      bundleHash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
    }
  } catch {
    // Ignore fs errors in dev/test
  }
  if (rev && bundleHash) return `${rev}:${bundleHash}`;
  if (rev) return rev;
  if (bundleHash && process.env.NODE_ENV === 'production') return bundleHash;
  return 'dev';
}

const APP_VERSION = computeAppVersion();

registerMonitoringRoutes(app, {
  requireAdmin,
  safeGetDoc,
  runWithReqAuth,
  errorMonitor,
  firestoreDatabaseId: FIRESTORE_DB_ID,
  stockPhotosPrefix: STOCK_PHOTOS_PREFIX,
  appVersion: APP_VERSION,
});

// ---------- Seguros, Financiación, Renting, CARFAX y CRM ----------
const requireRolePermission = (key: 'view_seguros' | 'manage_seguros' | 'view_financiacion' | 'manage_financiacion' | 'view_renting' | 'view_carfax' | 'view_crm', deniedMsg?: string) =>
  async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const uid = (req as any).user?.uid;
    if (!uid) return res.status(401).json({ error: "No autorizado" });
    try {
      const [userDoc, permDoc] = await Promise.all([
        safeGetDoc('users', uid, req),
        safeGetDoc('settings', 'role_permissions', req),
      ]);
      const role = userDoc.exists ? userDoc.data()?.role : undefined;
      if (!hasPermission(permDoc.exists ? permDoc.data() : null, role, key)) {
        const defaultMsg = key.endsWith("financiacion")
          ? "Permisos insuficientes para Financiación"
          : key === "view_renting"
          ? "Permisos insuficientes para Renting"
          : key === "view_carfax"
          ? "Permisos insuficientes para CARFAX"
          : key === "view_crm"
          ? "Permisos insuficientes para CRM"
          : "Permisos insuficientes para Seguros";
        return res.status(403).json({ error: deniedMsg || defaultMsg });
      }
      next();
    } catch (err) {
      console.error(`[Permission:${key}] Error checking permission:`, err);
      res.status(500).json({ error: "Error interno al verificar permisos" });
    }
  };

const requireSegurosPermission = (key: 'view_seguros' | 'manage_seguros' | 'view_financiacion' | 'manage_financiacion' | 'view_renting') =>
  requireRolePermission(key);

const verCarfax = requireRolePermission('view_carfax');
const verCrm = requireRolePermission('view_crm');

// Ejecuta fn con Admin SDK y, si Admin SDK no tiene permiso, la repite con el token del usuario
// (donde se aplican las reglas de Firestore). Los errores de negocio se devuelven con su estado.
const crearHandlerDb = (etiqueta: string, esErrorNegocio: (err: any) => boolean, mensaje500: string) =>
  (fn: (db: any, req: express.Request) => Promise<any>) =>
  async (req: express.Request, res: express.Response) => {
    try {
      let resultado;
      let adminDeniedErr: any = null;
      if (firestoreStore.getUseAdminSdk()) {
        try {
          resultado = await fn(getFirestoreDb(), req);
        } catch (err: any) {
          if (!esPermisoDenegado(err)) throw err;
          // Sin permisos no se ha escrito nada, así que se puede repetir en esta petición con el token del usuario.
          adminDeniedErr = err;
          console.warn(`[${etiqueta}] Admin SDK PERMISSION_DENIED / auth error. Using per-request fallback.`, err?.message || err);
        }
      }
      if (resultado === undefined) {
        const restDb = !hasFallbackClientCredentials() && (req as any).idToken
          ? adaptarDbRest({ projectId: fbProjectId, databaseId: FIRESTORE_DB_ID, idToken: (req as any).idToken, apiKey: fbApiKey || undefined })
          : null;
        if (!restDb && !hasFallbackClientCredentials() && adminDeniedErr) {
          throw adminDeniedErr;
        }
        resultado = await fn(restDb || adaptarDbCliente(await getClientDb()), req);
      }
      res.json(resultado);
    } catch (err: any) {
      if (esErrorNegocio(err)) return res.status(err.status).json({ error: err.message, ...(err.codigo ? { codigo: err.codigo } : {}) });
      console.error(`[${etiqueta}] ${req.method} ${req.originalUrl}:`, err);
      res.status(500).json({ error: mensaje500 });
    }
  };

const segurosHandler = crearHandlerDb(
  'Seguros',
  (err) => err instanceof seguros.SegurosError || err instanceof financiacion.FinanciacionError,
  'Error interno en Seguros',
);

const uidDe = (req: express.Request) => (req as any).user?.uid || '';
const verSeguros = requireSegurosPermission('view_seguros');
const gestionarSeguros = requireSegurosPermission('manage_seguros');

// ---------- Ofertas de renting (coches de otra empresa que publicamos; colección propia) ----------
// Consultar exige "Ver pestaña Renting". Se cargan junto con la sincronización de renting (ver
// replaceRentingVehiclesWithCsvRows) y su estado queda en settings/renting_ofertas_estado.
const verRenting = requireSegurosPermission('view_renting');

const almacenRenting: AlmacenRenting = {
  listar: async () => (await safeGetDocs(COLECCION_RENTING)).docs.map((d: any) => ({ id: d.id, ...d.data() })),
  guardar: async (id, datos) => { await safeSetDoc(COLECCION_RENTING, id, datos, { merge: true }); },
};

app.get("/api/renting/ofertas", verRenting, async (req, res) => {
  try {
    const todas = await runWithReqAuth(req, async () => {
      const snap = await safeGetDocs(COLECCION_RENTING, undefined, req);
      return snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
    });
    const estado = await runWithReqAuth(req, () => safeGetDoc('settings', 'renting_ofertas_estado', req));
    res.json({ ofertas: ofertasActivas(todas), retiradas: todas.filter((o) => o.estado === 'retirado').length, estado: estado.exists ? estado.data() : null });
  } catch (err: any) {
    console.error("[GET /api/renting/ofertas]", err);
    res.status(500).json({ error: "Error al cargar las ofertas de renting" });
  }
});

// ---------- Pólizas de seguros y financiación ----------
const verFinanciacion = requireSegurosPermission('view_financiacion');
const gestionarFinanciacion = requireSegurosPermission('manage_financiacion');

registerSegurosFinanciacionRoutes(app, {
  verSeguros,
  gestionarSeguros,
  verFinanciacion,
  gestionarFinanciacion,
  segurosHandler,
  uidDe,
});

// ---------- Logística (órdenes de transporte) ----------
const baseLogisticaHandler = crearHandlerDb('Logística', (err) => err instanceof ErrorLogistica, 'Error interno en Logística');
registerLogisticaRoutes(app, {
  ...crearMiddlewaresLogistica((coleccion, id, req) => safeGetDoc(coleccion, id, req)),
  logisticaHandler: (fn) => baseLogisticaHandler(async (db, req) => {
    const result = await fn(db, req);
    if (req.method !== 'GET' && /\/(recibir|reabrir)\b/.test(req.path || req.originalUrl || '')) {
      invalidateVehiclesCache();
    }
    return result;
  }),
});

// ---------- Recepción del coche ----------
app.post("/api/vehiculos/:id/recepcion", async (req, res) => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });
  try {
    await runWithReqAuth(req, async () => {
      const [userDoc, vehicleDoc] = await Promise.all([
        safeGetDoc("users", uid, req),
        safeGetDoc(COLLECTION_VEHICLES, req.params.id, req).catch(() => ({ exists: false, data: () => null })),
      ]);
      if (!userDoc.exists) return res.status(403).json({ error: "Usuario no encontrado" });
      let targetCol: 'vehicles' | 'appraisals' = COLLECTION_VEHICLES;
      let cocheDoc: any = vehicleDoc;
      if (!cocheDoc.exists) {
        const legacyDoc = await safeGetDoc(COLLECTION_APPRAISALS, req.params.id, req);
        if (legacyDoc.exists) {
          cocheDoc = legacyDoc;
          targetCol = COLLECTION_APPRAISALS;
        }
      }
      if (!cocheDoc.exists) return res.status(404).json({ error: "El coche no existe" });
      const usuario = userDoc.data();
      const cambios = prepararRecepcion(cocheDoc.data(), req.body, { id: uid, nombre: usuario?.username || usuario?.email || uid, role: usuario?.role });
      await safeUpdateDoc(targetCol, req.params.id, { ...cambios, updated_at: new Date() }, req);
      res.json(cambios);
    });
  } catch (err: any) {
    if (err instanceof ErrorRecepcion) return res.status(err.status).json({ error: err.message });
    console.error("[Recepción] Error guardando la recepción:", err);
    res.status(500).json({ error: "No se ha podido guardar la recepción" });
  }
});

// Debug Endpoints - Only available in non-production environments
if (process.env.NODE_ENV !== "production") {
  app.get("/api/test-gemini", async (req, res) => {
    try {
      const response = await ai.models.generateContent({
        model: PRIMARY_TEXT_MODEL,
        contents: [{ role: "user", parts: [{ text: "Hola, ¿funcionas?" }] }],
      });
      res.json({ success: true, text: response.text });
    } catch (error: any) {
      console.error("Test API error:", error);
      res.status(500).json({ error: error?.message || "Error al probar la API" });
    }
  });

  app.get("/api/debug-env-and-vertex", async (req, res) => {
    try {
      // Collect non-sensitive configuration details
      const debugInfo: any = {
        aiConfiguration: process.env.VERTEX_PROJECT_ID
          ? "Vertex AI (VERTEX_PROJECT_ID)"
          : process.env.GEMINI_API_KEY
            ? "API Key"
            : (process.env.GOOGLE_CLOUD_PROJECT ? "Vertex AI (Projects)" : "None"),
        gcpProject: process.env.GOOGLE_CLOUD_PROJECT || null,
        gcpLocation: process.env.GOOGLE_CLOUD_LOCATION || null,
        hasGeminiApiKey: !!process.env.GEMINI_API_KEY,
        hasFirebaseStorageBucket: !!process.env.FIREBASE_STORAGE_BUCKET,
        bucketName: bucketName,
        envVars: {
          GOOGLE_CLOUD_PROJECT: process.env.GOOGLE_CLOUD_PROJECT ? "SET" : "NOT SET",
          GOOGLE_CLOUD_LOCATION: process.env.GOOGLE_CLOUD_LOCATION ? "SET" : "NOT SET",
          GEMINI_API_KEY: process.env.GEMINI_API_KEY ? "SET" : "NOT SET",
        }
      };

      // Test a basic text call to Gemini 3.5 Flash
      try {
        const textTest = await ai.models.generateContent({
          model: PRIMARY_TEXT_MODEL,
          contents: [{ role: "user", parts: [{ text: "Hola" }] }],
        });
        debugInfo.textModelSuccess = true;
        debugInfo.textModelResponse = textTest.text;
      } catch (textError: any) {
        debugInfo.textModelSuccess = false;
        debugInfo.textModelError = {
          message: textError?.message,
          status: textError?.status,
          code: textError?.code,
          errorDetails: JSON.stringify(textError)
        };
      }

      // Test the image layout model
      try {
        // 1x1 base64 transparent gif as a minimal test photo
        const testImageBase64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
        const imageTest = await ai.models.generateContent({
          model: PRIMARY_TEXT_MODEL,
          contents: [{
            role: "user",
            parts: [
              {
                inlineData: {
                  data: testImageBase64,
                  mimeType: "image/gif"
                }
              },
              { text: "Generate a new image where the object is on a table" }
            ]
          }],
          config: {
            imageConfig: {
              aspectRatio: "1:1"
            }
          }
        });
        debugInfo.imageModelSuccess = true;
        debugInfo.imageModelResponse = "Received data";
      } catch (imageError: any) {
        debugInfo.imageModelSuccess = false;
        debugInfo.imageModelError = {
          message: imageError?.message,
          status: imageError?.status,
          code: imageError?.code,
          errorDetails: JSON.stringify(imageError),
          rawString: String(imageError)
        };
      }

      res.json(debugInfo);
    } catch (err: any) {
      res.status(500).json({ status: "error", message: err?.message, stack: err?.stack });
    }
  });
}

// Re-export getImageBase64 for tests & external callers
export { getImageBase64 };

function parseAndFormatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const cleaned = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }
  const dmyMatch = cleaned.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }
  const ymdSlashMatch = cleaned.match(/^(\d{4})[\/\.-](\d{1,2})[\/\.-](\d{1,2})$/);
  if (ymdSlashMatch) {
    const year = ymdSlashMatch[1];
    const month = ymdSlashMatch[2].padStart(2, '0');
    const day = ymdSlashMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return cleaned;
}

function cleanPlate(plateStr: string | null | undefined): string {
  if (!plateStr) return "";
  return plateStr.replace(/[\s\.-]/g, '').toUpperCase();
}

function cleanVin(vinStr: string | null | undefined): string {
  if (!vinStr) return "";
  return vinStr.replace(/\s/g, '').toUpperCase();
}

registerMediaRoutes(app, {
  bucket,
  safeGetDoc,
  saveFileWithFallback,
});

// ==================== ENDPOINTS DE FOTOS DE STOCK (GCS) ====================
registerStockPhotosRoutes(app, {
  bucket,
  ai,
  requireAdmin,
  requireStockPackAiAccess,
  requireAdminOrStockAiUpload,
  runWithReqAuth,
  safeGetDocs,
  safeSetDoc,
  safeUpdateDoc,
});

registerGeminiAiRoutes(app, {
  ai,
  bucket,
  safeGetDoc,
  safeGetDocs,
  getImageBase64,
  saveFileWithFallback,
  cleanPlate,
  cleanVin,
  parseAndFormatDate,
});

const usersHandlers = registerUsersRoutes(app, {
  getUseAdminSdk: () => firestoreStore.getUseAdminSdk(),
  requireAdmin,
  requireAdminOrInvitePermission,
  runWithReqAuth,
  safeGetDoc,
  safeGetDocs,
  safeSetDoc,
});
export const createOrUpdateAuthUser = usersHandlers.createOrUpdateAuthUser;
export const processUserInvitations = usersHandlers.processUserInvitations;

// --- ALD & Renting Sync Logic ---
const cronTasks: Record<string, cron.ScheduledTask> = {};
export function getCronTasks() {
  return cronTasks;
}
const serverBootTime = Date.now();
function isBootGracePeriod(): boolean {
  // If server started less than 2 minutes ago, ignore cron triggers to prevent boot-time syncs
  return Date.now() - serverBootTime < 120000;
}

const aldSyncHandlers = registerAldSyncRoutes(app, {
  requireAdmin,
  cronTasks,
  isBootGracePeriod,
  getUseAdminSdk: () => firestoreStore.getUseAdminSdk(),
  getRequestRestClient,
  getClientDb,
  getClientAuthInstance,
  requestAuthStorage,
  runWithReqAuth,
  runBulkWrite,
  safeGetDoc,
  safeGetDocs,
  safeSetDoc,
  safeAddDoc,
  safeUpdateDoc,
  safeDeleteDoc,
});
const { initializeAldSync, purgeSoldAyvensVehicles } = aldSyncHandlers;
export const updateAldSchedules = aldSyncHandlers.updateAldSchedules;

const portalBackfillJobs = createPortalBackfillJobs({
  getUseAdminSdk: () => firestoreStore.getUseAdminSdk(),
  esPermisoDenegado,
  signInFallbackAdmin,
});

export const backfillReservedPortalStatusForDb = portalBackfillJobs.backfillReservedPortalStatusForDb;
export const backfillReservedPortalStatus = portalBackfillJobs.backfillReservedPortalStatus;
export const backfillSoldVehiclesPortalStatusForDb = portalBackfillJobs.backfillSoldVehiclesPortalStatusForDb;
export const backfillSoldVehiclesPortalStatus = portalBackfillJobs.backfillSoldVehiclesPortalStatus;

const rentingSyncHandlers = registerRentingSyncRoutes(app, {
  requireAdmin,
  verRenting,
  cronTasks,
  port: PORT,
  internalCronSecret: INTERNAL_CRON_SECRET,
  almacenRenting,
  isBootGracePeriod,
  getUseAdminSdk: () => firestoreStore.getUseAdminSdk(),
  getRequestRestClient,
  getClientDb,
  getClientAuthInstance,
  requestAuthStorage,
  runWithReqAuth,
  safeGetDoc,
  safeGetDocs,
  safeSetDoc,
  safeAddDoc,
  safeUpdateDoc,
  safeDeleteDoc,
});
const { initializeRentingSync } = rentingSyncHandlers;
export const updateRentingSchedules = rentingSyncHandlers.updateRentingSchedules;

const adminJobsHandlers = registerAdminJobsRoutes(app, {
  ai,
  firestoreDbId: FIRESTORE_DB_ID,
  requireAdmin,
  runWithReqAuth,
  runBulkWrite,
  safeGetDoc,
  safeGetDocs,
  safeUpdateDoc,
  backfillReservedPortalStatus,
  backfillSoldVehiclesPortalStatus,
});
const {
  checkAndSendAppraisalReminders,
  convertirTextosVehiculoAMayusculas,
  backfillMissingTrimLevels,
  migrateAldPhotos,
} = adminJobsHandlers;

registerXmlExportRoutes(app, {
  safeGetDoc,
  safeGetDocs,
  almacenRenting,
});

registerWalcuRoutes(app, {
  verCrm,
  safeGetDoc,
  safeGetDocs,
  safeAddDoc,
  safeUpdateDoc,
});

registerEmailAuthRoutes(app, {
  requireAdmin,
  requireStaff,
  safeGetDoc,
  safeGetDocs,
});

registerCarfaxRoutes(app, {
  ai,
  bucket,
  verCarfax,
  runWithReqAuth,
  safeGetDoc,
  safeGetDocs,
  safeAddDoc,
  safeSetDoc,
  safeUpdateDoc,
  safeDeleteDoc,
  saveFileWithFallback,
});

const requireJatoAccess = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const uid = (req as any).user?.uid;
  if (!uid) return res.status(401).json({ error: "No autorizado" });
  try {
    const [userDoc, permDoc] = await Promise.all([
      safeGetDoc('users', uid, req),
      safeGetDoc('settings', 'role_permissions', req),
    ]);
    const role = userDoc.exists ? userDoc.data()?.role : undefined;
    if (!role || role === 'invitado') {
      return res.status(403).json({ error: "Permisos insuficientes para consultar JATO" });
    }
    const perms = permDoc.exists ? permDoc.data() : null;
    const allowed =
      role === 'admin' ||
      hasPermission(perms, role, 'create_appraisals') ||
      hasPermission(perms, role, 'create_demo') ||
      hasPermission(perms, role, 'create_compra_externa') ||
      hasPermission(perms, role, 'edit_all_fields') ||
      hasPermission(perms, role, 'edit_logistics');
    if (!allowed) {
      return res.status(403).json({ error: "Permisos insuficientes para consultar JATO" });
    }
    return next();
  } catch (err: any) {
    console.error("[JATO Auth] Error checking permission:", err?.message || err);
    return res.status(500).json({ error: "Error interno al verificar permisos" });
  }
};

registerJatoRoutes(app, {
  requireJatoAccess,
});

registerAlertsRoutes({
  app,
  requireAdmin,
  requireStaff,
  safeGetDoc,
  safeGetDocs,
  safeSetDoc,
  safeUpdateDoc,
  runWithReqAuth,
});

app.all("/api/*", (req, res) => {
  console.warn(`[API] 404 - Unmatched API route: ${req.method} ${req.originalUrl}`);
  res.status(404).json({ error: `Ruta de API no encontrada: ${req.method} ${req.originalUrl}` });
});

// Final error handler for API
app.use("/api", (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error("[API] Unhandled Error:", err);
  res.status(err.status || 500).json({ 
    error: "Error interno del servidor",
    message: err.message 
  });
});

async function startServer() {
  // Pre-warm and verify all showroom background assets on startup
  const bgTypes = ['default', 'toyota', 'lexus_cero', 'lexus_eco'];
  for (const bgType of bgTypes) {
    getOrGenerateShowroomImageBuffer(bgType)
      .then(({ buffer }) => console.log(`[BOOT] Verified showroom background '${bgType}' (${buffer.length} bytes)`))
      .catch((err) => console.error(`[BOOT] Failed to verify background '${bgType}':`, err));
  }

  // Migraciones ligeras de arranque: escalonadas y secuenciales tras 20s para no competir
  // con las primeras peticiones de usuario en un cold start, y siempre acotadas a FIRESTORE_DB_ID.
  if (process.env.DISABLE_STARTUP_MIGRATIONS !== 'true') {
    const startupBackfillDbs = [FIRESTORE_DB_ID];
    const startupTimer = setTimeout(() => {
      void (async () => {
        try {
          await migrateAldPhotos();
        } catch (err) {
          console.error('[Migration] migrateAldPhotos failed:', err);
        }
        try {
          await convertirTextosVehiculoAMayusculas();
        } catch (err) {
          console.error('[Migration] Conversión de textos a mayúsculas failed:', err);
        }
        try {
          await backfillMissingTrimLevels();
        } catch (err) {
          console.error('[Migration] Backfill of missing trim levels failed:', err);
        }
        try {
          await backfillReservedPortalStatus(startupBackfillDbs);
        } catch (err) {
          console.error('[Migration] Backfill of reserved portal status failed:', err);
        }
        try {
          await backfillSoldVehiclesPortalStatus(startupBackfillDbs);
        } catch (err) {
          console.error('[Migration] Backfill of sold vehicles portal status failed:', err);
        }
      })();
    }, 20_000);
    if (typeof startupTimer.unref === 'function') startupTimer.unref();
  }

  if (process.env.DISABLE_BACKGROUND_CRONS === 'true') {
    console.log('[CRON] Background cron schedules disabled via DISABLE_BACKGROUND_CRONS=true.');
  } else {
    // Initialize ALD sync schedules
    initializeAldSync();

    // Initialize Renting sync schedules
    initializeRentingSync();

    // Initialize appraisal reminder schedules (run at minute 0 of every hour)
    cron.schedule("0 * * * *", () => {
      if (isBootGracePeriod()) {
        console.log("[CRON] Skipped appraisal reminders during server startup grace period.");
        return;
      }
      console.log("[CRON] Running scheduled appraisal reminder checks...");
      checkAndSendAppraisalReminders().catch(err => {
        console.error("[CRON] Scheduled appraisal reminder check failed:", err);
        void errorMonitor.recordError({
          severity: 'error',
          source: 'cron',
          category: 'appraisal_reminders_cron',
          message: err?.message || String(err),
          stack: err?.stack,
          route: 'cron:appraisal_reminders',
        }).catch(() => {});
      });
    });
  }

  // Captura global de errores no controlados en rutas Express
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(`[EXPRESS ERROR] ${req.method} ${req.originalUrl}:`, err);
    if (process.env.NODE_ENV !== 'test' || process.env.TEST_ERROR_MONITOR_MIDDLEWARE === 'true') {
      void errorMonitor.recordError({
        severity: 'critical',
        source: 'server',
        category: 'unhandled_express_error',
        message: err?.message || String(err),
        stack: err?.stack,
        route: `${req.method} ${req.originalUrl}`,
        http_status: 500,
        user_id: (req as any).user?.uid,
        user_email: (req as any).user?.email,
      }).catch(() => {});
    }
    if (!res.headersSent) {
      res.status(500).json({ error: "Error interno del servidor" });
    }
  });

  // Vite middleware or Static files
  if (process.env.NODE_ENV !== "test") {
    process.on('unhandledRejection', (reason: any) => {
      console.error('[PROCESS] unhandledRejection:', reason);
      void errorMonitor.recordError({
        severity: 'critical',
        source: 'server',
        category: 'process_unhandled_rejection',
        message: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
      }).catch(() => {});
    });

    process.on('uncaughtExceptionMonitor', (err: Error) => {
      console.error('[PROCESS] uncaughtException:', err);
      void errorMonitor.recordError({
        severity: 'critical',
        source: 'server',
        category: 'process_uncaught_exception',
        message: err?.message || String(err),
        stack: err?.stack,
      }).catch(() => {});
    });

    if (process.env.NODE_ENV !== "production") {
      console.log("Starting Vite in middleware mode...");
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
      app.use('*', async (req, res, next) => {
        const url = req.originalUrl;
        try {
          let template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
        } catch (e) {
          vite.ssrFixStacktrace(e as Error);
          next(e);
        }
      });
    } else {
      const distPath = path.join(process.cwd(), "dist");
      const indexHtmlPath = path.join(distPath, "index.html");
      const runtimeConfigScript = `<script>window.__BAFER_RUNTIME_CONFIG__=${JSON.stringify({
        firestoreDatabaseId: FIRESTORE_DB_ID,
        stockPhotosPrefix: STOCK_PHOTOS_PREFIX,
        appVersion: APP_VERSION,
        correoDesactivado: correoDesactivado(),
      })};</script>`;
      const cachedIndexHtml = fs.existsSync(indexHtmlPath)
        ? fs.readFileSync(indexHtmlPath, "utf-8").replace("</head>", `${runtimeConfigScript}</head>`)
        : null;

      app.use(express.static(distPath, { index: false }));
      app.get("*", (_req, res) => {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        if (cachedIndexHtml) {
          return res.status(200).type("html").send(cachedIndexHtml);
        }
        return res.sendFile(indexHtmlPath);
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

export { app };
if (process.env.NODE_ENV !== "test") {
  startServer();
}


