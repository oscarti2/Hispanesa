import { describe, it, expect } from 'vitest';

describe('Vehicle Overview PVP Contado Pricing Logic', () => {
  it('prioritizes pvp_contado when available in Stock / ALD overview', () => {
    const vehicle = {
      id: 'veh-1',
      brand_model: 'Toyota Corolla 125H',
      pvp_contado: 23500,
      sale_price: 24000,
      car_features: { price: 22000 },
      valuation_data: { finalOffer: 18000 },
      status: 'comprado'
    };

    const displayPrice = vehicle.pvp_contado ?? (
      (vehicle.status === 'vendido' ? vehicle.sale_price || vehicle.car_features?.price : vehicle.car_features?.price || vehicle.sale_price)
      || vehicle.valuation_data?.finalOffer
      || 0
    );

    expect(displayPrice).toBe(23500);
  });

  it('falls back to sale_price or car_features price if pvp_contado is not set', () => {
    const vehicle = {
      id: 'veh-2',
      brand_model: 'Toyota Yaris Hybrid',
      pvp_contado: undefined,
      sale_price: 19900,
      car_features: { price: 19900 },
      valuation_data: { finalOffer: 15000 },
      status: 'comprado'
    };

    const displayPrice = vehicle.pvp_contado ?? (
      (vehicle.status === 'vendido' ? vehicle.sale_price || vehicle.car_features?.price : vehicle.car_features?.price || vehicle.sale_price)
      || vehicle.valuation_data?.finalOffer
      || 0
    );

    expect(displayPrice).toBe(19900);
  });

  it('prioritizes pvp_contado for general vehicle views as well', () => {
    const appraisal = {
      id: 'app-1',
      brand_model: 'Toyota RAV4',
      pvp_contado: 31000,
      car_type: 'TASACION',
      status: 'comprado',
      sale_price: 32000,
      car_features: { price: 30000 },
      valuation_data: { finalOffer: 25000 }
    };

    const displayPrice = appraisal.pvp_contado ?? (
      (appraisal.status === 'vendido' 
        ? appraisal.sale_price || appraisal.car_features?.price 
        : (appraisal.status === 'comprado') 
          ? appraisal.car_features?.price || appraisal.sale_price 
          : null) 
      || appraisal.valuation_data?.finalOffer 
      || 0
    );

    expect(displayPrice).toBe(31000);
  });

  it('formats display price correctly with currency suffix', () => {
    const pvpContado = 24500;
    const formatted = `${pvpContado.toLocaleString('es-ES')} €`;
    expect(formatted).toMatch(/24\.500\s*€/);
  });
});
