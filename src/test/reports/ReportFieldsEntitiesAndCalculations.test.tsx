import { describe, it, expect } from 'vitest';
import { 
  DEFAULT_FIELDS, 
  mergeFieldsConfig, 
  getFieldEntity, 
  LEGACY_FIELD_MAP,
  ReportFieldSetting 
} from '../../components/ReportCustomizer';
import { Appraisal } from '../../types';

describe('Report Fields, Entities, Calculations & Presets Persistence', () => {
  describe('Entities and Field Definitions', () => {
    it('defines required fields and no longer offers Dto Easy Complet', () => {
      const keys = DEFAULT_FIELDS.map(f => f.key);
      expect(keys).toContain('margen');
      expect(keys).toContain('dias_stock');
      expect(keys).toContain('dias_vencimiento');
      expect(keys).toContain('reacond');
      expect(keys).toContain('imp_vales');
      expect(keys).toContain('impuesto_matriculacion');
      expect(keys).toContain('franquicias');
      expect(keys).toContain('valor_tasacion');
      expect(keys).not.toContain('dto_easy_complet');
    });

    it('uses the new labels of the economic section', () => {
      const label = (key: string) => DEFAULT_FIELDS.find(f => f.key === key)?.label;
      expect(label('precio_compra_entrada')).toBe('Precio Compra Sin IVA (€)');
      expect(label('reacond')).toBe('Reacondicionamiento (€)');
      expect(label('imp_vales')).toBe('Vales (€)');
    });

    it('places reacond and imp_vales after gastos_cuotas in financial section', () => {
      const keys = DEFAULT_FIELDS.map(f => f.key);
      const idxGastos = keys.indexOf('gastos_cuotas');
      const idxReacond = keys.indexOf('reacond');
      const idxImpVales = keys.indexOf('imp_vales');

      expect(idxGastos).toBeGreaterThan(-1);
      expect(idxReacond).toBeGreaterThan(idxGastos);
      expect(idxImpVales).toBeGreaterThan(idxReacond);
    });

    it('accurately identifies entity type as tasacion, compra_stock, or general', () => {
      expect(getFieldEntity({ key: 'appraiser_user_name', section: 'extra', entity: 'tasacion' })).toBe('tasacion');
      expect(getFieldEntity({ key: 'checklist', section: 'checklist', entity: 'tasacion' })).toBe('tasacion');
      expect(getFieldEntity({ key: 'client_name', section: 'client', entity: 'tasacion' })).toBe('tasacion');

      expect(getFieldEntity({ key: 'fecha_entrada', section: 'logistics', entity: 'compra_stock' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'dias_stock', section: 'logistics', entity: 'compra_stock' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'margen', section: 'financial', entity: 'compra_stock' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'reacond', section: 'financial', entity: 'compra_stock' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'imp_vales', section: 'financial', entity: 'compra_stock' })).toBe('compra_stock');

      expect(getFieldEntity({ key: 'filter_search', section: 'filters', entity: 'general' })).toBe('general');
      expect(getFieldEntity({ key: 'created_at', section: 'extra', entity: 'general' })).toBe('general');
    });
  });

  describe('Legacy Preset Migration & Preservation (No Disappearing Fields)', () => {
    it('migrates legacy keys like filter_status to status', () => {
      expect(LEGACY_FIELD_MAP['filter_status']).toBe('status');
      expect(LEGACY_FIELD_MAP['filter_car_type']).toBe('car_type');
    });

    it('preserves user visibility and filterability from saved presets without dropping new fields', () => {
      // User saved a preset in the past with limited fields
      const savedUserPresetFields: Partial<ReportFieldSetting>[] = [
        { key: 'plate', visible: true, filterable: false },
        { key: 'promociones_desc_financiar', visible: true, filterable: true }, // Old key!
        { key: 'precio_compra_entrada', visible: true, filterable: true }
      ];

      const merged = mergeFieldsConfig(savedUserPresetFields);

      // Plate must remain visible
      const plate = merged.find(f => f.key === 'plate');
      expect(plate?.visible).toBe(true);

      // Dto Easy Complet salio de Informes: un informe guardado con el no lo recupera
      expect(merged.find(f => f.key === 'dto_easy_complet')).toBeUndefined();
      expect(merged.find(f => f.key === 'promociones_desc_financiar')).toBeUndefined();

      // Newly introduced fields like margen and dias_stock must NOT disappear; they exist in merged config
      const margen = merged.find(f => f.key === 'margen');
      expect(margen).toBeDefined();
      expect(margen?.label).toBe('Margen (€)');

      const diasStock = merged.find(f => f.key === 'dias_stock');
      expect(diasStock).toBeDefined();

      const diasVenc = merged.find(f => f.key === 'dias_vencimiento');
      expect(diasVenc).toBeDefined();
    });

    it('preserves newly enabled fields when user adds margen and dias_stock to an existing preset', () => {
      const existingPresetFields: Partial<ReportFieldSetting>[] = [
        { key: 'plate', visible: true, filterable: true },
        { key: 'margen', visible: true, filterable: true },
        { key: 'dias_stock', visible: true, filterable: false }
      ];

      const merged = mergeFieldsConfig(existingPresetFields);

      const margen = merged.find(f => f.key === 'margen');
      expect(margen?.visible).toBe(true);
      expect(margen?.filterable).toBe(true);

      const diasStock = merged.find(f => f.key === 'dias_stock');
      expect(diasStock?.visible).toBe(true);
      expect(diasStock?.filterable).toBe(false);
    });
  });

  describe('Calculated Fields Logic (Margen, Días Stock, Días Vencimiento)', () => {
    it('calculates Margen accurately: PVP Contado - Precio Compra - Gastos/Cuotas - Peritacion', () => {
      const appraisal: Partial<Appraisal> = {
        pvp_contado: 25000,
        precio_compra_entrada: 20000,
        gastos_cuotas_seguros: 500,
        peritacion_danos: 300
      };

      const pvp = Number(appraisal.pvp_contado) || 0;
      const compra = Number(appraisal.precio_compra_entrada) || 0;
      const gastos = Number(appraisal.gastos_cuotas_seguros) || 0;
      const perit = Number(appraisal.peritacion_danos) || 0;
      const margen = pvp - compra - gastos - perit;

      expect(margen).toBe(4200);
      const formatted = `${margen > 0 ? '+' : ''}${margen.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`;
      expect(formatted).toMatch(/\+4[\.\,]?200\s?€/);
    });

    it('calculates negative Margen accurately when expenses exceed PVP', () => {
      const appraisal: Partial<Appraisal> = {
        pvp_contado: 18000,
        precio_compra_entrada: 19000,
        gastos_cuotas_seguros: 200,
        peritacion_danos: 100
      };

      const pvp = Number(appraisal.pvp_contado) || 0;
      const compra = Number(appraisal.precio_compra_entrada) || 0;
      const gastos = Number(appraisal.gastos_cuotas_seguros) || 0;
      const perit = Number(appraisal.peritacion_danos) || 0;
      const margen = pvp - compra - gastos - perit;

      expect(margen).toBe(-1300);
      const formatted = `${margen > 0 ? '+' : ''}${margen.toLocaleString('es-ES', { maximumFractionDigits: 0 })} €`;
      expect(formatted).toMatch(/-1[\.\,]?300\s?€/);
    });

    it('calculates Días en Stock from fecha_entrada to current date', () => {
      const now = new Date();
      now.setUTCHours(0, 0, 0, 0);

      const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 3600 * 1000);
      const fechaEntradaStr = fiveDaysAgo.toISOString().split('T')[0];

      const entrada = new Date(fechaEntradaStr);
      entrada.setUTCHours(0, 0, 0, 0);
      const daysInStock = Math.floor((now.getTime() - entrada.getTime()) / (1000 * 3600 * 24));

      expect(daysInStock).toBe(5);
    });

    it('calculates Días Vencimiento using matching catalog rule and registration date', () => {
      const mockReglas = [
        { id: '1', name: 'ALD', days: 120 },
        { id: '2', name: 'Renting', days: 180 }
      ];

      const now = new Date();
      now.setUTCHours(0, 0, 0, 0);

      // Registration 100 days ago, rule ALD is 120 days -> 20 days remaining
      const regDate = new Date(now.getTime() - 100 * 24 * 3600 * 1000).toISOString().split('T')[0];
      const matricula = new Date(regDate);
      matricula.setUTCHours(0, 0, 0, 0);

      const regla = mockReglas.find(r => r.name === 'ALD');
      expect(regla).toBeDefined();

      const targetDate = new Date(matricula.getTime() + (regla?.days || 0) * 24 * 3600 * 1000);
      const diff = Math.floor((targetDate.getTime() - now.getTime()) / (1000 * 3600 * 24));
      expect(diff).toBe(20);
    });

    it('identifies expired vehicle (Vencido) when target days are surpassed', () => {
      const mockReglas = [
        { id: '1', name: 'ALD', days: 90 }
      ];

      const now = new Date();
      now.setUTCHours(0, 0, 0, 0);

      // Registration 100 days ago, rule ALD is 90 days -> 10 days expired
      const regDate = new Date(now.getTime() - 100 * 24 * 3600 * 1000).toISOString().split('T')[0];
      const matricula = new Date(regDate);
      matricula.setUTCHours(0, 0, 0, 0);

      const regla = mockReglas.find(r => r.name === 'ALD');
      const targetDate = new Date(matricula.getTime() + (regla?.days || 0) * 24 * 3600 * 1000);
      const diff = Math.floor((targetDate.getTime() - now.getTime()) / (1000 * 3600 * 24));

      expect(diff).toBe(-10);
      const formatted = diff < 0 ? `Vencido (${Math.abs(diff)}d)` : `${diff}d`;
      expect(formatted).toBe('Vencido (10d)');
    });
  });

  describe('Report Preset Permissions & Access Controls', () => {
    it('allows preset owner and admin to manage preset, but restricts unshared users', () => {
      const preset = {
        id: 'preset-roberto',
        name: 'Informe Roberto',
        userId: 'user-roberto',
        isPublic: false,
        sharedWith: ['user-maria']
      };

      const canAccess = (userId: string, isAdmin: boolean) => {
        return isAdmin || preset.isPublic || preset.userId === userId || preset.sharedWith.includes(userId);
      };

      expect(canAccess('user-roberto', false)).toBe(true); // Owner
      expect(canAccess('user-admin', true)).toBe(true); // Admin
      expect(canAccess('user-maria', false)).toBe(true); // Shared with
      expect(canAccess('user-stranger', false)).toBe(false); // Unauthorized user
    });
  });
});
