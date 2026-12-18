import {
  COLLECTION_RENTING,
  COLLECTION_VEHICLES,
  getEntityCollection,
} from './entityModel';

export type ConcreteReportEntity = 'tasacion' | 'compra_stock' | 'renting';
export type ReportEntity = ConcreteReportEntity | 'general';

export interface ReportFieldDescriptor {
  key: string;
  label: string;
  section: string;
  entity?: ReportEntity;
  /**
   * Concrete Firestore collections (`tasacion` -> `appraisals`, `compra_stock` -> `vehicles`,
   * `renting` -> `renting_ofertas`) where this field applies / has been dynamically observed.
   */
  entities?: ConcreteReportEntity[];
  visible: boolean;
  filterable: boolean;
}

export interface DynamicEntitySchema {
  /** Map from canonical report field key -> set of concrete entities where real data exists. */
  fieldEntities: Map<string, Set<ConcreteReportEntity>>;
  /** Number of inspected documents per concrete entity. */
  entityCounts: Record<ConcreteReportEntity, number>;
  /** Scalar top-level keys discovered dynamically in live documents. */
  discoveredKeys: Set<string>;
}

const ENTITY_ORDER: readonly ConcreteReportEntity[] = ['tasacion', 'compra_stock', 'renting'];

export function sortConcreteEntities(entities: Iterable<ConcreteReportEntity>): ConcreteReportEntity[] {
  const unique = new Set<ConcreteReportEntity>(entities);
  return ENTITY_ORDER.filter((e) => unique.has(e));
}

/**
 * Resolves the concrete report entity directly from the physical Firestore collection
 * (`appraisals` -> `tasacion`, `vehicles` -> `compra_stock`, `renting_ofertas` -> `renting`).
 */
export function getRecordReportEntity(record: any): ConcreteReportEntity {
  const col = getEntityCollection(record);
  if (col === COLLECTION_VEHICLES) return 'compra_stock';
  if (col === COLLECTION_RENTING) return 'renting';
  return 'tasacion';
}

function isPopulatedValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

function addEntityForKey(
  map: Map<string, Set<ConcreteReportEntity>>,
  key: string,
  entity: ConcreteReportEntity
) {
  let set = map.get(key);
  if (!set) {
    set = new Set<ConcreteReportEntity>();
    map.set(key, set);
  }
  set.add(entity);
}

/**
 * Inspects real records across `appraisals`, `vehicles` and `renting_ofertas`
 * to dynamically discover which entity/collections own each field.
 */
