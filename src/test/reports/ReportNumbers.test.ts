import { describe, it, expect } from 'vitest';
import { getReportNumericValue, parseReportNumber, diasEnStock } from '../../utils/reportNumbers';

const REGLAS = [{ name: 'Demo', days: 120 }, { name: 'Sustitución', days: 180 }];

describe('Valores numericos de Informes para exportar a Excel', () => {
  it('parseReportNumber entiende numeros y textos con formato', () => {
    expect(parseReportNumber(33490)).toBe(33490);
    expect(parseReportNumber('33490')).toBe(33490);
    expect(parseReportNumber('33490 €')).toBe(33490);
    expect(parseReportNumber('136 CV')).toBe(136);
    expect(parseReportNumber('1.234')).toBe(1234);
    expect(parseReportNumber('1.234,56')).toBe(1234.56);
    expect(parseReportNumber('1,5')).toBe(1.5);
    expect(parseReportNumber('-317')).toBe(-317);
    expect(parseReportNumber('')).toBeNull();
    expect(parseReportNumber('abc')).toBeNull();
    expect(parseReportNumber(undefined)).toBeNull();
  });

  it('los importes salen como numero, sin el simbolo del euro', () => {
    const a: any = { pvp_contado: 33490, precio_compra_entrada: 22676.5, reacond: 0, peritacion_danos: 616.73, franquicias: 300, valor_tasacion: 21000, impuesto_matriculacion: 100 };
    expect(getReportNumericValue('pvp_contado', a, REGLAS)).toBe(33490);
    expect(getReportNumericValue('precio_compra_entrada', a, REGLAS)).toBe(22676.5);
    expect(getReportNumericValue('reacond', a, REGLAS)).toBe(0);
    expect(getReportNumericValue('peritacion_danos', a, REGLAS)).toBe(616.73);
    expect(getReportNumericValue('franquicias', a, REGLAS)).toBe(300);
    expect(getReportNumericValue('valor_tasacion', a, REGLAS)).toBe(21000);
    expect(getReportNumericValue('margen', a, REGLAS)).toBe(10713.5);
  });

  it('un importe sin valor es null (celda vacia) y un campo de texto es undefined', () => {
    expect(getReportNumericValue('imp_vales', {}, REGLAS)).toBeNull();
    expect(getReportNumericValue('gastos_cuotas_seguros', {}, REGLAS)).toBeNull();
    expect(getReportNumericValue('concesionario', {}, REGLAS)).toBeUndefined();
    expect(getReportNumericValue('origen', { origen: 'Demo' }, REGLAS)).toBeUndefined();
  });

  it('los dias de stock son un entero', () => {
    const hoy = new Date(2026, 9, 24);
    expect(diasEnStock('2026-10-20', hoy)).toBe(4);
    expect(diasEnStock(undefined, hoy)).toBeNull();
    expect(diasEnStock('no es fecha', hoy)).toBeNull();
  });

  it('los dias de vencimiento mantienen el signo: vencido = negativo', () => {
    // Destino DEMO (120 dias), matriculado hace 400 dias -> vencido hace 280
    const hoy = new Date();
    const reg = new Date(hoy.getTime() - 400 * 24 * 3600 * 1000).toISOString().split('T')[0];
    const vencido = getReportNumericValue('dias_vencimiento', { destino: 'DEMO', reg_date: reg }, REGLAS) as number;
    expect(vencido).toBeLessThan(0);
    // matriculado hoy -> faltan unos 120
    const hoyStr = hoy.toISOString().split('T')[0];
    const vigente = getReportNumericValue('dias_vencimiento', { destino: 'DEMO', reg_date: hoyStr }, REGLAS) as number;
    expect(vigente).toBeGreaterThan(100);
    // Destino VENTA: sin vencimiento
    expect(getReportNumericValue('dias_vencimiento', { destino: 'VENTA', reg_date: reg }, REGLAS)).toBeNull();
  });
});

describe('Importes sin decimales', () => {
  it('redondearEuros quita los decimales', async () => {
    const { redondearEuros } = await import('../../utils/reportNumbers');
    expect(redondearEuros(4762.02)).toBe(4762);
    expect(redondearEuros(616.73)).toBe(617);
    expect(redondearEuros(22676.5)).toBe(22677);
    expect(redondearEuros(-1199.6)).toBe(-1200);
  });

  it('formatReportFieldValue formatea precio_compra_entrada e initial_offer como euros con separador de miles', async () => {
    const { formatReportFieldValue } = await import('../../components/reports/reportValueFormatter');
    const ctx = {
      verFinanciero: true,
      usersMap: {},
      usersDelegationMap: {},
      reglasVencimiento: REGLAS,
    };
    expect(formatReportFieldValue('precio_compra_entrada', { precio_compra_entrada: 20661.16 } as any, ctx)).toBe('20.661 €');
    expect(formatReportFieldValue('initial_offer', { valuation_data: { initialOffer: 18500 } } as any, ctx)).toBe('18.500 €');
    expect(formatReportFieldValue('offer_authorizer', { valuation_data: { offerAuthorizer: 'Óscar Cuevas' } } as any, ctx)).toBe('Óscar Cuevas');
  });
});
