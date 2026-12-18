// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

const mockAppraisals = [
  {
    id: 'stock-without-cambio',
    plate: '0111NKS',
    vin: 'JTDKGCGB90A153788',
    brand_model: 'Toyota Yaris Cross',
    car_type: 'COMPRA',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'Toyota Burgos',
    ubicacion: 'CAMPA BURGOS',
    transmission: '', // Missing in DB!
    fuel: '',         // Missing in DB!
    color: 'Blanco Classic',
    pvp_contado: 22000
  },
  {
    id: 'ayvens-vehicle',
    plate: '0125LDP',
    vin: 'VSSZZZKJZLR050754',
    brand_model: 'Seat Arona 1.0 TSI',
    car_type: 'ALD',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: '',
    location: 'Ayvens - Leganés - Madrid',
    transmission: 'Automático',
    fuel: 'Gasolina',
    color: 'Gris',
    pvp_contado: 18000
  },
  {
    // Ficha antigua de renting en appraisals: ya no se publica; el renting sale de renting_ofertas
    id: 'renting-vehicle',
    plate: 'OLD0000',
    vin: 'VINOLD0000',
    brand_model: 'Lexus UX 250h',
    car_type: 'RENTING',
    status: 'comprado',
    portal_status: 'Visible',
    concesionario: 'LEXUS BURGOS',
    ubicacion: 'Campa Central',
    transmission: 'Automático',
    fuel: 'Híbrido',
    color: 'Negro',
    valuation_data: { finalOffer: 28000 }
  },
  {
    id: 'unbought-tasacion',
    plate: '8888TAS',
    vin: 'VINTAS8888',
    brand_model: 'Toyota C-HR',
    car_type: 'TASACION',
    status: 'tasado',
    portal_status: 'Visible',
    concesionario: 'Toyota Burgos',
    ubicacion: 'Toyota Burgos',
    color: 'Rojo'
  }
];