export function discoverEntityFieldSchema(
  records: any[],
  options: {
    excludedKeys: Set<string>;
    legacyMap: Record<string, string>;
  }
): DynamicEntitySchema {
  const { excludedKeys, legacyMap } = options;
  const fieldEntities = new Map<string, Set<ConcreteReportEntity>>();
  const discoveredKeys = new Set<string>();
  const entityCounts: Record<ConcreteReportEntity, number> = {
    tasacion: 0,
    compra_stock: 0,
    renting: 0,
  };

  for (const record of records || []) {
    if (!record || typeof record !== 'object') continue;
    const entity = getRecordReportEntity(record);
    entityCounts[entity] += 1;

    for (const [rawKey, val] of Object.entries(record)) {
      if (!isPopulatedValue(val)) continue;

      const canonicalKey = legacyMap[rawKey] || rawKey;

      // Map nested structured sub-objects to their canonical report keys
      if (rawKey === 'car_features' && val && typeof val === 'object' && !Array.isArray(val)) {
        for (const [subKey, subVal] of Object.entries(val as Record<string, unknown>)) {
          if (!isPopulatedValue(subVal)) continue;
          const mappedSub = legacyMap[subKey] || subKey;
          addEntityForKey(fieldEntities, mappedSub, entity);
        }
        continue;
      }

      if (rawKey === 'valuation_data' && val && typeof val === 'object') {
        const vd = val as Record<string, unknown>;
        if (isPopulatedValue(vd.finalOffer)) addEntityForKey(fieldEntities, 'final_offer', entity);
        if (isPopulatedValue(vd.reconditioning)) addEntityForKey(fieldEntities, 'reconditioning', entity);
        if (isPopulatedValue(vd.otherExpenses)) addEntityForKey(fieldEntities, 'other_expenses', entity);
        continue;
      }

      if (rawKey === 'checklist' && val && typeof val === 'object') {
        const ck = val as Record<string, any>;
        if (ck.mechanical && typeof ck.mechanical === 'object' && Object.keys(ck.mechanical).length > 0) {
          addEntityForKey(fieldEntities, 'checklist_mechanical', entity);
        }
        if (
          (ck.bodywork && typeof ck.bodywork === 'object' && Object.keys(ck.bodywork).length > 0) ||
          (Array.isArray(ck.bodywork_damages) && ck.bodywork_damages.length > 0)
        ) {
          addEntityForKey(fieldEntities, 'checklist_bodywork', entity);
        }
        continue;
      }

      if (rawKey === 'recepcion' && val && typeof val === 'object') {
        const rec = val as Record<string, unknown>;
        if (isPopulatedValue(rec.estado)) addEntityForKey(fieldEntities, 'recepcion_estado', entity);
        if (isPopulatedValue(rec.recibido_por)) addEntityForKey(fieldEntities, 'recepcion_por', entity);
        if (isPopulatedValue(rec.fecha)) addEntityForKey(fieldEntities, 'recepcion_fecha', entity);
        if (isPopulatedValue(rec.llaves)) addEntityForKey(fieldEntities, 'recepcion_llaves', entity);
        if (isPopulatedValue(rec.libros)) addEntityForKey(fieldEntities, 'recepcion_libros', entity);
        continue;
      }

      if (rawKey === 'carfax_data' && val && typeof val === 'object') {
        addEntityForKey(fieldEntities, 'carfax_disponible', entity);
        continue;
      }

      if (rawKey === 'jato_data' && val && typeof val === 'object') {
        const jd = val as Record<string, unknown>;
        addEntityForKey(fieldEntities, 'jato_matched', entity);
        if (isPopulatedValue(jd.vehicle_id)) addEntityForKey(fieldEntities, 'jato_id', entity);
        if (isPopulatedValue(jd.retail_price)) addEntityForKey(fieldEntities, 'jato_retail_price', entity);
        if (isPopulatedValue(jd.emissions)) addEntityForKey(fieldEntities, 'jato_emissions', entity);
        if (isPopulatedValue(jd.emissions_standard)) addEntityForKey(fieldEntities, 'jato_emissions_standard', entity);
        if (isPopulatedValue(jd.consumption_combi)) addEntityForKey(fieldEntities, 'jato_consumption_combi', entity);
        if (isPopulatedValue(jd.volume)) addEntityForKey(fieldEntities, 'jato_volume', entity);
        if (isPopulatedValue(jd.max_power_kw)) addEntityForKey(fieldEntities, 'jato_max_power_kw', entity);
        if (isPopulatedValue(jd.fiscal_hp)) addEntityForKey(fieldEntities, 'jato_fiscal_hp', entity);
        if (isPopulatedValue(jd.comb_km)) addEntityForKey(fieldEntities, 'jato_electric_range', entity);
        if (isPopulatedValue(jd.max_batery)) addEntityForKey(fieldEntities, 'jato_battery_kwh', entity);
        continue;
      }

      if (rawKey === 'jato_specs' || rawKey === 'jato_selected_options') {
        continue;
      }

      if (rawKey === 'dotacion' && val && typeof val === 'object') {
        addEntityForKey(fieldEntities, 'dotacion', entity);
        continue;
      }

      if (rawKey === 'concesionario') {
        addEntityForKey(fieldEntities, 'store', entity);
        continue;
      }

      if (rawKey === 'userId' || rawKey === 'user_id') {
        if (entity === 'compra_stock') addEntityForKey(fieldEntities, 'creado_por', entity);
        if (entity === 'tasacion') addEntityForKey(fieldEntities, 'entry_user_name', entity);
        continue;
      }

      if (rawKey === 'appraiser_id' || rawKey === 'appraiser_name') {
        addEntityForKey(fieldEntities, 'appraiser_user_name', entity);
        continue;
      }

      if (rawKey === 'created_at') {
        addEntityForKey(fieldEntities, 'created_at', entity);
        if (entity === 'compra_stock') addEntityForKey(fieldEntities, 'fecha_creacion', entity);
        continue;
      }

      // Skip internal technical fields unless explicitly mapped via LEGACY_FIELD_MAP
      if (excludedKeys.has(rawKey) && !legacyMap[rawKey]) {
        continue;
      }

      // Top-level scalar or array value
      addEntityForKey(fieldEntities, canonicalKey, entity);

      if (
        (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') &&
        !(typeof val === 'string' && val.length > 50) &&
        !excludedKeys.has(rawKey) &&
        !legacyMap[rawKey]
      ) {
        discoveredKeys.add(canonicalKey);
      }
    }

    // Derived report KPIs inferred from actual underlying data on the entity
    if (entity === 'compra_stock') {
      if (isPopulatedValue(record.precio_compra_entrada) || isPopulatedValue(record.pvp_contado)) {
        addEntityForKey(fieldEntities, 'precio_coste_final', entity);
        addEntityForKey(fieldEntities, 'margen', entity);
      }
      if (isPopulatedValue(record.tipo_iva)) {
        addEntityForKey(fieldEntities, 'iva', entity);
      }
      if (isPopulatedValue(record.pvp_contado) || isPopulatedValue(record.descuento_financiacion)) {
        addEntityForKey(fieldEntities, 'pvp_financiado', entity);
      }
      if (isPopulatedValue(record.fecha_entrada) || isPopulatedValue(record.bought_date)) {
        addEntityForKey(fieldEntities, 'dias_stock', entity);
        addEntityForKey(fieldEntities, 'dias_vencimiento', entity);
      }
      if (isPopulatedValue(record.reg_date)) {
        addEntityForKey(fieldEntities, 'garantia_calculada', entity);
      }
      if (record.status === 'vendido' || isPopulatedValue(record.sold_date)) {
        addEntityForKey(fieldEntities, 'vendido', entity);
      }
    }
  }

  return {
    fieldEntities,
    entityCounts,
    discoveredKeys,
  };
}

export function formatDynamicFieldLabel(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
}

export interface BuildDynamicFieldsOptions<T extends ReportFieldDescriptor> {
  records: any[];
  defaultFields: T[];
  excludedKeys: Set<string>;
  legacyMap: Record<string, string>;
  uiOnlyKeys: Set<string>;
  alwaysGeneralKeys: Set<string>;
  sectionEntityMap: {
    tasacion: Set<string>;
    compra_stock: Set<string>;
    renting: Set<string>;
  };
}

/**
 * Builds the effective report field catalog by combining `defaultFields` (labels,
 * formatting metadata, default presentation sections) with live entity ownership
 * discovered directly from `appraisals`, `vehicles`, and `renting_ofertas`.
 */
export function buildDynamicReportFields<T extends ReportFieldDescriptor>(
  options: BuildDynamicFieldsOptions<T>
): T[] {
  const {
    records,
    defaultFields,
    excludedKeys,
    legacyMap,
    uiOnlyKeys,
    alwaysGeneralKeys,
    sectionEntityMap,
  } = options;

  const schema = discoverEntityFieldSchema(records, { excludedKeys, legacyMap });
  const resultMap = new Map<string, T>();

  const defaultEntitiesForKey = (field: T): ConcreteReportEntity[] => {
    const ents = new Set<ConcreteReportEntity>();
    if (sectionEntityMap.tasacion.has(field.key)) ents.add('tasacion');
    if (sectionEntityMap.compra_stock.has(field.key)) ents.add('compra_stock');
    if (sectionEntityMap.renting.has(field.key)) ents.add('renting');
    if (field.entity && field.entity !== 'general') {
      ents.add(field.entity);
    }
    return sortConcreteEntities(ents);
  };

  // 1. Enrich known fields with their real observed entities across the 3 collections
  for (const df of defaultFields) {
    const observed = schema.fieldEntities.get(df.key);
    const mergedEntities = sortConcreteEntities([
      ...defaultEntitiesForKey(df),
      ...(observed ? Array.from(observed) : []),
    ]);

    let resolvedEntity: ReportEntity | undefined = df.entity;
    if (uiOnlyKeys.has(df.key) || alwaysGeneralKeys.has(df.key)) {
      resolvedEntity = 'general';
    } else if (!resolvedEntity) {
      if (mergedEntities.length === 1) resolvedEntity = mergedEntities[0];
      else if (mergedEntities.length > 1) resolvedEntity = 'general';
    }

    const enriched: Record<string, any> = { ...df };
    if (resolvedEntity !== undefined) {
      enriched.entity = resolvedEntity;
    } else {
      delete enriched.entity;
    }
    if (mergedEntities.length > 0) {
      enriched.entities = mergedEntities;
    } else {
      delete enriched.entities;
    }
    resultMap.set(df.key, enriched as T);
  }

  // 2. Add dynamically discovered fields with entity inferred 100% from real collections
  for (const key of schema.discoveredKeys) {
    if (resultMap.has(key)) continue;
    const observed = schema.fieldEntities.get(key);
    const entities = observed ? sortConcreteEntities(observed) : [];
    const primaryEntity: ReportEntity =
      entities.length === 1 ? entities[0] : entities.length > 1 ? 'general' : 'tasacion';

    const dynamicField: Record<string, any> = {
      key,
      label: formatDynamicFieldLabel(key),
      section: 'extra',
      entity: primaryEntity,
      visible: false,
      filterable: false,
    };
    if (entities.length > 0) {
      dynamicField.entities = entities;
    }
    resultMap.set(key, dynamicField as T);
  }

  return Array.from(resultMap.values());
}

/**
 * Recursively strips `undefined` properties from plain objects and arrays before
 * writing to Firestore (`addDoc`/`updateDoc` reject any nested `undefined` value),
 * while preserving `Date` instances and Firestore `FieldValue` sentinels (e.g. `serverTimestamp()`).
 */
export function stripUndefinedForFirestore<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedForFirestore(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    // Preserve non-plain objects such as Firestore FieldValue (serverTimestamp) or Timestamp
    return value;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      cleaned[k] = stripUndefinedForFirestore(v);
    }
  }
  return cleaned as T;
}

