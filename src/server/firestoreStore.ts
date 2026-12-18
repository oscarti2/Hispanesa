import fs from 'fs';
import path from 'path';
import type express from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp as initClientApp } from 'firebase/app';
import { getAuth as getClientAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import {
  getFirestore as getClientFirestore,
  doc as clientDoc,
  setDoc as clientSetDoc,
  updateDoc as clientUpdateDoc,
  addDoc as clientAddDoc,
  deleteDoc as clientDeleteDoc,
  collection as clientCollection,
  getDoc as clientGetDoc,
  getDocs as clientGetDocs,
  query as clientQuery,
  where as clientWhere,
  serverTimestamp as clientServerTimestamp,
} from 'firebase/firestore';
import { createFirestoreRestClient } from './firestoreRestAdapter.js';
import { normalizarTextosVehiculo } from '../lib/textoVehiculo.js';

export interface FirestoreStoreConfig {
  fbProjectId: string;
  firestoreDbId: string;
  fbApiKey: string;
  initialUseAdminSdk?: boolean;
  onWrite?: (collectionName: string, docId?: string, meta?: { bulk?: boolean }) => void;
  /** Timeout for single-document reads and client-fallback init (default 15_000 ms). */
  readTimeoutMs?: number;
  /** Timeout for collection scans / safeGetDocs (default 25_000 ms). */
  listTimeoutMs?: number;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error(`Timeout (${timeoutMs} ms) en ${label}`);
      err.code = 'DEADLINE_EXCEEDED';
      err.status = 504;
      reject(err);
    }, timeoutMs);
  });
  // Evita unhandledRejection si la promesa original rechaza después de que ya saltó el timeout
  promise.catch(() => {});
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function createFirestoreStore(config: FirestoreStoreConfig) {
  let useAdminSdk = config.initialUseAdminSdk ?? true;
  const readTimeoutMs =
    typeof config.readTimeoutMs === 'number' && config.readTimeoutMs > 0
      ? config.readTimeoutMs
      : 15_000;
  const listTimeoutMs =
    typeof config.listTimeoutMs === 'number' && config.listTimeoutMs > 0
      ? config.listTimeoutMs
      : 25_000;

  let bulkWriteDepth = 0;
  const pendingWriteInvalidations = new Set<string>();

  function notifyWrite(collectionName: string, docId?: string) {
    if (bulkWriteDepth > 0) {
      pendingWriteInvalidations.add(collectionName);
      return;
    }
    config.onWrite?.(collectionName, docId, { bulk: false });
  }

  async function runBulkWrite<T>(fn: () => Promise<T>): Promise<T> {
    bulkWriteDepth += 1;
    try {
      return await fn();
    } finally {
      bulkWriteDepth = Math.max(0, bulkWriteDepth - 1);
      if (bulkWriteDepth === 0 && pendingWriteInvalidations.size > 0) {
        const cols = Array.from(pendingWriteInvalidations);
        pendingWriteInvalidations.clear();
        for (const col of cols) {
          config.onWrite?.(col, undefined, { bulk: true });
        }
      }
    }
  }

const configuredRestDbs = new WeakSet<object>();

function getFirestoreDb() {
  const app = admin.apps.length ? admin.app() : admin.initializeApp();
  const db = getFirestore(app, config.firestoreDbId);
  if (db && typeof db === 'object' && !configuredRestDbs.has(db)) {
    configuredRestDbs.add(db);
    if (typeof (db as any).settings === 'function') {
      try {
        // Evita el cuelgue de ~14 min (504/300s) de canales gRPC HTTP/2 semi-abiertos en Cloud Run con cpu-throttling=true
        (db as any).settings({ preferRest: true });
      } catch {
        // Si la instancia ya fue inicializada previamente en este proceso, continuar sin error
      }
    }
  }
  return db;
}

let clientDbInstance: any = null;
let clientAuthInstance: any = null;
let clientDbPromise: Promise<any> | null = null;
const requestAuthStorage = new AsyncLocalStorage<{ idToken: string; uid?: string }>();


function getRequestRestClient(reqOverride?: any) {
  const ctx = requestAuthStorage.getStore();
  const idToken = ctx?.idToken || reqOverride?.idToken;
  if (!idToken) return null;
  return createFirestoreRestClient({
    projectId: config.fbProjectId,
    databaseId: config.firestoreDbId,
    idToken,
    apiKey: config.fbApiKey || undefined,
    requestTimeoutMs: readTimeoutMs,
    maxScanTimeoutMs: listTimeoutMs,
  });
}

function runWithReqAuth<T>(req: express.Request, fn: () => Promise<T>): Promise<T> {
  const idToken = (req as any)?.idToken;
  const uid = (req as any)?.user?.uid;
  if (idToken && !requestAuthStorage.getStore()?.idToken) {
    return requestAuthStorage.run({ idToken, uid }, fn);
  }
  return fn();
}

function hasFallbackClientCredentials(): boolean {
  return Boolean(clientDbInstance || process.env.ADMIN_FALLBACK_PASSWORD);
}

async function signInFallbackAdmin(clientAuth: any, allowCreate = true) {
  const email = process.env.ADMIN_FALLBACK_EMAIL || 'admin@bafer.local';
  const password = process.env.ADMIN_FALLBACK_PASSWORD;
  if (!password) {
    throw new Error('ADMIN_FALLBACK_PASSWORD no está configurada en las variables de entorno.');
  }
  try {
    return {
      userCred: await signInWithEmailAndPassword(clientAuth, email, password),
      created: false,
      email,
    };
  } catch (authErr: any) {
    if (allowCreate && (authErr.code === 'auth/user-not-found' || authErr.code === 'auth/invalid-credential')) {
      console.log("[Fallback Auth] Admin user does not exist or has stale credentials, attempting to create on the fly...");
      return {
        userCred: await createUserWithEmailAndPassword(clientAuth, email, password),
        created: true,
        email,
      };
    }
    throw authErr;
  }
}

async function getClientDb() {
  if (clientDbInstance) return clientDbInstance;
  if (clientDbPromise) return clientDbPromise;

  clientDbPromise = withTimeout((async () => {
    try {
      const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(configPath)) {
        throw new Error("No firebase-applet-config.json found for client fallback");
      }
      const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const clientApp = initClientApp(fbConfig, "server-client-app-fallback");
      clientAuthInstance = getClientAuth(clientApp);
      const cDb = getClientFirestore(clientApp, config.firestoreDbId);

      console.log("[Fallback Auth] Authenticating server-client fallback...");
      const { userCred, created, email } = await signInFallbackAdmin(clientAuthInstance, true);
      console.log(`[Fallback Auth] Server-client fallback authenticated successfully! UID: ${userCred.user.uid}`);
      try {
        const userDocRef = clientDoc(cDb, 'users', userCred.user.uid);
        await clientSetDoc(userDocRef, {
          username: 'Administrador Bafer',
          email,
          role: 'admin',
          ...(created ? { created_at: clientServerTimestamp() } : {}),
          updated_at: clientServerTimestamp()
        }, { merge: true });
      } catch (uErr) {
        console.warn("[Fallback Auth] Could not ensure user doc:", uErr);
      }
      clientDbInstance = cDb;
      return cDb;
    } catch (err: any) {
      clientDbPromise = null;
      console.error("[Fallback Auth] Failed to initialize server-client fallback:", err.message);
      throw err;
    }
  })(), readTimeoutMs, 'getClientDb()').catch((err) => {
    clientDbPromise = null;
    throw err;
  });

  return clientDbPromise;
}

