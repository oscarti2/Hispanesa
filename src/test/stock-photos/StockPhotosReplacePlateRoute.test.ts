// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { registerStockPhotosRoutes } from '../../server/routes/stockPhotosRoutes';

describe('POST /api/stock-photos/replace-plate (P0 blindaje matrículas y portaplacas)', () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const savedFiles: Array<{ path: string; size: number }> = [];

  const createApp = (aiMock: any) => {
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    const mockBucket = {
      file: vi.fn((filePath: string) => ({
        download: vi.fn(async () => [Buffer.from('fake-stock-jpg')]),
        save: vi.fn(async (buf: Buffer) => {
          savedFiles.push({ path: filePath, size: buf.length });
        }),
      })),
    };
    const passThrough: express.RequestHandler = (_req, _res, next) => next();

    registerStockPhotosRoutes(app, {
      bucket: mockBucket,
      ai: aiMock,
      requireAdmin: passThrough,
      requireStockPackAiAccess: passThrough,
      requireAdminOrStockAiUpload: passThrough,
      runWithReqAuth: async (_req, fn) => fn(),
      safeGetDocs: async () => ({ docs: [] }),
      safeSetDoc: async () => {},
      safeUpdateDoc: async () => {},
    });
    return app;
  };

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    savedFiles.length = 0;
  });

  afterAll(() => {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  });

  it('reemplaza delantera con 6408 LYZ aunque Vision se confunda con el logo de pared (alreadyHasDealerText: true)', async () => {
    const generateContent = vi
      .fn()
      // 1. detectLicensePlateWithAi -> Vision devuelve currentText "6408 LYZ" pero alreadyHasDealerText true por el logo del fondo
      .mockResolvedValueOnce({
        text: JSON.stringify({
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: '6408 LYZ',
          alreadyHasDealerText: true,
          hasPlateFrameAd: false,
        }),
      })
      // 2. Generación imagen quirúrgica
      .mockResolvedValueOnce({
        candidates: [{ content: { parts: [{ inlineData: { data: Buffer.from('edited-front').toString('base64') } }] } }],
      })
      // 3. verifyPlateSubstituted
      .mockResolvedValueOnce({
        text: JSON.stringify({
          verified: true,
          detectedText: 'Toyota Ocasión',
          hasPlateFrameAd: false,
          reason: 'Clean black Toyota Ocasión plate without digits',
        }),
      });

    const app = createApp({ models: { generateContent } });
    const res = await request(app).post('/api/stock-photos/replace-plate').send({
      imageUrl: '/api/gemini/view-image?path=' + encodeURIComponent('stock-photos/GENERICAS/TOYOTA/RAV4/01.jpg'),
      brand: 'TOYOTA',
      plate: '0025LYN',
      photoTag: 'DIAGONAL DELANTERA DERECHA',
    });

    expect(res.status).toBe(200);
    expect(res.body.omitted).not.toBe(true);
    expect(res.body.action).toBe('REPLACE_FRONT_DEALER');
    expect(res.body.plateText).toBe('Toyota Ocasión');
    expect(res.body.plateVerified).toBe(true);
    expect(savedFiles).toHaveLength(1);
  });

  it('reintenta trasera cuando persiste el portaplacas (hasPlateFrameAd: true) pasando CRITICAL RETRY CORRECTION y verifica al 2º intento', async () => {
    const capturedPrompts: string[] = [];
    const generateContent = vi.fn().mockImplementation(async (req: any) => {
      const textPart = req?.contents?.[0]?.parts?.find((p: any) => typeof p?.text === 'string')?.text || '';
      capturedPrompts.push(textPart);

      // Call 1: detectLicensePlateWithAi
      if (capturedPrompts.length === 1) {
        return {
          text: JSON.stringify({
            hasPlate: true,
            platePosition: 'REAR',
            currentText: '6408 LYZ',
            alreadyHasDealerText: false,
            hasPlateFrameAd: true,
          }),
        };
      }
      // Call 2: Image generation attempt 1
      if (capturedPrompts.length === 2) {
        return {
          candidates: [{ content: { parts: [{ inlineData: { data: Buffer.from('rear-attempt-1').toString('base64') } }] } }],
        };
      }
      // Call 3: Verify attempt 1 -> rejects because portaplacas remains
      if (capturedPrompts.length === 3) {
        return {
          text: JSON.stringify({
            verified: true,
            detectedText: '0025 LYN',
            hasPlateFrameAd: true,
            reason: 'Toyota Huelva frame still visible',
          }),
        };
      }
      // Call 4: Image generation attempt 2
      if (capturedPrompts.length === 4) {
        return {
          candidates: [{ content: { parts: [{ inlineData: { data: Buffer.from('rear-attempt-2').toString('base64') } }] } }],
        };
      }
      // Call 5: Verify attempt 2 -> passes clean
      return {
        text: JSON.stringify({
          verified: true,
          detectedText: '0025 LYN',
          hasPlateFrameAd: false,
          reason: 'Clean rear plate without portaplacas',
        }),
      };
    });

    const app = createApp({ models: { generateContent } });
    const res = await request(app).post('/api/stock-photos/replace-plate').send({
      imageUrl: '/api/gemini/view-image?path=' + encodeURIComponent('stock-photos/GENERICAS/TOYOTA/RAV4/04_TRASERA.jpg'),
      brand: 'TOYOTA',
      plate: '0025LYN',
      photoTag: 'TRASERA',
    });

    expect(res.status).toBe(200);
    expect(res.body.action).toBe('REPLACE_REAR_PLATE');
    expect(res.body.plateVerified).toBe(true);
    expect(res.body.attempts).toBe(2);
    // El 2º intento de generación (index 3) debe incluir la corrección explícita del fallo previo
    expect(capturedPrompts[3]).toContain('CRITICAL RETRY CORRECTION (ATTEMPT 2/3)');
    expect(capturedPrompts[3]).toContain('portaplacas');
  });

  it('devuelve plateVerified: false y NO omite en silencio cuando Vision falla y el tag es ambiguo ("OTRA")', async () => {
    const generateContent = vi.fn().mockRejectedValue(new Error('Vision API unreachable'));
    const app = createApp({ models: { generateContent } });

    const res = await request(app).post('/api/stock-photos/replace-plate').send({
      imageUrl: '/api/gemini/view-image?path=' + encodeURIComponent('stock-photos/GENERICAS/TOYOTA/RAV4/09_OTRA.jpg'),
      brand: 'TOYOTA',
      plate: '0025LYN',
      photoTag: 'OTRA',
    });

    expect(res.status).toBe(200);
    expect(res.body.omitted).toBe(false);
    expect(res.body.plateVerified).toBe(false);
    expect(res.body.fallback).toBe(true);
    expect(savedFiles).toHaveLength(0);
  });
});