/**
 * Returns true if a field belongs to more than one concrete entity (e.g. present in
 * both `appraisals` and `vehicles`, or across all 3 collections).
 */
export function isFieldSharedAcrossEntities(
  field: Partial<ReportFieldDescriptor>,
  fallbackSharedKeys?: Set<string>
): boolean {
  if (Array.isArray(field.entities) && field.entities.length > 0) {
    return field.entities.length > 1;
  }
  return Boolean(field.key && fallbackSharedKeys?.has(field.key));
}

/**
 * Checks whether a field belongs to a given concrete entity (`tasacion`, `compra_stock`, `renting`).
 * Prefers dynamically discovered `field.entities`; falls back to presentation section map / primary entity
 * when called statically without live records.
 */
export function fieldBelongsToEntity(
  field: ReportFieldDescriptor,
  targetEntity: ConcreteReportEntity,
  sectionKeySet: Set<string>,
  resolveFallbackEntity: (f: Partial<ReportFieldDescriptor>) => ReportEntity
): boolean {
  if (Array.isArray(field.entities) && field.entities.length > 0) {
    return field.entities.includes(targetEntity);
  }
  return sectionKeySet.has(field.key) || resolveFallbackEntity(field) === targetEntity;
}

/**
 * In the unified `"todos"` report scope, a converted appraisal exists in both `appraisals`
 * (linked via `vehicle_id`) and `vehicles` (linked via `source_appraisal_id`, usually sharing
 * the same document ID). Merging the pair into a single row avoids duplicate rows and preserves
 * 1:1 parity with legacy saved reports that expect one row per physical vehicle.
 */
