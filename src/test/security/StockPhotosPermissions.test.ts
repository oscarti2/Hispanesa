// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserRole = 'admin';

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'mock-user-id',
            id,
            data: () => ({ role: mockUserRole }),
          }),
        }),
      };
    }
    return {
      doc: () => ({
        get: async () => ({ exists: false, data: () => ({}) }),
        set: async () => ({}),
      }),
    };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDbInstance,
  FieldValue: {
    serverTimestamp: () => 'mock-timestamp',
  },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
      generateContent: vi.fn(),
    };
  },
}));

vi.mock('../../server/stockPhotosService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/stockPhotosService')>();
  return {
    ...actual,
    savePackCustomOrder: vi.fn(async (_bucket, dirPath, orderedFileNames) =>
      orderedFileNames.map((fileName: string, idx: number) => ({
        fileName,
        path: `${dirPath}/${fileName}`,
        url: `/api/gemini/view-image?path=${encodeURIComponent(`${dirPath}/${fileName}`)}`,
        index: idx + 1,
        tag: idx === 0 ? 'DIAGONAL DELANTERA DERECHA' : 'OTRA',
      }))
    ),
  };
});

const { app } = await import('../../../server');

describe('Stock Photos Endpoints Permissions Verification', () => {
  beforeEach(() => {
    mockUserRole = 'admin';
    vi.clearAllMocks();

    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-user-id',
      email: 'user@bafer.local',
    } as any);
  });

  it('rejects unauthenticated requests to POST /api/stock-photos/save-pack-order with 401', async () => {
    const res = await request(app)
      .post('/api/stock-photos/save-pack-order')
      .send({
        dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE/NEGRO AZABACHE',
        orderedFileNames: ['02.jpg', '01.jpg'],
      });

    expect(res.status).toBe(401);
  });

  it('rejects non-admin roles (tasador, vendedor, financiero) from POST /api/stock-photos/save-pack-order with 403', async () => {
    for (const role of ['tasador', 'vendedor', 'financiero']) {
      mockUserRole = role;
      const res = await request(app)
        .post('/api/stock-photos/save-pack-order')
        .set('Authorization', 'Bearer mock-token')
        .send({
          dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE/NEGRO AZABACHE',
          orderedFileNames: ['02.jpg', '01.jpg'],
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/Admin/i);
    }
  });

  it('allows admin role to persist custom photo order via POST /api/stock-photos/save-pack-order with 200', async () => {
    mockUserRole = 'admin';
    const res = await request(app)
      .post('/api/stock-photos/save-pack-order')
      .set('Authorization', 'Bearer mock-token')
      .send({
        dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE/NEGRO AZABACHE',
        orderedFileNames: ['02.jpg', '01.jpg'],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.photos[0].fileName).toBe('02.jpg');
  });

  it('rejects non-admin roles from POST /api/stock-photos/upload with 403', async () => {
    mockUserRole = 'tasador';
    const res = await request(app)
      .post('/api/stock-photos/upload')
      .set('Authorization', 'Bearer mock-token')
      .send({
        marca: 'TOYOTA',
        modelo: 'AYGO X',
        version: 'LIKE',
        color: 'NEGRO',
        files: [{ base64: 'data:image/jpeg;base64,abc' }],
      });

    expect(res.status).toBe(403);
  });

  it('rejects unauthenticated requests to AI pack endpoints with 401', async () => {
    const r1 = await request(app)
      .post('/api/stock-photos/ai/search-references')
      .send({ marca: 'PEUGEOT', modelo: '208' });
    expect(r1.status).toBe(401);

    const r2 = await request(app)
      .post('/api/stock-photos/ai/generate-photo')
      .send({ mode: 'new_vehicle', marca: 'PEUGEOT', modelo: '208', color: 'AMARILLO', angleTag: 'TRASERA' });
    expect(r2.status).toBe(401);
  });

  it('rejects non-admin roles from AI pack endpoints with 403', async () => {
    for (const role of ['tasador', 'vendedor', 'financiero']) {
      mockUserRole = role;
      const r1 = await request(app)
        .post('/api/stock-photos/ai/search-references')
        .set('Authorization', 'Bearer mock-token')
        .send({ marca: 'PEUGEOT', modelo: '208' });
      expect(r1.status).toBe(403);

      const r2 = await request(app)
        .post('/api/stock-photos/ai/generate-photo')
        .set('Authorization', 'Bearer mock-token')
        .send({ mode: 'new_vehicle', marca: 'PEUGEOT', modelo: '208', color: 'AMARILLO', angleTag: 'TRASERA' });
      expect(r2.status).toBe(403);
    }
  });

  it('validates required parameters for admin calls to AI pack endpoints with 400', async () => {
    mockUserRole = 'admin';
    const r1 = await request(app)
      .post('/api/stock-photos/ai/search-references')
      .set('Authorization', 'Bearer mock-token')
      .send({ marca: 'PEUGEOT' });
    expect(r1.status).toBe(400);

    const r2 = await request(app)
      .post('/api/stock-photos/ai/generate-photo')
      .set('Authorization', 'Bearer mock-token')
      .send({ mode: 'repaint_pack', marca: 'TOYOTA', modelo: 'YARIS CROSS', color: 'AZUL' });
    expect(r2.status).toBe(400);

    const r3 = await request(app)
      .post('/api/stock-photos/ai/generate-photo')
      .set('Authorization', 'Bearer mock-token')
      .send({
        mode: 'repaint_pack',
        marca: 'TOYOTA',
        modelo: 'YARIS CROSS',
        color: 'AZUL NÉBULA',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/01.jpg',
      });
    expect(r3.status).toBe(400);
    expect(String(r3.body?.error || '')).toMatch(/referencia del nuevo color/i);
  });
});
