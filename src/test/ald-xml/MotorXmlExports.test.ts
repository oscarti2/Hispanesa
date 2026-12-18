// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const mockAppraisals = [
  {
    id: 'stock-motor-vehicle-1',
    plate: '1234ABC',
    vin: 'VIN1234567890123',
    brand_model: 'Toyota Yaris 1.5 Hybrid Active Tech',
    car_type: 'COMPRA',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'Toyota Burgos',
    ubicacion: 'Toyota Burgos',
    cv: '116',
    engine_cc: '1490',
    motor: '1.5 Dynamic Force Hybrid',
    doors: '5',
    seats: '5',
    color: 'Blanco',
    car_features: { environmental_badge: 'ECO' },
    argumento: 'Revisado en 150 puntos & garantía',
    observations: 'Nota interna del taller',
    pvp_contado: 19500,
    precio_compra_entrada: 15000,
    iva: 3150
  },
  {
    id: 'ayvens-motor-vehicle-2',
    plate: '5678DEF',
    vin: 'VIN5678901234567',
    brand_model: 'Lexus NX 350h Executive',
    car_type: 'ALD',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'Lexus Burgos',
    ubicacion: 'Lexus Burgos',
    cv: '243',
    engine_cc: '2487',
    motor: '2.5 Hybrid AWD 4x4',
    doors: '5',
    seats: '5',
    color: 'Gris',
    pvp_contado: 45000
  },
  {
    id: 'renting-motor-vehicle-3',
    plate: '5566KZZ',
    vin: 'VIN5566778899',
    brand_model: 'Toyota Corolla 2.0 GR Sport',
    car_type: 'RENTING',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'Toyota Vitoria',
    ubicacion: 'Toyota Vitoria',
    cv: '196',
    engine_cc: '1987',
    motor: '2.0 196H e-CVT',
    doors: '5',
    seats: '5',
    color: 'Rojo Emoción',
    valuation_data: { finalOffer: 28000 }
  },
  // Coches para comprobar la garantía que se publica (misma regla que la ficha)
  { id: 'garantia-lexus', plate: '1111GAR', vin: 'VINGAR0000000001', brand_model: 'Lexus UX 250h Business City', car_type: 'COMPRA', status: 'comprado', portal_status: 'Visible', concesionario: 'Lexus Leon', ubicacion: 'Lexus Leon', reg_date: '2015-01-01', pvp_contado: 30000 },
  { id: 'garantia-otra-marca', plate: '2222GAR', vin: 'VINGAR0000000002', brand_model: 'Seat Ibiza 1.0 TSI', car_type: 'COMPRA', status: 'comprado', portal_status: 'Visible', concesionario: 'Toyota Burgos', ubicacion: 'Toyota Burgos', reg_date: '2019-05-10', pvp_contado: 12000 },
  { id: 'garantia-manual', plate: '3333GAR', vin: 'VINGAR0000000003', brand_model: 'Toyota Aygo X', car_type: 'COMPRA', status: 'comprado', portal_status: 'Visible', concesionario: 'Toyota Burgos', ubicacion: 'Toyota Burgos', reg_date: '2015-01-01', garantia_calculada: 36, pvp_contado: 15000 },
  { id: 'garantia-texto', plate: '4444GAR', vin: 'VINGAR0000000004', brand_model: 'Toyota Yaris Cross', car_type: 'COMPRA', status: 'comprado', portal_status: 'Visible', concesionario: 'Toyota Burgos', ubicacion: 'Toyota Burgos', reg_date: '2015-01-01', garantia: 'Garantía Oficial', pvp_contado: 21000 }
];

