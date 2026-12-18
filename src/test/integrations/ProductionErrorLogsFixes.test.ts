import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import {
  wrapGenerateContentWithResilience,
  isTransientAiError,
} from '../../server/aiClient';
import {
  parseGeminiJson,
  detectImageMimeType,
} from '../../server/routes/geminiAiRoutes';
import { isDynamicImportChunkError } from '../../lib/lazyWithRetry';

describe('Fixes de errores detectados en logs de producción (baffer-main)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('parseGeminiJson tolera bloques markdown ```json, texto envolvente y JSON inválido sin lanzar HTTP 500', () => {
    expect(parseGeminiJson('{"damages":["front"],"observations":"Roce"}', { damages: [] })).toEqual({
      damages: ['front'],
      observations: 'Roce',
    });

    expect(
      parseGeminiJson('```json\n{"damages":["hood"],"mechanical":[],"bodywork":[],"observations":"Golpe"}\n```', {
        damages: [],
      })
    ).toEqual({
      damages: ['hood'],
      mechanical: [],
      bodywork: [],
      observations: 'Golpe',
    });

    expect(
      parseGeminiJson('Aquí tienes el resultado:\n{"km": 45200}\nGracias.', { km: -1 })
    ).toEqual({ km: 45200 });

    expect(parseGeminiJson('respuesta corrupta sin json', { km: -1 })).toEqual({ km: -1 });
    expect(parseGeminiJson('', { ok: false })).toEqual({ ok: false });
  });

  it('detectImageMimeType detecta JPEG/PNG/WebP por bytes mágicos y descarta MIME no soportados (p.ej. image/heic)', () => {
    const jpegB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
    const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const webpB64 = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary').toString('base64');
    const unknownB64 = Buffer.from('0123456789abcdef').toString('base64');

    expect(detectImageMimeType(jpegB64, 'image/heic')).toBe('image/jpeg');
    expect(detectImageMimeType(pngB64, 'image/jpeg')).toBe('image/png');
    expect(detectImageMimeType(webpB64, 'application/octet-stream')).toBe('image/webp');
    expect(detectImageMimeType(unknownB64, 'image/heic')).toBe('image/jpeg');
    expect(detectImageMimeType(unknownB64, 'image/png')).toBe('image/png');
  });

  it('wrapGenerateContentWithResilience reintenta errores transitorios 503/429 y hace fallback a gemini-3.5-flash', async () => {
    expect(isTransientAiError({ status: 503, message: 'Service Unavailable' })).toBe(true);
    expect(isTransientAiError({ status: 429, message: 'RESOURCE_EXHAUSTED' })).toBe(true);
    expect(isTransientAiError({ status: 400, message: 'INVALID_ARGUMENT' })).toBe(false);

    const mockGenerateContent = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('503 Service Unavailable'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('503 Service Unavailable'), { status: 503 }))
      .mockResolvedValueOnce({ text: '{"damages":[],"observations":""}' });

    const client = wrapGenerateContentWithResilience(
      { models: { generateContent: mockGenerateContent } },
      { retryDelayMs: 0 }
    );

    const result = await client.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: [{ role: 'user', parts: [{ text: 'test' }] }],
    });

    expect(result.text).toBe('{"damages":[],"observations":""}');
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-3.8-flash');
    expect(mockGenerateContent.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(mockGenerateContent.mock.calls[2][0].model).toBe('gemini-3.5-flash');
  });

  it('isDynamicImportChunkError reconoce errores de chunks obsoletos tras despliegue', () => {
    expect(
      isDynamicImportChunkError(
        new TypeError('Failed to fetch dynamically imported module: https://app/assets/AppraisalDetailsModal.js')
      )
    ).toBe(true);
    expect(isDynamicImportChunkError(new Error('ChunkLoadError: Loading chunk 12 failed'))).toBe(true);
    expect(isDynamicImportChunkError(new Error('Validation error'))).toBe(false);
  });

  it('GET /api/appraisals/check-duplicate requiere autenticación (401 sin token)', async () => {
    const { app } = await import('../../../server');
    const res = await request(app).get('/api/appraisals/check-duplicate?plate=1234ABC');
    expect(res.status).toBe(401);
  });
});
