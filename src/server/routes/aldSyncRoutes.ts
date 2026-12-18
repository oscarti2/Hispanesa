import type express from 'express';
import axios from 'axios';
import cron, { type ScheduledTask } from 'node-cron';
import { XMLParser } from 'fast-xml-parser';
import { mencionaAyvens } from '../../lib/ayvens.js';
import { conHistoricoDeSociedad, SISTEMA_ALD } from '../../lib/historico.js';
import { getDerivedVersion } from '../../utils/versionUtils.js';
import { normalizeDateAndYear } from './xmlExportRoutes.js';

export interface AldSyncRoutesDeps {
  requireAdmin: express.RequestHandler;
  cronTasks: Record<string, ScheduledTask>;
  isBootGracePeriod: () => boolean;
  getUseAdminSdk: () => boolean;
  getRequestRestClient: (reqOverride?: any) => any;
  getClientDb: () => Promise<any>;
  getClientAuthInstance: () => any;
  requestAuthStorage: { getStore: () => { idToken: string; uid?: string } | undefined };
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  runBulkWrite?: <T>(fn: () => Promise<T>) => Promise<T>;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: any, reqOverride?: any) => Promise<void>;
  safeAddDoc: (collectionName: string, data: any, reqOverride?: any) => Promise<string>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
  safeDeleteDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<void>;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
});

