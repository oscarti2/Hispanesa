// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserId = 'mock-uid';
let mockUserRole = 'admin';

const DIR = 'stock-photos/GENERICAS/TOYOTA/YARIS/TODOS/ACTIVE/BLANCO';

const mockAppraisalsInMemory: Record<string, any> = {
  'app-own': {
    id: 'app-own',
    plate: '1111AAA',
    user_id: 'owner-uid',
    photos: [
      { id: 'p1', url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/01_FRONTAL.jpg`)}` },
      { id: 'p-own', url: '/api/gemini/view-image?path=uploads%2Fown.jpg' },
    ],
    car_type: 'NORMAL',
  },
  'app-other': {
    id: 'app-other',
    plate: '2222BBB',
    userId: 'someone-else-uid',
    photos: [{ id: 'p2', url: '/api/gemini/view-image?path=uploads%2Fother.jpg' }],
    car_type: 'NORMAL',
  },
  'app-ald-1': {
    id: 'app-ald-1',
    plate: '3333CCC',
    car_type: 'ALD',
    photos: [],
  },
  'app-lead-1': {
    id: 'app-lead-1',
    plate: '4444DDD',
    brand_model: 'Toyota Corolla',
    status: 'tasado',
  },
};

vi.mock('@google-cloud/storage', () => {
  return {
    Storage: class {
      bucket() {
        return {
          getFiles: vi.fn(async () => [[]]),
          file: vi.fn((filePath: string) => ({
            exists: vi.fn().mockResolvedValue([true]),
            delete: vi.fn().mockResolvedValue(undefined),
            save: vi.fn().mockResolvedValue(undefined),
            copy: vi.fn().mockResolvedValue(undefined),
            move: vi.fn().mockResolvedValue(undefined),
            download: vi.fn().mockResolvedValue([Buffer.from('{}')]),
            getSignedUrl: vi.fn().mockResolvedValue(['https://signed.mock/file']),
            createReadStream: vi.fn(() => {
              const { Readable } = require('stream');
              return Readable.from([Buffer.from('%PDF-1.4 mock')]);
            }),
            metadata: {},
            name: filePath,
          })),
        };
      }
    },
  };
});

const mockAdminDb = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: true,
            id,
            data: () => ({ role: mockUserRole, email: `${id}@bafer.local` }),
          }),
          delete: async () => ({}),
          set: async () => ({}),
        }),
        where: () => ({
          get: async () => ({ docs: [] }),
        }),
        get: async () => ({ docs: [] }),
      };
    }

    if (colName === 'settings') {
      return {
        doc: (id: string) => ({
          get: async () => {
            if (id === 'renting_config') {
              return {
                exists: true,
                id,
                data: () => ({
                  auto_sync_enabled: true,
                  sync_hour: 9,
                  target_email: 'renting@bafer.es',
                  sender_email: 'ald@ayvens.es',
                  client_id: 'public-client-id',
                  client_secret: 'SUPER_SECRET_SHOULD_NOT_LEAK',
                  refresh_token: 'SUPER_REFRESH_TOKEN_SHOULD_NOT_LEAK',
                }),
              };
            }
            return { exists: false, id, data: () => undefined };
          },
          set: async () => ({}),
        }),
      };
    }

    if (colName === 'appraisals') {
      const makeQuery = (filters: Array<{ field: string; value: any }> = []) => ({
        where: (field: string, _op: any, value: any) => makeQuery([...filters, { field, value }]),
        select: () => makeQuery(filters),
        get: async () => {
          const matched = Object.values(mockAppraisalsInMemory).filter((item) =>
            filters.every((f) => item[f.field] === f.value)
          );
          return {
            docs: matched.map((a) => ({ id: a.id, data: () => ({ ...a }) })),
          };
        },
      });
      return {
        ...makeQuery(),
        doc: (id: string) => ({
          get: async () => {
            const found = mockAppraisalsInMemory[id];
            return { exists: Boolean(found), id, data: () => (found ? { ...found } : undefined) };
          },
          update: async (patch: any) => {
            if (mockAppraisalsInMemory[id]) {
              Object.assign(mockAppraisalsInMemory[id], patch);
            }
          },
          delete: async () => ({}),
        }),
      };
    }

    return {
      doc: (id: string) => ({
        get: async () => ({ exists: false, id, data: () => undefined }),
        set: async () => ({}),
        delete: async () => ({}),
      }),
      get: async () => ({ docs: [] }),
      orderBy: () => ({
        limit: () => ({
          get: async () => ({ docs: [] }),
        }),
      }),
    };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockAdminDb,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', BOOLEAN: 'BOOLEAN', INTEGER: 'INTEGER' },
}));

