import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  buildAppraisalListSummary,
  canUserAccessAppraisal,
  parseAppraisalsPageQuery,
  queryAppraisalsPage,
} from '../../server/appraisalsRepository';

const sampleVehicles = Array.from({ length: 25 }, (_, i) => {
  const num = i + 1;
  const isAld = num <= 5;
  const isCompra = num > 5 && num <= 12;
  const isTasacion = num > 12;
  const createdDate = new Date(Date.UTC(2026, 4, 26 - Math.min(i, 25), 10, 0, 0)).toISOString();
  return {
    id: `veh-${num}`,
    plate: `${String(1000 + num)}ABC`,
    vin: `VIN0000000000${String(num).padStart(4, '0')}`,
    brand_model: num % 2 === 0 ? 'TOYOTA COROLLA' : 'LEXUS UX',
    car_type: isAld ? 'ALD' : isCompra ? 'COMPRA' : 'TASACION',
    status: isAld || isCompra ? 'comprado' : 'tasado',
    bought: isAld || isCompra,
    estado_venta: isAld || isCompra ? 'En venta' : undefined,
    concesionario: isAld ? 'Ayvens' : 'TOYOTA BURGOS',
    sociedad: isAld ? 'Ayvens' : 'BAFER',
    userId: num === 25 ? 'other-user' : 'owner-uid',
    created_at: createdDate,
    maquetadas: isCompra
      ? [
          { label: 'DIAGONAL DELANTERA DERECHA', url: `https://cdn/veh-${num}-diag.jpg` },
          { label: 'TRASERA (PORTADA)', url: `https://cdn/veh-${num}-portada.jpg`, isPortada: true },
        ]
      : [],
    exposition_photos: isCompra
      ? [
          { label: 'DIAGONAL DELANTERA DERECHA', url: `https://cdn/veh-${num}-diag.jpg` },
          { label: 'TRASERA', url: `https://cdn/veh-${num}-portada.jpg` },
        ]
      : [],
    photos: isTasacion
      ? [
          { label: 'Frontal', url: `https://cdn/veh-${num}-frontal.jpg` },
          { label: 'Trasera', url: `https://cdn/veh-${num}-trasera.jpg` },
          { label: 'Interior', url: `https://cdn/veh-${num}-interior.jpg` },
        ]
      : [],
    // Campos pesados que NO deben viajar en el listado paginado
    vehicle_history: Array.from({ length: 50 }, (_, h) => ({ date: createdDate, action: `Evento ${h}` })),
    signatures: { client: 'data:image/png;base64,AAA...', appraiser: 'data:image/png;base64,BBB...' },
    checklist: { tires: 'ok', brakes: 'ok', notes: 'x'.repeat(2000) },
    carfax_data: { rawHtml: '<html>...</html>' },
  };
});

