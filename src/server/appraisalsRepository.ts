// Capa de acceso a datos de appraisals (piloto del rediseño).
// Las pantallas ya no leen Firestore directamente: piden los datos a la API
// del servidor, que usa este módulo. Cuando el modelo pase a PostgreSQL solo
// cambiará la implementación de AppraisalsSource, no las pantallas.
import { hasPermission } from '../lib/permissions';
import {
  isRentingRecord,
  isStockRecord,
  isCompraRecord,
  isOwnRecord,
  isTasacionRecord,
} from '../lib/vehicleTabs';
import {
  obtenerFotoPortada,
  tieneFotosExposicion,
} from '../lib/ordenFotos';
import {
  FilterOption,
  getVehicleBrand,
  getVehicleModel,
  getVehicleVersion,
  getVehicleColor,
  getVehicleYear,
  getVehicleKm,
  getVehicleStockPrice,
  getVehicleConcesionarios,
  esCocheAyvens,
  normalizeBrandName,
  concesionarioEnMayusculas,
  createUniqueNormalizedOptions,
  valueMatchesSelected,
  multiValueMatchesSelected,
  includesNormalized,
  matchesPlate,
} from '../utils/vehicleFilters';

export interface StoredDoc {
  id: string;
  data: () => any;
}

// Lo que el repositorio necesita de la base de datos. Hoy lo implementa
// Firestore (safeGetDocs en server.ts); mañana lo implementará PostgreSQL.
export interface AppraisalsSource {
  getAll: () => Promise<StoredDoc[]>;
  getByField: (field: string, value: string) => Promise<StoredDoc[]>;
}

export interface RequestingUser {
  uid: string;
  role: string | undefined;
}

export type AppraisalListTab = 'appraisals' | 'compras' | 'ald' | 'renting';

export interface AppraisalsPageQuery {
  tab?: AppraisalListTab;
  page?: number;
  pageSize?: number;
  incluirAyvens?: boolean;
  plate?: string;
  vin?: string;
  search?: string;
  brand?: string;
  model?: string;
  brands?: string[];
  excludeBrand?: boolean;
  models?: string[];
  excludeModel?: boolean;
  versions?: string[];
  excludeVersion?: boolean;
  colors?: string[];
  excludeColor?: boolean;
  kmMin?: number;
  kmMax?: number;
  priceMin?: number;
  priceMax?: number;
  yearMin?: number;
  yearMax?: number;
  sociedades?: string[];
  excludeSociedad?: boolean;
  concesionarios?: string[];
  excludeConcesionario?: boolean;
  portalStatuses?: string[];
  excludePortalStatus?: boolean;
  estadosCoche?: string[];
  excludeEstadoCoche?: boolean;
  estadosVenta?: string[];
  excludeEstadoVenta?: boolean;
  vendedores?: string[];
  excludeVendedor?: boolean;
  appraisers?: string[];
  excludeAppraiser?: boolean;
  statuses?: string[];
  excludeStatus?: boolean;
  filterYear?: string;
  filterMonth?: string;
}

export interface AppraisalsCounts {
  filteredTotal: number;
  monthFilteredTotal: number;
  cochesAyvensEnStock: number;
  tabs: {
    appraisals: number;
    compras: number;
    ald: number;
    renting: number;
    totalVisible: number;
  };
}

export interface AppraisalsFilterOptions {
  brands: FilterOption[];
  models: FilterOption[];
  versions?: FilterOption[];
  colors?: FilterOption[];
  concesionarios: FilterOption[];
  sociedades: FilterOption[];
  origenes: FilterOption[];
  estadosCoche: FilterOption[];
  portalStatuses: FilterOption[];
  estadosVenta: FilterOption[];
  vendedores: FilterOption[];
  appraisers: FilterOption[];
  statuses: FilterOption[];
}

export interface AppraisalsPageResponse<T = any> {
  appraisals: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: AppraisalsCounts;
  filterOptions: AppraisalsFilterOptions;
  paginated: true;
}

