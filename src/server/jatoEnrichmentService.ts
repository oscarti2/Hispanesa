import axios from 'axios';
import {
  extractVehicleYear,
  mapBaferFuelToJatoEngineKeys,
  mapBaferTransmissionToJatoKey,
  normalizeJatoCompact,
  normalizeJatoLookupText,
  sanitizeJatoSpecs,
  scoreJatoVersionCandidate,
  type JatoAutoMatchCandidate,
  type JatoAutoMatchInput,
  type JatoAutoMatchResponse,
  type JatoBodyTypeItem,
  type JatoCatalog,
  type JatoEngineItem,
  type JatoEnrichmentData,
  type JatoGearBoxItem,
  type JatoMakeItem,
  type JatoModelItem,
  type JatoSpecsData,
  type JatoVersionItem,
} from '../lib/jato';

const DEFAULT_BASE_URL = 'https://api-enrichments.inventario.pro';
const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const TOKEN_REFRESH_BUFFER_MS = 24 * 60 * 60 * 1000; // Renovar 24h antes de caducar (token dura 10 días)
const MAX_CACHE_ENTRIES = 2000;
const REQUEST_TIMEOUT_MS = 15000;

export interface JatoHttpClient {
  get: (url: string, config?: Record<string, unknown>) => Promise<{ data: any }>;
  post: (url: string, data?: unknown, config?: Record<string, unknown>) => Promise<{ data: any }>;
}

export interface JatoServiceConfig {
  baseUrl?: string;
  user?: string;
  password?: string;
  cacheTtlMs?: number;
  httpClient?: JatoHttpClient;
}

export class JatoNotConfiguredError extends Error {
  status = 503;
  constructor(message = 'API de JATO no configurada (faltan JATO_API_USER o JATO_API_PASSWORD)') {
    super(message);
    this.name = 'JatoNotConfiguredError';
  }
}

export class JatoUpstreamError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'JatoUpstreamError';
    this.status = status;
  }
}

const MAKE_ALIASES: Record<string, string[]> = {
  VW: ['VOLKSWAGEN'],
  MERCEDES: ['MERCEDES BENZ', 'MERCEDES-BENZ'],
  MERCEDESBENZ: ['MERCEDES', 'MERCEDES BENZ'],
  DS: ['DS AUTOMOBILES', 'DS'],
  CITROEN: ['CITROEN'],
  SSANGYONG: ['SSANGYONG', 'KGM'],
  KGM: ['KGM', 'SSANGYONG'],
  LYNK: ['LYNK CO', 'LYNK & CO'],
  LANDROVER: ['LAND ROVER'],
  ALFAROMEO: ['ALFA ROMEO'],
  ASTONMARTIN: ['ASTON MARTIN'],
};

const COMMERCIAL_MODEL_HINTS = [
  'PROACE',
  'BERLINGO',
  'PARTNER',
  'RIFTER',
  'KANGOO',
  'TRAFIC',
  'MASTER',
  'TRANSIT',
  'CUSTOM',
  'COURIER',
  'CONNECT',
  'CADDY',
  'TRANSPORTER',
  'CRAFTER',
  'SPRINTER',
  'VITO',
  'CITAN',
  'DUCATO',
  'DOBLO',
  'SCUDO',
  'FIORINO',
  'BOXER',
  'EXPERT',
  'JUMPER',
  'JUMPY',
  'VIVARO',
  'MOVANO',
  'COMBO',
  'DAILY',
  'HILUX',
  'RANGER',
  'NV200',
  'NV300',
  'NV400',
  'TOWNSTAR',
  'PRIMASTAR',
  'INTERSTAR',
];