describe('Paginación real en servidor y contadores de appraisals', () => {
  it('buildAppraisalListSummary elimina bloques pesados y conserva la foto marcada como portada', () => {
    const compra = sampleVehicles.find(v => v.car_type === 'COMPRA')!;
    const summary = buildAppraisalListSummary(compra);

    expect(summary._isSummary).toBe(true);
    expect(summary.id).toBe(compra.id);
    expect(summary.plate).toBe(compra.plate);
    // Bloques pesados eliminados
    expect(summary.vehicle_history).toBeUndefined();
    expect(summary.signatures).toBeUndefined();
    expect(summary.checklist).toBeUndefined();
    expect(summary.carfax_data).toBeUndefined();
    // Solo 1 foto de portada respetando la marcada como isPortada en maquetadas
    expect(summary.exposition_photos).toHaveLength(1);
    expect(summary.exposition_photos[0].url).toBe(`https://cdn/${compra.id}-portada.jpg`);
    expect(summary.exposition_photos[0].isPortada).toBe(true);
  });

  it('queryAppraisalsPage pagina de 10 en 10, calcula contadores por pestaña/Ayvens y devuelve filterOptions completos', () => {
    const adminUser = { uid: 'admin-uid', role: 'admin' };
    // En pestaña appraisals (tasaciones): hay 13 tasaciones (veh-13..veh-25)
    const page1 = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'appraisals',
      page: 1,
      pageSize: 10,
    });
    expect(page1.paginated).toBe(true);
    expect(page1.appraisals).toHaveLength(10);
    expect(page1.total).toBe(13);
    expect(page1.totalPages).toBe(2);
    expect(page1.page).toBe(1);
    expect(page1.counts.filteredTotal).toBe(13);
    expect(page1.counts.monthFilteredTotal).toBe(13);
    expect(page1.counts.cochesAyvensEnStock).toBe(5);
    expect(page1.counts.tabs.appraisals).toBe(13);
    expect(page1.counts.tabs.compras).toBe(7);
    expect(page1.counts.tabs.ald).toBe(7); // sin Ayvens por defecto
    expect(page1.filterOptions.brands.map(b => b.value)).toEqual(['Lexus', 'Toyota']);

    const page2 = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'appraisals',
      page: 2,
      pageSize: 10,
    });
    expect(page2.appraisals).toHaveLength(3);
    expect(page2.page).toBe(2);
    // Sin solape entre página 1 y página 2
    const ids1 = new Set(page1.appraisals.map(a => a.id));
    expect(page2.appraisals.every(a => !ids1.has(a.id))).toBe(true);

    // En Stock (ald) incluyendo Ayvens: 7 compras + 5 ALD = 12
    const stockWithAyvens = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'ald',
      incluirAyvens: true,
      page: 1,
      pageSize: 10,
    });
    expect(stockWithAyvens.total).toBe(12);
    expect(stockWithAyvens.appraisals).toHaveLength(10);
    expect(stockWithAyvens.counts.cochesAyvensEnStock).toBe(5);
    expect(stockWithAyvens.counts.filteredTotal).toBe(12);
  });

  it('queryAppraisalsPage filtra por matrícula, marca y mes/año en servidor', () => {
    const adminUser = { uid: 'admin-uid', role: 'admin' };
    const byPlate = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'appraisals',
      plate: '1015',
      page: 1,
      pageSize: 10,
    });
    expect(byPlate.total).toBe(1);
    expect(byPlate.appraisals[0].plate).toBe('1015ABC');

    const byBrand = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'appraisals',
      brands: ['Toyota'],
      page: 1,
      pageSize: 10,
    });
    expect(byBrand.total).toBe(6);
    expect(byBrand.appraisals.every(a => a.brand_model === 'TOYOTA COROLLA')).toBe(true);

    const wrongYear = queryAppraisalsPage(sampleVehicles, adminUser, null, {
      tab: 'appraisals',
      filterYear: '2024',
      page: 1,
      pageSize: 10,
    });
    // filteredTotal mantiene el total antes de mes/año (KPI "Total Tasaciones"), monthFilteredTotal es 0 ("Vehículos Mes")
    expect(wrongYear.counts.filteredTotal).toBe(13);
    expect(wrongYear.counts.monthFilteredTotal).toBe(0);
    expect(wrongYear.appraisals).toHaveLength(0);
  });

  it('parseAppraisalsPageQuery soporta arrays JSON, comas y acota pageSize', () => {
    const parsed = parseAppraisalsPageQuery({
      tab: 'ald',
      page: '3',
      pageSize: '500',
      incluirAyvens: '1',
      brands: JSON.stringify(['Toyota', 'Lexus']),
      concesionarios: 'TOYOTA BURGOS,LEXUS BURGOS',
    });
    expect(parsed.tab).toBe('ald');
    expect(parsed.page).toBe(3);
    expect(parsed.pageSize).toBe(100);
    expect(parsed.incluirAyvens).toBe(true);
    expect(parsed.brands).toEqual(['Toyota', 'Lexus']);
    expect(parsed.concesionarios).toEqual(['TOYOTA BURGOS', 'LEXUS BURGOS']);
  });

  it('canUserAccessAppraisal impide IDOR sobre tasaciones ajenas a vendedores sin view_all_appraisals', () => {
    const vendedor = { uid: 'owner-uid', role: 'vendedor' };
    const perms = {
      vendedor: {
        view_all_appraisals: false,
        view_ald: true,
        view_compras: false,
        view_renting: false,
      },
    };
    const ownTasacion = { id: '1', car_type: 'TASACION', userId: 'owner-uid' };
    const otherTasacion = { id: '2', car_type: 'TASACION', userId: 'other-user' };
    const stockCar = { id: '3', car_type: 'ALD', status: 'comprado', userId: 'other-user' };

    expect(canUserAccessAppraisal(ownTasacion, vendedor, perms)).toBe(true);
    expect(canUserAccessAppraisal(otherTasacion, vendedor, perms)).toBe(false);
    expect(canUserAccessAppraisal(stockCar, vendedor, perms)).toBe(true);
  });
});

describe('HTTP endpoints /api/appraisals (paginado), /api/appraisals/counts y /api/appraisals/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('responde 401 sin autenticación en /api/appraisals/counts y /api/appraisals/:id', async () => {
    const { app } = await import('../../../server');
    const countsRes = await request(app).get('/api/appraisals/counts');
    expect(countsRes.status).toBe(401);

    const detailRes = await request(app).get('/api/appraisals/veh-1');
    expect(detailRes.status).toBe(401);
  });
});
