import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal, User } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: {
    currentUser: {
      uid: 'admin-123',
      displayName: 'Administrador',
      email: 'admin@bafer.es'
    }
  },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

const mockUserAdmin: User = {
  id: 'admin-123',
  username: 'Admin Test',
  email: 'admin@bafer.es',
  role: 'admin'
};

const mockAppraisal: Appraisal = {
  id: 'app-vehicle-layout',
  plate: '9630LWF',
  vin: 'JTJCCBAZ005000206',
  brand_model: 'LEXUS NX350H',
  fuel: 'Híbrido',
  km: 49317,
  reg_date: '2022-02-01',
  vehicle_condition: 'Vehiculo Ocasion',
  car_type: 'ALD',
  location: 'Lexus Leon',
  user_name: 'Andres Tejerina',
  client_dni: '12345678Z',
  jato_id: 'JATO-9988',
  katashiko: 'ZSA44L-ANXMKW',
  trim_level: 'BUSSINES CITY 2WD',
  status: 'tasado',
  valuation_data: { finalOffer: 35000, reconditioning: 0, otherExpenses: 0, observations: '' },
  checklist: {} as any,
  photos: [],
  signatures: { client: null, appraiser: null }
} as unknown as Appraisal;

describe('Vehicle Details Layout Fields Verification', () => {
  it('does not display Codigo JATO or DNI/NIE in Datos Principales, while keeping VIN', () => {
    render(
      <AppraisalDetailsModal
        appraisal={mockAppraisal}
        user={mockUserAdmin}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
      />
    );

    // Section "Datos Principales" is rendered for ALD/Stock
    const mainSectionTitle = screen.getByText('Datos Principales');
    expect(mainSectionTitle).toBeInTheDocument();

    const mainSection = mainSectionTitle.closest('section');
    expect(mainSection).not.toBeNull();

    if (mainSection) {
      // In Datos Principales:
      // SHOULD NOT contain "Código JATO" or "DNI / NIE Cliente"
      expect(mainSection.textContent).not.toContain('Código JATO');
      expect(mainSection.textContent).not.toContain('DNI / NIE Cliente');

      // SHOULD contain Bastidor, Matrícula, Versión, Ubicación
      expect(mainSection.textContent).toContain('Bastidor (VIN)');
      expect(mainSection.textContent).toContain('Matrícula');
      expect(mainSection.textContent).toContain('Versión');
    }
  });

  it('does not display Garantia in Estado y Varios, but displays Etiqueta DGT, Estado Portales and CarFax', () => {
    render(
      <AppraisalDetailsModal
        appraisal={mockAppraisal}
        user={mockUserAdmin}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
      />
    );

    const estadoSectionTitle = screen.getByText('Estado y Varios');
    expect(estadoSectionTitle).toBeInTheDocument();

    const estadoContainer = estadoSectionTitle.closest('.space-y-3');
    expect(estadoContainer).not.toBeNull();

    if (estadoContainer) {
      // Must NOT have "Garantía" in Estado y Varios
      expect(estadoContainer.textContent).not.toContain('Garantía');

      // Must have "Etiqueta DGT", "Estado Portales", and "CarFax / Informe DGT"
      expect(estadoContainer.textContent).toContain('Etiqueta DGT');
      expect(estadoContainer.textContent).toContain('Estado Portales');
      expect(estadoContainer.textContent).toContain('CarFax / Informe DGT');
    }
  });

  it('formats technical specifications without decimals for CV, Puertas, Cilindrada, Plazas, Marchas', () => {
    const appraisalWithDecimals = {
      ...mockAppraisal,
      cv: '180.0',
      doors: '5.0',
      engine_cc: '1987.0',
      gears: '6.0',
      seats: '5.0',
      car_features: {
        power: '180.0',
        doors: '5.0',
        engine_size: '1987.0',
        gears: '6.0',
        seats: '5.0'
      }
    } as unknown as Appraisal;

    render(
      <AppraisalDetailsModal
        appraisal={appraisalWithDecimals}
        user={mockUserAdmin}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
      />
    );

    const specsSectionTitle = screen.getByText('Especificaciones Técnicas');
    expect(specsSectionTitle).toBeInTheDocument();

    const specsContainer = specsSectionTitle.closest('.space-y-3');
    expect(specsContainer).not.toBeNull();

    if (specsContainer) {
      // Must NOT contain trailing decimals like 180.0 or 5.0
      expect(specsContainer.textContent).not.toContain('180.0');
      expect(specsContainer.textContent).not.toContain('5.0');
      expect(specsContainer.textContent).not.toContain('1987.0');
      expect(specsContainer.textContent).not.toContain('6.0');

      // Must contain formatted integer values
      expect(specsContainer.textContent).toContain('180');
      expect(specsContainer.textContent).toContain('5');
      expect(specsContainer.textContent).toContain('1987');
      expect(specsContainer.textContent).toContain('6');
    }
  });

  it('verifies role permissions for viewing and editing vehicle appraisal fields', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_all_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_all_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'edit_all_fields')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'edit_all_fields')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'edit_all_fields')).toBe(false);
  });
});
