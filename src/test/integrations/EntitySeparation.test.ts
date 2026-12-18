import { describe, it, expect } from 'vitest';
import {
  buildCleanAppraisalDoc,
  buildVehicleDocFromAppraisal,
  classifyLegacyDoc,
  COLLECTION_APPRAISALS,
  COLLECTION_RENTING,
  COLLECTION_VEHICLES,
  getEntityCollection,
  rentingOfferToReportRecord,
} from '../../lib/entityModel';
import {
  isCompraRecord,
  isRentingRecord,
  isStockRecord,
  isTasacionRecord,
} from '../../lib/vehicleTabs';
import { esFichaDeStock } from '../../lib/matriculaUnica';
import {
  listAppraisalsForUser,
  queryAppraisalsPage,
} from '../../server/appraisalsRepository';
import {
  camposCompraStock,
  camposRenting,
  camposTasacion,
  DEFAULT_FIELDS,
  getFieldEntity,
  INTERNAL_EXCLUDED_DYNAMIC_KEYS,
  mergeFieldsConfig,
  seccionFichaRenting,
  seccionFichaTasacion,
  UI_CONTROL_ONLY_KEYS,
} from '../../components/ReportCustomizer';
import { formatReportFieldValue } from '../../components/reports/reportValueFormatter';
import { getReportNumericValue } from '../../utils/reportNumbers';

