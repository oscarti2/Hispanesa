// Campos de fecha en Informes: se filtran con un rango «Desde / Hasta», no como texto.

const CAMPOS_FECHA = new Set([
  'created_at',
  'vn_delivery_date',
  'reg_date',
  'itv_date',
  'fecha_creacion',
  'fecha_entrada',
  'fecha_factura',
  'fecha_pago',
  'sold_date',
  'fecha_factura_venta',
  'fecha_provisional_circulacion',
  'reservation_date',
  'recepcion_fecha',
  'renting_primera_carga',
  'renting_ultima_carga',
  'renting_retirado_en',
]);

/** ¿Es un campo de fecha? Los conocidos y cualquier otro que se llame «fecha_…» o «…_date». */
export const esCampoFecha = (key: string): boolean =>
  CAMPOS_FECHA.has(key) || /^fecha_/.test(key) || /_date$/.test(key);

/**
 * Convierte el valor guardado a fecha (día local). Acepta ISO («2026-12-01», «2026-12-01T10:00Z»),
 * «01/12/2026», «12/2026» y «2026» (matriculaciones antiguas: primer día del mes o del año),
 * Date y Timestamps de Firestore.
 */
export function parseFechaInforme(raw: unknown): Date | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'object') {
    const o = raw as any;
    if (typeof o.toDate === 'function') return parseFechaInforme(o.toDate());
    const segundos = typeof o.seconds === 'number' ? o.seconds : typeof o._seconds === 'number' ? o._seconds : null;
    return segundos !== null ? new Date(segundos * 1000) : null;
  }
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Number(m[2]), Number(m[1]) - 1, 1);
  m = s.match(/^(\d{4})$/);
  if (m) return new Date(Number(m[1]), 0, 1);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** Fecha de un campo del registro (algunos se guardan con otro nombre o dentro de otro objeto). */
export function fechaDeCampo(key: string, registro: Record<string, any>): Date | null {
  if (key === 'recepcion_fecha') return parseFechaInforme(registro.recepcion?.completada_en || registro.fecha_recepcion);
  if (key === 'sold_date') return parseFechaInforme(registro.sold_date || registro.fecha_venta);
  return parseFechaInforme(registro[key]);
}

/**
 * ¿Está la fecha dentro del rango? «Desde» y «Hasta» (AAAA-MM-DD, del selector de fecha) incluyen
 * el día entero. Sin fecha guardada no entra si hay algún límite.
 */
export function fechaEnRango(fecha: Date | null, desde?: string, hasta?: string): boolean {
  const d = (desde || '').trim();
  const h = (hasta || '').trim();
  if (!d && !h) return true;
  if (!fecha) return false;
  const inicio = d ? parseFechaInforme(d) : null;
  const finDia = h ? parseFechaInforme(h) : null;
  if (inicio && fecha < inicio) return false;
  if (finDia) {
    const fin = new Date(finDia.getFullYear(), finDia.getMonth(), finDia.getDate(), 23, 59, 59, 999);
    if (fecha > fin) return false;
  }
  return true;
}
