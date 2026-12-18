// Modelo de entidades separadas de Grupo Bafer:
// - `appraisals`      -> Tasaciones (solicitudes, checklist, fotos de tasación, valoración IA, oferta y firmas)
// - `vehicles`        -> Vehículos de Compras, Stock propio, Demos, Vendidos y Ayvens/ALD
// - `renting_ofertas` -> Ofertas de Renting (catálogo externo con cuotas y estado activo/retirado)

import type { OfertaRentingGuardada } from './rentingOfertas';

export const COLLECTION_APPRAISALS = 'appraisals' as const;
export const COLLECTION_VEHICLES = 'vehicles' as const;
export const COLLECTION_RENTING = 'renting_ofertas' as const;

export type EntityType = 'tasacion' | 'vehiculo' | 'renting';
export type EntityCollection =
  | typeof COLLECTION_APPRAISALS
  | typeof COLLECTION_VEHICLES
  | typeof COLLECTION_RENTING;

export type LegacyClassification = 'tasacion' | 'vehiculo' | 'both' | 'renting';

const VEHICLE_CAR_TYPES = new Set(['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD']);

export function isExplicitVehicleRecord(record: any): boolean {
  return record?.entity_type === 'vehiculo' || record?._collection === COLLECTION_VEHICLES;
}

export function isExplicitTasacionRecord(record: any): boolean {
  return record?.entity_type === 'tasacion' || record?._collection === COLLECTION_APPRAISALS;
}

export function isExplicitRentingRecord(record: any): boolean {
  return record?.entity_type === 'renting' || record?._collection === COLLECTION_RENTING;
}

/**
 * Resuelve la colección Firestore propietaria de un registro.
 * Si el documento ya trae `_collection` o `entity_type`, lo respeta estrictamente;
 * en registros legacy/mocks cae al tipo de vehículo (`car_type` / flags).
 */
export function getEntityCollection(record: any): EntityCollection {
  if (!record) return COLLECTION_APPRAISALS;
  if (record._collection === COLLECTION_VEHICLES || record.entity_type === 'vehiculo') {
    return COLLECTION_VEHICLES;
  }
  if (record._collection === COLLECTION_RENTING || record.entity_type === 'renting') {
    return COLLECTION_RENTING;
  }
  if (record._collection === COLLECTION_APPRAISALS || record.entity_type === 'tasacion') {
    return COLLECTION_APPRAISALS;
  }
  if (record.car_type === 'RENTING' || record.source === 'renting_gmail') {
    return COLLECTION_RENTING;
  }
  if (VEHICLE_CAR_TYPES.has(record.car_type || '')) {
    return COLLECTION_VEHICLES;
  }
  return COLLECTION_APPRAISALS;
}

/**
 * Clasifica un documento legacy de la antigua colección única `appraisals`
 * para el script de migración y compatibilidad histórica.
 */
export function classifyLegacyDoc(docId: string, data: Record<string, any>): LegacyClassification {
  const carType = String(data?.car_type || '').trim().toUpperCase();
  const status = String(data?.status || '').trim().toLowerCase();
  const estadoVenta = String(data?.estado_venta || '').trim().toLowerCase();

  if (carType === 'RENTING' || data?.source === 'renting_gmail') {
    return 'renting';
  }
  if (carType === 'ALD') {
    return 'vehiculo';
  }

  const isBoughtOrStock =
    VEHICLE_CAR_TYPES.has(carType) ||
    data?.bought === true ||
    data?.comprado === true ||
    status === 'comprado' ||
    status === 'vendido' ||
    data?.vendido === true ||
    estadoVenta === 'vendido';

  const hasAppraisalOrigin =
    data?.from_tasacion === true ||
    data?.origin_tab === 'tasaciones' ||
    carType === 'TASACION' ||
    !carType ||
    (!!data?.tipo_tasacion && String(data.tipo_tasacion).trim().toLowerCase() !== 'compra') ||
    (Array.isArray(data?.photos) && data.photos.length > 0 && !docId.startsWith('stock_')) ||
    (!!data?.valuation_data &&
      (Number(data.valuation_data.finalOffer || 0) > 0 || Boolean(data.valuation_data.observations))) ||
    (Array.isArray(data?.damage_photos) && data.damage_photos.length > 0) ||
    Boolean(data?.appraiser_id);

  if (isBoughtOrStock && hasAppraisalOrigin && !docId.startsWith('stock_')) {
    return 'both';
  }
  if (isBoughtOrStock) {
    return 'vehiculo';
  }
  return 'tasacion';
}

