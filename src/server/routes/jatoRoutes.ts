import type express from 'express';
import {
  createJatoEnrichmentService,
  isValidJatoCatalog,
  JatoNotConfiguredError,
  JatoUpstreamError,
  type JatoEnrichmentService,
} from '../jatoEnrichmentService.js';

export interface JatoRoutesDeps {
  requireJatoAccess: express.RequestHandler;
  jatoService?: JatoEnrichmentService;
}

function handleJatoError(res: express.Response, err: unknown, fallbackMsg: string) {
  if (err instanceof JatoNotConfiguredError) {
    return res.status(err.status).json({ error: err.message, configured: false });
  }
  if (err instanceof JatoUpstreamError) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: err.message || fallbackMsg });
  }
  const message = err instanceof Error ? err.message : fallbackMsg;
  console.error('[JATO Route Error]:', message);
  return res.status(500).json({ error: fallbackMsg, details: message });
}

function parseCatalog(req: express.Request, res: express.Response) {
  const raw = String(req.params.catalog || '').trim().toLowerCase();
  if (!isValidJatoCatalog(raw)) {
    res.status(400).json({ error: `Catálogo JATO no válido: "${raw}". Usa "discover1" o "discover1i".` });
    return null;
  }
  return raw;
}

function requireQueryParam(req: express.Request, res: express.Response, name: string): string | null {
  const value = String(req.query[name] ?? '').trim();
  if (!value) {
    res.status(400).json({ error: `Parámetro obligatorio ausente: "${name}"` });
    return null;
  }
  return value;
}

export function registerJatoRoutes(app: express.Express, deps: JatoRoutesDeps): void {
  const { requireJatoAccess } = deps;
  const service = deps.jatoService ?? createJatoEnrichmentService();

  app.get('/api/jato/status', requireJatoAccess, (_req, res) => {
    res.json({
      configured: service.isConfigured(),
      catalogs: ['discover1', 'discover1i'],
    });
  });

  app.get('/api/jato/:catalog/makes', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    try {
      const makes = await service.getMakes(catalog);
      res.json({ catalog, data: makes });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener marcas de JATO');
    }
  });

  app.get('/api/jato/:catalog/models', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    if (!make) return;
    try {
      const models = await service.getModels(catalog, make);
      res.json({ catalog, make, data: models });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener modelos de JATO');
    }
  });

  app.get('/api/jato/:catalog/years', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    const model = make ? requireQueryParam(req, res, 'model') : null;
    if (!make || !model) return;
    try {
      const years = await service.getYears(catalog, make, model);
      res.json({ catalog, make, model, data: years });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener años de JATO');
    }
  });

  app.get('/api/jato/:catalog/engines', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    const model = make ? requireQueryParam(req, res, 'model') : null;
    const year = model ? requireQueryParam(req, res, 'year') : null;
    if (!make || !model || !year) return;
    try {
      const engines = await service.getEngines(catalog, make, model, year);
      res.json({ catalog, make, model, year, data: engines });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener combustibles de JATO');
    }
  });

  app.get('/api/jato/:catalog/gear-boxes', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    const model = make ? requireQueryParam(req, res, 'model') : null;
    const year = model ? requireQueryParam(req, res, 'year') : null;
    const engine = year ? requireQueryParam(req, res, 'engine') : null;
    if (!make || !model || !year || !engine) return;
    try {
      const gearBoxes = await service.getGearBoxes(catalog, make, model, year, engine);
      res.json({ catalog, make, model, year, engine, data: gearBoxes });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener tipos de cambio de JATO');
    }
  });

  app.get('/api/jato/:catalog/body-types', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    const model = make ? requireQueryParam(req, res, 'model') : null;
    const year = model ? requireQueryParam(req, res, 'year') : null;
    const engine = year ? requireQueryParam(req, res, 'engine') : null;
    const gearBox = engine ? requireQueryParam(req, res, 'gearBox') : null;
    if (!make || !model || !year || !engine || !gearBox) return;
    try {
      const bodyTypes = await service.getBodyTypes(catalog, make, model, year, engine, gearBox);
      res.json({ catalog, make, model, year, engine, gearBox, data: bodyTypes });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener carrocerías de JATO');
    }
  });

  app.get('/api/jato/:catalog/versions', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const make = requireQueryParam(req, res, 'make');
    const model = make ? requireQueryParam(req, res, 'model') : null;
    const year = model ? requireQueryParam(req, res, 'year') : null;
    const engine = year ? requireQueryParam(req, res, 'engine') : null;
    const gearBox = engine ? requireQueryParam(req, res, 'gearBox') : null;
    const bodyType = gearBox ? requireQueryParam(req, res, 'bodyType') : null;
    if (!make || !model || !year || !engine || !gearBox || !bodyType) return;
    try {
      const versions = await service.getVersions(catalog, make, model, year, engine, gearBox, bodyType);
      res.json({ catalog, make, model, year, engine, gearBox, bodyType, data: versions });
    } catch (err) {
      handleJatoError(res, err, 'Error al obtener versiones de JATO');
    }
  });

  app.get('/api/jato/:catalog/cars/:vehicleId/enrich', requireJatoAccess, async (req, res) => {
    const catalog = parseCatalog(req, res);
    if (!catalog) return;
    const vehicleId = String(req.params.vehicleId || '').trim();
    if (!vehicleId) {
      return res.status(400).json({ error: 'vehicleId obligatorio' });
    }
    try {
      const result = await service.getFullVehicleEnrichment(catalog, vehicleId);
      res.json(result);
    } catch (err) {
      handleJatoError(res, err, 'Error al enriquecer vehículo desde JATO');
    }
  });

  app.post('/api/jato/auto-match', requireJatoAccess, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const catalog = body.catalog && isValidJatoCatalog(String(body.catalog).toLowerCase())
        ? (String(body.catalog).toLowerCase() as 'discover1' | 'discover1i')
        : undefined;

      const result = await service.autoMatchVehicle({
        catalog,
        brand: body.brand,
        model: body.model,
        brand_model: body.brand_model,
        trim_level: body.trim_level,
        reg_date: body.reg_date,
        year: body.year,
        fuel: body.fuel,
        transmission: body.transmission,
        carroceria: body.carroceria,
        cv: body.cv,
        doors: body.doors,
      });
      res.json(result);
    } catch (err) {
      handleJatoError(res, err, 'Error al autoidentificar vehículo en JATO');
    }
  });
}
