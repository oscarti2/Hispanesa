// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

// Mocks for Firebase Admin / Firestore
const mockUserDoc = {
  exists: true,
  data: () => ({ role: 'admin' })
};

const mockSettingsDoc = {
  exists: true,
  data: () => ({
    url: 'https://exports.inventario.pro/feeds/Kaavan/2299/test',
    schedules: ['0 0 * * *'],
    enabled: true
  })
};

const mockAppraisalsGet = {
  docs: []
};

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: () => ({
          get: async () => mockUserDoc
        })
      };
    }
    if (colName === 'settings') {
      return {
        doc: () => ({
          get: async () => mockSettingsDoc,
          set: async () => ({})
        })
      };
    }
    if (colName === 'appraisals' || colName === 'vehicles') {
      return {
        where: () => ({
          get: async () => mockAppraisalsGet
        }),
        get: async () => mockAppraisalsGet,
        add: async () => ({ id: 'new-doc-id' })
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

// Mock @google/genai BEFORE importing server
vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: vi.fn()
      };
    }
  };
});

// Mock axios BEFORE importing server
vi.mock('axios', () => {
  return {
    default: {
      get: vi.fn().mockResolvedValue({
        data: `<?xml version="1.0" encoding="UTF-8"?>
<root>
  <vehicle>
    <vin>VIN123456789</vin>
    <plate>1234ABC</plate>
    <make>Toyota</make>
    <model>Corolla</model>
    <version>Hybrid Active</version>
    <mileage>15000</mileage>
    <price>22000</price>
    <fuel>Híbrido</fuel>
    <year>2022</year><store>Ayvens</store>
    <pictures>
      <picture>https://example.com/photo1.jpg</picture>
    </pictures>
  </vehicle>
</root>`
      })
    }
  };
});

const { app } = await import('../../../server');

describe('ALD Settings and Sync Endpoints', () => {
  beforeEach(() => {
    // Spy on verifyIdToken
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'test-admin-id',
      email: 'admin@bafer.local',
    } as any);
  });

  it('GET /api/ald/settings - returns current ALD settings', async () => {
    const response = await request(app)
      .get('/api/ald/settings')
      .set('Authorization', 'Bearer mock-token');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('url');
    expect(response.body).toHaveProperty('schedules');
    expect(response.body.enabled).toBe(true);
  });

  it('POST /api/ald/settings - updates and saves ALD settings', async () => {
    const response = await request(app)
      .post('/api/ald/settings')
      .set('Authorization', 'Bearer mock-token')
      .send({
        url: 'https://exports.inventario.pro/feeds/Kaavan/2299/updated-test',
        schedules: ['*/30 * * * *'],
        enabled: true
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('success', true);
  });

  it('POST /api/ald/sync - triggers sync process and processes vehicles', async () => {
    const response = await request(app)
      .post('/api/ald/sync')
      .set('Authorization', 'Bearer mock-token');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('success', true);
    expect(response.body.processed).toBeGreaterThanOrEqual(1);
  });
});
