// Valores con los que se abre el Registro de Venta de un coche.
//
// El Precio de Venta es un único campo (`sale_price`): el mismo que se ve en la ficha
// («Vehículo vendido») y en la ventana de Registrar Venta, se escriba donde se escriba.

type DatosVenta = {
  status?: string;
  vendido?: boolean;
  estado_venta?: string;
  sale_price?: number | string | null;
  pvp_contado?: number | string | null;
  seller_user_id?: string;
  is_reserved?: boolean;
  reservation_seller_id?: string;
};

const positivo = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const estaVendido = (a: DatosVenta | null | undefined): boolean =>
  a?.status === 'vendido' ||
  a?.vendido === true ||
  String(a?.estado_venta || '').trim().toLowerCase() === 'vendido';

/**
 * Precio con el que se abre el Registro de Venta.
 * - Si el coche ya tiene Precio de Venta guardado, ese (el mismo que enseña la ficha).
 * - Si se está registrando una venta nueva, se propone el PVP contado.
 * - Si ya está vendido sin precio guardado, vacío: no se enseña un valor que no está en la ficha.
 */
export function precioVentaInicial(a: DatosVenta | null | undefined): number | null {
  const guardado = positivo(a?.sale_price);
  if (guardado !== null) return guardado;
  if (estaVendido(a)) return null;
  return positivo(a?.pvp_contado);
}

/** PVP contado que se sugiere cuando un coche vendido no tiene Precio de Venta guardado. */
export function pvpSugerido(a: DatosVenta | null | undefined): number | null {
  return positivo(a?.sale_price) === null ? positivo(a?.pvp_contado) : null;
}

/**
 * Cambios al escribir el Precio de Venta en la ficha. Vaciarlo guarda 0, que en toda la app
 * significa «sin precio de venta» (el Registro de Venta vuelve a pedirlo).
 */
export function precioVentaDesdeInput(valor: string): { sale_price: number; sale_price_added_at?: string } {
  const n = positivo(valor);
  return n === null ? { sale_price: 0 } : { sale_price: n, sale_price_added_at: new Date().toISOString() };
}

/**
 * Vendedor con el que se abre el Registro de Venta: el ya guardado; si no hay, el de la
 * reserva activa (la venta sigue a la reserva); y si tampoco, el usuario que registra.
 */
export function vendedorVentaInicial(a: DatosVenta | null | undefined, usuarioId?: string): string {
  if (a?.seller_user_id) return a.seller_user_id;
  if (a?.is_reserved === true && a.reservation_seller_id) return a.reservation_seller_id;
  return usuarioId || '';
}
