// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import admin from 'firebase-admin';

vi.mock('axios');

function collectFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, acc);
    } else if (/\.(ts|tsx|js|jsx|cjs|mjs|py|json|example)$/i.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Seguridad: sin credenciales ni contraseñas hardcodeadas', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('no contiene contraseñas ni secretos hardcodeados en el código fuente, scripts o .env.example', () => {
    const root = process.cwd();
    const targets = [
      path.join(root, 'server.ts'),
      path.join(root, '.env.example'),
      ...collectFiles(path.join(root, 'src')),
      ...collectFiles(path.join(root, 'scripts')),
    ];

    // Excluir archivos de prueba que contienen cadenas sintéticas de prueba para redacción o este propio test
    const excludedRelative = new Set([
      'src/test/integrations/ErrorMonitoringAndAlerting.test.tsx',
      'src/test/security/NoHardcodedSecrets.test.ts',
    ]);

    const forbiddenPatterns: Array<{ name: string; regex: RegExp }> = [
      { name: 'hardcoded fallback admin password', regex: /bafer2026|BaferFallback2026Secure/ },
      { name: 'hardcoded CARFAX client_id literal', regex: /cCOGBfebyAurC29dHIRQ1RrMXpCQGq20/ },
      { name: 'hardcoded CARFAX client_secret literal', regex: /Au4d75RorVo1vcn-eiw08Uvd5HDN3N_n/ },
      { name: 'hardcoded Kaavan feed token URL', regex: /786f5283b250029655f6ab6e0e340a2c21f31227d2bd19861e285b9bbed739cf/ },
      { name: 'GitHub PAT literal', regex: /ghp_[A-Za-z0-9]{20,}/ },
    ];

    const findings: string[] = [];
    for (const file of targets) {
      const rel = path.relative(root, file).replace(/\\/g, '/');
      if (excludedRelative.has(rel) || !fs.existsSync(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      for (const { name, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          findings.push(`${rel}: ${name}`);
        }
      }
    }

    expect(findings).toEqual([]);
  });

  it('CARFAX exige autenticación en token-status y rechaza con 502 si faltan las variables de entorno', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.CARFAX_CLIENT_ID;
    delete process.env.CARFAX_CLIENT_SECRET;

    vi.resetModules();
    vi.doMock('firebase-admin/firestore', () => ({
      getFirestore: () => ({
        collection: (colName: string) => ({
          doc: () => ({
            get: async () =>
              colName === 'users'
                ? { exists: true, id: 'admin-uid', data: () => ({ role: 'admin', email: 'admin@bafer.local' }) }
                : { exists: false, id: 'other', data: () => undefined },
          }),
        }),
      }),
      FieldValue: { serverTimestamp: () => 'mock-timestamp' },
    }));

    const { app } = await import('../../../server');
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'admin-uid',
      email: 'admin@bafer.local',
    } as any);
    const postSpy = vi.spyOn(axios, 'post');

    const unauthRes = await request(app).get('/api/carfax/token-status');
    expect(unauthRes.status).toBe(401);

    const res = await request(app)
      .get('/api/carfax/token-status')
      .set('Authorization', 'Bearer mock-token');
    expect(res.status).toBe(502);
    expect(res.body.active).toBe(false);
    expect(postSpy).not.toHaveBeenCalled();
  }, 30000);
});
