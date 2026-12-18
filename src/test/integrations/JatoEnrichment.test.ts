import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  buildAppraisalPatchFromJato,
  detectJatoIs4x4,
  formatJatoSummaryForArgument,
  hasJatoElectricData,
  inferJatoEcoSticker,
  isVehicleEligibleForJato,
  mapJatoBodyTypeToBafer,
  mapJatoFuelToBafer,
  mapJatoTransmissionToBafer,
  sanitizeJatoSpecs,
  scoreJatoVersionCandidate,
  type JatoEnrichmentData,
} from '../../lib/jato';
import { calcularCambios } from '../../lib/historico';
import { discoverEntityFieldSchema } from '../../lib/reportEntityFields';
import {
  INTERNAL_EXCLUDED_DYNAMIC_KEYS,
  LEGACY_FIELD_MAP,
} from '../../components/ReportCustomizer';
import { formatReportFieldValue } from '../../components/reports/reportValueFormatter';
import {
  createJatoEnrichmentService,
  JatoNotConfiguredError,
} from '../../server/jatoEnrichmentService';
import { registerJatoRoutes } from '../../server/routes/jatoRoutes';

const SAMPLE_JATO_DATA: JatoEnrichmentData = {
  vehicle_id: 'yMzA5MTQ4Mzg1MDcyMjA',
  catalog: 'discover1',
  enriched_at: '2026-12-10T10:00:00.000Z',
  make: 'TOYOTA',
  brand_local: 'Toyota',
  model: 'C-HR',
  model_local: 'C-HR',
  version_name: '2.0 HEV PREMIERE EDITION GR SPORT AWD-I CVT',
  version_name_local: '2.0 200H Premiere Edition GR Sport AWD-i',
  model_year: 2024,
  model_from_date: '2023-11-01',
  model_to_date: '2025-06-30',
  body_type: 'todoterreno',
  body_type_value: 'OD',
  engine_type: 'híbrido (HEV)',
  fuel: 'hybrid',
  fuel_type: 'sin plomo',
  gearbox_type: 'automático',
  gearbox_type_value: 'A',
  gear_count: 'variable',
  gear_description: 'variación contínua',
  max_power_hp: 196,
  max_power_kw: 144,
  fiscal_hp: 13.26,
  cylinders: 4,
  cc: 1987,
  litres: 2,
  number_of_doors: 5,
  seating_capacity: 5,
  retail_price: 47150,
  currency_value: 'EUR',
  upholstery: 'ante sintético',
  consumption_combi: '5.1',
  consumption_urban: '4.5',
  consumption_road: '5.4',
  emissions: 116,
  emissions_standard: 'EU6 E',
  eco_sticker: 'ECO',
  volume: 358,
  length: 4362,
  width: 1832,
  height: 1564,
};

const SAMPLE_RAW_SPECS = {
  standard: [
    {
      category: 'Seguridad\r',
      items: ['Airbag frontal del conductor\r', '  Cámara de visión trasera\r\n', '   '],
    },
    {
      category: 'Confort',
      items: ['Climatizador bizona automático\r'],
    },
  ],
  options: [
    {
      category: 'Pintura',
      items: [
        {
          option: 'Pintura metalizada bitono\r',
          option_id: 'OPT_PAINT_1',
          retail_price: 850,
          base_price: 702.48,
          currency: 'EUR',
        },
      ],
    },
  ],
};

