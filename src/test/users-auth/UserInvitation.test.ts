// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserRole = 'admin';

const mockUsersCollection: Record<string, any> = {};
const mockSentEmails: any[] = [];

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({
            exists: id === 'mock-admin-id' || !!mockUsersCollection[id],
            id: id || 'mock-admin-id',
            data: () => id === 'mock-admin-id' ? { role: mockUserRole } : mockUsersCollection[id]
          }),
          set: async (data: any, options: any) => {
            mockUsersCollection[id] = { ...mockUsersCollection[id], ...data };
            return Promise.resolve();
          }
        }),
        where: () => ({
          get: async () => ({ docs: [] })
        }),
        get: async () => ({ docs: Object.values(mockUsersCollection) })
      };
    }
    if (colName === 'settings') {
      return {
        doc: (id: string) => ({
          get: async () => {
            if (id === 'ai_prompts') {
              return {
                exists: true,
                data: () => ({
                  emailUserInvitationSubject: "Acceso Invitado Personalizado - {username}",
                  emailUserInvitationTemplate: "<div>Bienvenido {username}, tu clave es {password}, link {app_url} y correo {email}</div>"
                })
              };
            }
            return { exists: false, data: () => ({}) };
          },
          set: async () => ({})
        })
      };
    }
    return {
      doc: () => ({
        get: async () => ({ exists: false, data: () => ({}) }),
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

vi.mock('../../services/emailService', () => {
  return {
    configurarRegistroCorreosBloqueados: () => {},
    correoDesactivado: () => false,
    COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
    sendEmail: vi.fn(async (options: any) => {
      mockSentEmails.push(options);
      return { messageId: 'mock-msg-' + Math.random().toString(36).substring(7) };
    })
  };
});

const { app, processUserInvitations } = await import('../../../server');

describe('User Invitation System & Permissions', () => {
  beforeEach(() => {
    mockUserRole = 'admin';
    mockSentEmails.length = 0;
    vi.clearAllMocks();

    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'mock-admin-id',
      email: 'admin@bafer.local'
    } as any);

    vi.spyOn(admin.auth(), 'createUser').mockImplementation(async (userData: any) => {
      return {
        uid: 'uid_' + Buffer.from(userData.email).toString('hex').slice(0, 10),
        email: userData.email,
        displayName: userData.displayName
      } as any;
    });
  });

  describe('processUserInvitations logic', () => {
    it('parses multiple emails separated by commas and creates guest accounts with random passwords', async () => {
      const inputEmails = "cliente1@bafer.es, cliente2@toyota.es ,  cliente3@lexus.es  , invalid-email";
      const result = await processUserInvitations({
        emails: inputEmails,
        delegacion: 'Madrid Norte',
        appUrl: 'https://tasacion.grupobafer.com'
      });

      expect(result.total).toBe(3);
      expect(result.successful).toBe(3);
      expect(result.results).toHaveLength(3);

      const emails = result.results.map(r => r.email);
      expect(emails).toContain('cliente1@bafer.es');
      expect(emails).toContain('cliente2@toyota.es');
      expect(emails).toContain('cliente3@lexus.es');

      // Verify all users were created with role 'invitado' and random passwords
      for (const res of result.results) {
        expect(res.role).toBe('invitado');
        expect(res.password).toBeDefined();
        expect(res.password?.length).toBeGreaterThanOrEqual(8);
        expect(res.password).toMatch(/^Bf#/);
        expect(res.username).toBe(res.email.split('@')[0]);
        expect(res.emailSent).toBe(true);
      }
    });

    it('substitutes dynamic variables in email template and sends notifications', async () => {
      mockSentEmails.length = 0;
      await processUserInvitations({
        emails: "maria.garcia@empresa.com",
        delegacion: 'Valencia',
        appUrl: 'https://tasacion.grupobafer.com'
      });

      expect(mockSentEmails.length).toBe(1);
      const sent = mockSentEmails[0];
      expect(sent.to).toBe('maria.garcia@empresa.com');
      // Verify custom subject and body from settings
      expect(sent.subject).toBe('Acceso Invitado Personalizado - maria.garcia');
      expect(sent.html).toContain('Bienvenido maria.garcia');
      expect(sent.html).toContain('maria.garcia@empresa.com');
      expect(sent.html).toContain('https://tasacion.grupobafer.com');
      expect(sent.html).toMatch(/tu clave es Bf#/);
    });

    it('throws error when no valid emails are provided', async () => {
      await expect(processUserInvitations({
        emails: "not-an-email, another-bad-one"
      })).rejects.toThrow("No se encontraron correos electrónicos válidos.");
    });

    it('re-invites an existing or expired user by resetting password and renewing expiration', async () => {
      mockSentEmails.length = 0;
      const initialInvite = await processUserInvitations({
        emails: "cliente.recurrente@bafer.es",
        delegacion: 'Sevilla',
        expiresInDays: 1,
        appUrl: 'https://tasacion.grupobafer.com'
      });
      const initialPassword = initialInvite.results[0].password;
      expect(initialInvite.results[0].expires_in_days).toBe(1);

      // Re-invite the same client with a renewed expiration of 15 days
      const renewedInvite = await processUserInvitations({
        emails: "cliente.recurrente@bafer.es",
        delegacion: 'Sevilla',
        expiresInDays: 15,
        appUrl: 'https://tasacion.grupobafer.com'
      });

      expect(renewedInvite.successful).toBe(1);
      const renewedRes = renewedInvite.results[0];
      expect(renewedRes.email).toBe('cliente.recurrente@bafer.es');
      expect(renewedRes.expires_in_days).toBe(15);
      expect(renewedRes.password).toBeDefined();
      expect(renewedRes.emailSent).toBe(true);

      // Verify a new invitation email was dispatched
      const lastEmail = mockSentEmails[mockSentEmails.length - 1];
      expect(lastEmail.to).toBe('cliente.recurrente@bafer.es');
      expect(lastEmail.html).toContain(renewedRes.password);
    });
  });

  describe('Security & Permissions on POST /api/users/invite', () => {
    it('rejects unauthenticated requests with 401 Unauthorized', async () => {
      const response = await request(app)
        .post('/api/users/invite')
        .send({ emails: 'test@invitado.com' });

      expect(response.status).toBe(401);
      expect(response.body).toHaveProperty('error');
    });

    it('rejects unauthorized users without invite permission (e.g. tasador, invitado) with 403 Forbidden', async () => {
      mockUserRole = 'tasador';

      const response = await request(app)
        .post('/api/users/invite')
        .set('Authorization', 'Bearer mock-tasador-token')
        .send({ emails: 'test@invitado.com' });

      expect(response.status).toBe(403);
      expect(response.body.error).toContain('Permisos insuficientes');
    });

    it('allows vendedor users with invite permission with 200 OK', async () => {
      mockUserRole = 'vendedor';

      const response = await request(app)
        .post('/api/users/invite')
        .set('Authorization', 'Bearer mock-vendedor-token')
        .send({
          emails: 'guest-vendedor@test.com'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    it('allows admin users with 200 OK and returns successful invite report', async () => {
      mockUserRole = 'admin';

      const response = await request(app)
        .post('/api/users/invite')
        .set('Authorization', 'Bearer mock-admin-token')
        .send({
          emails: 'guest1@test.com, guest2@test.com',
          delegacion: 'Bilbao'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.total).toBe(2);
      expect(response.body.successful).toBe(2);
      expect(response.body.results).toHaveLength(2);
      expect(response.body.results[0].role).toBe('invitado');
    });
  });
});
