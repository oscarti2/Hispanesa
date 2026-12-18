// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isInteriorAngleTag,
  validateStockPhotoGcsPath,
  isSafePublicHttpUrl,
  extractVehicleImageUrlsFromHtml,
  buildAngleSearchQuery,
  generateStockPackPhoto,
  buildRepaintPrompt,
  buildNewVehiclePrompt,
} from '../../server/stockPackAiService';

describe('stockPackAiService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('SSRF & Path Traversal Security', () => {
    it('blocks private IPs, GCP metadata, localhost, non-http protocols, YouTube thumbnails, and watermarked stock domains', async () => {
      const blocked = [
        'http://169.254.169.254/latest/meta-data/',
        'http://127.0.0.1:8080/secret',
        'http://localhost:3000/api',
        'http://10.0.0.5/internal.jpg',
        'http://192.168.1.10/photo.jpg',
        'http://172.16.0.1/photo.jpg',
        'http://metadata.google.internal/computeMetadata/v1/',
        'file:///etc/passwd',
        'https://www.shutterstock.com/image-photo/car-123.jpg',
        'https://media.gettyimages.com/photos/car.jpg',
        'https://i.ytimg.com/vi/abc123/maxresdefault.jpg',
      ];
      for (const url of blocked) {
        expect(await isSafePublicHttpUrl(url), `should block ${url}`).toBe(false);
      }
    });

    it('rejects GCS path traversal or paths outside stock-photos root', () => {
      expect(() => validateStockPhotoGcsPath('')).toThrow();
      expect(() => validateStockPhotoGcsPath('other-folder/car.jpg')).toThrow();
      expect(() => validateStockPhotoGcsPath('stock-photos/../secrets.json')).toThrow();
      expect(
        validateStockPhotoGcsPath('stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2023/ACTIVE/AMBAR/01.jpg')
      ).toBe('stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2023/ACTIVE/AMBAR/01.jpg');
    });
  });

  describe('Per-angle search query & HTML reference image extraction', () => {
    it('builds angle-specific queries including color for exteriors and omitting body color for interiors/trunk', () => {
      const frontQ = buildAngleSearchQuery({
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2024',
        color: 'ROJO',
        targetAngle: 'FRONTAL',
      });
      expect(frontQ).toContain('TESLA MODEL 3 2024 ROJO');
      expect(frontQ).toContain('frontal');

      const trunkQ = buildAngleSearchQuery({
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2024',
        color: 'ROJO',
        targetAngle: 'MALETERO',
      });
      expect(trunkQ).toContain('TESLA MODEL 3 2024');
      expect(trunkQ).toContain('maletero');
      expect(trunkQ).not.toContain('ROJO');

      const frontNoColorQ = buildAngleSearchQuery(
        { marca: 'TESLA', modelo: 'MODEL 3', anio: '2024', color: 'ROJO', targetAngle: 'FRONTAL' },
        { omitColor: true }
      );
      expect(frontNoColorQ).not.toContain('ROJO');
    });

    it('extracts and deduplicates high-res vehicle images while filtering icons and stock domains', () => {
      const html = `
        <img src="https://cdn-images.motor.es/image/m/393w/fotos-noticias/2023/07/peugeot-208-2024-rear_2.jpg" />
        <img src="https://cdn-images.motor.es/image/m/1100w/fotos-noticias/2023/07/peugeot-208-2024-rear_2.jpg" />
        <img src="https://cdn-images.motor.es/image/m/1100w/fotos-noticias/2023/07/peugeot-208-2024-interior_4.jpg" />
        <img src="https://cdn-images.motor.es/logo-site.png" />
        <img src="https://www.shutterstock.com/peugeot-208.jpg" />
      `;
      const urls = extractVehicleImageUrlsFromHtml(
        html,
        'https://www.motor.es/noticias/peugeot-208-2024.html',
        'PEUGEOT',
        '208'
      );
      expect(urls).toHaveLength(2);
      expect(urls[0]).toContain('1100w');
      expect(urls.some((u) => u.includes('393w'))).toBe(false);
      expect(urls.some((u) => u.includes('logo'))).toBe(false);
      expect(urls.some((u) => u.includes('shutterstock'))).toBe(false);
    });

    it('prioritizes images matching targetAngle via URL/alt context and resolves relative gallery paths', () => {
      const html = `
        <figure><img src="/fotos/clipping/KM7_01/5.jpg" alt="Exterior frontal Tesla Model 3 2024" /></figure>
        <figure><img src="/fotos/clipping/KM7_02/5.jpg" alt="Maletero abierto del Tesla Model 3 2024" /></figure>
        <figure><img src="https://cdn.example.com/tesla-model-3-asientos-traseros.jpg" alt="Plazas traseras" /></figure>
        <figure><img src="https://cdn.example.com/tesla-model-3-zaga-trasera.jpg" alt="Vista trasera exterior" /></figure>
      `;
      const trunkUrls = extractVehicleImageUrlsFromHtml(
        html,
        'https://www.km77.com/coches/tesla/model-3/2024/imagenes',
        'TESLA',
        'MODEL 3',
        'MALETERO'
      );
      expect(trunkUrls[0]).toBe('https://www.km77.com/fotos/clipping/KM7_02/5.jpg');

      const rearUrls = extractVehicleImageUrlsFromHtml(
        html,
        'https://www.km77.com/coches/tesla/model-3/2024/imagenes',
        'TESLA',
        'MODEL 3',
        'TRASERA'
      );
      expect(rearUrls[0]).toBe('https://cdn.example.com/tesla-model-3-zaga-trasera.jpg');
    });
  });

  describe('isInteriorAngleTag', () => {
    it('detects interior, seats, trunk, and odometer tags accurately', () => {
      expect(isInteriorAngleTag('INTERIOR / SALPICADERO')).toBe(true);
      expect(isInteriorAngleTag('ASIENTOS TRASEROS')).toBe(true);
      expect(isInteriorAngleTag('MALETERO')).toBe(true);
      expect(isInteriorAngleTag('CUENTAKILÓMETROS')).toBe(true);
      expect(isInteriorAngleTag('DIAGONAL DELANTERA DERECHA')).toBe(false);
      expect(isInteriorAngleTag('TRASERA')).toBe(false);
    });
  });

  describe('generateStockPackPhoto', () => {
    const createMockBucket = (buf: Buffer) =>
      ({
        file: vi.fn(() => ({
          download: vi.fn(async () => [buf]),
        })),
      }) as any;

    it('copies interior photos verbatim without calling AI in repaint_pack mode', async () => {
      const fakeImg = Buffer.from('fake-interior-jpeg-bytes');
      const mockBucket = createMockBucket(fakeImg);
      const mockAi = { models: { generateContent: vi.fn() } };

      const result = await generateStockPackPhoto(mockAi, mockBucket, {
        mode: 'repaint_pack',
        marca: 'TOYOTA',
        modelo: 'YARIS CROSS',
        color: 'AZUL NÉBULA',
        angleTag: 'INTERIOR / SALPICADERO',
        sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/08.jpg',
        preserveInteriorWithoutAi: true,
      });

      expect(result.copiedWithoutAi).toBe(true);
      expect(result.modelUsed).toBe('copied-original');
      expect(result.base64).toBe(`data:image/jpeg;base64,${fakeImg.toString('base64')}`);
      expect(mockAi.models.generateContent).not.toHaveBeenCalled();
    });

    it('repaints exterior photos with gemini-3-pro-image at 2K using mandatory color_ref and strict zero-watermark prompt in repaint_pack mode', async () => {
      const fakeSrc = Buffer.from('fake-exterior-amber');
      const mockBucket = createMockBucket(fakeSrc);
      const generatedB64 = Buffer.from('fake-exterior-blue-2k').toString('base64');
      const colorRefB64 = Buffer.from('real-blue-car-swatch').toString('base64');
      const generateContent = vi
        .fn()
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: generatedB64 } }] } }],
        })
        .mockResolvedValueOnce({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      foreignWatermarkOrBranding: false,
                      onlyColorChanged: true,
                      studioAndHeaderPreserved: true,
                      fidelidadPorcentaje: 98,
                      reason: 'Solo se cambió el color exterior preservando estudio y cabecera.',
                    }),
                  },
                ],
              },
            },
          ],
        });
      const mockAi = { models: { generateContent } };

      const result = await generateStockPackPhoto(mockAi, mockBucket, {
        mode: 'repaint_pack',
        marca: 'TOYOTA',
        modelo: 'YARIS CROSS',
        version: 'ACTIVE TECH',
        anio: '2024',
        color: 'AZUL NÉBULA',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/01.jpg',
        vehicleSpec: {
          faceliftName: 'Yaris Cross 2024',
          officialColorName: 'Juniper Blue Metallic',
          exteriorCues: '',
          wheelCues: '',
          rearCues: '',
          interiorCues: '',
          avoidCues: '',
          searchAliasEn: '2024 Toyota Yaris Cross Juniper Blue',
        },
        referenceImages: [
          {
            base64: `data:image/jpeg;base64,${colorRefB64}`,
            contentType: 'image/jpeg',
            role: 'color_ref',
          },
        ],
      });

      expect(result.copiedWithoutAi).toBe(false);
      expect(result.modelUsed).toBe('gemini-3-pro-image');
      expect(result.base64).toBe(`data:image/jpeg;base64,${generatedB64}`);
      expect(result.audit?.aprobado).toBe(true);
      expect(result.audit?.fidelidadPorcentaje).toBe(98);
      expect(generateContent).toHaveBeenCalledTimes(2); // 1 repaint + 1 Vision brand-safety audit
      const callArgs = generateContent.mock.calls[0]?.[0];
      expect(callArgs.model).toBe('gemini-3-pro-image');
      expect(callArgs.config.imageConfig).toEqual({ aspectRatio: '4:3', imageSize: '2K' });

      const parts = callArgs.contents[0].parts;
      expect(parts).toHaveLength(3);
      expect(parts[0].inlineData.data).toBe(fakeSrc.toString('base64'));
      expect(parts[1].inlineData.data).toBe(colorRefB64);
      expect(parts[2].text).toContain('MANDATORY COLOR SWATCH REFERENCE ONLY');
      expect(parts[2].text).toContain('ABSOLUTE PROHIBITIONS');
      expect(parts[2].text).toContain('NEVER copy, transfer, blend, replace, or invent ANY dealership name');
      expect(parts[2].text).toContain('Juniper Blue Metallic');
      expect(parts[2].text).toContain('IMAGE 2');
    });

    it('automatically retries repaint with border-cropped color swatch when Vision detects a foreign dealership watermark (e.g. Toyota Fedeocasion)', async () => {
      const sharp = (await import('sharp')).default;
      const fakeSrc = Buffer.from('fake-exterior-source');
      const mockBucket = createMockBucket(fakeSrc);
      const badGenB64 = Buffer.from('bad-with-fedeocasion-watermark').toString('base64');
      const cleanGenB64 = Buffer.from('clean-repainted-car').toString('base64');

      // Real 200x150 JPEG color reference so cropColorReferenceMargins exercises actual sharp cropping
      const swatchBuf = await sharp({
        create: { width: 200, height: 150, channels: 3, background: { r: 20, g: 20, b: 24 } },
      })
        .jpeg()
        .toBuffer();
      const swatchB64 = swatchBuf.toString('base64');

      const generateContent = vi
        .fn()
        // Attempt 1 image generation (leaks foreign watermark)
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: badGenB64 } }] } }],
        })
        // Attempt 1 Vision brand-safety audit -> REJECTED
        .mockResolvedValueOnce({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      foreignWatermarkOrBranding: true,
                      onlyColorChanged: false,
                      studioAndHeaderPreserved: false,
                      fidelidadPorcentaje: 20,
                      reason: 'Apareció la marca de agua externa "Toyota Fedeocasion" en lugar de nuestra cabecera.',
                    }),
                  },
                ],
              },
            },
          ],
        })
        // Attempt 2 automatic retry image generation (clean)
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: cleanGenB64 } }] } }],
        })
        // Attempt 2 Vision brand-safety audit -> PASSED
        .mockResolvedValueOnce({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      foreignWatermarkOrBranding: false,
                      onlyColorChanged: true,
                      studioAndHeaderPreserved: true,
                      fidelidadPorcentaje: 99,
                      reason: 'Solo se cambió el color exterior a negro azabache sin marcas externas.',
                    }),
                  },
                ],
              },
            },
          ],
        });

      const result = await generateStockPackPhoto({ models: { generateContent } }, mockBucket, {
        mode: 'repaint_pack',
        marca: 'TOYOTA',
        modelo: 'YARIS CROSS',
        version: 'ACTIVE TECH',
        anio: '2020-2024',
        color: 'NEGRO AZABACHE (ATTITUDE BLACK)',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/01.jpg',
        referenceImages: [
          {
            base64: `data:image/jpeg;base64,${swatchB64}`,
            contentType: 'image/jpeg',
            role: 'color_ref',
          },
        ],
      });

      expect(generateContent).toHaveBeenCalledTimes(4); // attempt 1 + audit 1 + retry + audit 2
      expect(result.base64).toBe(`data:image/jpeg;base64,${cleanGenB64}`);
      expect(result.audit?.aprobado).toBe(true);
      expect(result.audit?.observaciones).toContain('reintento automático de seguridad de marca');

      // Verify retry call received cropped swatch (smaller dimensions) AND explicit retry reason
      const retryParts = generateContent.mock.calls[2][0].contents[0].parts;
      expect(retryParts[1].inlineData.data).not.toBe(swatchB64);
      const croppedMeta = await sharp(Buffer.from(retryParts[1].inlineData.data, 'base64')).metadata();
      expect(croppedMeta.width).toBeLessThan(200);
      expect(croppedMeta.height).toBeLessThan(150);
      expect(retryParts[2].text).toContain('CRITICAL AUTOMATIC RETRY CORRECTION');
      expect(retryParts[2].text).toContain('Toyota Fedeocasion');
    });

    it('rejects exterior repaint_pack generation when no color reference image is provided', async () => {
      const fakeSrc = Buffer.from('fake-exterior-amber');
      const mockBucket = createMockBucket(fakeSrc);
      const mockAi = { models: { generateContent: vi.fn() } };

      await expect(
        generateStockPackPhoto(mockAi, mockBucket, {
          mode: 'repaint_pack',
          marca: 'TOYOTA',
          modelo: 'YARIS CROSS',
          color: 'AZUL NÉBULA',
          angleTag: 'DIAGONAL DELANTERA DERECHA',
          sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/01.jpg',
        })
      ).rejects.toThrow(/obligatorio seleccionar una foto de referencia del nuevo color/i);
      expect(mockAi.models.generateContent).not.toHaveBeenCalled();
    });

    it('uses reference images + studio template + runs Vision fidelity audit in new_vehicle mode', async () => {
      const tplBuf = Buffer.from('studio-template');
      const mockBucket = createMockBucket(tplBuf);
      const generatedB64 = Buffer.from('generated-208-2k').toString('base64');
      const generateContent = vi
        .fn()
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: generatedB64 } }] } }],
        })
        .mockResolvedValueOnce({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      fidelidadPorcentaje: 96,
                      aprobado: true,
                      observaciones: 'Pilotos horizontales 2024 y llantas clavadas.',
                    }),
                  },
                ],
              },
            },
          ],
        });
      const mockAi = { models: { generateContent } };

      const result = await generateStockPackPhoto(mockAi, mockBucket, {
        mode: 'new_vehicle',
        marca: 'PEUGEOT',
        modelo: '208',
        anio: '2024',
        version: 'GT',
        color: 'AMARILLO ÁGUEDA',
        angleTag: 'TRASERA',
        studioStyle: 'toyota_ocasion',
        templatePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE/AMBAR/04.jpg',
        referenceImages: [
          { base64: 'data:image/jpeg;base64,cmVmLXJlYXI=', role: 'angle_ref' },
          { base64: 'data:image/jpeg;base64,YW5jaG9yLWZyb250', role: 'anchor_front' },
        ],
      });

      expect(result.modelUsed).toBe('gemini-3-pro-image');
      expect(result.audit?.fidelidadPorcentaje).toBe(96);
      expect(result.audit?.aprobado).toBe(true);
      expect(generateContent).toHaveBeenCalledTimes(2);
      // 3 inlineData parts (template + angle_ref + anchor_front) + 1 prompt text part
      expect(generateContent.mock.calls[0][0].contents[0].parts).toHaveLength(4);
    });

    it('falls back cleanly to gemini-3.1-flash-image if gemini-3-pro-image fails', async () => {
      const generatedB64 = Buffer.from('fallback-img').toString('base64');
      const generateContent = vi
        .fn()
        .mockRejectedValueOnce(new Error('Model temporarily unavailable (grounding)'))
        .mockRejectedValueOnce(new Error('Model temporarily unavailable (direct)'))
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: generatedB64 } }] } }],
        });
      const mockAi = { models: { generateContent } };

      const result = await generateStockPackPhoto(mockAi, null, {
        mode: 'new_vehicle',
        marca: 'PEUGEOT',
        modelo: '208',
        color: 'ROJO',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        studioStyle: 'neutro',
      });

      expect(result.modelUsed).toBe('gemini-3.1-flash-image');
      expect(result.base64).toBe(`data:image/jpeg;base64,${generatedB64}`);
    });
  });

  describe('Prompt builders', () => {
    it('enforces neutral grey studio floor in repaint prompt', () => {
      const p = buildRepaintPrompt({ marca: 'TOYOTA', modelo: 'YARIS CROSS', color: 'AZUL NÉBULA' });
      expect(p).toContain('NEUTRAL LIGHT GREY');
      expect(p).toContain('AZUL NÉBULA');
    });

    it('mentions gear selector fidelity in interior prompt and consistency anchor in exterior prompt', () => {
      const interiorPrompt = buildNewVehiclePrompt({
        marca: 'PEUGEOT',
        modelo: '208',
        version: 'GT',
        anio: '2024',
        color: 'AMARILLO',
        angleTag: 'INTERIOR / SALPICADERO',
        transmision: 'AUTOMÁTICO',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: true,
        hasAnchorFront: false,
      });
      expect(interiorPrompt).toContain('e-Toggle');
      expect(interiorPrompt).toContain('AUTOMÁTICO');

      const exteriorPrompt = buildNewVehiclePrompt({
        marca: 'PEUGEOT',
        modelo: '208',
        version: 'GT',
        anio: '2024',
        color: 'AMARILLO ÁGUEDA',
        angleTag: 'LATERAL IZQUIERDO',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: false,
        hasAnchorFront: true,
      });
      expect(exteriorPrompt).toContain('AMARILLO ÁGUEDA');
      expect(exteriorPrompt).toContain('CONSISTENCY ANCHOR');
    });

    it('forbids portaplacas and third-party dealership names on front/rear AI stock photos and repaints', () => {
      const frontPrompt = buildNewVehiclePrompt({
        marca: 'TOYOTA',
        modelo: 'RAV4',
        anio: '2023',
        color: 'GRIS GRAFITO',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: true,
        hasAnchorFront: false,
      });
      expect(frontPrompt).toContain('FRAMELESS');
      expect(frontPrompt).toContain('Toyota Ocasión');
      expect(frontPrompt).toContain('ZERO numbers/digits');
      expect(frontPrompt).toContain('portaplacas');

      const rearPrompt = buildNewVehiclePrompt({
        marca: 'TOYOTA',
        modelo: 'RAV4',
        anio: '2023',
        color: 'GRIS GRAFITO',
        angleTag: 'TRASERA',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: true,
        hasAnchorFront: true,
      });
      expect(rearPrompt).toContain('FRAMELESS');
      expect(rearPrompt).toContain('portaplacas');
      expect(rearPrompt).toContain('ZERO third-party dealership names');

      const repaintPrompt = buildRepaintPrompt({
        marca: 'TOYOTA',
        modelo: 'RAV4',
        color: 'BLANCO PERLADO',
      });
      expect(repaintPrompt).toContain('portaplacas');
      expect(repaintPrompt).toContain('COMPLETELY REMOVE');
    });

    it('uses dedicated close-up studio prompt for DETALLE LLANTA and DETALLE shots without license plate instructions', () => {
      const detailPrompt = buildNewVehiclePrompt({
        marca: 'PEUGEOT',
        modelo: '208',
        version: 'GT',
        anio: '2024',
        color: 'AMARILLO ÁGUEDA',
        angleTag: 'DETALLE LLANTA',
        studioStyle: 'toyota_ocasion',
        plateText: 'Toyota Ocasión',
        hasTemplate: false,
        hasAngleRef: true,
        hasAnchorFront: true,
      });
      expect(detailPrompt).toContain('close-up detail photograph');
      expect(detailPrompt).toContain('DETALLE LLANTA');
      expect(detailPrompt).toContain('wheel spoke design');
      expect(detailPrompt).toContain('CONSISTENCY ANCHOR');
      expect(detailPrompt).not.toContain('License plate:');
    });

    it('injects CRITICAL USER CORRECTION FEEDBACK into both new_vehicle and repaint prompts and attaches previous image', async () => {
      const feedbackText = 'Las llantas no son así, deben ser negras de 5 radios y faros más finos';
      const newPrompt = buildNewVehiclePrompt({
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2024',
        color: 'ROJO',
        angleTag: 'FRONTAL',
        studioStyle: 'toyota_ocasion',
        hasTemplate: false,
        hasAngleRef: true,
        hasAnchorFront: false,
        regenerationFeedback: feedbackText,
        hasPreviousGenerated: true,
      });
      expect(newPrompt).toContain('CRITICAL USER CORRECTION FEEDBACK (HIGHEST PRIORITY)');
      expect(newPrompt).toContain(feedbackText);
      expect(newPrompt).toContain('PREVIOUSLY GENERATED');

      const repaintPrompt = buildRepaintPrompt({
        marca: 'TOYOTA',
        modelo: 'YARIS CROSS',
        color: 'AZUL',
        regenerationFeedback: 'Queda un reflejo ámbar en el paragolpes trasero',
        hasPreviousGenerated: true,
      });
      expect(repaintPrompt).toContain('CRITICAL USER CORRECTION FEEDBACK (HIGHEST PRIORITY)');
      expect(repaintPrompt).toContain('Queda un reflejo ámbar en el paragolpes trasero');

      const fixedB64 = Buffer.from('fixed-2k-img').toString('base64');
      const generateContent = vi
        .fn()
        .mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ inlineData: { data: fixedB64 } }] } }],
        })
        .mockResolvedValueOnce({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      fidelidadPorcentaje: 97,
                      aprobado: true,
                      observaciones: 'Llantas negras de 5 radios corregidas.',
                    }),
                  },
                ],
              },
            },
          ],
        });
      const mockAi = { models: { generateContent } };

      const res = await generateStockPackPhoto(mockAi, null, {
        mode: 'new_vehicle',
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2024',
        color: 'ROJO',
        angleTag: 'FRONTAL',
        studioStyle: 'neutro',
        referenceImages: [{ base64: 'data:image/jpeg;base64,cmVm', role: 'angle_ref' }],
        regenerationFeedback: feedbackText,
        previousGeneratedBase64: 'data:image/jpeg;base64,cHJldg==',
      });

      expect(res.audit?.fidelidadPorcentaje).toBe(97);
      // Parts: angle_ref + previousGenerated + prompt text = 3
      expect(generateContent.mock.calls[0][0].contents[0].parts).toHaveLength(3);
      // Vision audit prompt receives the user feedback to verify the fix
      const auditText = generateContent.mock.calls[1][0].contents[0].parts[2].text;
      expect(auditText).toContain(feedbackText);
    });
  });

  describe('Deterministic web header preservation & VehicleVisualSpec', () => {
    it('strips top 20% header banner to pure white and supports horizontal studio floor flipping', async () => {
      const sharp = (await import('sharp')).default;
      const { stripTopHeaderBanner } = await import('../../server/stockPackAiService');

      const w = 200;
      const h = 150;
      const raw = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 3;
          if (y < 28) {
            // Dark top banner
            raw[idx] = 10;
            raw[idx + 1] = 10;
            raw[idx + 2] = 10;
          } else if (x < w / 2) {
            // Left half red, right half blue to test horizontal flip
            raw[idx] = 220;
            raw[idx + 1] = 20;
            raw[idx + 2] = 20;
          } else {
            raw[idx] = 20;
            raw[idx + 1] = 40;
            raw[idx + 2] = 220;
          }
        }
      }
      const inputJpeg = await sharp(raw, { raw: { width: w, height: h, channels: 3 } })
        .jpeg({ quality: 95 })
        .toBuffer();

      const stripped = await stripTopHeaderBanner(inputJpeg, { flipHorizontally: true });
      const out = await sharp(stripped).raw().toBuffer({ resolveWithObject: true });

      // Top row must now be pure white (~255)
      const topIdx = (5 * out.info.width + 50) * out.info.channels;
      expect(out.data[topIdx]).toBeGreaterThan(245);
      expect(out.data[topIdx + 1]).toBeGreaterThan(245);
      expect(out.data[topIdx + 2]).toBeGreaterThan(245);

      // Lower-left pixel must now be BLUE (flipped from right half!)
      const lowerLeftIdx = (100 * out.info.width + 20) * out.info.channels;
      expect(out.data[lowerLeftIdx + 2]).toBeGreaterThan(180);
      expect(out.data[lowerLeftIdx]).toBeLessThan(60);
    });

    it('deterministically composites exact top dealership banner onto generated exterior studio image and skips bright non-banner sources', async () => {
      const sharp = (await import('sharp')).default;
      const { applyDeterministicStudioHeader } = await import('../../server/stockPackAiService');

      const w = 240;
      const h = 180;
      // Reference studio photo with dark-to-white top gradient (y=0..34) + crisp white logo square at (15..40, 6..18)
      const refRaw = Buffer.alloc(w * h * 3, 255);
      for (let y = 0; y < 35; y++) {
        const lum = Math.min(255, Math.round((y / 34) * 255));
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 3;
          const inLogo = x >= 15 && x <= 40 && y >= 6 && y <= 18;
          const v = inLogo ? 255 : lum;
          refRaw[idx] = v;
          refRaw[idx + 1] = v;
          refRaw[idx + 2] = v;
        }
      }
      const refJpeg = await sharp(refRaw, { raw: { width: w, height: h, channels: 3 } })
        .jpeg({ quality: 98 })
        .toBuffer();

      // Generated image with pure white upper wall (y=0..60) and red car body below (y=61..180)
      const genRaw = Buffer.alloc(w * h * 3, 255);
      for (let y = 61; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 3;
          genRaw[idx] = 200;
          genRaw[idx + 1] = 25;
          genRaw[idx + 2] = 35;
        }
      }
      const genJpeg = await sharp(genRaw, { raw: { width: w, height: h, channels: 3 } })
        .jpeg({ quality: 98 })
        .toBuffer();

      const res = await applyDeterministicStudioHeader(genJpeg, refJpeg);
      expect(res.applied).toBe(true);
      const out = await sharp(res.buffer).raw().toBuffer({ resolveWithObject: true });

      // Top-right area (y=2, x=200) must be dark black from header gradient
      const topRightIdx = (2 * w + 200) * out.info.channels;
      expect(out.data[topRightIdx]).toBeLessThan(40);
      // White logo pixel (y=12, x=25) must remain bright white
      const logoIdx = (12 * w + 25) * out.info.channels;
      expect(out.data[logoIdx]).toBeGreaterThan(230);
      // Lower red car body (y=120, x=120) must stay untouched red
      const carIdx = (120 * w + 120) * out.info.channels;
      expect(out.data[carIdx]).toBeGreaterThan(170);
      expect(out.data[carIdx + 1]).toBeLessThan(60);

      // Plain bright white photo without a dark header must NOT trigger compositing
      const brightRef = await sharp(Buffer.alloc(w * h * 3, 250), { raw: { width: w, height: h, channels: 3 } })
        .jpeg()
        .toBuffer();
      const skipped = await applyDeterministicStudioHeader(genJpeg, brightRef);
      expect(skipped.applied).toBe(false);

      // With overwriteStrip: true (repaint_pack), even a bright red foreign logo painted in the top header MUST be erased
      const foreignGenRaw = Buffer.from(genRaw);
      for (let y = 5; y < 22; y++) {
        for (let x = 100; x < 160; x++) {
          const idx = (y * w + x) * 3;
          foreignGenRaw[idx] = 240;
          foreignGenRaw[idx + 1] = 10;
          foreignGenRaw[idx + 2] = 10;
        }
      }
      const foreignGenJpeg = await sharp(foreignGenRaw, { raw: { width: w, height: h, channels: 3 } })
        .jpeg({ quality: 98 })
        .toBuffer();
      const overwritten = await applyDeterministicStudioHeader(foreignGenJpeg, refJpeg, { overwriteStrip: true });
      expect(overwritten.applied).toBe(true);
      const ovOut = await sharp(overwritten.buffer).raw().toBuffer({ resolveWithObject: true });
      // Where foreign red text was (y=10, x=130), the original dark gradient must now be restored (red channel << 120)
      const foreignSpotIdx = (10 * w + 130) * ovOut.info.channels;
      expect(ovOut.data[foreignSpotIdx]).toBeLessThan(120);
      // Original white logo at (y=12, x=25) remains crisp white
      const ovLogoIdx = (12 * w + 25) * ovOut.info.channels;
      expect(ovOut.data[ovLogoIdx]).toBeGreaterThan(220);
    });

    it('resolves and caches VehicleVisualSpec once and injects exact generation/trim cues & headerless white top rule into prompts', async () => {
      const { resolveVehicleVisualSpec } = await import('../../server/stockPackAiService');
      const specJson = {
        faceliftName: 'Highland (2024-2025)',
        officialColorName: 'Ultra Red',
        exteriorCues: 'Faros finos LED sin antinieblas',
        wheelCues: 'Llantas Photon 18 pulgadas oscuras',
        rearCues: 'Pilotos en C y letras TESLA sin Dual Motor',
        interiorCues: 'Volante sin palancas con tira LED ambiental',
        avoidCues: 'Evitar faros antiguos 2017-2023 y pinzas rojas',
        searchAliasEn: '2025 Tesla Model 3 Highland Ultra Red',
      };
      const generateContent = vi.fn(async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(specJson) }] } }],
      }));
      const mockAi = { models: { generateContent } };

      const first = await resolveVehicleVisualSpec(mockAi, {
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2025',
        version: 'STANDARD RANGE',
        color: 'ROJO',
      });
      const second = await resolveVehicleVisualSpec(mockAi, {
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2025',
        version: 'STANDARD RANGE',
        color: 'ROJO',
      });

      expect(first?.faceliftName).toBe('Highland (2024-2025)');
      expect(second?.officialColorName).toBe('Ultra Red');
      expect(generateContent).toHaveBeenCalledTimes(1); // served from TTL cache on second call

      const prompt = buildNewVehiclePrompt({
        marca: 'TESLA',
        modelo: 'MODEL 3',
        anio: '2025',
        version: 'STANDARD RANGE',
        color: 'ROJO',
        angleTag: 'DIAGONAL TRASERA DERECHA',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: true,
        hasAnchorFront: true,
        useDeterministicHeader: true,
        vehicleSpec: first,
      });
      expect(prompt).toContain('PURE SOLID WHITE (#FFFFFF)');
      expect(prompt).toContain('ZERO logos');
      expect(prompt).toContain('Highland (2024-2025)');
      expect(prompt).toContain('Llantas Photon 18 pulgadas oscuras');
      expect(prompt).toContain('Pilotos en C y letras TESLA sin Dual Motor');
    });

    it('builds multilingual paint tokens, prioritizes matching-color HTML images, and avoids omitColor fallback in colorFocus mode', async () => {
      const { buildColorSearchTokens, discoverReferenceArticleUrls } = await import('../../server/stockPackAiService');
      const tokens = buildColorSearchTokens('NEGRO AZABACHE (ATTITUDE BLACK)', 'Negro Azabache (Attitude Black)');
      expect(tokens.englishPrimary).toBe('black');
      expect(tokens.positive).toEqual(expect.arrayContaining(['negro', 'black', 'azabache', 'attitude', 'eclipse']));
      expect(tokens.negative).toEqual(expect.arrayContaining(['white', 'red', 'blue', 'green', 'silver']));

      const html = `
        <figure><img src="https://cdn.example.com/toyota-yaris-cross-white-front.jpg" alt="Toyota Yaris Cross blanco" /></figure>
        <figure><img src="https://cdn.example.com/toyota-yaris-cross-interior-dashboard.jpg" alt="Toyota Yaris Cross interior" /></figure>
        <figure><img src="https://cdn.example.com/toyota-yaris-cross-attitude-black-exterior.jpg" alt="Toyota Yaris Cross Attitude Black" /></figure>
      `;
      const extracted = extractVehicleImageUrlsFromHtml(
        html,
        'https://autoscout24.es/lst/toyota/yaris-cross',
        'TOYOTA',
        'YARIS CROSS',
        undefined,
        { colorFocus: true, colorTokens: tokens }
      );
      expect(extracted[0]).toContain('attitude-black');
      expect(extracted.find((u) => u.includes('interior'))).toBeUndefined();

      // In colorFocus mode, even if grounding returns 0 URLs, discoverReferenceArticleUrls must NOT run an omitColor fallback
      const generateContent = vi.fn().mockResolvedValue({
        candidates: [{ groundingMetadata: { groundingChunks: [] }, content: { parts: [{ text: '' }] } }],
      });
      await discoverReferenceArticleUrls(
        { models: { generateContent } },
        {
          marca: 'TOYOTA',
          modelo: 'YARIS CROSS',
          anio: '2020-2024',
          version: 'ACTIVE TECH',
          color: 'NEGRO AZABACHE (ATTITUDE BLACK)',
          colorFocus: true,
        }
      );
      expect(generateContent).toHaveBeenCalledTimes(1);
      const sentPrompt = generateContent.mock.calls[0][0].contents[0].parts[0].text;
      expect(sentPrompt).toContain('NEGRO AZABACHE (ATTITUDE BLACK)');
      expect(sentPrompt).toContain('autoscout24.es');
    });

    it('uses transmision and notasAdicionales in new_vehicle spec resolution, queries, HTML scoring, and anti-watermark prompt', async () => {
      const {
        buildExtraSpecSearchTokens,
        resolveVehicleVisualSpec,
        discoverReferenceArticleUrls,
        buildColorSearchTokens,
      } = await import('../../server/stockPackAiService');

      const extSpec = buildExtraSpecSearchTokens(
        'Techo bitono negro, llantas negras 19 pulgadas',
        'AUTOMÁTICO',
        false
      );
      expect(extSpec.enQueryTerms).toContain('bi-tone black roof');
      expect(extSpec.enQueryTerms).toContain('19 inch wheels');
      expect(extSpec.tokens).toEqual(expect.arrayContaining(['bitono', 'black', '19']));

      const intSpec = buildExtraSpecSearchTokens('Asientos deportivos cuero con costuras rojas', 'MANUAL', true);
      expect(intSpec.esQueryTerms).toContain('cambio manual');
      expect(intSpec.enQueryTerms).toContain('manual gearbox');
      expect(intSpec.tokens).toEqual(expect.arrayContaining(['manual', 'leather', 'sport']));

      // HTML extractor boosts images matching color + noteTokens on exterior new_vehicle searches
      const colorTokens = buildColorSearchTokens('BLANCO PERLADO', 'Pearl White');
      const html = `
        <figure><img src="https://cdn.example.com/toyota-chr-yellow-side.jpg" alt="Toyota C-HR amarillo" /></figure>
        <figure><img src="https://cdn.example.com/toyota-chr-grsport-pearl-white-bitone-front.jpg" alt="Toyota C-HR GR Sport Pearl White bi-tone" /></figure>
      `;
      const extracted = extractVehicleImageUrlsFromHtml(
        html,
        'https://km77.com/coches/toyota/c-hr',
        'TOYOTA',
        'C-HR',
        'DIAGONAL DELANTERA DERECHA',
        { colorFocus: false, colorTokens, noteTokens: extSpec.tokens }
      );
      expect(extracted[0]).toContain('grsport-pearl-white-bitone');

      // resolveVehicleVisualSpec and discoverReferenceArticleUrls include transmision & notasAdicionales
      const specMock = vi.fn(async (_args: any) => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    faceliftName: 'Mk2 2024',
                    officialColorName: 'Blanco Perlado Iceberg',
                    exteriorCues: 'Techo bitono negro GR Sport',
                    wheelCues: 'Llantas negras 19 pulgadas',
                    rearCues: 'Pilotos LED continuos C-HR',
                    interiorCues: 'Asientos deportivos GR Sport cambio manual',
                    avoidCues: 'Evitar Mk1 2016-2023',
                    searchAliasEn: '2024 Toyota C-HR GR Sport Pearl White bi-tone',
                  }),
                },
              ],
            },
          },
        ],
      }));
      const spec = await resolveVehicleVisualSpec(
        { models: { generateContent: specMock } },
        {
          marca: 'TOYOTA',
          modelo: 'C-HR',
          anio: '2024',
          version: 'GR SPORT',
          color: 'BLANCO PERLADO',
          transmision: 'MANUAL',
          notasAdicionales: 'Techo bitono negro, llantas negras 19 pulgadas',
        }
      );
      expect(spec?.faceliftName).toBe('Mk2 2024');
      const specPromptText = specMock.mock.calls[0]?.[0]?.contents?.[0]?.parts?.[0]?.text || '';
      expect(specPromptText).toContain('Techo bitono negro');
      expect(specPromptText).toContain('MANUAL');

      const discoverMock = vi.fn().mockResolvedValue({
        candidates: [{ groundingMetadata: { groundingChunks: [] }, content: { parts: [{ text: '' }] } }],
      });
      await discoverReferenceArticleUrls(
        { models: { generateContent: discoverMock } },
        {
          marca: 'TOYOTA',
          modelo: 'C-HR',
          anio: '2024',
          version: 'GR SPORT',
          color: 'BLANCO PERLADO',
          transmision: 'MANUAL',
          notasAdicionales: 'Techo bitono negro, asientos deportivos',
          targetAngle: 'INTERIOR / SALPICADERO',
          vehicleSpec: spec,
        }
      );
      const discoverPrompt = discoverMock.mock.calls[0][0].contents[0].parts[0].text;
      expect(discoverPrompt).toContain('cambio manual');
      expect(discoverPrompt).toContain('asientos deportivos');
      expect(discoverPrompt).not.toContain('Pearl White');
      expect(discoverMock).toHaveBeenCalledTimes(2); // fallback without extra notes when primary returns 0 URLs

      // buildNewVehiclePrompt includes zero-watermark brand-safety rule
      const newPrompt = buildNewVehiclePrompt({
        marca: 'TOYOTA',
        modelo: 'C-HR',
        anio: '2024',
        version: 'GR SPORT',
        color: 'BLANCO PERLADO',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        studioStyle: 'toyota_ocasion',
        hasTemplate: true,
        hasAngleRef: true,
        hasAnchorFront: false,
        useDeterministicHeader: true,
        vehicleSpec: spec,
        notasAdicionales: 'Techo bitono negro',
      });
      expect(newPrompt).toContain('BRAND SAFETY (ZERO TOLERANCE)');
      expect(newPrompt).toContain('NEVER copy any third-party dealership name, watermark');
    });

    it('never misclassifies "Dark Blue Pearl" as white, enforces dark/light shade polarity, and wires color_ref into new_vehicle generation', async () => {
      const { buildColorSearchTokens, generateStockPackPhoto } = await import('../../server/stockPackAiService');

      const darkBlue = buildColorSearchTokens('DARK BLUE PEARL', 'Dark Blue Pearl');
      expect(darkBlue.englishPrimary).toBe('dark blue');
      expect(darkBlue.shade).toBe('dark');
      expect(darkBlue.positive).toContain('blue');
      expect(darkBlue.positive).toContain('dark');
      expect(darkBlue.positive).not.toContain('white');
      expect(darkBlue.positive).not.toContain('blanco');
      expect(darkBlue.positive).not.toContain('celeste');
      expect(darkBlue.negative).toEqual(expect.arrayContaining(['white', 'blanco', 'khaki', 'celeste', 'light']));

      const pearlWhite = buildColorSearchTokens('BLANCO PERLADO', 'Pearl White');
      expect(pearlWhite.englishPrimary).toBe('white');
      expect(pearlWhite.positive).toContain('white');
      expect(pearlWhite.negative).toContain('blue');

      const promptWithColorRef = buildNewVehiclePrompt({
        marca: 'SUBARU',
        modelo: 'XV',
        anio: '2018',
        version: 'EXECUTIVE PLUS',
        color: 'DARK BLUE PEARL',
        angleTag: 'DIAGONAL DELANTERA DERECHA',
        studioStyle: 'toyota_ocasion',
        hasTemplate: false,
        hasAngleRef: true,
        hasAnchorFront: false,
        hasColorRef: true,
      });
      expect(promptWithColorRef).toContain('CRITICAL COLOR SWATCH (Color Reference Image — HIGHEST PRIORITY FOR PAINT COLOR)');
      expect(promptWithColorRef).toContain('COMPLETELY IGNORE the Angle Reference\'s paint color');

      const genMock = vi.fn().mockResolvedValue({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { data: Buffer.from('generated-dark-blue').toString('base64') } }],
            },
          },
        ],
      });
      await generateStockPackPhoto(
        { models: { generateContent: genMock } },
        null,
        {
          mode: 'new_vehicle',
          marca: 'SUBARU',
          modelo: 'XV',
          anio: '2018',
          version: 'EXECUTIVE PLUS',
          color: 'DARK BLUE PEARL',
          angleTag: 'DIAGONAL DELANTERA DERECHA',
          studioStyle: 'neutro',
          referenceImages: [
            { base64: 'data:image/jpeg;base64,YW5nbGUtcmVm', contentType: 'image/jpeg', role: 'angle_ref' },
            { base64: 'data:image/jpeg;base64,Y29sb3ItcmVm', contentType: 'image/jpeg', role: 'color_ref' },
          ],
        }
      );
      const sentParts = genMock.mock.calls[0][0].contents[0].parts;
      const sentPrompt = sentParts.find((p: any) => typeof p.text === 'string')?.text || '';
      expect(sentParts.filter((p: any) => Boolean(p.inlineData))).toHaveLength(2);
      expect(sentPrompt).toContain('CRITICAL COLOR SWATCH');
      expect(sentPrompt).toContain('DARK BLUE PEARL');
    });
  });
});
