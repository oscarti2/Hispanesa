import type { Appraisal } from '../types';

export type JatoCatalog = 'discover1' | 'discover1i';

export interface JatoMakeItem {
  make: string;
  name: string;
}

export interface JatoModelItem {
  model: string;
  name: string;
}

export interface JatoEngineItem {
  fuel: string;
  name: string;
}

export interface JatoGearBoxItem {
  gear_box_value: string;
  gear_box_name: string;
}

export interface JatoBodyTypeItem {
  body_type_value: string;
  body_type_name: string;
}

export interface JatoVersionItem {
  vehicle_id: string;
  make: string;
  model: string;
  model_year?: number | null;
  number_of_doors?: number | null;
  version_name: string;
  version_name_local?: string | null;
  from_date?: string | null;
  to_date?: string | null;
  suggested_retail_price?: number | null;
  currency_value?: string | null;
}

export interface JatoSpecStandardCategory {
  category: string;
  items: string[];
}

export interface JatoSpecOptionItem {
  option: string;
  option_id: string;
  retail_price?: number | null;
  base_price?: number | null;
  currency?: string | null;
}

export interface JatoSpecOptionCategory {
  category: string;
  items: JatoSpecOptionItem[];
}

export interface JatoSpecsData {
  standard: JatoSpecStandardCategory[];
  options: JatoSpecOptionCategory[];
  updated_at?: string;
}

export interface JatoEnrichmentData {
  vehicle_id: string;
  catalog: JatoCatalog;
  enriched_at: string;
  match_method?: 'manual' | 'auto' | 'backfill';
  match_confidence?: number;
  make?: string | null;
  make_name?: string | null;
  model?: string | null;
  model_name?: string | null;
  brand_local?: string | null;
  model_local?: string | null;
  version_name?: string | null;
  version_name_local?: string | null;
  model_year?: number | null;
  model_from_date?: string | null;
  model_to_date?: string | null;
  body_type?: string | null;
  body_type_value?: string | null;
  engine_type?: string | null;
  engine_type_value?: string | null;
  hybrid_type?: string | null;
  fuel?: string | null;
  fuel_type?: string | null;
  fuel_type_value?: string | null;
  second_fuel_type?: string | null;
  second_fuel_type_value?: string | null;
  gearbox_type?: string | null;
  gearbox_type_value?: string | null;
  gear_description?: string | null;
  gear_description_value?: string | null;
  gearbox_setup?: unknown;
  max_power_kw?: number | null;
  max_power_hp?: number | null;
  fiscal_hp?: number | string | null;
  cylinders?: number | null;
  number_of_doors?: number | null;
  cc?: number | null;
  litres?: number | string | null;
  seating_capacity?: number | null;
  gear_count?: number | string | null;
  currency?: string | null;
  currency_value?: string | null;
  retail_price?: number | null;
  upholstery?: string | null;
  consumption_combi?: number | string | null;
  consumption_urban?: number | string | null;
  consumption_road?: number | string | null;
  emissions?: number | string | null;
  eco_sticker?: string | null;
  tare?: number | null;
  gross_weight?: number | null;
  kerb_weight?: number | null;
  emissions_standard?: string | null;
  acceleration?: number | string | null;
  max_speed?: number | null;
  height?: number | null;
  width?: number | null;
  length?: number | null;
  volume?: number | null;
  fuel_deposit_capacity?: number | null;
  max_batery?: number | string | null;
  comb_km?: number | string | null;
  num_motors?: number | string | null;
  charge_duration?: number | string | null;
  charge_max?: number | string | null;
  battery_warranty_duration?: number | string | null;
  battery_warranty_distance?: number | string | null;
  charge_duration_ac?: number | string | null;
  charge_duration_dc?: number | string | null;
  socket_ac_available?: string | null;
  socket_dc_available?: string | null;
  socket_dc_2_location?: string | null;
  electric_consumption_wltp?: number | string | null;
  [key: string]: unknown;
}