// Campos necesarios en el listado y contadores: evita transferir desde Firestore
// bloques pesados (vehicle_history, signatures, checklist, carfax_data, documents, etc.)
export const APPRAISAL_LIST_SELECT_FIELDS: string[] = [
  'entity_type',
  'vehicle_id',
  'source_appraisal_id',
  'plate',
  'vin',
  'brand_model',
  'brand',
  'model',
  'trim_level',
  'jato_id',
  'km',
  'fuel',
  'color',
  'year',
  'reg_date',
  'car_type',
  'source',
  'status',
  'bought',
  'vendido',
  'bought_date',
  'estado_venta',
  'portal_status',
  'estado_portales',
  'is_reserved',
  'delegacion',
  'ubicacion',
  'location',
  'concesionario',
  'coche_asignado_a',
  'sociedad',
  'origen',
  'estado_coche',
  'tipo_iva',
  'pvp_contado',
  'sale_price',
  'precio_financiado',
  'precio_compra_entrada',
  'fecha_entrada',
  'vn_delivery_date',
  'interested_in',
  'client_name',
  'userId',
  'user_id',
  'user_name',
  'username',
  'entry_user_name',
  'appraiser_id',
  'appraiser_name',
  'created_at',
  'updated_at',
  'verified',
  'verified_by',
  'recepcionado',
  'from_tasacion',
  'origin_tab',
  'tipo_tasacion',
  'valuation_data',
  'car_features',
  'observations',
  'photos',
  'exposition_photos',
  'maquetadas',
  'damage_photos',
];

// Convierte Timestamps de Firestore y fechas en texto ISO, en cualquier nivel
// del documento, para que viajen como JSON igual que los leía el navegador.
export function serializeFirestoreValue(value: any): any {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) return value.map(serializeFirestoreValue);
  if (typeof value === 'object') {
    const seconds = typeof value.seconds === 'number'
      ? value.seconds
      : (typeof value._seconds === 'number' ? value._seconds : null);
    if (seconds !== null) {
      const nanos = typeof value.nanoseconds === 'number'
        ? value.nanoseconds
        : (typeof value._nanoseconds === 'number' ? value._nanoseconds : 0);
      return new Date(seconds * 1000 + Math.floor(nanos / 1_000_000)).toISOString();
    }
    const out: Record<string, any> = {};
    for (const [key, v] of Object.entries(value)) out[key] = serializeFirestoreValue(v);
    return out;
  }
  return value;
}

const createdAtMs = (a: any): number => {
  const t = new Date(a?.created_at).getTime();
  return isNaN(t) ? 0 : t;
};

export function canUserAccessAppraisal(
  appraisal: any,
  user: RequestingUser,
  rolePermissions: Record<string, any> | null | undefined
): boolean {
  if (!appraisal) return false;
  const can = (key: 'view_all_appraisals' | 'view_ald' | 'view_compras' | 'view_renting') =>
    hasPermission(rolePermissions, user.role, key);

  if (can('view_all_appraisals')) return true;
  if (isOwnRecord(appraisal, user.uid)) return true;
  if (can('view_ald') && isStockRecord(appraisal)) return true;
  if (can('view_compras') && isCompraRecord(appraisal)) return true;
  if (can('view_renting') && isRentingRecord(appraisal)) return true;
  return false;
}

// Quién ve qué:
// - Con view_all_appraisals: todos los registros.
// - Sin él: los registros que ha creado (userId o user_id), más los de las pestañas
//   que su rol tenga activadas: Stock (view_ald), Compras (view_compras) y Renting (view_renting).
//   La pestaña Tasaciones del navegador sigue mostrándole solo los suyos.
export async function listAppraisalsForUser(
  user: RequestingUser,
  rolePermissions: Record<string, any> | null | undefined,
  source: AppraisalsSource
): Promise<any[]> {
  const can = (key: 'view_all_appraisals' | 'view_ald' | 'view_compras' | 'view_renting') =>
    hasPermission(rolePermissions, user.role, key);

  let docs: StoredDoc[];
  if (can('view_all_appraisals')) {
    docs = await source.getAll();
  } else if (can('view_ald') || can('view_compras') || can('view_renting')) {
    const all = await source.getAll();
    docs = all.filter(d => {
      const a = d.data() || {};
      return isOwnRecord(a, user.uid) ||
        (can('view_ald') && isStockRecord(a)) ||
        (can('view_compras') && isCompraRecord(a)) ||
        (can('view_renting') && isRentingRecord(a));
    });
  } else {
    const [byUserId, byUser_id] = await Promise.all([
      source.getByField('userId', user.uid),
      source.getByField('user_id', user.uid),
    ]);
    docs = [...byUserId, ...byUser_id];
  }

  const unique = new Map<string, any>();
  for (const d of docs) {
    const raw = d.data() || {};
    const colTag = (d as any)._collection || raw._collection || '';
    const mapKey = colTag ? `${colTag}:${d.id}` : d.id;
    const serialized = serializeFirestoreValue(raw);
    unique.set(mapKey, {
      id: d.id,
      ...(colTag ? { _collection: colTag } : {}),
      ...serialized,
    });
  }

  return Array.from(unique.values()).sort((a, b) => createdAtMs(b) - createdAtMs(a));
}

