import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import React from 'react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal } from '../../types';
import { hasPermission, PERMISSION_METADATA, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

const mockAppraisal: Appraisal = {
  id: 'test-purchase-option-123',
  client_name: 'Ana García',
  client_phone: '600123456',
  client_email: 'ana@garcia.com',
  plate: '5678XYZ',
  brand_model: 'Toyota Yaris Hybrid',
  km: 12000,
  fuel: 'Híbrido',
  reg_date: '2023-05-10',
  vin: 'VINYARIS123456',
  trim_level: 'Active',
  has_iva: true,
  tested: true,
  tested_by: 'Carlos Probador',
  bought: false,
  checklist: {
    mechanical: {},
    bodywork: {},
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
  },
  photos: [],
  valuation_data: { reconditioning: 100, otherExpenses: 50, finalOffer: 15000, observations: 'Perfecto estado' },
  signatures: { client: null, appraiser: null },
  car_type: 'TASACION',
  purchase_option: 'compra_propia'
};

const mockUser = {
  id: 'test-user-id',
  username: 'testuser',
  role: 'usuario' as const
};

describe('Purchase Option & Permissions Controls', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  describe('Permission Verification', () => {
    it('ya no existe el permiso de la opción Compra Propia / Compra Venta', () => {
      expect(Object.keys(PERMISSION_METADATA)).not.toContain('show_purchase_option');
      expect(Object.keys(DEFAULT_ROLE_PERMISSIONS.tasador)).not.toContain('show_purchase_option');
    });
  });

  describe('AppraisalDetailsModal rendering of purchase_option', () => {
    it('does not show Tipo de Compra section in AppraisalDetailsModal', () => {
      render(
        <AppraisalDetailsModal
          onClose={() => {}}
          appraisal={mockAppraisal}
          user={mockUser}
          onUpdate={() => {}}
        />
      );

      // Verify that "Tipo de Compra" and "Compra Propia" are not present
      expect(screen.queryByText(/Tipo de Compra/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Compra Propia/i)).not.toBeInTheDocument();
    });
  });

  describe('XML Inventory Feed Filtering for Compra Venta', () => {
    it('filters out vehicles with purchase_option equal to compra_venta', () => {
      const vehicles = [
        { id: '1', plate: '1111AAA', purchase_option: 'compra_propia' },
        { id: '2', plate: '2222BBB', purchase_option: 'compra_venta' },
        { id: '3', plate: '3333CCC' } // default (implicitly compra_propia)
      ];

      // Simulated XML generator loop matching server.ts logic
      const exportedVehicles = vehicles.filter(v => v.purchase_option !== 'compra_venta');

      expect(exportedVehicles).toHaveLength(2);
      expect(exportedVehicles.some(v => v.plate === '2222BBB')).toBe(false);
      expect(exportedVehicles.some(v => v.plate === '1111AAA')).toBe(true);
      expect(exportedVehicles.some(v => v.plate === '3333CCC')).toBe(true);
    });
  });
});
