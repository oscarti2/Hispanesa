// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockUsersCollection: Record<string, any> = {};
const mockAuthCollection: Record<string, any> = {};

vi.mock('../../services/emailService', () => {
  return {
    configurarRegistroCorreosBloqueados: () => {},
    correoDesactivado: () => false,
    COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
    sendEmail: vi.fn(async () => ({ messageId: 'mock-msg-id' }))
  };
});

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: !!mockUsersCollection[id],
            id,
            data: () => mockUsersCollection[id]
          }),
          set: async (data: any) => {
            mockUsersCollection[id] = { ...mockUsersCollection[id], ...data };
            return Promise.resolve();
          },
          delete: async () => {
            delete mockUsersCollection[id];
            return Promise.resolve();
          }
        }),
        where: (field: string, op: string, val: string) => ({
          get: async () => {
            const matches = Object.entries(mockUsersCollection)
              .filter(([k, v]) => v[field] === val)
              .map(([k, v]) => ({ id: k, data: () => v }));
            return { docs: matches };
          }
        }),
        get: async () => ({ docs: Object.entries(mockUsersCollection).map(([k, v]) => ({ id: k, data: () => v })) })
      };
    }
    if (colName === 'auth_credentials') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: !!mockAuthCollection[id],
            id,
            data: () => mockAuthCollection[id]
          }),
          set: async (data: any) => {
            mockAuthCollection[id] = { ...mockAuthCollection[id], ...data };
            return Promise.resolve();
          },
          delete: async () => {
            delete mockAuthCollection[id];
            return Promise.resolve();
          }
        })
      };
    }
    return {
      doc: () => ({
        get: async () => ({ exists: false, data: () => ({}) }),
        set: async () => ({}),
        delete: async () => ({})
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

const { processUserInvitations } = await import('../../../server');

describe('User Invitation - Delete and Reinvite Lifecycle', () => {
  it('handles repeated invitations with password updates cleanly', async () => {
    const email = "reinvite.test@bafer.es";
    
    // First Invitation
    const res1 = await processUserInvitations({
      emails: email,
      delegacion: 'Madrid',
      appUrl: 'https://test.com'
    });

    expect(res1.successful).toBe(1);
    const pass1 = res1.results[0].password;
    expect(pass1).toBeDefined();

    // Re-invitation of same email (e.g. after deletion or reminder)
    const res2 = await processUserInvitations({
      emails: email,
      delegacion: 'Madrid',
      appUrl: 'https://test.com'
    });

    expect(res2.successful).toBe(1);
    const pass2 = res2.results[0].password;
    expect(pass2).toBeDefined();
    expect(res2.results[0].role).toBe('invitado');
    // Plaintext passwords must never be persisted to Firestore auth_credentials
    expect(Object.keys(mockAuthCollection)).toHaveLength(0);
  });
});
