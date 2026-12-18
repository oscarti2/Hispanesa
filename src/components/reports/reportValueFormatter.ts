import * as XLSX from 'xlsx';
import { Appraisal } from '../../types';
import { ReportFieldSetting, esCampoProductoAdicional, ventaIncluyeProducto } from '../ReportCustomizer';
import { concesionarioEnMayusculas, getEffectiveConcesionario } from '../../utils/vehicleFilters';
import { getDerivedVersion } from '../../utils/versionUtils';
import { calculateWarrantyMonths } from '../../services/warrantyService';
import { calcularDiasVencimiento, ReglaVencimiento } from '../../utils/vencimiento';
import {
  esVendido,
  getReportNumericValue,
  parseReportNumber,
  redondearEuros,
  REPORT_COUNT_KEYS,
  REPORT_EURO_KEYS,
} from '../../utils/reportNumbers';
import {
  esCochePropioComprado,
  ivaDe,
  margenDe,
  precioCosteFinalDe,
  precioFinanciadoDe,
} from '../../lib/precios';
import { formatoMiles } from '../../lib/formato';
import { CAMPOS_FINANCIEROS } from '../../lib/permissions';

export interface ReportFormatContext {
  verFinanciero: boolean;
  usersMap: Record<string, string>;
  usersDelegationMap: Record<string, string>;
  reglasVencimiento: ReglaVencimiento[];
}

// Importe en euros sin decimales y sin separador de miles
export function fmtEuros(v: unknown): string {
  const n = parseReportNumber(v);
  return n === null ? `${v} €` : `${formatoMiles(redondearEuros(n))} €`;
}

export function isReportFieldHidden(key: string, a: Appraisal, verFinanciero: boolean): boolean {
  if (verFinanciero) return false;
  return CAMPOS_FINANCIEROS.includes(key) || (key === 'final_offer' && esCochePropioComprado(a));
}

export function getReportFieldNumericValue(
  key: string,
  a: Appraisal,
  ctx: Pick<ReportFormatContext, 'verFinanciero' | 'reglasVencimiento'>
): number | null | undefined {
  return isReportFieldHidden(key, a, ctx.verFinanciero)
    ? null
    : getReportNumericValue(key, a, ctx.reglasVencimiento);
}

