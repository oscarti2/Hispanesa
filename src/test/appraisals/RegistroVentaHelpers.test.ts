import { describe, it, expect } from 'vitest';
import { precioVentaInicial, pvpSugerido, precioVentaDesdeInput, vendedorVentaInicial } from '../../lib/registroVenta';

describe('precioVentaInicial', () => {
  it('usa el Precio de Venta guardado', () => {
    expect(precioVentaInicial({ sale_price: 19990, pvp_contado: 21000 })).toBe(19990);
    expect(precioVentaInicial({ status: 'vendido', sale_price: '19990', pvp_contado: 21000 })).toBe(19990);
  });
  it('en una venta nueva propone el PVP contado', () => {
    expect(precioVentaInicial({ status: 'comprado', sale_price: 0, pvp_contado: 21000 })).toBe(21000);
  });
  it('en un coche vendido sin precio guardado no inventa uno', () => {
    expect(precioVentaInicial({ status: 'vendido', pvp_contado: 21000 })).toBeNull();
    expect(precioVentaInicial({ estado_venta: 'Vendido', sale_price: 0, pvp_contado: 21000 })).toBeNull();
    expect(precioVentaInicial({ vendido: true, pvp_contado: 21000 })).toBeNull();
  });
  it('pvpSugerido solo aparece si falta el Precio de Venta', () => {
    expect(pvpSugerido({ status: 'vendido', pvp_contado: 21000 })).toBe(21000);
    expect(pvpSugerido({ status: 'vendido', sale_price: 19990, pvp_contado: 21000 })).toBeNull();
  });
});

describe('precioVentaDesdeInput', () => {
  it('guarda el número y la fecha en que se puso', () => {
    const r = precioVentaDesdeInput('19990');
    expect(r.sale_price).toBe(19990);
    expect(r.sale_price_added_at).toBeTruthy();
  });
  it('vaciarlo deja 0 (sin precio de venta)', () => {
    expect(precioVentaDesdeInput('')).toEqual({ sale_price: 0 });
  });
});

describe('vendedorVentaInicial', () => {
  it('prioriza el vendedor guardado, luego el de la reserva activa, luego el usuario', () => {
    expect(vendedorVentaInicial({ seller_user_id: 'a', is_reserved: true, reservation_seller_id: 'b' }, 'c')).toBe('a');
    expect(vendedorVentaInicial({ is_reserved: true, reservation_seller_id: 'b' }, 'c')).toBe('b');
    expect(vendedorVentaInicial({ is_reserved: false, reservation_seller_id: 'b' }, 'c')).toBe('c');
    expect(vendedorVentaInicial({}, undefined)).toBe('');
  });
});
