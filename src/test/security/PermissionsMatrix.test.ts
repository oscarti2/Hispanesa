// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import admin from 'firebase-admin';
import {
  canReadAllAppraisalsDirectlyInFirestore,
  sanitizeAppraisalPayloadForRole,
  stripFinancialFieldsIfUnauthorized,
  hasPermission,
  DEFAULT_ROLE_PERMISSIONS,
} from '../../lib/permissions';

const ALL_ROLES = [
  'admin',
  'tasador-creador',
  'tasador',
  'empleado',
  'vendedor',
  'usuario',
  'invitado',
  'financiero',
  'mantenimiento',
] as const;

const NON_ADMIN_ROLES = ALL_ROLES.filter((r) => r !== 'admin');

let mockUserId = 'uid-actor';
let mockUserRole: string | null = 'admin';
let mockUserBaseRole: string | undefined = undefined;
let mockRolePermissionsOverride: Record<string, any> | null = null;
let mockUserExists = true;

const mockAppraisals: Record<string, any> = {
  'app-own': {
    id: 'app-own',
    plate: '1111OWN',
    vin: 'VINOWN11111111111',
    brand_model: 'Toyota Corolla',
    user_id: 'uid-actor',
    userId: 'uid-actor',
    status: 'pendiente_tasar',
    car_type: 'TASACION',
    from_tasacion: true,
    created_at: '2026-11-20T10:00:00.000Z',
    photos: [],
  },
  'app-other': {
    id: 'app-other',
    plate: '2222OTH',
    vin: 'VINOTH22222222222',
    brand_model: 'Lexus UX',
    user_id: 'uid-someone-else',
    userId: 'uid-someone-else',
    status: 'tasado',
    car_type: 'TASACION',
    from_tasacion: true,
    precio_compra_entrada: 24500,
    valuation_data: { finalOffer: 25000 },
    created_at: '2026-11-21T10:00:00.000Z',
    photos: [],
  },
  'app-stock': {
    id: 'app-stock',
    plate: '3333STK',
    brand_model: 'Toyota Yaris',
    user_id: 'uid-someone-else',
    status: 'comprado',
    bought: true,
    car_type: 'ALD',
    created_at: '2026-11-22T10:00:00.000Z',
    photos: [],
  },
};

vi.mock('@google-cloud/storage', () => ({
  Storage: class {
    bucket() {
      return {
        getFiles: vi.fn(async () => [[]]),
        file: vi.fn((filePath: string) => ({
          exists: vi.fn().mockResolvedValue([true]),
          delete: vi.fn().mockResolvedValue(undefined),
          save: vi.fn().mockResolvedValue(undefined),
          copy: vi.fn().mockResolvedValue(undefined),
          move: vi.fn().mockResolvedValue(undefined),
          download: vi.fn().mockResolvedValue([Buffer.from('{}')]),
          getSignedUrl: vi.fn().mockResolvedValue(['https://signed.mock/file']),
          metadata: {},
          name: filePath,
        })),
      };
    }
  },
}));

