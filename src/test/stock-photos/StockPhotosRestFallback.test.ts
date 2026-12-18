// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

const DIR = 'stock-photos/GENERICAS/TOYOTA/YARIS/TODOS/ACTIVE/BLANCO';

const { mockBucketGetFiles, mockBucketFile } = vi.hoisted(() => {
  const getFiles = vi.fn(async ({ prefix }: { prefix: string }) => {
    const dir = prefix.replace(/\/$/, '');
    if (dir.startsWith('stock-photos/GENERICAS')) {
      return [[
        { name: `${dir}/01_FRONTAL.jpg`, delete: vi.fn().mockResolvedValue(undefined) },
        { name: `${dir}/02_TRASERA.jpg`, delete: vi.fn().mockResolvedValue(undefined) },
        { name: `${dir}/_order.json`, delete: vi.fn().mockResolvedValue(undefined) },
      ]];
    }
    return [[]];
  });
  const file = vi.fn((filePath: string) => ({
    exists: vi.fn().mockResolvedValue([true]),
    delete: vi.fn().mockResolvedValue(undefined),
    save: vi.fn().mockResolvedValue(undefined),
    copy: vi.fn().mockResolvedValue(undefined),
    move: vi.fn().mockResolvedValue(undefined),
    download: vi.fn().mockResolvedValue([Buffer.from('{}')]),
    getSignedUrl: vi.fn().mockResolvedValue(['https://signed.mock/file']),
    metadata: {},
    name: filePath,
  }));
  return { mockBucketGetFiles: getFiles, mockBucketFile: file };
});

vi.mock('@google-cloud/storage', () => {
  return {
    Storage: class {
      bucket() {
        return {
          getFiles: mockBucketGetFiles,
          file: mockBucketFile,
        };
      }
    },
  };
});

// Admin SDK throws code 7 / default credentials error on every Firestore operation
const permDeniedErr = () => {
  const err: any = new Error('Could not load the default credentials');
  err.code = 7;
  return err;
};

const failingAdminDb = {
  collection: (): any => ({
    doc: () => ({
      get: async () => { throw permDeniedErr(); },
      set: async () => { throw permDeniedErr(); },
      update: async () => { throw permDeniedErr(); },
      delete: async () => { throw permDeniedErr(); },
    }),
    where: () => ({
      select: () => ({ get: async () => { throw permDeniedErr(); } }),
      get: async () => { throw permDeniedErr(); },
    }),
    select: () => ({ get: async () => { throw permDeniedErr(); } }),
    get: async () => { throw permDeniedErr(); },
  }),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => failingAdminDb,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', BOOLEAN: 'BOOLEAN', INTEGER: 'INTEGER' },
}));

const { app } = await import('../../../server');
const { deleteStockPack } = await import('../../server/stockPhotosService');

describe('Stock Photos: GCS ignoreNotFound & Firestore REST fallback sin ADMIN_FALLBACK_PASSWORD', () => {
  beforeEach(() => {
    delete process.env.ADMIN_FALLBACK_PASSWORD;
    vi.clearAllMocks();
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-uid',
      email: 'admin@bafer.local',
    } as any);
  });

  it('deleteStockPack pasa ignoreNotFound: true para no fallar si una foto ya desapareció de GCS', async () => {
    const fileMocks = [
      { name: `${DIR}/01_FRONTAL.jpg`, delete: vi.fn().mockResolvedValue(undefined) },
      { name: `${DIR}/_order.json`, delete: vi.fn().mockResolvedValue(undefined) },
    ];
    const fakeBucket = {
      getFiles: vi.fn().mockResolvedValue([fileMocks]),
      file: vi.fn(),
    } as any;

    const result = await deleteStockPack(fakeBucket, DIR);
    expect(result.deletedCount).toBe(1);
    expect(fileMocks[0].delete).toHaveBeenCalledWith({ ignoreNotFound: true });
    expect(fileMocks[1].delete).toHaveBeenCalledWith({ ignoreNotFound: true });
  });

  it('POST /api/stock-photos/delete-pack usa REST fallback con proyección mask.fieldPaths cuando Admin SDK falla por credenciales', async () => {
    const originalFetch = globalThis.fetch;
    const fetchedUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      fetchedUrls.push(`${init?.method || 'GET'} ${url}`);

      if (url.includes('/documents/users/mock-uid')) {
        return new Response(
          JSON.stringify({
            name: 'projects/p/databases/d/documents/users/mock-uid',
            fields: { role: { stringValue: 'admin' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/documents/settings/role_permissions')) {
        return new Response(JSON.stringify({}), { status: 404 });
      }
      if (url.includes('/documents/appraisals')) {
        return new Response(
          JSON.stringify({
            documents: [
              {
                name: 'projects/p/databases/d/documents/appraisals/app-own',
                fields: {
                  plate: { stringValue: '1111AAA' },
                  photos: {
                    arrayValue: {
                      values: [
                        {
                          mapValue: {
                            fields: {
                              url: {
                                stringValue: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/01_FRONTAL.jpg`)}`,
                              },
                            },
                          },
                        },
                      ],
                    },
                  },
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({}), { status: 404 });
    }) as any;

    try {
      // Sin force: detecta el coche via REST fallback y responde 409 LOTE_EN_USO (no 500)
      const conflictRes = await request(app)
        .post('/api/stock-photos/delete-pack')
        .set('Authorization', 'Bearer mock-token')
        .send({ dirPath: DIR });
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.code).toBe('LOTE_EN_USO');
      expect(conflictRes.body.usedBy).toEqual([{ id: 'app-own', plate: '1111AAA' }]);

      // Verifica que la consulta REST a appraisals usó proyección mask.fieldPaths
      const appraisalsCall = fetchedUrls.find((u) => u.includes('/documents/appraisals'));
      expect(appraisalsCall).toContain('mask.fieldPaths=plate');
      expect(appraisalsCall).toContain('mask.fieldPaths=photos');

      // Con force: true elimina el lote completo via REST + GCS incluso tras fallo de Admin SDK
      const forceRes = await request(app)
        .post('/api/stock-photos/delete-pack')
        .set('Authorization', 'Bearer mock-token')
        .send({ dirPath: DIR, force: true });
      expect({ status: forceRes.status, body: forceRes.body }).toEqual({
        status: 200,
        body: expect.objectContaining({ success: true, deletedCount: 2 }),
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
