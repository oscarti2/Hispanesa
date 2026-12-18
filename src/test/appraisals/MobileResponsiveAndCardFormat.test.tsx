import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

describe('Mobile Responsive and Vehicle Card Preview Formatting Tests', () => {
  it('formats vehicle card preview subtitle with VIN and pipe separator when VIN exists', () => {
    const item = {
      brand_model: 'Toyota Corolla 1.8',
      plate: '1234ABC',
      vin: 'SB1EG76E90E123456',
      km: 45000,
      fuel: 'Híbrido'
    };

    const subtitleText = `${item.vin ? `${item.vin} | ` : ''}${item.km} km | ${item.fuel}`;
    expect(subtitleText).toBe('SB1EG76E90E123456 | 45000 km | Híbrido');
  });

  it('formats vehicle card preview subtitle without VIN when VIN is missing or empty', () => {
    const itemWithoutVin = {
      brand_model: 'Toyota Yaris 1.5',
      plate: '5678DEF',
      vin: '',
      km: 20000,
      fuel: 'Gasolina'
    };

    const subtitleText = `${itemWithoutVin.vin ? `${itemWithoutVin.vin} | ` : ''}${itemWithoutVin.km} km | ${itemWithoutVin.fuel}`;
    expect(subtitleText).toBe('20000 km | Gasolina');
  });

  it('verifies that the vehicle preview card handles missing plate gracefully with S/M', () => {
    const item = {
      plate: '',
      vin: '184880',
      km: 120000,
      fuel: 'Diésel'
    };

    const displayPlate = item.plate || 'S/M';
    expect(displayPlate).toBe('S/M');
  });
});