// Oferta de renting (colección propia renting_ofertas)
const mockOfertas = [
  {
    id: '5566KZZ', matricula: '5566KZZ', bastidor: 'VIN5566778899', marca: 'TOYOTA', modelo: 'COROLLA', version: '2.0 GR Sport', color: 'ROJO', fecha_matriculacion: '2023-06-01', anio: '2023',
    km: 20000, combustible: 'Híbrido', caja_cambios: 'Automático', potencia_cv: 196, potencia_kw: 144, cilindrada_cc: 1987, codigo_jato: '', pvp: 28000, precio_final: 28000,
    estado: 'activo', proveedor: 'Ayvens', enlace: '', cuotas: [{ meses: 12, km_anio: 10000, cuota: 423 }, { meses: 24, km_anio: 10000, cuota: 382 }], fotos: [],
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

describe('Motor in XML Feeds Export', () => {
  it('includes <motor> tag in GET /export/inventory.xml', async () => {
    const res = await request(app).get('/export/inventory.xml');
    expect(res.status).toBe(200);
    // Los textos descriptivos se publican en mayúsculas (src/lib/textoVehiculo.ts)
    expect(res.text).toContain('<engine_cc>1490</engine_cc>');
    expect(res.text).toContain('<motor>1.5 DYNAMIC FORCE HYBRID</motor>');
  });

  it('includes <motor> tag in GET /export/fullexport.xml', async () => {
    const res = await request(app).get('/export/fullexport.xml');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<motor>1.5 DYNAMIC FORCE HYBRID</motor>');
    expect(res.text).toContain('<motor>2.5 HYBRID AWD 4X4</motor>');
  });

  it('no publica el precio de compra ni el IVA en los feeds de inventario y completo', async () => {
    for (const url of ['/export/inventory.xml', '/export/fullexport.xml']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      const valores = [...res.text.matchAll(/<purchase_price>(.*?)<\/purchase_price>/g)].map(m => m[1]);
      expect(valores.length).toBeGreaterThan(0);
      expect(valores.every(v => v === '0')).toBe(true);
      const ivas = [...res.text.matchAll(/<iva>(.*?)<\/iva>/g)].map(m => m[1]);
      expect(ivas.length).toBeGreaterThan(0);
      expect(ivas.every(v => v === '0')).toBe(true);
    }
  });

  it('publica la Etiqueta DGT del coche como <etiqueta_dgt> en los feeds de inventario y completo', async () => {
    for (const url of ['/export/inventory.xml', '/export/fullexport.xml']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain('<etiqueta_dgt>ECO</etiqueta_dgt>');
    }
  });

  it('el coche sin Etiqueta DGT en su ficha sale con <etiqueta_dgt> vacío', async () => {
    const res = await request(app).get('/export/fullexport.xml');
    expect(res.text).toContain('<etiqueta_dgt></etiqueta_dgt>');
  });

  it('publica el Argumento Comercial en <comments> y nunca las observaciones internas', async () => {
    for (const url of ['/export/inventory.xml', '/export/fullexport.xml']) {
      const res = await request(app).get(url);
      expect(res.text).toContain('<comments><![CDATA[Revisado en 150 puntos & garantía]]></comments>');
      expect(res.text).not.toContain('Nota interna del taller');
    }
  });

  it('publica la garantía de la ficha y no "12 meses" fijos', async () => {
    const garantiaDe = (xml: string, matricula: string) => {
      const bloque = xml.split('<vehicle>').find(b => b.includes(`<plate>${matricula}</plate>`)) || '';
      return {
        garantia: bloque.match(/<garantia>(.*?)<\/garantia>/)?.[1],
        guarantee: bloque.match(/<guarantee>(.*?)<\/guarantee>/)?.[1]
      };
    };
    for (const url of ['/export/inventory.xml', '/export/fullexport.xml']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      // Lexus matriculado hace más de 3 años: 24 meses
      expect(garantiaDe(res.text, '1111GAR')).toEqual({ garantia: '24 meses', guarantee: '24 meses' });
      // Marca general: la garantía por defecto de la configuración (24 de fábrica en las pruebas)
      expect(garantiaDe(res.text, '2222GAR')).toEqual({ garantia: '24 meses', guarantee: '24 meses' });
      // Meses fijados a mano en la ficha
      expect(garantiaDe(res.text, '3333GAR')).toEqual({ garantia: '36 meses', guarantee: '36 meses' });
      // El texto que alguien guardó en el campo garantia se respeta
      expect(garantiaDe(res.text, '4444GAR')).toEqual({ garantia: 'Garantía Oficial', guarantee: 'Garantía Oficial' });
      // Un Toyota sin garantía guardada ya no sale con "12 meses" por defecto
      expect(garantiaDe(res.text, '1234ABC').garantia).not.toBe('12 meses');
    }
  });

  it('GET /export/renting.xml sale de las ofertas de renting y lleva sus cuotas en renting_options', async () => {
    const res = await request(app).get('/export/renting.xml');
    expect(res.status).toBe(200);
    expect(res.text).toContain('<plate>5566KZZ</plate>');
    expect(res.text).toContain('<engine_cc>1987</engine_cc>');
    expect(res.text).toContain('<renting_options>');
    expect(res.text.match(/<renting_option>/g)).toHaveLength(2);
    // la ficha antigua de renting de appraisals (que tenía <motor>) ya no se publica
    expect(res.text).not.toContain('196H');
  });
});
