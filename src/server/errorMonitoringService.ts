import crypto from 'crypto';
import {
  type ErrorSeverity,
  type ErrorSource,
  type ErrorStatus,
  type ErrorAlertingConfig,
  DEFAULT_ERROR_ALERTING_CONFIG,
  type ErrorReportInput,
  type SystemErrorRecord,
  redactSensitiveText,
  sanitizeContext,
  normalizeSeverity,
  normalizeSource,
  summarizeAndFilterSystemErrors,
} from '../lib/errorMonitoringHelpers.js';

export {
  type ErrorSeverity,
  type ErrorSource,
  type ErrorStatus,
  type ErrorAlertingConfig,
  DEFAULT_ERROR_ALERTING_CONFIG,
  type ErrorReportInput,
  type SystemErrorRecord,
  redactSensitiveText,
  sanitizeContext,
  normalizeSeverity,
  normalizeSource,
};

export interface ErrorMonitorDeps {
  getDoc: (collectionName: string, docId: string) => Promise<{ exists: boolean; id: string; data: () => any }>;
  setDoc: (collectionName: string, docId: string, data: any, options?: { merge?: boolean }) => Promise<void>;
  addDoc: (collectionName: string, data: any) => Promise<string>;
  updateDoc: (collectionName: string, docId: string, data: any) => Promise<void>;
  deleteDoc: (collectionName: string, docId: string) => Promise<void>;
  getDocs: (collectionName: string, whereFilters?: Array<{ field: string; op: any; value: any }>) => Promise<{
    docs: Array<{ id: string; data: () => any }>;
  }>;
  sendEmail: (opts: { to: string | string[]; subject: string; text?: string; html?: string }) => Promise<any>;
  environment?: string;
  appUrl?: string;
}

const SEVERITY_RANK: Record<ErrorSeverity, number> = {
  warning: 1,
  error: 2,
  critical: 3,
};

