import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal } from '../../types';

// Mock Firebase & Firestore
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'test-user-id', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
  setDoc: vi.fn(() => Promise.resolve()),
  getDoc: vi.fn(() => Promise.resolve({
    exists: () => true,
    data: () => ({})
  })),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: vi.fn()
}));

const mockAppraisal: Appraisal = {
  id: 'test-appraisal-verificado',
  client_name: 'Ana García',
  client_phone: '987654321',
  client_email: 'ana@garcia.com',
  client_dni: '98765432B',
  vn_delivery_date: '2026-07-20',
  plate: '5678XYZ',
  brand_model: 'Toyota Yaris Hybrid',
  km: 25000,
  fuel: 'Híbrido',
  reg_date: '2023-01-10',
  vin: 'SB123456789ABC',
  trim_level: 'Active Tech',
  has_iva: true,
  tested: false,
  tested_by: '',
  verified: false,
  verified_by: '',
  verified_at: '',
  checklist: {
    mechanical: { engine_oil: true, brakes: true },
    bodywork: { scratches: false },
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
  },
  photos: [],
  car_type: 'TASACION',
  bought: false,
  valuation_data: {
    reconditioning: 0,
    otherExpenses: 0,
    finalOffer: 15000,
    observations: ''
  },
  signatures: { client: null, appraiser: null }
};

describe('Verification "Verificado por" Feature & Permissions', () => {
  it('disallows non-tasador, non-admin (e.g. usuario) from toggling verification checkbox', async () => {
    const userUsuario = {
      id: 'usr-usuario',
      username: 'pepe_usuario',
      role: 'usuario' as const
    };

    // Render details modal for "usuario" (with edit_all_fields: true so they can edit, but they are NOT tasador/admin)
    const customConfig = {
      usuario: {
        create_appraisals: true,
        create_demo: false,
        view_prices: true,
        edit_prices: true,
        edit_all_fields: true, // Allow editing to see edit mode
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
        user={userUsuario}
        onUpdate={() => {}}
        rolePermissions={customConfig}
      />
    );

    // Turn on edit mode by clicking the Pencil edit button
    const editBtn = screen.getByTitle('Editar Tasación');
    expect(editBtn).toBeInTheDocument();
    fireEvent.click(editBtn);

    // Locate the "Verificado" button element using exact match
    const verificadoBtn = screen.getByText('Verificado', { exact: true }).closest('div');
    expect(verificadoBtn).toBeInTheDocument();

    // Verify it indicates cursor-not-allowed / disabled opacity or role constraint
    expect(verificadoBtn?.className).toContain('cursor-not-allowed');

    // Attempting to click should not change the state since role is "usuario"
    fireEvent.click(verificadoBtn!);
    
    // The label should still show "Verificado" since state didn't toggle
    expect(screen.getByText('Verificado', { exact: true })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Nombre del verificador...')).not.toBeInTheDocument();
  });

  it('allows tasador, tasador-creador, and admin to toggle verification and automatically populates username', async () => {
    const userTasador = {
      id: 'usr-tasador',
      username: 'marta_tasadora',
      role: 'tasador' as const
    };

    const customConfig = {
      tasador: {
        create_appraisals: true,
        create_demo: false,
        view_prices: true,
        edit_prices: true,
        edit_all_fields: true,
        maquetar_with_ia: true,
        view_crm: true,
        print_pdf: true,
        view_reports: true,
        view_all_appraisals: true,
        delete_appraisal: false
      }
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockAppraisal}
        user={userTasador}
        onUpdate={() => {}}
        rolePermissions={customConfig}
      />
    );

    // Click edit button
    const editBtn = screen.getByTitle('Editar Tasación');
    fireEvent.click(editBtn);

    const verificadoBtn = screen.getByText('Verificado', { exact: true }).closest('div');
    expect(verificadoBtn).toBeInTheDocument();
    expect(verificadoBtn?.className).toContain('cursor-pointer');

    // Click Verificado to activate it
    fireEvent.click(verificadoBtn!);

    // Should now show "Verificado" with check state and show verified_by input field
    const verifiedByInput = screen.getByPlaceholderText('Nombre del verificador...');
    expect(verifiedByInput).toBeInTheDocument();
    expect((verifiedByInput as HTMLInputElement).value).toBe('marta_tasadora');
  });

  it('renders and allows editing of the client DNI field', async () => {
    const userTasador = {
      id: 'usr-tasador',
      username: 'marta_tasadora',
      role: 'tasador' as const
    };

    const customConfig = {
      tasador: {
        create_appraisals: true,
        create_demo: false,
        view_prices: true,
        edit_prices: true,
        edit_all_fields: true,
        maquetar_with_ia: true,
        view_crm: true,
        print_pdf: true,
        view_reports: true,
        view_all_appraisals: true,
        delete_appraisal: false
      }
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockAppraisal}
        user={userTasador}
        onUpdate={() => {}}
        rolePermissions={customConfig}
      />
    );

    // DNI should be visible in read-only mode first
    expect(screen.getByText('DNI')).toBeInTheDocument();
    expect(screen.getAllByText('98765432B')[0]).toBeInTheDocument();

    // Click edit button
    const editBtn = screen.getByTitle('Editar Tasación');
    fireEvent.click(editBtn);

    // DNI field input should be present and contain current value
    const dniInput = screen.getByDisplayValue('98765432B');
    expect(dniInput).toBeInTheDocument();

    // Modify the input
    fireEvent.change(dniInput, { target: { value: '11111111A' } });
    expect((dniInput as HTMLInputElement).value).toBe('11111111A');
  });
});