export function isTransientAldFeedError(err: any): boolean {
  if (!err) return false;
  const status = err?.response?.status;
  if (status === 429 || (typeof status === 'number' && status >= 400 && status < 500)) {
    return false;
  }
  if (status === 502 || status === 503 || status === 504) {
    return true;
  }
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  if (['ECONNABORTED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'ERR_BAD_RESPONSE'].includes(code)) {
    return true;
  }
  const msg = `${err?.message || ''} ${err?.cause?.message || ''}`.toLowerCase();
  return (
    msg.includes('aborted') ||
    msg.includes('timeout') ||
    msg.includes('socket hang up') ||
    msg.includes('econnreset') ||
    msg.includes('unexpected end of file')
  );
}

export async function fetchAldFeedXmlWithRetry(
  url: string,
  opts: {
    httpGet?: typeof axios.get;
    maxAttempts?: number;
    timeoutMs?: number;
    retryDelaysMs?: number[];
  } = {}
): Promise<string> {
  const httpGet = opts.httpGet || axios.get;
  const maxAttempts = opts.maxAttempts ?? 3;
  const timeoutMs = opts.timeoutMs ?? 90000;
  const defaultDelays = process.env.NODE_ENV === 'test' ? [0, 0] : [2000, 5000];
  const retryDelaysMs = opts.retryDelaysMs ?? defaultDelays;

  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await httpGet(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'application/xml, text/xml, */*',
        },
        timeout: timeoutMs,
      });
      return typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
    } catch (err: any) {
      lastErr = err;
      if (attempt < maxAttempts && isTransientAldFeedError(err)) {
        const delayMs = retryDelaysMs[attempt - 1] ?? 2000;
        console.warn(`[ALD] Transient feed download error (attempt ${attempt}/${maxAttempts}): ${err?.message || err}. Retrying in ${delayMs}ms...`);
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export function isAyvensVehicle(data: any): boolean {
  if (!data) return false;
  if (data.car_type === 'RENTING' || data.source === 'renting_gmail') return false;
  const socNorm = String(data.sociedad || '').trim().toLowerCase();
  if (socNorm) {
    return socNorm === 'ayvens' || socNorm.startsWith('ayvens ') || socNorm === 'ald';
  }
  if (data.car_type === 'ALD') return true;
  if (data.client_name === 'ALD Automotive' || data.client_name === 'Ayvens') return true;
  if (data.car_features?.supplier === 'Ayvens' || data.car_features?.store === 'Ayvens' || data.car_features?.supplier === 'ALD') {
    return true;
  }
  if (mencionaAyvens(data.observations)) return true;
  if (mencionaAyvens(data.valuation_data?.observations)) return true;
  return false;
}

export function getVehicleManuallyModifiedFields(docData: any): Set<string> {
  const modified = new Set<string>();
  if (!docData) return modified;

  const addFieldWithAliases = (field: string) => {
    if (!field) return;
    const clean = field.trim();
    modified.add(clean);
    if (clean === 'pvp_contado' || clean === 'sale_price' || clean === 'price') {
      modified.add('pvp_contado');
      modified.add('sale_price');
      modified.add('price');
      modified.add('finalOffer');
    }
    if (clean === 'ubicacion' || clean === 'location') {
      modified.add('ubicacion');
      modified.add('location');
    }
    if (clean === 'km' || clean === 'kilometros') {
      modified.add('km');
      modified.add('kilometros');
    }
    if (clean === 'fuel' || clean === 'combustible') {
      modified.add('fuel');
      modified.add('combustible');
    }
    if (clean === 'plate' || clean === 'matricula') {
      modified.add('plate');
      modified.add('matricula');
    }
    if (clean === 'status' || clean === 'estado') {
      modified.add('status');
      modified.add('estado');
    }
    if (clean === 'precio_compra' || clean === 'precio_compra_entrada') {
      modified.add('precio_compra');
      modified.add('precio_compra_entrada');
    }
    if (clean === 'trim_level' || clean === 'version') {
      modified.add('trim_level');
      modified.add('version');
    }
  };

  if (Array.isArray(docData.manually_modified_fields)) {
    docData.manually_modified_fields.forEach((f: any) => {
      if (typeof f === 'string') addFieldWithAliases(f);
    });
  }

  if (Array.isArray(docData.vehicle_history)) {
    docData.vehicle_history.forEach((entry: any) => {
      if (!entry) return;
      const userName = String(entry.user_name || '').toLowerCase();
      const userId = String(entry.user_id || '').toLowerCase();
      const isSystem =
        userName.includes('sistema ald') ||
        userName.includes('sincronización de stock') ||
        userName.includes('sincronizacion de stock') ||
        userName.includes('cron') ||
        userName.includes('sistema') ||
        userId === 'system' ||
        userId === 'cron' ||
        userId === 'admin-system-uid';
      if (!isSystem && entry.changes && typeof entry.changes === 'object') {
        Object.keys(entry.changes).forEach((k) => addFieldWithAliases(k));
      }
    });
  }

  return modified;
}

export function registerAldSyncRoutes(app: express.Express, deps: AldSyncRoutesDeps) {
  const {
    requireAdmin,
    cronTasks,
    isBootGracePeriod,
    getUseAdminSdk,
    getRequestRestClient,
    getClientDb,
    getClientAuthInstance,
    requestAuthStorage,
    runWithReqAuth,
    safeGetDoc,
    safeGetDocs,
    safeSetDoc,
    safeAddDoc,
    safeUpdateDoc,
    safeDeleteDoc,
  } = deps;
  const runBulkWrite = deps.runBulkWrite || (<T>(fn: () => Promise<T>) => fn());

  let isAldSyncing = false;

  async function getAldConfig(reqOverride?: any) {
    const doc = await safeGetDoc('settings', 'ald_config', reqOverride);
    if (doc.exists) {
      return doc.data();
    }
    return {
      url: process.env.ALD_FEED_URL || '',
      schedules: ['0 0 * * *'],
      enabled: true,
    };
  }

  async function purgeSoldAyvensVehicles() {
    try {
      const snap = await safeGetDocs('vehicles');
      let count = 0;
      for (const doc of snap.docs) {
        const data = doc.data();
        if (data.status === 'vendido' && isAyvensVehicle(data)) {
          await safeDeleteDoc('vehicles', doc.id);
          count++;
          console.log(`[ALD] Purged sold Ayvens vehicle from DB: docId=${doc.id}`);
        }
      }
      if (count > 0) {
        console.log(`[ALD] Purged total ${count} sold Ayvens vehicles.`);
      }
    } catch (e) {
      console.error('[ALD] Error during purgeSoldAyvensVehicles:', e);
    }
  }

  async function syncAldData() {
    if (isAldSyncing) {
      console.log('[ALD] Sync already in progress, skipping duplicate execution.');
      return { success: true, processed: 0, message: 'Sincronización ya en curso' };
    }
    isAldSyncing = true;
    console.log('[ALD] Starting sync...');
    return runBulkWrite(async () => {
    try {
      if (!getUseAdminSdk() && !getRequestRestClient()) {
        await getClientDb();
      }
      const config = await getAldConfig();
      if (!config || !config.url) {
        console.error('[ALD] No URL configured for ALD sync');
        return { success: false, processed: 0, message: 'No URL configured' };
      }

      const xmlData = await fetchAldFeedXmlWithRetry(config.url);

      if (xmlData.includes('Rate exceeded') || xmlData.includes('Too Many Requests')) {
        throw new Error('El proveedor de Inventario Pro ha superado el límite de peticiones ("Rate exceeded"). Por favor, espere unos minutos antes de volver a sincronizar.');
      }

      const jsonObj = xmlParser.parse(xmlData);
      const vehicles = jsonObj?.root?.vehicle || jsonObj?.vehicles?.vehicle || jsonObj?.standard?.ad || jsonObj?.item || [];
      const vehicleList = Array.isArray(vehicles) ? vehicles : [vehicles];

      const existingSnap = await safeGetDocs('vehicles');
      const existingMap = new Map();
      const existingAldIdsMap = new Map();
      const existingManualStockIdsMap = new Map();
      const existingFullDocsMap = new Map();

      for (const doc of existingSnap.docs) {
        const data = doc.data();
        if (data.status === 'vendido' && isAyvensVehicle(data)) {
          await safeDeleteDoc('vehicles', doc.id);
          console.log(`[ALD] Sweep deleted existing sold Ayvens vehicle: docId=${doc.id}`);
          continue;
        }

        const vin = data.vin ? String(data.vin).trim().toUpperCase() : (data.car_features?.vin ? String(data.car_features.vin).trim().toUpperCase() : '');
        const plate = data.plate ? String(data.plate).trim().toUpperCase() : '';
        const car_type = data.car_type || 'TASACION';
        const isRenting = car_type === 'RENTING' || data.source === 'renting_gmail';

        existingFullDocsMap.set(doc.id, data);
        existingMap.set(doc.id, {
          vin,
          plate,
          car_type,
          purchase_option: data.purchase_option || '',
          bought: data.bought || false,
          bought_date: data.bought_date || '',
          isRenting,
        });

        if (!isRenting) {
          if (car_type === 'ALD') {
            if (vin && vin !== 'N/A' && vin.length >= 5) existingAldIdsMap.set(vin, doc.id);
            if (plate && plate !== 'N/A' && plate !== 'SIN MATRICULA' && plate.length >= 4) existingAldIdsMap.set(plate, doc.id);
          } else {
            if (vin && vin !== 'N/A' && vin.length >= 5) existingManualStockIdsMap.set(vin, doc.id);
            if (plate && plate !== 'N/A' && plate !== 'SIN MATRICULA' && plate.length >= 4) existingManualStockIdsMap.set(plate, doc.id);
          }
        }
      }

      const processedDocIds = new Set();

      for (const v of vehicleList) {
        if (!v) continue;
        const vin = v.vin || v.chassis || v.frame_number || '';
        const plate = v.plate || v.numberplate || v.registration || v.license_plate || '';
        const brand = v.make || v.brand || '';
        const model = v.model || '';
        const version = v.version || v.variant || '';
        const km = parseInt(v.mileage || v.kms || v.km || '0');
        const price = parseFloat(v.price || '0');
        const fuel = v.fuel || v.fuel_type || 'Gasolina';
        const year = v.year || v.registration_year || '';

        const color = v.color || '';
        const doors = v.doors ? parseInt(v.doors) : 0;
        const transmission = v.transmission || v.gearbox || '';
        const power = v.power ? parseInt(v.power) : 0;
        const engine_size = v.engine_size ? parseInt(v.engine_size) : 0;
        const environmental_badge = v.environmental_badge || '';
        const bodytype = v.bodytype || '';
        const month = v.month || '';
        const content = v.content || v.observations || '';
        const interior_material = v.interior_material || '';
        const financed_price = v.financed_price ? parseFloat(v.financed_price) : 0;
        let store = v.store || v.dealername || '';
        if (typeof store === 'object' && store !== null) {
          store = (store as any)['#text'] || JSON.stringify(store);
        }
        store = String(store);

        let city = v.city || '';
        if (typeof city === 'object' && city !== null) {
          city = (city as any)['#text'] || JSON.stringify(city);
        }
        city = String(city);

        let region = v.region || '';
        if (typeof region === 'object' && region !== null) {
          region = (region as any)['#text'] || JSON.stringify(region);
        }
        region = String(region);

        const isAyvensFromFeed = () => {
          const storeName = store.toLowerCase();
          const contentDesc = content.toLowerCase();
          return mencionaAyvens(storeName) || mencionaAyvens(contentDesc);
        };

        if (!isAyvensFromFeed()) continue;

        const extraDetails = [
          color && `Color: ${color}`,
          doors && `Puertas: ${doors}`,
          transmission && `Transmisión: ${transmission}`,
          power && `Potencia: ${power} CV`,
          engine_size && `Cilindrada: ${engine_size} cc`,
          environmental_badge && `Distintivo: ${environmental_badge}`,
          bodytype && `Carrocería: ${bodytype}`,
          interior_material && `Tapicería: ${interior_material}`,
          store && `Concesionario: ${store}`,
          city && `Ciudad: ${city}`,
          region && `Región: ${region}`,
          month && year ? `Matriculación: ${month}/${year}` : null,
          financed_price ? `Precio financiado: ${financed_price}€` : null,
          content && `\nDescripción del concesionario:\n${content}`,
        ].filter(Boolean).join(' | ');

        const identifier = (vin || plate || '').trim();
        if (!identifier) continue;

        const normVin = vin ? vin.trim().toUpperCase() : '';
        const normPlate = plate ? plate.trim().toUpperCase() : '';

        let matchedDocId = null;
        if (normVin && existingAldIdsMap.has(normVin)) {
          matchedDocId = existingAldIdsMap.get(normVin);
        } else if (normPlate && existingAldIdsMap.has(normPlate)) {
          matchedDocId = existingAldIdsMap.get(normPlate);
        } else if (normVin && existingManualStockIdsMap.has(normVin)) {
          matchedDocId = existingManualStockIdsMap.get(normVin);
        } else if (normPlate && existingManualStockIdsMap.has(normPlate)) {
          matchedDocId = existingManualStockIdsMap.get(normPlate);
        }

        let extractedPhotos: any[] = [];
        if (v.pictures && v.pictures.picture) {
          const picList = Array.isArray(v.pictures.picture) ? v.pictures.picture : [v.pictures.picture];
          const filteredPicList = picList.slice(2);
          extractedPhotos = filteredPicList
            .map((p: any, idx: number) => ({
              id: String(idx + 1),
              url: typeof p === 'string' ? p : (p.picture_url || p.url || ''),
              type: 'exterior',
              description: `Foto ${idx + 1}`,
            }))
            .filter((p: any) => p.url);
        }

        const todayIsoStr = new Date().toISOString().split('T')[0];
        const rawRegInput = (month && year) ? `${month}/${year}` : (v.reg_date || v.registration_date || v.matriculacion || (year ? String(year) : ''));
        const { formattedDate: normalizedRegDate, year: normalizedYear } = normalizeDateAndYear(rawRegInput, year);

        const appraisalData = {
          brand_model: `${brand} ${model} ${version}`.trim().substring(0, 99),
          trim_level: version,
          version: version,
          plate: plate || '',
          vin: vin || '',
          km,
          fuel,
          year: normalizedYear || (year ? String(year) : ''),
          reg_date: normalizedRegDate || (month && year ? `${month}/${year}` : (year ? String(year) : '')),
          car_type: 'ALD',
          sociedad: 'Ayvens',
          status: 'comprado',
          bought: true,
          bought_date: todayIsoStr,
          estado_venta: 'En venta',
          portal_status: 'Visible',
          fecha_cambio_estado_venta: todayIsoStr,
          persona_cambio_estado_venta: 'Sincronización de Stock',
          user_id: requestAuthStorage.getStore()?.uid || getClientAuthInstance()?.currentUser?.uid || 'admin-system-uid',
          userId: requestAuthStorage.getStore()?.uid || getClientAuthInstance()?.currentUser?.uid || 'admin-system-uid',
          username: 'Sistema ALD',
          client_name: 'ALD Automotive',
          client_phone: 'N/A',
          client_email: '',
          publish_in_portals: false,
          color: color || '',
          doors: doors ? String(doors) : '',
          transmission: transmission || '',
          cv: power ? `${power} CV` : '',
          engine_cc: engine_size ? String(engine_size) : '',
          carroceria: bodytype || '',
          location: [store, city, region].filter(Boolean).join(' - ') || store || city || region || '',
          interior: interior_material || '',
          car_features: {
            brand,
            model,
            version,
            trim_level: version,
            year: normalizedYear || (year ? String(year) : ''),
            reg_date: normalizedRegDate || (month && year ? `${month}/${year}` : (year ? String(year) : '')),
            registration_date: normalizedRegDate || (month && year ? `${month}/${year}` : (year ? String(year) : '')),
            color,
            doors,
            transmission,
            power,
            engine_size,
            environmental_badge,
            bodytype,
            interior_material,
            store,
            city,
            region,
            price,
            financed_price,
          },
          valuation_data: {
            finalOffer: price,
            observations: `Sincronizado desde ALD.\n\nDatos adicionales extraídos:\n${extraDetails}`,
          },
          pvp_contado: price,
          sale_price: price,
          precio_financiado: financed_price || 0,
          updated_at: new Date(),
          vehicle_condition: 'Vehiculo Ocasion',
        };

        if (matchedDocId) {
          processedDocIds.add(matchedDocId);
          const existingInfo = existingMap.get(matchedDocId);
          if (existingInfo && existingInfo.car_type && existingInfo.car_type !== 'ALD' && !existingInfo.isRenting) {
            console.log(`[ALD] Skipping overwrite of vehicle: ${identifier} (docId: ${matchedDocId}) because it is a manual ${existingInfo.car_type}`);
            continue;
          }

          const existingDocData = existingFullDocsMap.get(matchedDocId) || {};
          const manuallyModified = getVehicleManuallyModifiedFields(existingDocData);
          const updatePayload: any = {};

          const syncDirectFields = [
            'brand_model', 'plate', 'vin', 'km', 'fuel',
            'year', 'reg_date', 'color', 'doors', 'transmission', 'cv', 'engine_cc',
            'carroceria', 'location', 'interior', 'pvp_contado', 'sale_price', 'precio_financiado',
          ];

          syncDirectFields.forEach((field) => {
            if (manuallyModified.has(field)) {
              if (existingDocData[field] !== undefined) updatePayload[field] = existingDocData[field];
            } else {
              const newVal = (appraisalData as any)[field];
              if (newVal !== undefined && newVal !== null && newVal !== '') {
                updatePayload[field] = newVal;
              } else if (existingDocData[field] !== undefined) {
                updatePayload[field] = existingDocData[field];
              }
            }
          });

          if (manuallyModified.has('trim_level')) {
            if (existingDocData.trim_level) updatePayload.trim_level = existingDocData.trim_level;
          } else {
            updatePayload.trim_level = version || existingDocData.trim_level || getDerivedVersion(existingDocData) || getDerivedVersion(appraisalData) || '';
          }

          const hasManualPhotos =
            manuallyModified.has('photos') ||
            manuallyModified.has('exposition_photos') ||
            (Array.isArray(existingDocData.photos) && existingDocData.photos.length > 0 && !existingDocData.photos[0]?.url?.includes('online.ayvens.es'));
          if (hasManualPhotos) {
            if (existingDocData.photos) updatePayload.photos = existingDocData.photos;
            if (existingDocData.exposition_photos) updatePayload.exposition_photos = existingDocData.exposition_photos;
          } else if (extractedPhotos.length > 0) {
            updatePayload.exposition_photos = extractedPhotos;
            updatePayload.photos = [];
          }

          const existingFeatures = existingDocData.car_features || {};
          const incomingFeatures = appraisalData.car_features || {};
          const mergedFeatures: any = { ...existingFeatures };

          Object.keys(incomingFeatures).forEach((k) => {
            const isManual = manuallyModified.has(k) || manuallyModified.has(`car_features.${k}`) || manuallyModified.has('car_features');
            if (!isManual) {
              const val = (incomingFeatures as any)[k];
              if (val !== undefined && val !== null && val !== '') mergedFeatures[k] = val;
            }
          });
          if (normalizedRegDate && !manuallyModified.has('reg_date')) {
            mergedFeatures.reg_date = normalizedRegDate;
            mergedFeatures.registration_date = normalizedRegDate;
            if (normalizedYear && !manuallyModified.has('year')) mergedFeatures.year = normalizedYear;
          }
          updatePayload.car_features = mergedFeatures;

          const existingValuation = existingDocData.valuation_data || {};
          const isManualPrice =
            manuallyModified.has('pvp_contado') ||
            manuallyModified.has('sale_price') ||
            manuallyModified.has('price') ||
            manuallyModified.has('finalOffer');
          updatePayload.valuation_data = {
            ...existingValuation,
            finalOffer: isManualPrice ? (existingValuation.finalOffer ?? existingDocData.pvp_contado ?? price) : price,
            observations: existingValuation.observations || appraisalData.valuation_data.observations,
          };

          if (manuallyModified.has('status')) {
            updatePayload.status = existingDocData.status;
            if (existingDocData.bought !== undefined) updatePayload.bought = existingDocData.bought;
          } else if (existingDocData.status === 'tasado' || !existingDocData.status) {
            updatePayload.status = 'comprado';
            updatePayload.bought = true;
            if (!existingDocData.bought_date) updatePayload.bought_date = todayIsoStr;
          } else {
            updatePayload.status = existingDocData.status;
            if (existingDocData.bought !== undefined) updatePayload.bought = existingDocData.bought;
          }

          if (manuallyModified.has('estado_venta')) {
            updatePayload.estado_venta = existingDocData.estado_venta;
          } else {
            updatePayload.estado_venta = (!existingDocData.estado_venta || existingDocData.estado_venta === 'Visible') ? 'En venta' : existingDocData.estado_venta;
          }

          if (manuallyModified.has('portal_status')) {
            updatePayload.portal_status = existingDocData.portal_status;
          } else {
            updatePayload.portal_status = existingDocData.portal_status || 'Visible';
          }

          const preservedFields = [
            'checklist', 'vehicle_history', 'manually_modified_fields',
            'precio_compra', 'precio_compra_entrada', 'gastos_cuotas_seguros',
            'peritacion_danos', 'descuento_financiacion', 'iva', 'promociones_desc_financiar',
            'seller_user_id', 'sale_type', 'additional_products', 'fecha_factura_venta',
            'fecha_provisional_circulacion', 'reservation_date', 'reservation_seller_id',
          ];
          for (const f of preservedFields) {
            if (existingDocData[f]) updatePayload[f] = existingDocData[f];
          }
          if (manuallyModified.has('sociedad')) {
            if (existingDocData.sociedad !== undefined) updatePayload.sociedad = existingDocData.sociedad;
          } else {
            updatePayload.sociedad = existingDocData.sociedad || 'Ayvens';
          }
          if (existingDocData.is_reserved !== undefined) updatePayload.is_reserved = existingDocData.is_reserved;

          updatePayload.entity_type = 'vehiculo';
          updatePayload.updated_at = new Date();
          await safeUpdateDoc('vehicles', matchedDocId, conHistoricoDeSociedad(existingDocData, updatePayload, SISTEMA_ALD));
          console.log(`[ALD] Updated vehicle: ${identifier} (docId: ${matchedDocId}) with changes from feed (respecting manual edits)`);
        } else {
          const newDocId = await safeAddDoc('vehicles', {
            ...appraisalData,
            entity_type: 'vehiculo',
            created_at: new Date(),
            checklist: {
              mechanical: {},
              bodywork: {},
              observations: 'Sincronizado desde ALD',
              tires: { frontLeft: 100, frontRight: 100, rearLeft: 100, rearRight: 100 },
            },
            exposition_photos: extractedPhotos,
            photos: [],
            damage_photos: [],
          });
          console.log(`[ALD] Added new vehicle: ${identifier} (docId: ${newDocId})`);
          if (newDocId) {
            if (vin && vin.length >= 5) existingAldIdsMap.set(vin.trim().toUpperCase(), newDocId);
            if (plate && plate.length >= 4) existingAldIdsMap.set(plate.trim().toUpperCase(), newDocId);
            existingMap.set(newDocId, { vin: vin.trim().toUpperCase(), plate: plate.trim().toUpperCase(), car_type: 'ALD', isRenting: false });
            processedDocIds.add(newDocId);
          }
        }
      }

      for (const [docId, info] of existingMap.entries()) {
        if (info.car_type === 'ALD' && !info.isRenting && !processedDocIds.has(docId)) {
          const fullData = existingFullDocsMap.get(docId);
          if (isAyvensVehicle(fullData)) {
            await safeDeleteDoc('vehicles', docId);
            console.log(`[ALD] Ayvens vehicle no longer in feed, deleted: docId=${docId} plate=${info.plate}`);
          } else {
            await safeUpdateDoc('vehicles', docId, conHistoricoDeSociedad(fullData, {
              status: 'vendido',
              updated_at: new Date(),
            }, SISTEMA_ALD));
            console.log(`[ALD] Vehicle no longer in feed, marked as vendido: docId=${docId} plate=${info.plate}`);
          }
        }
      }

      await purgeSoldAyvensVehicles();

      const nowIso = new Date().toISOString();
      await safeSetDoc('settings', 'ald_config', { last_sync: nowIso }, { merge: true });
      console.log('[ALD] Sync completed successfully at', nowIso);
      return { success: true, processed: vehicleList.length };
    } catch (err: any) {
      console.error('[ALD] Sync error:', err);
      if (axios.isAxiosError(err) && err.response) {
        const respData = typeof err.response.data === 'string' ? err.response.data : JSON.stringify(err.response.data || {});
        if (err.response.status === 429 || respData.includes('Rate exceeded')) {
          throw new Error('El proveedor de Inventario Pro ha superado el límite de peticiones ("Rate exceeded"). Por favor, espere unos minutos antes de volver a intentar.');
        }
        throw new Error(`Error del servidor de Inventario Pro (${err.response.status}): ${respData.slice(0, 150)}`);
      }
      throw err;
    } finally {
      isAldSyncing = false;
    }
    });
  }

  function stopAldCronTasks() {
    for (const key of Object.keys(cronTasks)) {
      if (key.startsWith('ald_sync_')) {
        cronTasks[key].stop();
        delete cronTasks[key];
      }
    }
  }

  function updateAldSchedules(schedules: string[]) {
    stopAldCronTasks();

    schedules.forEach((sched, index) => {
      try {
        cronTasks[`ald_sync_${index}`] = cron.schedule(sched, () => {
          if (isBootGracePeriod()) {
            console.log(`[CRON] Skipped ALD sync (${sched}) during server startup grace period.`);
            return;
          }
          console.log(`[CRON] Executing scheduled ALD sync: ${sched}`);
          syncAldData().catch((e) => console.error('[CRON] Scheduled ALD sync failed:', e));
        });
        console.log(`[CRON] Scheduled ALD sync: ${sched}`);
      } catch (e) {
        console.error(`[CRON] Invalid cron expression: ${sched}`, e);
      }
    });
  }

  async function initializeAldSync() {
    try {
      const config = await getAldConfig();
      if (config && config.enabled && config.schedules) {
        updateAldSchedules(config.schedules);
        console.log('[ALD] Cron schedules initialized from DB');
      }
    } catch (err) {
      console.error('[ALD] Failed to initialize cron schedules from DB:', err);
    }
  }

  // ALD API Routes
  app.get('/api/ald/settings', async (req, res) => {
    try {
      const config = await getAldConfig(req);
      const uid = (req as any).user?.uid;
      let isAdminUser = false;
      if (uid) {
        const userDoc = await safeGetDoc('users', uid, req).catch(() => ({ exists: false, data: () => null }));
        isAdminUser = userDoc.exists && userDoc.data()?.role === 'admin';
      }
      if (isAdminUser) {
        return res.json(config);
      }
      // Hide tokenized feed URL from non-admin callers (they only need last_sync / enabled)
      const { url: _hiddenUrl, ...safePublicConfig } = config || {};
      res.json(safePublicConfig);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/ald/settings', requireAdmin, async (req, res) => {
    try {
      const { url, schedules, enabled } = req.body;
      if (!url) {
        return res.status(400).json({ error: 'La URL del feed es obligatoria' });
      }

      await safeSetDoc('settings', 'ald_config', {
        url,
        schedules: schedules || [],
        enabled: enabled ?? true,
        updated_at: new Date(),
      }, { merge: true }, req);

      if (enabled && schedules && Array.isArray(schedules) && schedules.length > 0) {
        updateAldSchedules(schedules);
      } else {
        stopAldCronTasks();
      }

      res.json({ success: true });
    } catch (err: any) {
      console.error('[ALD] FATAL ERROR saving settings:', err);
      res.status(500).json({
        error: 'Error interno al guardar la configuración',
        details: err.message || String(err),
      });
    }
  });

  app.post('/api/ald/sync', requireAdmin, async (req, res) => {
    try {
      const result = await runWithReqAuth(req, () => syncAldData());
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message || 'Error en la sincronización' });
    }
  });

  app.delete('/api/ald/all', requireAdmin, async (req, res) => {
    try {
      const result = await runWithReqAuth(req, async () => {
        const [vehiclesSnap, legacySnap] = await Promise.all([
          safeGetDocs('vehicles', [{ field: 'car_type', op: '==', value: 'ALD' }], req).catch(() => ({ docs: [] as any[] })),
          safeGetDocs('appraisals', [{ field: 'car_type', op: '==', value: 'ALD' }], req).catch(() => ({ docs: [] as any[] })),
        ]);

        let deletedCount = 0;
        for (const doc of vehiclesSnap?.docs || []) {
          await safeDeleteDoc('vehicles', doc.id, req);
          deletedCount++;
        }
        for (const doc of legacySnap?.docs || []) {
          await safeDeleteDoc('appraisals', doc.id, req);
          deletedCount++;
        }

        return { success: true, deletedCount };
      });
      res.json(result);
    } catch (err: any) {
      console.error('Error deleting all ALD appraisals:', err);
      res.status(500).json({ error: 'No se pudieron eliminar los vehículos ALD.', details: err.message });
    }
  });

  return {
    getAldConfig,
    purgeSoldAyvensVehicles,
    syncAldData,
    initializeAldSync,
    updateAldSchedules,
  };
}