const esPermisoDenegado = (err: any) =>
  !!err && (
    err.code === 7 ||
    err.code === 'permission-denied' ||
    err.status === 403 ||
    (typeof err.message === 'string' && (
      err.message.includes("PERMISSION_DENIED") ||
      err.message.includes("permission-denied") ||
      err.message.includes("permissions") ||
      err.message.includes("unauthenticated") ||
      err.message.includes("default credentials")
    ))
  );

async function safeSetDoc(collectionName: string, docId: string, data: any, options: { merge?: boolean } = {}, reqOverride?: any) {
  if (collectionName === 'appraisals' || collectionName === 'vehicles') data = normalizarTextosVehiculo(data);
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      await adminDb.collection(collectionName).doc(docId).set(data, options);
      notifyWrite(collectionName, docId);
      console.log(`[Firestore Write] Admin setDoc succeeded for ${collectionName}/${docId}`);
      return;
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Write] Admin setDoc PERMISSION_DENIED / auth error for ${collectionName}/${docId}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      await rest.setDoc(collectionName, docId, data, options);
      notifyWrite(collectionName, docId);
      return;
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  const ref = clientDoc(cDb, collectionName, docId);
  const dataToSave = { ...data };
  if (dataToSave.created_at && dataToSave.created_at instanceof Date) {
    dataToSave.created_at = clientServerTimestamp();
  }
  if (dataToSave.updated_at && dataToSave.updated_at instanceof Date) {
    dataToSave.updated_at = clientServerTimestamp();
  }
  await clientSetDoc(ref, dataToSave, options);
  notifyWrite(collectionName, docId);
  console.log(`[Firestore Write] Client setDoc succeeded for ${collectionName}/${docId}`);
}