// Proyección ligera para tarjetas del listado: reduce cada registro de ~10-25 KB a ~0.7 KB
// enviando solo los campos de tarjeta/filtros y la única foto de portada resuelta.
export function buildAppraisalListSummary(a: any): Record<string, any> {
  const coverUrl = obtenerFotoPortada(a);
  const hasExpo = tieneFotosExposicion(a);

  const summary: Record<string, any> = {
    id: a.id,
    _isSummary: true,
    entity_type: a.entity_type,
    _collection: a._collection,
    vehicle_id: a.vehicle_id,
    source_appraisal_id: a.source_appraisal_id,
    plate: a.plate,
    vin: a.vin,
    brand_model: a.brand_model,
    brand: a.brand,
    model: a.model,
    trim_level: a.trim_level,
    km: a.km,
    fuel: a.fuel,
    color: a.color,
    year: a.year,
    reg_date: a.reg_date,
    car_type: a.car_type,
    source: a.source,
    status: a.status,
    bought: a.bought,
    vendido: a.vendido,
    bought_date: a.bought_date,
    estado_venta: a.estado_venta,
    portal_status: a.portal_status,
    estado_portales: a.estado_portales,
    is_reserved: a.is_reserved,
    delegacion: a.delegacion,
    ubicacion: a.ubicacion,
    location: a.location,
    concesionario: a.concesionario,
    coche_asignado_a: a.coche_asignado_a,
    sociedad: a.sociedad,
    origen: a.origen,
    estado_coche: a.estado_coche,
    tipo_iva: a.tipo_iva,
    pvp_contado: a.pvp_contado,
    sale_price: a.sale_price,
    precio_financiado: a.precio_financiado,
    precio_compra_entrada: a.precio_compra_entrada,
    fecha_entrada: a.fecha_entrada,
    vn_delivery_date: a.vn_delivery_date,
    interested_in: a.interested_in,
    client_name: a.client_name,
    userId: a.userId,
    user_id: a.user_id,
    user_name: a.user_name,
    username: a.username,
    entry_user_name: a.entry_user_name,
    appraiser_id: a.appraiser_id,
    appraiser_name: a.appraiser_name,
    created_at: a.created_at,
    updated_at: a.updated_at,
    verified: a.verified,
    verified_by: a.verified_by,
    recepcionado: a.recepcionado,
    from_tasacion: a.from_tasacion,
    origin_tab: a.origin_tab,
    tipo_tasacion: a.tipo_tasacion,
  };

  if (a.valuation_data && typeof a.valuation_data === 'object') {
    summary.valuation_data = {
      ...(a.valuation_data.finalOffer !== undefined ? { finalOffer: a.valuation_data.finalOffer } : {}),
      ...(typeof a.valuation_data.observations === 'string' && a.valuation_data.observations.length > 0
        ? { observations: a.valuation_data.observations.slice(0, 300) }
        : {}),
    };
  }

  if (a.car_features && typeof a.car_features === 'object') {
    summary.car_features = {
      ...(a.car_features.brand !== undefined ? { brand: a.car_features.brand } : {}),
      ...(a.car_features.model !== undefined ? { model: a.car_features.model } : {}),
      ...(a.car_features.version !== undefined ? { version: a.car_features.version } : {}),
      ...(a.car_features.trim_level !== undefined ? { trim_level: a.car_features.trim_level } : {}),
      ...(a.car_features.color !== undefined ? { color: a.car_features.color } : {}),
      ...(a.car_features.price !== undefined ? { price: a.car_features.price } : {}),
      ...(a.car_features.store !== undefined ? { store: a.car_features.store } : {}),
      ...(a.car_features.concesionario !== undefined ? { concesionario: a.car_features.concesionario } : {}),
      ...(a.car_features.supplier !== undefined ? { supplier: a.car_features.supplier } : {}),
    };
  }

  // Solo enviamos la foto de portada (1 entrada) manteniendo intacto tieneFotosExposicion() y obtenerFotoPortada()
  if (hasExpo) {
    summary.exposition_photos = coverUrl
      ? [{ label: 'PORTADA', url: coverUrl, isPortada: true }]
      : [{ label: 'EXPOSICION', url: '' }];
  } else if (coverUrl) {
    summary.photos = [{ label: 'PORTADA', url: coverUrl, isPortada: true }];
  }

  // Elimina claves undefined para mantener el JSON compacto
  for (const key of Object.keys(summary)) {
    if (summary[key] === undefined) delete summary[key];
  }

  return summary;
}