export function isValidJatoCatalog(value: unknown): value is JatoCatalog {
  return value === 'discover1' || value === 'discover1i';
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export function createJatoEnrichmentService(config: JatoServiceConfig = {}) {
  const http = config.httpClient ?? axios;
  const cacheTtlMs = config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;

  let cachedToken: { token: string; expiresAt: number } | null = null;
  let loginInFlight: Promise<string> | null = null;
  const cache = new Map<string, CacheEntry<unknown>>();

  const resolveCredentials = () => ({
    baseUrl: (config.baseUrl ?? process.env.JATO_API_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, ''),
    user: (config.user ?? process.env.JATO_API_USER ?? '').trim(),
    password: (config.password ?? process.env.JATO_API_PASSWORD ?? '').trim(),
  });

  function isConfigured(): boolean {
    const { user, password } = resolveCredentials();
    return Boolean(user && password);
  }

  function getCached<T>(key: string): T | undefined {
    const entry = cache.get(key);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  function setCached<T>(key: string, value: T, ttl = cacheTtlMs): void {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, { value, expiresAt: Date.now() + ttl });
  }

  function clearCache(): void {
    cache.clear();
    cachedToken = null;
  }

  async function authenticate(forceRefresh = false): Promise<string> {
    if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAt - TOKEN_REFRESH_BUFFER_MS) {
      return cachedToken.token;
    }
    if (loginInFlight && !forceRefresh) {
      return loginInFlight;
    }

    const { baseUrl, user, password } = resolveCredentials();
    if (!user || !password) {
      throw new JatoNotConfiguredError();
    }

    const doLogin = (async () => {
      try {
        const res = await http.post(
          `${baseUrl}/api/login`,
          { user, password },
          {
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            timeout: REQUEST_TIMEOUT_MS,
          }
        );
        const payload = res.data?.data ?? res.data;
        const token = String(payload?.token || '').trim();
        if (!token) {
          throw new JatoUpstreamError('Respuesta de login de JATO sin token válido', 502);
        }
        // `expires_at` viene como epoch en segundos o ISO string; por seguridad fallback a 9 días
        let expiresAt = Date.now() + 9 * 24 * 60 * 60 * 1000;
        if (typeof payload?.expires_at === 'number' && payload.expires_at > 0) {
          expiresAt = payload.expires_at > 1e12 ? payload.expires_at : payload.expires_at * 1000;
        } else if (typeof payload?.expires_at === 'string' && payload.expires_at) {
          const parsed = Date.parse(payload.expires_at);
          if (Number.isFinite(parsed)) expiresAt = parsed;
        }
        cachedToken = { token, expiresAt };
        return token;
      } catch (err: any) {
        cachedToken = null;
        if (err instanceof JatoNotConfiguredError || err instanceof JatoUpstreamError) throw err;
        const status = Number(err?.response?.status) || 502;
        const msg = err?.response?.data?.message || err?.message || 'Error autenticando contra la API de JATO';
        throw new JatoUpstreamError(String(msg), status);
      } finally {
        loginInFlight = null;
      }
    })();

    loginInFlight = doLogin;
    return doLogin;
  }

  async function requestGet<T>(relativePath: string, cacheKey?: string): Promise<T> {
    if (cacheKey) {
      const hit = getCached<T>(cacheKey);
      if (hit !== undefined) return hit;
    }

    const { baseUrl } = resolveCredentials();
    const execute = async (forceRefreshToken: boolean): Promise<T> => {
      const token = await authenticate(forceRefreshToken);
      const res = await http.get(`${baseUrl}${relativePath}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        timeout: REQUEST_TIMEOUT_MS,
      });
      return (res.data?.data ?? res.data) as T;
    };

    try {
      const data = await execute(false);
      if (cacheKey) setCached(cacheKey, data);
      return data;
    } catch (err: any) {
      if (err instanceof JatoNotConfiguredError) throw err;
      const status = Number(err?.response?.status);
      if (status === 401) {
        // Token caducado o revocado: renovar una sola vez y reintentar
        cachedToken = null;
        try {
          const retryData = await execute(true);
          if (cacheKey) setCached(cacheKey, retryData);
          return retryData;
        } catch (retryErr: any) {
          const retryStatus = Number(retryErr?.response?.status) || 502;
          const retryMsg = retryErr?.response?.data?.message || retryErr?.message || 'Error consultando JATO';
          throw new JatoUpstreamError(String(retryMsg), retryStatus);
        }
      }
      const msg = err?.response?.data?.message || err?.message || 'Error consultando JATO';
      throw new JatoUpstreamError(String(msg), status || 502);
    }
  }

  const enc = (segment: string | number) => encodeURIComponent(String(segment).trim());

  async function getMakes(catalog: JatoCatalog = 'discover1'): Promise<JatoMakeItem[]> {
    const raw = await requestGet<unknown[]>(`/api/${catalog}/makes`, `makes:${catalog}`);
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item: any) => {
        if (typeof item === 'string') return { make: item, name: item };
        return {
          make: String(item?.make ?? item?.name ?? '').trim(),
          name: String(item?.name ?? item?.make ?? '').trim(),
        };
      })
      .filter((m) => m.make.length > 0);
  }

  async function getModels(catalog: JatoCatalog, make: string): Promise<JatoModelItem[]> {
    const key = `models:${catalog}:${make}`;
    const hit = getCached<JatoModelItem[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(`/api/${catalog}/makes/${enc(make)}/models-local`);
    } catch {
      raw = await requestGet<unknown[]>(`/api/${catalog}/makes/${enc(make)}/models`);
    }
    const list = Array.isArray(raw)
      ? raw
          .map((item: any) => {
            if (typeof item === 'string') return { model: item, name: item };
            return {
              model: String(item?.model ?? item?.name ?? '').trim(),
              name: String(item?.name ?? item?.model ?? '').trim(),
            };
          })
          .filter((m) => m.model.length > 0)
      : [];

    setCached(key, list);
    return list;
  }

  async function getYears(catalog: JatoCatalog, make: string, model: string): Promise<number[]> {
    const key = `years:${catalog}:${make}:${model}`;
    const hit = getCached<number[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(`/api/${catalog}/makes/${enc(make)}/models-local/${enc(model)}/years`);
    } catch {
      raw = await requestGet<unknown[]>(`/api/${catalog}/makes/${enc(make)}/models/${enc(model)}/years`);
    }
    const years = Array.isArray(raw)
      ? raw
          .map((y: any) => Number(typeof y === 'object' && y !== null ? y.year : y))
          .filter((y) => Number.isFinite(y) && y >= 1980 && y <= 2035)
          .sort((a, b) => b - a)
      : [];

    setCached(key, years);
    return years;
  }

  async function getEngines(catalog: JatoCatalog, make: string, model: string, year: number | string): Promise<JatoEngineItem[]> {
    const key = `engines:${catalog}:${make}:${model}:${year}`;
    const hit = getCached<JatoEngineItem[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models-local/${enc(model)}/years/${enc(year)}/engines`
      );
    } catch {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models/${enc(model)}/years/${enc(year)}/engines`
      );
    }
    const list = Array.isArray(raw)
      ? raw
          .map((e: any) => {
            if (typeof e === 'string') return { fuel: e, name: e };
            return {
              fuel: String(e?.fuel ?? e?.engine ?? e?.name ?? '').trim(),
              name: String(e?.name ?? e?.fuel ?? '').trim(),
            };
          })
          .filter((e) => e.fuel.length > 0)
      : [];

    setCached(key, list);
    return list;
  }

  async function getGearBoxes(
    catalog: JatoCatalog,
    make: string,
    model: string,
    year: number | string,
    engine: string
  ): Promise<JatoGearBoxItem[]> {
    const key = `gb:${catalog}:${make}:${model}:${year}:${engine}`;
    const hit = getCached<JatoGearBoxItem[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models-local/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes`
      );
    } catch {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes`
      );
    }
    const list = Array.isArray(raw)
      ? raw
          .map((g: any) => ({
            gear_box_value: String(g?.gear_box_value ?? g?.value ?? '').trim(),
            gear_box_name: String(g?.gear_box_name ?? g?.name ?? g?.gear_box_value ?? '').trim(),
          }))
          .filter((g) => g.gear_box_value.length > 0)
      : [];

    setCached(key, list);
    return list;
  }

  async function getBodyTypes(
    catalog: JatoCatalog,
    make: string,
    model: string,
    year: number | string,
    engine: string,
    gearBox: string
  ): Promise<JatoBodyTypeItem[]> {
    const key = `bt:${catalog}:${make}:${model}:${year}:${engine}:${gearBox}`;
    const hit = getCached<JatoBodyTypeItem[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models-local/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes/${enc(gearBox)}/body-types`
      );
    } catch {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes/${enc(gearBox)}/body-types`
      );
    }
    const list = Array.isArray(raw)
      ? raw
          .map((b: any) => ({
            body_type_value: String(b?.body_type_value ?? b?.gear_box_value ?? b?.value ?? '').trim(),
            body_type_name: String(b?.body_type_name ?? b?.gear_box_name ?? b?.name ?? b?.body_type_value ?? '').trim(),
          }))
          .filter((b) => b.body_type_value.length > 0)
      : [];

    setCached(key, list);
    return list;
  }

  async function getVersions(
    catalog: JatoCatalog,
    make: string,
    model: string,
    year: number | string,
    engine: string,
    gearBox: string,
    bodyType: string
  ): Promise<JatoVersionItem[]> {
    const key = `versions:${catalog}:${make}:${model}:${year}:${engine}:${gearBox}:${bodyType}`;
    const hit = getCached<JatoVersionItem[]>(key);
    if (hit) return hit;

    let raw: unknown[] = [];
    try {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models-local/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes/${enc(gearBox)}/body-types/${enc(bodyType)}/versions`
      );
    } catch {
      raw = await requestGet<unknown[]>(
        `/api/${catalog}/makes/${enc(make)}/models/${enc(model)}/years/${enc(year)}/engines/${enc(engine)}/gear-boxes/${enc(gearBox)}/body-types/${enc(bodyType)}/versions`
      );
    }
    const list = Array.isArray(raw)
      ? raw
          .map((v: any): JatoVersionItem => ({
            vehicle_id: String(v?.vehicle_id ?? '').trim(),
            make: String(v?.make ?? make).trim(),
            model: String(v?.model ?? model).trim(),
            model_year: v?.model_year !== undefined ? Number(v.model_year) : Number(year),
            number_of_doors: v?.number_of_doors !== undefined && v?.number_of_doors !== null ? Number(v.number_of_doors) : null,
            version_name: String(v?.version_name ?? '').trim(),
            version_name_local: v?.version_name_local ? String(v.version_name_local).trim() : null,
            from_date: v?.from_date ? String(v.from_date).trim() : null,
            to_date: v?.to_date ? String(v.to_date).trim() : null,
            suggested_retail_price:
              v?.suggested_retail_price !== undefined && v?.suggested_retail_price !== null
                ? Number(v.suggested_retail_price)
                : null,
            currency_value: v?.currency_value ? String(v.currency_value).trim() : 'EUR',
          }))
          .filter((v) => v.vehicle_id.length > 0)
      : [];

    setCached(key, list);
    return list;
  }

  async function getCarData(catalog: JatoCatalog, vehicleId: string): Promise<JatoEnrichmentData> {
    const raw = await requestGet<Record<string, unknown>>(
      `/api/${catalog}/cars/${enc(vehicleId)}/data`,
      `data:${catalog}:${vehicleId}`
    );
    return {
      ...raw,
      vehicle_id: String(raw?.vehicle_id || vehicleId).trim(),
      catalog,
      enriched_at: new Date().toISOString(),
    };
  }

  /**
   * Endpoint real confirmado con inventario.pro: `/cars/{vehicleId}/carspecs` (sin guión).
   */
  async function getCarSpecs(catalog: JatoCatalog, vehicleId: string): Promise<JatoSpecsData> {
    const raw = await requestGet<unknown>(
      `/api/${catalog}/cars/${enc(vehicleId)}/carspecs`,
      `specs:${catalog}:${vehicleId}`
    );
    return sanitizeJatoSpecs(raw);
  }

  async function getFullVehicleEnrichment(
    catalog: JatoCatalog,
    vehicleId: string
  ): Promise<{ data: JatoEnrichmentData; specs: JatoSpecsData | null }> {
    const [data, specs] = await Promise.all([
      getCarData(catalog, vehicleId),
      getCarSpecs(catalog, vehicleId).catch((err) => {
        console.warn(`[JATO] No se pudo obtener /carspecs para ${catalog}/${vehicleId}:`, err?.message || err);
        return null;
      }),
    ]);
    return { data, specs };
  }

  function matchMakeFromList(makes: JatoMakeItem[], rawBrand: string, rawBrandModel: string): JatoMakeItem | null {
    const candidates = [rawBrand, rawBrandModel].map(normalizeJatoLookupText).filter(Boolean);
    if (candidates.length === 0) return null;

    // 1. Coincidencia exacta por marca
    for (const c of candidates) {
      const compact = c.replace(/\s+/g, '');
      const aliasTargets = MAKE_ALIASES[compact] || [];
      for (const item of makes) {
        const mNorm = normalizeJatoLookupText(item.make);
        const mCompact = mNorm.replace(/\s+/g, '');
        if (mNorm === c || mCompact === compact || aliasTargets.includes(mNorm)) {
          return item;
        }
      }
    }

    // 2. Marca como prefijo del texto `brand_model` (priorizando la marca más larga, ej. "LAND ROVER" antes que "LAND")
    const fullText = normalizeJatoLookupText(rawBrandModel || rawBrand);
    const sortedMakes = [...makes].sort((a, b) => b.make.length - a.make.length);
    for (const item of sortedMakes) {
      const mNorm = normalizeJatoLookupText(item.make);
      if (mNorm.length >= 2 && (fullText === mNorm || fullText.startsWith(`${mNorm} `))) {
        return item;
      }
    }

    // 3. Alias como prefijo (ej. "VW GOLF" -> "VOLKSWAGEN")
    const firstWord = fullText.split(' ')[0] || '';
    const firstAliases = MAKE_ALIASES[firstWord] || [];
    for (const alias of firstAliases) {
      const found = makes.find((m) => normalizeJatoLookupText(m.make) === alias);
      if (found) return found;
    }

    return null;
  }

  function matchModelFromList(models: JatoModelItem[], rawModel: string, rawBrandModel: string, matchedMake: string): JatoModelItem | null {
    const makeNorm = normalizeJatoLookupText(matchedMake);
    let modelHint = normalizeJatoLookupText(rawModel);
    if (!modelHint) {
      const bmNorm = normalizeJatoLookupText(rawBrandModel);
      modelHint = bmNorm.startsWith(`${makeNorm} `) ? bmNorm.slice(makeNorm.length).trim() : bmNorm;
    }
    if (!modelHint) return null;

    const hintCompact = modelHint.replace(/\s+/g, '');

    // 1. Exact compact match (ej. "C-HR" == "CHR", "RAV 4" == "RAV4")
    for (const item of models) {
      if (
        normalizeJatoCompact(item.model) === hintCompact ||
        normalizeJatoCompact(item.name) === hintCompact
      ) {
        return item;
      }
    }

    // 2. Longest prefix match (ej. "PROACE VERSO 180CV" -> "PROACE VERSO", "COROLLA TOURING" -> "COROLLA")
    let bestPrefix: JatoModelItem | null = null;
    let bestPrefixLen = 0;
    for (const item of models) {
      const candidates = [normalizeJatoLookupText(item.model), normalizeJatoLookupText(item.name)].filter(Boolean);
      for (const mNorm of candidates) {
        const mCompact = mNorm.replace(/\s+/g, '');
        const startsNormal = modelHint === mNorm || modelHint.startsWith(`${mNorm} `);
        const startsCompact = mCompact.length >= 3 && hintCompact.startsWith(mCompact);
        if ((startsNormal || startsCompact) && mCompact.length > bestPrefixLen) {
          bestPrefix = item;
          bestPrefixLen = mCompact.length;
        }
      }
    }
    if (bestPrefix) return bestPrefix;

    // 3. Token overlap fallback
    const hintTokens = new Set(modelHint.split(' ').filter((t) => t.length >= 2));
    let bestOverlap: JatoModelItem | null = null;
    let bestScore = 0;
    for (const item of models) {
      const mTokens = normalizeJatoLookupText(item.model).split(' ').filter((t) => t.length >= 2);
      if (mTokens.length === 0) continue;
      const matches = mTokens.filter((t) => hintTokens.has(t)).length;
      const score = matches / mTokens.length;
      if (matches > 0 && score > bestScore) {
        bestScore = score;
        bestOverlap = item;
      }
    }
    return bestScore >= 0.5 ? bestOverlap : null;
  }

  async function autoMatchInCatalog(
    catalog: JatoCatalog,
    input: JatoAutoMatchInput
  ): Promise<JatoAutoMatchResponse> {
    const diagnostics: string[] = [];
    const resolved: JatoAutoMatchResponse['resolved'] = {};

    const makes = await getMakes(catalog);
    const matchedMake = matchMakeFromList(makes, input.brand || '', input.brand_model || '');
    if (!matchedMake) {
      diagnostics.push(`No se encontró la marca en ${catalog}`);
      return { catalog, resolved, candidates: [], bestMatch: null, diagnostics };
    }
    resolved.make = matchedMake.make;

    const models = await getModels(catalog, matchedMake.make);
    const matchedModel = matchModelFromList(models, input.model || '', input.brand_model || '', matchedMake.make);
    if (!matchedModel) {
      diagnostics.push(`Marca ${matchedMake.make} encontrada, pero sin coincidencia directa de modelo en ${catalog}`);
      return { catalog, resolved, candidates: [], bestMatch: null, diagnostics };
    }
    resolved.model = matchedModel.model;

    const years = await getYears(catalog, matchedMake.make, matchedModel.model);
    if (years.length === 0) {
      diagnostics.push(`Sin años disponibles para ${matchedMake.make} ${matchedModel.model}`);
      return { catalog, resolved, candidates: [], bestMatch: null, diagnostics };
    }

    const targetYear = extractVehicleYear(input.reg_date, input.year);
    const yearsToCheck: number[] = [];
    if (targetYear !== null) {
      if (years.includes(targetYear)) yearsToCheck.push(targetYear);
      // Si matriculó a principios de año o falta exacto, considerar también año - 1
      if (years.includes(targetYear - 1) && (yearsToCheck.length === 0 || String(input.reg_date || '').includes('-01-') || String(input.reg_date || '').includes('-02-'))) {
        yearsToCheck.push(targetYear - 1);
      }
      if (yearsToCheck.length === 0) {
        const closest = [...years].sort((a, b) => Math.abs(a - targetYear) - Math.abs(b - targetYear))[0];
        if (closest !== undefined && Math.abs(closest - targetYear) <= 2) {
          yearsToCheck.push(closest);
        }
      }
    } else {
      yearsToCheck.push(years[0]);
    }

    if (yearsToCheck.length === 0) {
      diagnostics.push(`Año ${targetYear} fuera del rango disponible (${years[years.length - 1]}-${years[0]})`);
      return { catalog, resolved, candidates: [], bestMatch: null, diagnostics };
    }
    resolved.year = yearsToCheck[0];

    const preferredFuelKeys = mapBaferFuelToJatoEngineKeys(input.fuel);
    const preferredGearBox = mapBaferTransmissionToJatoKey(input.transmission);

    const allCandidates: JatoAutoMatchCandidate[] = [];
    const seenIds = new Set<string>();

    for (const yr of yearsToCheck) {
      const engines = await getEngines(catalog, matchedMake.make, matchedModel.model, yr);
      if (engines.length === 0) continue;

      let selectedEngines: JatoEngineItem[] = [];
      if (preferredFuelKeys.length > 0) {
        for (const pref of preferredFuelKeys) {
          const hit = engines.find((e) => normalizeJatoLookupText(e.fuel) === normalizeJatoLookupText(pref));
          if (hit && !selectedEngines.some((s) => s.fuel === hit.fuel)) {
            selectedEngines.push(hit);
          }
        }
      }
      if (selectedEngines.length === 0) {
        selectedEngines = engines.slice(0, 3);
      } else {
        // Priorizar los 2 motores más probables
        selectedEngines = selectedEngines.slice(0, 2);
      }

      if (!resolved.engine && selectedEngines[0]) {
        resolved.engine = selectedEngines[0].fuel;
      }

      for (const eng of selectedEngines) {
        const gearBoxes = await getGearBoxes(catalog, matchedMake.make, matchedModel.model, yr, eng.fuel);
        if (gearBoxes.length === 0) continue;

        let selectedGbs = gearBoxes;
        if (preferredGearBox) {
          const exactGb = gearBoxes.filter((g) => g.gear_box_value.toUpperCase() === preferredGearBox);
          if (exactGb.length > 0) selectedGbs = exactGb;
        }
        if (!resolved.gearBox && selectedGbs[0]) {
          resolved.gearBox = selectedGbs[0].gear_box_value;
        }

        for (const gb of selectedGbs.slice(0, 2)) {
          const bodyTypes = await getBodyTypes(catalog, matchedMake.make, matchedModel.model, yr, eng.fuel, gb.gear_box_value);
          if (bodyTypes.length === 0) continue;
          if (!resolved.bodyType && bodyTypes[0]) {
            resolved.bodyType = bodyTypes[0].body_type_value;
          }

          for (const bt of bodyTypes.slice(0, 4)) {
            const versions = await getVersions(
              catalog,
              matchedMake.make,
              matchedModel.model,
              yr,
              eng.fuel,
              gb.gear_box_value,
              bt.body_type_value
            );
            for (const ver of versions) {
              if (seenIds.has(ver.vehicle_id)) continue;
              seenIds.add(ver.vehicle_id);
              const { score, reasons } = scoreJatoVersionCandidate(input, ver);
              allCandidates.push({
                catalog,
                vehicle_id: ver.vehicle_id,
                make: matchedMake.make,
                model: matchedModel.model,
                year: yr,
                fuel: eng.fuel,
                gear_box_value: gb.gear_box_value,
                gear_box_name: gb.gear_box_name,
                body_type_value: bt.body_type_value,
                body_type_name: bt.body_type_name,
                version_name: ver.version_name,
                version_name_local: ver.version_name_local,
                from_date: ver.from_date,
                to_date: ver.to_date,
                number_of_doors: ver.number_of_doors,
                suggested_retail_price: ver.suggested_retail_price,
                currency_value: ver.currency_value,
                score,
                reasons,
              });
            }
          }
        }
      }
    }

    allCandidates.sort((a, b) => b.score - a.score || (a.version_name_local || a.version_name).localeCompare(b.version_name_local || b.version_name));
    const top = allCandidates.slice(0, 12);
    const bestMatch = top[0] ?? null;

    if (bestMatch) {
      resolved.year = bestMatch.year;
      resolved.engine = bestMatch.fuel;
      resolved.gearBox = bestMatch.gear_box_value;
      resolved.bodyType = bestMatch.body_type_value;
    }

    return {
      catalog,
      resolved,
      candidates: top,
      bestMatch,
      diagnostics,
    };
  }

  async function autoMatchVehicle(input: JatoAutoMatchInput): Promise<JatoAutoMatchResponse> {
    const normBody = normalizeJatoLookupText(input.carroceria);
    const normModel = normalizeJatoLookupText(`${input.brand_model || ''} ${input.model || ''}`);
    const looksPassengerMpv = normModel.includes('VERSO') || normBody.includes('MONOVOLUMEN');
    const looksCommercial =
      normBody.includes('FURGON') ||
      normBody.includes('INDUSTRIAL') ||
      normBody.includes('ISOTERMO') ||
      (!looksPassengerMpv && COMMERCIAL_MODEL_HINTS.some((hint) => normModel.includes(hint)));

    const primaryCatalog: JatoCatalog = input.catalog ?? (looksCommercial ? 'discover1i' : 'discover1');
    const primaryResult = await autoMatchInCatalog(primaryCatalog, input);

    // Si no hubo candidatos o la confianza no es alta (<75) y no forzaron catálogo, probar el otro catálogo
    if (!input.catalog && (!primaryResult.bestMatch || primaryResult.bestMatch.score < 75)) {
      const secondaryCatalog: JatoCatalog = primaryCatalog === 'discover1' ? 'discover1i' : 'discover1';
      try {
        const secondaryResult = await autoMatchInCatalog(secondaryCatalog, input);
        if (
          secondaryResult.bestMatch &&
          (!primaryResult.bestMatch || secondaryResult.bestMatch.score > primaryResult.bestMatch.score)
        ) {
          return secondaryResult;
        }
      } catch {
        // Ignorar fallo en catálogo secundario y devolver resultado primario
      }
    }

    return primaryResult;
  }

  return {
    isConfigured,
    clearCache,
    authenticate,
    getMakes,
    getModels,
    getYears,
    getEngines,
    getGearBoxes,
    getBodyTypes,
    getVersions,
    getCarData,
    getCarSpecs,
    getFullVehicleEnrichment,
    autoMatchVehicle,
  };
}

export type JatoEnrichmentService = ReturnType<typeof createJatoEnrichmentService>;
