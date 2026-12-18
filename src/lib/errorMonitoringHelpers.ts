export type ErrorSeverity = 'critical' | 'error' | 'warning';
export type ErrorSource = 'server' | 'client' | 'firestore' | 'cron' | 'auth';
export type ErrorStatus = 'open' | 'resolved';

export interface ErrorAlertingConfig {
  enabled: boolean;
  email_alerts_enabled: boolean;
  alert_emails: string[];
  min_severity: ErrorSeverity;
  cooldown_minutes: number;
  slow_endpoint_threshold_ms: number;
  updated_at?: string;
  updated_by?: string;
}

export const DEFAULT_ERROR_ALERTING_CONFIG: ErrorAlertingConfig = {
  enabled: true,
  email_alerts_enabled: true,
  alert_emails: [],
  min_severity: 'error',
  cooldown_minutes: 30,
  slow_endpoint_threshold_ms: 5000,
};

export interface ErrorReportInput {
  severity?: ErrorSeverity;
  source: ErrorSource;
  category: string;
  message: string;
  stack?: string;
  route?: string;
  http_status?: number;
  duration_ms?: number;
  user_id?: string;
  user_email?: string;
  user_role?: string;
  environment?: string;
  context?: Record<string, any>;
}

export interface SystemErrorRecord {
  id?: string;
  fingerprint: string;
  severity: ErrorSeverity;
  source: ErrorSource;
  category: string;
  message: string;
  stack?: string;
  route?: string;
  http_status?: number;
  duration_ms?: number;
  user_id?: string;
  user_email?: string;
  user_role?: string;
  environment: string;
  context?: Record<string, any>;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  last_alerted_at?: string;
  alert_count?: number;
  status: ErrorStatus;
  resolved_by?: string;
  resolved_at?: string;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'pass',
  'token',
  'idtoken',
  'authorization',
  'cookie',
  'secret',
  'apikey',
  'api_key',
  'private_key',
  'access_token',
  'refresh_token',
  'webhooktoken',
]);

export function redactSensitiveText(input: unknown, maxLen = 1200): string {
  if (input === null || input === undefined) return '';
  let str = typeof input === 'string' ? input : String(input);
  str = str
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/ghp_[A-Za-z0-9]{20,}/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/data:image\/[a-zA-Z+]+;base64,[A-Za-z0-9+/=]{40,}/g, '[BASE64_IMAGE_OMITTED]')
    .replace(/(password|secret|token|apikey|api_key)\s*[:=]\s*["']?[^\s,"'}]+["']?/gi, '$1=[REDACTED]');

  if (str.length > maxLen) {
    return `${str.slice(0, maxLen)}… [truncated ${str.length - maxLen} chars]`;
  }
  return str;
}

export function sanitizeContext(value: unknown, depth = 0): any {
  if (value === null || value === undefined) return undefined;
  if (depth > 3) return '[MaxDepth]';
  if (typeof value === 'string') return redactSensitiveText(value, 500);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 15).map((item) => sanitizeContext(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 25);
    for (const [key, val] of entries) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        const sanitized = sanitizeContext(val, depth + 1);
        if (sanitized !== undefined) {
          out[key] = sanitized;
        }
      }
    }
    return out;
  }
  return redactSensitiveText(value, 200);
}

export function normalizeSeverity(severity: unknown): ErrorSeverity {
  if (severity === 'critical' || severity === 'error' || severity === 'warning') {
    return severity;
  }
  return 'error';
}

export function normalizeSource(source: unknown): ErrorSource {
  if (
    source === 'server' ||
    source === 'client' ||
    source === 'firestore' ||
    source === 'cron' ||
    source === 'auth'
  ) {
    return source;
  }
  return 'client';
}

export function normalizeTimestampValue(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export function buildClientFingerprint(input: {
  source: ErrorSource;
  category: string;
  route?: string;
  http_status?: number;
  message: string;
}): string {
  const normalizedMsg = redactSensitiveText(input.message, 300)
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<TS>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\b\d{4,}\b/g, '<NUM>')
    .trim()
    .toLowerCase();

  const normalizedRoute = String(input.route || '')
    .replace(/\/[A-Za-z0-9_-]{16,}/g, '/<ID>')
    .trim()
    .toLowerCase();

  const raw = [
    input.source,
    input.category.trim().toLowerCase(),
    normalizedRoute,
    String(input.http_status || ''),
    normalizedMsg,
  ].join('|');

  // FNV-1a 64-bit hex fingerprint (browser & node compatible without crypto dependency)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 16);
}

export function summarizeAndFilterSystemErrors(
  docs: Array<{ id: string; data: any }>,
  filters?: {
    status?: string;
    severity?: string;
    source?: string;
    limit?: number;
  }
) {
  const allRecords: SystemErrorRecord[] = docs.map((d) => {
    const raw = d.data || {};
    return {
      id: d.id,
      ...raw,
      severity: normalizeSeverity(raw.severity),
      source: normalizeSource(raw.source),
      status: raw.status === 'resolved' ? 'resolved' : 'open',
      occurrences: typeof raw.occurrences === 'number' ? raw.occurrences : 1,
      first_seen_at: normalizeTimestampValue(raw.first_seen_at),
      last_seen_at: normalizeTimestampValue(raw.last_seen_at),
    } as SystemErrorRecord;
  });

  allRecords.sort((a, b) => {
    const ta = new Date(a.last_seen_at || a.first_seen_at || 0).getTime();
    const tb = new Date(b.last_seen_at || b.first_seen_at || 0).getTime();
    return tb - ta;
  });

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const stats = {
    total: allRecords.length,
    openCount: allRecords.filter((r) => r.status !== 'resolved').length,
    criticalOpenCount: allRecords.filter(
      (r) => r.status !== 'resolved' && r.severity === 'critical'
    ).length,
    last24hCount: allRecords.filter((r) => {
      const t = new Date(r.last_seen_at || 0).getTime();
      return !Number.isNaN(t) && t >= cutoff24h;
    }).length,
    totalOccurrences: allRecords.reduce(
      (acc, r) => acc + (typeof r.occurrences === 'number' ? r.occurrences : 1),
      0
    ),
  };

  let filtered = allRecords;
  if (filters?.status && filters.status !== 'all') {
    filtered = filtered.filter((r) => (r.status || 'open') === filters.status);
  }
  if (filters?.severity && filters.severity !== 'all') {
    filtered = filtered.filter((r) => r.severity === filters.severity);
  }
  if (filters?.source && filters.source !== 'all') {
    filtered = filtered.filter((r) => r.source === filters.source);
  }

  const max = Math.min(Math.max(filters?.limit || 150, 1), 500);
  return {
    errors: filtered.slice(0, max),
    stats,
  };
}
