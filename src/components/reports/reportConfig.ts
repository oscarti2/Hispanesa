import { isTasacionRecord, isRentingRecord } from '../../lib/vehicleTabs';
import { multiValueMatchesSelected } from '../../utils/vehicleFilters';
import { perteneceAEntidad, type ConcreteReportEntity } from '../ReportCustomizer';
import { getRecordReportEntity } from '../../lib/reportEntityFields';

export type Ambito = 'todos' | 'tasaciones' | 'vehiculos' | 'compras' | 'stock' | 'renting';

const esVehiculo = (a: any): boolean => getRecordReportEntity(a) === 'compra_stock';

// El ámbito de un informe es su entidad (Tasaciones, Vehículos o Renting), que se elige en
// Configurar Informe: no se mezclan. 'todos', 'compras' y 'stock' solo existen en informes
// guardados antiguos y se convierten al cargarlos (ver ambitoDeInformeGuardado).
export const AMBITOS: { id: Ambito; titulo: string; incluye: (a: any) => boolean }[] = [
  { id: 'tasaciones', titulo: 'Tasaciones', incluye: isTasacionRecord },
  // Todos los coches de `vehicles`: compras, stock, vendidos y Ayvens (según «Incluir Ayvens»)
  { id: 'vehiculos', titulo: 'Vehículos', incluye: esVehiculo },
  { id: 'renting', titulo: 'Renting', incluye: isRentingRecord },
];

export const entidadDeAmbito = (ambito: Ambito | string | undefined): ConcreteReportEntity => {
  if (ambito === 'tasaciones') return 'tasacion';
  if (ambito === 'renting') return 'renting';
  return 'compra_stock';
};

/** Ámbito de cada entidad. */
export const ambitoDeEntidad = (entidad: ConcreteReportEntity, _actual?: Ambito | string): Ambito => {
  if (entidad === 'tasacion') return 'tasaciones';
  if (entidad === 'renting') return 'renting';
  return 'vehiculos';
};

/**
 * Informes guardados con el antiguo ámbito «Vehículos · Stock»: pasan a Vehículos con el filtro
 * «Vehículo Vendido = No», para seguir sacando los mismos coches (los que no se han vendido).
 */
export const filtrarNoVendidosPorAmbitoAntiguo = (ambito: unknown): boolean => ambito === 'stock';

/**
 * Ámbito de un informe guardado. Los antiguos sin ámbito o con «Todos los registros» se
 * asignan a la entidad a la que pertenecen la mayoría de sus columnas y filtros
 * (en caso de duda, Vehículos · Todos, que es de lo que son casi todos).
 */
export function ambitoDeInformeGuardado(ambito: unknown, claves: string[] = []): Ambito {
  if (ambito === 'tasaciones' || ambito === 'vehiculos' || ambito === 'renting') return ambito;
  // «Compras» y «Stock» eran ámbitos de Vehículos
  if (ambito === 'compras' || ambito === 'stock') return 'vehiculos';
  const exclusivas: Record<ConcreteReportEntity, number> = { tasacion: 0, compra_stock: 0, renting: 0 };
  for (const key of claves) {
    const de = (['tasacion', 'compra_stock', 'renting'] as ConcreteReportEntity[]).filter((e) => perteneceAEntidad({ key }, e));
    if (de.length === 1) exclusivas[de[0]] += 1;
  }
  const max = Math.max(exclusivas.tasacion, exclusivas.compra_stock, exclusivas.renting);
  if (max > 0 && exclusivas.tasacion === max && exclusivas.compra_stock < max) return 'tasaciones';
  if (max > 0 && exclusivas.renting === max && exclusivas.compra_stock < max) return 'renting';
  return 'vehiculos';
}

// Opción de los desplegables de filtro para encontrar los coches sin ese dato
export const SIN_VALOR = '__sin_valor__';
export const OPCION_SIN_VALOR = { value: SIN_VALOR, label: '(Sin valor)' };

export const coincideSeleccion = (valores: string[], seleccion: string[]): boolean => {
  const conValor = valores.filter((v) => !!String(v ?? '').trim());
  const resto = seleccion.filter((s) => s !== SIN_VALOR);
  return (
    (seleccion.includes(SIN_VALOR) && conValor.length === 0) ||
    (resto.length > 0 && multiValueMatchesSelected(conValor, resto))
  );
};

export const DEFAULT_FILTER_STATE = {
  // Coches de los que parte el informe, con la misma definición que cada pestaña de la app
  ambito: 'tasaciones' as Ambito,
  // Por defecto los informes son de nuestros coches; los de Ayvens solo si se pide
  incluirAyvens: false,
  startDate: '',
  endDate: '',
  search: '',
  statuses: [] as string[],
  appraiserIds: [] as string[],
  vendedorIds: [] as string[],
  client: '',
  vin: '',
  minPrice: '',
  maxPrice: '',
  carTypes: [] as string[],
  delegaciones: [] as string[],
  verifiedBy: '',
  hasIva: [] as string[],
  tested: [] as string[],
  vehicleConditions: [] as string[],
  fuels: [] as string[],
  transmissions: [] as string[],
  interestedIn: '',
  clientDni: '',
  brands: [] as string[],
  models: [] as string[],
  regions: [] as string[],
  stores: [] as string[],
};

// Campos de texto que se filtran con desplegable de valores (el resto, con texto libre)
export const DESPLEGABLES_INFORME: readonly string[] = [
  'sociedad',
  'portal_status',
  'estado_portales',
  'campana_promocional',
  'coche_asignado_a',
  'tipo_compra',
  'tipo_vo',
  'publish_in_portals',
  'estado_venta',
  'origen',
  'estado_coche',
  'ubicacion',
  'destino',
  'movimiento_destino',
  'persona_receptora',
  'color',
  'interior',
  'source',
  'trim_level',
  'motor',
  'vendido',
  'reservation_seller_id',
  'carroceria',
  'environmental_badge',
  'is_4x4',
  'tipo_iva',
  'creado_por',
  'carfax_disponible',
  'recepcion_estado',
  'recepcion_por',
  'recepcion_llaves',
  'recepcion_libros',
  'vendido',
  'sale_type',
  'seller_user_id',
  'sociedad_venta',
  'entidad_financiera',
  'meses_financiacion',
  'is_reserved',
  'reservation_receipt_url',
  'facilitea',
  'renting_proveedor',
  'renting_estado',
  'renting_segmento',
];
