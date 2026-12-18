import { describe, it, expect } from 'vitest';
import {
  buildDynamicFieldsFromRecords,
  camposCompraStock,
  camposRenting,
  camposTasacion,
  getFieldEntity,
  isFieldSharedAcrossEntities,
  mergeFieldsConfig,
  type ReportFieldSetting,
} from '../../components/ReportCustomizer';
import { mergeLinkedRecordsForAllScope, stripUndefinedForFirestore } from '../../lib/reportEntityFields';

describe('Dynamic Report Entity Fields & 1:1 Legacy Presets Compatibility', () => {
  const sampleRecords = [
    {
      id: 'tas_only_1',
      _collection: 'appraisals',
      entity_type: 'tasacion',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      plate: '1111AAA',
      brand_model: 'TOYOTA YARIS',
      client_name: 'Ana Pérez',
      canal_captacion_tasacion: 'Web',
      valuation_data: { finalOffer: 12500 },
    },
    {
      id: 'veh_only_1',
      _collection: 'vehicles',
      entity_type: 'vehiculo',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
      plate: '2222BBB',
      brand_model: 'LEXUS UX',
      sociedad: 'AUTOBAFER',
      pvp_contado: 28900,
      codigo_subasta: 'SUB-2026-01',
      garantia_fabricante_codigo: 'GF-5',
    },
    {
      id: 'rent_only_1',
      _collection: 'renting_ofertas',
      entity_type: 'renting',
      car_type: 'RENTING',
      plate: '3333CCC',
      brand_model: 'TOYOTA COROLLA',
      renting_proveedor: 'Ayvens',
      renting_cuota_36: 399,
      campana_renting_id: 'R-2026',
      garantia_fabricante_codigo: 'GF-5',
    },
  ];

  it('infiere dinámicamente la entidad de campos nuevos a partir de la colección real sin hardcodeo', () => {
    const fields = buildDynamicFieldsFromRecords(sampleRecords);
    const byKey = new Map(fields.map((f) => [f.key, f]));

    // Campo solo en appraisals -> solo Tasaciones
    const tasCustom = byKey.get('canal_captacion_tasacion');
    expect(tasCustom).toBeDefined();
    expect(tasCustom?.entity).toBe('tasacion');
    expect(tasCustom?.entities).toEqual(['tasacion']);
    expect(isFieldSharedAcrossEntities(tasCustom!)).toBe(false);

    // Campo solo en vehicles -> solo Vehículos (Stock/Compras)
    const vehCustom = byKey.get('codigo_subasta');
    expect(vehCustom).toBeDefined();
    expect(vehCustom?.entity).toBe('compra_stock');
    expect(vehCustom?.entities).toEqual(['compra_stock']);
    expect(isFieldSharedAcrossEntities(vehCustom!)).toBe(false);

    // Campo solo en renting_ofertas -> solo Renting
    const rentCustom = byKey.get('campana_renting_id');
    expect(rentCustom).toBeDefined();
    expect(rentCustom?.entity).toBe('renting');
    expect(rentCustom?.entities).toEqual(['renting']);
    expect(isFieldSharedAcrossEntities(rentCustom!)).toBe(false);

    // Campo presente en vehicles y renting_ofertas -> compartido en ambas (no en Tasaciones)
    const sharedCustom = byKey.get('garantia_fabricante_codigo');
    expect(sharedCustom).toBeDefined();
    expect(sharedCustom?.entity).toBe('general');
    expect(sharedCustom?.entities).toEqual(['compra_stock', 'renting']);
    expect(isFieldSharedAcrossEntities(sharedCustom!)).toBe(true);

    // Filtrado por pestaña de entidad respeta exactamente la colección real
    const tasKeys = camposTasacion(fields).map((f) => f.key);
    const vehKeys = camposCompraStock(fields).map((f) => f.key);
    const rentKeys = camposRenting(fields).map((f) => f.key);

    expect(tasKeys).toContain('canal_captacion_tasacion');
    expect(tasKeys).not.toContain('codigo_subasta');
    expect(tasKeys).not.toContain('campana_renting_id');
    expect(tasKeys).not.toContain('garantia_fabricante_codigo');

    expect(vehKeys).toContain('codigo_subasta');
    expect(vehKeys).toContain('garantia_fabricante_codigo');
    expect(vehKeys).not.toContain('canal_captacion_tasacion');
    expect(vehKeys).not.toContain('campana_renting_id');

    expect(rentKeys).toContain('campana_renting_id');
    expect(rentKeys).toContain('garantia_fabricante_codigo');
    expect(rentKeys).not.toContain('canal_captacion_tasacion');
    expect(rentKeys).not.toContain('codigo_subasta');
  });

  it('un campo conocido sigue siendo solo de su entidad aunque aparezca en otra colección', () => {
    const recordsWithMotorInAppraisal = [
      ...sampleRecords,
      {
        id: 'tas_with_motor',
        _collection: 'appraisals',
        entity_type: 'tasacion',
        car_type: 'TASACION',
        motor: 'Híbrido 140H',
      },
    ];

    const fields = buildDynamicFieldsFromRecords(recordsWithMotorInAppraisal);
    const motorField = fields.find((f) => f.key === 'motor');
    expect(motorField?.entities).toEqual(['tasacion', 'compra_stock']);
    expect(isFieldSharedAcrossEntities(motorField!)).toBe(true);
    // Tasaciones y Vehículos son entidades independientes: Motor es de la ficha de Vehículos
    expect(camposTasacion(fields).some((f) => f.key === 'motor')).toBe(false);
    expect(camposCompraStock(fields).some((f) => f.key === 'motor')).toBe(true);
  });

  it('mantiene compatibilidad 1:1 con presets guardados de producción (incluyendo orden, alias legacy y campos dinámicos)', () => {
    const dynamicFields = buildDynamicFieldsFromRecords(sampleRecords);

    // Preset real tipo Informe_VO_Roberto + preset con fecha_recepcion + campo dinámico guardado
    const savedPreset: Partial<ReportFieldSetting>[] = [
      { key: 'sociedad', visible: true, filterable: false },
      { key: 'fecha_entrada', visible: true, filterable: false },
      { key: 'margen', visible: true, filterable: false },
      { key: 'dias_vencimiento', visible: true, filterable: false },
      { key: 'dias_stock', visible: true, filterable: false },
      { key: 'pvp_contado', visible: true, filterable: false },
      { key: 'pvp_financiado', visible: true, filterable: false },
      { key: 'estado_venta', visible: true, filterable: true },
      { key: 'tipo_vo', visible: true, filterable: true },
      { key: 'fecha_recepcion', visible: false, filterable: true }, // alias legacy en preset "prueba"
      { key: 'codigo_subasta', visible: true, filterable: true }, // campo dinámico de vehicles
      { key: 'campo_obsoleto_inexistente', visible: true, filterable: true },
    ];

    const merged = mergeFieldsConfig(savedPreset, dynamicFields);

    // Preserva exactamente el orden y visibilidad de columnas guardadas
    const visibleKeys = merged.filter((f) => f.visible).map((f) => f.key);
    expect(visibleKeys).toEqual([
      'sociedad',
      'fecha_entrada',
      'margen',
      'dias_vencimiento',
      'dias_stock',
      'pvp_contado',
      'pvp_financiado',
      'estado_venta',
      'tipo_vo',
      'codigo_subasta',
    ]);

    // Mapea alias legacy fecha_recepcion -> recepcion_fecha sin perder el filtro
    const recepcionFecha = merged.find((f) => f.key === 'recepcion_fecha');
    expect(recepcionFecha?.filterable).toBe(true);

    // Conserva el campo dinámico de vehicles con su entidad inferida
    const subasta = merged.find((f) => f.key === 'codigo_subasta');
    expect(subasta?.visible).toBe(true);
    expect(subasta?.filterable).toBe(true);
    expect(getFieldEntity(subasta!)).toBe('compra_stock');

    // Descarta campos obsoletos que no existen ni en defaults ni en Firestore
    expect(merged.some((f) => f.key === 'campo_obsoleto_inexistente')).toBe(false);
  });

  it('fusiona sin duplicados los pares vinculados appraisals/X + vehicles/X en el ámbito "todos" manteniendo 1:1', () => {
    const linkedAppraisal = {
      id: '73PXB6vihhlBxGlAlN9L',
      _collection: 'appraisals',
      entity_type: 'tasacion',
      car_type: 'TASACION',
      plate: '5315MBF',
      client_name: 'KINTO',
      status: 'comprado',
      bought: true,
      vehicle_id: '73PXB6vihhlBxGlAlN9L',
      valuation_data: { finalOffer: 14500 },
    };

    const linkedVehicle = {
      id: '73PXB6vihhlBxGlAlN9L',
      _collection: 'vehicles',
      entity_type: 'vehiculo',
      car_type: 'COMPRA',
      plate: '5315MBF',
      sociedad: 'AUTOBAFER',
      pvp_contado: 17990,
      estado_venta: 'En venta',
      ubicacion: 'CAMPA BURGOS',
      tipo_vo: 'VIR',
      status: 'comprado',
      bought: true,
      source_appraisal_id: '73PXB6vihhlBxGlAlN9L',
    };

    const allRaw = [...sampleRecords, linkedVehicle, linkedAppraisal];
    const unified = mergeLinkedRecordsForAllScope(allRaw);

    // 3 registros independientes + 1 par vinculado = 4 filas (nunca 5 duplicadas)
    expect(unified).toHaveLength(4);
    const mergedCar = unified.find((r) => r.id === '73PXB6vihhlBxGlAlN9L') as any;
    expect(mergedCar).toBeDefined();
    // Conserva datos comerciales/stock de `vehicles`
    expect(mergedCar.sociedad).toBe('AUTOBAFER');
    expect(mergedCar.pvp_contado).toBe(17990);
    expect(mergedCar.estado_venta).toBe('En venta');
    // Y también conserva datos de cliente/valoración de `appraisals` para presets unificados
    expect(mergedCar.client_name).toBe('KINTO');
    expect(mergedCar.valuation_data?.finalOffer).toBe(14500);

    // Mientras tanto, el descubrimiento de esquema sobre `allRaw` (sin fusionar) NO contamina entidades
    const fields = buildDynamicFieldsFromRecords(allRaw);
    expect(fields.find((f) => f.key === 'client_name')?.entities).toEqual(['tasacion']);
    expect(fields.find((f) => f.key === 'pvp_contado')?.entities).toEqual(['compra_stock']);
  });

  it('nunca emite propiedades con valor undefined en buildDynamicFieldsFromRecords y stripUndefinedForFirestore sanitiza payloads de Firestore', () => {
    const fields = buildDynamicFieldsFromRecords(sampleRecords);
    for (const f of fields) {
      for (const [k, v] of Object.entries(f)) {
        expect(v, `Campo ${f.key}.${k} no debe ser undefined para Firestore`).not.toBeUndefined();
      }
    }

    // UI control keys sin entidades observadas no deben llevar `entities: undefined`
    const searchField = fields.find((f) => f.key === 'filter_search')!;
    expect('entities' in searchField).toBe(false);

    // stripUndefinedForFirestore elimina undefined anidados pero preserva Date y sentinels (p. ej. serverTimestamp)
    class FakeFieldValue {
      readonly _methodName = 'serverTimestamp';
    }
    const tsSentinel = new FakeFieldValue();
    const now = new Date('2026-12-02T14:00:00Z');
    const sanitized = stripUndefinedForFirestore({
      name: 'Informe Test',
      optional: undefined,
      nested: { keep: 1, drop: undefined, arr: [{ a: 1, b: undefined }, undefined] },
      created_at: tsSentinel,
      when: now,
    });

    expect('optional' in sanitized).toBe(false);
    expect('drop' in sanitized.nested).toBe(false);
    expect(sanitized.nested.arr).toEqual([{ a: 1 }]);
    expect(sanitized.created_at).toBe(tsSentinel);
    expect(sanitized.when).toBe(now);
  });
});