export function formatReportFieldValue(
  key: string,
  a: Appraisal,
  ctx: ReportFormatContext
): string {
  if (isReportFieldHidden(key, a, ctx.verFinanciero)) return '';
  const { usersMap, usersDelegationMap, reglasVencimiento } = ctx;
  const record = a as Record<string, any>;

  // Producto adicional de la venta (Care, Gastos...): Sí si la venta lo incluye
  if (esCampoProductoAdicional(key)) return ventaIncluyeProducto(record, key) ? 'Sí' : 'No';

  switch (key) {
    case 'car_type':
    case 'filter_car_type': {
      if (a.car_type === 'RENTING' || a.source === 'renting_gmail') return 'Renting';
      if (a.car_type === 'ALD') return 'Stock';
      if (
        a.car_type === 'COMPRA' ||
        a.car_type === 'DEMO' ||
        a.car_type === 'COMPRA_EXTERNA' ||
        a.bought === true ||
        a.status === 'comprado'
      ) {
        return 'Compra';
      }
      return 'Tasación';
    }
    case 'filter_status':
      return a.car_type === 'RENTING'
        ? 'Renting'
        : a.status === 'vendido'
          ? 'Vendido'
          : a.car_type === 'ALD'
            ? 'Stock'
            : a.bought ||
                a.status === 'comprado' ||
                a.car_type === 'COMPRA' ||
                a.car_type === 'COMPRA_EXTERNA' ||
                a.car_type === 'DEMO'
              ? 'Comprado'
              : a.status === 'tasado'
                ? 'Tasado'
                : 'Pendiente';
    case 'filter_vendedor':
      return (
        a.entry_user_name ||
        (a.userId && usersMap[a.userId]) ||
        (a.user_id && usersMap[a.user_id]) ||
        a.user_name ||
        a.username ||
        'Sistema'
      );
    case 'filter_tasador':
      return a.appraiser_user_name || usersMap[a.appraiser_id || ''] || a.appraiser_name || 'Sin asignar';
    case 'filter_verified_by':
      return a.verified_by || '';
    case 'client_name':
      return a.client_name || '';
    case 'client_phone':
      return a.client_phone || '';
    case 'client_email':
      return a.client_email || '';
    case 'client_dni':
      return a.client_dni || '';
    case 'vn_delivery_date':
      return a.vn_delivery_date ? new Date(a.vn_delivery_date).toLocaleDateString('es-ES') : '';
    case 'interested_in':
      return a.interested_in || '';
    case 'delegacion':
      return a.delegacion || a.location || usersDelegationMap[a.user_id || a.userId || ''] || '';
    case 'brand_model':
      return a.brand_model || '';
    case 'brand': {
      if (a.car_features?.brand) return a.car_features.brand;
      if (!a.brand_model) return '';
      const parts = a.brand_model.trim().split(/\s+/);
      return parts[0] || '';
    }
    case 'model': {
      if (a.car_features?.model) return a.car_features.model;
      if (!a.brand_model) return '';
      const parts = a.brand_model.trim().split(/\s+/);
      return parts.slice(1).join(' ') || '';
    }
    case 'region': {
      if (a.car_features?.region) return a.car_features.region;
      const obs = a.checklist?.observations || a.valuation_data?.observations || '';
      const match = obs.match(/Región:\s*([^|\n]+)/i);
      if (match) return match[1].trim();
      return a.delegacion || '';
    }
    case 'store':
      return record.concesionario
        ? concesionarioEnMayusculas(record.concesionario)
        : getEffectiveConcesionario(a) || '';
    case 'plate':
      return a.plate || '';
    case 'km':
      return a.km !== undefined && a.km !== null ? String(a.km) : '';
    case 'fuel':
      return a.fuel || '';
    case 'reg_date':
      return a.reg_date ? new Date(a.reg_date).toLocaleDateString('es-ES') : '';
    case 'vin':
      return a.vin || '';
    case 'trim_level':
      return a.trim_level || getDerivedVersion(a) || '';
    case 'jato_id':
      return a.jato_id || a.jato_data?.vehicle_id || '';
    case 'jato_matched':
      return a.jato_id || a.jato_data?.vehicle_id ? 'Sí' : 'No';
    case 'jato_retail_price': {
      const rp = a.jato_data?.retail_price;
      return typeof rp === 'number' && Number.isFinite(rp) && rp > 0 ? fmtEuros(rp) : '';
    }
    case 'jato_emissions':
      return a.jato_data?.emissions !== undefined && a.jato_data?.emissions !== null && String(a.jato_data.emissions) !== ''
        ? `${a.jato_data.emissions} g/km`
        : '';
    case 'jato_emissions_standard':
      return a.jato_data?.emissions_standard || '';
    case 'jato_consumption_combi':
      return a.jato_data?.consumption_combi !== undefined && a.jato_data?.consumption_combi !== null && String(a.jato_data.consumption_combi) !== ''
        ? `${a.jato_data.consumption_combi} l/100km`
        : '';
    case 'jato_volume':
      return a.jato_data?.volume !== undefined && a.jato_data?.volume !== null
        ? `${a.jato_data.volume} L`
        : '';
    case 'jato_max_power_kw':
      return a.jato_data?.max_power_kw !== undefined && a.jato_data?.max_power_kw !== null
        ? `${a.jato_data.max_power_kw} kW`
        : '';
    case 'jato_fiscal_hp':
      return a.jato_data?.fiscal_hp !== undefined && a.jato_data?.fiscal_hp !== null && String(a.jato_data.fiscal_hp) !== ''
        ? String(a.jato_data.fiscal_hp)
        : '';
    case 'jato_electric_range':
      return a.jato_data?.comb_km !== undefined && a.jato_data?.comb_km !== null && String(a.jato_data.comb_km) !== ''
        ? `${a.jato_data.comb_km} km`
        : '';
    case 'jato_battery_kwh':
      return a.jato_data?.max_batery !== undefined && a.jato_data?.max_batery !== null && String(a.jato_data.max_batery) !== ''
        ? `${a.jato_data.max_batery} kWh`
        : '';
    case 'has_iva':
      return a.has_iva ? 'SÍ' : 'NO';
    case 'vehicle_condition':
      return a.vehicle_condition === 'Vehiculo Nuevo' ? 'Nuevo' : 'Ocasión';
    case 'color':
      return a.color || '';
    case 'interior':
      return a.interior || '';
    case 'transmission':
      return a.transmission || '';
    case 'gears':
      return a.gears !== undefined && a.gears !== null ? String(a.gears) : '';
    case 'cv':
      return a.cv ? `${a.cv} CV` : '';
    case 'engine_cc':
      return a.engine_cc ? `${a.engine_cc} cc` : '';
    case 'motor':
      return a.motor || (a.car_features as any)?.motor || '';
    case 'tipo_vo':
      return a.tipo_vo || '';
    case 'doors':
      return a.doors !== undefined && a.doors !== null ? String(a.doors) : '';
    case 'seats':
      return a.seats !== undefined && a.seats !== null ? String(a.seats) : '';
    case 'source':
      return a.source || '';
    case 'itv_date':
      return a.itv_date ? new Date(a.itv_date).toLocaleDateString('es-ES') : '';
    case 'tested':
      return a.tested ? 'SÍ' : 'NO';
    case 'dotacion':
      if (a.dotacion) {
        const dotacionLabels: Record<string, string> = {
          keys: 'Duplicado de Llaves',
          manuals: 'Manuales',
          maintenance_book: 'Libro de Mantenimiento',
          insurance_comprehensive: 'Seguro a todo riesgo',
          insurance_third_party: 'Seguro a Terceros',
          itv_valid: 'ITV en Vigor',
        };
        return Object.entries(a.dotacion)
          .filter(([, v]) => v)
          .map(([k]) => dotacionLabels[k] || k)
          .join(', ');
      }
      return '';
    case 'checklist_mechanical':
      if (a.checklist?.mechanical) {
        const issues = Object.entries(a.checklist.mechanical)
          .filter(([, checked]) => checked)
          .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim());
        return issues.length > 0 ? issues.join(', ') : 'OK';
      }
      return 'OK';
    case 'checklist_bodywork':
      if (a.checklist?.bodywork) {
        const issues = Object.entries(a.checklist.bodywork)
          .filter(([, checked]) => checked)
          .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim());
        return issues.length > 0 ? issues.join(', ') : 'OK';
      }
      return 'OK';
    case 'reconditioning':
      return a.valuation_data?.reconditioning !== undefined ? String(a.valuation_data.reconditioning) : '0';
    case 'other_expenses':
      return a.valuation_data?.otherExpenses !== undefined ? String(a.valuation_data.otherExpenses) : '0';
    case 'initial_offer':
      return a.valuation_data?.initialOffer !== undefined && a.valuation_data?.initialOffer !== null
        ? fmtEuros(a.valuation_data.initialOffer)
        : '';
    case 'offer_authorizer':
      return a.valuation_data?.offerAuthorizer || '';
    case 'final_offer':
      return a.valuation_data?.finalOffer !== undefined ? String(a.valuation_data.finalOffer) : '0';
    case 'precio_compra_entrada':
      if (a.precio_compra_entrada !== undefined && a.precio_compra_entrada !== null && String(a.precio_compra_entrada) !== '') {
        return fmtEuros(a.precio_compra_entrada);
      }
      if ((a.bought || a.status === 'comprado' || a.status === 'vendido') && a.valuation_data?.finalOffer) {
        return fmtEuros(a.valuation_data.finalOffer);
      }
      return '';
    case 'sociedad':
      return a.sociedad || '';
    case 'fecha_entrada':
      return a.fecha_entrada ? new Date(a.fecha_entrada).toLocaleDateString('es-ES') : '';
    case 'fecha_pago':
      return a.fecha_pago ? new Date(a.fecha_pago).toLocaleDateString('es-ES') : '';
    case 'origen':
      return a.origen || '';
    case 'estado_coche':
      return a.estado_coche || '';
    case 'ubicacion':
      return a.ubicacion || '';
    case 'movimiento_destino':
      return a.movimiento_destino || '';
    case 'persona_receptora':
      return a.persona_receptora || '';
    case 'estado_venta':
      return a.estado_venta || '';
    case 'creado_por':
      return a.username || a.user_name || 'Sistema ALD';
    case 'is_4x4':
      return (a.car_features as any)?.is_4x4 ? 'SI' : 'NO';
    case 'carroceria':
      return record.carroceria || (a.car_features as any)?.bodytype || '';
    case 'environmental_badge':
      return (a.car_features as any)?.environmental_badge || '';
    case 'carfax_disponible':
      return record.carfax_data?.pdf_url ? 'Disponible' : 'No disponible';
    case 'fecha_creacion':
    case 'fecha_factura':
    case 'sold_date': {
      const f = record[key];
      return f ? new Date(f).toLocaleDateString('es-ES') : '';
    }
    case 'tipo_iva':
      return record.tipo_iva || '';
    case 'iva': {
      const iva = ivaDe(a);
      return iva !== undefined ? fmtEuros(iva) : '';
    }
    case 'recepcion_estado': {
      const r = record.recepcion;
      if (r?.estado === 'completada' || (!r && a.recepcionado)) return 'Completada';
      if (r?.estado === 'borrador') return 'En curso';
      return 'Pendiente';
    }
    case 'recepcion_por':
      return record.recepcion?.usuario_nombre || a.recepcionado_por || '';
    case 'recepcion_fecha': {
      const f = record.recepcion?.completada_en || a.fecha_recepcion;
      return f ? new Date(f).toLocaleDateString('es-ES') : '';
    }
    case 'recepcion_llaves':
      return record.recepcion?.llaves || '';
    case 'recepcion_libros':
      return String(record.recepcion?.libros || '').toUpperCase();
    case 'vendido':
      return esVendido(a) ? 'Sí' : 'No';
    case 'sale_price':
      return esVendido(a) && a.sale_price ? fmtEuros(a.sale_price) : '';
    case 'sale_type':
      return a.sale_type || '';
    case 'seller_user_id':
      return a.seller_user_id ? usersMap[a.seller_user_id] || a.seller_user_id : '';
    case 'sociedad_venta':
    case 'comprador_nombre':
    case 'entidad_financiera':
    case 'seguros_aplicados':
      return record[key] || '';
    case 'cantidad_financiada': {
      const v = record.cantidad_financiada;
      return v !== undefined && v !== null ? fmtEuros(v) : '';
    }
    case 'tarifa_aplicada':
    case 'meses_financiacion': {
      const v = record[key];
      return v !== undefined && v !== null ? String(v) : '';
    }
    case 'additional_products':
      return Array.isArray(a.additional_products) ? a.additional_products.join(', ') : '';
    case 'is_reserved':
      return a.is_reserved ? 'Sí' : 'No';
    case 'reservation_receipt_url':
      return record.reservation_receipt_url ? 'Sí' : 'No';
    case 'facilitea':
      return record.facilitea ? 'Sí' : 'No';
    case 'reservation_date':
      return a.reservation_date ? new Date(a.reservation_date).toLocaleDateString('es-ES') : '';
    case 'reservation_seller_id':
      return a.reservation_seller_id ? usersMap[a.reservation_seller_id] || a.reservation_seller_id : '';
    case 'fecha_factura_venta':
      return a.fecha_factura_venta ? new Date(a.fecha_factura_venta).toLocaleDateString('es-ES') : '';
    case 'fecha_provisional_circulacion':
      return a.fecha_provisional_circulacion
        ? new Date(a.fecha_provisional_circulacion).toLocaleDateString('es-ES')
        : '';
    case 'created_at':
      return a.created_at ? new Date(a.created_at).toLocaleDateString('es-ES') : '';
    case 'status':
      return a.car_type === 'RENTING'
        ? 'Renting'
        : a.status === 'vendido'
          ? 'Vendido'
          : a.car_type === 'ALD'
            ? 'Stock'
            : a.bought ||
                a.status === 'comprado' ||
                a.car_type === 'COMPRA' ||
                a.car_type === 'COMPRA_EXTERNA' ||
                a.car_type === 'DEMO'
              ? 'Comprado'
              : a.status === 'tasado'
                ? 'Tasado'
                : 'Pendiente';
    case 'entry_user_name':
      return (
        a.entry_user_name ||
        (a.userId && usersMap[a.userId]) ||
        (a.user_id && usersMap[a.user_id]) ||
        a.user_name ||
        a.username ||
        'Sistema'
      );
    case 'appraiser_user_name':
      return a.appraiser_user_name || usersMap[a.appraiser_id || ''] || a.appraiser_name || 'Sin asignar';
    case 'garantia_calculada':
    case 'meses_garantia':
      if (a.garantia_calculada !== undefined && a.garantia_calculada !== null) {
        return `${a.garantia_calculada} Meses`;
      }
      if (a.meses_garantia !== undefined && a.meses_garantia !== null) {
        return `${a.meses_garantia} Meses`;
      }
      return calculateWarrantyMonths(
        record.brand || (a.car_features as any)?.brand || a.brand_model,
        a.reg_date || (a.car_features as any)?.registrationDate
      ).label;
    case 'reacond':
      return a.reacond !== undefined && a.reacond !== null ? fmtEuros(a.reacond) : '';
    case 'imp_vales':
      return a.imp_vales !== undefined && a.imp_vales !== null ? fmtEuros(a.imp_vales) : '';
    case 'margen': {
      const m = margenDe(a);
      if (m !== undefined) {
        return `${m > 0 ? '+' : ''}${formatoMiles(m)} €`;
      }
      return '-';
    }
    case 'dias_stock': {
      if (!a.fecha_entrada) return '-';
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const entrada = new Date(a.fecha_entrada);
      if (isNaN(entrada.getTime())) return '-';
      entrada.setHours(0, 0, 0, 0);
      const days = Math.floor((now.getTime() - entrada.getTime()) / (1000 * 3600 * 24));
      return `${days} d`;
    }
    case 'dias_vencimiento': {
      const diff = calcularDiasVencimiento(
        a.destino,
        a.reg_date || (a.car_features as any)?.registrationDate,
        reglasVencimiento
      );
      if (diff === null) return '-';
      return diff < 0 ? `Vencido (${Math.abs(diff)}d)` : `${diff}d`;
    }
    case 'pvp_contado': {
      const val = a.pvp_contado ?? a.sale_price;
      return val !== undefined && val !== null ? fmtEuros(val) : '';
    }
    case 'precio_coste_final': {
      const val = precioCosteFinalDe(a);
      return val !== undefined ? fmtEuros(val) : '';
    }
    case 'pvp_financiado': {
      const val = precioFinanciadoDe(a);
      return val !== undefined ? fmtEuros(val) : '';
    }
    case 'precio_contado_minimo': {
      const val = record.precio_contado_minimo;
      return val !== undefined && val !== null && val !== '' ? fmtEuros(val) : '';
    }
    case 'precio_financiado_minimo': {
      const val = record.precio_financiado_minimo;
      return val !== undefined && val !== null && val !== '' ? fmtEuros(val) : '';
    }
    case 'descuento_financiacion':
      return a.descuento_financiacion !== undefined && a.descuento_financiacion !== null
        ? fmtEuros(a.descuento_financiacion)
        : '';
    case 'campana_promocional':
      return record.campana_promocional || '';
    case 'gastos_cuotas':
    case 'gastos_cuotas_seguros': {
      const gastos = record.gastos_cuotas ?? a.gastos_cuotas_seguros;
      return gastos !== undefined && gastos !== null ? fmtEuros(gastos) : '';
    }
    case 'impuesto_matriculacion':
    case 'franquicias':
    case 'valor_tasacion': {
      const importe = record[key];
      return importe !== undefined && importe !== null ? fmtEuros(importe) : '';
    }
    case 'peritacion_danos':
      return a.peritacion_danos !== undefined && a.peritacion_danos !== null ? fmtEuros(a.peritacion_danos) : '';
    case 'renting_pvp':
    case 'renting_precio_final': {
      const val = record[key];
      return val !== undefined && val !== null && val !== '' ? fmtEuros(val) : '';
    }
    case 'renting_cuota_minima':
    case 'renting_cuota_24':
    case 'renting_cuota_36':
    case 'renting_cuota_48':
    case 'renting_cuota_60': {
      const val = record[key];
      if (val === undefined || val === null || val === '') return '';
      const num = parseReportNumber(val);
      return num !== null ? `${formatoMiles(redondearEuros(num))} €/mes` : String(val);
    }
    case 'renting_primera_carga':
    case 'renting_ultima_carga':
    case 'renting_retirado_en': {
      const raw = record[key];
      if (!raw) return '';
      const d = new Date(raw);
      return isNaN(d.getTime()) ? String(raw) : d.toLocaleDateString('es-ES');
    }
    default:
      if (key in a) {
        const val = record[key];
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val);
      }
      if (a.car_features && key in a.car_features) {
        const val = (a.car_features as any)[key];
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val);
      }
      return '';
  }
}

