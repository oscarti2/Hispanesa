// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import axios from 'axios';
import admin from 'firebase-admin';
import { getDoc, getDocs } from 'firebase/firestore';

// Mock axios
vi.mock('axios');

// Mock @google/genai BEFORE importing server
vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            num_events: "2 eventos registrados",
            incidencias: "Ninguna",
            grandes_reparaciones: "Ninguna",
            taras: "Ninguna",
            siniestralidad: "Ninguna",
            dos_titulares: true,
            summary: "Informe de prueba exitoso por matricula"
          })
        })
      };
    },
    Type: {
      OBJECT: 'OBJECT',
      STRING: 'STRING',
      BOOLEAN: 'BOOLEAN'
    }
  };
});

// Mock firebase-admin/firestore BEFORE importing server so verCarfax & safeGetDoc use in-memory mocks
const mockCarfaxFirestore = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: true,
            id,
            data: () => ({ role: 'admin', email: 'admin@bafer.local' })
          })
        })
      };
    }
    return {
      doc: (id: string) => ({
        get: async () => ({ exists: false, id, data: () => undefined }),
        set: async () => ({}),
        update: async () => ({}),
      }),
      where: () => ({
        get: async () => ({ docs: [] }),
        select: () => ({ get: async () => ({ docs: [] }) })
      }),
      get: async () => ({ docs: [] }),
      add: async () => ({ id: 'mock-carfax-doc-id' })
    };
  }
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockCarfaxFirestore,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' }
}));

describe('CARFAX API Plate Fallback Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should fallback to plate query when VIN query returns no records', async () => {
    // 1. Keep NODE_ENV as 'test' during import to prevent server.listen from starting
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    process.env.CARFAX_CLIENT_ID = 'test-client-id';
    process.env.CARFAX_CLIENT_SECRET = 'test-client-secret';

    // Mock getDoc and getDocs to return cache miss
    vi.mocked(getDoc).mockResolvedValue({
      exists: () => false,
      data: () => null
    } as any);

    vi.mocked(getDocs).mockResolvedValue({
      docs: [],
      empty: true
    } as any);

    // Mock axios post for OAuth token
    vi.mocked(axios.post).mockResolvedValue({
      status: 200,
      data: { access_token: 'mock-token', expires_in: 3600 }
    });

    // Mock axios get responses:
    // First GET is the VIN record check -> should return 404 or 0 displayRecords
    // Second GET is the Plate record check -> should return 200 with 2 displayRecords
    // Third GET is the Plate link generator -> should return 200 with url
    // Fourth GET is the HTML retrieval from liveUrl -> should return HTML content
    vi.mocked(axios.get).mockImplementation(async (url: string, config?: any) => {
      console.log('MOCK AXIOS GET RECEIVED:', url);
      if (url.includes('/vin/')) {
        return { status: 200, data: { displayRecords: 0, vin: 'WF0XXXTEST9999999' } };
      }
      if (url.includes('/rc/vhr/102/lp/')) {
        return { status: 200, data: { displayRecords: 2, vin: 'JTMW53FV10D505330' } };
      }
      if (url.includes('/linkgenerator/')) {
        return { status: 200, data: { url: 'https://mock.carfax.eu/report-html' } };
      }
      if (url.includes('report-html')) {
        return { status: 200, data: '<html><body>CARFAX report content</body></html>' };
      }
      return { status: 404, data: {} };
    });

    // Reset modules and load server with 'test' environment
    vi.resetModules();
    const serverModule = await import('../../../server');
    const { app } = serverModule;

    // Spy on Firebase Auth verifyIdToken and database retrieval
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'test-carfax-admin',
      email: 'admin@bafer.local',
    } as any);

    vi.spyOn(serverModule, 'safeGetDoc').mockImplementation(async (collectionName: string) => {
      if (collectionName === 'users') {
        return {
          exists: true,
          data: () => ({ role: 'admin', email: 'admin@bafer.local' })
        } as any;
      }
      return {
        exists: false,
        data: () => null
      } as any;
    });

    vi.spyOn(serverModule, 'safeGetDocs').mockResolvedValue({
      docs: [],
      empty: true
    } as any);

    // 2. Set NODE_ENV to development dynamically right before making the request
    // to bypass isTestVehicle check in route handler
    process.env.NODE_ENV = 'development';

    try {
      const response = await request(app)
        .post('/api/carfax/fetch-report')
        .set('Authorization', 'Bearer mock-token')
        .send({
          vin: 'WF0XXXTEST9999999',
          plate: '9999XYZ'
        });

      expect(response.status).toBe(200);
      expect(response.body).toBeDefined();
      // It should have successfully resolved with the plate's report fields!
      expect(response.body.num_events).toBe('2 eventos registrados');
      expect(response.body.dos_titulares).toBe(true);
      expect(response.body.summary).toContain('Informe de prueba exitoso por matricula');
      expect(response.body.pdf_url).toBe('https://mock.carfax.eu/report-html');
    } finally {
      // 3. Always restore original environment
      process.env.NODE_ENV = originalEnv;
    }
  }, 30000);
});
