// @vitest-environment node
process.env.NODE_ENV = 'test'; // Force test environment to prevent server listening on port 3000

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';
import { collection, getDocs } from 'firebase/firestore';

// Mock firebase-admin and firebase-admin/firestore BEFORE importing server
const mockUsersList = [
  {
    id: 'user-remind-1',
    username: 'Tasador Recordatorios 1',
    email: 'tasador1@bafer.es',
    role: 'tasador',
    receive_reminders: true
  },
  {
    id: 'user-no-remind-2',
    username: 'Tasador No Recordatorios',
    email: 'tasador2@bafer.es',
    role: 'tasador',
    receive_reminders: false
  },
  {
    id: 'user-remind-3',
    username: 'Admin Recordatorios',
    email: 'admin1@bafer.es',
    role: 'admin',
    receive_reminders: true
  }
];

const mockAppraisalsList = [
  {
    id: 'appraisal-pending-old',
    brand_model: 'Toyota Yaris Hybrid',
    plate: '1234ABC',
    vin: 'VINYARIS123456789',
    created_at: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(), // 30 hours ago (>24h)
    status: 'pendiente_tasar',
    valuation_data: { finalOffer: 0 }
  },
  {
    id: 'appraisal-pending-new',
    brand_model: 'Lexus UX',
    plate: '5678DEF',
    vin: 'VINLEXUS567890123',
    created_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(), // 5 hours ago (<24h)
    status: 'pendiente_tasar',
    valuation_data: { finalOffer: 0 }
  },
  {
    id: 'appraisal-priced-old',
    brand_model: 'Toyota RAV4',
    plate: '9012GHI',
    vin: 'VINRAV49012345678',
    created_at: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString(), // 40 hours ago (>24h)
    status: 'tasado',
    valuation_data: { finalOffer: 15000 } // already appraised
  }
];

const mockCollectionRef = (name: string) => {
  return {
    get: vi.fn(async () => {
      if (name === 'users') {
        return {
          docs: mockUsersList.map(u => ({ id: u.id, data: () => u }))
        };
      }
      if (name === 'appraisals') {
        return {
          docs: mockAppraisalsList.map(a => ({ id: a.id, data: () => a }))
        };
      }
      return { docs: [] };
    })
  };
};

vi.mock('firebase-admin', () => {
  const adminAuth = {
    verifyIdToken: vi.fn().mockResolvedValue({
      uid: 'test-admin-user',
      email: 'admin@bafer.local',
    })
  };

  const adminAppInstance = {
    name: '[DEFAULT]',
    options: {}
  };

  const mockCollectionRefInternal = (name: string) => {
    return {
      doc: vi.fn((docId) => ({
        get: vi.fn(async () => ({
          exists: true,
          id: docId,
          data: () =>
            docId === 'test-admin-user' || name === 'users'
              ? {
                  id: docId,
                  role: 'admin',
                  email: 'admin@bafer.local',
                }
              : {
                  emailAppraisalReminderSubject: "⚠️ RECORDATORIO: {num_pending} tasaciones pendientes de tasar (>24 horas)",
                  emailAppraisalReminderTemplate: "<div>Hay {num_pending} tasaciones pendientes.<table>{items_table}</table> URL: {app_url}</div>"
                }
        }))
      })),
      get: vi.fn(async () => {
        if (name === 'users') {
          return {
            docs: [
              {
                id: 'user-remind-1',
                data: () => ({
                  id: 'user-remind-1',
                  username: 'Tasador Recordatorios 1',
                  email: 'tasador1@bafer.es',
                  role: 'tasador',
                  receive_reminders: true
                })
              },
              {
                id: 'user-no-remind-2',
                data: () => ({
                  id: 'user-no-remind-2',
                  username: 'Tasador No Recordatorios',
                  email: 'tasador2@bafer.es',
                  role: 'tasador',
                  receive_reminders: false
                })
              },
              {
                id: 'user-remind-3',
                data: () => ({
                  id: 'user-remind-3',
                  username: 'Admin Recordatorios',
                  email: 'admin1@bafer.es',
                  role: 'admin',
                  receive_reminders: true
                })
              }
            ]
          };
        }
        if (name === 'appraisals') {
          return {
            docs: [
              {
                id: 'appraisal-pending-old',
                data: () => ({
                  id: 'appraisal-pending-old',
                  brand_model: 'Toyota Yaris Hybrid',
                  plate: '1234ABC',
                  vin: 'VINYARIS123456789',
                  created_at: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(),
                  status: 'pendiente_tasar',
                  valuation_data: { finalOffer: 0 }
                })
              },
              {
                id: 'appraisal-pending-new',
                data: () => ({
                  id: 'appraisal-pending-new',
                  brand_model: 'Lexus UX',
                  plate: '5678DEF',
                  vin: 'VINLEXUS567890123',
                  created_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
                  status: 'pendiente_tasar',
                  valuation_data: { finalOffer: 0 }
                })
              },
              {
                id: 'appraisal-priced-old',
                data: () => ({
                  id: 'appraisal-priced-old',
                  brand_model: 'Toyota RAV4',
                  plate: '9012GHI',
                  vin: 'VINRAV49012345678',
                  created_at: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString(),
                  status: 'tasado',
                  valuation_data: { finalOffer: 15000 }
                })
              }
            ]
          };
        }
        return { docs: [] };
      })
    };
  };

  return {
    default: {
      apps: [adminAppInstance],
      initializeApp: vi.fn(() => adminAppInstance),
      app: vi.fn(() => adminAppInstance),
      auth: vi.fn(() => adminAuth),
      firestore: vi.fn(() => ({
        collection: vi.fn((name) => mockCollectionRefInternal(name))
      }))
    }
  };
});

