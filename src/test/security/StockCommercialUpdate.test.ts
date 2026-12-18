// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_METADATA,
  hasPermission,
} from '../../lib/permissions';
import {
  fetchAldFeedXmlWithRetry,
  isTransientAldFeedError,
} from '../../server/routes/aldSyncRoutes';

let mockUserRole = 'vendedor';
let mockRolePermissionsDoc: Record<string, any> | null = null;
const mockAppraisals = new Map<string, Record<string, any>>();
const mockUpdates: Array<{ id: string; data: Record<string, any> }> = [];

function buildAppraisalQuery(filters: Array<{ field: string; op: string; value: any }> = []) {
  return {
    where: (field: string, op: string, value: any) =>
      buildAppraisalQuery([...filters, { field, op, value }]),
    get: async () => {
      const docs: any[] = [];
      for (const [id, data] of mockAppraisals.entries()) {
        const match = filters.every((f) => f.op === '==' && data[f.field] === f.value);
        if (match) {
          docs.push({ id, exists: true, data: () => ({ ...data }) });
        }
      }
      return { docs, empty: docs.length === 0, size: docs.length };
    },
  };
}

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'mock-user-id',
            id,
            data: () => ({
              role: mockUserRole,
              username: 'Paula Gárgoles',
              email: 'paula.gargoles@grupobafer.com',
            }),
          }),
        }),
      };
    }
    if (colName === 'settings') {
      return {
        doc: (docId: string) => ({
          get: async () => ({
            exists: docId === 'role_permissions' && mockRolePermissionsDoc !== null,
            data: () => (docId === 'role_permissions' && mockRolePermissionsDoc ? mockRolePermissionsDoc : {}),
          }),
        }),
      };
    }
    if (colName === 'appraisals') {
      return {
        ...buildAppraisalQuery(),
        doc: (id: string) => ({
          get: async () => {
            const found = mockAppraisals.get(id);
            return {
              exists: Boolean(found),
              id,
              data: () => (found ? { ...found } : undefined),
            };
          },
          update: async (payload: Record<string, any>) => {
            const existing = mockAppraisals.get(id) || {};
            mockUpdates.push({ id, data: payload });
            mockAppraisals.set(id, { ...existing, ...payload });
          },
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

const { app } = await import('../../../server');

describe('Permiso configurable manage_stock_sales, PATCH /api/appraisals/:id/stock-commercial y ALD retry', () => {
  beforeEach(() => {
    mockUserRole = 'vendedor';
    mockRolePermissionsDoc = null;
    mockAppraisals.clear();
    mockUpdates.length = 0;
    vi.clearAllMocks();

    mockAppraisals.set('stock_9026NMH', {
      status: 'comprado',
      car_type: 'COMPRA',
      source: 'DEMO',
      origin_tab: 'compras',
      plate: '9026NMH',
      vin: 'VNK1234567890DEMO',
      portal_status: 'Visible',
      sociedad: 'BAFER HISPANESA',
      bought: true,
      precio_compra_entrada: 18500,
    });
    mockAppraisals.set('ald_9026NMH', {
      status: 'comprado',
      car_type: 'ALD',
      plate: '9026NMH',
      vin: 'VNK1234567890DEMO',
      bought: true,
    });
    mockAppraisals.set('tasacion_ajena', {
      status: 'pendiente_tasar',
      car_type: 'TASACION',
      userId: 'other-user-uid',
      user_id: 'other-user-uid',
      plate: '1111AAA',
    });
    mockAppraisals.set('renting_1', {
      status: 'comprado',
      car_type: 'RENTING',
      source: 'renting_gmail',
      plate: '2222BBB',
    });

    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-user-id',
      email: 'paula.gargoles@grupobafer.com',
    } as any);
  });

  it('define manage_stock_sales activo por defecto solo para quienes ya podían editar Stock (admin, tasador-creador, tasador, mantenimiento)', () => {
    expect(PERMISSION_METADATA.manage_stock_sales.label).toBe('Gestionar Reservas y Ventas en Stock');

    for (const role of ['admin', 'tasador-creador', 'tasador', 'mantenimiento'] as const) {
      expect(DEFAULT_ROLE_PERMISSIONS[role].manage_stock_sales).toBe(true);
      expect(hasPermission(null, role, 'manage_stock_sales')).toBe(true);
    }

    for (const role of ['vendedor', 'empleado', 'financiero', 'usuario', 'invitado'] as const) {
      expect(DEFAULT_ROLE_PERMISSIONS[role].manage_stock_sales).toBe(false);
      expect(hasPermission(null, role, 'manage_stock_sales')).toBe(false);
    }

    // Invitado jamás puede recibir manage_stock_sales aunque se fuerce en config
    expect(hasPermission({ invitado: { manage_stock_sales: true } }, 'invitado', 'manage_stock_sales')).toBe(false);
    // Vendedor SÍ lo obtiene si el admin marca el check en ajustes
    expect(hasPermission({ vendedor: { manage_stock_sales: true } }, 'vendedor', 'manage_stock_sales')).toBe(true);
  });

  it('rechaza con 401 si no hay token de autenticación', async () => {
    const res = await request(app)
      .patch('/api/appraisals/stock_9026NMH/stock-commercial')
      .send({ is_reserved: true });

    expect(res.status).toBe(401);
  });

  it('rechaza con 403 por defecto a vendedor, empleado, financiero, usuario e invitado cuando no tienen el check activo', async () => {
    for (const role of ['vendedor', 'empleado', 'financiero', 'usuario', 'invitado']) {
      mockUserRole = role;
      const res = await request(app)
        .patch('/api/appraisals/stock_9026NMH/stock-commercial')
        .set('Authorization', 'Bearer valid-token')
        .send({ is_reserved: true });

      expect(res.status).toBe(403);
    }
    expect(mockUpdates).toHaveLength(0);
  });

  it('permite por defecto a admin, tasador, tasador-creador y mantenimiento actualizar reservas en Stock', async () => {
    for (const role of ['admin', 'tasador', 'tasador-creador', 'mantenimiento']) {
      mockUserRole = role;
      const res = await request(app)
        .patch('/api/appraisals/stock_9026NMH/stock-commercial')
        .set('Authorization', 'Bearer valid-token')
        .send({ is_reserved: true, estado_venta: 'Reservado' });

      expect(res.status).toBe(200);
    }
  });

  it('cuando el admin activa manage_stock_sales para vendedor, permite reservar Stock y descarta campos protegidos', async () => {
    mockUserRole = 'vendedor';
    mockRolePermissionsDoc = { vendedor: { view_ald: true, manage_stock_sales: true } };

    const res = await request(app)
      .patch('/api/appraisals/stock_9026NMH/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({
        is_reserved: true,
        reservation_date: '2026-11-27',
        reservation_seller_id: 'mock-user-id',
        estado_venta: 'Reservado',
        portal_status: 'Reservado',
        facilitea: true,
        // Campos prohibidos que deben ser ignorados por el servidor
        valuation_data: { finalOffer: 99999 },
        final_offer: 99999,
        precio_compra_entrada: 1,
        userId: 'mock-user-id',
        user_id: 'mock-user-id',
        plate: 'HACKED',
        carfax_data: { hacked: true },
      });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(mockUpdates).toHaveLength(1);

    const written = mockUpdates[0].data;
    expect(written.is_reserved).toBe(true);
    expect(written.reservation_date).toBe('2026-11-27');
    expect(written.estado_venta).toBe('Reservado');
    expect(written.portal_status).toBe('Reservado');
    expect(written.facilitea).toBe(true);
    expect(Array.isArray(written.vehicle_history)).toBe(true);
    expect(written.vehicle_history.length).toBe(1);

    // Ningún campo protegido puede haberse escrito
    expect(written.valuation_data).toBeUndefined();
    expect(written.final_offer).toBeUndefined();
    expect(written.precio_compra_entrada).toBeUndefined();
    expect(written.userId).toBeUndefined();
    expect(written.user_id).toBeUndefined();
    expect(written.plate).toBeUndefined();
    expect(written.carfax_data).toBeUndefined();
  });

  it('aun con manage_stock_sales activo, rechaza con 403 sobre tasaciones pendientes ajenas o Renting', async () => {
    mockUserRole = 'vendedor';
    mockRolePermissionsDoc = { vendedor: { view_ald: true, manage_stock_sales: true } };

    const resTasacion = await request(app)
      .patch('/api/appraisals/tasacion_ajena/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({ is_reserved: true });
    expect(resTasacion.status).toBe(403);

    const resRenting = await request(app)
      .patch('/api/appraisals/renting_1/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({ is_reserved: true });
    expect(resRenting.status).toBe(403);

    expect(mockUpdates).toHaveLength(0);
  });

  it('cuando el admin activa manage_stock_sales para vendedor, permite registrar venta y sincroniza ficha ALD espejo', async () => {
    mockUserRole = 'vendedor';
    mockRolePermissionsDoc = { vendedor: { view_ald: true, manage_stock_sales: true } };

    const res = await request(app)
      .patch('/api/appraisals/stock_9026NMH/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({
        status: 'vendido',
        vendido: true,
        sold_date: '2026-11-27',
        fecha_venta: '2026-11-27',
        sale_price: 22900,
        comprador_nombre: 'Cliente Prueba',
        estado_venta: 'Vendido',
        portal_status: 'No Visible',
      });

    expect(res.status).toBe(200);
    expect(mockAppraisals.get('stock_9026NMH')?.status).toBe('vendido');
    expect(mockAppraisals.get('stock_9026NMH')?.sale_price).toBe(22900);
    expect(mockAppraisals.get('ald_9026NMH')?.status).toBe('vendido');
  });

  it('rechaza con 400 estados no permitidos o payloads sin campos comerciales válidos', async () => {
    mockUserRole = 'vendedor';
    mockRolePermissionsDoc = { vendedor: { view_ald: true, manage_stock_sales: true } };

    const badStatus = await request(app)
      .patch('/api/appraisals/stock_9026NMH/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({ status: 'pendiente_tasar' });
    expect(badStatus.status).toBe(400);

    const noAllowedFields = await request(app)
      .patch('/api/appraisals/stock_9026NMH/stock-commercial')
      .set('Authorization', 'Bearer valid-token')
      .send({ plate: '9999ZZZ', precio_compra_entrada: 500 });
    expect(noAllowedFields.status).toBe(400);
  });

  it('fetchAldFeedXmlWithRetry reintenta errores transitorios (aborted/timeout/503) y no reintenta 429', async () => {
    expect(isTransientAldFeedError({ message: 'Error: aborted', code: 'ECONNABORTED' })).toBe(true);
    expect(isTransientAldFeedError({ response: { status: 503 } })).toBe(true);
    expect(isTransientAldFeedError({ response: { status: 429 } })).toBe(false);
    expect(isTransientAldFeedError({ response: { status: 404 } })).toBe(false);

    const mockGet = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('aborted'), { code: 'ECONNABORTED' }))
      .mockResolvedValueOnce({ data: '<root><vehicle /></root>' });

    const xml = await fetchAldFeedXmlWithRetry('https://exports.inventario.pro/test', {
      httpGet: mockGet as any,
      retryDelaysMs: [0, 0],
    });
    expect(xml).toBe('<root><vehicle /></root>');
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet.mock.calls[0][1].timeout).toBe(90000);

    const mockGet429 = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Too Many Requests'), { response: { status: 429 } }));
    await expect(
      fetchAldFeedXmlWithRetry('https://exports.inventario.pro/test', {
        httpGet: mockGet429 as any,
        retryDelaysMs: [0, 0],
      })
    ).rejects.toThrow('Too Many Requests');
    expect(mockGet429).toHaveBeenCalledTimes(1);
  });
});
