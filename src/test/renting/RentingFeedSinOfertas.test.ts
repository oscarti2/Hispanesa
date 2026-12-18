// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

// Ninguna oferta de renting cargada (por ejemplo, antes de la primera carga tras desplegar)
const mockAppraisals = [
  { id: 'stock-1', plate: '1234ABC', vin: 'VIN1234567890123', brand_model: 'Toyota Yaris', car_type: 'COMPRA', status: 'comprado', portal_status: 'Visible', concesionario: 'Toyota Burgos', pvp_contado: 19500 },
];

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: (colName: string) => ({
      doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async () => {} }),
      where: () => ({ get: async () => ({ docs: mockAppraisals.map(a => ({ id: a.id, data: () => a })) }) }),
      get: async () => ({ docs: colName === 'renting_ofertas' ? [] : mockAppraisals.map(a => ({ id: a.id, data: () => a })) }),
    }),
  }),
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent: vi.fn() }; } }));

const { app } = await import('../../../server');

describe('Feeds sin ofertas de renting cargadas', () => {
  it('renting.xml responde 503 en lugar de publicar una lista vacía (un portal podría retirar todos los anuncios)', async () => {
    const res = await request(app).get('/export/renting.xml');
    expect(res.status).toBe(503);
    expect(res.text).toContain('<error>');
    expect(res.text).not.toContain('<renting_vehicles>');
  });

  it('el feed completo sigue publicando los coches en venta, sin registros de renting', async () => {
    const res = await request(app).get('/export/fullexport.xml');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<plate>1234ABC</plate>');
    expect(res.text).toContain('<tipo_gestion>venta</tipo_gestion>');
    expect(res.text).not.toContain('<tipo_gestion>renting</tipo_gestion>');
  });
});