const mockDb = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: mockUserExists,
            id,
            data: () =>
              mockUserExists
                ? {
                    role: mockUserRole,
                    ...(mockUserBaseRole ? { base_role: mockUserBaseRole } : {}),
                    email: `${id}@bafer.local`,
                    username: id,
                  }
                : undefined,
          }),
          set: async () => ({}),
          delete: async () => ({}),
        }),
        where: () => ({ get: async () => ({ docs: [] }) }),
        get: async () => ({ docs: [] }),
      };
    }

    if (colName === 'settings') {
      return {
        doc: (id: string) => ({
          get: async () => {
            if (id === 'role_permissions' && mockRolePermissionsOverride) {
              return {
                exists: true,
                id,
                data: () => mockRolePermissionsOverride,
              };
            }
            if (id === 'ald_config') {
              return {
                exists: true,
                id,
                data: () => ({
                  url: 'https://secret-feed.example.com/feed.xml?token=SUPER_SECRET_ALD_TOKEN',
                  enabled: true,
                  schedules: ['08:00'],
                  last_sync: '2026-11-27T08:00:00.000Z',
                }),
              };
            }
            return { exists: false, id, data: () => undefined };
          },
          set: async () => ({}),
        }),
      };
    }

    if (colName === 'appraisals') {
      const makeQuery = (filters: Array<{ field: string; value: any }> = []) => ({
        where: (field: string, _op: any, value: any) => makeQuery([...filters, { field, value }]),
        select: () => makeQuery(filters),
        get: async () => {
          const matched = Object.values(mockAppraisals).filter((item) =>
            filters.every((f) => item[f.field] === f.value)
          );
          return {
            docs: matched.map((a) => ({ id: a.id, data: () => ({ ...a }) })),
          };
        },
      });
      return {
        ...makeQuery(),
        doc: (id: string) => ({
          get: async () => {
            const found = mockAppraisals[id];
            return { exists: Boolean(found), id, data: () => (found ? { ...found } : undefined) };
          },
          set: async () => ({}),
          update: async () => ({}),
          delete: async () => ({}),
        }),
      };
    }

    return {
      doc: (id: string) => ({
        get: async () => ({ exists: false, id, data: () => undefined }),
        set: async () => ({}),
        update: async () => ({}),
        delete: async () => ({}),
      }),
      add: async () => ({ id: 'mock-added-id' }),
      where: () => ({
        get: async () => ({ docs: [] }),
        limit: () => ({ get: async () => ({ docs: [] }) }),
      }),
      orderBy: () => ({
        limit: () => ({ get: async () => ({ docs: [] }) }),
        get: async () => ({ docs: [] }),
      }),
      get: async () => ({ docs: [] }),
    };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDb,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', BOOLEAN: 'BOOLEAN', INTEGER: 'INTEGER' },
}));

const { app } = await import('../../../server');

const asAuth = (req: request.Test) => req.set('Authorization', 'Bearer mock-token');

