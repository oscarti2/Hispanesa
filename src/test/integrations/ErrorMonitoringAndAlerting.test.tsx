import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  createErrorMonitor,
  redactSensitiveText,
  sanitizeContext,
  computeErrorFingerprint,
} from '../../server/errorMonitoringService';

const mockCurrentUser = {
  uid: 'admin-uid',
  email: 'admin@bafer.es',
  getIdToken: vi.fn().mockResolvedValue('valid-admin-token'),
};

vi.mock('../../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: {},
  databaseId: 'baffer-test',
  OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
  handleFirestoreError: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'err-fallback-1' }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => undefined }),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn(),
}));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn().mockResolvedValue({
    specialBrands: ['toyota', 'lexus'],
    thresholdYears: 3,
    thresholdMonths: 36,
    specialBaseMonths: 24,
    defaultMonths: 12,
  }),
  saveWarrantyConfig: vi.fn().mockResolvedValue({ success: true }),
  DEFAULT_WARRANTY_CONFIG: {
    specialBrands: ['toyota', 'lexus'],
    thresholdYears: 3,
    thresholdMonths: 36,
    specialBaseMonths: 24,
    defaultMonths: 12,
  },
}));

describe('Error Monitoring & Alerting (Client & Core)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redacta tokens, API keys, contraseñas e imágenes base64 antes de persistir', () => {
    const raw =
      'Error with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def and ghp_1234567890abcdefghij123456 and AIzaSyDummyKey1234567890abcdefg and password=supersecret';
    const redacted = redactSensitiveText(raw);
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('ghp_1234567890');
    expect(redacted).not.toContain('AIzaSyDummyKey');
    expect(redacted).not.toContain('supersecret');
    expect(redacted).toContain('Bearer [REDACTED]');

    const ctx = sanitizeContext({
      authorization: 'Bearer secret123',
      password: '123',
      nested: { token: 'abc', photo: 'data:image/jpeg;base64,' + 'A'.repeat(100), plate: '1234ABC' },
    });
    expect(ctx.authorization).toBe('[REDACTED]');
    expect(ctx.password).toBe('[REDACTED]');
    expect(ctx.nested.token).toBe('[REDACTED]');
    expect(ctx.nested.photo).toBe('[BASE64_IMAGE_OMITTED]');
    expect(ctx.nested.plate).toBe('1234ABC');
  });

  it('deduplica errores por fingerprint, respeta cooldown de email y reabre incidencias resueltas', async () => {
    const store = new Map<string, any>();
    const emailsSent: any[] = [];
    let counter = 0;

    const monitor = createErrorMonitor({
      getDoc: async (col, id) => {
        const d = store.get(`${col}/${id}`);
        return { exists: !!d, id, data: () => d };
      },
      setDoc: async (col, id, data, opts) => {
        const prev = store.get(`${col}/${id}`) || {};
        store.set(`${col}/${id}`, opts?.merge ? { ...prev, ...data } : data);
      },
      addDoc: async (col, data) => {
        const id = `err-${++counter}`;
        store.set(`${col}/${id}`, data);
        return id;
      },
      updateDoc: async (col, id, patch) => {
        const prev = store.get(`${col}/${id}`) || {};
        store.set(`${col}/${id}`, { ...prev, ...patch });
      },
      deleteDoc: async (col, id) => {
        store.delete(`${col}/${id}`);
      },
      getDocs: async (col, filters) => {
        const prefix = `${col}/`;
        const docs = Array.from(store.entries())
          .filter(([k]) => k.startsWith(prefix))
          .map(([k, data]) => ({ id: k.slice(prefix.length), data: () => data }))
          .filter((doc) => {
            if (!filters) return true;
            return filters.every((f) => doc.data()[f.field] === f.value);
          });
        return { docs };
      },
      sendEmail: async (opts) => {
        emailsSent.push(opts);
        return { messageId: `m-${emailsSent.length}` };
      },
      environment: 'baffer-test',
    });

    store.set('users/u1', { role: 'admin', email: 'ops1@bafer.es' });
    store.set('users/u2', { role: 'admin', email: 'ops2@bafer.es' });
    store.set('users/u3', { role: 'vendedor', email: 'sales@bafer.es' });

    // Warning ignored for email when default min_severity === 'error'
    const warnRes = await monitor.recordError({
      severity: 'warning',
      source: 'client',
      category: 'appraisal_api_fallback',
      message: 'Fallback usado',
      route: 'GET /api/appraisals',
    });
    expect(warnRes.alerted).toBe(false);
    expect(emailsSent).toHaveLength(0);

    // First critical error triggers 1 email to admin users ONLY
    const first = await monitor.recordError({
      severity: 'critical',
      source: 'firestore',
      category: 'firestore_permission',
      message: 'Missing or insufficient permissions for appraisals/xyz1234567890abcdef',
      route: 'firestore:list:appraisals',
      user_id: 'u-creador',
      user_email: 'carlos@bafer.es',
      user_role: 'tasador-creador',
    });
    expect(first.alerted).toBe(true);
    expect(emailsSent).toHaveLength(1);
    expect(emailsSent[0].to).toEqual(['ops1@bafer.es', 'ops2@bafer.es']);
    expect(emailsSent[0].to).not.toContain('sales@bafer.es');
    expect(emailsSent[0].html).toContain('tasador-creador');

    // Second identical error within cooldown increments occurrences without spamming email
    const fp1 = computeErrorFingerprint({
      source: 'firestore',
      category: 'firestore_permission',
      route: 'firestore:list:appraisals',
      message: 'Missing or insufficient permissions for appraisals/xyz1234567890abcdef',
    });
    expect(first.record.fingerprint).toBe(fp1);

    const second = await monitor.recordError({
      severity: 'critical',
      source: 'firestore',
      category: 'firestore_permission',
      message: 'Missing or insufficient permissions for appraisals/xyz1234567890abcdef',
      route: 'firestore:list:appraisals',
      user_id: 'u-creador',
      user_email: 'carlos@bafer.es',
      user_role: 'tasador-creador',
    });
    expect(second.id).toBe(first.id);
    expect(second.record.occurrences).toBe(2);
    expect(second.alerted).toBe(false);
    expect(emailsSent).toHaveLength(1);

    // Resolve critical issue (warning remains open -> openCount = 1, criticalOpenCount = 0)
    await monitor.updateErrorStatus(first.id, 'resolved', 'ops1@bafer.es');
    let listRes = await monitor.listErrors({ status: 'resolved' });
    expect(listRes.errors).toHaveLength(1);
    expect(listRes.stats.openCount).toBe(1);
    expect(listRes.stats.criticalOpenCount).toBe(0);

    // Re-trigger reopens critical error -> criticalOpenCount = 1
    await monitor.recordError({
      severity: 'critical',
      source: 'firestore',
      category: 'firestore_permission',
      message: 'Missing or insufficient permissions for appraisals/xyz1234567890abcdef',
      route: 'firestore:list:appraisals',
    });
    listRes = await monitor.listErrors({ status: 'open', severity: 'critical' });
    expect(listRes.errors).toHaveLength(1);
    expect(listRes.errors[0].occurrences).toBe(3);
    expect(listRes.stats.criticalOpenCount).toBe(1);
  });

  it('muestra la pestaña Logs & Alertas solo a admin y permite inspeccionar y resolver errores en UI', async () => {
    const UserManagement = (await import('../../components/UserManagement')).default;

    // 1. Non-admin roles (vendedor, tasador, tasador-creador) should NOT see Logs & Alertas tab
    for (const role of ['vendedor', 'tasador', 'tasador-creador'] as const) {
      const { unmount } = render(
        <UserManagement currentUser={{ id: `u-${role}`, username: role, role }} />
      );
      expect(screen.queryByRole('button', { name: /Logs & Alertas/i })).toBeNull();
      unmount();
    }

    // 2. Admin sees Logs & Alertas tab and can inspect/resolve
    const sampleError = {
      id: 'err-ui-1',
      fingerprint: 'abcd1234abcd1234',
      severity: 'critical',
      source: 'firestore',
      category: 'firestore_permission_fallback',
      message: 'Lectura global rechazada para rol tasador-creador',
      stack: 'Error: PERMISSION_DENIED\n  at fetchAppraisals (App.tsx:1442)',
      route: 'firestore:list:appraisals',
      user_email: 'carlos@bafer.es',
      user_role: 'tasador-creador',
      environment: 'baffer-main',
      occurrences: 4,
      first_seen_at: '2026-11-20T10:00:00.000Z',
      last_seen_at: '2026-11-20T12:00:00.000Z',
      alert_count: 1,
      status: 'open',
    };

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/monitoring/errors?')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              errors: [sampleError],
              stats: { total: 1, openCount: 1, criticalOpenCount: 1, last24hCount: 1, totalOccurrences: 4 },
            }),
        });
      }
      if (url === '/api/monitoring/settings' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              config: {
                enabled: true,
                email_alerts_enabled: true,
                alert_emails: ['bernisotoraya@gmail.com'],
                min_severity: 'error',
                cooldown_minutes: 30,
                slow_endpoint_threshold_ms: 5000,
              },
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
    });
    global.fetch = fetchMock as any;

    render(<UserManagement currentUser={{ id: 'admin-uid', username: 'Admin', role: 'admin' }} />);
    const tabBtn = screen.getByRole('button', { name: /Logs & Alertas/i });
    fireEvent.click(tabBtn);

    await waitFor(() => {
      expect(screen.getByText(/Monitorización de Errores y Alertas/i)).toBeDefined();
      expect(screen.getByText(/Lectura global rechazada para rol tasador-creador/i)).toBeDefined();
      expect(screen.getByText(/×4/i)).toBeDefined();
    });

    // Open detail modal
    fireEvent.click(screen.getByTitle('Ver detalle'));
    await waitFor(() => {
      expect(screen.getByText(/Stack Trace/i)).toBeDefined();
      expect(screen.getByText(/baffer-main/i)).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /^Cerrar$/i }));

    // Resolve issue
    fireEvent.click(screen.getByTitle('Marcar como resuelto'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/monitoring/errors/err-ui-1/status',
        expect.objectContaining({ method: 'PATCH' })
      );
    });
  }, 15000);

  it('encola errores previos al login en errorReportingService y evita envíos duplicados en ráfaga', async () => {
    const {
      reportClientError,
      flushQueuedClientErrors,
      resetClientErrorReportingForTests,
    } = await import('../../services/errorReportingService');

    resetClientErrorReportingForTests();
    const origUser = mockCurrentUser.getIdToken;
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ ok: true }) });
    global.fetch = fetchSpy as any;

    // Simulate missing token before login
    mockCurrentUser.getIdToken = vi.fn().mockResolvedValueOnce('');
    await reportClientError({
      severity: 'error',
      category: 'appraisal_api_fallback',
      message: 'API timeout antes de completar sesión',
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    // Flush after auth token ready
    mockCurrentUser.getIdToken = origUser;
    await flushQueuedClientErrors();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Rapid identical error is throttled client-side
    await reportClientError({
      severity: 'error',
      category: 'appraisal_api_fallback',
      message: 'API timeout antes de completar sesión',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('restringe lectura/gestión de system_errors y monitoring_config a admins y valida create en firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toMatch(
      /match \/system_errors\/\{errorId\}\s*\{\s*allow read, update, delete: if isAdmin\(\);\s*allow create: if isSignedIn\(\) && \(isAdmin\(\) \|\| isValidSystemErrorCreate\(request\.resource\.data\)\);/
    );
    expect(rules).toMatch(/function isValidSystemErrorCreate\(data\)/);
    expect(rules).toMatch(/data\.occurrences is int && data\.occurrences == 1/);
    expect(rules).toMatch(/data\.status == 'open'/);
    expect(rules).toMatch(/data\.user_id == request\.auth\.uid \|\| isAdmin\(\)/);
    expect(rules).toMatch(/match \/monitoring_config\/\{configId\}\s*\{\s*allow read, write: if isAdmin\(\);/);
  });
});
