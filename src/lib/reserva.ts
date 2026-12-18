import { Appraisal } from '../types';

// La casilla «Reserva de Coche» (is_reserved) y el Estado de la Venta «Reservado» van ligados:
// cambiar uno cambia el otro.
export const ESTADO_RESERVADO = 'Reservado';
export const ESTADO_EN_VENTA = 'En venta';

export const esEstadoReservado = (estado: unknown): boolean =>
  typeof estado === 'string' && estado.trim().toLowerCase() === 'reservado';

const esEstadoVendido = (estado: unknown): boolean =>
  typeof estado === 'string' && estado.trim().toLowerCase() === 'vendido';

const hoyIso = () => new Date().toISOString().split('T')[0];

const cambioEstado = (estado: string, usuario: string) => ({
  estado_venta: estado,
  fecha_cambio_estado_venta: hoyIso(),
  persona_cambio_estado_venta: usuario,
});

// Vendedor de una reserva que se activa: el usuario que la activa (se puede cambiar después)
const vendedorAlReservar = (actual: string | undefined, usuarioId: string) => usuarioId || actual || '';

// Al marcar o desmarcar la casilla de reserva. `usuarioId`: quien la marca, que queda como Vendedor Reserva.
export function marcarReserva<T extends Partial<Appraisal>>(datos: T, reservar: boolean, usuario = '', usuarioId = ''): T {
  if (reservar) {
    return {
      ...datos,
      is_reserved: true,
      reservation_date: datos.reservation_date || hoyIso(),
      reservation_seller_id: datos.is_reserved ? datos.reservation_seller_id : vendedorAlReservar(datos.reservation_seller_id, usuarioId),
      portal_status: 'No Visible',
      ...(esEstadoReservado(datos.estado_venta) ? {} : cambioEstado(ESTADO_RESERVADO, usuario)),
    };
  }
  return {
    ...datos,
    is_reserved: false,
    reservation_date: '',
    // Si estaba como Reservado vuelve a estar en venta
    ...(esEstadoReservado(datos.estado_venta) ? cambioEstado(ESTADO_EN_VENTA, usuario) : {}),
  };
}

// Tras cambiar el Estado de la Venta: «Reservado» marca la casilla (y se piden fecha, vendedor
// y comprobante); salir de «Reservado» la desmarca, salvo al pasar a «Vendido», que es el final
// normal de una reserva y conserva sus datos.
// `usuarioId`: quien pone el estado en «Reservado», que queda como Vendedor Reserva.
export function ajustarReservaPorEstado<T extends Partial<Appraisal>>(antes: T, despues: T, usuarioId = ''): T {
  if (antes.estado_venta === despues.estado_venta) return despues;
  if (esEstadoReservado(despues.estado_venta) && !despues.is_reserved) {
    return {
      ...despues,
      is_reserved: true,
      reservation_date: despues.reservation_date || hoyIso(),
      reservation_seller_id: vendedorAlReservar(despues.reservation_seller_id, usuarioId),
      portal_status: 'No Visible',
    };
  }
  if (!esEstadoReservado(despues.estado_venta) && !esEstadoVendido(despues.estado_venta) && despues.is_reserved) {
    return { ...despues, is_reserved: false, reservation_date: '' };
  }
  return despues;
}

// --- Regla única: la casilla «Reserva de Coche» y el Estado de la Venta «Reservado» van juntos ---
// Coherente si: Estado «Reservado» ⇔ casilla marcada. Excepción: un coche «Vendido» puede
// conservar la reserva (es el final normal de una reserva).
export function reservaCoherente(d: Partial<Appraisal> | null | undefined): boolean {
  if (!d) return true;
  if (esEstadoVendido(d.estado_venta)) return true;
  return esEstadoReservado(d.estado_venta) === (d.is_reserved === true);
}

/** Mensaje para el usuario cuando la reserva y el Estado de la Venta no cuadran (o null si cuadran). */
export function mensajeReservaIncoherente(d: Partial<Appraisal> | null | undefined): string | null {
  if (!d || reservaCoherente(d)) return null;
  if (esEstadoReservado(d.estado_venta)) {
    return 'El Estado de la Venta es «Reservado» pero la casilla «Reserva de Coche» no está marcada. ' +
      'Marca la reserva (con su fecha, vendedor y comprobante) o cambia el Estado de la Venta.';
  }
  return `La casilla «Reserva de Coche» está marcada pero el Estado de la Venta es «${d.estado_venta || 'sin estado'}». ` +
    'Pon el Estado de la Venta en «Reservado» o desmarca la reserva.';
}

/**
 * Completa unos cambios para que la reserva y el Estado de la Venta sigan ligados:
 * - si cambia el Estado de la Venta, manda el estado (marca o desmarca la casilla);
 * - si solo cambia la casilla, manda la casilla (pone «Reservado» o vuelve a «En venta»).
 * Devuelve los cambios con los campos que hacía falta añadir. No arregla datos que ya venían
 * descuadrados y no se tocan: eso lo detecta reservaCoherente para pedírselo al usuario.
 */
export function completarCambiosReserva<T extends Record<string, any>>(antes: Partial<Appraisal>, cambios: T, usuario = '', usuarioId = ''): T {
  const despues = { ...antes, ...cambios } as Partial<Appraisal>;
  const cambiaEstado = 'estado_venta' in cambios && cambios.estado_venta !== antes.estado_venta;
  const cambiaCasilla = 'is_reserved' in cambios && Boolean(cambios.is_reserved) !== Boolean(antes.is_reserved);
  if (cambiaEstado) {
    // Si los cambios ya traen el vendedor de la reserva, se respeta
    const ajustado = ajustarReservaPorEstado(antes, despues, 'reservation_seller_id' in cambios ? '' : usuarioId);
    const extra: Record<string, any> = {};
    for (const k of ['is_reserved', 'reservation_date', 'reservation_seller_id', 'portal_status'] as const) {
      if (ajustado[k] !== despues[k]) extra[k] = ajustado[k];
    }
    return { ...cambios, ...extra };
  }
  if (cambiaCasilla) {
    if (despues.is_reserved === true && !esEstadoReservado(despues.estado_venta) && !esEstadoVendido(despues.estado_venta)) {
      return {
        ...cambios,
        ...cambioEstado(ESTADO_RESERVADO, usuario),
        portal_status: 'No Visible',
        reservation_date: despues.reservation_date || hoyIso(),
        ...('reservation_seller_id' in cambios ? {} : { reservation_seller_id: vendedorAlReservar(despues.reservation_seller_id, usuarioId) }),
      };
    }
    if (despues.is_reserved !== true && esEstadoReservado(despues.estado_venta)) {
      return { ...cambios, ...cambioEstado(ESTADO_EN_VENTA, usuario), reservation_date: '' };
    }
  }
  return cambios;
}

/** Estado de la Venta al desmarcar «Vehículo vendido»: si el coche sigue reservado vuelve a «Reservado». */
export const estadoAlDesmarcarVendido = (d: Partial<Appraisal>): string =>
  d.is_reserved === true ? ESTADO_RESERVADO : ESTADO_EN_VENTA;

/** Aviso al desmarcar «Reserva de Coche» (o null si el Estado de la Venta no va a cambiar). */
export function avisoAlQuitarReserva(d: Partial<Appraisal>): string | null {
  return d.is_reserved === true && esEstadoReservado(d.estado_venta)
    ? 'Al quitar la reserva, el coche pasará a Estado de la Venta «En venta». ¿Quieres continuar?'
    : null;
}
