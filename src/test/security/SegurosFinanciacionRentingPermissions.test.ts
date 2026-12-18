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
    if (colName === 'settings') {
      return {
        doc: (id: string) => ({
          get: async () => (id === 'role_permissions' || id === 'renting_ofertas_estado'
            ? { exists: true, id, data: () => ({ view_seguros: true, manage_seguros: true, view_financiacion: true, manage_financiacion: true, view_renting: true, aplicada: true, total: 1 }) }
            : { exists: false, id, data: () => ({}) }),
        }),
      };
    }
    return {
      get: async () => ({ docs: [] }),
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

const { app } = await import('../../../server');

describe('Seguros, Financiación and Renting Permissions & Routes', () => {
  beforeEach(() => {
    mockUserRole = 'financiero';
    vi.clearAllMocks();

    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-user-id',
      email: 'financiero@bafer.local',
    } as any);
  });

  it('rejects unauthenticated requests to GET /api/seguros/polizas with 401', async () => {
    const res = await request(app).get('/api/seguros/polizas');
    expect(res.status).toBe(401);
  });

  it('allows financiero role to access GET /api/seguros/polizas and GET /api/financiacion/polizas', async () => {
    mockUserRole = 'financiero';
    const resSeguros = await request(app)
      .get('/api/seguros/polizas')
      .set('Authorization', 'Bearer mock-token');
    expect(resSeguros.status).toBe(200);

    const resFin = await request(app)
      .get('/api/financiacion/polizas')
      .set('Authorization', 'Bearer mock-token');
    expect(resFin.status).toBe(200);
  });

  it('rejects unauthorized role (usuario) from GET /api/seguros/polizas with 403', async () => {
    mockUserRole = 'usuario';
    const res = await request(app)
      .get('/api/seguros/polizas')
      .set('Authorization', 'Bearer mock-token');
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Seguros/i);
  });

  it('rejects financiero role from GET /api/renting/ofertas with 403 because financial role does not have view_renting by default', async () => {
    mockUserRole = 'financiero';
    const res = await request(app)
      .get('/api/renting/ofertas')
      .set('Authorization', 'Bearer mock-token');
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Renting/i);
  });

  it('allows tasador role to access GET /api/renting/ofertas', async () => {
    mockUserRole = 'tasador';
    const res = await request(app)
      .get('/api/renting/ofertas')
      .set('Authorization', 'Bearer mock-token');
    expect(res.status).toBe(200);
  });
});