export function mergeLinkedRecordsForAllScope<T extends Record<string, any>>(records: T[]): T[] {
  const vehiclesById = new Map<string, T>();
  const vehiclesBySourceAppraisalId = new Map<string, T>();

  for (const r of records) {
    if (!r || typeof r !== 'object') continue;
    if (getRecordReportEntity(r) === 'compra_stock') {
      if (r.id) vehiclesById.set(String(r.id), r);
      if (r.source_appraisal_id) vehiclesBySourceAppraisalId.set(String(r.source_appraisal_id), r);
    }
  }

  if (vehiclesById.size === 0) return records;

  const appraisalsByVehicleId = new Map<string, T>();
  const consumedAppraisalRefs = new Set<T>();

  for (const r of records) {
    if (!r || typeof r !== 'object') continue;
    if (getRecordReportEntity(r) !== 'tasacion') continue;

    const linkedVehicle =
      (r.vehicle_id ? vehiclesById.get(String(r.vehicle_id)) : undefined) ||
      (r.id ? vehiclesBySourceAppraisalId.get(String(r.id)) : undefined) ||
      (r.id ? vehiclesById.get(String(r.id)) : undefined);

    if (linkedVehicle && linkedVehicle.id) {
      appraisalsByVehicleId.set(String(linkedVehicle.id), r);
      consumedAppraisalRefs.add(r);
    }
  }

  if (consumedAppraisalRefs.size === 0) return records;

  const merged: T[] = [];
  for (const r of records) {
    if (consumedAppraisalRefs.has(r)) continue;
    if (getRecordReportEntity(r) === 'compra_stock' && r.id) {
      const linkedAppraisal = appraisalsByVehicleId.get(String(r.id));
      if (linkedAppraisal) {
        // Vehicle commercial/stock fields take precedence; appraisal client/valuation fields remain available
        merged.push({
          ...linkedAppraisal,
          ...r,
          // Preserve appraisal valuation_data if vehicle does not carry its own finalOffer
          valuation_data:
            r.valuation_data?.finalOffer !== undefined
              ? r.valuation_data
              : linkedAppraisal.valuation_data ?? r.valuation_data,
        });
        continue;
      }
    }
    merged.push(r);
  }

  return merged;
}

