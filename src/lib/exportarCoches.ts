import { Appraisal } from '../types';
import { ColumnaExcel } from './exportarExcel';
import { esCochePropioComprado, esCocheALD } from './precios';
import { getEffectiveConcesionario, getEstadoVentaDisplay } from '../utils/vehicleFilters';

// Datos básicos de los coches de Compras, Stock y Tasación para exportar a Excel:
// lo que enseña la tarjeta del listado, más la fecha de entrada y la sociedad.
export type PestanaCoches = 'compras' | 'ald' | 'appraisals';

export const colorCoche = (a: Appraisal): string => a.color || a.car_features?.color || '';

const esTasacionActiva = (a: Appraisal): boolean => {
  if (esCochePropioComprado(a) || esCocheALD(a) || a.car_type === 'RENTING' || (a as any).source === 'renting_gmail') {
    return false;
  }
  return (
    a.car_type === 'TASACION' ||
    a.status === 'tasado' ||
    a.status === 'pendiente_tasar' ||
    (a as any).entity_type === 'tasacion' ||
    (a as any).origin_tab === 'tasaciones'
  );
};

// Mismo importe que enseña la tarjeta:
// - En tasaciones activas (no compradas/vendidas ni stock ALD/renting) el importe es siempre la Oferta Final
//   de tasación, evitando que campos heredados como pvp_contado o car_features.price muestren un valor distinto.
// - En compras/stock/vendidos se muestra el PVP/precio de venta (nunca la oferta de compra en coches propios).
export const precioTarjeta = (a: Appraisal): number => {
  if (esTasacionActiva(a)) {
    return Number(a.valuation_data?.finalOffer || 0) || 0;
  }
  return (
    (a.status === 'vendido' ? a.sale_price : undefined) ||
    a.pvp_contado ||
    a.car_features?.price ||
    a.sale_price ||
    (esCochePropioComprado(a) ? 0 : a.valuation_data?.finalOffer) ||
    0
  );
};

// Etiqueta de estado de la tarjeta (Tasación)
export const estadoTarjeta = (a: Appraisal): string =>
  a.car_type === 'RENTING' ? 'Renting' :
  a.status === 'vendido' ? 'Vendido' :
  a.car_type === 'ALD' ? 'Stock' :
  (a.bought || a.status === 'comprado' || a.car_type === 'COMPRA' || a.car_type === 'COMPRA_EXTERNA' || a.car_type === 'DEMO') ? 'Comprado' :
  a.status === 'tasado' ? 'Tasado' : 'Pendiente';

// Fecha en el día local ('YYYY-MM-DD'): una marca de tiempo de madrugada no debe caer en el día anterior
const diaLocal = (v: unknown): string => {
  if (typeof v !== 'string' || !v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v) || !v.includes('T')) return v;
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const marca = (a: Appraisal) => a.car_features?.brand || a.brand_model?.split(' ')[0] || '';
const modelo = (a: Appraisal) => a.car_features?.model || a.brand_model?.split(' ').slice(1).join(' ') || '';
const estadoVenta = (a: Appraisal) => getEstadoVentaDisplay(a.estado_venta, a.status).label;
// El "Estado Portales" de la ficha (Visible, No Visible...), tal cual
const visiblePortales = (a: Appraisal) => a.portal_status || (a as any).estado_portales || '';
// Ubicación del coche de la ficha (los registros antiguos la tienen solo en "location")
const ubicacion = (a: Appraisal) => (a as any).ubicacion || (a as any).location || '';

export function columnasExcelCoches(pestana: PestanaCoches, usersMap: Record<string, string> = {}): ColumnaExcel<Appraisal>[] {
  // Stock y Compras llevan Marca y Modelo por separado, así que no repiten "Marca y modelo" junta.
  // Tasaciones no las lleva por separado y mantiene la columna junta.
  const marcaYModelo: ColumnaExcel<Appraisal>[] = pestana === 'appraisals'
    ? [{ titulo: 'Marca y modelo', valor: a => a.brand_model }]
    : [];
  const comunes: ColumnaExcel<Appraisal>[] = [
    ...marcaYModelo,
    { titulo: 'Matrícula', valor: a => a.plate },
    { titulo: 'Color', valor: colorCoche },
    { titulo: 'Km', valor: a => a.km, formato: 'entero' },
    { titulo: 'Combustible', valor: a => a.fuel },
    { titulo: pestana === 'ald' ? 'PVP contado (€)' : 'Precio (€)', valor: precioTarjeta, formato: 'euros' },
  ];
  const finales: ColumnaExcel<Appraisal>[] = [
    { titulo: 'Fecha entrada', valor: a => diaLocal(a.fecha_entrada), formato: 'fecha' },
    { titulo: 'Sociedad', valor: a => a.sociedad },
  ];
  const propias: Record<PestanaCoches, ColumnaExcel<Appraisal>[]> = {
    ald: [
      { titulo: 'Estado venta', valor: estadoVenta },
      { titulo: 'Estado del Coche', valor: a => a.estado_coche },
      { titulo: 'Ubicación', valor: ubicacion },
      { titulo: 'Visible portales', valor: visiblePortales },
      { titulo: 'Concesionario', valor: a => getEffectiveConcesionario(a) },
      { titulo: 'Marca', valor: marca },
      { titulo: 'Modelo', valor: modelo },
    ],
    compras: [
      { titulo: 'Origen', valor: a => a.origen },
      { titulo: 'Estado del Coche', valor: a => a.estado_coche },
      { titulo: 'Ubicación', valor: ubicacion },
      { titulo: 'Estado venta', valor: estadoVenta },
      { titulo: 'Visible portales', valor: visiblePortales },
      { titulo: 'Marca', valor: marca },
      { titulo: 'Modelo', valor: modelo },
    ],
    appraisals: [
      { titulo: 'Estado', valor: estadoTarjeta },
      { titulo: 'Cliente', valor: a => a.client_name },
      { titulo: 'Vendedor', valor: a => (a.userId && usersMap[a.userId]) || (a.user_id && usersMap[a.user_id]) || a.user_name || a.username },
      { titulo: 'Tasador', valor: a => (a.appraiser_id && usersMap[a.appraiser_id]) || a.appraiser_name },
      { titulo: 'Interesado en', valor: a => a.interested_in },
      { titulo: 'F. prev. entrega', valor: a => diaLocal(a.vn_delivery_date), formato: 'fecha' },
      { titulo: 'F. tasación', valor: a => diaLocal(a.created_at), formato: 'fecha' },
    ],
  };
  return [...comunes, ...propias[pestana], ...finales];
}