export function exportReportRowsToExcel(
  dataToExport: Appraisal[],
  reportFieldsConfig: ReportFieldSetting[],
  ctx: ReportFormatContext
): void {
  const visibleFields = reportFieldsConfig.filter(f => f.visible);
  const headers = visibleFields.map(f => f.label);

  const exportCell = (key: string, a: Appraisal): string | number => {
    if (key === 'garantia_calculada' || key === 'meses_garantia') {
      const text = formatReportFieldValue(key, a, ctx);
      const meses = parseReportNumber((text.match(/\d+/) || [])[0]);
      return meses ?? text;
    }
    const num = getReportFieldNumericValue(key, a, ctx);
    if (num !== undefined) {
      if (num === null) return '';
      return REPORT_EURO_KEYS.has(key) ? redondearEuros(num) : num;
    }
    const raw = (a as any)[key] ?? (a.car_features as any)?.[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    return formatReportFieldValue(key, a, ctx);
  };

  const rows = dataToExport.map(a => visibleFields.map(f => exportCell(f.key, a)));
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  visibleFields.forEach((f, col) => {
    const format = REPORT_EURO_KEYS.has(f.key) ? '#,##0' : REPORT_COUNT_KEYS.has(f.key) ? '0' : null;
    if (!format) return;
    for (let row = 1; row <= rows.length; row++) {
      const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell && cell.t === 'n') cell.z = format;
    }
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Reporte');
  XLSX.writeFile(workbook, `reporte_tasaciones_${new Date().toISOString().split('T')[0]}.xlsx`);
}