vi.mock('firebase-admin/firestore', () => {
  const mockCollectionRefInternal = (name: string) => {
    return {
      doc: vi.fn((docId) => ({
        get: vi.fn(async () => ({
          exists: true,
          id: docId,
          data: () =>
            docId === 'test-admin-user' || name === 'users'
              ? {
                  id: docId,
                  role: 'admin',
                  email: 'admin@bafer.local',
                }
              : {
                  emailAppraisalReminderSubject: "⚠️ RECORDATORIO: {num_pending} tasaciones pendientes de tasar (>24 horas)",
                  emailAppraisalReminderTemplate: "<div>Hay {num_pending} tasaciones pendientes.<table>{items_table}</table> URL: {app_url}</div>"
                }
        }))
      })),
      get: vi.fn(async () => {
        if (name === 'users') {
          return {
            docs: [
              {
                id: 'user-remind-1',
                data: () => ({
                  id: 'user-remind-1',
                  username: 'Tasador Recordatorios 1',
                  email: 'tasador1@bafer.es',
                  role: 'tasador',
                  receive_reminders: true
                })
              },
              {
                id: 'user-no-remind-2',
                data: () => ({
                  id: 'user-no-remind-2',
                  username: 'Tasador No Recordatorios',
                  email: 'tasador2@bafer.es',
                  role: 'tasador',
                  receive_reminders: false
                })
              },
              {
                id: 'user-remind-3',
                data: () => ({
                  id: 'user-remind-3',
                  username: 'Admin Recordatorios',
                  email: 'admin1@bafer.es',
                  role: 'admin',
                  receive_reminders: true
                })
              }
            ]
          };
        }
        if (name === 'appraisals') {
          return {
            docs: [
              {
                id: 'appraisal-pending-old',
                data: () => ({
                  id: 'appraisal-pending-old',
                  brand_model: 'Toyota Yaris Hybrid',
                  plate: '1234ABC',
                  vin: 'VINYARIS123456789',
                  created_at: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(),
                  status: 'pendiente_tasar',
                  valuation_data: { finalOffer: 0 }
                })
              },
              {
                id: 'appraisal-pending-new',
                data: () => ({
                  id: 'appraisal-pending-new',
                  brand_model: 'Lexus UX',
                  plate: '5678DEF',
                  vin: 'VINLEXUS567890123',
                  created_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
                  status: 'pendiente_tasar',
                  valuation_data: { finalOffer: 0 }
                })
              },
              {
                id: 'appraisal-priced-old',
                data: () => ({
                  id: 'appraisal-priced-old',
                  brand_model: 'Toyota RAV4',
                  plate: '9012GHI',
                  vin: 'VINRAV49012345678',
                  created_at: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString(),
                  status: 'tasado',
                  valuation_data: { finalOffer: 15000 }
                })
              }
            ]
          };
        }
        return { docs: [] };
      })
    };
  };

  return {
    getFirestore: vi.fn(() => ({
      collection: vi.fn((name) => mockCollectionRefInternal(name))
    })),
    FieldValue: {
      serverTimestamp: vi.fn(() => 'mock-timestamp')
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
    },
    Type: {
      OBJECT: 'OBJECT',
      STRING: 'STRING',
      BOOLEAN: 'BOOLEAN'
    }
  };
});

// Mock the emailService
vi.mock('../../services/emailService', () => {
  return {
    configurarRegistroCorreosBloqueados: () => {},
    correoDesactivado: () => false,
    COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
    sendEmail: vi.fn().mockResolvedValue({ messageId: 'mock-email-id' })
  };
});

