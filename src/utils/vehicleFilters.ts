import { Appraisal } from '../types';
import { mencionaAyvens } from '../lib/ayvens';

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * Normalizes text to be completely resilient to:
 * - Accents / Tildes / Diacritics (e.g., 'á' -> 'a', 'é' -> 'e', 'ó' -> 'o', 'ü' -> 'u', etc.)
 * - Uppercase / Lowercase (e.g., 'TOYOTA' -> 'toyota')
 * - Leading / Trailing & Multiple Whitespace (e.g., '  Toyota   Burgos  ' -> 'toyota burgos')
 */
export const normalizeFilterText = (text: string | null | undefined): string => {
  if (!text || typeof text !== 'string') return '';
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics / accents
    .toLowerCase()
    .replace(/_/g, ' ') // convert underscores to spaces
    .trim()
    .replace(/\s+/g, ' ');
};

/**
 * Checks if two strings match under accent, case, and whitespace normalization
 */
export const matchesNormalized = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const normA = normalizeFilterText(a);
  const normB = normalizeFilterText(b);
  if (!normA && !normB) return true;
  if (!normA || !normB) return false;
  return normA === normB;
};

/**
 * Checks if target string includes query string under accent, case, and whitespace normalization
 */
export const includesNormalized = (target: string | null | undefined, query: string | null | undefined): boolean => {
  const normTarget = normalizeFilterText(target);
  const normQuery = normalizeFilterText(query);
  if (!normQuery) return true;
  if (!normTarget) return false;
  return normTarget.includes(normQuery);
};

/**
 * Normalizes license plates by stripping spaces, dashes, dots, and converting to uppercase
 */
export const normalizePlate = (plate: string | null | undefined): string => {
  if (!plate || typeof plate !== 'string') return '';
  return plate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
};

/**
 * Checks if plate matches or contains query plate
 */
export const matchesPlate = (targetPlate: string | null | undefined, queryPlate: string | null | undefined): boolean => {
  const normTarget = normalizePlate(targetPlate);
  const normQuery = normalizePlate(queryPlate);
  if (!normQuery) return true;
  if (!normTarget) return false;
  return normTarget.includes(normQuery);
};

export const isCampa = (val: string | null | undefined): boolean => {
  if (!val || typeof val !== 'string') return false;
  const clean = val.trim().toLowerCase();
  return clean.startsWith('campa') || clean.includes('campa ') || clean.includes('campa_');
};

/**
 * Normalizes dealership and store names into a consistent Title Case format (e.g. "Lexus Burgos"),
 * treating variations like "TOYOTA BURGOS", "Toyota Burgos", "toyota burgos",
 * and underscore formats like "Lexus_Leon" or "Toyota_Burgos" as the exact same dealership.
 */