async function safeDeleteDoc(collectionName: string, docId: string, reqOverride?: any) {
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      await adminDb.collection(collectionName).doc(docId).delete();
      notifyWrite(collectionName, docId);
      console.log(`[Firestore Write] Admin deleteDoc succeeded for ${collectionName}/${docId}`);
      return;
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Write] Admin deleteDoc PERMISSION_DENIED / auth error for ${collectionName}/${docId}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      await rest.deleteDoc(collectionName, docId);
      notifyWrite(collectionName, docId);
      return;
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  const ref = clientDoc(cDb, collectionName, docId);
  await clientDeleteDoc(ref);
  notifyWrite(collectionName, docId);
  console.log(`[Firestore Write] Client deleteDoc succeeded for ${collectionName}/${docId}`);
}

async function safeAddDoc(collectionName: string, data: any, reqOverride?: any) {
  if (collectionName === 'appraisals' || collectionName === 'vehicles') data = normalizarTextosVehiculo(data);
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      const docRef = await adminDb.collection(collectionName).add(data);
      notifyWrite(collectionName, docRef.id);
      console.log(`[Firestore Write] Admin addDoc succeeded for ${collectionName}/${docRef.id}`);
      return docRef.id;
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Write] Admin addDoc PERMISSION_DENIED / auth error for ${collectionName}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      const newId = await rest.addDoc(collectionName, data);
      notifyWrite(collectionName, newId);
      return newId;
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  const colRef = clientCollection(cDb, collectionName);
  const dataToSave = { ...data };
  if (dataToSave.created_at && dataToSave.created_at instanceof Date) {
    dataToSave.created_at = clientServerTimestamp();
  }
  if (dataToSave.updated_at && dataToSave.updated_at instanceof Date) {
    dataToSave.updated_at = clientServerTimestamp();
  }
  const docRef = await clientAddDoc(colRef, dataToSave);
  notifyWrite(collectionName, docRef.id);
  console.log(`[Firestore Write] Client addDoc succeeded for ${collectionName}/${docRef.id}`);
  return docRef.id;
}

async function safeUpdateDoc(collectionName: string, docId: string, data: any, reqOverride?: any) {
  if (collectionName === 'appraisals' || collectionName === 'vehicles') data = normalizarTextosVehiculo(data);
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      await adminDb.collection(collectionName).doc(docId).update(data);
      notifyWrite(collectionName, docId);
      console.log(`[Firestore Write] Admin updateDoc succeeded for ${collectionName}/${docId}`);
      return;
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Write] Admin updateDoc PERMISSION_DENIED / auth error for ${collectionName}/${docId}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      await rest.updateDoc(collectionName, docId, data);
      notifyWrite(collectionName, docId);
      return;
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  const ref = clientDoc(cDb, collectionName, docId);
  const dataToSave = { ...data };
  if (dataToSave.updated_at && dataToSave.updated_at instanceof Date) {
    dataToSave.updated_at = clientServerTimestamp();
  }
  await clientUpdateDoc(ref, dataToSave);
  notifyWrite(collectionName, docId);
  console.log(`[Firestore Write] Client updateDoc succeeded for ${collectionName}/${docId}`);
}

