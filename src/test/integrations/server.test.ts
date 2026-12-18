// @vitest-environment node
process.env.NODE_ENV = 'test'; // Force test environment to prevent server listening on port 3000

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('sharp', () => {
  return {
    default: vi.fn().mockImplementation(() => {
      return {
        metadata: vi.fn().mockResolvedValue({ width: 1024, height: 768 })
      };
    })
  };
});


// Mock @google/genai BEFORE importing server
vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: vi.fn().mockResolvedValue({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
                    }
                  }
                ]
              }
            }
          ]
        })
      };
    }
  };
});

import request from 'supertest';
import admin from 'firebase-admin';

// Use dynamic import to guarantee process.env.NODE_ENV = 'test' is executed before server.ts loads
const { app, getImageBase64 } = await import('../../../server');

// Mock fetch globally
global.fetch = vi.fn();

describe('getImageBase64', () => {
  it('should return null if input is falsy', async () => {
    expect(await getImageBase64(null)).toBeNull();
    expect(await getImageBase64(undefined)).toBeNull();
    expect(await getImageBase64('')).toBeNull();
  });

  it('should extract base64 from data URL', async () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    expect(await getImageBase64(dataUrl)).toBe('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=');
  });

  it('should process relative URLs starting with /api/', async () => {
    const mockResponse = {
      ok: true,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    };
    (global.fetch as any).mockResolvedValue(mockResponse);

    const relativeUrl = '/api/gemini/view-image?path=uploads/photo-123.jpeg';
    const result = await getImageBase64(relativeUrl);
    
    // Uint8Array([1, 2, 3]) in base64 is AQID
    expect(result).toBe('AQID');
    const expectedPort = process.env.PORT || 3000;
    expect(global.fetch).toHaveBeenCalledWith(`http://127.0.0.1:${expectedPort}/api/gemini/view-image?path=uploads/photo-123.jpeg`);
  });

  it('should process absolute URLs', async () => {
    const mockResponse = {
      ok: true,
      arrayBuffer: async () => new Uint8Array([4, 5, 6]).buffer,
    };
    (global.fetch as any).mockResolvedValue(mockResponse);

    const absoluteUrl = 'https://example.com/image.jpg';
    const result = await getImageBase64(absoluteUrl);
    
    // Uint8Array([4, 5, 6]) in base64 is BAUG
    expect(result).toBe('BAUG');
    expect(global.fetch).toHaveBeenCalledWith('https://example.com/image.jpg');
  });
  
  it('should return input if it looks like raw base64', async () => {
    // Generate a string > 100 chars without spaces and not starting with http
    const rawBase64 = Array(120).fill('A').join('');
    expect(await getImageBase64(rawBase64)).toBe(rawBase64);
  });
});

