// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockVerifyIdToken = vi.fn();
const mockCollectionStore = new Map<string, Map<string, any>>();

function getCol(name: string) {
  if (!mockCollectionStore.has(name)) {
    mockCollectionStore.set(name, new Map());
  }
  return mockCollectionStore.get(name)!;
}

function makeFakeFirestore() {
  return {
    collection: (colName: string) => {
      const filters: Array<{ field: string; op: string; value: any }> = [];
      const buildQuery = (): any => ({
        where: (field: string, op: string, value: any) => {
          filters.push({ field, op, value });
          return buildQuery();
        },
        get: async () => {
          const entries = Array.from(getCol(colName).entries()).filter(([, data]) =>
            filters.every((f) => {
              if (f.op === '==') return data?.[f.field] === f.value;
              if (f.op === 'in' && Array.isArray(f.value)) return f.value.includes(data?.[f.field]);
              return true;
            })
          );
          return {
            empty: entries.length === 0,
            docs: entries.map(([id, data]) => ({ id, data: () => ({ ...data }) })),
          };
        },
      });

      return {
        ...buildQuery(),
        doc: (docId: string) => ({
          get: async () => {
            const data = getCol(colName).get(docId);
            return { exists: data !== undefined, id: docId, data: () => (data ? { ...data } : undefined) };
          },
          set: async (data: any, opts?: { merge?: boolean }) => {
            const prev = getCol(colName).get(docId) || {};
            getCol(colName).set(docId, opts?.merge ? { ...prev, ...data } : { ...data });
          },
          update: async (patch: any) => {
            const prev = getCol(colName).get(docId) || {};
            getCol(colName).set(docId, { ...prev, ...patch });
          },
          delete: async () => {
            getCol(colName).delete(docId);
          },
        }),
        add: async (data: any) => {
          const id = `doc-${getCol(colName).size + 1}-${Math.random().toString(36).slice(2, 6)}`;
          getCol(colName).set(id, { ...data });
          return { id };
        },
      };
    },
  };
}

vi.mock('sharp', () => ({
  default: vi.fn().mockImplementation(() => ({
    metadata: vi.fn().mockResolvedValue({ width: 1024, height: 768 }),
  })),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY' },
}));