// Campos que pertenecen exclusivamente al documento de tasación y no deben ensuciar `vehicles`
const APPRAISAL_ONLY_FIELDS = new Set([
  'client_name',
  'client_phone',
  'client_email',
  'client_dni',
  'vn_delivery_date',
  'interested_in',
  'signatures',
  'checklist',
  'tested',
  'tested_by',
  'delivery_comparison',
  'tipo_tasacion',
  'appraiser_id',
  'appraiser_name',
  'appraiser_assigned_at',
  'appraiser_user_id',
  'appraiser_user_name',
  'market_recommendation',
  'vehicle_id',
]);

// Campos de gestión económica/logística/venta propios de `vehicles` (no de tasación pura)
const VEHICLE_ONLY_FIELDS = new Set([
  'sociedad',
  'fecha_entrada',
  'fecha_factura',
  'fecha_pago',
  'fecha_creacion',
  'precio_compra_entrada',
  'gastos_cuotas_seguros',
  'reacond',
  'imp_vales',
  'peritacion_danos',
  'impuesto_matriculacion',
  'franquicias',
  'pvp_contado',
  'descuento_financiacion',
  'tipo_iva',
  'iva',
  'tipo_vo',
  'promociones_desc_financiar',
  'dto_easy_complet',
  'precio_financiado',
  'precio_coste_final',
  'margen',
  'tipo_compra',
  'origen',
  'estado_coche',
  'ubicacion',
  'movimiento_destino',
  'destino',
  'persona_receptora',
  'coche_asignado_a',
  'recepcionado',
  'fecha_recepcion',
  'recepcionado_por',
  'recepcion',
  'estado_venta',
  'fecha_cambio_estado_venta',
  'persona_cambio_estado_venta',
  'fecha_venta',
  'vendido',
  'sold_date',
  'sale_price',
  'sale_price_added_at',
  'seller_user_id',
  'sale_type',
  'additional_products',
  'sociedad_venta',
  'comprador_nombre',
  'entidad_financiera',
  'cantidad_financiada',
  'tarifa_aplicada',
  'meses_financiacion',
  'seguros_aplicados',
  'fecha_factura_venta',
  'fecha_provisional_circulacion',
  'is_reserved',
  'reservation_date',
  'reservation_seller_id',
  'reservation_receipt_url',
  'facilitea',
  'portal_status',
  'estado_portales',
  'publish_in_portals',
  'source_appraisal_id',
]);

export function hasValidPhotoEntries(photos: unknown): boolean {
  return (
    Array.isArray(photos) &&
    photos.some((p) => {
      if (!p) return false;
      if (typeof p === 'string') return p.trim().length > 0;
      if (typeof p === 'object' && 'url' in p) {
        const u = (p as { url?: unknown }).url;
        return typeof u === 'string' && u.trim().length > 0;
      }
      return false;
    })
  );
}

function clonePhotoEntries(photos: unknown[]): unknown[] {
  return photos.map((p) => (p && typeof p === 'object' ? { ...(p as Record<string, unknown>) } : p));
}

/**
 * Construye el documento de `vehicles/{id}` a partir de una tasación comprada
 * (o un vehículo legado), manteniendo `source_appraisal_id`, conservando siempre
 * las fotos originales de tasación en `photos` y copiando las fotos de exposición/maquetadas.
 */