export const normalizeConcesionario = (name: string | null | undefined): string => {
  if (!name || typeof name !== 'string') return '';
  const clean = name.replace(/_/g, ' ').trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  const normalized = clean
    .split(' ')
    .map(word => {
      const lower = word.toLowerCase();
      // Handle known acronyms and brand capitalizations
      if (lower === 'ald') return 'ALD';
      if (lower === 'sl' || lower === 's.l.' || lower === 's.l') return 'S.L.';
      if (lower === 'sa' || lower === 's.a.' || lower === 's.a') return 'S.A.';
      if (lower === 'bmw') return 'BMW';
      if (lower === 'm300') return 'M300';
      if (lower === 'c-hr' || lower === 'chr') return 'C-HR';
      if (lower === 'de' || lower === 'del' || lower === 'la' || lower === 'las' || lower === 'los' || lower === 'en' || lower === 'y') {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');

  // Standardize common dealership names
  if (normalized.toLowerCase() === 'toyota aranda de duero') return 'Toyota Aranda';
  return normalized;
};

/**
 * Resolves the primary dealership or commercial store name for display in cards, tables, details, and feeds.
 * It strictly avoids campas (physical storage lots) and returns canonical Title-Case dealership names
 * like "Lexus Burgos", "Toyota Burgos", "Lexus Leon", etc.
 */
// Concesionario tal como se guarda y se publica: en MAYÚSCULAS ("LEXUS BURGOS").
export const concesionarioEnMayusculas = (name: string | null | undefined): string =>
  normalizeConcesionario(name).toLocaleUpperCase('es-ES');

export const getEffectiveConcesionario = (a: any): string => getEffectiveConcesionarioBase(a).toLocaleUpperCase('es-ES');

const getEffectiveConcesionarioBase = (a: any): string => {
  if (!a) return '';

  // 1. Direct concesionario (if it is not a physical campa)
  if (a.concesionario && typeof a.concesionario === 'string' && a.concesionario.trim() && !isCampa(a.concesionario)) {
    return normalizeConcesionario(a.concesionario);
  }

  // 2. Nested car_features (ALD / Ayvens / Renting)
  if (a.car_features?.concesionario && typeof a.car_features.concesionario === 'string' && a.car_features.concesionario.trim() && !isCampa(a.car_features.concesionario)) {
    return normalizeConcesionario(a.car_features.concesionario);
  }
  if (a.car_features?.store && typeof a.car_features.store === 'string' && a.car_features.store.trim() && !isCampa(a.car_features.store)) {
    return normalizeConcesionario(a.car_features.store);
  }

  // 3. Direct location (extract first part before '-' if compound and not a campa)
  if (a.location && typeof a.location === 'string' && a.location.trim() && !isCampa(a.location)) {
    const locPart = a.location.split('-')[0].trim();
    if (locPart && !isCampa(locPart)) {
      return normalizeConcesionario(locPart);
    }
  }

  // 4. Direct ubicacion (only if not a campa)
  if (a.ubicacion && typeof a.ubicacion === 'string' && a.ubicacion.trim() && !isCampa(a.ubicacion)) {
    return normalizeConcesionario(a.ubicacion);
  }

  // 5. Delegacion (from manual appraisal creation)
  if (a.delegacion && typeof a.delegacion === 'string' && a.delegacion.trim() && !isCampa(a.delegacion)) {
    return normalizeConcesionario(a.delegacion);
  }

  // 6. Observations pattern matching (e.g. "Concesionario: Madrid Norte")
  const obs = a.valuation_data?.observations || a.observations || '';
  if (typeof obs === 'string') {
    const match = obs.match(/Concesionario:\s*([^|\n]+)/i);
    if (match && match[1] && match[1].trim() && !isCampa(match[1])) {
      return normalizeConcesionario(match[1]);
    }
  }

  // 7. Fallback when concessionaire was saved as a Campa (e.g. "CAMPA BURGOS" or "Campa Burgos")
  const campaCandidate = (a.concesionario && isCampa(a.concesionario) ? a.concesionario : '') ||
    (a.ubicacion && isCampa(a.ubicacion) ? a.ubicacion : '') ||
    (a.location && isCampa(a.location) ? a.location : '') ||
    (a.coche_asignado_a && isCampa(a.coche_asignado_a) ? a.coche_asignado_a : '');

  if (campaCandidate) {
    const brand = (a.car_features?.brand || a.brand || a.brand_model?.split(' ')[0] || '').toLowerCase();
    const soc = (a.sociedad || '').toLowerCase();
    const candidateLower = campaCandidate.toLowerCase();

    if (soc.includes('hispanesa')) {
      return 'Bafer Hispanesa';
    }
    if (candidateLower.includes('burgos')) {
      if (brand.includes('lexus')) return 'Lexus Burgos';
      return 'Toyota Burgos';
    }
    if (candidateLower.includes('linares')) {
      if (brand.includes('lexus')) return 'Lexus Burgos';
      return 'Toyota Burgos';
    }
    if (candidateLower.includes('leon') || candidateLower.includes('león')) {
      return 'Lexus Leon';
    }
    if (candidateLower.includes('valladolid')) {
      return 'Lexus Valladolid';
    }
    if (candidateLower.includes('miranda')) {
      return 'Toyota Miranda';
    }
    if (candidateLower.includes('aranda')) {
      return 'Toyota Aranda';
    }
  }

  // 8. ALD / Ayvens detection fallback
  if (
    normalizeFilterText(a.sociedad) === 'ayvens' ||
    a.car_type === 'ALD' ||
    a.username === 'Sistema ALD' ||
    a.user_name === 'Sistema ALD'
  ) {
    return 'Ayvens';
  }

  return '';
};

/**
 * Creates unique, normalized filter options from a list of raw string values.
 * - Deduplicates items that differ only by case, accents, or extra spaces.
 * - Uses the cleanest formatted label as display label and canonical value.
 * - ONLY returns items that have at least 1 actual instance (no empty or whitespace-only items).
 */
export const createUniqueNormalizedOptions = (
  rawValues: (string | null | undefined)[],
  formatter?: (val: string) => string
): FilterOption[] => {
  const map = new Map<string, string>(); // normKey -> bestLabel

  rawValues.forEach(val => {
    if (!val || typeof val !== 'string') return;
    const clean = val.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    
    const normKey = normalizeFilterText(clean);
    if (!normKey) return;

    const formatted = formatter ? formatter(clean) : clean;
    if (!map.has(normKey)) {
      map.set(normKey, formatted);
    } else {
      const existing = map.get(normKey)!;
      // Prefer mixed-case or formatted over ALL-CAPS
      if (existing === existing.toUpperCase() && formatted !== formatted.toUpperCase()) {
        map.set(normKey, formatted);
      }
    }
  });

  return Array.from(map.entries())
    .map(([_, label]) => ({
      value: label,
      label: label
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
};

/**
 * Checks if a vehicle string value matches any selected filter items (accent-, case-, space-resilient).
 */
export const valueMatchesSelected = (
  vehicleValue: string | null | undefined,
  selectedValues: string[]
): boolean => {
  if (!selectedValues || selectedValues.length === 0) return true;
  if (!vehicleValue || typeof vehicleValue !== 'string') return false;
  
  const normVehicle = normalizeFilterText(vehicleValue);
  if (!normVehicle) return false;

  return selectedValues.some(selected => {
    const normSelected = normalizeFilterText(selected);
    return normVehicle === normSelected;
  });
};

/**
 * Checks if any of a vehicle's multi-values (e.g. dealerships) match selected filter values.
 */
export const multiValueMatchesSelected = (
  vehicleValues: string[],
  selectedValues: string[]
): boolean => {
  if (!selectedValues || selectedValues.length === 0) return true;
  if (!vehicleValues || vehicleValues.length === 0) return false;

  const normVehicleValues = vehicleValues.map(v => normalizeFilterText(v)).filter(Boolean);
  const normSelectedValues = selectedValues.map(s => normalizeFilterText(s)).filter(Boolean);

  return normSelectedValues.some(selectedNorm => normVehicleValues.includes(selectedNorm));
};

/**
 * Extracts all relevant dealership/concessionaire identifiers for a given vehicle,
 * normalized so that case differences like "TOYOTA BURGOS" and "Toyota Burgos" match identically.
 */
export const getVehicleConcesionarios = (a: any): string[] => {
  if (!a) return [];
  const result = new Set<string>();

  // 1. Primary effective dealership (priority cascade: concesionario -> ubicacion -> location -> store -> delegacion -> obs)
  const effective = getEffectiveConcesionario(a);
  if (effective) {
    result.add(effective);
  }

  // 2. Ayvens / ALD detection: controlado por esCocheAyvens (sociedad = 'Ayvens', con respaldo legacy ALD)
  if (esCocheAyvens(a)) {
    result.add('AYVENS');
  }

  return Array.from(result).filter(Boolean);
};

/**
 * Extracts the brand of a vehicle safely from car_features, brand, or brand_model
 */
export const getVehicleBrand = (a: any): string => {
  if (!a) return '';
  if (typeof a.car_features?.brand === 'string' && a.car_features.brand.trim()) {
    return a.car_features.brand.trim();
  }
  if (typeof a.brand === 'string' && a.brand.trim()) {
    return a.brand.trim();
  }
  if (typeof a.brand_model === 'string' && a.brand_model.trim()) {
    const parts = a.brand_model.trim().split(/\s+/);
    return parts[0] || '';
  }
  return '';
};

/**
 * Extracts the model of a vehicle safely from car_features, model, or brand_model
 */
export const getVehicleModel = (a: any): string => {
  if (!a) return '';
  if (typeof a.car_features?.model === 'string' && a.car_features.model.trim()) {
    return a.car_features.model.trim();
  }
  if (typeof a.model === 'string' && a.model.trim()) {
    return a.model.trim();
  }
  if (typeof a.brand_model === 'string' && a.brand_model.trim()) {
    const parts = a.brand_model.trim().split(/\s+/);
    return parts.slice(1).join(' ') || '';
  }
  return '';
};

/**
 * Normalizes brand names to standard casing (Title Case, handling acronyms like BMW, MG, BYD, etc.)
 */
export const normalizeBrandName = (brand: string | null | undefined): string => {
  if (!brand || typeof brand !== 'string') return '';
  const clean = brand.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower === 'bmw') return 'BMW';
  if (lower === 'mg') return 'MG';
  if (lower === 'byd') return 'BYD';
  if (lower === 'ds') return 'DS';
  if (lower === 'alfa romeo') return 'Alfa Romeo';
  if (lower === 'land rover') return 'Land Rover';
  if (lower === 'mercedes-benz' || lower === 'mercedes benz') return 'Mercedes-Benz';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
};

export interface EstadoVentaDisplay {
  label: string;
  className: string;
  raw: string;
}

/**
 * Resolves the display label and styling classes for vehicle sale state (estado_venta):
 * - 'Reservado' -> Red (rojo)
 * - 'En venta' (including legacy/anomalous 'Visible') -> Green (verde)
 * - 'Pendiente' -> Black (negro)
 * - 'Vendido' -> Indigo/Blue
 */
export const getEstadoVentaDisplay = (estado?: string | null, status?: string | null): EstadoVentaDisplay => {
  const raw = (estado || (status === 'vendido' ? 'Vendido' : status === 'comprado' ? 'En venta' : 'Pendiente')).trim();
  const lower = raw.toLowerCase();

  if (lower === 'reservado') {
    return {
      label: 'Reservado',
      className: 'text-red-600 font-bold',
      raw
    };
  }
  if (lower === 'en venta' || lower === 'en_venta' || lower === 'visible') {
    return {
      label: 'En venta',
      className: 'text-emerald-600 font-bold',
      raw
    };
  }
  if (lower === 'pendiente') {
    return {
      label: 'Pendiente',
      className: 'text-black font-bold',
      raw
    };
  }
  if (lower === 'vendido') {
    return {
      label: 'Vendido',
      className: 'text-indigo-600 font-bold',
      raw
    };
  }

  return {
    label: raw || '—',
    className: 'text-gray-900 font-bold',
    raw
  };
};

// Coche de Ayvens/ALD: se controla por sociedad = "Ayvens".
// Si el coche tiene otra sociedad (ej. GrupoBafer, Hispanesa, MotorBafer), es un coche propio
// de Bafer aunque su origen/cliente/observaciones mencionen Ayvens (ej. coche comprado a Ayvens).
// Si no tiene sociedad asignada aún (registros legacy del feed ALD antes de resincronizar),
// cae al respaldo por car_type === 'ALD', Sistema ALD o concesionario efectivo empezando por "ayvens".
export const esCocheAyvens = (a: any): boolean => {
  if (!a) return false;
  const socNorm = normalizeFilterText(a.sociedad);
  if (socNorm) {
    return socNorm === 'ayvens' || socNorm.startsWith('ayvens ') || socNorm === 'ald';
  }
  if (a.car_type === 'ALD' || a.username === 'Sistema ALD' || a.user_name === 'Sistema ALD') {
    return true;
  }
  return normalizeFilterText(getEffectiveConcesionario(a)).startsWith('ayvens');
};

/**
 * Extracts the trim/version of a vehicle safely from trim_level or car_features.
 */
export const getVehicleVersion = (a: any): string => {
  if (!a) return '';
  const candidates = [
    a.trim_level,
    a.car_features?.version,
    a.car_features?.trim_level,
    a.version,
  ];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim().replace(/\s+/g, ' ');
    }
  }
  return '';
};

/**
 * Strips leading tokens from a vehicle version string that already repeat the
 * brand, model, or trailing tokens of `baseTitle` (e.g. "TOYOTA YARIS" +
 * "YARIS 120H ACTIVE PLUS" -> "120H ACTIVE PLUS", "TOYOTA C-HR" + "C-HR 125H ADVANCE"
 * -> "125H ADVANCE", "VOLVO XC 40" + "XC40 D3 INSCRIPTION" -> "D3 INSCRIPTION").
 * Only removes whole-token boundaries (never mid-word like "420" from "420D").
 */
const stripRedundantVersionPrefix = (baseTitle: string, version: string, a: any): string => {
  const compactAlnum = (val: string): string =>
    normalizeFilterText(val).replace(/[^a-z0-9]/g, '');

  const baseTokens = baseTitle.split(/\s+/).filter(Boolean);
  const candidateCompacts = new Set<string>();

  const addCandidate = (raw: string | undefined | null) => {
    if (!raw) return;
    const compact = compactAlnum(raw);
    if (compact.length >= 2) {
      candidateCompacts.add(compact);
    }
  };

  // All suffixes of baseTitle (brand+model, model, trailing multi-word or single token)
  for (let i = 0; i < baseTokens.length; i++) {
    addCandidate(baseTokens.slice(i).join(' '));
  }
  // Brand alone (first token) and explicit brand/model metadata if available
  if (baseTokens.length > 0) {
    addCandidate(baseTokens[0]);
  }
  const explicitBrand = getVehicleBrand(a);
  const explicitModel = getVehicleModel(a);
  addCandidate(explicitBrand);
  addCandidate(explicitModel);
  if (explicitBrand && explicitModel) {
    addCandidate(`${explicitBrand} ${explicitModel}`);
  }

  let remaining = version.trim().replace(/\s+/g, ' ');

  for (let pass = 0; pass < 4 && remaining; pass++) {
    const tokens = remaining.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) break;

    let strippedCount = 0;
    const maxPrefixTokens = Math.min(tokens.length, 4);
    for (let k = maxPrefixTokens; k >= 1; k--) {
      const prefixCompact = compactAlnum(tokens.slice(0, k).join(' '));
      if (prefixCompact.length >= 2 && candidateCompacts.has(prefixCompact)) {
        strippedCount = k;
        break;
      }
    }

    if (strippedCount === 0) break;
    remaining = tokens
      .slice(strippedCount)
      .join(' ')
      .replace(/^[\s\-–—:/|,]+/, '')
      .trim();
  }

  return remaining;
};

/**
 * Formats the main title of a vehicle card: "{brand_model} - {versión}"
 * avoiding duplicate brand/model/version prefixes or suffixes.
 */
export const formatStockCardTitle = (a: any): string => {
  if (!a) return '';
  const baseTitle = (
    (typeof a.brand_model === 'string' && a.brand_model.trim()) ||
    [getVehicleBrand(a), getVehicleModel(a)].filter(Boolean).join(' ')
  ).trim().replace(/\s+/g, ' ');
  const version = getVehicleVersion(a);
  if (!version) return baseTitle;
  if (!baseTitle) return version;
  if (includesNormalized(baseTitle, version)) return baseTitle;

  const cleanedVersion = stripRedundantVersionPrefix(baseTitle, version, a);
  if (!cleanedVersion || includesNormalized(baseTitle, cleanedVersion)) {
    return baseTitle;
  }
  return `${baseTitle} - ${cleanedVersion}`;
};

/**
 * Extracts a 4-digit registration/manufacture year (e.g. 2023) from reg_date or year.
 */
export const getVehicleYear = (a: any): number | null => {
  if (!a) return null;
  const parseYearVal = (raw: unknown): number | null => {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const y = Math.trunc(raw);
      return y >= 1950 && y <= 2100 ? y : null;
    }
    if (typeof raw === 'string' && raw.trim()) {
      const s = raw.trim();
      // Match YYYY-MM-DD or standalone YYYY
      const isoMatch = s.match(/\b((?:19|20)\d{2})\b/);
      if (isoMatch) {
        const y = Number.parseInt(isoMatch[1], 10);
        if (y >= 1950 && y <= 2100) return y;
      }
      const d = new Date(s);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        if (y >= 1950 && y <= 2100) return y;
      }
    }
    return null;
  };
  return parseYearVal(a.reg_date) ?? parseYearVal(a.year);
};

/**
 * Extracts numeric mileage (km) if present and valid.
 */
export const getVehicleKm = (a: any): number | null => {
  if (!a || a.km === null || a.km === undefined || a.km === '') return null;
  const parsed = typeof a.km === 'number'
    ? a.km
    : Number(String(a.km).replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

/**
 * Extracts effective Stock selling price (PVP Contado / sale_price / car_features.price).
 */
export const getVehicleStockPrice = (a: any): number | null => {
  if (!a) return null;
  const candidates = [
    a.status === 'vendido' ? a.sale_price : undefined,
    a.pvp_contado,
    a.car_features?.price,
    a.sale_price,
  ];
  for (const raw of candidates) {
    if (raw === null || raw === undefined || raw === '') continue;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
};

/**
 * Extracts the exterior color of a vehicle safely from color or car_features.color.
 */
export const getVehicleColor = (a: any): string => {
  if (!a) return '';
  const raw = a.color || a.car_features?.color || '';
  return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
};