// Ofertas de renting (colección propia renting_ofertas): una es del Lexus UX; otra comparte matrícula con un coche en stock
const mockOfertas = [
  {
    id: '5566KZZ', matricula: '5566KZZ', bastidor: 'VIN5566778899', marca: 'LEXUS', modelo: 'UX', version: '250h Business', color: 'NEGRO',
    fecha_matriculacion: '2023-02-22', anio: '2023', km: 8000, combustible: 'Híbrido', caja_cambios: 'Automático', potencia_cv: 184, potencia_kw: 135, cilindrada_cc: 1987,
    codigo_jato: '1234', pvp: 30000, precio_final: 28000, estado: 'activo', proveedor: 'Ayvens', enlace: 'https://ayvens/x',
    cuotas: [{ meses: 24, km_anio: 10000, cuota: 382 }, { meses: 12, km_anio: 10000, cuota: 423 }, { meses: 12, km_anio: 20000, cuota: 470.5 }],
    fotos: [{ label: 'Trasera', url: 'https://online.ayvens.es/t.jpg' }, { label: 'Diagonal Delantera Derecha', url: 'https://online.ayvens.es/d.jpg' }],
  },
  {
    // Mismo coche que el de stock 0111NKS: sale como renting aparte, sin unirse al de venta
    id: '0111NKS', matricula: '0111NKS', bastidor: 'JTDKGCGB90A153788', marca: 'TOYOTA', modelo: 'YARIS CROSS', version: 'Active', color: 'BLANCO',
    fecha_matriculacion: '2022-05-01', anio: '2022', km: 30000, combustible: 'Híbrido', caja_cambios: 'Automático', potencia_cv: 116, potencia_kw: 85, cilindrada_cc: 1490,
    codigo_jato: '5678', pvp: 21000, precio_final: 21000, estado: 'activo', proveedor: 'Ayvens', enlace: '',
    cuotas: [{ meses: 12, km_anio: 10000, cuota: 300 }], fotos: [],
  },
  // Retirada: no se publica
  { id: '9999RET', matricula: '9999RET', bastidor: 'VIN9', marca: 'KIA', modelo: 'CEED', version: '', color: '', fecha_matriculacion: '2021-01-01', anio: '2021', km: 1, combustible: '', caja_cambios: '', potencia_cv: null, potencia_kw: null, cilindrada_cc: null, codigo_jato: '', pvp: null, precio_final: null, estado: 'retirado', proveedor: 'Ayvens', enlace: '', cuotas: [{ meses: 12, km_anio: 10000, cuota: 200 }], fotos: [] },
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

describe('Export Feeds: Stock Only (inventory.xml) vs Full Export (fullexport.xml)', () => {
  it('GET /export/inventory.xml contains ONLY our stock (excludes Ayvens, Renting, unbought tasaciones)', async () => {
    const res = await request(app).get('/export/inventory.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('xml');

    const xml = res.text;

    // 1. Own stock IS included
    expect(xml).toContain('0111NKS');
    expect(xml).toContain('<ubicacion>Toyota Burgos</ubicacion>');

    // 2. Ayvens (ALD) is EXCLUDED from inventory feed
    expect(xml).not.toContain('0125LDP');

    // 3. Renting is EXCLUDED from inventory feed
    expect(xml).not.toContain('5566KZZ');

    // 4. Unbought customer tasaciones are EXCLUDED
    expect(xml).not.toContain('8888TAS');

    // 5. Strict DB fidelity: No invented values
    expect(xml).toContain('<transmission></transmission>');
    expect(xml).toContain('<fuel></fuel>');
    expect(xml).not.toContain('<concesionario>');
  });

  it('GET /export/fullexport.xml contains ALL (Our Stock + Ayvens + Renting) and excludes unbought tasaciones', async () => {
    const res = await request(app).get('/export/fullexport.xml');
    expect(res.status).toBe(200);

    const xml = res.text;

    // 1. Own stock is included
    expect(xml).toContain('0111NKS');

    // 2. Ayvens is included
    expect(xml).toContain('0125LDP');
    expect(xml).toContain('<ubicacion>Ayvens</ubicacion>');

    // 3. Renting is included, from renting_ofertas, as its own record
    expect(xml).toContain('5566KZZ');
    expect(xml).toContain('<tipo_gestion>renting</tipo_gestion>');
    // la ficha antigua de appraisals ya no se publica
    expect(xml).not.toContain('OLD0000');

    // 4. Unbought customer tasaciones are EXCLUDED
    expect(xml).not.toContain('8888TAS');

    expect(xml).not.toContain('<concesionario>');
  });

  it('GET /export/renting.xml contains ONLY Renting vehicles', async () => {
    const res = await request(app).get('/export/renting.xml');
    expect(res.status).toBe(200);

    const xml = res.text;
    expect(xml).toContain('5566KZZ');
    expect(xml).not.toContain('0125LDP');
    expect(xml).not.toContain('8888TAS');
    expect(xml).not.toContain('OLD0000');
    expect(xml).not.toContain('9999RET'); // retirada
  });

  const registros = (xml: string) => xml.split('<vehicle>').slice(1);
  const registroDe = (xml: string, id: string) => registros(xml).find(r => r.includes(`<id>${id}</id>`)) || '';

  it('un coche en venta y en renting sale en dos registros: el de venta y el de renting, sin unirse (no hay venta_renting)', async () => {
    const xml = (await request(app).get('/export/fullexport.xml')).text;
    expect(xml).not.toContain('venta_renting');

    const delMismoCoche = registros(xml).filter(r => r.includes('<plate>0111NKS</plate>'));
    expect(delMismoCoche).toHaveLength(2);
    const venta = delMismoCoche.find(r => r.includes('<tipo_gestion>venta</tipo_gestion>'))!;
    const renting = delMismoCoche.find(r => r.includes('<tipo_gestion>renting</tipo_gestion>'))!;
    expect(venta).toBeTruthy();
    expect(renting).toBeTruthy();
    // el de venta lleva sus datos de venta y no las cuotas; el de renting, las cuotas y no los datos de venta
    expect(venta).toContain('<pvp_contado>22000</pvp_contado>');
    expect(venta).not.toContain('<renting_options');
    expect(renting).toContain('<renting_options>');
    expect(renting).not.toContain('<pvp_contado>');
    expect(renting).not.toContain('<sociedad>');
    // y cada uno tiene su propio id
    expect(venta).toContain('<id>stock-without-cambio</id>');
    expect(renting).toContain('<id>renting_0111NKS</id>');
  });

  it('el registro de renting lleva todas las combinaciones de cuota en renting_options, ordenadas por duración y kilómetros', async () => {
    const renting = registroDe((await request(app).get('/export/fullexport.xml')).text, 'renting_5566KZZ');
    const opciones = renting.split('<renting_option>').slice(1);
    expect(opciones).toHaveLength(3);
    const valor = (op: string, tag: string) => op.match(new RegExp(`<${tag}>(.*?)</${tag}>`))?.[1];
    expect(opciones.map(o => [valor(o, 'duration'), valor(o, 'kilometres'), valor(o, 'price'), valor(o, 'order'), valor(o, 'slug')])).toEqual([
      ['12', '10000', '423', '1', '10000-anual-12-meses'],
      ['12', '20000', '470.5', '2', '20000-anual-12-meses'],
      ['24', '10000', '382', '3', '10000-anual-24-meses'],
    ]);
    expect(valor(opciones[0], 'kilometres_period')).toBe('yearly');
    expect(valor(opciones[0], 'id')).toBe('5566KZZ-12-10000');
    // datos que el fichero de Ayvens no trae: vacíos
    expect(opciones[0]).toContain('<price_km_extra></price_km_extra>');
    expect(opciones[0]).toContain('<tire_changes></tire_changes>');
    expect(valor(opciones[0], 'default')).toBe('0');
  });

  it('el registro de renting lleva los datos del coche, los dos precios y las fotos con la diagonal delantera derecha primero', async () => {
    const renting = registroDe((await request(app).get('/export/fullexport.xml')).text, 'renting_5566KZZ');
    for (const trozo of ['<brand>LEXUS</brand>', '<model>UX</model>', '<registration_date>2023-02-22</registration_date>', '<kilometers>8000</kilometers>',
      '<power_cv>184</power_cv>', '<power_kw>135</power_kw>', '<engine_cc>1987</engine_cc>', '<pvp>30000</pvp>', '<precio_final>28000</precio_final>', '<price>28000</price>']) {
      expect(renting).toContain(trozo);
    }
    expect(renting.indexOf('d.jpg')).toBeGreaterThan(-1);
    expect(renting.indexOf('d.jpg')).toBeLessThan(renting.indexOf('t.jpg'));
  });

  it('renting.xml usa los mismos registros, con las fotos numeradas', async () => {
    const xml = (await request(app).get('/export/renting.xml')).text;
    expect(xml).toContain('<renting_vehicles>');
    const renting = registroDe(xml, 'renting_5566KZZ');
    expect(renting).toContain('<tipo_gestion>renting</tipo_gestion>');
    expect(renting).toContain('<renting_options>');
    expect(renting).toContain('<foto1>https://online.ayvens.es/d.jpg</foto1>');
    expect(renting).toContain('<foto2>https://online.ayvens.es/t.jpg</foto2>');
    expect(renting).not.toContain('<pictures>');
    expect(registros(xml)).toHaveLength(2); // las dos activas; la retirada no
  });
});
