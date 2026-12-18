import { describe, test, expect } from 'vitest';
import { mergeFieldsConfig, DEFAULT_FIELDS, ReportFieldSetting } from '../../components/ReportCustomizer';

describe('mergeFieldsConfig', () => {
  test('returns default fields when saved fields are empty or undefined', () => {
    expect(mergeFieldsConfig(undefined)).toEqual(DEFAULT_FIELDS);
    expect(mergeFieldsConfig([])).toEqual(DEFAULT_FIELDS);
  });

  test('merges saved fields with missing default fields', () => {
    // Simulate a saved configuration that is missing new fields (e.g., brand, model, region, store)
    const partialSaved: ReportFieldSetting[] = [
      { key: 'client_name', label: 'Nombre del Cliente', section: 'client', visible: true, filterable: true },
      { key: 'plate', label: 'Matrícula', section: 'vehicle', visible: true, filterable: true },
    ];

    const result = mergeFieldsConfig(partialSaved);

    // It should preserve the saved fields
    const clientNameField = result.find(f => f.key === 'client_name');
    expect(clientNameField).toBeDefined();
    expect(clientNameField?.visible).toBe(true);

    // It should backfill missing default fields like 'brand'
    const brandField = result.find(f => f.key === 'brand');
    expect(brandField).toBeDefined();
    expect(brandField?.visible).toBe(false);
    expect(brandField?.filterable).toBe(false);

    // It should have the same length as DEFAULT_FIELDS because we filter out obsolete fields
    expect(result.length).toBe(DEFAULT_FIELDS.length);
  });

  test('removes obsolete fields that are no longer in DEFAULT_FIELDS', () => {
    const savedWithObsolete: ReportFieldSetting[] = [
      ...DEFAULT_FIELDS,
      { key: 'obsolete_field', label: 'Obsolete', section: 'vehicle', visible: true, filterable: true }
    ];

    const result = mergeFieldsConfig(savedWithObsolete);

    // It should not include the obsolete field
    expect(result.some(f => f.key === 'obsolete_field')).toBe(false);
    expect(result.length).toBe(DEFAULT_FIELDS.length);
  });
});