describe('JATO domain helpers (src/lib/jato.ts)', () => {
  it('sanitizes /carspecs removing trailing \\r and empty strings while preserving option prices', () => {
    const clean = sanitizeJatoSpecs(SAMPLE_RAW_SPECS);
    expect(clean.standard).toHaveLength(2);
    expect(clean.standard[0].category).toBe('Seguridad');
    expect(clean.standard[0].items).toEqual([
      'Airbag frontal del conductor',
      'Cámara de visión trasera',
    ]);
    expect(clean.options).toHaveLength(1);
    expect(clean.options[0].items[0]).toMatchObject({
      option: 'Pintura metalizada bitono',
      option_id: 'OPT_PAINT_1',
      retail_price: 850,
      base_price: 702.48,
      currency: 'EUR',
    });
  });

  it('maps fuel, transmission, body type and eco sticker to Bafer catalogs', () => {
    expect(mapJatoFuelToBafer(SAMPLE_JATO_DATA)).toBe('HÍBRIDO');
    expect(mapJatoFuelToBafer({ fuel: 'hybrid_plugin' })).toBe('HÍBRIDO ENCHUFABLE');
    expect(mapJatoFuelToBafer({ fuel: 'electric' })).toBe('ELÉCTRICO');
    expect(mapJatoFuelToBafer({ fuel: 'diesel' })).toBe('DIÉSEL');
    expect(mapJatoFuelToBafer({ fuel: 'gasoline' })).toBe('GASOLINA');

    expect(mapJatoTransmissionToBafer(SAMPLE_JATO_DATA)).toBe('AUTOMÁTICO');
    expect(mapJatoTransmissionToBafer({ gearbox_type_value: 'M' })).toBe('MANUAL');

    expect(mapJatoBodyTypeToBafer(SAMPLE_JATO_DATA)).toBe('TODOTERRENO');
    expect(mapJatoBodyTypeToBafer({ body_type: 'berlina con portón' })).toBe('COMPACTO');
    expect(mapJatoBodyTypeToBafer({ body_type: 'furgón' })).toBe('FURGONETA');

    expect(inferJatoEcoSticker(SAMPLE_JATO_DATA)).toBe('ECO');
    // Fallback cuando eco_sticker es null
    expect(inferJatoEcoSticker({ eco_sticker: null, fuel: 'diesel', emissions_standard: 'EU6' })).toBe('C');
    expect(inferJatoEcoSticker({ eco_sticker: null, fuel: 'electric' })).toBe('0');
    expect(inferJatoEcoSticker({ eco_sticker: null, fuel: 'hybrid_plugin', comb_km: '66' })).toBe('0');
  });

  it('detects 4x4/AWD and EV/PHEV blocks accurately', () => {
    expect(detectJatoIs4x4(SAMPLE_JATO_DATA)).toBe(true);
    expect(hasJatoElectricData(SAMPLE_JATO_DATA)).toBe(false);
    expect(hasJatoElectricData({ ...SAMPLE_JATO_DATA, max_batery: '13.6', comb_km: '66' })).toBe(true);
  });

  it('builds a clean Appraisal patch preserving commercial fields and respecting overwrite/manual flags', () => {
    const cleanSpecs = sanitizeJatoSpecs(SAMPLE_RAW_SPECS);
    const existing = {
      plate: '1234ABC',
      vin: 'JTMBB31V00D123456',
      km: 15200,
      color: 'BLANCO PERLADO',
      pvp_contado: 36900,
      ubicacion: 'Toyota_Burgos',
      cv: '184',
      manually_modified_fields: ['interior'],
      interior: 'CUERO NEGRO',
    };

    const patchOverwrite = buildAppraisalPatchFromJato(existing, SAMPLE_JATO_DATA, cleanSpecs, {
      overwriteExisting: true,
      respectManualFields: true,
    });

    expect(patchOverwrite.jato_id).toBe('yMzA5MTQ4Mzg1MDcyMjA');
    expect(patchOverwrite.brand_model).toBe('TOYOTA C-HR');
    expect(patchOverwrite.trim_level).toBe('2.0 200H PREMIERE EDITION GR SPORT AWD-I');
    expect(patchOverwrite.fuel).toBe('HÍBRIDO');
    expect(patchOverwrite.transmission).toBe('AUTOMÁTICO');
    expect(patchOverwrite.gears).toBe('CVT');
    expect(patchOverwrite.cv).toBe('196');
    expect(patchOverwrite.engine_cc).toBe('1987');
    expect(patchOverwrite.motor).toBe('2.0 HEV');
    expect(patchOverwrite.doors).toBe('5');
    expect(patchOverwrite.seats).toBe('5');
    expect(patchOverwrite.etiqueta).toBe('ECO');
    expect(patchOverwrite.car_features?.environmental_badge).toBe('ECO');
    expect(patchOverwrite.car_features?.is_4x4).toBe(true);
    // Respetado por manually_modified_fields
    expect(patchOverwrite.interior).toBeUndefined();
    // Campos comerciales nunca tocados
    expect(patchOverwrite.plate).toBeUndefined();
    expect(patchOverwrite.km).toBeUndefined();
    expect(patchOverwrite.color).toBeUndefined();
    expect(patchOverwrite.pvp_contado).toBeUndefined();

    // Sin sobrescribir existentes: no pisa cv ya rellenado
    const patchNoOverwrite = buildAppraisalPatchFromJato(existing, SAMPLE_JATO_DATA, cleanSpecs, {
      overwriteExisting: false,
    });
    expect(patchNoOverwrite.cv).toBeUndefined();
    expect(patchNoOverwrite.engine_cc).toBe('1987');
  });

  it('excludes ALD/Ayvens and Renting from JATO eligibility', () => {
    expect(isVehicleEligibleForJato({ car_type: 'COMPRA' })).toBe(true);
    expect(isVehicleEligibleForJato({ car_type: 'TASACION' })).toBe(true);
    expect(isVehicleEligibleForJato({ car_type: 'DEMO' })).toBe(true);
    expect(isVehicleEligibleForJato({ car_type: 'ALD' })).toBe(false);
    expect(isVehicleEligibleForJato({ car_type: 'RENTING' })).toBe(false);
    expect(isVehicleEligibleForJato({ car_type: 'COMPRA', car_features: { supplier: 'Ayvens' } })).toBe(false);
  });

  it('scores matching JATO versions accurately by reg_date, trim_level, doors and CV', () => {
    const exact = scoreJatoVersionCandidate(
      {
        brand_model: 'TOYOTA C-HR',
        trim_level: 'GR SPORT 200H',
        reg_date: '2024-05-15',
        doors: 5,
        cv: 196,
      },
      {
        vehicle_id: 'v1',
        make: 'TOYOTA',
        model: 'C-HR',
        version_name: '2.0 HEV GR SPORT 196CV',
        version_name_local: '2.0 200H GR Sport',
        from_date: '2023-11-01',
        to_date: '2025-06-30',
        number_of_doors: 5,
      }
    );
    const mismatch = scoreJatoVersionCandidate(
      {
        brand_model: 'TOYOTA C-HR',
        trim_level: 'GR SPORT 200H',
        reg_date: '2024-05-15',
        doors: 5,
        cv: 196,
      },
      {
        vehicle_id: 'v2',
        make: 'TOYOTA',
        model: 'C-HR',
        version_name: '1.8 ACTIVE',
        version_name_local: '1.8 140H Active',
        from_date: '2020-01-01',
        to_date: '2022-01-01',
        number_of_doors: 3,
      }
    );
    expect(exact.score).toBeGreaterThan(85);
    expect(exact.score).toBeGreaterThan(mismatch.score + 40);
  });

  it('formats JATO summary for commercial argument including selected options', () => {
    const cleanSpecs = sanitizeJatoSpecs(SAMPLE_RAW_SPECS);
    const text = formatJatoSummaryForArgument(SAMPLE_JATO_DATA, cleanSpecs, ['OPT_PAINT_1']);
    expect(text).toContain('FICHA TÉCNICA OFICIAL (JATO)');
    expect(text).toContain('196 CV');
    expect(text).toContain('Etiqueta DGT ECO');
    expect(text).toContain('Maletero: 358 L');
    expect(text).toContain('Pintura metalizada bitono');
    expect(text).toContain('Airbag frontal del conductor');
  });
});

