import { describe, it, expect } from 'vitest';
import { calcularPrecioFinanciado, precioFinanciadoDe, precioFinanciadoALD, calcularIva, ivaDe, precioCosteFinalDe, pvpVentaDe, margenDe } from '../../lib/precios';
import { getReportNumericValue } from '../../utils/reportNumbers';

describe('Precio financiado = PVP contado − Dto. financiación', () => {
  it('Toyota Yaris 5560LXV: no resta el Dto. Easy Complet', () => {
    const yaris = { pvp_contado: 18990, descuento_financiacion: 2000, dto_easy_complet: 500, precio_financiado: 16490 };
    expect(precioFinanciadoDe(yaris)).toBe(16990);
  });

  it('Lexus NX 1700MBW: se calcula aunque no haya valor guardado', () => {
    expect(precioFinanciadoDe({ pvp_contado: 44990, descuento_financiacion: 2000 })).toBe(42990);
  });

  it('sin descuento es igual al contado; sin contado no hay precio', () => {
    expect(calcularPrecioFinanciado(20000, undefined)).toBe(20000);
    expect(calcularPrecioFinanciado('', 1000)).toBeUndefined();
    expect(precioFinanciadoDe({ sale_price: 15000, descuento_financiacion: '500' })).toBe(14500);
  });

  it('nunca es negativo', () => {
    expect(calcularPrecioFinanciado(1000, 2000)).toBe(0);
  });

  it('la columna PVP Financiado de Informes usa la fórmula, no el valor cargado', () => {
    expect(getReportNumericValue('pvp_financiado', { pvp_contado: 18990, descuento_financiacion: 2000, pvp_financiado: 16490 }, [])).toBe(16990);
  });
});

describe('IVA (€) según Tipo IVA', () => {
  it('IVA: 21 % de Compra + Reacondicionamiento + Vales + Impuesto Matriculación', () => {
    expect(calcularIva('IVA', 12991)).toBe(2728.11);
    expect(calcularIva('IVA', 10000, 300, 200)).toBe(2205);
    expect(calcularIva('IVA', '10000', '300', '')).toBe(2163);
    expect(calcularIva('IVA', 10000, 300, 200, 400)).toBe(2289);
    expect(calcularIva('IVA', '10000', '300', '200', '400')).toBe(2289);
  });

  it('REBU: no se aplica IVA de ningún tipo, ni a reacondicionamiento ni a vales ni a matriculación', () => {
    expect(calcularIva('REBU', 12991)).toBe(0);
    expect(calcularIva('rebu', undefined)).toBe(0);
    expect(calcularIva('REBU 0', 10000, 300, 200)).toBe(0);
    expect(calcularIva('REBU', 10000, 300, 200, 400)).toBe(0);
  });

  it('sin Tipo IVA se mantiene el valor guardado', () => {
    expect(calcularIva('', 12991)).toBeUndefined();
    expect(ivaDe({ iva: 1500, precio_compra_entrada: 12991 })).toBe(1500);
    expect(ivaDe({ tipo_iva: 'REBU', iva: 1500, precio_compra_entrada: 12991, reacond: 100 })).toBe(0);
  });
});

describe('Precio Coste Final = Compra + Reacond + Vales + IVA (€) + Impuesto Matriculación', () => {
  it('no suma peritación, cuotas, franquicias ni valor de tasación', () => {
    const yaris = { precio_compra_entrada: 12991, reacond: 0, imp_vales: 0, peritacion_danos: 679, gastos_cuotas_seguros: 50, franquicias: 300, valor_tasacion: 9000, tipo_iva: 'IVA' };
    expect(precioCosteFinalDe(yaris)).toBe(15719.11);
  });

  it('suma el IVA de cada tipo y el Impuesto Matriculación', () => {
    const base = { precio_compra_entrada: 10000, reacond: 300, imp_vales: 200 };
    expect(precioCosteFinalDe({ ...base, tipo_iva: 'REBU' })).toBe(10500);
    expect(precioCosteFinalDe({ ...base, tipo_iva: 'IVA' })).toBe(12705);
    expect(precioCosteFinalDe({ ...base, tipo_iva: 'REBU', impuesto_matriculacion: 400 })).toBe(10900);
    // con IVA, el impuesto de matriculación también lleva IVA: 21 % de 10.900 = 2.289
    expect(precioCosteFinalDe({ ...base, tipo_iva: 'IVA', impuesto_matriculacion: 400 })).toBe(13189);
    expect(precioCosteFinalDe({ precio_compra_entrada: 10000, reacond: '300', iva: 1000 })).toBe(11300);
  });

  it('sin precio de compra no se calcula, y sale en Informes', () => {
    expect(precioCosteFinalDe({ reacond: 300 })).toBeUndefined();
    expect(getReportNumericValue('precio_coste_final', { precio_compra_entrada: 38100, tipo_iva: 'IVA' }, [])).toBe(46101);
  });
});