export interface JatoAutoMatchInput {
  catalog?: JatoCatalog;
  brand?: string;
  model?: string;
  brand_model?: string;
  trim_level?: string;
  reg_date?: string;
  year?: number | string;
  fuel?: string;
  transmission?: string;
  carroceria?: string;
  cv?: number | string;
  doors?: number | string;
}

export interface JatoAutoMatchCandidate {
  catalog: JatoCatalog;
  vehicle_id: string;
  make: string;
  model: string;
  year: number;
  fuel: string;
  gear_box_value: string;
  gear_box_name: string;
  body_type_value: string;
  body_type_name: string;
  version_name: string;
  version_name_local?: string | null;
  from_date?: string | null;
  to_date?: string | null;
  number_of_doors?: number | null;
  suggested_retail_price?: number | null;
  currency_value?: string | null;
  score: number;
  reasons: string[];
}

export interface JatoAutoMatchResponse {
  catalog: JatoCatalog;
  resolved: {
    make?: string;
    model?: string;
    year?: number;
    engine?: string;
    gearBox?: string;
    bodyType?: string;
  };
  candidates: JatoAutoMatchCandidate[];
  bestMatch: JatoAutoMatchCandidate | null;
  diagnostics?: string[];
}

export interface JatoApplyOptions {
  overwriteExisting?: boolean;
  respectManualFields?: boolean;
  matchMethod?: 'manual' | 'auto' | 'backfill';
  matchConfidence?: number;
}

export function normalizeJatoLookupText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function normalizeJatoCompact(value: unknown): string {
  return normalizeJatoLookupText(value).replace(/\s+/g, '');
}

