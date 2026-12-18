import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';

describe('Purchase Form Unified Fields Verification', () => {
  const mockCatalogs = {
    sociedades: [{ id: '1', name: 'Bafer S.L.' }],
    origenes: [{ id: '1', name: 'Rent a Car' }],
    estados_coche: [{ id: '1', name: 'Venta' }],
    ubicaciones: [{ id: '1', name: 'Burgos' }],
    estados_venta: [{ id: '1', name: 'Disponible' }]
  };

  const mockUsersMap = { 'user-1': 'Juan' };
  const mockUsersRolesMap = { 'user-1': 'admin' };

  it('verifies that Selector Tipo de Compra and Campo Origen are present in unified PurchaseLogisticsForm', () => {
    render(
      <PurchaseLogisticsForm
        formData={{
          sociedad: 'Bafer S.L.',
          origen: 'Rent a Car',
          tipo_compra: 'Efectiva',
          fecha_factura: '2026-09-01',
          estado_coche: 'Venta',
          ubicacion: 'Burgos',
          movimiento_destino: 'Burgos',
          persona_receptora: 'Juan',
          estado_venta: 'Disponible'
        }}
        setFormData={() => {}}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
        user={{ id: 'user-1', username: 'Juan', role: 'admin' }}
      />
    );

    // Verify "Tipo de Compra" label and select are present
    expect(screen.getByText(/Tipo de Compra/i)).toBeInTheDocument();

    // Verify "Origen" label for purchase origin select is present
    expect(screen.getByText(/^Origen \*/i)).toBeInTheDocument();
  });
});
