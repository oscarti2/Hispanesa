import { collection, addDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  buildClientFingerprint,
  normalizeSeverity,
  normalizeSource,
  redactSensitiveText,
  sanitizeContext,
} from '../lib/errorMonitoringHelpers';

export type ClientErrorSeverity = 'critical' | 'error' | 'warning';
export type ClientErrorSource = 'client' | 'firestore' | 'auth';

export interface ClientErrorInput {
  severity?: ClientErrorSeverity;
  source?: ClientErrorSource;
  category: string;
  message: string;
  stack?: string;
  route?: string;
  http_status?: number;
  duration_ms?: number;
  user_role?: string;
  context?: Record<string, any>;
}

const CLIENT_THROTTLE_MS = 15_000;
const recentFingerprints = new Map<string, number>();
const pendingQueue: ClientErrorInput[] = [];
const MAX_QUEUE_SIZE = 10;
let globalHandlersInstalled = false;

function buildThrottleKey(input: ClientErrorInput): string {
  return `${input.source || 'client'}|${input.category}|${input.route || ''}|${input.message.slice(0, 120)}`;
}

function isThrottled(key: string): boolean {
  const now = Date.now();
  const prev = recentFingerprints.get(key);
  if (prev && now - prev < CLIENT_THROTTLE_MS) {
    return true;
  }
  recentFingerprints.set(key, now);
  if (recentFingerprints.size > 100) {
    for (const [k, ts] of recentFingerprints.entries()) {
      if (now - ts >= CLIENT_THROTTLE_MS) {
        recentFingerprints.delete(k);
      }
    }
  }
  return false;
}

function getCurrentRouteLabel(): string {
  if (typeof window === 'undefined') return 'unknown';
  try {
    return `${window.location.pathname}${window.location.search || ''}`;
  } catch {
    return 'unknown';
  }
}

async function writeClientErrorToFirestore(
  payload: ClientErrorInput,
  user: { uid: string; email?: string | null }
): Promise<void> {
  if (!db) return;
  const severity = normalizeSeverity(payload.severity);
  const source = normalizeSource(payload.source || 'client');
  const category = redactSensitiveText(payload.category || 'general', 80) || 'general';
  const message = redactSensitiveText(payload.message || 'Error sin descripción', 1200) || 'Error sin descripción';
  const route = redactSensitiveText(payload.route || getCurrentRouteLabel(), 300);
  const stack = payload.stack ? redactSensitiveText(payload.stack, 4000) : undefined;
  const sanitizedContext = sanitizeContext({
    ...(payload.context || {}),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    origin: typeof window !== 'undefined' ? window.location.origin : undefined,
  });
  const nowIso = new Date().toISOString();
  const fingerprint = buildClientFingerprint({
    source,
    category,
    route,
    http_status: payload.http_status,
    message,
  });

  const docData: Record<string, any> = {
    fingerprint,
    severity,
    source,
    category,
    message,
    environment: 'client',
    occurrences: 1,
    first_seen_at: nowIso,
    last_seen_at: nowIso,
    alert_count: 0,
    status: 'open',
    user_id: user.uid,
    ...(stack ? { stack } : {}),
    ...(route ? { route } : {}),
    ...(typeof payload.http_status === 'number' && Number.isInteger(payload.http_status)
      ? { http_status: payload.http_status }
      : {}),
    ...(typeof payload.duration_ms === 'number' && Number.isFinite(payload.duration_ms) && payload.duration_ms >= 0
      ? { duration_ms: payload.duration_ms }
      : {}),
    ...(user.email ? { user_email: String(user.email).slice(0, 200) } : {}),
    ...(payload.user_role ? { user_role: String(payload.user_role).slice(0, 64) } : {}),
    ...(sanitizedContext && typeof sanitizedContext === 'object' ? { context: sanitizedContext } : {}),
  };

  await addDoc(collection(db, 'system_errors'), docData);
}

async function sendToServer(payload: ClientErrorInput): Promise<void> {
  if (typeof fetch !== 'function') return;
  const user = auth?.currentUser;
  if (!user || typeof user.getIdToken !== 'function') {
    if (pendingQueue.length < MAX_QUEUE_SIZE) {
      pendingQueue.push(payload);
    }
    return;
  }

  let token: string | null = null;
  try {
    token = await user.getIdToken();
  } catch {
    token = null;
  }
  if (!token) {
    if (pendingQueue.length < MAX_QUEUE_SIZE) {
      pendingQueue.push(payload);
    }
    return;
  }

  const body = {
    severity: payload.severity || 'error',
    source: payload.source || 'client',
    category: payload.category,
    message: payload.message,
    stack: payload.stack,
    route: payload.route || getCurrentRouteLabel(),
    http_status: payload.http_status,
    duration_ms: payload.duration_ms,
    user_role: payload.user_role,
    context: {
      ...(payload.context || {}),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  };

  let persistedByServer = false;
  try {
    const res = await fetch('/api/monitoring/client-error', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    if (res && res.ok) {
      const json = await res.json().catch(() => ({ ok: true }));
      if (json?.ok !== false) {
        persistedByServer = true;
      }
    }
  } catch {
    persistedByServer = false;
  }

  if (!persistedByServer) {
    await writeClientErrorToFirestore(payload, { uid: user.uid, email: user.email });
  }
}

export async function reportClientError(input: ClientErrorInput): Promise<void> {
  try {
    const key = buildThrottleKey(input);
    if (isThrottled(key)) return;
    await sendToServer(input);
  } catch (err) {
    // Nunca lanzar ni provocar bucles infinitos al reportar errores
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[ErrorReporting] No se pudo enviar el reporte al servidor:', err);
    }
  }
}

export async function flushQueuedClientErrors(): Promise<void> {
  if (!auth?.currentUser || pendingQueue.length === 0) return;
  const items = pendingQueue.splice(0, pendingQueue.length);
  for (const item of items) {
    try {
      await sendToServer(item);
    } catch {
      // Ignorar para no bloquear sesión
    }
  }
}

export function resetClientErrorReportingForTests(): void {
  recentFingerprints.clear();
  pendingQueue.splice(0, pendingQueue.length);
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const msg = event?.message || event?.error?.message || 'Error JavaScript no capturado';
    if (msg.includes('ResizeObserver loop')) return;
    void reportClientError({
      severity: 'critical',
      source: 'client',
      category: 'window_error',
      message: msg,
      stack: event?.error?.stack,
      context: {
        filename: event?.filename,
        lineno: event?.lineno,
        colno: event?.colno,
      },
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event?.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
        ? reason
        : 'Promesa rechazada no capturada';
    if (
      msg.includes('/api/monitoring/client-error') ||
      msg.includes('WebSocket closed without opened')
    ) {
      return;
    }
    void reportClientError({
      severity: 'error',
      source: 'client',
      category: 'unhandled_rejection',
      message: msg,
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}