describe('Matriz completa de permisos pre-despliegue (9 roles + contrato Firestore)', () => {
  beforeEach(() => {
    mockUserId = 'uid-actor';
    mockUserRole = 'admin';
    mockUserExists = true;
    vi.clearAllMocks();

    vi.spyOn(admin.auth(), 'verifyIdToken').mockImplementation(async () => ({
      uid: mockUserId,
      email: `${mockUserId}@bafer.local`,
    } as any));
    vi.spyOn(admin.auth(), 'deleteUser').mockResolvedValue(undefined as any);
    vi.spyOn(admin.auth(), 'getUserByEmail').mockResolvedValue({ uid: 'target-uid' } as any);
    vi.spyOn(admin.auth(), 'createUser').mockResolvedValue({ uid: 'invited-uid' } as any);
  });

  // =========================================================================
  // 1. APPRAISALS API (LIST, COUNTS, DETAIL, CHECK-DUPLICATE)
  // =========================================================================
  describe('Appraisals API (/api/appraisals*)', () => {
    it('rechaza con 401 cualquier petición sin token y con 403 si el usuario no existe en Firestore', async () => {
      expect((await request(app).get('/api/appraisals?page=1&pageSize=10')).status).toBe(401);
      expect((await request(app).get('/api/appraisals/counts')).status).toBe(401);
      expect((await request(app).get('/api/appraisals/app-own')).status).toBe(401);
      expect((await request(app).get('/api/appraisals/check-duplicate?plate=1111OWN')).status).toBe(401);

      mockUserExists = false;
      expect((await asAuth(request(app).get('/api/appraisals?page=1&pageSize=10'))).status).toBe(403);
      expect((await asAuth(request(app).get('/api/appraisals/counts'))).status).toBe(403);
      expect((await asAuth(request(app).get('/api/appraisals/app-own'))).status).toBe(403);
      expect((await asAuth(request(app).get('/api/appraisals/check-duplicate?plate=1111OWN'))).status).toBe(403);
    });

    it('invitado y usuario SOLO ven sus propias tasaciones y reciben 403 en ficha ajena', async () => {
      for (const role of ['invitado', 'usuario'] as const) {
        mockUserRole = role;

        const listRes = await asAuth(request(app).get('/api/appraisals?page=1&pageSize=10&tab=appraisals'));
        expect(listRes.status).toBe(200);
        const ids = (listRes.body.appraisals || []).map((a: any) => a.id);
        expect(ids).toContain('app-own');
        expect(ids).not.toContain('app-other');
        expect(ids).not.toContain('app-stock');

        // Propia -> 200; ajena -> 403
        expect((await asAuth(request(app).get('/api/appraisals/app-own'))).status).toBe(200);
        expect((await asAuth(request(app).get('/api/appraisals/app-other'))).status).toBe(403);

        // check-duplicate sobre matrícula ajena devuelve match resumido SIN precio/tasación y canOverwrite=false
        const dupRes = await asAuth(request(app).get('/api/appraisals/check-duplicate?plate=2222OTH'));
        expect(dupRes.status).toBe(200);
        expect(dupRes.body.duplicate).toBe(true);
        expect(dupRes.body.canOverwrite).toBe(false);
        expect(dupRes.body.match.valuation_data).toBeUndefined();
        expect(dupRes.body.match.precio_compra_entrada).toBeUndefined();
      }
    });

    it('roles con view_all_appraisals (admin, tasador, tasador-creador, empleado, vendedor, financiero, mantenimiento) pueden listar y consultar fichas vía API', async () => {
      const rolesWithViewAll = ALL_ROLES.filter((r) => DEFAULT_ROLE_PERMISSIONS[r].view_all_appraisals);
      for (const role of rolesWithViewAll) {
        mockUserRole = role;
        const pageRes = await asAuth(request(app).get('/api/appraisals?page=1&pageSize=10&tab=appraisals'));
        expect(pageRes.status).toBe(200);
        const detailRes = await asAuth(request(app).get('/api/appraisals/app-other'));
        expect(detailRes.status).toBe(200);
        const dupRes = await asAuth(request(app).get('/api/appraisals/check-duplicate?plate=2222OTH'));
        expect(dupRes.status).toBe(200);
        expect(dupRes.body.duplicate).toBe(true);
        expect(dupRes.body.canOverwrite).toBe(true);
      }
    });
  });

  // =========================================================================
  // 2. MONITORING & SYSTEM ERRORS API
  // =========================================================================
  describe('Monitoring API (/api/monitoring/*)', () => {
    it('exige 401 sin token y 403 para TODOS los roles no-admin en endpoints administrativos', async () => {
      const adminCalls = [
        () => request(app).get('/api/monitoring/errors'),
        () => request(app).patch('/api/monitoring/errors/err-1/status').send({ status: 'resolved' }),
        () => request(app).delete('/api/monitoring/errors/resolved'),
        () => request(app).get('/api/monitoring/settings'),
        () => request(app).post('/api/monitoring/settings').send({ enabled: true }),
        () => request(app).post('/api/monitoring/test-alert').send({}),
      ];

      for (const call of adminCalls) {
        expect((await call()).status).toBe(401);
      }

      for (const role of NON_ADMIN_ROLES) {
        mockUserRole = role;
        for (const call of adminCalls) {
          const res = await asAuth(call());
          expect(res.status, `role=${role} should get 403`).toBe(403);
        }
      }

      // Admin puede leer errores y settings
      mockUserRole = 'admin';
      expect((await asAuth(request(app).get('/api/monitoring/errors'))).status).toBe(200);
      expect((await asAuth(request(app).get('/api/monitoring/settings'))).status).toBe(200);
    });

    it('POST /api/monitoring/client-error exige sesión (401) pero permite reportar errores a cualquier rol autenticado', async () => {
      expect((await request(app).post('/api/monitoring/client-error').send({ category: 'ui', message: 'boom' })).status).toBe(401);

      for (const role of ['vendedor', 'usuario', 'invitado', 'tasador'] as const) {
        mockUserRole = role;
        const res = await asAuth(request(app).post('/api/monitoring/client-error')).send({
          category: 'ui_test',
          message: 'Error desde cliente',
        });
        expect(res.status).toBe(200);
      }
    });
  });

  // =========================================================================
  // 3. ALD / ADMIN JOBS / USERS / RENTING SETTINGS
  // =========================================================================
  describe('ALD, Admin Jobs, Users y Renting Settings', () => {
    it('GET /api/ald/settings oculta la URL con token a todos los no-admin y solo la entrega a admin', async () => {
      expect((await request(app).get('/api/ald/settings')).status).toBe(401);

      for (const role of NON_ADMIN_ROLES) {
        mockUserRole = role;
        const res = await asAuth(request(app).get('/api/ald/settings'));
        expect(res.status).toBe(200);
        expect(res.body.url).toBeUndefined();
        expect(res.body.enabled).toBe(true);
      }

      mockUserRole = 'admin';
      const adminRes = await asAuth(request(app).get('/api/ald/settings'));
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.url).toContain('SUPER_SECRET_ALD_TOKEN');
    });

    it('POST /api/ald/settings, /api/ald/sync, /api/renting/settings, /api/admin/backfill-* y DELETE /api/users/* exigen rol admin (403 al resto)', async () => {
      const adminOnlyEndpoints = [
        () => request(app).post('/api/ald/settings').send({ url: 'https://example.com/feed.xml' }),
        () => request(app).post('/api/ald/sync').send({}),
        () => request(app).post('/api/renting/settings').send({ target_email: 'x@bafer.es' }),
        () => request(app).post('/api/admin/backfill-reserved-portals').send({}),
        () => request(app).post('/api/admin/backfill-sold-portals').send({}),
        () => request(app).delete('/api/users/target-uid'),
        () => request(app).delete('/api/users/by-email/test@bafer.es'),
      ];

      for (const call of adminOnlyEndpoints) {
        expect((await call()).status).toBe(401);
      }

      for (const role of NON_ADMIN_ROLES) {
        mockUserRole = role;
        for (const call of adminOnlyEndpoints) {
          expect((await asAuth(call())).status, `role=${role} should get 403`).toBe(403);
        }
      }
    });

    it('POST /api/users/invite solo permite admin y vendedor por defecto (403 a tasador, usuario, invitado, financiero, mantenimiento, empleado)', async () => {
      expect((await request(app).post('/api/users/invite').send({ emails: 'cli@test.com' })).status).toBe(401);

      for (const role of ['tasador', 'tasador-creador', 'empleado', 'usuario', 'invitado', 'financiero', 'mantenimiento'] as const) {
        mockUserRole = role;
        const res = await asAuth(request(app).post('/api/users/invite')).send({ emails: 'cli@test.com' });
        expect(res.status, `role=${role} should get 403 on invite`).toBe(403);
      }

      // admin y vendedor tienen permiso (si enviamos body vacío responde 400 por validación, nunca 403)
      for (const role of ['admin', 'vendedor'] as const) {
        mockUserRole = role;
        const res = await asAuth(request(app).post('/api/users/invite')).send({ emails: '' });
        expect(res.status, `role=${role} should pass auth middleware`).toBe(400);
      }

      // Si el admin revoca invite_users a vendedor en settings/role_permissions, recibe 403
      mockRolePermissionsOverride = {
        vendedor: { invite_users: false },
        custom_captador: { invite_users: true },
      };
      mockUserRole = 'vendedor';
      expect((await asAuth(request(app).post('/api/users/invite')).send({ emails: 'cli@test.com' })).status).toBe(403);

      // Y un rol personalizado con invite_users: true pasa el middleware
      mockUserRole = 'custom_captador';
      expect((await asAuth(request(app).post('/api/users/invite')).send({ emails: '' })).status).toBe(400);
      mockRolePermissionsOverride = null;
    });

    it('POST /api/appraisals/:id/convert-to-vehicle permite roles personalizados con base_role staff y bloquea base_role admin o no-staff', async () => {
      mockUserRole = 'custom_jefe_vo';
      mockUserBaseRole = 'tasador';
      const okRes = await asAuth(request(app).post('/api/appraisals/app-other/convert-to-vehicle')).send({});
      expect(okRes.status).toBe(200);

      mockUserRole = 'custom_trampa';
      mockUserBaseRole = 'admin';
      const trapRes = await asAuth(request(app).post('/api/appraisals/app-other/convert-to-vehicle')).send({});
      expect(trapRes.status).toBe(403);

      mockUserRole = 'custom_vendedor';
      mockUserBaseRole = 'vendedor';
      const vendRes = await asAuth(request(app).post('/api/appraisals/app-other/convert-to-vehicle')).send({});
      expect(vendRes.status).toBe(403);
      mockUserBaseRole = undefined;
    });
  });

  // =========================================================================
  // 4. STOCK PHOTOS MUTATIONS (ALL 8 ADMIN-ONLY ENDPOINTS)
  // =========================================================================
  describe('Stock Photos Mutations (todos exigen Admin)', () => {
    const mutationRoutes = [
      '/api/stock-photos/upload',
      '/api/stock-photos/save-pack-order',
      '/api/stock-photos/add-photos',
      '/api/stock-photos/delete-photo',
      '/api/stock-photos/update-pack',
      '/api/stock-photos/duplicate-pack',
      '/api/stock-photos/edit-photo',
      '/api/stock-photos/delete-pack',
    ];

    it('rechaza con 401 sin token y con 403 a TODOS los roles no-admin en los 8 endpoints de mutación', async () => {
      for (const route of mutationRoutes) {
        expect((await request(app).post(route).send({})).status, `${route} unauth`).toBe(401);
      }

      for (const role of NON_ADMIN_ROLES) {
        mockUserRole = role;
        for (const route of mutationRoutes) {
          const res = await asAuth(request(app).post(route)).send({});
          expect(res.status, `${route} for ${role}`).toBe(403);
        }
      }
    });
  });

  // =========================================================================
  // 5. SEGUROS & FINANCIACIÓN FULL ROLE MATRIX
  // =========================================================================
  describe('Seguros y Financiación (matriz de los 9 roles)', () => {
    it('solo admin y financiero pueden consultar/gestionar Seguros y Financiación por defecto', async () => {
      const routes = [
        () => request(app).get('/api/seguros/polizas'),
        () => request(app).post('/api/seguros/polizas').send({}),
        () => request(app).get('/api/financiacion/polizas'),
        () => request(app).post('/api/financiacion/polizas').send({}),
      ];

      for (const call of routes) {
        expect((await call()).status).toBe(401);
      }

      const forbiddenRoles = ALL_ROLES.filter((r) => r !== 'admin' && r !== 'financiero');
      for (const role of forbiddenRoles) {
        mockUserRole = role;
        for (const call of routes) {
          expect((await asAuth(call())).status, `role=${role} should get 403`).toBe(403);
        }
      }

      for (const role of ['admin', 'financiero'] as const) {
        mockUserRole = role;
        expect((await asAuth(request(app).get('/api/seguros/polizas'))).status).toBe(200);
        expect((await asAuth(request(app).get('/api/financiacion/polizas'))).status).toBe(200);
      }
    });
  });

  // =========================================================================
  // 6. CONTRATO CLIENTE <-> FIRESTORE.RULES (ANTI-REGRESIÓN PERMISSION_DENIED)
  // =========================================================================
  describe('Contrato cliente <-> firestore.rules (evita PERMISSION_DENIED en producción)', () => {
    it('canReadAllAppraisalsDirectlyInFirestore coincide exactamente con isStaff() || leeTodosLosCoches() en firestore.rules', () => {
      // Roles con lectura global en firestore.rules
      for (const role of ['admin', 'tasador', 'tasador-creador', 'financiero', 'mantenimiento', 'empleado']) {
        expect(canReadAllAppraisalsDirectlyInFirestore(role), role).toBe(true);
      }
      // Roles SIN lectura global en firestore.rules (vendedor tiene view_all_appraisals solo vía API servidor)
      for (const role of ['vendedor', 'usuario', 'invitado', '', undefined]) {
        expect(canReadAllAppraisalsDirectlyInFirestore(role), String(role)).toBe(false);
      }
      // Confirmar la asimetría intencional que causó el bug en producción si se confundían:
      expect(hasPermission(null, 'vendedor', 'view_all_appraisals')).toBe(true);
      expect(canReadAllAppraisalsDirectlyInFirestore('vendedor')).toBe(false);
    });

    it('sanitizeAppraisalPayloadForRole elimina campos bloqueados por firestore.rules para roles no-staff', () => {
      const sample = {
        plate: '1234ABC',
        km: 45000,
        user_id: 'uid-vendedor',
        userId: 'uid-vendedor',
        valuation_data: { finalOffer: 0, marketPrice: 0 },
        final_offer: 12000,
        precio_compra_entrada: 11000,
        precio_coste_final: 11500,
        margen: 2100,
        valor_tasacion: 10800,
        source_appraisal_id: 'appr-1',
        created_at: '2026-11-28T00:00:00Z',
        carfax_data: { ok: true },
      };

      // Create: empleado/vendedor/usuario/invitado no pueden enviar valuation_data/final_offer/source_appraisal_id
      for (const role of ['empleado', 'vendedor', 'usuario', 'invitado']) {
        const sanitizedCreate = sanitizeAppraisalPayloadForRole(sample, role, 'create');
        expect(sanitizedCreate.valuation_data).toBeUndefined();
        expect(sanitizedCreate.final_offer).toBeUndefined();
        expect(sanitizedCreate.source_appraisal_id).toBeUndefined();
        expect(sanitizedCreate.plate).toBe('1234ABC');

        // Update: tampoco pueden enviar campos protegidos por diff().affectedKeys() en appraisals ni vehicles
        const sanitizedUpdate = sanitizeAppraisalPayloadForRole(sample, role, 'update');
        expect(sanitizedUpdate.valuation_data).toBeUndefined();
        expect(sanitizedUpdate.user_id).toBeUndefined();
        expect(sanitizedUpdate.userId).toBeUndefined();
        expect(sanitizedUpdate.final_offer).toBeUndefined();
        expect(sanitizedUpdate.precio_compra_entrada).toBeUndefined();
        expect(sanitizedUpdate.precio_coste_final).toBeUndefined();
        expect(sanitizedUpdate.margen).toBeUndefined();
        expect(sanitizedUpdate.valor_tasacion).toBeUndefined();
        expect(sanitizedUpdate.source_appraisal_id).toBeUndefined();
        expect(sanitizedUpdate.created_at).toBeUndefined();
        expect(sanitizedUpdate.carfax_data).toBeUndefined();
        expect(sanitizedUpdate.km).toBe(45000);
      }

      // Staff conserva valuation_data y campos de precio
      for (const role of ['admin', 'tasador', 'tasador-creador']) {
        const kept = sanitizeAppraisalPayloadForRole(sample, role, 'create');
        expect(kept.valuation_data).toEqual(sample.valuation_data);
      }
    });

    it('src/App.tsx y AppraisalDetailsModal.tsx protegen los fallbacks Firestore y /api/renting/settings', () => {
      const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
      const modalSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/AppraisalDetailsModal.tsx'), 'utf8');

      expect(appSource).toContain('canReadAllAppraisalsDirectlyInFirestore');
      expect(modalSource).toContain('canReadAllAppraisalsDirectlyInFirestore');
      expect(appSource).toContain('sanitizeAppraisalPayloadForRole');
      // fetchRentingSettings debe validar view_renting para evitar 403 en roles sin renting
      expect(appSource).toMatch(/const fetchRentingSettings[\s\S]{0,220}view_renting/);
    });

    it('stripFinancialFieldsIfUnauthorized oculta CAMPOS_FINANCIEROS a usuarios sin permiso financiero', () => {
      const sample = {
        id: 'veh-1',
        plate: '1234ABC',
        pvp_contado: 24900,
        precio_compra_entrada: 19500,
        precio_coste_final: 20400,
        margen: 4500,
        valor_tasacion: 19000,
      };
      const stripped = stripFinancialFieldsIfUnauthorized(sample, { role: 'vendedor', ver_datos_financieros: false });
      expect(stripped.pvp_contado).toBe(24900);
      expect(stripped.precio_compra_entrada).toBeUndefined();
      expect(stripped.precio_coste_final).toBeUndefined();
      expect(stripped.margen).toBeUndefined();
      expect(stripped.valor_tasacion).toBeUndefined();

      const keptAdmin = stripFinancialFieldsIfUnauthorized(sample, { role: 'admin', ver_datos_financieros: false });
      expect(keptAdmin.precio_compra_entrada).toBe(19500);
      expect(keptAdmin.margen).toBe(4500);

      const keptFlag = stripFinancialFieldsIfUnauthorized(sample, { role: 'financiero', ver_datos_financieros: true });
      expect(keptFlag.precio_coste_final).toBe(20400);
    });
  });
});
