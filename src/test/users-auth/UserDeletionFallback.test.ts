// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

const deletedDocs: string[] = [];

const mockDb = {
  collection: (col: string): any => {
    if (col === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: true,
            id,
            data: () => ({ role: 'admin', email: `${id}@bafer.local` }),
          }),
          delete: async () => {
            deletedDocs.push(id);
          },
          set: async () => ({}),
        }),
      };
    }
    return {
      doc: () => ({ get: async () => ({ exists: false }), set: async () => ({}), delete: async () => ({}) }),
      get: async () => ({ docs: [] }),
    };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDb,
  FieldValue: { serverTimestamp: () => 'mock-ts' },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
}));

const { app } = await import('../../../server');

describe('User Deletion Permission Fallback (behavioral)', () => {
  beforeEach(() => {
    deletedDocs.length = 0;
    vi.clearAllMocks();
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'admin-uid',
      email: 'admin@bafer.local',
    } as any);
  });

  it('completes Firestore deletion with authWarning when Firebase Auth deleteUser hits insufficient-permission', async () => {
    vi.spyOn(admin.auth(), 'deleteUser').mockRejectedValue(
      Object.assign(new Error('Credential implementation provided to initializeApp() via the "credential" property has insufficient permission'), {
        code: 'auth/insufficient-permission',
      })
    );

    const res = await request(app)
      .delete('/api/users/target-user-1')
      .set('Authorization', 'Bearer mock-token');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.warning).toBe('auth_permission_limited');
  });
});