async function safeGetDoc(collectionName: string, docId: string, reqOverride?: any) {
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      const docSnap = await withTimeout(
        adminDb.collection(collectionName).doc(docId).get(),
        readTimeoutMs,
        `admin.getDoc(${collectionName}/${docId})`
      );
      return {
        exists: docSnap.exists,
        id: docSnap.id,
        data: () => docSnap.data()
      };
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Read] Admin getDoc PERMISSION_DENIED / auth error for ${collectionName}/${docId}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      return await withTimeout(
        rest.getDoc(collectionName, docId),
        readTimeoutMs,
        `rest.getDoc(${collectionName}/${docId})`
      );
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  const ref = clientDoc(cDb, collectionName, docId);
  const docSnap = await withTimeout(
    clientGetDoc(ref),
    readTimeoutMs,
    `client.getDoc(${collectionName}/${docId})`
  );
  return {
    exists: docSnap.exists(),
    id: docSnap.id,
    data: () => docSnap.data()
  };
}

async function safeGetDocs(
  collectionName: string,
  whereFilters?: Array<{ field: string, op: any, value: any }>,
  reqOverride?: any,
  selectFields?: string[]
) {
  let adminErr: any = null;
  if (useAdminSdk) {
    try {
      const adminDb = getFirestoreDb();
      let queryRef: any = adminDb.collection(collectionName);
      if (whereFilters) {
        for (const filter of whereFilters) {
          queryRef = queryRef.where(filter.field, filter.op, filter.value);
        }
      }
      if (selectFields && selectFields.length > 0 && typeof queryRef.select === 'function') {
        queryRef = queryRef.select(...selectFields);
      }
      const snapshot: any = await withTimeout(
        queryRef.get(),
        listTimeoutMs,
        `admin.getDocs(${collectionName})`
      );
      return {
        docs: snapshot.docs.map((doc: any) => ({
          id: doc.id,
          data: () => doc.data()
        }))
      };
    } catch (err: any) {
      if (esPermisoDenegado(err)) {
        adminErr = err;
        console.warn(`[Firestore Read] Admin getDocs PERMISSION_DENIED / auth error for ${collectionName}. Using per-request fallback.`);
      } else {
        throw err;
      }
    }
  }

  if (!hasFallbackClientCredentials()) {
    const rest = getRequestRestClient(reqOverride);
    if (rest) {
      return await withTimeout(
        rest.getDocs(collectionName, whereFilters, selectFields),
        listTimeoutMs,
        `rest.getDocs(${collectionName})`
      );
    }
    if (adminErr) throw adminErr;
  }

  const cDb = await getClientDb();
  let queryRef: any = clientCollection(cDb, collectionName);
  if (whereFilters) {
    const clientFilters = whereFilters.map(f => clientWhere(f.field, f.op === 'in' ? 'in' : f.op === '==' ? '==' : f.op, f.value));
    queryRef = clientQuery(queryRef, ...clientFilters);
  }
  const snapshot: any = await withTimeout(
    clientGetDocs(queryRef),
    listTimeoutMs,
    `client.getDocs(${collectionName})`
  );
  return {
    docs: snapshot.docs.map((doc: any) => ({
      id: doc.id,
      data: () => doc.data()
    }))
  };
}

  return {
    getUseAdminSdk: () => useAdminSdk,
    disableAdminSdk: () => { useAdminSdk = false; },
    getClientAuthInstance: () => clientAuthInstance,
    getFirestoreDb,
    requestAuthStorage,
    getRequestRestClient,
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
  };
}