describe('Separación física de entidades (Tasaciones / Vehículos / Renting)', () => {
  describe('entityModel: clasificación y división de documentos legacy', () => {
    it('clasifica correctamente tasaciones puras, vehículos puros, tasaciones compradas (both) y renting', () => {
      expect(classifyLegacyDoc('abc1', { car_type: 'TASACION', status: 'tasado', bought: false })).toBe('tasacion');
      expect(classifyLegacyDoc('abc2', { car_type: '', status: 'tasado', bought: false })).toBe('tasacion');
      expect(classifyLegacyDoc('abc3', { car_type: 'RENTING', status: 'tasado', bought: false })).toBe('renting');
      expect(classifyLegacyDoc('abc4', { source: 'renting_gmail' })).toBe('renting');
      expect(classifyLegacyDoc('abc5', { car_type: 'ALD', sociedad: 'Ayvens', bought: true, status: 'comprado' })).toBe('vehiculo');
      expect(classifyLegacyDoc('stock_1234ABC', { car_type: 'COMPRA', bought: true, status: 'comprado' })).toBe('vehiculo');
      expect(
        classifyLegacyDoc('tas-comprada-1', {
          car_type: 'COMPRA',
          from_tasacion: true,
          bought: true,
          status: 'comprado',
          client_name: 'Juan Pérez',
          valuation_data: { finalOffer: 14500 },
        })
      ).toBe('both');
      expect(
        classifyLegacyDoc('tas-vendida-1', {
          car_type: 'TASACION',
          from_tasacion: true,
          status: 'vendido',
        })
      ).toBe('both');
    });

    it('al dividir una tasación comprada conserva el enlace bidireccional y separa campos propios', () => {
      const legacy = {
        plate: '1234ABC',
        brand_model: 'TOYOTA COROLLA',
        client_name: 'María López',
        client_phone: '600111222',
        valuation_data: { finalOffer: 15000, reconditioning: 500, otherExpenses: 0, observations: 'Buen estado' },
        photos: [{ id: 1, label: 'Frontal', url: 'https://img/1.jpg', isValid: true }],
        sociedad: 'AUTOBAFER',
        precio_compra_entrada: 15000,
        pvp_contado: 19900,
        portal_status: 'Visible',
        estado_venta: 'En venta',
        bought: true,
        status: 'comprado',
        from_tasacion: true,
      };

      const vehicleDoc = buildVehicleDocFromAppraisal('doc-99', legacy);
      const appraisalDoc = buildCleanAppraisalDoc('doc-99', legacy, 'doc-99');

      // Vehículo en `vehicles/doc-99`
      expect(vehicleDoc.entity_type).toBe('vehiculo');
      expect(vehicleDoc.source_appraisal_id).toBe('doc-99');
      expect(vehicleDoc.car_type).toBe('COMPRA');
      expect(vehicleDoc.pvp_contado).toBe(19900);
      expect(vehicleDoc.valor_tasacion).toBe(15000);
      expect(vehicleDoc.exposition_photos).toHaveLength(1);
      // Conservar siempre las fotos originales de tasación en `photos` de forma independiente
      expect(vehicleDoc.photos).toHaveLength(1);
      expect(vehicleDoc.photos[0].url).toBe('https://img/1.jpg');
      vehicleDoc.exposition_photos[0].url = 'https://img/maquetada.jpg';
      expect(vehicleDoc.photos[0].url).toBe('https://img/1.jpg');
      expect(vehicleDoc.client_name).toBeUndefined();
      expect(vehicleDoc.signatures).toBeUndefined();

      // Si overrides pasa photos vacío o solo huecos sin URL, sigue conservando sourceData.photos
      const withEmptyOverrides = buildVehicleDocFromAppraisal('doc-99', legacy, {
        photos: [],
        exposition_photos: [{ id: 10, label: 'Maquetada', url: 'https://img/maq.jpg', isValid: true }],
      });
      expect(withEmptyOverrides.photos).toHaveLength(1);
      expect(withEmptyOverrides.photos[0].url).toBe('https://img/1.jpg');

      const withNullSlotsOverrides = buildVehicleDocFromAppraisal('doc-99', legacy, {
        photos: [{ id: 1, label: 'Frontal', url: null, isValid: false }],
      });
      expect(withNullSlotsOverrides.photos).toHaveLength(1);
      expect(withNullSlotsOverrides.photos[0].url).toBe('https://img/1.jpg');

      // Tasación histórica en `appraisals/doc-99`
      expect(appraisalDoc.entity_type).toBe('tasacion');
      expect(appraisalDoc.car_type).toBe('TASACION');
      expect(appraisalDoc.vehicle_id).toBe('doc-99');
      expect(appraisalDoc.bought).toBe(true);
      expect(appraisalDoc.status).toBe('comprado');
      expect(appraisalDoc.client_name).toBe('María López');
      expect(appraisalDoc.pvp_contado).toBeUndefined();
      expect(appraisalDoc.sociedad).toBeUndefined();
    });

    it('enruta cada registro a su colección propietaria', () => {
      expect(getEntityCollection({ entity_type: 'vehiculo', car_type: 'COMPRA' })).toBe(COLLECTION_VEHICLES);
      expect(getEntityCollection({ _collection: 'vehicles' })).toBe(COLLECTION_VEHICLES);
      expect(getEntityCollection({ entity_type: 'tasacion', bought: true })).toBe(COLLECTION_APPRAISALS);
      expect(getEntityCollection({ entity_type: 'renting' })).toBe(COLLECTION_RENTING);
      expect(getEntityCollection({ car_type: 'ALD' })).toBe(COLLECTION_VEHICLES);
      expect(getEntityCollection({ car_type: 'TASACION' })).toBe(COLLECTION_APPRAISALS);
    });
  });

  describe('vehicleTabs + appraisalsRepository: cero colisiones con mismo ID en appraisals y vehicles', () => {
    it('mantiene separados una tasación comprada (`appraisals/id1`) y su vehículo (`vehicles/id1`)', async () => {
      const tasacionDoc = {
        id: 'id1',
        data: () => ({
          _collection: 'appraisals',
          entity_type: 'tasacion',
          car_type: 'TASACION',
          plate: '1234ABC',
          brand_model: 'TOYOTA C-HR',
          bought: true,
          status: 'comprado',
          vehicle_id: 'id1',
          user_id: 'u1',
          created_at: '2026-11-20T10:00:00Z',
        }),
      };
      const vehiculoDoc = {
        id: 'id1',
        data: () => ({
          _collection: 'vehicles',
          entity_type: 'vehiculo',
          car_type: 'COMPRA',
          plate: '1234ABC',
          brand_model: 'TOYOTA C-HR',
          bought: true,
          status: 'comprado',
          source_appraisal_id: 'id1',
          sociedad: 'AUTOBAFER',
          pvp_contado: 24900,
          user_id: 'u1',
          created_at: '2026-11-20T10:05:00Z',
        }),
      };

      expect(isTasacionRecord(tasacionDoc.data())).toBe(true);
      expect(isStockRecord(tasacionDoc.data())).toBe(false);
      expect(isCompraRecord(tasacionDoc.data())).toBe(false);
      expect(esFichaDeStock(tasacionDoc.data())).toBe(false);

      expect(isTasacionRecord(vehiculoDoc.data())).toBe(false);
      expect(isStockRecord(vehiculoDoc.data())).toBe(true);
      expect(isCompraRecord(vehiculoDoc.data())).toBe(true);
      expect(esFichaDeStock(vehiculoDoc.data())).toBe(true);

      const all = await listAppraisalsForUser(
        { uid: 'admin-1', role: 'admin' },
        { admin: { view_all_appraisals: true, view_ald: true, view_compras: true, view_renting: true } },
        {
          getAll: async () => [tasacionDoc, vehiculoDoc],
          getByField: async () => [],
        }
      );

      // Ambos documentos coexisten sin pisarse gracias a la clave compuesta `${_collection}:${id}`
      expect(all).toHaveLength(2);

      const pageTas = queryAppraisalsPage(all, { uid: 'admin-1', role: 'admin' }, null, { tab: 'appraisals', page: 1, pageSize: 10 });
      const pageStock = queryAppraisalsPage(all, { uid: 'admin-1', role: 'admin' }, null, { tab: 'ald', page: 1, pageSize: 10 });
      const pageCompras = queryAppraisalsPage(all, { uid: 'admin-1', role: 'admin' }, null, { tab: 'compras', page: 1, pageSize: 10 });

      expect(pageTas.appraisals).toHaveLength(1);
      expect(pageTas.appraisals[0]._collection).toBe('appraisals');
      expect(pageStock.appraisals).toHaveLength(1);
      expect(pageStock.appraisals[0]._collection).toBe('vehicles');
      expect(pageCompras.appraisals).toHaveLength(1);
      expect(pageCompras.appraisals[0]._collection).toBe('vehicles');
      expect(pageStock.counts.tabs.appraisals).toBe(1);
      expect(pageStock.counts.tabs.ald).toBe(1);
      expect(pageStock.counts.tabs.compras).toBe(1);
    });
  });

  describe('Informes por entidad y soporte real de Renting (`renting_ofertas`)', () => {
    it('adapta una oferta de renting_ofertas a fila de informe con cuotas numéricas y texto formateado', () => {
      const row = rentingOfferToReportRecord({
        id: '9999RNT',
        matricula: '9999RNT',
        bastidor: 'VIN9999RNT',
        marca: 'TOYOTA',
        modelo: 'YARIS',
        version: 'ACTIVE TECH',
        color: 'BLANCO',
        fecha_matriculacion: '2025-06-01',
        anio: '2025',
        km: 12000,
        combustible: 'Híbrido',
        potencia_cv: 116,
        potencia_kw: 85,
        cilindrada_cc: 1490,
        caja_cambios: 'Automático',
        segmento: 'Utilitario',
        codigo_jato: 'JATO-1',
        pvp: 23500,
        precio_final: 21900,
        enlace: 'https://ayvens.example/9999RNT',
        cuotas: [
          { meses: 36, km_anio: 10000, cuota: 389 },
          { meses: 48, km_anio: 10000, cuota: 349 },
          { meses: 60, km_anio: 10000, cuota: 325 },
        ],
        fotos: [],
        estado: 'activo',
        proveedor: 'Ayvens',
        primera_carga: '2026-11-01T10:00:00Z',
        ultima_carga: '2026-11-27T08:00:00Z',
        fichero: 'Stock_271126.csv',
      });

      expect(isRentingRecord(row)).toBe(true);
      expect(isTasacionRecord(row)).toBe(false);
      expect(isStockRecord(row)).toBe(false);
      expect(row.renting_cuota_minima).toBe(325);
      expect(row.renting_cuota_36).toBe(389);
      expect(row.renting_cuota_48).toBe(349);
      expect(row.renting_cuota_60).toBe(325);
      expect(row.renting_num_cuotas).toBe(3);

      expect(getReportNumericValue('renting_cuota_minima', row, [])).toBe(325);
      expect(getReportNumericValue('renting_pvp', row, [])).toBe(23500);
      expect(
        formatReportFieldValue('renting_cuota_48', row as any, {
          usersMap: {},
          usersDelegationMap: {},
          reglasVencimiento: [],
          verFinanciero: true,
        })
      ).toContain('349');
    });

    it('agrupa limpiamente los campos de Tasaciones, Vehículos y Renting sin contaminar con claves internas', () => {
      const tasFields = camposTasacion(DEFAULT_FIELDS);
      const vehFields = camposCompraStock(DEFAULT_FIELDS);
      const rentFields = camposRenting(DEFAULT_FIELDS);

      expect(tasFields.some((f) => f.key === 'client_name')).toBe(true);
      expect(tasFields.some((f) => f.key === 'final_offer')).toBe(true);
      expect(tasFields.some((f) => f.key === 'renting_cuota_minima')).toBe(false);

      expect(vehFields.some((f) => f.key === 'pvp_contado')).toBe(true);
      expect(vehFields.some((f) => f.key === 'margen')).toBe(true);
      expect(vehFields.some((f) => f.key === 'client_name')).toBe(false);

      expect(rentFields.some((f) => f.key === 'renting_cuota_minima')).toBe(true);
      expect(rentFields.some((f) => f.key === 'renting_proveedor')).toBe(true);
      expect(rentFields.some((f) => f.key === 'final_offer')).toBe(false);

      expect(seccionFichaTasacion('client_name')).toBe('Datos del Cliente');
      expect(seccionFichaRenting('renting_cuota_48')).toBe('Precios y Cuotas');
      expect(getFieldEntity({ key: 'renting_cuota_36' })).toBe('renting');
      expect(UI_CONTROL_ONLY_KEYS.has('filter_search')).toBe(true);
      expect(INTERNAL_EXCLUDED_DYNAMIC_KEYS.has('entity_type')).toBe(true);
      expect(INTERNAL_EXCLUDED_DYNAMIC_KEYS.has('source_appraisal_id')).toBe(true);

      // Retrocompatibilidad de presets guardados
      const merged = mergeFieldsConfig([{ key: 'plate', visible: true, filterable: true }]);
      expect(merged.find((f) => f.key === 'plate')?.visible).toBe(true);
      expect(merged.some((f) => f.key === 'renting_cuota_minima')).toBe(true);
    });
  });
});