export function buildVehicleDocFromAppraisal(
  appraisalId: string,
  sourceData: Record<string, any>,
  overrides: Record<string, any> = {}
): Record<string, any> {
  const merged = { ...sourceData, ...overrides };
  const out: Record<string, any> = {};

  for (const [key, value] of Object.entries(merged)) {
    if (key === 'id' || key === '_collection' || key === '_isSummary') continue;
    if (APPRAISAL_ONLY_FIELDS.has(key)) continue;
    if (value !== undefined) out[key] = value;
  }

  // Conservar siempre las fotos originales de tasación en `photos` (incluso si overrides trae `photos: []` o huecos vacíos)
  const preservedAppraisalPhotos = hasValidPhotoEntries(overrides.photos)
    ? (overrides.photos as unknown[])
    : hasValidPhotoEntries(sourceData.photos)
      ? (sourceData.photos as unknown[])
      : [];

  if (preservedAppraisalPhotos.length > 0) {
    out.photos = clonePhotoEntries(preservedAppraisalPhotos);
  }
  // Preservar las fotos de exposición (si no había, heredar las de tasación para no perder galería inicial)
  if (!hasValidPhotoEntries(out.exposition_photos) && preservedAppraisalPhotos.length > 0) {
    out.exposition_photos = clonePhotoEntries(preservedAppraisalPhotos);
  }

  // Conservar valor de tasación como referencia económica en el vehículo (valor_tasacion = oferta final)
  const hasExplicitValorTasacion =
    merged.valor_tasacion !== undefined &&
    merged.valor_tasacion !== null &&
    merged.valor_tasacion !== '';
  const offerRef = hasExplicitValorTasacion
    ? merged.valor_tasacion
    : merged.valuation_data?.finalOffer;
  if (offerRef !== undefined && offerRef !== null && offerRef !== '') {
    out.valor_tasacion = Number(offerRef) || 0;
  }

  // Traspasar peritación estimativa de tasación a compra (peritacion_danos = reacondicionamiento + otros gastos)
  const hasExplicitPeritacion =
    merged.peritacion_danos !== undefined &&
    merged.peritacion_danos !== null &&
    merged.peritacion_danos !== '';
  if (!hasExplicitPeritacion && merged.valuation_data && typeof merged.valuation_data === 'object') {
    const rawRecond = merged.valuation_data.reconditioning;
    const rawOther = merged.valuation_data.otherExpenses;
    const hasValuationCosts =
      (rawRecond !== undefined && rawRecond !== null && rawRecond !== '') ||
      (rawOther !== undefined && rawOther !== null && rawOther !== '');
    const estimatedPeritacion = (Number(rawRecond) || 0) + (Number(rawOther) || 0);
    if (hasValuationCosts && estimatedPeritacion > 0) {
      out.peritacion_danos = estimatedPeritacion;
    }
  }

  const currentCarType = String(out.car_type || '').trim().toUpperCase();
  out.car_type = VEHICLE_CAR_TYPES.has(currentCarType) ? currentCarType : 'COMPRA';

  const isSold =
    String(out.status || '').toLowerCase() === 'vendido' ||
    String(out.estado_venta || '').toLowerCase() === 'vendido' ||
    out.vendido === true;

  out.status = isSold ? 'vendido' : 'comprado';
  out.bought = true;
  if (isSold) {
    out.vendido = true;
    out.estado_venta = out.estado_venta || 'Vendido';
    out.portal_status = 'No Visible';
  }

  out.entity_type = 'vehiculo';
  out.source_appraisal_id = merged.source_appraisal_id || appraisalId;
  out.from_tasacion = merged.from_tasacion !== undefined ? Boolean(merged.from_tasacion) : true;
  if (!out.bought_date) {
    out.bought_date = new Date().toISOString();
  }
  if (!out.created_at) {
    out.created_at = new Date().toISOString();
  }

  return out;
}

/**
 * Limpia un documento de `appraisals/{id}` para que represente una tasación pura
 * (enlazada mediante `vehicle_id` cuando ha sido comprada).
 */