vi.mock('firebase-admin', () => ({
  default: {
    apps: [{ name: 'mock-app' }],
    initializeApp: vi.fn(),
    app: vi.fn(() => ({})),
    credential: { cert: vi.fn() },
    auth: () => ({
      verifyIdToken: mockVerifyIdToken,
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => makeFakeFirestore(),
  FieldValue: { serverTimestamp: () => new Date().toISOString() },
}));

const mockSendEmail = vi.fn().mockResolvedValue({ messageId: 'msg-123' });
vi.mock('../../services/emailService.js', () => ({
  configurarRegistroCorreosBloqueados: () => {},
  correoDesactivado: () => false,
  COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
  sendEmail: (...args: any[]) => mockSendEmail(...args),
}));
vi.mock('../../services/emailService', () => ({
  configurarRegistroCorreosBloqueados: () => {},
  correoDesactivado: () => false,
  COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
  sendEmail: (...args: any[]) => mockSendEmail(...args),
}));

describe('Error Monitoring Server Endpoints & Permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCollectionStore.clear();
    getCol('users').set('admin-uid', { username: 'Admin', email: 'admin@bafer.es', role: 'admin' });
    getCol('users').set('vendedor-uid', { username: 'Vendedor', email: 'vendedor@bafer.es', role: 'vendedor' });
    getCol('users').set('tasador-uid', { username: 'Tasador', email: 'tasador@bafer.es', role: 'tasador' });
    getCol('users').set('creador-uid', { username: 'Creador', email: 'creador@bafer.es', role: 'tasador-creador' });
  });

  it('rechaza peticiones sin token (401) y rechaza roles no-admin (403) en rutas administrativas, permitiendo a admin gestionar y testear alertas', async () => {
    const { app } = await import('../../../server');

    // 1. Unauthenticated -> 401
    const unauthPost = await request(app).post('/api/monitoring/client-error').send({
      category: 'ui_crash',
      message: 'Boom',
    });
    expect(unauthPost.status).toBe(401);

    const unauthList = await request(app).get('/api/monitoring/errors');
    expect(unauthList.status).toBe(401);

    // 2. Non-admin ('vendedor') submits client error and cannot access admin routes (403)
    mockVerifyIdToken.mockResolvedValue({ uid: 'vendedor-uid', email: 'vendedor@bafer.es' });

    const clientSubmit = await request(app)
      .post('/api/monitoring/client-error')
      .set('Authorization', 'Bearer vendedor-token')
      .send({
        severity: 'error',
        source: 'firestore',
        category: 'firestore_permission_fallback',
        message: 'Lectura global rechazada para rol vendedor',
        route: 'firestore:list:appraisals',
      });
    expect(clientSubmit.status).toBe(200);
    expect(clientSubmit.body.ok).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);

    for (const [uid, email] of [
      ['vendedor-uid', 'vendedor@bafer.es'],
      ['tasador-uid', 'tasador@bafer.es'],
      ['creador-uid', 'creador@bafer.es'],
    ]) {
      mockVerifyIdToken.mockResolvedValue({ uid, email });
      const checks = [
        request(app).get('/api/monitoring/errors').set('Authorization', 'Bearer tok'),
        request(app).patch(`/api/monitoring/errors/${clientSubmit.body.id}/status`).set('Authorization', 'Bearer tok').send({ status: 'resolved' }),
        request(app).delete('/api/monitoring/errors/resolved').set('Authorization', 'Bearer tok'),
        request(app).get('/api/monitoring/settings').set('Authorization', 'Bearer tok'),
        request(app).post('/api/monitoring/settings').set('Authorization', 'Bearer tok').send({ enabled: false }),
        request(app).post('/api/monitoring/test-alert').set('Authorization', 'Bearer tok'),
      ];
      for (const reqPromise of checks) {
        const res = await reqPromise;
        expect(res.status).toBe(403);
      }
    }

    // 3. Admin lists, resolves, configures custom emails, cleans resolved, and triggers test alert
    mockVerifyIdToken.mockResolvedValue({ uid: 'admin-uid', email: 'admin@bafer.es' });

    const listRes = await request(app)
      .get('/api/monitoring/errors')
      .set('Authorization', 'Bearer admin-token');
    expect(listRes.status).toBe(200);
    expect(listRes.body.errors).toHaveLength(1);
    expect(listRes.body.errors[0].user_role).toBe('vendedor');
    expect(listRes.body.errors[0].user_email).toBe('vendedor@bafer.es');
    expect(listRes.body.stats.openCount).toBe(1);

    const patchRes = await request(app)
      .patch(`/api/monitoring/errors/${clientSubmit.body.id}/status`)
      .set('Authorization', 'Bearer admin-token')
      .send({ status: 'resolved' });
    expect(patchRes.status).toBe(200);

    const delRes = await request(app)
      .delete('/api/monitoring/errors/resolved')
      .set('Authorization', 'Bearer admin-token');
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(1);

    const saveCfgRes = await request(app)
      .post('/api/monitoring/settings')
      .set('Authorization', 'Bearer admin-token')
      .send({
        enabled: true,
        email_alerts_enabled: true,
        alert_emails: ['alertas@bafer.es'],
        min_severity: 'warning',
        cooldown_minutes: 15,
        slow_endpoint_threshold_ms: 4000,
      });
    expect(saveCfgRes.status).toBe(200);
    expect(saveCfgRes.body.config.alert_emails).toEqual(['alertas@bafer.es']);
    expect(saveCfgRes.body.config.cooldown_minutes).toBe(15);

    const testAlertRes = await request(app)
      .post('/api/monitoring/test-alert')
      .set('Authorization', 'Bearer admin-token');
    expect(testAlertRes.status).toBe(200);
    expect(testAlertRes.body.alerted).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    expect(mockSendEmail.mock.calls[1][0].to).toEqual(['alertas@bafer.es']);
  }, 30000);

  it('el middleware automático registra respuestas HTTP 500 en endpoints críticos como /api/appraisals', async () => {
    const prevFlag = process.env.TEST_ERROR_MONITOR_MIDDLEWARE;
    process.env.TEST_ERROR_MONITOR_MIDDLEWARE = 'true';
    try {
      const { app } = await import('../../../server');
      mockVerifyIdToken.mockResolvedValue({ uid: 'missing-user', email: 'unknown@bafer.es' });

      // Provocar HTTP 500 en endpoint de pólizas cuando la lectura falla o forzar error en ruta existente:
      // Si eliminamos user doc, GET /api/appraisals devuelve 403; simulamos ruta /api/renting/ofertas o error interno
      getCol('users').set('admin-uid', { username: 'Admin', email: 'admin@bafer.es', role: 'admin' });
      mockVerifyIdToken.mockResolvedValue({ uid: 'admin-uid', email: 'admin@bafer.es' });

      // Enviar POST /api/email/test con fallo simulado de SMTP -> 500 -> middleware lo registra automáticamente
      mockSendEmail.mockRejectedValueOnce(new Error('SMTP connection timed out'));
      const res = await request(app)
        .post('/api/email/test')
        .set('Authorization', 'Bearer admin-token')
        .send({ to: 'test@bafer.es' });
      expect(res.status).toBe(500);

      // Dar un tick para el handler res.on('finish')
      await new Promise((r) => setTimeout(r, 30));

      const errors = Array.from(getCol('system_errors').values());
      const recorded5xx = errors.find((e) => e.category === 'api_5xx' && String(e.route).includes('/api/email/test'));
      expect(recorded5xx).toBeDefined();
      expect(recorded5xx.http_status).toBe(500);
    } finally {
      if (prevFlag === undefined) delete process.env.TEST_ERROR_MONITOR_MIDDLEWARE;
      else process.env.TEST_ERROR_MONITOR_MIDDLEWARE = prevFlag;
    }
  }, 30000);
});
