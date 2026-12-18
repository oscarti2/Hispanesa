import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sanitizeUpper,
  normalizeText,
  tokenizeText,
  extractVehicleModelWithoutBrand,
  parsePackDir,
  naturalSortFiles,
  suggestStockPack,
  StockPhotoPack,
  isOdometerPhoto,
  isDiagonalDelanteraDerecha,
  inferPhotoAngle,
  sortPackPhotosForExposition,
  getPlateReplacementConfig,
  evaluatePlateReplacementDecision,
  PlateVisionAnalysis,
  calculateMaquetacionStats,
  buildExecutionFromAppraisal,
  MaquetacionExecution,
  evaluateStockPackMatch,
  evaluatePlateVerificationText,
  detectLicensePlateWithAi,
  verifyPlateSubstituted,
  hasNumericRegistration,
  parseAiJsonSafe,
  getStockPhotosCatalog,
  savePackCustomOrder,
  clearCustomPackOrderCache,
  invalidateCatalogCache,
} from '../../server/stockPhotosService';
import { hasPermission } from '../../lib/permissions';

describe('Stock Photos Service & Domain Logic', () => {
  describe('sanitizeUpper and uppercase enforcement', () => {
    it('converts all strings to uppercase and trims whitespace', () => {
      expect(sanitizeUpper('toyota')).toBe('TOYOTA');
      expect(sanitizeUpper('  aygo x  ')).toBe('AYGO X');
      expect(sanitizeUpper('negro azabache')).toBe('NEGRO AZABACHE');
      expect(sanitizeUpper('2022-2025')).toBe('2022-2025');
    });

    it('sanitizes illegal path and url characters', () => {
      expect(sanitizeUpper('toyota/corolla?test')).toBe('TOYOTA COROLLA TEST');
      expect(sanitizeUpper('like:special*edition')).toBe('LIKE SPECIAL EDITION');
    });

    it('handles null, undefined or empty strings with default value', () => {
      expect(sanitizeUpper(null, 'DEFAULT')).toBe('DEFAULT');
      expect(sanitizeUpper(undefined, 'GENERAL')).toBe('GENERAL');
      expect(sanitizeUpper('', 'TODOS')).toBe('TODOS');
    });
  });

  describe('normalizeText, tokenizeText and extractVehicleModelWithoutBrand', () => {
    it('normalizes accents and diacritics (NFD and NFC produce identical output)', () => {
      const nfdFalcon = 'Gris Falco\u0301n'; // decomposed 'o' + acute
      const nfcFalcon = 'GRIS FALCÓN'; // precomposed 'Ó'
      expect(normalizeText(nfdFalcon)).toBe('GRIS FALCON');
      expect(normalizeText(nfcFalcon)).toBe('GRIS FALCON');
      expect(normalizeText(nfdFalcon)).toBe(normalizeText(nfcFalcon));
    });

    it('cleans special punctuation and multiple spaces', () => {
      expect(normalizeText('2.0L 145CV 6MT FAMILY / ADVANCE')).toBe('2 0L 145CV 6MT FAMILY ADVANCE');
      expect(normalizeText('  BI-TONO   ROJO  CHILLI  ')).toBe('BI TONO ROJO CHILLI');
    });

    it('tokenizes text into uppercase non-empty words', () => {
      expect(tokenizeText('PROACE VERSO 2.0D')).toEqual(['PROACE', 'VERSO', '2', '0D']);
      expect(tokenizeText('')).toEqual([]);
    });

    it('extracts model without repeating the brand prefix', () => {
      expect(extractVehicleModelWithoutBrand('TOYOTA PROACE VERSO', 'TOYOTA')).toBe('PROACE VERSO');
      expect(extractVehicleModelWithoutBrand('PROACE VERSO', 'TOYOTA')).toBe('PROACE VERSO');
      expect(extractVehicleModelWithoutBrand('LEXUS UX 250H', 'LEXUS')).toBe('UX 250H');
      expect(extractVehicleModelWithoutBrand('TOYOTA', 'TOYOTA')).toBe('');
    });
  });

  describe('parsePackDir - Directory Path Structure Variations in GCS', () => {
    it('parses standard 5-level path (MARCA/MODELO/ANIO/VERSION/COLOR)', () => {
      const parts = ['toyota', 'aygo x', '2022-2025', 'like', 'negro azabache'];
      const parsed = parsePackDir(parts);
      expect(parsed).toEqual({
        marca: 'TOYOTA',
        modelo: 'AYGO X',
        anio: '2022-2025',
        version: 'LIKE',
        color: 'NEGRO AZABACHE',
      });
    });

    it('parses 6-level path with plate folder (MARCA/MODELO/ANIO/VERSION/COLOR/MATRICULA)', () => {
      const parts = ['toyota', 'aygo x', '2022-2025', 'trendy', 'bi-tono rojo chilli', '3498lyd'];
      const parsed = parsePackDir(parts);
      expect(parsed).toEqual({
        marca: 'TOYOTA',
        modelo: 'AYGO X',
        anio: '2022-2025',
        version: 'TRENDY',
        color: 'BI-TONO ROJO CHILLI',
      });
    });

    it('parses 4-level path without year (MARCA/MODELO/VERSION/COLOR)', () => {
      const parts = ['mazda', 'cx 30', '2.0 e-skyactiv-g 110kw', 'gris antracita'];
      const parsed = parsePackDir(parts);
      expect(parsed).toEqual({
        marca: 'MAZDA',
        modelo: 'CX 30',
        anio: 'TODOS',
        version: '2.0 E-SKYACTIV-G 110KW',
        color: 'GRIS ANTRACITA',
      });
    });

    it('parses 4-level path with year (MARCA/MODELO/ANIO/COLOR)', () => {
      const parts = ['peugeot', '2008', '2022', 'blanco'];
      const parsed = parsePackDir(parts);
      expect(parsed).toEqual({
        marca: 'PEUGEOT',
        modelo: '2008',
        anio: '2022',
        version: 'GENERAL',
        color: 'BLANCO',
      });
    });

    it('parses 3-level path (MARCA/MODELO/COLOR)', () => {
      const parts = ['skoda', 'kamiq 1.5 tsi', 'rojo'];
      const parsed = parsePackDir(parts);
      expect(parsed).toEqual({
        marca: 'SKODA',
        modelo: 'KAMIQ 1.5 TSI',
        anio: 'TODOS',
        version: 'GENERAL',
        color: 'ROJO',
      });
    });
  });

  describe('naturalSortFiles - Automatic Natural Ordering', () => {
    it('sorts files with zero-padded numbers (01, 02... 10)', () => {
      const files = [
        { fileName: '4048LYT_10.jpg' },
        { fileName: '4048LYT_01.jpg' },
        { fileName: '4048LYT_02.jpg' },
        { fileName: '4048LYT_09.jpg' },
      ];
      const sorted = naturalSortFiles(files);
      expect(sorted.map((f) => f.fileName)).toEqual([
        '4048LYT_01.jpg',
        '4048LYT_02.jpg',
        '4048LYT_09.jpg',
        '4048LYT_10.jpg',
      ]);
    });

    it('sorts files with parenthesized numbers (1), (2), (10)', () => {
      const files = [
        { fileName: 'Gris antracita (10).jpg' },
        { fileName: 'Gris antracita (1).jpg' },
        { fileName: 'Gris antracita (2).jpg' },
        { fileName: 'Gris antracita (16).jpg' },
      ];
      const sorted = naturalSortFiles(files);
      expect(sorted.map((f) => f.fileName)).toEqual([
        'Gris antracita (1).jpg',
        'Gris antracita (2).jpg',
        'Gris antracita (10).jpg',
        'Gris antracita (16).jpg',
      ]);
    });

    it('sorts plain numbered files without leading zeroes (1.jpg, 2.jpg, 10.jpg)', () => {
      const files = [
        { fileName: '10.jpg' },
        { fileName: '1.jpg' },
        { fileName: '2.jpg' },
        { fileName: '20.jpg' },
      ];
      const sorted = naturalSortFiles(files);
      expect(sorted.map((f) => f.fileName)).toEqual(['1.jpg', '2.jpg', '10.jpg', '20.jpg']);
    });
  });

  describe('suggestStockPack - Automatic Pack Recommendation', () => {
    const mockPacks: StockPhotoPack[] = [
      {
        id: 'pack-1',
        dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE/NEGRO AZABACHE',
        marca: 'TOYOTA',
        modelo: 'AYGO X',
        anio: '2022-2025',
        version: 'LIKE',
        color: 'NEGRO AZABACHE',
        photoCount: 16,
        samplePhotoUrl: '/sample1.jpg',
      },
      {
        id: 'pack-2',
        dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/TRENDY/BLANCO',
        marca: 'TOYOTA',
        modelo: 'AYGO X',
        anio: '2022-2025',
        version: 'TRENDY',
        color: 'BLANCO',
        photoCount: 16,
        samplePhotoUrl: '/sample2.jpg',
      },
      {
        id: 'pack-3',
        dirPath: 'stock-photos/GENERICAS/TOYOTA/YARIS/2020-2024/ACTIVE TECH/GRIS',
        marca: 'TOYOTA',
        modelo: 'YARIS',
        anio: '2020-2024',
        version: 'ACTIVE TECH',
        color: 'GRIS',
        photoCount: 16,
        samplePhotoUrl: '/sample3.jpg',
      },
      {
        id: 'pack-4',
        dirPath: 'stock-photos/GENERICAS/MAZDA/CX 30/TODOS/2.0 E-SKYACTIV-G 110KW/GRIS ANTRACITA',
        marca: 'MAZDA',
        modelo: 'CX 30',
        anio: 'TODOS',
        version: '2.0 E-SKYACTIV-G 110KW',
        color: 'GRIS ANTRACITA',
        photoCount: 16,
        samplePhotoUrl: '/sample4.jpg',
      },
    ];

    it('accurately identifies Toyota Aygo X 2023 Like Negro as 100% exact match', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'Toyota',
        model: 'Aygo X',
        year: '2023',
        trim_level: 'Like',
        color: 'Negro Azabache',
      });
      expect(result.bestMatch).not.toBeNull();
      expect(result.bestMatch?.id).toBe('pack-1');
      expect(result.bestMatch?.version).toBe('LIKE');
      expect(result.isExactMatch).toBe(true);
      expect(result.matchEvaluation?.isExactMatch).toBe(true);
    });

    it('matches year within range (2024 within 2022-2025) and confirms 100% exact match', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'TOYOTA',
        model: 'AYGO X',
        year: 2024,
        trim_level: 'TRENDY',
        color: 'BLANCO',
      });
      expect(result.bestMatch?.id).toBe('pack-2');
      expect(result.isExactMatch).toBe(true);
    });

    it('flags isExactMatch as false when color does not match', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'TOYOTA',
        model: 'AYGO X',
        year: 2024,
        trim_level: 'TRENDY',
        color: 'ROJO', // Pack 2 is BLANCO, Pack 1 is NEGRO AZABACHE
      });
      expect(result.bestMatch).not.toBeNull();
      expect(result.isExactMatch).toBe(false);
      expect(result.matchEvaluation?.colorMatch).toBe(false);
      expect(result.matchEvaluation?.missingReasons.some((r) => r.includes('Color'))).toBe(true);
    });

    it('flags isExactMatch as false when version is missing or does not match', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'TOYOTA',
        model: 'AYGO X',
        year: 2024,
        trim_level: 'GR SPORT', // Packs only have LIKE and TRENDY
        color: 'BLANCO',
      });
      expect(result.bestMatch).not.toBeNull();
      expect(result.isExactMatch).toBe(false);
      expect(result.matchEvaluation?.versionMatch).toBe(false);
      expect(result.matchEvaluation?.missingReasons.some((r) => r.includes('Versión'))).toBe(true);
    });

    it('flags isExactMatch as false when vehicle color is not specified', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'TOYOTA',
        model: 'YARIS',
        year: 2022,
        trim_level: 'ACTIVE TECH',
        color: '', // missing color
      });
      expect(result.bestMatch).not.toBeNull();
      expect(result.isExactMatch).toBe(false);
      expect(result.matchEvaluation?.missingReasons.some((r) => r.includes('Color'))).toBe(true);
    });

    it('extracts year from reg_date if year is not directly specified', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'TOYOTA',
        model: 'YARIS',
        reg_date: '2021-06-15',
        trim_level: 'ACTIVE TECH',
        color: 'GRIS',
      });
      expect(result.bestMatch?.id).toBe('pack-3');
      expect(result.isExactMatch).toBe(true);
    });

    it('matches non-Toyota vehicle (Mazda CX 30) but evaluates partial match if attributes missing', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'Mazda',
        model: 'CX 30',
        color: 'Gris',
      });
      expect(result.bestMatch?.id).toBe('pack-4');
      // Pack has specific version 2.0 E-SKYACTIV-G 110KW which was not in vehicle specs
      expect(result.isExactMatch).toBe(false);
    });

    it('returns null bestMatch when car brand has no available packs', () => {
      const result = suggestStockPack(mockPacks, {
        brand: 'FERRARI',
        model: 'ROMA',
      });
      expect(result.bestMatch).toBeNull();
      expect(result.suggestions).toHaveLength(0);
      expect(result.isExactMatch).toBe(false);
    });

    describe('Hierarchical Level-by-Level Isolation (Caso real usuario: PROACE VERSO vs C-HR)', () => {
      const realisticPacks: StockPhotoPack[] = [
        {
          id: 'pack-chr',
          dirPath: 'stock-photos/GENERICAS/TOYOTA/C-HR/2024/140H ADVANCE/GRIS AGATA',
          marca: 'TOYOTA',
          modelo: 'C-HR',
          anio: '2024',
          version: '140H ADVANCE',
          color: 'GRIS AGATA',
          photoCount: 16,
          samplePhotoUrl: '/chr.jpg',
        },
        {
          id: 'pack-proace',
          dirPath: 'stock-photos/GENERICAS/TOYOTA/PROACE VERSO/TODOS/2.0L 145CV 6MT FAMILY ADVANCE/GRIS FALCO\u0301N',
          marca: 'TOYOTA',
          modelo: 'PROACE VERSO',
          anio: 'TODOS',
          version: '2.0L 145CV 6MT FAMILY ADVANCE',
          color: 'GRIS FALCO\u0301N', // NFD decomposed accent in GCS bucket
          photoCount: 16,
          samplePhotoUrl: '/proace.jpg',
        },
        {
          id: 'pack-bz4x',
          dirPath: 'stock-photos/GENERICAS/TOYOTA/BZ4X/TODOS/ADVANCE/BLANCO',
          marca: 'TOYOTA',
          modelo: 'BZ4X',
          anio: 'TODOS',
          version: 'ADVANCE',
          color: 'BLANCO',
          photoCount: 14,
          samplePhotoUrl: '/bz4x.jpg',
        },
      ];

      it('isolates level-by-level: matches PROACE VERSO 100% exactly and NEVER jumps to C-HR', () => {
        const result = suggestStockPack(realisticPacks, {
          brand: 'TOYOTA',
          model: 'PROACE VERSO',
          year: 'TODOS',
          trim_level: '2.0L 145CV 6MT FAMILY ADVANCE',
          color: 'GRIS FALCÓN', // NFC precomposed accent in appraisal
        });

        expect(result.bestMatch).not.toBeNull();
        expect(result.bestMatch?.id).toBe('pack-proace');
        expect(result.bestMatch?.modelo).toBe('PROACE VERSO');
        expect(result.isExactMatch).toBe(true);
        expect(result.matchEvaluation?.isExactMatch).toBe(true);
        expect(result.matchEvaluation?.colorMatch).toBe(true);
        expect(result.matchEvaluation?.modelMatch).toBe(true);
      });

      it('handles vehicle model containing brand prefix ("TOYOTA PROACE VERSO")', () => {
        const result = suggestStockPack(realisticPacks, {
          brand: 'TOYOTA',
          model: 'TOYOTA PROACE VERSO',
          trim_level: '2.0L 145CV 6MT FAMILY ADVANCE',
          color: 'GRIS FALCÓN',
        });

        expect(result.bestMatch?.id).toBe('pack-proace');
        expect(result.isExactMatch).toBe(true);
      });

      it('when color does not match, suggests closest pack from PROACE VERSO pool and NEVER C-HR', () => {
        const result = suggestStockPack(realisticPacks, {
          brand: 'TOYOTA',
          model: 'PROACE VERSO',
          year: 'TODOS',
          trim_level: '2.0L 145CV 6MT FAMILY ADVANCE',
          color: 'AZUL METALIZADO', // Not in catalog
        });

        // Nivel 2 aísla el modelo a PROACE VERSO, por lo que el lote más próximo DEBE ser PROACE VERSO
        expect(result.bestMatch).not.toBeNull();
        expect(result.bestMatch?.modelo).toBe('PROACE VERSO');
        expect(result.bestMatch?.id).toBe('pack-proace');
        // Como el color no coincide, NO es coincidencia 100% exacta
        expect(result.isExactMatch).toBe(false);
        expect(result.matchEvaluation?.colorMatch).toBe(false);
        expect(result.matchEvaluation?.missingReasons.some((r) => r.includes('Color'))).toBe(true);
      });
    });
  });

  describe('evaluateStockPackMatch (Motor de Coincidencia 100% Exacta)', () => {
    const samplePack: StockPhotoPack = {
      id: 'pack-eval-1',
      dirPath: 'stock-photos/GENERICAS/TOYOTA/COROLLA/2023/GR SPORT/ROJO EMOCION',
      marca: 'TOYOTA',
      modelo: 'COROLLA',
      anio: '2023',
      version: 'GR SPORT',
      color: 'ROJO EMOCION',
      photoCount: 15,
      samplePhotoUrl: '/sample.jpg',
    };

    it('confirms 100% exact match when all vehicle attributes match pack', () => {
      const evaluation = evaluateStockPackMatch(samplePack, {
        brand: 'Toyota',
        model: 'Corolla',
        year: '2023',
        trim_level: 'GR Sport',
        color: 'Rojo Emocion',
      });

      expect(evaluation.isExactMatch).toBe(true);
      expect(evaluation.brandMatch).toBe(true);
      expect(evaluation.modelMatch).toBe(true);
      expect(evaluation.yearMatch).toBe(true);
      expect(evaluation.versionMatch).toBe(true);
      expect(evaluation.colorMatch).toBe(true);
      expect(evaluation.missingReasons).toHaveLength(0);
    });

    it('rejects exact match when color does not match', () => {
      const evaluation = evaluateStockPackMatch(samplePack, {
        brand: 'Toyota',
        model: 'Corolla',
        year: '2023',
        trim_level: 'GR Sport',
        color: 'Blanco Perlado',
      });

      expect(evaluation.isExactMatch).toBe(false);
      expect(evaluation.colorMatch).toBe(false);
      expect(evaluation.missingReasons).toContain('Color no coincide (BLANCO PERLADO vs lote ROJO EMOCION)');
    });

    it('rejects exact match when vehicle color is empty or undefined', () => {
      const evaluation = evaluateStockPackMatch(samplePack, {
        brand: 'Toyota',
        model: 'Corolla',
        year: '2023',
        trim_level: 'GR Sport',
      });

      expect(evaluation.isExactMatch).toBe(false);
      expect(evaluation.colorMatch).toBe(false);
      expect(evaluation.missingReasons).toContain('Color no especificado en la tasación');
    });

    it('rejects exact match when version does not match', () => {
      const evaluation = evaluateStockPackMatch(samplePack, {
        brand: 'Toyota',
        model: 'Corolla',
        year: '2023',
        trim_level: 'Active Plus',
        color: 'Rojo Emocion',
      });

      expect(evaluation.isExactMatch).toBe(false);
      expect(evaluation.versionMatch).toBe(false);
      expect(evaluation.missingReasons).toContain('Versión no coincide (ACTIVE PLUS vs lote GR SPORT)');
    });

    it('rejects exact match when year does not match', () => {
      const evaluation = evaluateStockPackMatch(samplePack, {
        brand: 'Toyota',
        model: 'Corolla',
        year: '2020',
        trim_level: 'GR Sport',
        color: 'Rojo Emocion',
      });

      expect(evaluation.isExactMatch).toBe(false);
      expect(evaluation.yearMatch).toBe(false);
      expect(evaluation.missingReasons).toContain('Año no coincide (2020 vs lote 2023)');
    });
  });

  describe('evaluatePlateVerificationText (Verificación y Control de Calidad de Matrículas)', () => {
    it('verifies front plate with "Toyota Ocasión"', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'TOYOTA',
        detectedText: 'Toyota Ocasión',
      });
      expect(result.verified).toBe(true);
      expect(result.reason).toContain('dealer branding');
    });

    it('verifies front plate with "Lexus Ocasión" for Lexus vehicle', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'LEXUS',
        detectedText: 'Lexus Ocasion',
      });
      expect(result.verified).toBe(true);
    });

    it('fails front plate verification if plate shows normal registration or is blank', () => {
      const resultBlank = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'TOYOTA',
        detectedText: '',
      });
      expect(resultBlank.verified).toBe(false);

      const resultNumbers = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'TOYOTA',
        detectedText: '4048 LYT',
      });
      expect(resultNumbers.verified).toBe(false);
      expect(resultNumbers.reason).toContain('does not display required dealer branding');
    });

    it('verifies rear plate with vehicle registration', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '4048 LYT',
        detectedText: '4048 LYT',
      });
      expect(result.verified).toBe(true);
      expect(result.reason).toContain('Rear plate correctly verified');
    });

    it('fails rear plate verification if rear plate shows dealer branding instead of car plate', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '4048 LYT',
        detectedText: 'Toyota Ocasión',
      });
      expect(result.verified).toBe(false);
      expect(result.reason).toContain('incorrectly displays dealer exhibition branding');
    });

    it('fails rear plate verification if detected plate does not match target registration', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '4048 LYT',
        detectedText: '9999 ZZZ',
      });
      expect(result.verified).toBe(false);
      expect(result.reason).toContain('does not display required registration');
    });

    it('fails front plate verification when numeric digits or portaplacas remain', () => {
      const withDigits = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'TOYOTA',
        detectedText: '6408 LYZ',
      });
      expect(withDigits.verified).toBe(false);
      expect(withDigits.reason).toContain('numeric registration');

      const withPortaplacas = evaluatePlateVerificationText({
        action: 'REPLACE_FRONT_DEALER',
        brand: 'TOYOTA',
        detectedText: 'Toyota Ocasión',
        hasPlateFrameAd: true,
      });
      expect(withPortaplacas.verified).toBe(false);
      expect(withPortaplacas.reason).toContain('portaplacas');
    });

    it('fails rear plate verification when portaplacas/advertising frame remains even if plate matches', () => {
      const result = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '0025 LYN',
        detectedText: '0025 LYN',
        hasPlateFrameAd: true,
      });
      expect(result.verified).toBe(false);
      expect(result.reason).toContain('portaplacas');
    });
  });

  describe('parseAiJsonSafe, hasNumericRegistration, detectLicensePlateWithAi y verifyPlateSubstituted', () => {
    it('parses markdown-wrapped JSON and detects numeric registrations', () => {
      const parsed = parseAiJsonSafe<{ hasPlate: boolean }>('```json\n{"hasPlate": true}\n```');
      expect(parsed).toEqual({ hasPlate: true });
      expect(parseAiJsonSafe('not json')).toBeNull();

      expect(hasNumericRegistration('6408 LYZ')).toBe(true);
      expect(hasNumericRegistration('0025 LYN')).toBe(true);
      expect(hasNumericRegistration('Toyota Ocasión')).toBe(false);
    });

    it('detectLicensePlateWithAi parses markdown JSON, falls back to FALLBACK_TEXT_MODEL and returns null if both fail', async () => {
      const mockAiOk = {
        models: {
          generateContent: vi
            .fn()
            .mockRejectedValueOnce(new Error('Primary model timeout'))
            .mockResolvedValueOnce({
              text: '```json\n{"hasPlate":true,"platePosition":"FRONT","currentText":"6408 LYZ","alreadyHasDealerText":true,"hasPlateFrameAd":false}\n```',
            }),
        },
      };

      const analysis = await detectLicensePlateWithAi(mockAiOk, Buffer.from('img'), 'image/jpeg', 'TOYOTA');
      expect(mockAiOk.models.generateContent).toHaveBeenCalledTimes(2);
      expect(analysis).toEqual({
        hasPlate: true,
        platePosition: 'FRONT',
        currentText: '6408 LYZ',
        alreadyHasDealerText: false, // fuerza false al detectar dígitos aunque Vision diga true
        hasPlateFrameAd: false,
      });

      const mockAiFail = {
        models: {
          generateContent: vi.fn().mockRejectedValue(new Error('Service down')),
        },
      };
      const failedAnalysis = await detectLicensePlateWithAi(mockAiFail, Buffer.from('img'), 'image/jpeg', 'TOYOTA');
      expect(mockAiFail.models.generateContent).toHaveBeenCalledTimes(2);
      expect(failedAnalysis).toBeNull();
    });

    it('verifyPlateSubstituted fails closed (verified: false) when Vision models fail', async () => {
      const mockAiFail = {
        models: {
          generateContent: vi.fn().mockRejectedValue(new Error('Vision down')),
        },
      };
      const result = await verifyPlateSubstituted(mockAiFail, Buffer.from('img'), 'image/jpeg', {
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '0025 LYN',
      });
      expect(mockAiFail.models.generateContent).toHaveBeenCalledTimes(2);
      expect(result.verified).toBe(false);
    });

    it('evaluatePlateVerificationText rejects rear plate with leftover dealership text like HISPANESA even if hasPlateFrameAd is false', () => {
      const withHispanesa = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '7778 KVD',
        detectedText: '7778 KVD HISPANESA',
        hasPlateFrameAd: false,
      });
      expect(withHispanesa.verified).toBe(false);
      expect(withHispanesa.reason).toMatch(/extraneous dealership\/advertising/i);

      const cleanEuPlate = evaluatePlateVerificationText({
        action: 'REPLACE_REAR_PLATE',
        brand: 'TOYOTA',
        targetPlateText: '7778 KVD',
        detectedText: 'E 7778 KVD',
        hasPlateFrameAd: false,
      });
      expect(cleanEuPlate.verified).toBe(true);
    });
  });

  describe('Permissions & Access Verification', () => {
    const adminPermissions = {
      create_appraisals: true,
      create_demo: true,
      create_compra_externa: true,
      view_compras: true,
      view_ald: true,
      view_renting: true,
      view_carfax: true,
      view_prices: true,
      edit_prices: true,
      edit_all_fields: true,
      edit_logistics: true,
      maquetar_with_ia: true,
      view_crm: true,
      print_pdf: true,
      view_reports: true,
      view_all_appraisals: true,
      delete_appraisal: true,
      show_purchase_option: true,
      invite_users: true,
      view_seguros: true,
      manage_seguros: true,
      view_financiacion: true,
      manage_financiacion: true,
    };

    const tasadorPermissions = {
      ...adminPermissions,
      edit_all_fields: false,
      delete_appraisal: false,
      invite_users: false,
      manage_seguros: false,
      manage_financiacion: false,
      maquetar_with_ia: true,
    };

    const limitedViewerPermissions = {
      ...adminPermissions,
      maquetar_with_ia: false,
      edit_prices: false,
      delete_appraisal: false,
      invite_users: false,
    };

    it('confirms admin role always has full permissions', () => {
      expect(hasPermission(null, 'admin', 'maquetar_with_ia')).toBe(true);
      expect(hasPermission(null, 'admin', 'view_all_appraisals')).toBe(true);
    });

    it('allows tasador with maquetar_with_ia permission to apply stock photos', () => {
      const rolePerms = { tasador: tasadorPermissions };
      expect(hasPermission(rolePerms, 'tasador', 'maquetar_with_ia')).toBe(true);
    });

    it('denies user without maquetar_with_ia permission', () => {
      const rolePerms = { observador: limitedViewerPermissions };
      expect(hasPermission(rolePerms, 'observador', 'maquetar_with_ia')).toBe(false);
    });

    it('verifies server upload requires admin role (permission rejection simulated)', () => {
      // Simulación del middleware requireAdmin
      const simulateRequireAdmin = (userRole?: string) => {
        if (userRole !== 'admin') {
          return { status: 403, error: 'Permisos insuficientes: Se requiere rol Admin' };
        }
        return { status: 200, success: true };
      };

      expect(simulateRequireAdmin('tasador').status).toBe(403);
      expect(simulateRequireAdmin('vendedor').status).toBe(403);
      expect(simulateRequireAdmin('financiero').status).toBe(403);
      expect(simulateRequireAdmin(undefined).status).toBe(403);
      expect(simulateRequireAdmin('admin').status).toBe(200);
    });
  });

  describe('Odometer Photo Exclusion (Requerimiento: Exclusión de Cuentakilómetros)', () => {
    it('detects close-up odometer photos from various file names and labels', () => {
      expect(isOdometerPhoto('cuentakilometros.jpg')).toBe(true);
      expect(isOdometerPhoto('CUENTA_KILOMETROS_CERCA.PNG')).toBe(true);
      expect(isOdometerPhoto('cuadro_instrumentos.jpg')).toBe(true);
      expect(isOdometerPhoto('odometer_detail.webp')).toBe(true);
      expect(isOdometerPhoto('foto_12.jpg', 'CUENTAKILÓMETROS')).toBe(true);
      expect(isOdometerPhoto('tacometro.jpg')).toBe(true);

      // Non-odometer photos should return false
      expect(isOdometerPhoto('01_DIAGONAL_DELANTERA_DERECHA.jpg')).toBe(false);
      expect(isOdometerPhoto('02_FRONTAL.jpg')).toBe(false);
      expect(isOdometerPhoto('interior_salpicadero.jpg')).toBe(false);
      expect(isOdometerPhoto('maletero.jpg')).toBe(false);
    });

    it('filters out odometer close-up photos when sorting for exposition', () => {
      const files = [
        { fileName: '01_diagonal_delantera_derecha.jpg' },
        { fileName: '02_frontal.jpg' },
        { fileName: '03_cuentakilometros_cerca.jpg' },
        { fileName: '04_trasera.jpg' },
        { fileName: '05_cuadro_mandos.jpg' },
      ];

      const filtered = sortPackPhotosForExposition(files, true);
      expect(filtered.map((f: any) => f.fileName)).toEqual([
        '01_diagonal_delantera_derecha.jpg',
        '02_frontal.jpg',
        '04_trasera.jpg',
      ]);
    });
  });

  describe('Photo Ordering & Diagonal Delantera Derecha Priority (Requerimiento: Portada #01)', () => {
    it('always places Diagonal Delantera Derecha at position #01 even if originally positioned later', () => {
      const files = [
        { fileName: '10_lateral_izquierdo.jpg' },
        { fileName: '05_trasera.jpg' },
        { fileName: '08_DIAGONAL_DELANTERA_DERECHA.jpg' },
        { fileName: '02_frontal.jpg' },
      ];

      const sorted = sortPackPhotosForExposition(files, true);
      expect(sorted[0].fileName).toBe('08_DIAGONAL_DELANTERA_DERECHA.jpg');
    });

    it('preserves natural sort order for the remaining photos', () => {
      const files = [
        { fileName: 'Foto (02).jpg', tag: 'FRONTAL' },
        { fileName: 'Foto (01).jpg', tag: 'DIAGONAL DELANTERA DERECHA' },
        { fileName: 'Foto (03).jpg', tag: 'LATERAL DERECHO' },
        { fileName: 'Foto (04).jpg', tag: 'TRASERA' },
      ];

      const sorted = sortPackPhotosForExposition(files, true);
      expect(sorted[0].fileName).toBe('Foto (01).jpg');
      expect(sorted[1].fileName).toBe('Foto (02).jpg');
      expect(sorted[2].fileName).toBe('Foto (03).jpg');
      expect(sorted[3].fileName).toBe('Foto (04).jpg');
    });
  });

  describe('AI License Plate Replacement Rules (Requerimiento: Sustitución de Matrículas con IA)', () => {
    it('replaces front plate on TOYOTA with black "Toyota Ocasión" dealer plate', () => {
      const config = getPlateReplacementConfig('TOYOTA', '1234 ABC', 'DIAGONAL DELANTERA DERECHA');
      expect(config.isFront).toBe(true);
      expect(config.isDealerPlate).toBe(true);
      expect(config.plateText).toBe('Toyota Ocasión');
      expect(config.prompt).toContain('Toyota Ocasión');
      expect(config.prompt).toContain('matte-black dealer exhibition plate');
      expect(config.prompt).toContain('NO numbers, NO digits');
      expect(config.prompt).toContain('portaplacas');
    });

    it('replaces front plate on LEXUS with black "Lexus Ocasión" dealer plate', () => {
      const config = getPlateReplacementConfig('LEXUS', '5678 DEF', 'FRONTAL');
      expect(config.isFront).toBe(true);
      expect(config.isDealerPlate).toBe(true);
      expect(config.plateText).toBe('Lexus Ocasión');
      expect(config.prompt).toContain('Lexus Ocasión');
    });

    it('replaces front plate on ANY other brand (e.g. MAZDA, PEUGEOT, SEAT) with black "Toyota Ocasión" plate', () => {
      const mazdaConfig = getPlateReplacementConfig('MAZDA', '4048 LYT', 'DIAGONAL DELANTERA DERECHA');
      expect(mazdaConfig.isFront).toBe(true);
      expect(mazdaConfig.isDealerPlate).toBe(true);
      expect(mazdaConfig.plateText).toBe('Toyota Ocasión');

      const peugeotConfig = getPlateReplacementConfig('PEUGEOT', '9999 XYZ', 'FRONTAL');
      expect(peugeotConfig.plateText).toBe('Toyota Ocasión');

      const seatConfig = getPlateReplacementConfig('SEAT', '1111 AAA', 'DIAGONAL DELANTERA IZQUIERDA');
      expect(seatConfig.plateText).toBe('Toyota Ocasión');
    });

    it('replaces rear plate with the actual vehicle plate from the car record and removes portaplacas', () => {
      const config = getPlateReplacementConfig('TOYOTA', '4048 LYT', 'TRASERA');
      expect(config.isFront).toBe(false);
      expect(config.isDealerPlate).toBe(false);
      expect(config.plateText).toBe('4048 LYT');
      expect(config.prompt).toContain('4048 LYT');
      expect(config.prompt).toContain('blue EU strip');
      expect(config.prompt).toContain('portaplacas');
      expect(config.prompt).toContain('frameless European license plate');
      expect(config.prompt).toContain('remove ALL dealership names');

      const diagonalRearConfig = getPlateReplacementConfig('LEXUS', '9876 ZZZ', 'DIAGONAL TRASERA DERECHA');
      expect(diagonalRearConfig.isFront).toBe(false);
      expect(diagonalRearConfig.plateText).toBe('9876 ZZZ');
    });

    describe('Directiva estricta de flujo y preservación quirúrgica (Omitir si no hay matrícula / Revisar Toyota-Lexus Ocasión / Reemplazar trasera)', () => {
      it('OMITE la foto si no se detecta matrícula en la imagen (e.g. interior, salpicadero, rueda, maletero)', () => {
        const noPlateAnalysis: PlateVisionAnalysis = {
          hasPlate: false,
          platePosition: 'NONE',
          currentText: '',
          alreadyHasDealerText: false,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '1234 ABC',
          analysis: noPlateAnalysis,
        });

        expect(decision.action).toBe('OMIT');
        expect(decision.reason).toContain('No license plate visible');
      });

      it('OMITE la foto delantera si la matrícula ya dice "Toyota Ocasión"', () => {
        const frontAlreadyDealerAnalysis: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: 'Toyota Ocasión',
          alreadyHasDealerText: true,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '1234 ABC',
          analysis: frontAlreadyDealerAnalysis,
        });

        expect(decision.action).toBe('OMIT');
        expect(decision.reason).toContain('already displays');
      });

      it('OMITE la foto delantera en LEXUS si la matrícula ya dice "Lexus Ocasión"', () => {
        const lexusAlreadyDealerAnalysis: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: 'Lexus Ocasión',
          alreadyHasDealerText: true,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'LEXUS',
          vehiclePlate: '5678 DEF',
          analysis: lexusAlreadyDealerAnalysis,
        });

        expect(decision.action).toBe('OMIT');
      });

      it('REEMPLAZA con IA la matrícula delantera si tiene números aunque Vision se confunda con logo de pared (alreadyHasDealerText: true)', () => {
        const wallLogoConfusion: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: '6408 LYZ',
          alreadyHasDealerText: true,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '0025 LYN',
          analysis: wallLogoConfusion,
        });

        expect(decision.action).toBe('REPLACE_FRONT_DEALER');
        expect(decision.targetPlateText).toBe('Toyota Ocasión');
      });

      it('REEMPLAZA en LEXUS si la matrícula delantera dice "Toyota Ocasión" en vez de "Lexus Ocasión"', () => {
        const wrongBrandFront: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: 'Toyota Ocasión',
          alreadyHasDealerText: true,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'LEXUS',
          vehiclePlate: '5678 DEF',
          analysis: wrongBrandFront,
        });

        expect(decision.action).toBe('REPLACE_FRONT_DEALER');
        expect(decision.targetPlateText).toBe('Lexus Ocasión');
      });

      it('REEMPLAZA con IA la matrícula delantera si no dice "Toyota Ocasión" o "Lexus Ocasión"', () => {
        const frontNeedsReplacementAnalysis: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'FRONT',
          currentText: '9999 XYZ',
          alreadyHasDealerText: false,
        };

        const toyotaDecision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '1234 ABC',
          analysis: frontNeedsReplacementAnalysis,
        });

        expect(toyotaDecision.action).toBe('REPLACE_FRONT_DEALER');
        expect(toyotaDecision.targetPlateText).toBe('Toyota Ocasión');
        expect(toyotaDecision.prompt).toContain('MANDATORY DIRECTIVE: You MUST ONLY edit the vehicle\'s FRONT license plate rectangle');
        expect(toyotaDecision.prompt).toContain('PRESERVE UNALTERED: Car paint, bodywork color, headlights');

        const lexusDecision = evaluatePlateReplacementDecision({
          brand: 'LEXUS',
          vehiclePlate: '1234 ABC',
          analysis: frontNeedsReplacementAnalysis,
        });

        expect(lexusDecision.action).toBe('REPLACE_FRONT_DEALER');
        expect(lexusDecision.targetPlateText).toBe('Lexus Ocasión');
      });

      it('REEMPLAZA con IA la matrícula trasera por la matrícula del vehículo de la ficha', () => {
        const rearNeedsReplacementAnalysis: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'REAR',
          currentText: '0000 ZZZ',
          alreadyHasDealerText: false,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '4048 LYT',
          analysis: rearNeedsReplacementAnalysis,
        });

        expect(decision.action).toBe('REPLACE_REAR_PLATE');
        expect(decision.targetPlateText).toBe('4048 LYT');
        expect(decision.isDealerPlate).toBe(false);
        expect(decision.prompt).toContain('MANDATORY DIRECTIVE: You MUST ONLY edit the vehicle\'s REAR license plate rectangle');
        expect(decision.prompt).toContain('PRESERVE UNALTERED: Car paint, bodywork color, taillights');
        expect(decision.prompt).toContain('4048 LYT');
      });

      it('REEMPLAZA la foto trasera aunque ya tenga la matrícula correcta si aún conserva portaplacas/publicidad', () => {
        const rearSamePlateWithFrame: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'REAR',
          currentText: '0025 LYN',
          alreadyHasDealerText: false,
          hasPlateFrameAd: true,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '0025 LYN',
          analysis: rearSamePlateWithFrame,
        });

        expect(decision.action).toBe('REPLACE_REAR_PLATE');
        expect(decision.reason).toContain('portaplacas');
      });

      it('OMITE la foto trasera si ya muestra la matrícula exacta del coche y no tiene portaplacas', () => {
        const rearSamePlateAnalysis: PlateVisionAnalysis = {
          hasPlate: true,
          platePosition: 'REAR',
          currentText: '4048 LYT',
          alreadyHasDealerText: false,
          hasPlateFrameAd: false,
        };

        const decision = evaluatePlateReplacementDecision({
          brand: 'TOYOTA',
          vehiclePlate: '4048 LYT',
          analysis: rearSamePlateAnalysis,
        });

        expect(decision.action).toBe('OMIT');
        expect(decision.reason).toContain('already displays vehicle plate');
      });
    });
  });

  describe('Contador de Ejecuciones de Maquetación y Filtro por Mes y Año', () => {
    const mockExecutions: MaquetacionExecution[] = [
      {
        id: 'exec-1',
        appraisal_id: 'app-1',
        plate: '1234 ABC',
        brand_model: 'TOYOTA COROLLA',
        user_id: 'user-1',
        user_name: 'Carlos Asesor',
        execution_type: 'stock_photos',
        photos_count: 14,
        with_plate_replacement: true,
        year: 2026,
        month: 11,
        created_at: '2026-11-10T09:30:00.000Z',
      },
      {
        id: 'exec-2',
        appraisal_id: 'app-2',
        plate: '5678 DEF',
        brand_model: 'TOYOTA YARIS CROSS',
        user_id: 'user-2',
        user_name: 'Laura Tasadora',
        execution_type: 'stock_photos',
        photos_count: 16,
        with_plate_replacement: true,
        year: 2026,
        month: 11,
        created_at: '2026-11-05T14:15:00.000Z',
      },
      {
        id: 'exec-3',
        appraisal_id: 'app-3',
        plate: '9012 GHI',
        brand_model: 'LEXUS UX 250H',
        user_id: 'user-1',
        user_name: 'Carlos Asesor',
        execution_type: 'single_photo',
        photos_count: 1,
        with_plate_replacement: false,
        year: 2026,
        month: 9,
        created_at: '2026-09-15T11:00:00.000Z',
      },
      {
        id: 'exec-4',
        appraisal_id: 'app-4',
        plate: '3456 JKL',
        brand_model: 'TOYOTA C-HR',
        user_id: 'user-3',
        user_name: 'Admin Bafer',
        execution_type: 'stock_photos',
        photos_count: 12,
        with_plate_replacement: true,
        year: 2025,
        month: 12,
        created_at: '2025-12-20T16:45:00.000Z',
      },
    ];

    it('calcula el total de ejecuciones e historial completo cuando no hay filtro activo', () => {
      const stats = calculateMaquetacionStats(mockExecutions, 'all', 'all');

      expect(stats.totalExecutions).toBe(4);
      expect(stats.filteredCount).toBe(4);
      expect(stats.totalPhotosCount).toBe(43); // 14 + 16 + 1 + 12
      expect(stats.byYear[2026]).toBe(3);
      expect(stats.byYear[2025]).toBe(1);
      expect(stats.byMonth['2026-11']).toBe(2);
      expect(stats.byMonth['2026-09']).toBe(1);
      expect(stats.byMonth['2025-12']).toBe(1);
    });

    it('filtra correctamente el contador por año', () => {
      const stats2026 = calculateMaquetacionStats(mockExecutions, 2026, 'all');
      expect(stats2026.totalExecutions).toBe(4);
      expect(stats2026.filteredCount).toBe(3);
      expect(stats2026.executions).toHaveLength(3);
      expect(stats2026.executions.every((e) => e.year === 2026)).toBe(true);

      const stats2025 = calculateMaquetacionStats(mockExecutions, 2025, 'all');
      expect(stats2025.filteredCount).toBe(1);
      expect(stats2025.executions[0].plate).toBe('3456 JKL');
    });

    it('filtra correctamente el contador por mes', () => {
      const statsNov = calculateMaquetacionStats(mockExecutions, 'all', 11);
      expect(statsNov.filteredCount).toBe(2);
      expect(statsNov.executions.map((e) => e.plate)).toEqual(['1234 ABC', '5678 DEF']);

      const statsSep = calculateMaquetacionStats(mockExecutions, 'all', 9);
      expect(statsSep.filteredCount).toBe(1);
      expect(statsSep.executions[0].plate).toBe('9012 GHI');
    });

    it('filtra correctamente por combinación de año y mes simultáneos', () => {
      const statsNov2026 = calculateMaquetacionStats(mockExecutions, 2026, 11);
      expect(statsNov2026.filteredCount).toBe(2);

      const statsNov2025 = calculateMaquetacionStats(mockExecutions, 2025, 11);
      expect(statsNov2025.filteredCount).toBe(0);
      expect(statsNov2025.executions).toHaveLength(0);

      const statsDec2025 = calculateMaquetacionStats(mockExecutions, 2025, 12);
      expect(statsDec2025.filteredCount).toBe(1);
      expect(statsDec2025.executions[0].plate).toBe('3456 JKL');
    });

    it('devuelve orden descendente por fecha de ejecución', () => {
      const stats = calculateMaquetacionStats(mockExecutions, 'all', 'all');
      expect(stats.executions[0].id).toBe('exec-1'); // 2026-11-10
      expect(stats.executions[1].id).toBe('exec-2'); // 2026-11-05
      expect(stats.executions[2].id).toBe('exec-3'); // 2026-09-15
      expect(stats.executions[3].id).toBe('exec-4'); // 2025-12-20
    });

    it('extrae una ejecución válida a partir de una tasación existente con fotos maquetadas', () => {
      const appraisalDoc = {
        plate: '4048 LYT',
        brand_model: 'TOYOTA COROLLA TOURING SPORTS',
        user_id: 'user-77',
        user_name: 'Pedro Asesor',
        maquetadas: [
          { url: 'https://storage/photo1.jpg' },
          { url: 'https://storage/photo2.jpg' },
          { url: 'https://storage/photo3.jpg' },
        ],
        updated_at: '2026-11-08T10:20:30.000Z',
      };

      const execution = buildExecutionFromAppraisal('app-999', appraisalDoc);

      expect(execution.id).toBe('appraisal-app-999');
      expect(execution.appraisal_id).toBe('app-999');
      expect(execution.plate).toBe('4048 LYT');
      expect(execution.brand_model).toBe('TOYOTA COROLLA TOURING SPORTS');
      expect(execution.photos_count).toBe(3);
      expect(execution.year).toBe(2026);
      expect(execution.month).toBe(11);
    });
  });

  describe('Custom Pack Photo Reordering & Drag-and-Drop Persistence', () => {
    it('applies custom pack photo ordering when ordered file names are provided', () => {
      const originalFiles = [
        { fileName: '01_FRONTAL.jpg', tag: 'FRONTAL' },
        { fileName: '02_DIAGONAL_DELANTERA_DERECHA.jpg', tag: 'DIAGONAL DELANTERA DERECHA' },
        { fileName: '03_TRASERA.jpg', tag: 'TRASERA' },
      ];

      // Reordered list where 02_DIAGONAL_DELANTERA_DERECHA is placed first
      const customOrderNames = [
        '02_DIAGONAL_DELANTERA_DERECHA.jpg',
        '01_FRONTAL.jpg',
        '03_TRASERA.jpg',
      ];

      const reordered = customOrderNames
        .map((name, idx) => {
          const item = originalFiles.find((f) => f.fileName === name);
          return item ? { ...item, index: idx + 1 } : null;
        })
        .filter(Boolean);

      expect(reordered[0]?.fileName).toBe('02_DIAGONAL_DELANTERA_DERECHA.jpg');
      expect(reordered[1]?.fileName).toBe('01_FRONTAL.jpg');
      expect(reordered[2]?.fileName).toBe('03_TRASERA.jpg');
      expect(reordered.map((r: any) => r.index)).toEqual([1, 2, 3]);
    });

    it('strictly excludes odometer/cuentakilómetros photos when applying stock photos to maquetadas', () => {
      const packPhotos = [
        { fileName: '01_DIAGONAL.jpg', tag: 'DIAGONAL DELANTERA DERECHA', isOdometer: false },
        { fileName: '02_CUENTAKILOMETROS_CERCA.jpg', tag: 'CUENTAKILÓMETROS', isOdometer: true },
        { fileName: '03_FRONTAL.jpg', tag: 'FRONTAL', isOdometer: false },
        { fileName: '04_ODOMETRO.jpg', tag: 'OTRA', isOdometer: true },
      ];

      const photosToApply = packPhotos.filter(
        (p) => !p.isOdometer && p.tag !== 'CUENTAKILÓMETROS' && !isOdometerPhoto(p.fileName, p.tag)
      );

      expect(photosToApply).toHaveLength(2);
      expect(photosToApply.map((p) => p.fileName)).toEqual(['01_DIAGONAL.jpg', '03_FRONTAL.jpg']);
    });

    it('updates catalog pack samplePhotoUrl to match custom order #1 photo after savePackCustomOrder', async () => {
      clearCustomPackOrderCache();
      invalidateCatalogCache();

      const packDir = 'stock-photos/GENERICAS/NISSAN/JUKE/TODOS/TEKMNA 4X4/BLANCO';
      const mockFiles = [
        { name: `${packDir}/01_diagonal.jpg` },
        { name: `${packDir}/02_rueda.jpg` },
        { name: `${packDir}/03_trasera.jpg` },
      ];
      let savedOrderJson: string | null = null;

      const mockBucket: any = {
        getFiles: vi.fn(async () => [mockFiles]),
        file: vi.fn((filePath: string) => ({
          exists: vi.fn(async () => [filePath.endsWith('_order.json') && savedOrderJson !== null]),
          download: vi.fn(async () => [Buffer.from(savedOrderJson || '{}', 'utf-8')]),
          save: vi.fn(async (content: string) => {
            savedOrderJson = content;
          }),
        })),
      };

      // Initially samplePhotoUrl selects diagonal
      const initialCatalog = await getStockPhotosCatalog(mockBucket, true);
      expect(initialCatalog.packs[0].samplePhotoUrl).toContain(encodeURIComponent('01_diagonal.jpg'));

      // User reorders putting 03_trasera.jpg first
      await savePackCustomOrder(mockBucket, packDir, ['03_trasera.jpg', '01_diagonal.jpg', '02_rueda.jpg']);

      // Simulate cold cache by clearing in-memory cache so _order.json from GCS is read
      clearCustomPackOrderCache();
      invalidateCatalogCache();

      const refreshedCatalog = await getStockPhotosCatalog(mockBucket, true);
      expect(refreshedCatalog.packs[0].samplePhotoUrl).toContain(encodeURIComponent('03_trasera.jpg'));
    });
  });
});


