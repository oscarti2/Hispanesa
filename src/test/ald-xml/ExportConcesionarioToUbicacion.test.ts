// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const mockAppraisals = [
  {
    id: 'appraisal-1',
    plate: '9911LXR',
    vin: 'JTDKBABB60A063654',
    brand_model: 'Toyota Yaris Cross',
    car_type: 'COMPRA',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'Toyota Burgos',
    ubicacion: 'Campa Burgos',
    coche_asignado_a: 'CAMPA BURGOS',
    sociedad: 'AutoBafer S.L.',
    fecha_entrada: '2026-03-31',
    origen: 'Particular',
    estado_coche: 'Venta',
    year: '2023',
    km: 15000,
    fuel: 'Híbrido',
    pvp_contado: 22500
  },
  {
    id: 'renting-1',
    plate: '5566KZZ',
    vin: 'VIN5566778899',
    brand_model: 'Lexus UX 250h',
    car_type: 'RENTING',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'LEXUS BURGOS',
    ubicacion: 'Campa Central',
    year: '2024',
    km: 8000,
    fuel: 'Híbrido',
    valuation_data: { finalOffer: 28000 }
  }
];

// Oferta de renting (colección propia): no son coches propios y no están asociados a ningún concesionario
const mockOfertas = [
  {
    id: '5566KZZ', matricula: '5566KZZ', bastidor: 'VIN5566778899', marca: 'LEXUS', modelo: 'UX', version: '250h', color: 'NEGRO', fecha_matriculacion: '2024-01-10', anio: '2024',
    km: 8000, combustible: 'Híbrido', caja_cambios: 'Automático', potencia_cv: 184, potencia_kw: 135, cilindrada_cc: 1987, codigo_jato: '', pvp: 30000, precio_final: 28000,
    estado: 'activo', proveedor: 'Ayvens', enlace: '', cuotas: [{ meses: 12, km_anio: 10000, cuota: 423 }], fotos: [],
  },
];

vi.mock('firebase-admin/firestore', () => {
  return {
    getFirestore: () => ({
      collection: (colName: string) => ({
        doc: () => ({
          get: async () => ({ exists: false, data: () => ({}) }),
          set: async () => {}
        }),
        where: () => ({
          get: async () => ({
            docs: mockAppraisals.map(a => ({
              id: a.id,
              data: () => a
            }))
          })
        }),
        get: async () => ({
          docs: (colName === 'renting_ofertas' ? mockOfertas : mockAppraisals).map((a: any) => ({
            id: a.id,
            data: () => a
          }))
        })
      })
    }),
    FieldValue: {
      serverTimestamp: () => 'mock-timestamp'
    }
  };
});

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  }
}));

const { app } = await import('../../../server');

describe('XML Export Feeds: Concesionario as Ubicacion and Internal Location Removal', () => {
  it('GET /export/inventory.xml outputs dealership under <ubicacion> and excludes <concesionario> and campa', async () => {
    const res = await request(app).get('/export/inventory.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('xml');

    const xml = res.text;

    // Must output commercial dealership as <ubicacion>
    expect(xml).toContain('<ubicacion>Toyota Burgos</ubicacion>');

    // Must NOT have <concesionario> tag
    expect(xml).not.toContain('<concesionario>');
    expect(xml).not.toContain('</concesionario>');

    // Must NOT export internal campa location under <ubicacion>
    expect(xml).not.toContain('<ubicacion>Campa Burgos</ubicacion>');
    expect(xml).not.toContain('<ubicacion>CAMPA BURGOS</ubicacion>');
  });

  it('GET /export/fullexport.xml outputs dealership under <ubicacion> and excludes <concesionario>', async () => {
    const res = await request(app).get('/export/fullexport.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('xml');

    const xml = res.text;

    expect(xml).toContain('<ubicacion>Toyota Burgos</ubicacion>');
    expect(xml).not.toContain('<concesionario>');
    expect(xml).not.toContain('Campa Burgos');
  });

  it('GET /export/renting.xml: los coches de renting no están asociados a ningún concesionario (ni <ubicacion> ni <concesionario>)', async () => {
    const res = await request(app).get('/export/renting.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('xml');

    const xml = res.text;

    expect(xml).toContain('<plate>5566KZZ</plate>');
    expect(xml).not.toContain('<ubicacion>');
    expect(xml).not.toContain('<delegacion>');
    expect(xml).not.toContain('<concesionario>');
    // la ficha antigua de renting de appraisals (con su concesionario) ya no se publica
    expect(xml).not.toContain('Lexus Burgos');
    expect(xml).not.toContain('Campa Central');
  });

  it('GET /export/fullexport.xml: el registro de renting tampoco lleva concesionario', async () => {
    const xml = (await request(app).get('/export/fullexport.xml')).text;
    const renting = xml.split('<vehicle>').find(r => r.includes('<tipo_gestion>renting</tipo_gestion>')) || '';
    expect(renting).toContain('<plate>5566KZZ</plate>');
    expect(renting).not.toContain('<ubicacion>');
    expect(renting).not.toContain('<delegacion>');
  });
});