export function buildCleanAppraisalDoc(
  appraisalId: string,
  sourceData: Record<string, any>,
  linkedVehicleId?: string | null
): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(sourceData)) {
    if (key === 'id' || key === '_collection' || key === '_isSummary') continue;
    if (linkedVehicleId && VEHICLE_ONLY_FIELDS.has(key)) continue;
    if (value !== undefined) out[key] = value;
  }

  out.entity_type = 'tasacion';
  out.car_type = 'TASACION';
  out.from_tasacion = true;

  if (linkedVehicleId) {
    out.vehicle_id = linkedVehicleId;
    out.bought = true;
    out.status = 'comprado';
    if (!out.bought_date) {
      out.bought_date = sourceData.bought_date || new Date().toISOString();
    }
  } else {
    out.bought = Boolean(out.bought);
    if (!out.status || String(out.status).toLowerCase() === 'comprado') {
      out.status = out.valuation_data?.finalOffer > 0 ? 'tasado' : 'pendiente_tasar';
    }
  }

  return out;
}

/**
 * Adapta una oferta de `renting_ofertas` a una fila homogénea para Informes (`ReportsModule`),
 * exponiendo tanto los atributos del vehículo como los campos propios de renting y sus cuotas.
 */
export function rentingOfferToReportRecord(offer: OfertaRentingGuardada): Record<string, any> {
  const cuotas = Array.isArray(offer.cuotas) ? offer.cuotas : [];
  const cuotaPorPlazo = (meses: number): number | null => {
    const filtradas = cuotas
      .filter((c) => Number(c.meses) === meses && Number(c.cuota) > 0)
      .sort((a, b) => Number(a.km_anio || 0) - Number(b.km_anio || 0));
    return filtradas.length > 0 ? Number(filtradas[0].cuota) : null;
  };
  const cuotasPositivas = cuotas.map((c) => Number(c.cuota)).filter((n) => Number.isFinite(n) && n > 0);
  const cuotaMinima = cuotasPositivas.length > 0 ? Math.min(...cuotasPositivas) : null;

  const brand = (offer.marca || '').trim();
  const model = (offer.modelo || '').trim();
  const brandModel = `${brand} ${model}`.trim();

  return {
    id: offer.id,
    entity_type: 'renting' as EntityType,
    _collection: COLLECTION_RENTING,
    car_type: 'RENTING',
    status: offer.estado === 'retirado' ? 'retirado' : 'activo',
    plate: offer.matricula || '',
    vin: offer.bastidor || '',
    brand,
    model,
    brand_model: brandModel,
    trim_level: offer.version || '',
    year: offer.anio || undefined,
    reg_date: offer.fecha_matriculacion || '',
    km: offer.km ?? 0,
    fuel: offer.combustible || '',
    transmission: offer.caja_cambios || '',
    cv: offer.potencia_cv != null ? String(offer.potencia_cv) : '',
    engine_cc: offer.cilindrada_cc != null ? String(offer.cilindrada_cc) : '',
    color: offer.color || '',
    jato_id: offer.codigo_jato || '',
    created_at: offer.primera_carga || offer.ultima_carga || '',
    updated_at: offer.ultima_carga || '',
    // Campos específicos de la entidad Renting
    renting_proveedor: offer.proveedor || '',
    renting_estado: offer.estado === 'retirado' ? 'Retirado' : 'Activo',
    renting_segmento: offer.segmento || '',
    renting_pvp: offer.pvp ?? null,
    renting_precio_final: offer.precio_final ?? null,
    renting_cuota_minima: cuotaMinima,
    renting_cuota_24: cuotaPorPlazo(24),
    renting_cuota_36: cuotaPorPlazo(36),
    renting_cuota_48: cuotaPorPlazo(48),
    renting_cuota_60: cuotaPorPlazo(60),
    renting_num_cuotas: cuotas.length,
    renting_enlace: offer.enlace || '',
    renting_fichero: offer.fichero || '',
    renting_primera_carga: offer.primera_carga || '',
    renting_ultima_carga: offer.ultima_carga || '',
    renting_retirado_en: offer.retirado_en || '',
    // Compatibilidad mínima con helpers de informes
    pvp_contado: offer.pvp ?? undefined,
    car_features: {
      brand,
      model,
      version: offer.version || '',
      year: offer.anio,
      color: offer.color || '',
      transmission: offer.caja_cambios || '',
      power: offer.potencia_cv != null ? String(offer.potencia_cv) : '',
      engine_size: offer.cilindrada_cc != null ? String(offer.cilindrada_cc) : '',
    },
  };
}
