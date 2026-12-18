import { describe, it, expect } from 'vitest';
import {
  reservaCoherente,
  mensajeReservaIncoherente,
  completarCambiosReserva,
  estadoAlDesmarcarVendido,
  marcarReserva,
  ajustarReservaPorEstado,
  avisoAlQuitarReserva,
} from '../../lib/reserva';

describe('La casilla «Reserva de Coche» y el Estado de la Venta «Reservado» van juntos', () => {
  it('detecta los descuadres reales de producción', () => {
    // 6065DWT, 2697MWD...: «Reservado» sin la casilla
    expect(reservaCoherente({ estado_venta: 'Reservado', is_reserved: false })).toBe(false);
    expect(reservaCoherente({ estado_venta: 'Reservado' })).toBe(false);
    // 2966LYM: casilla marcada pero «En venta»
    expect(reservaCoherente({ estado_venta: 'En venta', is_reserved: true })).toBe(false);
  });

  it('acepta los casos correctos, incluido un vendido que conserva su reserva', () => {
    expect(reservaCoherente({ estado_venta: 'Reservado', is_reserved: true })).toBe(true);
    expect(reservaCoherente({ estado_venta: 'En venta', is_reserved: false })).toBe(true);
    expect(reservaCoherente({ estado_venta: 'Pendiente' })).toBe(true);
    expect(reservaCoherente({ estado_venta: 'Vendido', is_reserved: true })).toBe(true);
    expect(reservaCoherente({ estado_venta: 'Vendido', is_reserved: false })).toBe(true);
  });

  it('explica al usuario qué tiene que hacer', () => {
    expect(mensajeReservaIncoherente({ estado_venta: 'Reservado', is_reserved: false })).toMatch(/Marca la reserva .* o cambia el Estado de la Venta/);
    expect(mensajeReservaIncoherente({ estado_venta: 'En venta', is_reserved: true })).toMatch(/«En venta».*Pon el Estado de la Venta en «Reservado» o desmarca la reserva/);
    expect(mensajeReservaIncoherente({ estado_venta: 'Reservado', is_reserved: true })).toBeNull();
  });
});

describe('completarCambiosReserva: cambiar uno cambia el otro', () => {
  it('poner el estado en «Reservado» marca la casilla', () => {
    const cambios: Record<string, any> = completarCambiosReserva({ estado_venta: 'En venta', is_reserved: false }, { estado_venta: 'Reservado' });
    expect(cambios).toMatchObject({ estado_venta: 'Reservado', is_reserved: true, portal_status: 'No Visible' });
    expect(cambios.reservation_date).toBeTruthy();
  });

  it('salir de «Reservado» desmarca la casilla, salvo al venderse', () => {
    expect(completarCambiosReserva({ estado_venta: 'Reservado', is_reserved: true }, { estado_venta: 'En venta' }))
      .toMatchObject({ estado_venta: 'En venta', is_reserved: false, reservation_date: '' });
    expect(completarCambiosReserva({ estado_venta: 'Reservado', is_reserved: true }, { estado_venta: 'Vendido' }))
      .toEqual({ estado_venta: 'Vendido' });
  });

  it('desmarcar la casilla de un «Reservado» lo devuelve a «En venta» (lo que dejó descuadrados a 4 coches)', () => {
    expect(completarCambiosReserva({ estado_venta: 'Reservado', is_reserved: true }, { is_reserved: false }, 'Ana'))
      .toMatchObject({ is_reserved: false, estado_venta: 'En venta', persona_cambio_estado_venta: 'Ana' });
  });

  it('marcar la casilla pone el estado en «Reservado»', () => {
    expect(completarCambiosReserva({ estado_venta: 'En venta', is_reserved: false }, { is_reserved: true }))
      .toMatchObject({ is_reserved: true, estado_venta: 'Reservado', portal_status: 'No Visible' });
  });

  it('si no cambian ni el estado ni la casilla, no toca nada (un descuadre antiguo se pide al usuario)', () => {
    const antes = { estado_venta: 'Reservado', is_reserved: false };
    expect(completarCambiosReserva(antes, { ubicacion: 'Burgos' })).toEqual({ ubicacion: 'Burgos' });
    expect(reservaCoherente({ ...antes, ubicacion: 'Burgos' })).toBe(false);
  });
});

describe('Desmarcar «Vehículo vendido»', () => {
  it('si el coche sigue reservado vuelve a «Reservado», si no a «En venta»', () => {
    expect(estadoAlDesmarcarVendido({ is_reserved: true })).toBe('Reservado');
    expect(estadoAlDesmarcarVendido({ is_reserved: false })).toBe('En venta');
    expect(estadoAlDesmarcarVendido({})).toBe('En venta');
  });
});

describe('Vendedor de la reserva y aviso al quitarla', () => {
  it('quien activa la reserva queda como Vendedor Reserva (desde la casilla o desde el estado)', () => {
    expect(marcarReserva({ estado_venta: 'En venta', is_reserved: false }, true, 'Ana', 'u-ana'))
      .toMatchObject({ is_reserved: true, estado_venta: 'Reservado', reservation_seller_id: 'u-ana' });
    // Un vendedor antiguo de una reserva quitada no se arrastra
    expect(marcarReserva({ estado_venta: 'En venta', is_reserved: false, reservation_seller_id: 'u-cesar' }, true, 'Ana', 'u-ana'))
      .toMatchObject({ reservation_seller_id: 'u-ana' });
    expect(ajustarReservaPorEstado({ estado_venta: 'En venta' }, { estado_venta: 'Reservado' }, 'u-ana'))
      .toMatchObject({ is_reserved: true, reservation_seller_id: 'u-ana' });
    expect(completarCambiosReserva({ estado_venta: 'En venta', is_reserved: false }, { estado_venta: 'Reservado' }, 'Ana', 'u-ana'))
      .toMatchObject({ reservation_seller_id: 'u-ana' });
    expect(completarCambiosReserva({ estado_venta: 'En venta', is_reserved: false }, { is_reserved: true }, 'Ana', 'u-ana'))
      .toMatchObject({ reservation_seller_id: 'u-ana' });
  });

  it('si ya estaba reservado, o los cambios traen su vendedor, se respeta', () => {
    expect(marcarReserva({ estado_venta: 'Reservado', is_reserved: true, reservation_seller_id: 'u-luis' }, true, 'Ana', 'u-ana'))
      .toMatchObject({ reservation_seller_id: 'u-luis' });
    expect(completarCambiosReserva({ estado_venta: 'En venta', is_reserved: false }, { is_reserved: true, reservation_seller_id: 'u-luis' }, 'Ana', 'u-ana'))
      .toMatchObject({ reservation_seller_id: 'u-luis' });
  });

  it('al quitar la reserva de un «Reservado» se avisa de que pasará a «En venta»', () => {
    expect(avisoAlQuitarReserva({ estado_venta: 'Reservado', is_reserved: true })).toMatch(/pasará a Estado de la Venta «En venta»/);
    // Un vendido conserva su estado: no hay aviso
    expect(avisoAlQuitarReserva({ estado_venta: 'Vendido', is_reserved: true })).toBeNull();
  });
});
