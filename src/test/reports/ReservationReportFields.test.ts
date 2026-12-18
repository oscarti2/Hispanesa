import { describe, it, expect } from 'vitest';
import { DEFAULT_FIELDS, getFieldEntity, mergeFieldsConfig } from '../../components/ReportCustomizer';

describe('Campos de reserva en informes', () => {
  it('Fecha de Reserva y Vendedor Reserva están disponibles como Compra / Stock', () => {
    const fecha = DEFAULT_FIELDS.find(f => f.key === 'reservation_date');
    const vendedor = DEFAULT_FIELDS.find(f => f.key === 'reservation_seller_id');

    expect(fecha).toBeDefined();
    expect(fecha?.label).toBe('Fecha de Reserva');
    expect(fecha?.entity).toBe('compra_stock');
    expect(vendedor).toBeDefined();
    expect(vendedor?.label).toBe('Vendedor Reserva');
    expect(vendedor?.entity).toBe('compra_stock');
  });

  it('getFieldEntity los clasifica como Compra / Stock aunque no traigan entidad', () => {
    expect(getFieldEntity({ key: 'reservation_date' })).toBe('compra_stock');
    expect(getFieldEntity({ key: 'reservation_seller_id' })).toBe('compra_stock');
  });

  it('aparecen en configuraciones de informe guardadas antes de existir', () => {
    const saved = [{ key: 'plate', visible: true, filterable: true }];
    const merged = mergeFieldsConfig(saved);

    const keys = merged.map(f => f.key);
    expect(keys).toContain('reservation_date');
    expect(keys).toContain('reservation_seller_id');
    expect(merged.find(f => f.key === 'reservation_date')?.visible).toBe(false);
  });
});
