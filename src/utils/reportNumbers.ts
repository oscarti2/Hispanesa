import { calcularDiasVencimiento, ReglaVencimiento } from './vencimiento';
import { precioFinanciadoDe, precioCosteFinalDe, margenDe, ivaDe } from '../lib/precios';

/**
 * Valores NUMERICOS de los campos de Informes, para exportar a Excel.
 * En pantalla esos campos salen como texto ("147 d", "Vencido (317d)", "33490 €"); en el Excel
 * tienen que ser numeros de verdad para poder sumarlos y ordenarlos, y los vencidos con signo
 * negativo (Vencido (317d) -> -317).
 *
 * getReportNumericValue devuelve:
 *   - un numero, si el campo es numerico y tiene valor;
 *   - null, si el campo es numerico pero este coche no tiene valor (celda vacia);
 *   - undefined, si el campo no es numerico.
 */

/** Campos que se exportan como importes en euros (formato con 2 decimales). */
export const REPORT_EURO_KEYS = new Set([
  'initial_offer', 'final_offer', 'reconditioning', 'other_expenses', 'precio_compra_entrada', 'pvp_contado', 'pvp_financiado', 'precio_coste_final',
  'precio_contado_minimo', 'precio_financiado_minimo', 'descuento_financiacion', 'gastos_cuotas',
  'gastos_cuotas_seguros', 'reacond', 'imp_vales', 'peritacion_danos', 'impuesto_matriculacion',
  'franquicias', 'valor_tasacion', 'margen',
  'iva', 'sale_price', 'cantidad_financiada',
  'renting_pvp', 'renting_precio_final', 'renting_cuota_minima', 'renting_cuota_24', 'renting_cuota_36', 'renting_cuota_48', 'renting_cuota_60',
]);

/** Campos que se exportan como numeros enteros (contadores y medidas). */
export const REPORT_COUNT_KEYS = new Set(['dias_stock', 'dias_vencimiento', 'km', 'gears', 'doors', 'seats', 'cv', 'engine_cc', 'meses_financiacion', 'renting_num_cuotas']);

export const REPORT_NUMERIC_KEYS = new Set<string>([...REPORT_EURO_KEYS, ...REPORT_COUNT_KEYS]);

/** Importe en euros sin decimales (los informes muestran y exportan euros enteros). */
export const redondearEuros = (n: number): number => Math.round(n);

/** Convierte numeros y textos como "33490", "1.234,56", "33490 €" o "136 CV" en numero; null si no se puede. */
export function parseReportNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[^\d.,-]/g, '');
  if (!s || s === '-' || s === '.' || s === ',') return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    // el ultimo separador es el decimal, el otro es el de miles
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma !== -1) {
    s = s.replace(',', '.');
  } else if (lastDot !== -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // "1.234" / "1.234.567" = miles en formato es-ES
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? null : n;
}

const first = (...vals: unknown[]): number | null => {
  for (const v of vals) {
    if (v !== undefined && v !== null && v !== '') return parseReportNumber(v);
  }
  return null;
};

/** Dias enteros desde fecha_entrada hasta hoy (los de "Dias en Stock"). */
export function diasEnStock(fechaEntrada: unknown, hoy: Date = new Date()): number | null {
  if (!fechaEntrada) return null;
  const entrada = new Date(fechaEntrada as string);
  if (isNaN(entrada.getTime())) return null;
  entrada.setHours(0, 0, 0, 0);
  const ahora = new Date(hoy.getTime());
  ahora.setHours(0, 0, 0, 0);
  return Math.floor((ahora.getTime() - entrada.getTime()) / (1000 * 3600 * 24));
}

export const esVendido = (a: any) => a?.status === 'vendido' || a?.vendido === true || String(a?.estado_venta || '').toLowerCase() === 'vendido';

export function getReportNumericValue(
  key: string,
  a: any,
  reglasVencimiento: ReglaVencimiento[],
): number | null | undefined {
  switch (key) {
    case 'km': case 'gears': case 'doors': case 'seats': case 'cv': case 'engine_cc':
      return first(a[key]);
    case 'initial_offer':
      return first(a.valuation_data?.initialOffer);
    case 'final_offer':
      return first(a.valuation_data?.finalOffer, 0);
    case 'reconditioning':
      return first(a.valuation_data?.reconditioning, 0);
    case 'other_expenses':
      return first(a.valuation_data?.otherExpenses, 0);
    case 'precio_compra_entrada':
      if (a.precio_compra_entrada !== undefined && a.precio_compra_entrada !== null) return first(a.precio_compra_entrada);
      if ((a.bought || a.status === 'comprado' || a.status === 'vendido') && a.valuation_data?.finalOffer) {
        return first(a.valuation_data.finalOffer);
      }
      return null;
    case 'pvp_contado':
      return first(a.pvp_contado, a.sale_price);
    case 'precio_coste_final':
      return first(precioCosteFinalDe(a));
    case 'pvp_financiado':
      return first(precioFinanciadoDe(a));
    case 'precio_contado_minimo': case 'precio_financiado_minimo':
    case 'descuento_financiacion': case 'reacond': case 'imp_vales': case 'peritacion_danos':
    case 'impuesto_matriculacion': case 'franquicias': case 'valor_tasacion':
      return first(a[key]);
    case 'margen':
      return first(margenDe(a));
    case 'iva':
      return first(ivaDe(a));
    // Precio de venta solo de los coches vendidos: en el resto sale_price repite el PVP
    case 'sale_price':
      return esVendido(a) ? first(a.sale_price) : null;
    case 'cantidad_financiada': case 'meses_financiacion':
      return first(a[key]);
    case 'gastos_cuotas': case 'gastos_cuotas_seguros':
      return first(a.gastos_cuotas, a.gastos_cuotas_seguros);
    case 'dias_stock':
      return diasEnStock(a.fecha_entrada);
    case 'dias_vencimiento':
      return calcularDiasVencimiento(a.destino, a.reg_date || a.car_features?.registrationDate, reglasVencimiento);
    case 'renting_pvp': case 'renting_precio_final':
    case 'renting_cuota_minima': case 'renting_cuota_24': case 'renting_cuota_36':
    case 'renting_cuota_48': case 'renting_cuota_60': case 'renting_num_cuotas':
      return first(a[key]);
    default:
      return undefined;
  }
}