const parseListParam = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.flatMap(v => String(v).split(',')).map(s => s.trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    // Soporta tanto JSON array como lista separada por comas
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map(v => String(v).trim()).filter(Boolean);
        }
      } catch {
        // fallback a split por comas
      }
    }
    return trimmed.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
};

const parseBoolParam = (raw: unknown): boolean =>
  raw === true || raw === 'true' || raw === '1';

const parseOptionalNumberParam = (raw: unknown): number | undefined => {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

export function parseAppraisalsPageQuery(raw: Record<string, any>): AppraisalsPageQuery {
  const tabRaw = typeof raw.tab === 'string' ? raw.tab : 'appraisals';
  const tab: AppraisalListTab =
    tabRaw === 'compras' || tabRaw === 'ald' || tabRaw === 'renting' ? tabRaw : 'appraisals';

  const pageNum = Number.parseInt(String(raw.page ?? '1'), 10);
  const pageSizeNum = Number.parseInt(String(raw.pageSize ?? '10'), 10);

  return {
    tab,
    page: Number.isFinite(pageNum) && pageNum > 0 ? pageNum : 1,
    pageSize: Number.isFinite(pageSizeNum) && pageSizeNum > 0 ? Math.min(pageSizeNum, 100) : 10,
    incluirAyvens: parseBoolParam(raw.incluirAyvens),
    plate: typeof raw.plate === 'string' ? raw.plate : '',
    vin: typeof raw.vin === 'string' ? raw.vin : '',
    search: typeof raw.search === 'string' ? raw.search : '',
    brand: typeof raw.brand === 'string' ? raw.brand : '',
    model: typeof raw.model === 'string' ? raw.model : '',
    brands: parseListParam(raw.brands),
    excludeBrand: parseBoolParam(raw.excludeBrand),
    models: parseListParam(raw.models),
    excludeModel: parseBoolParam(raw.excludeModel),
    versions: parseListParam(raw.versions),
    excludeVersion: parseBoolParam(raw.excludeVersion),
    colors: parseListParam(raw.colors),
    excludeColor: parseBoolParam(raw.excludeColor),
    kmMin: parseOptionalNumberParam(raw.kmMin),
    kmMax: parseOptionalNumberParam(raw.kmMax),
    priceMin: parseOptionalNumberParam(raw.priceMin),
    priceMax: parseOptionalNumberParam(raw.priceMax),
    yearMin: parseOptionalNumberParam(raw.yearMin),
    yearMax: parseOptionalNumberParam(raw.yearMax),
    sociedades: parseListParam(raw.sociedades),
    excludeSociedad: parseBoolParam(raw.excludeSociedad),
    concesionarios: parseListParam(raw.concesionarios),
    excludeConcesionario: parseBoolParam(raw.excludeConcesionario),
    portalStatuses: parseListParam(raw.portalStatuses),
    excludePortalStatus: parseBoolParam(raw.excludePortalStatus),
    estadosCoche: parseListParam(raw.estadosCoche),
    excludeEstadoCoche: parseBoolParam(raw.excludeEstadoCoche),
    estadosVenta: parseListParam(raw.estadosVenta),
    excludeEstadoVenta: parseBoolParam(raw.excludeEstadoVenta),
    vendedores: parseListParam(raw.vendedores),
    excludeVendedor: parseBoolParam(raw.excludeVendedor),
    appraisers: parseListParam(raw.appraisers),
    excludeAppraiser: parseBoolParam(raw.excludeAppraiser),
    statuses: parseListParam(raw.statuses),
    excludeStatus: parseBoolParam(raw.excludeStatus),
    filterYear: typeof raw.filterYear === 'string' ? raw.filterYear : '',
    filterMonth: typeof raw.filterMonth === 'string' ? raw.filterMonth : '',
  };
}

function filterForTab(
  items: any[],
  tab: AppraisalListTab,
  canViewAllAppraisals: boolean,
  uid: string,
  incluirAyvens: boolean
): any[] {
  return items.filter(a => {
    const isRenting = isRentingRecord(a);
    const isAld = a.car_type === 'ALD';

    if (tab === 'renting') return isRenting;
    if (tab === 'ald') return isStockRecord(a) && (incluirAyvens || !esCocheAyvens(a));
    if (tab === 'compras') return isCompraRecord(a);
    // tab === 'appraisals'
    if (isRenting || isAld) return false;
    if (!canViewAllAppraisals && !isOwnRecord(a, uid)) return false;
    return isTasacionRecord(a);
  });
}

function buildFilterOptions(
  currentTabAppraisals: any[],
  selectedBrands: string[],
  excludeBrand: boolean,
  selectedModels: string[] = [],
  excludeModel = false
): AppraisalsFilterOptions {
  const brands = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => getVehicleBrand(a)).filter(Boolean),
    normalizeBrandName
  );

  const filteredByBrand = selectedBrands.length > 0
    ? currentTabAppraisals.filter(a => {
        const b = getVehicleBrand(a);
        const isMatch = valueMatchesSelected(b, selectedBrands) ||
          (a.brand_model ? selectedBrands.some(sel => includesNormalized(a.brand_model, sel)) : false);
        return excludeBrand ? !isMatch : isMatch;
      })
    : currentTabAppraisals;

  const models = createUniqueNormalizedOptions(
    filteredByBrand.map(a => getVehicleModel(a)).filter(Boolean)
  );

  const filteredByModel = selectedModels.length > 0
    ? filteredByBrand.filter(a => {
        const m = getVehicleModel(a);
        const isMatch = valueMatchesSelected(m, selectedModels) ||
          (a.brand_model ? selectedModels.some(sel => includesNormalized(a.brand_model, sel)) : false);
        return excludeModel ? !isMatch : isMatch;
      })
    : filteredByBrand;

  const versions = createUniqueNormalizedOptions(
    filteredByModel.map(a => getVehicleVersion(a)).filter(Boolean)
  );

  const colors = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => getVehicleColor(a)).filter(Boolean)
  );

  const rawStores: string[] = [];
  currentTabAppraisals.forEach(a => {
    getVehicleConcesionarios(a).forEach(c => {
      if (c) rawStores.push(c);
    });
  });
  const concesionarios = createUniqueNormalizedOptions(rawStores, concesionarioEnMayusculas);

  const sociedades = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => a.sociedad).filter(Boolean)
  );

  const origenes = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => a.origen).filter(Boolean)
  );

  const estadosCoche = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => a.estado_coche).filter(Boolean)
  );

  const portalStatuses = createUniqueNormalizedOptions(
    currentTabAppraisals.map(a => a.portal_status).filter(Boolean)
  );

  const rawEstadosVenta = currentTabAppraisals
    .map(a => {
      const val = a.estado_venta?.trim();
      if (!val) return null;
      if (val.toLowerCase() === 'visible') return 'En venta';
      return val;
    })
    .filter(Boolean);
  const estadosVenta = createUniqueNormalizedOptions(rawEstadosVenta)
    .filter(opt => opt.value.toLowerCase() !== 'visible');

  const vendedorLabelMap = new Map<string, string>();
  const appraiserLabelMap = new Map<string, string>();
  for (const a of currentTabAppraisals) {
    const vid = a.userId || a.user_id;
    if (vid) {
      const existing = vendedorLabelMap.get(vid);
      const name = a.user_name || a.username;
      if (!existing || (existing === vid && name)) {
        vendedorLabelMap.set(vid, name || vid);
      }
    }
    const aid = a.appraiser_id;
    if (aid) {
      const existing = appraiserLabelMap.get(aid);
      if (!existing || (existing === aid && a.appraiser_name)) {
        appraiserLabelMap.set(aid, a.appraiser_name || aid);
      }
    }
  }
  const vendedores: FilterOption[] = Array.from(vendedorLabelMap.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

  const appraisers: FilterOption[] = Array.from(appraiserLabelMap.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

  const statuses: FilterOption[] = [];
  if (currentTabAppraisals.some(a => a.status !== 'tasado' && !a.bought && a.status !== 'comprado' && a.status !== 'vendido')) {
    statuses.push({ value: 'pendiente', label: 'Pendiente' });
  }
  if (currentTabAppraisals.some(a => a.status === 'tasado' && !a.bought)) {
    statuses.push({ value: 'tasado', label: 'Tasado' });
  }
  if (currentTabAppraisals.some(a => a.bought || a.status === 'comprado' || a.status === 'vendido')) {
    statuses.push({ value: 'comprado', label: 'Comprado' });
  }

  return {
    brands,
    models,
    versions,
    colors,
    concesionarios,
    sociedades,
    origenes,
    estadosCoche,
    portalStatuses,
    estadosVenta,
    vendedores,
    appraisers,
    statuses,
  };
}

function applyTabFilters(items: any[], query: AppraisalsPageQuery): any[] {
  const tab = query.tab || 'appraisals';
  const listPlate = query.plate || '';
  const listVin = query.vin || '';
  const listSearch = query.search || '';
  const listBrand = query.brand || '';
  const listModel = query.model || '';
  const listBrands = query.brands || [];
  const excludeListBrand = !!query.excludeBrand;
  const listModels = query.models || [];
  const excludeListModel = !!query.excludeModel;
  const listVersions = query.versions || [];
  const excludeListVersion = !!query.excludeVersion;
  const listColors = query.colors || [];
  const excludeListColor = !!query.excludeColor;
  const kmMin = query.kmMin;
  const kmMax = query.kmMax;
  const priceMin = query.priceMin;
  const priceMax = query.priceMax;
  const yearMin = query.yearMin;
  const yearMax = query.yearMax;
  const listSociedades = query.sociedades || [];
  const excludeListSociedad = !!query.excludeSociedad;
  const listConcesionarios = query.concesionarios || [];
  const excludeListConcesionario = !!query.excludeConcesionario;
  const listPortalStatuses = query.portalStatuses || [];
  const excludeListPortalStatus = !!query.excludePortalStatus;
  const listEstadosCoche = query.estadosCoche || [];
  const excludeListEstadoCoche = !!query.excludeEstadoCoche;
  const listEstadosVenta = query.estadosVenta || [];
  const excludeListEstadoVenta = !!query.excludeEstadoVenta;
  const listVendedores = query.vendedores || [];
  const excludeListVendedor = !!query.excludeVendedor;
  const listAppraisers = query.appraisers || [];
  const excludeListAppraiser = !!query.excludeAppraiser;
  const listStatuses = query.statuses || [];
  const excludeListStatus = !!query.excludeStatus;

  return items.filter(a => {
    if (tab === 'compras' || tab === 'ald') {
      if (listPlate && !matchesPlate(a.plate, listPlate)) return false;
      if (listBrands.length > 0) {
        const vBrand = getVehicleBrand(a);
        const isBrandMatch = valueMatchesSelected(vBrand, listBrands) ||
          (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
        if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
      }
      if (listModels.length > 0) {
        const vModel = getVehicleModel(a);
        const isModelMatch = valueMatchesSelected(vModel, listModels) ||
          (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
        if (excludeListModel ? isModelMatch : !isModelMatch) return false;
      }
      if (listVersions.length > 0) {
        const vVersion = getVehicleVersion(a);
        const isVersionMatch = valueMatchesSelected(vVersion, listVersions) ||
          (vVersion ? listVersions.some(v => includesNormalized(vVersion, v)) : false);
        if (excludeListVersion ? isVersionMatch : !isVersionMatch) return false;
      }
      if (listColors.length > 0) {
        const vColor = getVehicleColor(a);
        const isColorMatch = valueMatchesSelected(vColor, listColors);
        if (excludeListColor ? isColorMatch : !isColorMatch) return false;
      }
      if (kmMin !== undefined || kmMax !== undefined) {
        const vKm = getVehicleKm(a);
        if (vKm === null) return false;
        if (kmMin !== undefined && vKm < kmMin) return false;
        if (kmMax !== undefined && vKm > kmMax) return false;
      }
      if (priceMin !== undefined || priceMax !== undefined) {
        const vPrice = getVehicleStockPrice(a);
        if (vPrice === null) return false;
        if (priceMin !== undefined && vPrice < priceMin) return false;
        if (priceMax !== undefined && vPrice > priceMax) return false;
      }
      if (yearMin !== undefined || yearMax !== undefined) {
        const vYear = getVehicleYear(a);
        if (vYear === null) return false;
        if (yearMin !== undefined && vYear < yearMin) return false;
        if (yearMax !== undefined && vYear > yearMax) return false;
      }
      if (listSociedades.length > 0) {
        const isMatch = valueMatchesSelected(a.sociedad, listSociedades);
        if (excludeListSociedad ? isMatch : !isMatch) return false;
      }
      if (listConcesionarios.length > 0) {
        const vehicleDealers = getVehicleConcesionarios(a);
        const isMatch = multiValueMatchesSelected(vehicleDealers, listConcesionarios);
        if (excludeListConcesionario ? isMatch : !isMatch) return false;
      }
      if (listPortalStatuses.length > 0) {
        const portalVal = a.portal_status || 'No Visible';
        const isMatch = valueMatchesSelected(portalVal, listPortalStatuses);
        if (excludeListPortalStatus ? isMatch : !isMatch) return false;
      }
      if (listEstadosCoche.length > 0) {
        const isMatch = valueMatchesSelected(a.estado_coche, listEstadosCoche);
        if (excludeListEstadoCoche ? isMatch : !isMatch) return false;
      }
      if (listEstadosVenta.length > 0) {
        const rawEv = a.estado_venta || (a.status === 'vendido' ? 'Vendido' : a.status === 'comprado' ? 'En venta' : 'Pendiente');
        const ev = rawEv?.toLowerCase() === 'visible' ? 'En venta' : rawEv;
        const isMatch = valueMatchesSelected(ev, listEstadosVenta);
        if (excludeListEstadoVenta ? isMatch : !isMatch) return false;
      }
      return true;
    }

    if (tab === 'renting') {
      if (listBrands.length > 0) {
        const vBrand = getVehicleBrand(a);
        const isBrandMatch = valueMatchesSelected(vBrand, listBrands) ||
          (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
        if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
      } else if (listBrand && !includesNormalized(a.car_features?.brand || a.brand_model, listBrand)) {
        return false;
      }
      if (listModels.length > 0) {
        const vModel = getVehicleModel(a);
        const isModelMatch = valueMatchesSelected(vModel, listModels) ||
          (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
        if (excludeListModel ? isModelMatch : !isModelMatch) return false;
      } else if (listModel && !includesNormalized(a.car_features?.model || a.brand_model, listModel)) {
        return false;
      }
      if (listVin && !includesNormalized(a.vin, listVin)) return false;
      if (listPlate && !matchesPlate(a.plate, listPlate)) return false;
      return true;
    }

    // tab === 'appraisals'
    if (listBrands.length > 0) {
      const vBrand = getVehicleBrand(a);
      const isBrandMatch = valueMatchesSelected(vBrand, listBrands) ||
        (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
      if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
    } else if (listBrand && !includesNormalized(a.car_features?.brand || a.brand_model, listBrand)) {
      return false;
    }
    if (listModels.length > 0) {
      const vModel = getVehicleModel(a);
      const isModelMatch = valueMatchesSelected(vModel, listModels) ||
        (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
      if (excludeListModel ? isModelMatch : !isModelMatch) return false;
    } else if (listModel && !includesNormalized(a.car_features?.model || a.brand_model, listModel)) {
      return false;
    }
    if (listVin && !includesNormalized(a.vin, listVin)) return false;
    if (listPlate && !matchesPlate(a.plate, listPlate)) return false;
    if (listSearch) {
      const matchesBrandModel = includesNormalized(a.brand_model, listSearch);
      const matchesClient = includesNormalized(a.client_name, listSearch);
      const matchesPlateNum = matchesPlate(a.plate, listSearch);
      const matchesVinNum = includesNormalized(a.vin, listSearch);
      if (!matchesBrandModel && !matchesClient && !matchesPlateNum && !matchesVinNum) return false;
    }
    if (listVendedores.length > 0) {
      const creatorId = a.userId || a.user_id || '';
      const isVendedorMatch = listVendedores.includes(creatorId);
      if (excludeListVendedor ? isVendedorMatch : !isVendedorMatch) return false;
    }
    if (listAppraisers.length > 0) {
      const appraiserId = a.appraiser_id || '';
      const isAppraiserMatch = listAppraisers.includes(appraiserId);
      if (excludeListAppraiser ? isAppraiserMatch : !isAppraiserMatch) return false;
    }
    if (listStatuses.length > 0) {
      const isStatusMatch = listStatuses.some(sKey => {
        if (sKey === 'comprado') return !!(a.bought || a.status === 'comprado' || a.status === 'vendido');
        if (sKey === 'tasado') return a.status === 'tasado' && !a.bought;
        if (sKey === 'pendiente') return a.status !== 'tasado' && !a.bought && a.status !== 'comprado' && a.status !== 'vendido';
        return false;
      });
      if (excludeListStatus ? isStatusMatch : !isStatusMatch) return false;
    }
    return true;
  });
}

function applyMonthYearFilter(items: any[], tab: AppraisalListTab, filterMonth?: string, filterYear?: string): any[] {
  if (tab !== 'appraisals') return items;
  if (!filterMonth && !filterYear) return items;

  return items.filter(a => {
    const dateStr = a.created_at || '';
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    if (filterYear && d.getFullYear().toString() !== filterYear) return false;
    if (filterMonth && (d.getMonth() + 1).toString() !== filterMonth) return false;
    return true;
  });
}

export function queryAppraisalsPage(
  visibleAppraisals: any[],
  user: RequestingUser,
  rolePermissions: Record<string, any> | null | undefined,
  rawQuery: AppraisalsPageQuery
): AppraisalsPageResponse {
  const tab: AppraisalListTab = rawQuery.tab || 'appraisals';
  const pageSize = Math.max(1, Math.min(rawQuery.pageSize || 10, 100));
  const requestedPage = Math.max(1, rawQuery.page || 1);
  const incluirAyvens = !!rawQuery.incluirAyvens;
  const canViewAllAppraisals = hasPermission(rolePermissions, user.role, 'view_all_appraisals');

  // Contadores globales por pestaña (calculados en una sola pasada sobre los registros visibles)
  let tabAppraisalsCount = 0;
  let tabComprasCount = 0;
  let tabAldCount = 0;
  let tabRentingCount = 0;
  let cochesAyvensEnStock = 0;

  for (const a of visibleAppraisals) {
    const isRenting = isRentingRecord(a);
    const isAld = a.car_type === 'ALD';
    if (isRenting) tabRentingCount += 1;
    if (isCompraRecord(a)) tabComprasCount += 1;
    if (isStockRecord(a)) {
      if (esCocheAyvens(a)) {
        cochesAyvensEnStock += 1;
        if (incluirAyvens) tabAldCount += 1;
      } else {
        tabAldCount += 1;
      }
    }
    if (!isRenting && !isAld && (canViewAllAppraisals || isOwnRecord(a, user.uid)) && isTasacionRecord(a)) {
      tabAppraisalsCount += 1;
    }
  }

  const currentTabAppraisals = filterForTab(
    visibleAppraisals,
    tab,
    canViewAllAppraisals,
    user.uid,
    incluirAyvens
  );

  const filterOptions = buildFilterOptions(
    currentTabAppraisals,
    rawQuery.brands || [],
    !!rawQuery.excludeBrand,
    rawQuery.models || [],
    !!rawQuery.excludeModel
  );

  const filteredList = applyTabFilters(currentTabAppraisals, rawQuery);
  const monthFilteredList = applyMonthYearFilter(
    filteredList,
    tab,
    rawQuery.filterMonth,
    rawQuery.filterYear
  );

  const total = monthFilteredList.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const pageItems = monthFilteredList
    .slice(startIndex, startIndex + pageSize)
    .map(buildAppraisalListSummary);

  return {
    appraisals: pageItems,
    total,
    page: safePage,
    pageSize,
    totalPages,
    counts: {
      filteredTotal: filteredList.length,
      monthFilteredTotal: total,
      cochesAyvensEnStock,
      tabs: {
        appraisals: tabAppraisalsCount,
        compras: tabComprasCount,
        ald: tabAldCount,
        renting: tabRentingCount,
        totalVisible: visibleAppraisals.length,
      },
    },
    filterOptions,
    paginated: true,
  };
}
