import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { resolveClientFirestoreDatabaseId } from '../config/appConfig';

export const fbConfig = firebaseConfig;
const app = (typeof getApps === 'function' && getApps().length > 0) ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Dynamically determine the database ID (baffer-test in dev/preview, baffer-main in prod)
function checkIsDevClient(): boolean {
  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) return true;
  if (typeof window === 'undefined') return false;
  try {
    const hn = window.location.hostname || '';
    const href = window.location.href || '';
    if (
      hn === 'localhost' ||
      hn === '127.0.0.1' ||
      hn.includes('-dev-') ||
      hn.includes('-pre-') ||
      hn.includes('-test') ||
      hn.startsWith('bafer-test')
    ) {
      return true;
    }
    if (href.startsWith('https://aistudio.google.com/')) return true;
    if (typeof document !== 'undefined' && document.referrer && document.referrer.startsWith('https://aistudio.google.com/')) return true;
    if (window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0) {
      for (let i = 0; i < window.location.ancestorOrigins.length; i++) {
        if (window.location.ancestorOrigins[i]?.startsWith('https://aistudio.google.com/')) return true;
      }
    }
  } catch (e) {
    console.error("Error checking dev client:", e);
  }
  return false;
}

const runtimeFirestoreDatabaseId =
  typeof window !== 'undefined'
    ? (window as any).__BAFER_RUNTIME_CONFIG__?.firestoreDatabaseId
    : undefined;

export const databaseId = resolveClientFirestoreDatabaseId({
  runtimeDatabaseId: runtimeFirestoreDatabaseId,
  viteDatabaseId: typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_FIRESTORE_DATABASE_ID : undefined,
  isDevClient: checkIsDevClient(),
  configDatabaseId: (firebaseConfig as any).firestoreDatabaseId,
});

export const db = getFirestore(app, databaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));

  const isPermissionError =
    errMsg.includes('permission-denied') ||
    errMsg.includes('PERMISSION_DENIED') ||
    errMsg.includes('Missing or insufficient permissions');

  void import('../services/errorReportingService')
    .then(({ reportClientError }) =>
      reportClientError({
        severity: isPermissionError ? 'critical' : 'error',
        source: 'firestore',
        category: isPermissionError ? 'firestore_permission' : 'firestore_error',
        message: errMsg,
        stack: error instanceof Error ? error.stack : undefined,
        route: `firestore:${operationType}:${path || 'unknown'}`,
        context: {
          operationType,
          path,
          databaseId,
          authEmail: auth.currentUser?.email || null,
        },
      })
    )
    .catch(() => {});

  throw new Error(JSON.stringify(errInfo));
}