export function computeErrorFingerprint(input: {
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

  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildErrorAlertEmailHtml(record: SystemErrorRecord, appUrl?: string): string {
  const badgeColor =
    record.severity === 'critical'
      ? '#b91c1c'
      : record.severity === 'error'
      ? '#dc2626'
      : '#d97706';
  const severityLabel =
    record.severity === 'critical'
      ? 'CRÍTICO'
      : record.severity === 'error'
      ? 'ERROR'
      : 'AVISO';

  const contextStr = record.context ? JSON.stringify(record.context, null, 2) : '';

  return `
    <div style="font-family: Arial, sans-serif; max-width: 680px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background-color: ${badgeColor}; color: #ffffff; padding: 16px 20px;">
        <div style="font-size: 11px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase;">Alerta de Monitorización · ${escapeHtml(record.environment)}</div>
        <h2 style="margin: 6px 0 0 0; font-size: 18px;">[${severityLabel}] ${escapeHtml(record.category)} (${escapeHtml(record.source)})</h2>
      </div>
      <div style="padding: 20px; background-color: #ffffff;">
        <div style="background-color: #fef2f2; border-left: 4px solid ${badgeColor}; padding: 12px 14px; border-radius: 6px; margin-bottom: 16px;">
          <div style="font-size: 12px; color: #7f1d1d; font-weight: bold; margin-bottom: 4px;">Mensaje</div>
          <div style="font-size: 13px; color: #111827; word-break: break-word;">${escapeHtml(record.message)}</div>
        </div>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
          <tr><td style="padding: 6px 0; color: #6b7280; width: 150px;"><strong>Ruta / Operación:</strong></td><td style="padding: 6px 0;">${escapeHtml(record.route || 'N/D')}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><strong>Usuario afectado:</strong></td><td style="padding: 6px 0;">${escapeHtml(record.user_email || record.user_id || 'N/D')} ${record.user_role ? `(rol: ${escapeHtml(record.user_role)})` : ''}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><strong>Ocurrencias:</strong></td><td style="padding: 6px 0;">${record.occurrences}</td></tr>
          ${record.http_status ? `<tr><td style="padding: 6px 0; color: #6b7280;"><strong>HTTP Status:</strong></td><td style="padding: 6px 0;">${record.http_status}</td></tr>` : ''}
          ${record.duration_ms !== undefined ? `<tr><td style="padding: 6px 0; color: #6b7280;"><strong>Duración:</strong></td><td style="padding: 6px 0;">${record.duration_ms} ms</td></tr>` : ''}
          <tr><td style="padding: 6px 0; color: #6b7280;"><strong>Última vez:</strong></td><td style="padding: 6px 0;">${escapeHtml(record.last_seen_at)}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><strong>Fingerprint:</strong></td><td style="padding: 6px 0; font-family: monospace;">${escapeHtml(record.fingerprint)}</td></tr>
        </table>
        ${record.stack ? `
          <div style="margin-bottom: 16px;">
            <div style="font-size: 12px; font-weight: bold; color: #374151; margin-bottom: 4px;">Stack trace</div>
            <pre style="background-color: #111827; color: #f3f4f6; padding: 12px; border-radius: 8px; font-size: 11px; overflow-x: auto; white-space: pre-wrap;">${escapeHtml(record.stack)}</pre>
          </div>
        ` : ''}
        ${contextStr ? `
          <div style="margin-bottom: 16px;">
            <div style="font-size: 12px; font-weight: bold; color: #374151; margin-bottom: 4px;">Contexto</div>
            <pre style="background-color: #f9fafb; border: 1px solid #e5e7eb; color: #1f2937; padding: 10px; border-radius: 8px; font-size: 11px; overflow-x: auto; white-space: pre-wrap;">${escapeHtml(contextStr)}</pre>
          </div>
        ` : ''}
        ${appUrl ? `
          <p style="margin-top: 16px;">
            <a href="${escapeHtml(appUrl)}" style="background-color: #dc2626; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 13px; display: inline-block;">
              Abrir Panel de Logs & Alertas
            </a>
          </p>
        ` : ''}
      </div>
    </div>
  `;
}

export function createErrorMonitor(deps: ErrorMonitorDeps) {
  const SYSTEM_ERRORS_COL = 'system_errors';
  const CONFIG_COL = 'monitoring_config';
  const CONFIG_DOC = 'error_alerting';

  const environment = deps.environment || process.env.NODE_ENV || 'development';
  const memoryCooldown = new Map<string, number>();
  let sendingAlertInFlight = false;

  async function getAlertingConfig(): Promise<ErrorAlertingConfig> {
    try {
      const snap = await deps.getDoc(CONFIG_COL, CONFIG_DOC);
      if (snap.exists && snap.data()) {
        const d = snap.data();
        return {
          enabled: d.enabled !== undefined ? Boolean(d.enabled) : DEFAULT_ERROR_ALERTING_CONFIG.enabled,
          email_alerts_enabled:
            d.email_alerts_enabled !== undefined
              ? Boolean(d.email_alerts_enabled)
              : DEFAULT_ERROR_ALERTING_CONFIG.email_alerts_enabled,
          alert_emails: Array.isArray(d.alert_emails)
            ? d.alert_emails.map((e: any) => String(e).trim()).filter(Boolean)
            : [],
          min_severity: normalizeSeverity(d.min_severity || DEFAULT_ERROR_ALERTING_CONFIG.min_severity),
          cooldown_minutes:
            typeof d.cooldown_minutes === 'number' && d.cooldown_minutes >= 0
              ? d.cooldown_minutes
              : DEFAULT_ERROR_ALERTING_CONFIG.cooldown_minutes,
          slow_endpoint_threshold_ms:
            typeof d.slow_endpoint_threshold_ms === 'number' && d.slow_endpoint_threshold_ms >= 500
              ? d.slow_endpoint_threshold_ms
              : DEFAULT_ERROR_ALERTING_CONFIG.slow_endpoint_threshold_ms,
          updated_at: d.updated_at,
          updated_by: d.updated_by,
        };
      }
    } catch (err) {
      console.error('[ErrorMonitor] Error reading config, using defaults:', err);
    }
    return { ...DEFAULT_ERROR_ALERTING_CONFIG };
  }

  async function saveAlertingConfig(
    updates: Partial<ErrorAlertingConfig>,
    updatedBy?: string
  ): Promise<ErrorAlertingConfig> {
    const current = await getAlertingConfig();
    const cleanedEmails = Array.isArray(updates.alert_emails)
      ? Array.from(
          new Set(
            updates.alert_emails
              .map((e) => String(e).trim().toLowerCase())
              .filter((e) => e.includes('@'))
          )
        )
      : current.alert_emails;

    const next: ErrorAlertingConfig = {
      enabled: updates.enabled !== undefined ? Boolean(updates.enabled) : current.enabled,
      email_alerts_enabled:
        updates.email_alerts_enabled !== undefined
          ? Boolean(updates.email_alerts_enabled)
          : current.email_alerts_enabled,
      alert_emails: cleanedEmails,
      min_severity: updates.min_severity
        ? normalizeSeverity(updates.min_severity)
        : current.min_severity,
      cooldown_minutes:
        typeof updates.cooldown_minutes === 'number' && !Number.isNaN(updates.cooldown_minutes)
          ? Math.max(0, Math.min(1440, Math.round(updates.cooldown_minutes)))
          : current.cooldown_minutes,
      slow_endpoint_threshold_ms:
        typeof updates.slow_endpoint_threshold_ms === 'number' &&
        !Number.isNaN(updates.slow_endpoint_threshold_ms)
          ? Math.max(500, Math.min(60000, Math.round(updates.slow_endpoint_threshold_ms)))
          : current.slow_endpoint_threshold_ms,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy || current.updated_by || 'admin',
    };

    await deps.setDoc(CONFIG_COL, CONFIG_DOC, next, { merge: true });
    return next;
  }

  async function resolveAlertRecipients(config: ErrorAlertingConfig): Promise<string[]> {
    if (config.alert_emails && config.alert_emails.length > 0) {
      return config.alert_emails;
    }
    try {
      const adminDocs = await deps.getDocs('users', [{ field: 'role', op: '==', value: 'admin' }]);
      const adminEmails = adminDocs.docs
        .map((d) => String(d.data()?.email || '').trim().toLowerCase())
        .filter((e) => e.includes('@') && !e.endsWith('@bafer.local'));
      if (adminEmails.length > 0) {
        return Array.from(new Set(adminEmails));
      }
    } catch (err) {
      console.error('[ErrorMonitor] Error fetching admin emails:', err);
    }
    const envFallback = process.env.ALERT_EMAIL || process.env.SMTP_USER;
    return envFallback && envFallback.includes('@') ? [envFallback] : [];
  }

  async function maybeSendAlert(
    record: SystemErrorRecord,
    config: ErrorAlertingConfig,
    forceAlert = false
  ): Promise<boolean> {
    if (sendingAlertInFlight) return false;
    if (!forceAlert && (!config.enabled || !config.email_alerts_enabled)) return false;
    if (!forceAlert && SEVERITY_RANK[record.severity] < SEVERITY_RANK[config.min_severity]) {
      return false;
    }

    const cooldownMs = Math.max(0, config.cooldown_minutes) * 60 * 1000;
    const nowMs = Date.now();
    const lastMem = memoryCooldown.get(record.fingerprint) || 0;
    const lastDb = record.last_alerted_at ? new Date(record.last_alerted_at).getTime() : 0;
    const lastAlertMs = Math.max(lastMem, Number.isNaN(lastDb) ? 0 : lastDb);

    if (!forceAlert && cooldownMs > 0 && lastAlertMs > 0 && nowMs - lastAlertMs < cooldownMs) {
      return false;
    }

    const recipients = await resolveAlertRecipients(config);
    if (recipients.length === 0) return false;

    sendingAlertInFlight = true;
    try {
      memoryCooldown.set(record.fingerprint, nowMs);
      const sevPrefix =
        record.severity === 'critical'
          ? 'CRÍTICO'
          : record.severity === 'error'
          ? 'ERROR'
          : 'AVISO';
      const subject = `[ALERTA BAFER ${sevPrefix}] ${record.category}: ${record.message.slice(0, 80)}`;
      const html = buildErrorAlertEmailHtml(record, deps.appUrl);
      const text = `[${sevPrefix}] (${record.environment}) ${record.category} en ${record.route || record.source}: ${record.message} | Usuario: ${record.user_email || record.user_id || 'N/D'} (${record.user_role || 'N/D'}) | Ocurrencias: ${record.occurrences}`;

      await deps.sendEmail({ to: recipients, subject, text, html });
      return true;
    } catch (emailErr) {
      console.error('[ErrorMonitor] Failed sending alert email (non-fatal):', emailErr);
      return false;
    } finally {
      sendingAlertInFlight = false;
    }
  }

  async function recordError(
    rawInput: ErrorReportInput,
    options: { forceAlert?: boolean } = {}
  ): Promise<{ id: string; record: SystemErrorRecord; alerted: boolean }> {
    const config = await getAlertingConfig();
    if (!config.enabled && !options.forceAlert) {
      const nowIso = new Date().toISOString();
      const skipped: SystemErrorRecord = {
        fingerprint: 'disabled',
        severity: normalizeSeverity(rawInput.severity),
        source: normalizeSource(rawInput.source),
        category: String(rawInput.category || 'unknown'),
        message: redactSensitiveText(rawInput.message || 'Unknown error'),
        environment: rawInput.environment || environment,
        occurrences: 1,
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        status: 'open',
      };
      return { id: 'disabled', record: skipped, alerted: false };
    }

    const severity = normalizeSeverity(rawInput.severity);
    const source = normalizeSource(rawInput.source);
    const category = redactSensitiveText(rawInput.category || 'general', 80);
    const message = redactSensitiveText(rawInput.message || 'Error sin descripción', 1200);
    const stack = rawInput.stack ? redactSensitiveText(rawInput.stack, 4000) : undefined;
    const route = rawInput.route ? redactSensitiveText(rawInput.route, 300) : undefined;
    const nowIso = new Date().toISOString();
    const fingerprint = computeErrorFingerprint({
      source,
      category,
      route,
      http_status: rawInput.http_status,
      message,
    });

    const sanitizedContext = sanitizeContext(rawInput.context);

    let existingDoc: { id: string; data: any } | null = null;
    try {
      const matches = await deps.getDocs(SYSTEM_ERRORS_COL, [
        { field: 'fingerprint', op: '==', value: fingerprint },
      ]);
      if (matches.docs.length > 0) {
        const openMatch = matches.docs.find((d) => d.data()?.status !== 'resolved');
        existingDoc = openMatch
          ? { id: openMatch.id, data: openMatch.data() }
          : { id: matches.docs[0].id, data: matches.docs[0].data() };
      }
    } catch (lookupErr) {
      console.error('[ErrorMonitor] Fingerprint lookup failed, inserting new error doc:', lookupErr);
    }

    if (existingDoc) {
      const prev = existingDoc.data || {};
      const nextSeverity =
        SEVERITY_RANK[severity] > SEVERITY_RANK[normalizeSeverity(prev.severity)]
          ? severity
          : normalizeSeverity(prev.severity);
      const nextOccurrences = (typeof prev.occurrences === 'number' ? prev.occurrences : 1) + 1;

      const updatedRecord: SystemErrorRecord = {
        id: existingDoc.id,
        fingerprint,
        severity: nextSeverity,
        source,
        category,
        message,
        ...(stack ? { stack } : prev.stack ? { stack: prev.stack } : {}),
        ...(route ? { route } : prev.route ? { route: prev.route } : {}),
        ...(rawInput.http_status !== undefined ? { http_status: rawInput.http_status } : {}),
        ...(rawInput.duration_ms !== undefined ? { duration_ms: rawInput.duration_ms } : {}),
        ...(rawInput.user_id ? { user_id: rawInput.user_id } : prev.user_id ? { user_id: prev.user_id } : {}),
        ...(rawInput.user_email
          ? { user_email: rawInput.user_email }
          : prev.user_email
          ? { user_email: prev.user_email }
          : {}),
        ...(rawInput.user_role
          ? { user_role: rawInput.user_role }
          : prev.user_role
          ? { user_role: prev.user_role }
          : {}),
        environment: rawInput.environment || prev.environment || environment,
        ...(sanitizedContext ? { context: sanitizedContext } : {}),
        occurrences: nextOccurrences,
        first_seen_at: prev.first_seen_at || nowIso,
        last_seen_at: nowIso,
        ...(prev.last_alerted_at ? { last_alerted_at: prev.last_alerted_at } : {}),
        alert_count: prev.alert_count || 0,
        status: 'open',
      };

      const alerted = await maybeSendAlert(updatedRecord, config, options.forceAlert);
      const patch: Record<string, any> = {
        severity: updatedRecord.severity,
        message: updatedRecord.message,
        occurrences: updatedRecord.occurrences,
        last_seen_at: updatedRecord.last_seen_at,
        status: 'open',
        resolved_at: null,
        resolved_by: null,
      };
      if (updatedRecord.stack) patch.stack = updatedRecord.stack;
      if (updatedRecord.route) patch.route = updatedRecord.route;
      if (updatedRecord.user_id) patch.user_id = updatedRecord.user_id;
      if (updatedRecord.user_email) patch.user_email = updatedRecord.user_email;
      if (updatedRecord.user_role) patch.user_role = updatedRecord.user_role;
      if (rawInput.http_status !== undefined) patch.http_status = rawInput.http_status;
      if (rawInput.duration_ms !== undefined) patch.duration_ms = rawInput.duration_ms;
      if (sanitizedContext) patch.context = sanitizedContext;
      if (alerted) {
        patch.last_alerted_at = nowIso;
        patch.alert_count = (prev.alert_count || 0) + 1;
        updatedRecord.last_alerted_at = nowIso;
        updatedRecord.alert_count = patch.alert_count;
      }

      try {
        await deps.updateDoc(SYSTEM_ERRORS_COL, existingDoc.id, patch);
        return { id: existingDoc.id, record: updatedRecord, alerted };
      } catch (updateErr: any) {
        const msg = String(updateErr?.message || '');
        if (!msg.includes('PERMISSION_DENIED') && !msg.includes('Missing or insufficient permissions') && updateErr?.status !== 403) {
          throw updateErr;
        }
        console.warn('[ErrorMonitor] updateDoc permission denied, inserting new error doc instead');
      }
    }

    const newRecord: SystemErrorRecord = {
      fingerprint,
      severity,
      source,
      category,
      message,
      ...(stack ? { stack } : {}),
      ...(route ? { route } : {}),
      ...(rawInput.http_status !== undefined ? { http_status: rawInput.http_status } : {}),
      ...(rawInput.duration_ms !== undefined ? { duration_ms: rawInput.duration_ms } : {}),
      ...(rawInput.user_id ? { user_id: rawInput.user_id } : {}),
      ...(rawInput.user_email ? { user_email: rawInput.user_email } : {}),
      ...(rawInput.user_role ? { user_role: rawInput.user_role } : {}),
      environment: rawInput.environment || environment,
      ...(sanitizedContext ? { context: sanitizedContext } : {}),
      occurrences: 1,
      first_seen_at: nowIso,
      last_seen_at: nowIso,
      alert_count: 0,
      status: 'open',
    };

    const alerted = await maybeSendAlert(newRecord, config, options.forceAlert);
    if (alerted) {
      newRecord.last_alerted_at = nowIso;
      newRecord.alert_count = 1;
    }

    const createdId = await deps.addDoc(SYSTEM_ERRORS_COL, newRecord);
    newRecord.id = createdId;
    return { id: createdId, record: newRecord, alerted };
  }

  async function listErrors(filters?: {
    status?: string;
    severity?: string;
    source?: string;
    limit?: number;
  }) {
    const snap = await deps.getDocs(SYSTEM_ERRORS_COL);
    return summarizeAndFilterSystemErrors(
      snap.docs.map((d) => ({ id: d.id, data: d.data() })),
      filters
    );
  }

  async function updateErrorStatus(
    id: string,
    status: ErrorStatus,
    resolvedBy?: string
  ): Promise<void> {
    if (status === 'resolved') {
      await deps.updateDoc(SYSTEM_ERRORS_COL, id, {
        status: 'resolved',
        resolved_by: resolvedBy || 'admin',
        resolved_at: new Date().toISOString(),
      });
    } else {
      await deps.updateDoc(SYSTEM_ERRORS_COL, id, {
        status: 'open',
        resolved_by: null,
        resolved_at: null,
      });
    }
  }

  async function clearResolvedErrors(): Promise<number> {
    const snap = await deps.getDocs(SYSTEM_ERRORS_COL, [
      { field: 'status', op: '==', value: 'resolved' },
    ]);
    let deleted = 0;
    for (const d of snap.docs) {
      await deps.deleteDoc(SYSTEM_ERRORS_COL, d.id);
      deleted++;
    }
    return deleted;
  }

  return {
    recordError,
    listErrors,
    updateErrorStatus,
    clearResolvedErrors,
    getAlertingConfig,
    saveAlertingConfig,
  };
}