function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r/g, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const parsed = Number(String(value).replace(',', '.').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Sanitiza la respuesta de `/cars/{vehicleId}/carspecs`, limpiando `\r` y espacios
 * sobrantes detectados en las cadenas de serie de `inventario.pro`.
 */
export function sanitizeJatoSpecs(raw: unknown): JatoSpecsData {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawStandard = Array.isArray(input.standard) ? input.standard : [];
  const rawOptions = Array.isArray(input.options) ? input.options : [];

  const standard: JatoSpecStandardCategory[] = [];
  for (const entry of rawStandard) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const category = cleanText(obj.category);
    const items = Array.isArray(obj.items)
      ? obj.items.map(cleanText).filter(Boolean)
      : [];
    if (category && items.length > 0) {
      standard.push({ category, items });
    }
  }

  const options: JatoSpecOptionCategory[] = [];
  for (const entry of rawOptions) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const category = cleanText(obj.category);
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items: JatoSpecOptionItem[] = [];
    for (const rawOpt of rawItems) {
      if (!rawOpt || typeof rawOpt !== 'object') continue;
      const optObj = rawOpt as Record<string, unknown>;
      const option = cleanText(optObj.option);
      const optionId = cleanText(optObj.option_id || option);
      if (!option) continue;
      items.push({
        option,
        option_id: optionId,
        retail_price: toFiniteNumber(optObj.retail_price),
        base_price: toFiniteNumber(optObj.base_price),
        currency: cleanText(optObj.currency) || 'EUR',
      });
    }
    if (category && items.length > 0) {
      options.push({ category, items });
    }
  }

  return {
    standard,
    options,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Mapea el combustible/motor de JATO a los valores del catálogo de Bafer
 * (`DEFAULT_COMBUSTIBLES`: GASOLINA, DIÉSEL, HÍBRIDO, HÍBRIDO ENCHUFABLE, ELÉCTRICO, GLP / GNC).
 */
export function mapJatoFuelToBafer(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const fuel = normalizeJatoLookupText(data.fuel);
  const engineType = normalizeJatoLookupText(data.engine_type);
  const fuelType = normalizeJatoLookupText(data.fuel_type);
  const hybridType = normalizeJatoLookupText(data.hybrid_type);
  const combined = `${fuel} ${engineType} ${fuelType} ${hybridType}`;

  if (
    fuel === 'HYBRID PLUGIN' ||
    combined.includes('ENCHUFABLE') ||
    combined.includes('PHEV') ||
    combined.includes('PLUG IN')
  ) {
    return 'HÍBRIDO ENCHUFABLE';
  }
  if (
    fuel === 'ELECTRIC' ||
    combined.includes('ELECTRICO') ||
    combined.includes('BEV') ||
    engineType === 'ELECTRICO'
  ) {
    return 'ELÉCTRICO';
  }
  if (
    fuel === 'HYBRID' ||
    combined.includes('HIBRIDO') ||
    combined.includes('HEV') ||
    combined.includes('MHEV') ||
    combined.includes('MICROHIBRIDO')
  ) {
    return 'HÍBRIDO';
  }
  if (
    fuel === 'GAS' ||
    combined.includes('GLP') ||
    combined.includes('GNC') ||
    combined.includes('GAS NATURAL') ||
    combined.includes('AUTOGAS')
  ) {
    return 'GLP / GNC';
  }
  if (fuel === 'DIESEL' || combined.includes('DIESEL') || combined.includes('GASOIL')) {
    return 'DIÉSEL';
  }
  if (
    fuel === 'GASOLINE' ||
    fuel === 'PETROL' ||
    combined.includes('GASOLINA') ||
    combined.includes('SIN PLOMO') ||
    combined.includes('COMBUSTION')
  ) {
    return 'GASOLINA';
  }
  return '';
}

/**
 * Convierte un combustible de Bafer en la familia de `fuel` que usa Discover1/Discover1i.
 */
export function mapBaferFuelToJatoEngineKeys(baferFuel: unknown): string[] {
  const f = normalizeJatoLookupText(baferFuel);
  if (!f) return [];
  if (f.includes('ENCHUFABLE') || f.includes('PHEV') || f.includes('PLUG')) {
    return ['hybrid_plugin', 'hybrid'];
  }
  if (f.includes('ELECTRIC')) return ['electric'];
  if (f.includes('HIBRID') || f.includes('HEV') || f.includes('MHEV')) {
    return ['hybrid', 'hybrid_plugin', 'gasoline'];
  }
  if (f.includes('DIESEL') || f.includes('GASOIL')) return ['diesel'];
  if (f.includes('GLP') || f.includes('GNC') || f.includes('GAS NATURAL')) return ['gas', 'gasoline'];
  if (f.includes('GASOLINA') || f.includes('SIN PLOMO') || f.includes('PETROL')) {
    return ['gasoline', 'petrol', 'hybrid'];
  }
  return [];
}

export function mapJatoTransmissionToBafer(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const gbType = normalizeJatoLookupText(data.gearbox_type);
  const gbVal = normalizeJatoLookupText(data.gearbox_type_value);
  const desc = normalizeJatoLookupText(data.gear_description);
  const combined = `${gbType} ${gbVal} ${desc}`;

  if (
    gbVal === 'A' ||
    combined.includes('AUTOMAT') ||
    combined.includes('CVT') ||
    combined.includes('VARIACION CONTINUA') ||
    combined.includes('DOBLE EMBRAGUE') ||
    combined.includes('SECUENCIAL')
  ) {
    return 'AUTOMÁTICO';
  }
  if (gbVal === 'M' || combined.includes('MANUAL')) {
    return 'MANUAL';
  }
  return '';
}

export function mapBaferTransmissionToJatoKey(transmission: unknown): 'A' | 'M' | null {
  const t = normalizeJatoLookupText(transmission);
  if (!t) return null;
  if (t.includes('AUTO') || t.includes('CVT') || t.includes('DSG') || t.includes('EDC') || t.includes('EAT')) {
    return 'A';
  }
  if (t.includes('MAN')) return 'M';
  return null;
}

export function mapJatoBodyTypeToBafer(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const bt = normalizeJatoLookupText(data.body_type);
  const btVal = normalizeJatoLookupText(data.body_type_value);

  if (bt.includes('TODOTERRENO') || btVal === 'OD') return 'TODOTERRENO';
  if (bt.includes('SUV')) return 'SUV';
  if (bt.includes('PICK')) return 'PICKUP';
  if (bt.includes('FURGON') || bt.includes('COMBI') || bt.includes('PANEL') || btVal === 'FW' || btVal === 'VA') {
    return 'FURGONETA';
  }
  if (bt.includes('CHASIS') || bt.includes('CAMION') || bt.includes('INDUSTRIAL')) return 'INDUSTRIAL';
  if (bt.includes('MONOVOLUMEN') || btVal === 'MM' || btVal === 'MP') return 'MONOVOLUMEN';
  if (bt.includes('FAMILIAR') || bt.includes('STATION') || bt.includes('TOURING') || btVal === 'ES') {
    return 'FAMILIAR';
  }
  if (bt.includes('CABRIO') || bt.includes('DESCAPOTABLE') || bt.includes('ROADSTER') || btVal === 'CA' || btVal === 'RO') {
    return 'CABRIO';
  }
  if (bt.includes('COUPE') || btVal === 'CO') return 'COUPÉ';
  if (bt.includes('BERLINA CON PORTON') || bt.includes('HATCHBACK') || btVal === 'HA') return 'COMPACTO';
  if (bt.includes('BERLINA') || bt.includes('SEDAN') || btVal === 'SA') return 'BERLINA';
  return bt ? bt : '';
}

export function inferJatoEcoSticker(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const raw = normalizeJatoLookupText(data.eco_sticker);
  if (raw === '0' || raw === 'CERO' || raw === '0 EMISIONES') return '0';
  if (raw === 'ECO') return 'ECO';
  if (raw === 'C') return 'C';
  if (raw === 'B') return 'B';

  // Fallback determinista cuando JATO devuelve eco_sticker = null (p. ej. coches 2015-2017)
  const fuelBafer = mapJatoFuelToBafer(data);
  const euro = normalizeJatoLookupText(data.emissions_standard);
  const electricRange = toFiniteNumber(data.comb_km);

  if (fuelBafer === 'ELÉCTRICO') return '0';
  if (fuelBafer === 'HÍBRIDO ENCHUFABLE') {
    return electricRange !== null && electricRange >= 40 ? '0' : 'ECO';
  }
  if (fuelBafer === 'HÍBRIDO' || fuelBafer === 'GLP / GNC') return 'ECO';
  if (fuelBafer === 'GASOLINA') {
    if (euro.includes('EU6') || euro.includes('EU5') || euro.includes('EU4')) return 'C';
    if (euro.includes('EU3')) return 'B';
  }
  if (fuelBafer === 'DIÉSEL') {
    if (euro.includes('EU6')) return 'C';
    if (euro.includes('EU5') || euro.includes('EU4')) return 'B';
  }
  return '';
}

export function buildJatoMotorLabel(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const fuelBafer = mapJatoFuelToBafer(data);
  if (fuelBafer === 'ELÉCTRICO') {
    const kw = toFiniteNumber(data.max_power_kw);
    return kw ? `ELÉCTRICO ${Math.round(kw)} KW` : 'ELÉCTRICO';
  }
  const cc = toFiniteNumber(data.cc);
  const litresRaw = toFiniteNumber(data.litres);
  let displacement = '';
  if (litresRaw !== null && litresRaw > 0) {
    displacement = litresRaw.toFixed(1);
  } else if (cc !== null && cc >= 500) {
    displacement = (cc / 1000).toFixed(1);
  }

  let suffix = '';
  if (fuelBafer === 'HÍBRIDO ENCHUFABLE') suffix = 'PHEV';
  else if (fuelBafer === 'HÍBRIDO') suffix = 'HEV';
  else if (fuelBafer === 'DIÉSEL') suffix = 'D';
  else if (fuelBafer === 'GLP / GNC') suffix = 'GLP';

  return [displacement, suffix].filter(Boolean).join(' ').trim();
}

export function extractJatoGears(data: Partial<JatoEnrichmentData> | null | undefined): string {
  if (!data) return '';
  const raw = cleanText(data.gear_count);
  if (!raw) return '';
  const numeric = raw.match(/\d+/);
  if (numeric) return numeric[0];
  if (normalizeJatoLookupText(raw).includes('VARIABLE')) return 'CVT';
  return '';
}

export function detectJatoIs4x4(
  data: Partial<JatoEnrichmentData> | null | undefined,
  specs?: JatoSpecsData | null
): boolean {
  const versionText = normalizeJatoLookupText(
    `${data?.version_name || ''} ${data?.version_name_local || ''}`
  );
  if (/\b(4X4|AWD|4WD|AWD I|4MATIC|QUATTRO|XDRIVE|ALLGRIP|4MOTION|E FOUR)\b/.test(versionText)) {
    return true;
  }
  if (specs?.standard) {
    for (const cat of specs.standard) {
      for (const item of cat.items) {
        const norm = normalizeJatoLookupText(item);
        if (
          norm.includes('TRACCION 4X4') ||
          norm.includes('TRACCION INTEGRAL') ||
          norm.includes('TRACCION A LAS CUATRO RUEDAS') ||
          norm.includes('4X4 PERMANENTE')
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function hasJatoElectricData(data: Partial<JatoEnrichmentData> | null | undefined): boolean {
  if (!data) return false;
  const keys: Array<keyof JatoEnrichmentData> = [
    'max_batery',
    'comb_km',
    'electric_consumption_wltp',
    'charge_duration',
    'charge_duration_ac',
    'charge_duration_dc',
    'charge_max',
    'socket_ac_available',
    'socket_dc_available',
    'battery_warranty_duration',
    'battery_warranty_distance',
  ];
  return keys.some((k) => {
    const v = data[k];
    return v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '0';
  });
}

export function isVehicleEligibleForJato(record: Partial<Appraisal> | null | undefined): boolean {
  if (!record) return false;
  const carType = String(record.car_type || '').toUpperCase();
  if (carType === 'ALD' || carType === 'RENTING') return false;
  const supplier = String(record.car_features?.supplier || '').toLowerCase();
  if (supplier.includes('ald') || supplier.includes('ayvens')) return false;
  const source = String(record.source || '').toLowerCase();
  if (source === 'renting_gmail' || source === 'ald_feed') return false;
  return true;
}

function isEmptyValue(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (typeof val === 'string') return val.trim() === '' || val.trim() === '-';
  return false;
}

/**
 * Construye el parche de actualización para una Tasación o Vehículo a partir de
 * la respuesta de JATO (`/data` + `/carspecs`), respetando siempre los datos comerciales
 * (precio venta, km, color, matrícula, ubicación...) y opcionalmente campos ya rellenados
 * o modificados manualmente.
 */
export function buildAppraisalPatchFromJato(
  current: Partial<Appraisal> | null | undefined,
  jatoData: JatoEnrichmentData,
  jatoSpecs?: JatoSpecsData | null,
  options: JatoApplyOptions = {}
): Partial<Appraisal> {
  const {
    overwriteExisting = true,
    respectManualFields = false,
    matchMethod = jatoData.match_method || 'manual',
    matchConfidence = jatoData.match_confidence,
  } = options;

  const manualSet = new Set<string>(
    respectManualFields && Array.isArray(current?.manually_modified_fields)
      ? current.manually_modified_fields
      : []
  );

  const canWrite = (fieldKey: string, currentVal: unknown): boolean => {
    if (manualSet.has(fieldKey)) return false;
    if (overwriteExisting) return true;
    return isEmptyValue(currentVal);
  };

  const make = cleanText(jatoData.make || jatoData.make_name || jatoData.brand_local).toLocaleUpperCase('es-ES');
  const model = cleanText(jatoData.model_local || jatoData.model || jatoData.model_name).toLocaleUpperCase('es-ES');
  const brandModel = [make, model].filter(Boolean).join(' ').trim();
  const trimLevel = cleanText(jatoData.version_name_local || jatoData.version_name).toLocaleUpperCase('es-ES');
  const fuel = mapJatoFuelToBafer(jatoData);
  const transmission = mapJatoTransmissionToBafer(jatoData);
  const gears = extractJatoGears(jatoData);
  const cv = toFiniteNumber(jatoData.max_power_hp);
  const cc = toFiniteNumber(jatoData.cc);
  const motor = buildJatoMotorLabel(jatoData).toLocaleUpperCase('es-ES');
  const doors = toFiniteNumber(jatoData.number_of_doors);
  const seats = toFiniteNumber(jatoData.seating_capacity);
  const carroceria = mapJatoBodyTypeToBafer(jatoData);
  const interior = cleanText(jatoData.upholstery).toLocaleUpperCase('es-ES');
  const etiqueta = inferJatoEcoSticker(jatoData);
  const is4x4 = detectJatoIs4x4(jatoData, jatoSpecs);

  const enrichedPayload: JatoEnrichmentData = {
    ...jatoData,
    enriched_at: jatoData.enriched_at || new Date().toISOString(),
    match_method: matchMethod,
    ...(matchConfidence !== undefined ? { match_confidence: matchConfidence } : {}),
  };

  const existingCf = (current?.car_features && typeof current.car_features === 'object'
    ? { ...current.car_features }
    : {}) as Record<string, unknown>;

  const patch: Partial<Appraisal> = {
    jato_id: jatoData.vehicle_id,
    jato_data: enrichedPayload,
  };

  if (jatoSpecs) {
    patch.jato_specs = jatoSpecs;
  }

  existingCf.jato_id = jatoData.vehicle_id;

  if (brandModel && canWrite('brand_model', current?.brand_model)) {
    patch.brand_model = brandModel;
  }
  if (make && canWrite('brand_model', existingCf.brand)) {
    existingCf.brand = make;
  }
  if (model && canWrite('brand_model', existingCf.model)) {
    existingCf.model = model;
  }
  if (trimLevel && canWrite('trim_level', current?.trim_level)) {
    patch.trim_level = trimLevel;
    existingCf.version = trimLevel;
  }
  if (fuel && canWrite('fuel', current?.fuel)) {
    patch.fuel = fuel;
    existingCf.fuel = fuel;
  }
  if (transmission && canWrite('transmission', current?.transmission)) {
    patch.transmission = transmission;
    existingCf.transmission = transmission;
  }
  if (gears && canWrite('gears', current?.gears)) {
    patch.gears = gears;
    existingCf.gears = gears;
    existingCf.gearbox = gears;
  }
  if (cv !== null && cv > 0 && canWrite('cv', current?.cv)) {
    patch.cv = String(Math.round(cv));
    existingCf.cv = String(Math.round(cv));
    existingCf.power = String(Math.round(cv));
  }
  if (cc !== null && cc > 0 && canWrite('engine_cc', current?.engine_cc)) {
    patch.engine_cc = String(Math.round(cc));
    existingCf.cc = String(Math.round(cc));
    existingCf.engine_size = String(Math.round(cc));
  }
  if (motor && canWrite('motor', current?.motor)) {
    patch.motor = motor;
    existingCf.motor = motor;
  }
  if (doors !== null && doors > 0 && canWrite('doors', current?.doors)) {
    patch.doors = String(Math.round(doors));
    existingCf.doors = String(Math.round(doors));
  }
  if (seats !== null && seats > 0 && canWrite('seats', current?.seats)) {
    patch.seats = String(Math.round(seats));
    existingCf.seats = String(Math.round(seats));
  }
  if (carroceria && canWrite('carroceria', current?.carroceria)) {
    patch.carroceria = carroceria;
    existingCf.bodytype = carroceria;
  }
  if (interior && canWrite('interior', current?.interior)) {
    patch.interior = interior;
    existingCf.interior_material = interior;
  }
  if (etiqueta && canWrite('etiqueta', current?.etiqueta || existingCf.environmental_badge)) {
    patch.etiqueta = etiqueta;
    existingCf.environmental_badge = etiqueta;
  }
  if (is4x4 && canWrite('car_features', existingCf.is_4x4)) {
    existingCf.is_4x4 = true;
  }

  patch.car_features = existingCf;
  return patch;
}

function parseIsoDateMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // Soporta YYYY-MM-DD, YYYY-MM y DD/MM/YYYY
  const dmy = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmy) {
    const ms = Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return Number.isFinite(ms) ? ms : null;
  }
  const ym = s.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const ms = Date.UTC(Number(ym[1]), Number(ym[2]) - 1, 15);
    return Number.isFinite(ms) ? ms : null;
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function extractVehicleYear(regDate?: string | null, explicitYear?: number | string | null): number | null {
  if (explicitYear !== undefined && explicitYear !== null && explicitYear !== '') {
    const y = Number(String(explicitYear).replace(/[^0-9]/g, ''));
    if (y >= 1980 && y <= 2035) return y;
  }
  if (regDate) {
    const match = String(regDate).match(/(19|20)\d{2}/);
    if (match) {
      const y = Number(match[0]);
      if (y >= 1980 && y <= 2035) return y;
    }
  }
  return null;
}

/**
 * Puntúa (0–100) una versión de JATO contra los datos existentes del vehículo.
 */
export function scoreJatoVersionCandidate(
  input: JatoAutoMatchInput,
  version: JatoVersionItem
): { score: number; reasons: string[] } {
  let score = 40; // Base por coincidencia de marca+modelo+año+motor+cambio
  const reasons: string[] = [];

  const versionLabel = normalizeJatoLookupText(`${version.version_name_local || ''} ${version.version_name || ''}`);
  const trimNorm = normalizeJatoLookupText(input.trim_level);
  const bmNorm = normalizeJatoLookupText(input.brand_model);

  // 1. Ventana comercial [from_date, to_date] frente a reg_date
  const regMs = parseIsoDateMs(input.reg_date);
  const fromMs = parseIsoDateMs(version.from_date);
  const toMs = parseIsoDateMs(version.to_date);
  const marginMs = 185 * 24 * 60 * 60 * 1000; // ±6 meses

  if (regMs !== null && fromMs !== null) {
    const effectiveTo = toMs ?? Date.now() + 365 * 24 * 60 * 60 * 1000;
    if (regMs >= fromMs && regMs <= effectiveTo) {
      score += 22;
      reasons.push('Fecha matriculación dentro de comercialización');
    } else if (regMs >= fromMs - marginMs && regMs <= effectiveTo + marginMs) {
      score += 10;
      reasons.push('Fecha matriculación próxima a comercialización');
    } else {
      score -= 15;
    }
  }

  // 2. Coincidencia de tokens de acabado (trim_level) o sufijo de brand_model
  const referenceText = trimNorm || bmNorm;
  if (referenceText) {
    const stopWords = new Set(['DE', 'LA', 'EL', 'CON', 'SIN', 'Y', 'CV', 'KW', 'PUERTAS', 'P']);
    const tokens = referenceText
      .split(' ')
      .filter((t) => t.length >= 2 && !stopWords.has(t));
    if (tokens.length > 0) {
      const matchedTokens = tokens.filter((t) => versionLabel.includes(t));
      const ratio = matchedTokens.length / tokens.length;
      if (ratio >= 0.8) {
        score += 28;
        reasons.push(`Acabado muy coincidente (${matchedTokens.join(', ')})`);
      } else if (ratio >= 0.5) {
        score += 18;
        reasons.push(`Acabado parcial (${matchedTokens.join(', ')})`);
      } else if (matchedTokens.length > 0) {
        score += 8;
        reasons.push(`Coincide ${matchedTokens.join(', ')}`);
      }
    }
  }

  // 3. Puertas
  const inputDoors = toFiniteNumber(input.doors);
  const versionDoors = toFiniteNumber(version.number_of_doors);
  if (inputDoors !== null && versionDoors !== null) {
    if (Math.round(inputDoors) === Math.round(versionDoors)) {
      score += 6;
      reasons.push(`${versionDoors} puertas`);
    } else {
      score -= 10;
    }
  }

  // 4. Potencia CV aproximada en el nombre de versión (p. ej. "180CV", "140H", "100")
  const inputCv = toFiniteNumber(input.cv);
  if (inputCv !== null && inputCv >= 40) {
    const cvStr = String(Math.round(inputCv));
    const reCv = new RegExp(`\\b${cvStr}(?:CV|HP|H)?\\b`);
    if (reCv.test(versionLabel)) {
      score += 8;
      reasons.push(`Potencia ${cvStr} CV en versión`);
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return { score: clamped, reasons };
}

/**
 * Genera un resumen comercial limpio en español listo para añadir al argumento de venta.
 */
export function formatJatoSummaryForArgument(
  data: Partial<JatoEnrichmentData> | null | undefined,
  specs?: JatoSpecsData | null,
  selectedOptionIds: string[] = []
): string {
  if (!data) return '';
  const lines: string[] = [];

  const title = cleanText(
    [data.brand_local || data.make, data.model_local || data.model, data.version_name_local || data.version_name]
      .filter(Boolean)
      .join(' ')
  );
  if (title) lines.push(`FICHA TÉCNICA OFICIAL (JATO): ${title}`);

  const specsLine: string[] = [];
  if (data.max_power_hp) specsLine.push(`${data.max_power_hp} CV`);
  const fuel = mapJatoFuelToBafer(data);
  if (fuel) specsLine.push(fuel);
  const tx = mapJatoTransmissionToBafer(data);
  if (tx) specsLine.push(`Cambio ${tx.toLowerCase()}`);
  const sticker = inferJatoEcoSticker(data);
  if (sticker) specsLine.push(`Etiqueta DGT ${sticker}`);
  if (specsLine.length > 0) lines.push(`• ${specsLine.join(' · ')}`);

  const perfLine: string[] = [];
  if (data.consumption_combi) perfLine.push(`Consumo combinado: ${data.consumption_combi} l/100km`);
  if (data.emissions) perfLine.push(`Emisiones: ${data.emissions} g CO₂/km`);
  if (data.volume) perfLine.push(`Maletero: ${data.volume} L`);
  if (data.comb_km) perfLine.push(`Autonomía eléctrica: ${data.comb_km} km`);
  if (perfLine.length > 0) lines.push(`• ${perfLine.join(' · ')}`);

  // Extras seleccionados en esta unidad
  if (selectedOptionIds.length > 0 && specs?.options?.length) {
    const selectedSet = new Set(selectedOptionIds);
    const chosen: string[] = [];
    for (const cat of specs.options) {
      for (const opt of cat.items) {
        if (selectedSet.has(opt.option_id)) {
          chosen.push(opt.option);
        }
      }
    }
    if (chosen.length > 0) {
      lines.push(`• Extras opcionales incluidos: ${chosen.join(', ')}`);
    }
  }

  // Equipamiento destacado de serie (hasta 6 categorías clave)
  if (specs?.standard?.length) {
    const priorityHints = ['SEGURIDAD', 'CONFORT', 'AUDIO', 'MULTIMEDIA', 'CONDUCCION', 'EXTERIOR', 'CLIMATIZ', 'LUCES'];
    const highlights: string[] = [];
    for (const cat of specs.standard) {
      const catNorm = normalizeJatoLookupText(cat.category);
      if (priorityHints.some((h) => catNorm.includes(h)) && cat.items[0]) {
        highlights.push(cat.items[0]);
      }
      if (highlights.length >= 6) break;
    }
    if (highlights.length > 0) {
      lines.push('• Equipamiento destacado de serie:');
      for (const h of highlights) {
        lines.push(`  - ${h}`);
      }
    }
  }

  return lines.join('\n');
}
