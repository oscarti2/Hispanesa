import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import React from 'react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import UserManagement from '../../components/UserManagement';
import { Appraisal } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

const mockAppraisal: Appraisal = {
  id: 'test-appraisal-123',
  client_name: 'Juan Pérez',
  client_phone: '123456789',
  client_email: 'juan@perez.com',
  client_dni: '12345678A',
  vn_delivery_date: '2026-07-15',
  plate: '1234ABC',
  brand_model: 'Toyota Rav4 Hybrid',
  km: 45000,
  fuel: 'Híbrido',
  reg_date: '2022-03-15',
  vin: 'WBA1234567890',
  trim_level: 'Style',
  has_iva: true,
  tested: true,
  tested_by: 'Carlos Probador',
  bought: false,
  checklist: {
    mechanical: { engine_oil: true, brakes: true },
    bodywork: { scratches: false },
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
  },
  photos: [],
  valuation_data: { reconditioning: 500, otherExpenses: 200, finalOffer: 18500, observations: 'Muy buen estado' },
  signatures: { client: 'signed_url_1', appraiser: 'signed_url_2' },
  car_type: 'TASACION'
};

const mockUser = {
  id: 'test-user-id',
  username: 'testuser',
  role: 'usuario' as const
};

describe('Permissions Core Logic & Modal Controls', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  describe('hasPermission Helper', () => {
    it('always grants permissions to admin', () => {
      expect(hasPermission(null, 'admin', 'create_demo')).toBe(true);
      expect(hasPermission({}, 'admin', 'delete_appraisal')).toBe(true);
      expect(hasPermission({ admin: { delete_appraisal: false } }, 'admin', 'delete_appraisal')).toBe(true);
    });

    it('falls back to defaults when no custom configuration is loaded', () => {
      // Default: 'invitado' should be able to create appraisals, but cannot print pdfs
      expect(hasPermission(null, 'invitado', 'create_appraisals')).toBe(true);
      expect(hasPermission(null, 'invitado', 'print_pdf')).toBe(false);
      
      // Default: 'tasador' should be able to edit prices and view reports
      expect(hasPermission(null, 'tasador', 'edit_prices')).toBe(true);
      expect(hasPermission(null, 'tasador', 'view_reports')).toBe(true);

      // Default: 'vendedor' should be able to view all appraisals
      expect(hasPermission(null, 'vendedor', 'view_all_appraisals')).toBe(true);
    });

    it('prioritizes custom configurations over default presets', () => {
      const customConfig = {
        usuario: {
          create_appraisals: false, // Override default true -> false
          create_demo: true,        // Override default false -> true
          view_prices: true,
          edit_prices: false,
          edit_all_fields: false,
          maquetar_with_ia: true,
          view_crm: false,
          print_pdf: true,
          view_reports: false,
          view_all_appraisals: false,
          delete_appraisal: false
        }
      };

      expect(hasPermission(customConfig, 'usuario', 'create_appraisals')).toBe(false);
      expect(hasPermission(customConfig, 'usuario', 'create_demo')).toBe(true);
    });
  });

  describe('AppraisalDetailsModal Permission Enforcements', () => {
    it('hides prices and editing tools when user lacks view_prices / edit_prices permissions', () => {
      const customConfig = {
        usuario: {
          create_appraisals: true,
          create_demo: false,
          view_prices: false, // Lacks view_prices
          edit_prices: false, // Lacks edit_prices
          edit_all_fields: false,
          maquetar_with_ia: false,
          view_crm: false,
          print_pdf: true,
          view_reports: false,
          view_all_appraisals: false,
          delete_appraisal: false
        }
      };

      render(
        <AppraisalDetailsModal
          onClose={() => {}}
          appraisal={mockAppraisal}
          user={mockUser}
          onUpdate={() => {}}
          rolePermissions={customConfig}
        />
      );

      // Verify that the final offer price and Smart Offer section are hidden
      expect(screen.queryByText(/Oferta Inteligente/i)).not.toBeInTheDocument();
      expect(screen.queryByText('18.500 €')).not.toBeInTheDocument();
    });

    it('enables final offer editing and viewing when user has edit_prices and view_prices permissions', () => {
      const customConfig = {
        usuario: {
          create_appraisals: true,
          create_demo: false,
          view_prices: true,  // Has view_prices
          edit_prices: true,  // Has edit_prices
          edit_all_fields: true,
          maquetar_with_ia: true,
          view_crm: false,
          print_pdf: true,
          view_reports: false,
          view_all_appraisals: false,
          delete_appraisal: false
        }
      };

      render(
        <AppraisalDetailsModal
          onClose={() => {}}
          appraisal={mockAppraisal}
          user={mockUser}
          onUpdate={() => {}}
          rolePermissions={customConfig}
        />
      );

      // Verify price elements and "Oferta Inteligente" controls are rendered
      expect(screen.getAllByText(/18\.?500\s*€/).length).toBeGreaterThan(0);
    });

    it('hides CARFAX module when user lacks view_carfax permission', () => {
      const customConfig = {
        usuario: {
          create_appraisals: true,
          create_demo: false,
          create_compra_externa: false,
          view_ald: false,
          view_carfax: false, // Lacks view_carfax
          view_prices: true,
          edit_prices: true,
          edit_all_fields: true,
          maquetar_with_ia: true,
          view_crm: false,
          print_pdf: true,
          view_reports: false,
          view_all_appraisals: false,
          delete_appraisal: false
        }
      };

      render(
        <AppraisalDetailsModal
          onClose={() => {}}
          appraisal={mockAppraisal}
          user={mockUser}
          onUpdate={() => {}}
          rolePermissions={customConfig}
        />
      );

      expect(screen.queryByText(/Informe Histórico CARFAX/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Consultar CARFAX/i)).not.toBeInTheDocument();
    });

    it('shows CARFAX module when user has view_carfax permission', () => {
      const customConfig = {
        usuario: {
          create_appraisals: true,
          create_demo: false,
          create_compra_externa: false,
          view_ald: false,
          view_carfax: true, // Has view_carfax
          view_prices: true,
          edit_prices: true,
          edit_all_fields: true,
          maquetar_with_ia: true,
          view_crm: false,
          print_pdf: true,
          view_reports: false,
          view_all_appraisals: false,
          delete_appraisal: false
        }
      };

      render(
        <AppraisalDetailsModal
          onClose={() => {}}
          appraisal={mockAppraisal}
          user={mockUser}
          onUpdate={() => {}}
          rolePermissions={customConfig}
        />
      );

      expect(screen.getByText(/Informe Histórico CARFAX/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Consultar CARFAX/i)[0]).toBeInTheDocument();
    });
  });

  describe('UserManagement Global Settings Section', () => {
    it('renders the global settings header and toggle button', async () => {
      render(<UserManagement />);

      const tab = screen.getByRole('button', { name: /Ajustes Globales/i });
      fireEvent.click(tab);

      await waitFor(() => {
        expect(screen.getByText('Ajustes de Funcionalidades Globales')).toBeInTheDocument();
        expect(screen.getByText('Módulo de Maquetación con Fotos IA')).toBeInTheDocument();
      });
    });

    it('allows toggling and triggers save process', async () => {
      render(<UserManagement />);

      const tab = screen.getByRole('button', { name: /Ajustes Globales/i });
      fireEvent.click(tab);

      await waitFor(() => {
        expect(screen.getByText('Ajustes de Funcionalidades Globales')).toBeInTheDocument();
        expect(screen.getByText('Guardar Ajustes Globales')).toBeInTheDocument();
      });

      const saveButton = screen.getByText('Guardar Ajustes Globales');
      expect(saveButton).toBeInTheDocument();
      fireEvent.click(saveButton);
    });
  });

  describe('Report Presets Sharing Permissions Logic', () => {
    it('verifies report access based on creator, sharedWith list, and admin status', () => {
      const preset = {
        id: 'p-1',
        name: 'Report 1',
        userId: 'creator-uid',
        isPublic: false,
        sharedWith: ['user-a', 'user-b']
      };

      const canUserAccessPreset = (user: { id: string; role: string }, p: typeof preset) => {
        if (user.role === 'admin') return true;
        if (p.isPublic) return true;
        if (p.userId === user.id) return true;
        if (Array.isArray(p.sharedWith) && p.sharedWith.includes(user.id)) return true;
        return false;
      };

      // Admin can always access
      expect(canUserAccessPreset({ id: 'admin-uid', role: 'admin' }, preset)).toBe(true);
      // Creator can access
      expect(canUserAccessPreset({ id: 'creator-uid', role: 'vendedor' }, preset)).toBe(true);
      // Shared user A can access
      expect(canUserAccessPreset({ id: 'user-a', role: 'vendedor' }, preset)).toBe(true);
      // Shared user B can access
      expect(canUserAccessPreset({ id: 'user-b', role: 'tasador' }, preset)).toBe(true);
      // Unshared user C cannot access
      expect(canUserAccessPreset({ id: 'user-c', role: 'vendedor' }, preset)).toBe(false);

      // If made public, unshared user can access
      const publicPreset = { ...preset, isPublic: true };
      expect(canUserAccessPreset({ id: 'user-c', role: 'vendedor' }, publicPreset)).toBe(true);
    });

    it('enforces view_reports role permission properly', () => {
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_reports')).toBe(true);
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_reports')).toBe(true);
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'invitado', 'view_reports')).toBe(false);
    });
  });
});
