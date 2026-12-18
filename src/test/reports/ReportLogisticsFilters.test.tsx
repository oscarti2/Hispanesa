import { describe, it, expect } from 'vitest';
import { DEFAULT_FIELDS, mergeFieldsConfig } from '../../components/ReportCustomizer';
import { isFieldVisible } from '../../components/PrintAppraisal';
import { Appraisal } from '../../types';

describe('Report Logistics & Purchase Filters Tests', () => {
  describe('DEFAULT_FIELDS completeness for logistics and purchase', () => {
    it('must define logistics and purchase fields', () => {
      const fieldIds = DEFAULT_FIELDS.map(f => f.key);
      expect(fieldIds).toContain('sociedad');
      expect(fieldIds).toContain('fecha_entrada');
      expect(fieldIds).toContain('origen');
      expect(fieldIds).toContain('estado_coche');
      expect(fieldIds).toContain('ubicacion');
      expect(fieldIds).toContain('movimiento_destino');
      expect(fieldIds).toContain('persona_receptora');
      expect(fieldIds).toContain('estado_venta');
    });

    it('must default logistics fields to false for visible and filterable when no preset is selected', () => {
      const sociedadField = DEFAULT_FIELDS.find(f => f.key === 'sociedad');
      expect(sociedadField?.visible).toBe(false);
      expect(sociedadField?.filterable).toBe(false);

      const ubicacionField = DEFAULT_FIELDS.find(f => f.key === 'ubicacion');
      expect(ubicacionField?.visible).toBe(false);
      expect(ubicacionField?.filterable).toBe(false);
    });
  });

  describe('isFieldVisible Helper for logistics fields', () => {
    it('handles visibility states correctly', () => {
      const customConfig = [
        { key: 'sociedad', label: 'Sociedad Compradora', section: 'vehicle' as const, visible: false, filterable: false },
        { key: 'origen', label: 'Origen de Compra', section: 'vehicle' as const, visible: true, filterable: true }
      ];

      expect(isFieldVisible(customConfig, 'sociedad')).toBe(false);
      expect(isFieldVisible(customConfig, 'origen')).toBe(true);
      // fallback
      expect(isFieldVisible(customConfig, 'ubicacion')).toBe(true);
    });
  });

  describe('mergeFieldsConfig with new logistics fields', () => {
    it('includes newly added fields during merge', () => {
      const emptySavedFields: any[] = [];
      const merged = mergeFieldsConfig(emptySavedFields);
      
      expect(merged.length).toBe(DEFAULT_FIELDS.length);
      expect(merged.some(f => f.key === 'sociedad')).toBe(true);
      expect(merged.some(f => f.key === 'estado_venta')).toBe(true);
    });
  });
});