describe('Margen = PVP contado − Precio Coste Final', () => {
  const coche = { pvp_contado: 15000, precio_compra_entrada: 10000, reacond: 300, imp_vales: 200, tipo_iva: 'REBU', impuesto_matriculacion: 400 };

  it('resta compra, reacondicionamiento, vales, IVA e impuesto', () => {
    expect(margenDe(coche)).toBe(4100);
    expect(margenDe({ ...coche, tipo_iva: 'IVA' })).toBe(1811);
    expect(margenDe({ ...coche, pvp_contado: 10000 })).toBe(-900);
  });

  it('un margen escrito antes no cuenta, y el de Informes es el calculado', () => {
    expect(margenDe({ ...coche, margen: 999 })).toBe(4100);
    expect(getReportNumericValue('margen', { ...coche, margen: 999 }, [])).toBe(4100);
  });

  it('sin PVP o sin compra no hay margen, aunque hubiera uno guardado', () => {
    expect(margenDe({ precio_compra_entrada: 10000, margen: 999 })).toBeUndefined();
    expect(margenDe({ pvp_contado: 15000, margen: 999 })).toBeUndefined();
    expect(margenDe({ pvp_contado: 15000, precio_compra_entrada: 0 })).toBeUndefined();
    expect(getReportNumericValue('margen', { margen: 999 }, [])).toBeNull();
  });

  it('un sale_price copiado de la compra no se toma como PVP', () => {
    expect(margenDe({ precio_compra_entrada: 10000, sale_price: 10000 })).toBeUndefined();
    expect(margenDe({ precio_compra_entrada: 10000, sale_price: 12000 })).toBe(2000);
  });
});

describe('Coches de ALD/Ayvens: se respeta el precio financiado de su feed', () => {
  it('usa el valor de ALD aunque haya PVP y descuento', () => {
    const ald = { car_type: 'ALD', pvp_contado: 20000, descuento_financiacion: 500, precio_financiado: 18750 };
    expect(precioFinanciadoDe(ald)).toBe(18750);
    expect(precioFinanciadoALD({ username: 'Sistema ALD', car_features: { financed_price: 17000 } })).toBe(17000);
  });

  it('si ALD no manda precio (0), se aplica la fórmula', () => {
    expect(precioFinanciadoDe({ car_type: 'ALD', pvp_contado: 20000, descuento_financiacion: 500, precio_financiado: 0 })).toBe(19500);
  });

  it('en coches que no son de ALD el valor guardado no cuenta', () => {
    expect(precioFinanciadoDe({ car_type: 'COMPRA', pvp_contado: 20000, precio_financiado: 18750 })).toBe(20000);
  });
});

describe('PVP contado: nunca sale de la compra ni de la oferta en coches propios', () => {
  it('sin PVP, un coche propio se queda sin precio aunque tenga compra y oferta', () => {
    expect(pvpVentaDe({ car_type: 'COMPRA', precio_compra_entrada: 20000, valuation_data: { finalOffer: 20000 } })).toBeUndefined();
    expect(pvpVentaDe({ car_type: 'COMPRA', pvp_contado: 0, sale_price: 0 })).toBeUndefined();
  });
  it('usa el PVP y, si no hay, el precio de venta de la fuente', () => {
    expect(pvpVentaDe({ pvp_contado: 25000, sale_price: 1 })).toBe(25000);
    expect(pvpVentaDe({ sale_price: 24000 })).toBe(24000);
    expect(pvpVentaDe({ car_features: { price: 23000 } })).toBe(23000);
  });
  it('en Ayvens y renting la oferta sí es su precio de venta', () => {
    expect(pvpVentaDe({ car_type: 'ALD', valuation_data: { finalOffer: 18000 } })).toBe(18000);
    expect(pvpVentaDe({ car_type: 'RENTING', valuation_data: { finalOffer: 28000 } })).toBe(28000);
  });
});