describe('JATO history & reports integration', () => {
  it('summarizes jato_data and jato_specs in vehicle_history without dumping payloads', () => {
    const cleanSpecs = sanitizeJatoSpecs(SAMPLE_RAW_SPECS);
    const cambios = calcularCambios(
      { plate: '1234ABC' },
      { plate: '1234ABC', jato_id: SAMPLE_JATO_DATA.vehicle_id, jato_data: SAMPLE_JATO_DATA, jato_specs: cleanSpecs }
    );
    expect(cambios.datos_jato).toEqual({ old: null, new: 'Actualizado' });
    expect(cambios.equipamiento_jato).toEqual({ old: null, new: 'Actualizado' });
    expect(cambios.jato_id).toEqual({ old: null, new: SAMPLE_JATO_DATA.vehicle_id });
    expect(cambios.jato_data).toBeUndefined();
    expect(cambios.jato_specs).toBeUndefined();
  });

  it('discovers structured JATO report fields and formats their values cleanly', () => {
    const vehicleRecord: any = {
      id: 'v1',
      entity_type: 'vehiculo',
      _collection: 'vehicles',
      jato_id: SAMPLE_JATO_DATA.vehicle_id,
      jato_data: { ...SAMPLE_JATO_DATA, comb_km: '66', max_batery: '13.6' },
      jato_specs: sanitizeJatoSpecs(SAMPLE_RAW_SPECS),
    };

    const schema = discoverEntityFieldSchema([vehicleRecord], {
      excludedKeys: INTERNAL_EXCLUDED_DYNAMIC_KEYS,
      legacyMap: LEGACY_FIELD_MAP,
    });
    expect(schema.fieldEntities.get('jato_retail_price')?.has('compra_stock')).toBe(true);
    expect(schema.fieldEntities.get('jato_emissions')?.has('compra_stock')).toBe(true);
    expect(schema.fieldEntities.get('jato_volume')?.has('compra_stock')).toBe(true);
    expect(schema.discoveredKeys.has('jato_data')).toBe(false);
    expect(schema.discoveredKeys.has('jato_specs')).toBe(false);

    const ctx: any = { verFinanciero: true, usersMap: {}, usersDelegationMap: {}, reglasVencimiento: [] };
    expect(formatReportFieldValue('jato_matched', vehicleRecord, ctx)).toBe('Sí');
    expect(formatReportFieldValue('jato_emissions', vehicleRecord, ctx)).toBe('116 g/km');
    expect(formatReportFieldValue('jato_consumption_combi', vehicleRecord, ctx)).toBe('5.1 l/100km');
    expect(formatReportFieldValue('jato_volume', vehicleRecord, ctx)).toBe('358 L');
    expect(formatReportFieldValue('jato_max_power_kw', vehicleRecord, ctx)).toBe('144 kW');
    expect(formatReportFieldValue('jato_electric_range', vehicleRecord, ctx)).toBe('66 km');
    expect(formatReportFieldValue('jato_battery_kwh', vehicleRecord, ctx)).toBe('13.6 kWh');
  });
});

