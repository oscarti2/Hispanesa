import { describe, it, expect } from 'vitest';
import { DEFAULT_FIELDS, ReportFieldSetting, mergeFieldsConfig } from '../../components/ReportCustomizer';
import { generateAppraisalHtml, isFieldVisible } from '../../components/PrintAppraisal';
import { Appraisal } from '../../types';

const mockAppraisal: Appraisal = {
  id: 'test-report-config-123',
  client_name: 'Ana García',
  client_phone: '600123456',
  client_email: 'ana@example.com',
  client_dni: '87654321B',
  vn_delivery_date: '2026-08-01',
  plate: '5678XYZ',
  brand_model: 'Toyota Yaris Hybrid',
  km: 15000,
  fuel: 'Híbrido',
  reg_date: '2023-05-10',
  vin: 'VIN9876543210',
  trim_level: 'Active Tech',
  has_iva: true,
  tested: true,
  tested_by: 'Marta Tasadora',
  bought: false,
  checklist: {
    mechanical: { engine_oil: true },
    bodywork: {},
    tires: { frontLeft: 30, frontRight: 30, rearLeft: 30, rearRight: 30 }
  },
  photos: [],
  valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 15000, observations: 'Perfecto estado' },
  signatures: { client: null, appraiser: null },
  car_type: 'TASACION'
};

