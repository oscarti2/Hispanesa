// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserRole = 'admin';

const mockAppraisals = [
  {
    id: 'appr-1',
    ref: { update: vi.fn().mockResolvedValue(undefined) },
    data: () => ({
      plate: '1111AAA',
      portal_status: 'Reservado',
      estado_venta: 'En venta',
      is_reserved: false
    })
  },
  {
    id: 'appr-2',
    ref: { update: vi.fn().mockResolvedValue(undefined) },
    data: () => ({
      plate: '2222BBB',
      portal_status: 'Reservado',
      estado_venta: 'Reservado',
      is_reserved: true
    })
  }
];

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: () => ({
          get: async () => ({
            exists: true,
            id: 'mock-user-id',
            data: () => ({ role: mockUserRole })
          })
        })
      };
    }
    if (colName === 'appraisals') {
      return {
        where: (field: string, op: string, val: any) => ({
          get: async () => {
            if (field === 'portal_status' && op === '==' && val === 'Reservado') {
              return { docs: mockAppraisals };
            }
            return { docs: [] };
          }
        }),
        get: async () => ({ docs: mockAppraisals })
      };
    }
    return {
      doc: () => ({
        get: async () => ({ exists: false }),
        set: async () => ({})
      })
    };
  }
};

vi.mock('firebase-admin/firestore', () => {
  return {
    getFirestore: () => mockDbInstance,
    FieldValue: {
      serverTimestamp: () => 'mock-timestamp'
    }
  };
});

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: vi.fn()
      };
    }
  };
});

const { app, backfillReservedPortalStatusForDb, backfillReservedPortalStatus } = await import('../../../server');

describe('Backfill Reserved Portals Function & Permissions', () => {
  beforeEach(() => {
    mockUserRole = 'admin';
    vi.clearAllMocks();
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-user-id',
      email: 'admin@bafer.local'
    } as any);
  });

  describe('backfillReservedPortalStatusForDb logic', () => {
    it('finds vehicles with portal_status="Reservado" and updates them to "No Visible" and estado_venta="Reservado"', async () => {
      const result = await backfillReservedPortalStatusForDb('baffer-test');
      expect(result.dbId).toBe('baffer-test');
      expect(result.updated).toBe(2);

      // Verify each mock appraisal document had ref.update called with correct fields
      for (const appr of mockAppraisals) {
        expect(appr.ref.update).toHaveBeenCalledWith(
          expect.objectContaining({
            portal_status: 'No Visible',
            estado_venta: 'Reservado',
            is_reserved: true
          })
        );
      }
    });

    it('runs across multiple databases when called via backfillReservedPortalStatus', async () => {
      const results = await backfillReservedPortalStatus(['baffer-test', 'baffer-main']);
      expect(results).toHaveLength(2);
      expect(results[0].dbId).toBe('baffer-test');
      expect(results[1].dbId).toBe('baffer-main');
    });
  });

  describe('Permissions on POST /api/admin/backfill-reserved-portals', () => {
    it('rejects unauthenticated requests with 401 Unauthorized', async () => {
      const response = await request(app)
        .post('/api/admin/backfill-reserved-portals')
        .send({});

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error');
    });

    it('rejects non-admin users (e.g. usuario) with 403 Forbidden', async () => {
      mockUserRole = 'usuario';

      const response = await request(app)
        .post('/api/admin/backfill-reserved-portals')
        .set('Authorization', 'Bearer mock-user-token')
        .send({});

      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Permisos insuficientes');
    });

    it('allows admin users with 200 OK and returns backfill results', async () => {
      mockUserRole = 'admin';

      const response = await request(app)
        .post('/api/admin/backfill-reserved-portals')
        .set('Authorization', 'Bearer mock-admin-token')
        .send({ targetDbs: ['baffer-test'] });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.results).toBeInstanceOf(Array);
      expect(response.body.results[0].dbId).toBe('baffer-test');
      expect(response.body.results[0].updated).toBe(2);
    });
  });
});