describe('JATO server service & Express routes', () => {
  function createMockHttp() {
    let loginCount = 0;
    let shouldFailFirstGet401 = false;

    const post = vi.fn(async (url: string) => {
      if (url.endsWith('/api/login')) {
        loginCount += 1;
        return {
          data: {
            data: {
              token: `tok-${loginCount}`,
              expires_at: Math.floor(Date.now() / 1000) + 10 * 24 * 3600,
            },
          },
        };
      }
      throw new Error(`Unexpected POST ${url}`);
    });

    const get = vi.fn(async (url: string) => {
      if (shouldFailFirstGet401) {
        shouldFailFirstGet401 = false;
        const err: any = new Error('Unauthorized');
        err.response = { status: 401, data: { message: 'Token expired' } };
        throw err;
      }
      if (url.endsWith('/api/discover1/makes')) {
        return { data: { data: [{ make: 'TOYOTA', name: 'TOYOTA' }] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local')) {
        return { data: { data: [{ model: 'C-HR', name: 'C-HR' }] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local/C-HR/years')) {
        return { data: { data: [2025, 2024, 2023] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local/C-HR/years/2024/engines')) {
        return { data: { data: [{ fuel: 'hybrid', name: 'Híbridos' }] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local/C-HR/years/2024/engines/hybrid/gear-boxes')) {
        return { data: { data: [{ gear_box_value: 'A', gear_box_name: 'automática' }] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local/C-HR/years/2024/engines/hybrid/gear-boxes/A/body-types')) {
        return { data: { data: [{ body_type_value: 'OD', body_type_name: 'todoterreno' }] } };
      }
      if (url.endsWith('/api/discover1/makes/TOYOTA/models-local/C-HR/years/2024/engines/hybrid/gear-boxes/A/body-types/OD/versions')) {
        return {
          data: {
            data: [
              {
                vehicle_id: 'yMzA5MTQ4Mzg1MDcyMjA',
                make: 'TOYOTA',
                model: 'C-HR',
                model_year: 2024,
                number_of_doors: 5,
                version_name: '2.0 HEV GR SPORT CVT',
                version_name_local: '2.0 200H GR Sport',
                from_date: '2023-11-01',
                to_date: '2025-06-30',
                suggested_retail_price: 47150,
                currency_value: 'EUR',
              },
            ],
          },
        };
      }
      if (url.endsWith('/api/discover1/cars/yMzA5MTQ4Mzg1MDcyMjA/data')) {
        return { data: { data: SAMPLE_JATO_DATA } };
      }
      if (url.endsWith('/api/discover1/cars/yMzA5MTQ4Mzg1MDcyMjA/carspecs')) {
        return { data: { data: SAMPLE_RAW_SPECS } };
      }
      const err: any = new Error(`Not found ${url}`);
      err.response = { status: 404, data: { message: 'Not found' } };
      throw err;
    });

    return {
      post,
      get,
      setFailFirst401: () => {
        shouldFailFirstGet401 = true;
      },
      getLoginCount: () => loginCount,
    };
  }

  it('caches Bearer token, retries once on 401, caches cascade calls, and fetches /data + /carspecs', async () => {
    const mockHttp = createMockHttp();
    const svc = createJatoEnrichmentService({
      baseUrl: 'https://jato.mock.local',
      user: 'test-user',
      password: 'test-password',
      httpClient: mockHttp,
    });

    const makes1 = await svc.getMakes('discover1');
    const makes2 = await svc.getMakes('discover1');
    expect(makes1).toEqual([{ make: 'TOYOTA', name: 'TOYOTA' }]);
    expect(makes2).toEqual(makes1);
    expect(mockHttp.getLoginCount()).toBe(1);
    expect(mockHttp.get).toHaveBeenCalledTimes(1); // Cache hit en la segunda llamada

    // Forzar 401 en siguiente llamada no cacheada: debe refrescar token y reintentar
    mockHttp.setFailFirst401();
    const enriched = await svc.getFullVehicleEnrichment('discover1', 'yMzA5MTQ4Mzg1MDcyMjA');
    expect(mockHttp.getLoginCount()).toBe(2);
    expect(enriched.data.vehicle_id).toBe('yMzA5MTQ4Mzg1MDcyMjA');
    expect(enriched.specs?.standard[0].items[0]).toBe('Airbag frontal del conductor');
  });

  it('autoMatchVehicle resolves cascade and returns ranked bestMatch', async () => {
    const mockHttp = createMockHttp();
    const svc = createJatoEnrichmentService({
      baseUrl: 'https://jato.mock.local',
      user: 'test-user',
      password: 'test-password',
      httpClient: mockHttp,
    });

    const res = await svc.autoMatchVehicle({
      brand_model: 'TOYOTA C-HR',
      trim_level: 'GR SPORT',
      reg_date: '2024-06-10',
      fuel: 'HÍBRIDO',
      transmission: 'AUTOMÁTICO',
      doors: 5,
    });

    expect(res.catalog).toBe('discover1');
    expect(res.resolved.make).toBe('TOYOTA');
    expect(res.resolved.model).toBe('C-HR');
    expect(res.bestMatch?.vehicle_id).toBe('yMzA5MTQ4Mzg1MDcyMjA');
    expect(res.bestMatch?.score).toBeGreaterThanOrEqual(80);
  });

  it('throws JatoNotConfiguredError when credentials are empty', async () => {
    const svc = createJatoEnrichmentService({ user: '', password: '' });
    expect(svc.isConfigured()).toBe(false);
    await expect(svc.getMakes('discover1')).rejects.toBeInstanceOf(JatoNotConfiguredError);
  });

  it('serves Express JATO routes with auth guard, validation, enrich and auto-match', async () => {
    const mockHttp = createMockHttp();
    const svc = createJatoEnrichmentService({
      baseUrl: 'https://jato.mock.local',
      user: 'test-user',
      password: 'test-password',
      httpClient: mockHttp,
    });

    const app = express();
    app.use(express.json());
    registerJatoRoutes(app, {
      requireJatoAccess: (req, res, next) => {
        if (req.headers.authorization === 'Bearer ok') return next();
        if (req.headers.authorization === 'Bearer guest') {
          return res.status(403).json({ error: 'Forbidden' });
        }
        return res.status(401).json({ error: 'No autorizado' });
      },
      jatoService: svc,
    });

    // Unauthenticated & forbidden
    await request(app).get('/api/jato/status').expect(401);
    await request(app).get('/api/jato/status').set('Authorization', 'Bearer guest').expect(403);

    // Status
    const statusRes = await request(app)
      .get('/api/jato/status')
      .set('Authorization', 'Bearer ok')
      .expect(200);
    expect(statusRes.body).toEqual({ configured: true, catalogs: ['discover1', 'discover1i'] });

    // Invalid catalog rejected
    await request(app)
      .get('/api/jato/discover2/makes')
      .set('Authorization', 'Bearer ok')
      .expect(400);

    // Missing query param rejected
    await request(app)
      .get('/api/jato/discover1/models')
      .set('Authorization', 'Bearer ok')
      .expect(400);

    // Enrich (/data + /carspecs)
    const enrichRes = await request(app)
      .get('/api/jato/discover1/cars/yMzA5MTQ4Mzg1MDcyMjA/enrich')
      .set('Authorization', 'Bearer ok')
      .expect(200);
    expect(enrichRes.body.data.retail_price).toBe(47150);
    expect(enrichRes.body.specs.standard).toHaveLength(2);

    // Auto-match
    const matchRes = await request(app)
      .post('/api/jato/auto-match')
      .set('Authorization', 'Bearer ok')
      .send({ brand_model: 'TOYOTA C-HR', trim_level: 'GR SPORT', reg_date: '2024-06-10', fuel: 'HÍBRIDO' })
      .expect(200);
    expect(matchRes.body.bestMatch.vehicle_id).toBe('yMzA5MTQ4Mzg1MDcyMjA');
  });
});