describe('Report Customizer & Dynamic Report Visibility Tests', () => {
  describe('DEFAULT_FIELDS completeness', () => {
    it('must define essential fields like IVA, Probado dynamically, Dotación, and others', () => {
      const fieldIds = DEFAULT_FIELDS.map(f => f.key);
      expect(fieldIds).toContain('has_iva');
      expect(fieldIds).toContain('tested');
      expect(fieldIds).toContain('dotacion');
      expect(fieldIds).toContain('km');
      expect(fieldIds).toContain('client_name');
    });

    it('must default all core fields to false for a clean slate when no preset is selected', () => {
      const ivaSetting = DEFAULT_FIELDS.find(f => f.key === 'has_iva');
      expect(ivaSetting?.visible).toBe(false);

      const testedSetting = DEFAULT_FIELDS.find(f => f.key === 'tested');
      expect(testedSetting?.visible).toBe(false);
    });
  });

  describe('isFieldVisible Helper Logic', () => {
    it('correctly decides visibility when config list is present', () => {
      const customConfig: ReportFieldSetting[] = [
        { key: 'has_iva', label: 'IVA', section: 'vehicle', visible: false, filterable: false },
        { key: 'tested', label: 'Probado', section: 'extra', visible: true, filterable: true }
      ];

      expect(isFieldVisible(customConfig, 'has_iva')).toBe(false);
      expect(isFieldVisible(customConfig, 'tested')).toBe(true);
    });

    it('falls back to defaultVal (default true for print) when config list does not contain the field', () => {
      const customConfig: ReportFieldSetting[] = [
        { key: 'has_iva', label: 'IVA', section: 'vehicle', visible: false, filterable: false }
      ];
      expect(isFieldVisible(customConfig, 'tested')).toBe(true);
    });

    it('falls back to defaultVal when config list is null or undefined', () => {
      expect(isFieldVisible(undefined, 'has_iva')).toBe(true);
    });
  });

  describe('HTML Report Custom PDF Generation', () => {
    it('includes or excludes IVA based on visibility settings', () => {
      const visibleConfig: ReportFieldSetting[] = [
        { key: 'has_iva', label: 'Sujeto a IVA', section: 'vehicle', visible: true, filterable: true }
      ];
      const htmlWithIva = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, visibleConfig);
      expect(htmlWithIva).toContain('Sujeto a IVA');

      const hiddenConfig: ReportFieldSetting[] = [
        { key: 'has_iva', label: 'Sujeto a IVA', section: 'vehicle', visible: false, filterable: true }
      ];
      const htmlWithoutIva = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, hiddenConfig);
      expect(htmlWithoutIva).not.toContain('Sujeto a IVA');
    });

    it('includes or excludes Prueba Dinámica based on visibility settings', () => {
      const visibleConfig: ReportFieldSetting[] = [
        { key: 'tested', label: 'Prueba Dinámica', section: 'extra', visible: true, filterable: true }
      ];
      const htmlWithTested = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, visibleConfig);
      expect(htmlWithTested).toContain('Prueba Dinámica');

      const hiddenConfig: ReportFieldSetting[] = [
        { key: 'tested', label: 'Prueba Dinámica', section: 'extra', visible: false, filterable: true }
      ];
      const htmlWithoutTested = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, hiddenConfig);
      expect(htmlWithoutTested).not.toContain('Prueba Dinámica');
    });

    it('includes or excludes Dotación checklist based on visibility settings', () => {
      const visibleConfig: ReportFieldSetting[] = [
        { key: 'dotacion', label: 'Dotación', section: 'extra', visible: true, filterable: true }
      ];
      const htmlWithDotacion = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, visibleConfig);
      expect(htmlWithDotacion).toContain('Dotación y Documentación del Vehículo');

      const hiddenConfig: ReportFieldSetting[] = [
        { key: 'dotacion', label: 'Dotación', section: 'extra', visible: false, filterable: true }
      ];
      const htmlWithoutDotacion = generateAppraisalHtml(mockAppraisal, 'http://localhost', true, hiddenConfig);
      expect(htmlWithoutDotacion).not.toContain('Dotación y Documentación del Vehículo');
    });
  });

  describe('Field merging and ordering helpers', () => {
    it('should fallback to DEFAULT_FIELDS when saved fields are empty', () => {
      const result = mergeFieldsConfig(undefined);
      expect(result.length).toBe(DEFAULT_FIELDS.length);
      expect(result[0].key).toBe(DEFAULT_FIELDS[0].key);
    });

    it('should preserve custom saved field order and append missing defaults', () => {
      // Create a saved fields list with non-standard order
      const savedFields: ReportFieldSetting[] = [
        { key: 'plate', label: 'Matrícula', section: 'vehicle', visible: true, filterable: true },
        { key: 'client_name', label: 'Nombre del Cliente', section: 'client', visible: true, filterable: true }
      ];

      const merged = mergeFieldsConfig(savedFields);
      // First two must be our custom order
      expect(merged[0].key).toBe('plate');
      expect(merged[1].key).toBe('client_name');
      // Total count must still be equal to DEFAULT_FIELDS count since missing defaults got appended
      expect(merged.length).toBe(DEFAULT_FIELDS.length);
      // All other fields from DEFAULT_FIELDS must still exist in merged
      DEFAULT_FIELDS.forEach(df => {
        expect(merged.some(f => f.key === df.key)).toBe(true);
      });
    });
  });

  describe('New report and user customizer fields: brand, model, region, store', () => {
    it('should have the new fields present in DEFAULT_FIELDS with default clean slate (visible: false, filterable: false)', () => {
      const keys = DEFAULT_FIELDS.map(f => f.key);
      expect(keys).toContain('brand');
      expect(keys).toContain('model');
      expect(keys).toContain('region');
      expect(keys).toContain('store');

      const brandField = DEFAULT_FIELDS.find(f => f.key === 'brand');
      expect(brandField?.visible).toBe(false);
      expect(brandField?.filterable).toBe(false);

      const modelField = DEFAULT_FIELDS.find(f => f.key === 'model');
      expect(modelField?.visible).toBe(false);
      expect(modelField?.filterable).toBe(false);

      const regionField = DEFAULT_FIELDS.find(f => f.key === 'region');
      expect(regionField?.visible).toBe(false);
      expect(regionField?.filterable).toBe(false);

      const storeField = DEFAULT_FIELDS.find(f => f.key === 'store');
      expect(storeField?.visible).toBe(false);
      expect(storeField?.filterable).toBe(false);
    });

    it('should correctly output brand, model, region, and store in generated HTML if they are visible', () => {
      const appraisalWithExtra: Appraisal = {
        ...mockAppraisal,
        car_features: {
          brand: 'Lexus',
          model: 'NX 300h',
          region: 'Andalucía',
          store: 'Toyota Sevilla'
        }
      };

      const fieldsConfig: ReportFieldSetting[] = [
        { key: 'brand', label: 'Marca', section: 'vehicle', visible: true, filterable: true },
        { key: 'model', label: 'Modelo', section: 'vehicle', visible: true, filterable: true },
        { key: 'region', label: 'Región', section: 'vehicle', visible: true, filterable: true },
        { key: 'store', label: 'Concesionario', section: 'vehicle', visible: true, filterable: true }
      ];

      const html = generateAppraisalHtml(appraisalWithExtra, 'http://localhost', true, fieldsConfig);
      
      expect(html).toContain('Marca');
      expect(html).toContain('Lexus');
      expect(html).toContain('Modelo');
      expect(html).toContain('NX 300h');
      expect(html).toContain('Región');
      expect(html).toContain('Andalucía');
      expect(html).toContain('Concesionario');
      expect(html).toContain('Toyota Sevilla');
    });
  });
});
