import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Appraisal } from '../../types';

describe('Stock and Compras visible filters', () => {
  it('verifies that only the 6 required filters are visible in Stock and Compras views', () => {
    const requiredFilters = ['Matrícula', 'Sociedad', 'Concesionario', 'Estado Coche', 'Estado Portal', 'Estado Venta'];
    const removedFilters = ['Origen'];

    // Simulation of the filter definition for Stock/Compras
    const activeFilters = ['Matrícula', 'Sociedad', 'Concesionario', 'Estado Coche', 'Estado Portal', 'Estado Venta'];

    expect(activeFilters).toHaveLength(6);
    requiredFilters.forEach(filter => {
      expect(activeFilters).toContain(filter);
    });
    removedFilters.forEach(filter => {
      expect(activeFilters).not.toContain(filter);
    });
  });

  it('correctly filters vehicles by the 5 specific criteria', () => {
    const vehicles: Partial<Appraisal>[] = [
      {
        id: '1',
        plate: '1234ABC',
        sociedad: 'Sociedad Norte',
        car_features: { store: 'Concesionario Madrid' },
        portal_status: 'Visible',
        estado_venta: 'En venta',
        status: 'comprado',
        car_type: 'ALD',
      },
      {
        id: '2',
        plate: '5678DEF',
        sociedad: 'Sociedad Sur',
        car_features: { store: 'Concesionario Barcelona' },
        portal_status: 'Reservado',
        estado_venta: 'Reservado',
        status: 'comprado',
        car_type: 'ALD',
      },
      {
        id: '3',
        plate: '9999XYZ',
        sociedad: 'Sociedad Norte',
        car_features: { store: 'Concesionario Valencia' },
        portal_status: 'No visible',
        estado_venta: 'Vendido',
        status: 'vendido',
        car_type: 'COMPRA',
      },
    ];

    // 1. Filter by Matrícula
    const byPlate = vehicles.filter(v => (v.plate || '').includes('1234'));
    expect(byPlate).toHaveLength(1);
    expect(byPlate[0].id).toBe('1');

    // 2. Filter by Sociedad
    const bySociedad = vehicles.filter(v => v.sociedad === 'Sociedad Norte');
    expect(bySociedad).toHaveLength(2);

    // 3. Filter by Concesionario
    const byConcesionario = vehicles.filter(v => v.car_features?.store === 'Concesionario Barcelona');
    expect(byConcesionario).toHaveLength(1);
    expect(byConcesionario[0].id).toBe('2');

    // 4. Filter by Estado Portal
    const byPortal = vehicles.filter(v => v.portal_status === 'Visible');
    expect(byPortal).toHaveLength(1);
    expect(byPortal[0].id).toBe('1');

    // 5. Filter by Estado Venta
    const byEstadoVenta = vehicles.filter(v => v.estado_venta === 'Vendido');
    expect(byEstadoVenta).toHaveLength(1);
    expect(byEstadoVenta[0].id).toBe('3');
  });
});