describe('Appraisal Reminder Email System', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should send reminders for appraisals pending for more than 24 hours to users with receive_reminders: true', async () => {
    // Reset modules and load server
    vi.resetModules();
    const serverModule = await import('../../../server');
    const { app } = serverModule;
    const { sendEmail } = await import('../../services/emailService');

    // Spy on verifyIdToken AFTER admin SDK has been initialized by importing server
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'test-admin-user',
      email: 'admin@bafer.local',
    } as any);

    // Mock users and appraisals
    const mockUsers = [
      {
        id: 'user-remind-1',
        username: 'Tasador Recordatorios 1',
        email: 'tasador1@bafer.es',
        role: 'tasador',
        receive_reminders: true
      },
      {
        id: 'user-no-remind-2',
        username: 'Tasador No Recordatorios',
        email: 'tasador2@bafer.es',
        role: 'tasador',
        receive_reminders: false
      },
      {
        id: 'user-remind-3',
        username: 'Admin Recordatorios',
        email: 'admin1@bafer.es',
        role: 'admin',
        receive_reminders: true
      }
    ];

    const mockAppraisals = [
      {
        id: 'appraisal-pending-old',
        brand_model: 'Toyota Yaris Hybrid',
        plate: '1234ABC',
        vin: 'VINYARIS123456789',
        created_at: new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString(), // 30 hours ago (>24h)
        status: 'pendiente_tasar',
        valuation_data: { finalOffer: 0 }
      },
      {
        id: 'appraisal-pending-new',
        brand_model: 'Lexus UX',
        plate: '5678DEF',
        vin: 'VINLEXUS567890123',
        created_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(), // 5 hours ago (<24h)
        status: 'pendiente_tasar',
        valuation_data: { finalOffer: 0 }
      },
      {
        id: 'appraisal-priced-old',
        brand_model: 'Toyota RAV4',
        plate: '9012GHI',
        vin: 'VINRAV49012345678',
        created_at: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString(), // 40 hours ago (>24h)
        status: 'tasado',
        valuation_data: { finalOffer: 15000 } // already appraised
      }
    ];

    // Mock collection and getDocs to handle fallback database reads
    vi.mocked(collection).mockImplementation((db: any, name: string) => {
      return { path: name } as any;
    });

    vi.mocked(getDocs).mockImplementation(async (ref: any) => {
      // Support query objects as well (ref.path vs ref._query)
      const path = ref?.path || ref?._query?.path || (typeof ref === 'string' ? ref : '');
      if (path === 'users' || (ref && JSON.stringify(ref).includes('users'))) {
        return {
          docs: mockUsers.map(u => ({ id: u.id, data: () => u }))
        } as any;
      }
      return {
        docs: mockAppraisals.map(a => ({ id: a.id, data: () => a }))
      } as any;
    });

    // Also spy on safeGetDocs for cases where Admin SDK might succeed or run
    vi.spyOn(serverModule, 'safeGetDocs').mockImplementation(async (collectionName: string) => {
      if (collectionName === 'users') {
        return {
          docs: mockUsers.map(u => ({ id: u.id, data: () => u }))
        } as any;
      }
      if (collectionName === 'appraisals') {
        return {
          docs: mockAppraisals.map(a => ({ id: a.id, data: () => a }))
        } as any;
      }
      return { docs: [] } as any;
    });

    // Call the trigger endpoint
    const response = await request(app)
      .post('/api/admin/trigger-reminders')
      .set('Authorization', 'Bearer mock-token')
      .expect(200);

    expect(response.body.success).toBe(true);

    // Verify sendEmail was called with correct recipients and content
    expect(sendEmail).toHaveBeenCalled();
    const sendEmailMock = vi.mocked(sendEmail);
    
    // Check first call arguments
    const emailArgs = sendEmailMock.mock.calls[0][0];
    
    // Recipient list should contain the emails of users with receive_reminders: true
    expect(emailArgs.to).toContain('tasador1@bafer.es');
    expect(emailArgs.to).toContain('admin1@bafer.es');
    expect(emailArgs.to).not.toContain('tasador2@bafer.es');

    // Subject should indicate pending appraisals
    expect(emailArgs.subject).toContain('tasaciones pendientes de tasar');

    // HTML should contain the old pending appraisal details
    expect(emailArgs.html).toContain('Toyota Yaris Hybrid');
    expect(emailArgs.html).toContain('1234ABC');
    expect(emailArgs.html).toContain('VINYARIS123456789');

    // HTML should NOT contain the new pending appraisal details or priced details
    expect(emailArgs.html).not.toContain('Lexus UX');
    expect(emailArgs.html).not.toContain('Toyota RAV4');
  }, 15000);
});
