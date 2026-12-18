import { describe, it, expect } from 'vitest';
import { DEFAULT_FIELDS, FICHA_COMPRA_STOCK, camposCompraStock, seccionFichaCompraStock, mergeFieldsConfig } from '../../components/ReportCustomizer';
import { getReportNumericValue } from '../../utils/reportNumbers';

const porClave = new Map(DEFAULT_FIELDS.map(f => [f.key, f]));

describe('Informes: campos de Compra y Stock como en la ficha', () => {
  it('todos los campos de la ficha existen en Informes', () => {
    const faltan = FICHA_COMPRA_STOCK.flatMap(s => s.campos).filter(k => !porClave.has(k));
    expect(faltan).toEqual([]);
  });

  it('se ordenan como en la pantalla y el resto de compra/stock va al final', () => {
    const campos = camposCompraStock(mergeFieldsConfig(null));
    const claves = campos.map(f => f.key);
    expect(claves.slice(0, 2)).toEqual(['filter_search', 'filter_date_range']);
    expect(claves.slice(2, 10)).toEqual(['brand', 'model', 'trim_level', 'vin', 'plate', 'store', 'creado_por', 'created_at']);
    expect(claves.indexOf('precio_compra_entrada')).toBeLessThan(claves.indexOf('pvp_contado'));
    expect(claves.indexOf('is_reserved')).toBeGreaterThan(claves.indexOf('sold_date'));
    // Campos de compra que no salen en la ficha, al final
    expect(claves.indexOf('observaciones')).toBeGreaterThan(claves.indexOf('facilitea'));
    expect(seccionFichaCompraStock('observaciones')).toBe('Otros campos de Compra y Stock');
    // Los de tasación que no están en la ficha no aparecen
    expect(claves).not.toContain('client_name');
  });

  it('con los mismos nombres que la ficha', () => {
    const nombre = (k: string) => porClave.get(k)?.label;
    expect(nombre('store')).toBe('Concesionario');
    expect(nombre('trim_level')).toBe('Versión');
    expect(nombre('estado_coche')).toBe('Estado del Coche');
    expect(nombre('descuento_financiacion')).toBe('Dto. Financiación (€)');
    expect(nombre('reservation_receipt_url')).toBe('Foto Comprobante');
  });

  it('un informe guardado con los nombres antiguos toma los nuevos', () => {
    const guardado = mergeFieldsConfig([{ key: 'store', label: 'Concesionario', visible: true, filterable: true }]);
    expect(guardado.find(f => f.key === 'store')).toMatchObject({ label: 'Concesionario', visible: true });
  });

  it('el precio de venta solo cuenta en los coches vendidos', () => {
    expect(getReportNumericValue('sale_price', { status: 'vendido', sale_price: 21000 }, [])).toBe(21000);
    expect(getReportNumericValue('sale_price', { status: 'comprado', sale_price: 24990 }, [])).toBeNull();
    expect(getReportNumericValue('cantidad_financiada', { cantidad_financiada: 15000 }, [])).toBe(15000);
    expect(getReportNumericValue('iva', { tipo_iva: 'IVA', precio_compra_entrada: 10000 }, [])).toBe(2100);
  });
});