const { app } = await import('../../../server');

const authHeader = (r: request.Test, token = 'mock-token') =>
  r.set('Authorization', `Bearer ${token}`);

describe('Permisos estrictos en rutas críticas y limpieza de secretos', () => {
  beforeEach(() => {
    mockUserId = 'mock-uid';
    mockUserRole = 'admin';
    delete process.env.ADMIN_FALLBACK_PASSWORD;
    vi.clearAllMocks();

    vi.spyOn(admin.auth(), 'verifyIdToken').mockImplementation(async () => ({
      uid: mockUserId,
      email: `${mockUserId}@bafer.local`,
    } as any));
    vi.spyOn(admin.auth(), 'updateUser').mockResolvedValue({ uid: 'target-uid' } as any);
  });

  it('DELETE /api/ald/all exige rol admin (401 sin token, 403 no-admin, 200 admin)', async () => {
    expect((await request(app).delete('/api/ald/all')).status).toBe(401);

    for (const role of ['tasador', 'vendedor', 'financiero', 'invitado']) {
      mockUserRole = role;
      const res = await authHeader(request(app).delete('/api/ald/all'));
      expect(res.status).toBe(403);
    }

    mockUserRole = 'admin';
    const okRes = await authHeader(request(app).delete('/api/ald/all'));
    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.deletedCount).toBe(1);
  });

  it('POST /api/admin/trigger-reminders y POST /api/email/test exigen rol admin (401/403)', async () => {
    expect((await request(app).post('/api/admin/trigger-reminders')).status).toBe(401);
    expect((await request(app).post('/api/email/test').send({})).status).toBe(401);

    mockUserRole = 'tasador';
    expect((await authHeader(request(app).post('/api/admin/trigger-reminders'))).status).toBe(403);
    expect((await authHeader(request(app).post('/api/email/test').send({}))).status).toBe(403);
  });

  it('POST /api/users/:uid/password exige rol admin (401/403) y actualiza contraseña para admin', async () => {
    expect((await request(app).post('/api/users/target-uid/password').send({ password: 'newpassword123' })).status).toBe(401);

    for (const role of ['tasador', 'vendedor', 'empleado']) {
      mockUserRole = role;
      expect(
        (await authHeader(request(app).post('/api/users/target-uid/password')).send({ password: 'newpassword123' })).status
      ).toBe(403);
    }
    expect(admin.auth().updateUser).not.toHaveBeenCalled();

    mockUserRole = 'admin';
    const okRes = await authHeader(request(app).post('/api/users/target-uid/password')).send({
      password: 'newpassword123',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(admin.auth().updateUser).toHaveBeenCalledWith('target-uid', { password: 'newpassword123' });
  });

  it('POST /api/gemini/delete-photo impide a no-admins borrar stock-photos o tasaciones ajenas, permitiendo sus propios temporales/fichas', async () => {
    expect((await request(app).post('/api/gemini/delete-photo').send({ url: '/api/gemini/view-image?path=uploads%2Fa.jpg' })).status).toBe(401);

    // Usuario común intentando borrar stock-photos sin appraisalId -> 403
    mockUserId = 'regular-uid';
    mockUserRole = 'usuario';
    const stockRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/01_FRONTAL.jpg`)}`,
    });
    expect(stockRes.status).toBe(403);

    // Usuario intentando borrar foto de tasación ajena -> 403
    const otherAppraisalRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=uploads%2Fother.jpg',
      appraisalId: 'app-other',
    });
    expect(otherAppraisalRes.status).toBe(403);

    // Usuario intentando borrar archivo temporal propio bajo uploads/ -> 200
    const tempUploadRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=uploads%2Ftemp_form.jpg',
    });
    expect(tempUploadRes.status).toBe(200);

    // Propietario de la tasación (user_id === userId) borrando foto que pertenece a su ficha -> 200
    mockUserId = 'owner-uid';
    const ownerRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=uploads%2Fown.jpg',
      appraisalId: 'app-own',
    });
    expect(ownerRes.status).toBe(200);

    // Propietario NO puede usar su propio appraisalId para borrar fotos ajenas ni stock-photos genéricas -> 403
    const ownerIdorRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=uploads%2Fother.jpg',
      appraisalId: 'app-own',
    });
    expect(ownerIdorRes.status).toBe(403);

    const ownerStockRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/01_FRONTAL.jpg`)}`,
      appraisalId: 'app-own',
    });
    expect(ownerStockRes.status).toBe(403);

    // Tasador / staff sobre foto que sí pertenece a la tasación -> 200, pero NO sobre rutas no referenciadas -> 403
    mockUserId = 'tasador-uid';
    mockUserRole = 'tasador-creador';
    const staffRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=uploads%2Fother.jpg',
      appraisalId: 'app-other',
    });
    expect(staffRes.status).toBe(200);

    const staffArbitraryRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: '/api/gemini/view-image?path=informes_carfax%2Fsecret.pdf',
      appraisalId: 'app-other',
    });
    expect(staffArbitraryRes.status).toBe(403);

    // Admin puede borrar cualquier ruta válida
    mockUserRole = 'admin';
    const adminRes = await authHeader(request(app).post('/api/gemini/delete-photo')).send({
      url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/01_FRONTAL.jpg`)}`,
    });
    expect(adminRes.status).toBe(200);
  });

  it('GET /api/gemini/proxy-external-image bloquea metadata/privadas, dominios fuera de whitelist, redirects y no-imágenes', async () => {
    const origFetch = globalThis.fetch;
    try {
      for (const blockedUrl of [
        'http://metadata.google.internal/computeMetadata/v1/',
        'http://169.254.169.254/latest/meta-data/',
        'http://127.0.0.1/secret',
        'https://evil.example.com/photo.jpg',
        'https://storage.googleapis.com:8443/bucket/photo.jpg',
      ]) {
        const res = await request(app).get('/api/gemini/proxy-external-image').query({ url: blockedUrl });
        expect(res.status).toBe(403);
      }

      // Redirect desde dominio permitido -> 403
      globalThis.fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } })) as any;
      const redirectRes = await request(app)
        .get('/api/gemini/proxy-external-image')
        .query({ url: 'https://storage.googleapis.com/bucket/redirect.jpg' });
      expect(redirectRes.status).toBe(403);

      // Content-Type no imagen o SVG -> 415
      globalThis.fetch = vi.fn(async () => new Response('<html>hi</html>', { status: 200, headers: { 'content-type': 'text/html' } })) as any;
      const htmlRes = await request(app)
        .get('/api/gemini/proxy-external-image')
        .query({ url: 'https://storage.googleapis.com/bucket/page.html' });
      expect(htmlRes.status).toBe(415);

      globalThis.fetch = vi.fn(async () => new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } })) as any;
      const svgRes = await request(app)
        .get('/api/gemini/proxy-external-image')
        .query({ url: 'https://storage.googleapis.com/bucket/xss.svg' });
      expect(svgRes.status).toBe(415);

      // Imagen válida de dominio permitido -> 200
      globalThis.fetch = vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { 'content-type': 'image/jpeg' } })) as any;
      const okRes = await request(app)
        .get('/api/gemini/proxy-external-image')
        .query({ url: 'https://storage.googleapis.com/bucket/car.jpg' });
      expect(okRes.status).toBe(200);
      expect(okRes.headers['content-type']).toContain('image/jpeg');
      expect(okRes.headers['x-content-type-options']).toBe('nosniff');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('Rutas de Renting (/upload-csv, /sync, /scrape-photos, GET /settings) aplican verRenting, ocultan secretos y protegen /sync-internal', async () => {
    for (const route of ['/api/renting/upload-csv', '/api/renting/sync', '/api/renting/scrape-photos']) {
      expect((await request(app).post(route).send({})).status).toBe(401);
    }
    expect((await request(app).get('/api/renting/settings')).status).toBe(401);

    // sync-internal rechaza sin secreto interno incluso con sesión admin
    expect((await request(app).post('/api/renting/sync-internal')).status).toBe(401);
    mockUserRole = 'admin';
    expect((await authHeader(request(app).post('/api/renting/sync-internal'))).status).toBe(403);

    // Roles sin view_renting (invitado, usuario, financiero) reciben 403
    for (const role of ['invitado', 'usuario', 'financiero']) {
      mockUserRole = role;
      expect((await authHeader(request(app).get('/api/renting/settings'))).status).toBe(403);
      expect((await authHeader(request(app).post('/api/renting/upload-csv')).send({ csvData: 'a,b' })).status).toBe(403);
      expect((await authHeader(request(app).post('/api/renting/sync')).send({})).status).toBe(403);
      expect((await authHeader(request(app).post('/api/renting/scrape-photos')).send({ appraisalId: 'app-own' })).status).toBe(403);
    }

    // GET /api/renting/settings para rol con view_renting NUNCA expone client_secret ni refresh_token en claro
    mockUserRole = 'tasador';
    const settingsRes = await authHeader(request(app).get('/api/renting/settings'));
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.client_secret).toBeUndefined();
    expect(settingsRes.body.refresh_token).toBeUndefined();
    expect(settingsRes.body.has_client_secret).toBe(true);
    expect(settingsRes.body.has_refresh_token).toBe(true);
    expect(settingsRes.body.target_email).toBe('renting@bafer.es');
  });

  it('Rutas CARFAX (/clear-cache, /fetch-report, /parse-pdf) exigen sesión y permiso view_carfax', async () => {
    for (const route of ['/api/carfax/clear-cache', '/api/carfax/fetch-report', '/api/carfax/parse-pdf']) {
      expect((await request(app).post(route).send({})).status).toBe(401);
    }

    for (const role of ['invitado', 'usuario', 'financiero']) {
      mockUserRole = role;
      expect((await authHeader(request(app).post('/api/carfax/clear-cache')).send({ plate: '1234ABC' })).status).toBe(403);
      expect((await authHeader(request(app).post('/api/carfax/fetch-report')).send({ plate: '1234ABC' })).status).toBe(403);
      expect((await authHeader(request(app).post('/api/carfax/parse-pdf')).send({ pdfBase64: 'abc' })).status).toBe(403);
    }

    mockUserRole = 'tasador';
    const clearRes = await authHeader(request(app).post('/api/carfax/clear-cache')).send({ plate: '1234ABC' });
    expect(clearRes.status).toBe(200);
  });

  it('Rutas CRM (/api/walcu/leads-history, /api/walcu/resend-lead/:id) exigen sesión y permiso view_crm', async () => {
    expect((await request(app).get('/api/walcu/leads-history')).status).toBe(401);
    expect((await request(app).post('/api/walcu/resend-lead/app-lead-1')).status).toBe(401);

    for (const role of ['invitado', 'usuario', 'vendedor', 'financiero', 'mantenimiento']) {
      mockUserRole = role;
      expect((await authHeader(request(app).get('/api/walcu/leads-history'))).status).toBe(403);
      expect((await authHeader(request(app).post('/api/walcu/resend-lead/app-lead-1'))).status).toBe(403);
    }

    mockUserRole = 'empleado';
    const historyRes = await authHeader(request(app).get('/api/walcu/leads-history'));
    expect(historyRes.status).toBe(200);
  });

  it('Hardening: view-image bloquea path traversal, upload-photo restringe a uploads/ y gmail/fetch-csv exige view_renting', async () => {
    // view-image bloquea ".." y backslashes -> 400
    expect((await request(app).get('/api/gemini/view-image').query({ path: '....//etc/passwd' })).status).toBe(400);
    expect((await request(app).get('/api/gemini/view-image').query({ path: '..\\secret.txt' })).status).toBe(400);

    // upload-photo rechaza ".." y confina cualquier nombre dentro de uploads/
    mockUserRole = 'usuario';
    expect(
      (await authHeader(request(app).post('/api/gemini/upload-photo')).send({
        base64Image: 'data:image/jpeg;base64,/9j/4AAQ',
        fileName: '../../evil.jpg',
      })).status
    ).toBe(400);

    const uploadRes = await authHeader(request(app).post('/api/gemini/upload-photo')).send({
      base64Image: 'data:image/png;base64,iVBORw0K',
      fileName: 'stock-photos/GENERICAS/TOYOTA/hijack.png',
    });
    expect(uploadRes.status).toBe(200);
    expect(decodeURIComponent(uploadRes.body.url)).toContain('uploads/hijack.png');
    expect(decodeURIComponent(uploadRes.body.url)).not.toContain('stock-photos/GENERICAS');
    const fs = await import('fs');
    const path = await import('path');
    const tmpLocal = path.join(process.cwd(), 'assets', 'uploads', 'hijack.png');
    if (fs.existsSync(tmpLocal)) fs.unlinkSync(tmpLocal);

    // gmail/fetch-csv bloquea sin token (401) y roles sin view_renting (403)
    expect((await request(app).get('/api/gmail/fetch-csv')).status).toBe(401);
    expect((await request(app).post('/api/gmail/fetch-csv')).status).toBe(401);
    for (const role of ['invitado', 'usuario', 'financiero']) {
      mockUserRole = role;
      expect((await authHeader(request(app).get('/api/gmail/fetch-csv'))).status).toBe(403);
      expect((await authHeader(request(app).post('/api/gmail/fetch-csv'))).status).toBe(403);
    }

    // GET /api/appraisals envía Cache-Control: no-store y soporta gzip
    mockUserRole = 'admin';
    const apprRes = await authHeader(request(app).get('/api/appraisals')).set('Accept-Encoding', 'gzip');
    expect(apprRes.status).toBe(200);
    expect(apprRes.headers['cache-control']).toContain('no-store');
  });

  it('Hardening: informes_carfax/ PDFs y /api/carfax/token-status exigen autenticación + view_carfax', async () => {
    // Unauthenticated PDF access -> 401
    const unauthPdf = await request(app)
      .get('/api/gemini/view-image')
      .query({ path: 'informes_carfax/1234ABC.pdf' });
    expect(unauthPdf.status).toBe(401);

    // Unauthenticated token-status -> 401
    expect((await request(app).get('/api/carfax/token-status')).status).toBe(401);

    // Unauthorized roles -> 403
    for (const role of ['invitado', 'usuario', 'financiero']) {
      mockUserRole = role;
      const forbiddenPdf = await authHeader(
        request(app).get('/api/gemini/view-image').query({ path: 'informes_carfax/1234ABC.pdf' })
      );
      expect(forbiddenPdf.status).toBe(403);
      expect((await authHeader(request(app).get('/api/carfax/token-status'))).status).toBe(403);
    }

    // Authorized role (tasador) -> 200 with private, no-store cache header
    mockUserRole = 'tasador';
    const okPdf = await authHeader(
      request(app).get('/api/gemini/view-image').query({ path: 'informes_carfax/1234ABC.pdf' })
    );
    expect(okPdf.status).toBe(200);
    expect(okPdf.headers['content-type']).toContain('application/pdf');
    expect(okPdf.headers['cache-control']).toBe('private, no-store');
    expect(okPdf.headers['x-content-type-options']).toBe('nosniff');
  });

  it('Hardening: /api/email/appraisal-priced exige staff, /api/email/new-appraisal exige create_appraisals y /api/walcu/send-jsonlead bloquea open-relay sin view_crm', async () => {
    expect((await request(app).post('/api/email/appraisal-priced').send({})).status).toBe(401);
    expect((await request(app).post('/api/email/new-appraisal').send({})).status).toBe(401);
    expect((await request(app).post('/api/walcu/send-jsonlead').send({})).status).toBe(401);

    // appraisal-priced: non-staff roles receive 403
    for (const role of ['invitado', 'usuario', 'vendedor', 'financiero', 'empleado']) {
      mockUserRole = role;
      const res = await authHeader(request(app).post('/api/email/appraisal-priced')).send({
        appraisalData: { user_id: 'seller-1', brand_model: 'Toyota Yaris', plate: '1234ABC' },
      });
      expect(res.status).toBe(403);
    }

    // new-appraisal: role without create_appraisals (financiero) receives 403
    mockUserRole = 'financiero';
    const newAppRes = await authHeader(request(app).post('/api/email/new-appraisal')).send({
      appraisalData: { brand_model: 'Toyota Yaris', plate: '1234ABC' },
    });
    expect(newAppRes.status).toBe(403);

    // walcu send-jsonlead: recipientOverride / manualSource requires view_crm (blocks open email relay)
    for (const role of ['invitado', 'usuario', 'vendedor', 'financiero']) {
      mockUserRole = role;
      const relayRes = await authHeader(request(app).post('/api/walcu/send-jsonlead')).send({
        appraisalData: { brand_model: 'Toyota Yaris', plate: '1234ABC' },
        recipientOverride: 'victim@external.com',
      });
      expect(relayRes.status).toBe(403);

      const manualRes = await authHeader(request(app).post('/api/walcu/send-jsonlead')).send({
        appraisalData: { brand_model: 'Toyota Yaris', plate: '1234ABC' },
        manualSource: true,
      });
      expect(manualRes.status).toBe(403);
    }
  });

  it('Hardening: cabeceras HTTP de seguridad en respuestas y X-Powered-By oculto', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['permissions-policy']).toContain('geolocation=()');
  });
});
