// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserRole = 'tasador';

const ofertas = [
  { id: '2222BBB', estado: 'activo', marca: 'SEAT', modelo: 'Ibiza', version: 'FR', km: 10, cuotas: [{ meses: 24, km_anio: 10000, cuota: 250 }] },
  { id: '1111AAA', estado: 'activo', marca: 'AUDI', modelo: 'Q2', version: 'Advanced', km: 77840, cuotas: [{ meses: 12, km_anio: 10000, cuota: 423 }, { meses: 24, km_anio: 10000, cuota: 382 }] },
  { id: '3333CCC', estado: 'retirado', marca: 'KIA', modelo: 'Ceed', version: 'GT', km: 5, cuotas: [] },
];

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return { doc: (id: string) => ({ get: async () => ({ exists: id === 'mock-user-id', id, data: () => ({ role: mockUserRole }) }) }) };
    }
    if (colName === 'renting_ofertas') {
      return { get: async () => ({ docs: ofertas.map((o) => ({ id: o.id, data: () => { const { id, ...resto } = o; return resto; } })) }) };
    }
    if (colName === 'settings') {
      return {
        doc: (id: string) => ({
          get: async () => (id === 'renting_ofertas_estado'
            ? { exists: true, id, data: () => ({ aplicada: true, total: 2, fichero: 'Stock.csv' }) }
            : { exists: false, id, data: () => ({}) }),
        }),
      };
    }
    return { doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async () => ({}) }) };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDbInstance,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent: vi.fn() }; } }));

const { app } = await import('../../../server');

describe('GET /api/renting/ofertas', () => {
  beforeEach(() => {
    mockUserRole = 'tasador';
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({ uid: 'mock-user-id', email: 'user@bafer.local' } as any);
  });

  it('rechaza sin sesión (401)', async () => {
    expect((await request(app).get('/api/renting/ofertas')).status).toBe(401);
  });

  it('rechaza a los roles sin permiso para ver Renting (403)', async () => {
    for (const role of ['usuario', 'invitado', 'financiero']) {
      mockUserRole = role;
      const res = await request(app).get('/api/renting/ofertas').set('Authorization', 'Bearer t');
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/Renting/);
    }
  });

  it('devuelve las ofertas activas ordenadas, cuántas hay retiradas y el estado de la última carga', async () => {
    for (const role of ['tasador', 'vendedor', 'admin']) {
      mockUserRole = role;
      const res = await request(app).get('/api/renting/ofertas').set('Authorization', 'Bearer t');
      expect(res.status).toBe(200);
      expect(res.body.ofertas.map((o: any) => o.id)).toEqual(['1111AAA', '2222BBB']);
      expect(res.body.ofertas[0].cuotas).toHaveLength(2);
      expect(res.body.retiradas).toBe(1);
      expect(res.body.estado).toMatchObject({ aplicada: true, total: 2, fichero: 'Stock.csv' });
    }
  });
});
