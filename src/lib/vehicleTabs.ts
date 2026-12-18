// Qué registro pertenece a cada pestaña (Renting, Stock, Compras).
// Lo usan tanto App.tsx (para pintar cada pestaña) como el servidor (para decidir
// qué puede recibir cada usuario), de forma que ambos apliquen la misma definición.

type TabRecord = {
  entity_type?: 'tasacion' | 'vehiculo' | 'renting' | string;
  _collection?: string;
  car_type?: string;
  source?: string;
  bought?: boolean;
  vendido?: boolean;
  status?: string;
  estado_venta?: string;
  [campo: string]: any;
};

export const isRentingRecord = (a: TabRecord): boolean =>
  a.entity_type === 'renting' ||
  a._collection === 'renting_ofertas' ||
  a.car_type === 'RENTING' ||
  a.source === 'renting_gmail';

// En stock: Vehículos de Compra/Demo/Compra Externa/ALD mientras no estén vendidos
export const isStockRecord = (a: TabRecord): boolean => {
  if (isRentingRecord(a)) return false;
  if (a.entity_type === 'tasacion' || a._collection === 'appraisals') {
    // En el modelo separado, las tasaciones puras nunca entran en Stock (su vehículo vive en `vehicles`).
    // Solo permitimos fallback en documentos legacy sin entity_type.
    if (a.entity_type === 'tasacion' || a._collection === 'appraisals') return false;
  }
  const isSold =
    a.status === 'vendido' ||
    a.estado_venta?.toLowerCase() === 'vendido' ||
    a.vendido === true;
  if (isSold) return false;
  if (a.entity_type === 'vehiculo' || a._collection === 'vehicles') return true;
  return (
    a.car_type === 'COMPRA' ||
    a.car_type === 'ALD' ||
    a.car_type === 'DEMO' ||
    a.car_type === 'COMPRA_EXTERNA' ||
    a.bought === true ||
    a.status === 'comprado'
  );
};

// Compras: vehículos propios (incluidos vendidos), excluyendo Ayvens/ALD y renting
export const isCompraRecord = (a: TabRecord): boolean => {
  if (isRentingRecord(a) || a.car_type === 'ALD') return false;
  if (a.entity_type === 'tasacion' || a._collection === 'appraisals') return false;
  if (a.entity_type === 'vehiculo' || a._collection === 'vehicles') return true;
  const isDirectCompra = a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA';
  const isBoughtCar = a.bought === true || a.status === 'comprado' || a.status === 'vendido' || a.vendido === true;
  return isDirectCompra || isBoughtCar;
};

export const isOwnRecord = (a: { userId?: string; user_id?: string }, uid: string | undefined): boolean =>
  !!uid && (a.userId === uid || a.user_id === uid);

// Tasaciones: colección `appraisals` (pendientes, tasadas o compradas con enlace al vehículo).
// Nunca incluye registros de `vehicles`, Ayvens ni renting.
export const isTasacionRecord = (a: TabRecord): boolean => {
  if (isRentingRecord(a) || a.car_type === 'ALD') return false;
  if (a.entity_type === 'vehiculo' || a._collection === 'vehicles') return false;
  if (a.entity_type === 'tasacion' || a._collection === 'appraisals') return true;
  return a.car_type === 'TASACION' ||
    a.from_tasacion === true ||
    a.origin_tab === 'tasaciones' ||
    (!!a.tipo_tasacion && a.tipo_tasacion !== 'Compra') ||
    !a.car_type ||
    (Array.isArray(a.photos) && a.photos.length > 0) ||
    (!!a.valuation_data && ((a.valuation_data.finalOffer || 0) > 0 || !!a.valuation_data.observations)) ||
    (Array.isArray(a.damage_photos) && a.damage_photos.length > 0) ||
    !!a.appraiser_id;
};