describe('POST /api/gemini/maquetar-foto', () => {
  beforeEach(() => {
    // Spy on verifyIdToken to bypass auth verification inside Express routes
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({
      uid: 'test-user',
      email: 'test@bafer.local',
    } as any);
  });

  it('should process and return the maquetada image successfully', async () => {
    const response = await request(app)
      .post('/api/gemini/maquetar-foto')
      .set('Authorization', 'Bearer mock-token')
      .send({
        base64Image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        backgroundType: 'toyota',
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('success', true);
    expect(response.body).toHaveProperty('url');
    expect(response.body.url).toMatch(/\/(assets\/uploads|api\/gemini\/view-image)/);
  });

  it('should return error if original image is missing', async () => {
    const response = await request(app)
      .post('/api/gemini/maquetar-foto')
      .set('Authorization', 'Bearer mock-token')
      .send({
        backgroundType: 'toyota',
      });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

  it('buildMaquetarFotoPrompt exige eliminar portaplacas/publicidad de otros concesionarios y usar placa Toyota/Lexus Ocasión delante', async () => {
    const { buildMaquetarFotoPrompt } = await import('../../server/routes/geminiAiRoutes');

    const frontToyota = buildMaquetarFotoPrompt({ backgroundType: 'toyota', photoLabel: 'FRONTAL' });
    expect(frontToyota).toContain('Toyota Ocasión');
    expect(frontToyota).toContain('portaplacas');
    expect(frontToyota).toContain('CERO números');

    const frontLexus = buildMaquetarFotoPrompt({ backgroundType: 'lexus_eco', photoLabel: 'DIAGONAL DELANTERA IZQUIERDA' });
    expect(frontLexus).toContain('Lexus Ocasión');
    expect(frontLexus).toContain('SIN MARCO');

    const rearToyota = buildMaquetarFotoPrompt({ backgroundType: 'toyota', photoLabel: 'TRASERA' });
    expect(rearToyota).toContain('ELIMINA POR COMPLETO cualquier portaplacas');
    expect(rearToyota).toContain('matrícula europea real');
    expect(rearToyota).not.toContain('Toyota Ocasión');

    const genericPrompt = buildMaquetarFotoPrompt({ backgroundType: 'toyota' });
    expect(genericPrompt).toContain('Toyota Ocasión');
    expect(genericPrompt).toContain('portaplacas');
    expect(genericPrompt).toContain('HISPANESA');
  });

  it('evaluateMaquetarPlateCheck rechaza publicidad trasera (HISPANESA/portaplacas) y números en placa delantera, y aprueba matrículas limpias', async () => {
    const {
      evaluateMaquetarPlateCheck,
      buildMaquetarPlateCleanupPrompt,
      verifyMaquetarPlateCleanliness,
    } = await import('../../server/routes/geminiAiRoutes');

    expect(
      evaluateMaquetarPlateCheck({
        plateVisible: true,
        position: 'REAR',
        detectedText: 'E 7778 KVD',
        hasPlateFrameAd: false,
        hasDealerAdText: false,
      }).clean
    ).toBe(true);

    // Publicidad impresa en la parte inferior de la matrícula trasera (ej. HISPANESA)
    const rearAdFlag = evaluateMaquetarPlateCheck({
      plateVisible: true,
      position: 'REAR',
      detectedText: '7778 KVD',
      hasPlateFrameAd: true,
      hasDealerAdText: true,
      reason: 'Visible HISPANESA ad strip under rear plate',
    });
    expect(rearAdFlag.clean).toBe(false);

    // Aunque Vision olvide el booleano, texto extra junto a la matrícula trasera también falla
    const rearExtraText = evaluateMaquetarPlateCheck({
      plateVisible: true,
      position: 'REAR',
      detectedText: '7778 KVD HISPANESA',
      hasPlateFrameAd: false,
      hasDealerAdText: false,
    });
    expect(rearExtraText.clean).toBe(false);

    // Delantera con números falla; delantera limpia aprueba
    expect(
      evaluateMaquetarPlateCheck({
        plateVisible: true,
        position: 'FRONT',
        detectedText: '7778 KVD',
        hasPlateFrameAd: false,
        hasDealerAdText: false,
        frontHasNumbers: true,
      }).clean
    ).toBe(false);
    expect(
      evaluateMaquetarPlateCheck({
        plateVisible: true,
        position: 'FRONT',
        detectedText: 'Toyota Ocasión',
        hasPlateFrameAd: false,
        hasDealerAdText: false,
        frontHasNumbers: false,
      }).clean
    ).toBe(true);

    // Prompt quirúrgico de limpieza trasera y delantera
    const rearCleanup = buildMaquetarPlateCleanupPrompt({
      backgroundType: 'toyota',
      position: 'REAR',
      issueReason: 'HISPANESA bottom strip detected',
    });
    expect(rearCleanup).toContain('COMPLETELY ERASE');
    expect(rearCleanup).toContain('HISPANESA');

    const frontCleanup = buildMaquetarPlateCleanupPrompt({
      backgroundType: 'lexus_cero',
      position: 'FRONT',
      issueReason: 'Numbers still visible',
    });
    expect(frontCleanup).toContain('Lexus Ocasión');
    expect(frontCleanup).toContain('ZERO digits/numbers');

    // verifyMaquetarPlateCleanliness parsea JSON de Vision y rechaza tira publicitaria
    const mockAiDirty = {
      models: {
        generateContent: vi.fn().mockResolvedValueOnce({
          text: JSON.stringify({
            plateVisible: true,
            position: 'REAR',
            detectedText: '7778 KVD HISPANESA',
            hasPlateFrameAd: true,
            hasDealerAdText: true,
            frontHasNumbers: false,
            reason: 'Queda banda inferior HISPANESA en matrícula trasera',
          }),
        }),
      },
    };
    const check = await verifyMaquetarPlateCleanliness(mockAiDirty, 'fakebase64', {
      backgroundType: 'toyota',
      photoLabel: 'TRASERA',
    });
    expect(check).not.toBeNull();
    expect(check!.clean).toBe(false);
    expect(check!.position).toBe('REAR');
  });
});
