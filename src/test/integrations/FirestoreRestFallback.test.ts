// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';
import {
  createFirestoreRestClient,
  adaptarDbRest,
  encodeFirestoreFields,
  decodeFirestoreFields,
} from '../../server/firestoreRestAdapter';

describe('Firestore REST Adapter (fallback sin contraseña hardcodeada)', () => {
  it('codifica y decodifica tipos básicos, fechas, mapas y arrays', () => {
    const encoded = encodeFirestoreFields({
      plate: '1234ABC',
      count: 4,
      price: 19950.5,
      active: true,
      empty: null,
      ignored: undefined,
      tags: ['frontal', 'interior'],
      nested: { a: 1, b: 'ok' },
      created_at: new Date('2026-11-24T10:00:00.000Z'),
    });

    expect(encoded.ignored).toBeUndefined();
    const decoded = decodeFirestoreFields(encoded);
    expect(decoded).toEqual({
      plate: '1234ABC',
      count: 4,
      price: 19950.5,
      active: true,
      empty: null,
      tags: ['frontal', 'interior'],
      nested: { a: 1, b: 'ok' },
      created_at: '2026-11-24T10:00:00.000Z',
    });
  });

  it('pagina colecciones, consulta filtros (incluyendo == null) y ejecuta transacciones atómicas', async () => {
    const calls: Array<{ url: string; method: string; headers?: Record<string, string>; body?: any }> = [];
    const mockFetch = vi.fn(async (url: string | URL, init: any = {}) => {
      const u = String(url);
      const method = init.method || 'GET';
      const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ url: u, method, headers: init.headers, body });

      if (method === 'GET' && u.includes('/documents/users/admin-uid')) {
        return new Response(
          JSON.stringify({
            name: 'projects/p/databases/d/documents/users/admin-uid',
            fields: encodeFirestoreFields({ role: 'admin', email: 'admin@test.es' }),
          }),
          { status: 200 }
        );
      }
      if (method === 'GET' && u.includes('/documents/users/missing-uid')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
      }
      if (method === 'GET' && u.includes('/documents/maquetacion_executions') && !u.includes('pageToken=p2')) {
        return new Response(
          JSON.stringify({
            documents: [
              {
                name: 'projects/p/databases/d/documents/maquetacion_executions/exec-1',
                fields: encodeFirestoreFields({ plate: '1111AAA', photos_count: 5, year: 2026, month: 11 }),
              },
            ],
            nextPageToken: 'p2',
          }),
          { status: 200 }
        );
      }
      if (method === 'GET' && u.includes('pageToken=p2')) {
        return new Response(
          JSON.stringify({
            documents: [
              {
                name: 'projects/p/databases/d/documents/maquetacion_executions/exec-2',
                fields: encodeFirestoreFields({ plate: '2222BBB', photos_count: 3, year: 2026, month: 11 }),
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (method === 'POST' && u.endsWith(':runQuery')) {
        return new Response(
          JSON.stringify([
            {
              document: {
                name: 'projects/p/databases/d/documents/asignaciones_poliza/a1',
                fields: encodeFirestoreFields({ vehiculo_id: 'c1', hasta: null }),
              },
            },
          ]),
          { status: 200 }
        );
      }
      if (method === 'POST' && u.endsWith(':commit')) {
        return new Response(JSON.stringify({ writeResults: [{}, {}] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const rest = createFirestoreRestClient({
      projectId: 'p',
      databaseId: 'd',
      idToken: 'user-id-token-123',
      apiKey: 'test-api-key-xyz',
      fetcher: mockFetch as any,
    });

    const userDoc = await rest.getDoc('users', 'admin-uid');
    expect(userDoc.exists).toBe(true);
    expect(userDoc.data()?.role).toBe('admin');

    const missingDoc = await rest.getDoc('users', 'missing-uid');
    expect(missingDoc.exists).toBe(false);

    const list = await rest.getDocs('maquetacion_executions');
    expect(list.docs.map((d) => d.id)).toEqual(['exec-1', 'exec-2']);

    const db = adaptarDbRest({
      projectId: 'p',
      databaseId: 'd',
      idToken: 'user-id-token-123',
      fetcher: mockFetch as any,
    });

    const vig = await db.collection('asignaciones_poliza').where('hasta', '==', null).get();
    expect(vig.docs).toHaveLength(1);
    const runQueryCall = calls.find((c) => c.url.endsWith(':runQuery'));
    expect(runQueryCall?.body.structuredQuery.where).toEqual({
      unaryFilter: { field: { fieldPath: 'hasta' }, op: 'IS_NULL' },
    });

    await db.runTransaction(async (tx: any) => {
      const ref = db.collection('polizas').doc('pol-1');
      tx.update(ref, { estado: 'renovada' });
      const refNew = db.collection('polizas').doc();
      tx.set(refNew, { numero_poliza: 'P-2' });
    });
    const commitCall = calls.find((c) => c.url.endsWith(':commit'));
    expect(commitCall?.body.writes).toHaveLength(2);
    expect(calls.every((c) => c.headers?.Authorization === 'Bearer user-id-token-123')).toBe(true);

    const restCalls = calls.filter((c) => c.headers?.['x-goog-api-key'] === 'test-api-key-xyz');
    expect(restCalls.length).toBeGreaterThanOrEqual(4);
    expect(
      restCalls.every(
        (c) =>
          c.headers?.['x-goog-request-params'] === 'project_id=p&database_id=d' &&
          c.headers?.['google-cloud-resource-prefix'] === 'projects/p/databases/d'
      )
    ).toBe(true);
    expect(calls.some((c) => c.url.includes('pageSize=300'))).toBe(true);
  });
});

describe('Servidor sin ADMIN_FALLBACK_PASSWORD cuando Admin SDK devuelve PERMISSION_DENIED', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.ADMIN_FALLBACK_PASSWORD;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it('recupera Contador de Ejecuciones de Maquetación y verifica permisos de Monitorización de Errores usando el ID token del usuario', async () => {
    vi.resetModules();

    let currentRole = 'admin';
    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: () => ({
        collection: () => ({
          doc: () => ({
            get: async () => {
              throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
            },
            set: async () => {
              throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
            },
          }),
          get: async () => {
            throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
          },
        }),
      }),
      FieldValue: { serverTimestamp: () => new Date() },
    }));

    globalThis.fetch = vi.fn(async (url: string | URL, init: any = {}) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        expect(init.headers?.Authorization).toBe('Bearer firebase-user-token');
        if (u.includes('/documents/users/user-123')) {
          return new Response(
            JSON.stringify({
              name: 'projects/p/databases/d/documents/users/user-123',
              fields: encodeFirestoreFields({ role: currentRole, email: 'bernisotoraya@gmail.com' }),
            }),
            { status: 200 }
          );
        }
        if (u.includes('/documents/maquetacion_executions?') && (init.method || 'GET') === 'GET') {
          return new Response(
            JSON.stringify({
              documents: [
                {
                  name: 'projects/p/databases/d/documents/maquetacion_executions/exec-99',
                  fields: encodeFirestoreFields({
                    appraisal_id: 'a-1',
                    plate: '1234ABC',
                    brand_model: 'TOYOTA COROLLA',
                    execution_type: 'stock_photos',
                    photos_count: 8,
                    year: 2026,
                    month: 11,
                    created_at: '2026-11-24T10:00:00.000Z',
                  }),
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (u.includes('/documents/maquetacion_executions/exec-') && init.method === 'PATCH') {
          return new Response(JSON.stringify({ name: 'ok' }), { status: 200 });
        }
        if (u.includes('/documents/system_errors')) {
          return new Response(JSON.stringify({ documents: [] }), { status: 200 });
        }
        if (u.includes('/documents/monitoring_config/error_alerting')) {
          return new Response(
            JSON.stringify({
              name: 'projects/p/databases/d/documents/monitoring_config/error_alerting',
              fields: encodeFirestoreFields({ enabled: true, email_alerts_enabled: true }),
            }),
            { status: 200 }
          );
        }
      }
      return originalFetch(url as any, init);
    }) as any;

    const { app } = await import('../../../server');
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'user-123',
      email: 'bernisotoraya@gmail.com',
    } as any);

    // 1. Contador de Ejecuciones de Maquetación funciona sin contraseña de respaldo
    const statsRes = await request(app)
      .get('/api/stock-photos/maquetacion-stats')
      .set('Authorization', 'Bearer firebase-user-token');

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.success).toBe(true);
    expect(statsRes.body.stats.totalExecutions).toBe(1);
    expect(statsRes.body.stats.totalPhotosCount).toBe(8);

    // 2. Registro de ejecución de maquetación funciona
    const recordRes = await request(app)
      .post('/api/stock-photos/record-execution')
      .set('Authorization', 'Bearer firebase-user-token')
      .send({ appraisal_id: 'a-2', plate: '9999ZZZ', photos_count: 4 });

    expect(recordRes.status).toBe(200);
    expect(recordRes.body.success).toBe(true);

    // 3. Monitorización de Errores permite acceso a Admin (sin "Error interno al verificar permisos")
    const monAdminRes = await request(app)
      .get('/api/monitoring/errors')
      .set('Authorization', 'Bearer firebase-user-token');

    expect(monAdminRes.status).toBe(200);
    expect(monAdminRes.body.success).toBe(true);

    // 4. Verifica permisos: usuario no-admin sigue recibiendo 403 Forbidden en rutas admin de monitorización
    currentRole = 'vendedor';
    const monUserRes = await request(app)
      .get('/api/monitoring/errors')
      .set('Authorization', 'Bearer firebase-user-token');

    expect(monUserRes.status).toBe(403);
    expect(monUserRes.body.error).toContain('Permisos insuficientes');

    const monSettingsUserRes = await request(app)
      .post('/api/monitoring/settings')
      .set('Authorization', 'Bearer firebase-user-token')
      .send({ enabled: false });
    expect(monSettingsUserRes.status).toBe(403);

    const monTestAlertUserRes = await request(app)
      .post('/api/monitoring/test-alert')
      .set('Authorization', 'Bearer firebase-user-token');
    expect(monTestAlertUserRes.status).toBe(403);
  }, 30000);

  it('hace backfill de maquetaciones desde appraisals y tolera fallos al persistir ejecuciones', async () => {
    vi.resetModules();

    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: () => ({
        collection: () => ({
          doc: () => ({
            get: async () => {
              throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
            },
            set: async () => {
              throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
            },
          }),
          get: async () => {
            throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
          },
        }),
      }),
      FieldValue: { serverTimestamp: () => new Date() },
    }));

    globalThis.fetch = vi.fn(async (url: string | URL, init: any = {}) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes('/documents/maquetacion_executions?') && (init.method || 'GET') === 'GET') {
          return new Response(JSON.stringify({ documents: [] }), { status: 200 });
        }
        if (u.includes('/documents/appraisals?') && (init.method || 'GET') === 'GET') {
          return new Response(
            JSON.stringify({
              documents: [
                {
                  name: 'projects/p/databases/d/documents/appraisals/app-55',
                  fields: encodeFirestoreFields({
                    plate: '5555FFF',
                    brand_model: 'LEXUS NX',
                    maquetadas: ['url1', 'url2', 'url3'],
                    created_at: '2026-11-24T09:00:00.000Z',
                  }),
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (u.includes('/documents/maquetacion_executions/appraisal-app-55') && init.method === 'PATCH') {
          return new Response(JSON.stringify({ error: { message: 'PERMISSION_DENIED' } }), { status: 403 });
        }
      }
      return originalFetch(url as any, init);
    }) as any;

    const { app } = await import('../../../server');
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'staff-1',
      email: 'tasador@bafer.es',
    } as any);

    const statsRes = await request(app)
      .get('/api/stock-photos/maquetacion-stats')
      .set('Authorization', 'Bearer firebase-user-token');

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.totalExecutions).toBe(1);
    expect(statsRes.body.stats.totalPhotosCount).toBe(3);
    expect(statsRes.body.stats.executions[0].plate).toBe('5555FFF');
  }, 30000);

  it('cuando recordError recibe PERMISSION_DENIED al actualizar duplicado, inserta nuevo doc vía addDoc', async () => {
    const { createErrorMonitor } = await import('../../server/errorMonitoringService');
    const added: any[] = [];
    const monitor = createErrorMonitor({
      getDoc: async () => ({ exists: false, id: 'error_alerting', data: () => undefined }),
      setDoc: async () => undefined,
      addDoc: async (_col, data) => {
        added.push(data);
        return `new-doc-${added.length}`;
      },
      updateDoc: async () => {
        const err: any = new Error('PERMISSION_DENIED');
        err.status = 403;
        throw err;
      },
      deleteDoc: async () => undefined,
      getDocs: async () => ({
        docs: [
          {
            id: 'existing-err-1',
            data: () => ({
              fingerprint: 'abc',
              severity: 'error',
              occurrences: 2,
              status: 'open',
            }),
          },
        ],
      }),
      sendEmail: async () => undefined,
    });

    const result = await monitor.recordError({
      severity: 'error',
      source: 'client',
      category: 'ui_error',
      message: 'Fallo al guardar ficha',
      user_id: 'vendedor-1',
    });

    expect(result.id).toBe('new-doc-1');
    expect(added).toHaveLength(1);
    expect(added[0].occurrences).toBe(1);
    expect(added[0].user_id).toBe('vendedor-1');
  });
});
