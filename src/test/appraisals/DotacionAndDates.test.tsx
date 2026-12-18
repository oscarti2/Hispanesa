import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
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
  getDocs: vi.fn(() => Promise.resolve({ docs: [], forEach: vi.fn() })),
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
  id: 'test-appraisal-dotacion',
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
  status: 'pendiente_tasar',
  valuation_data: {
    reconditioning: 0,
    otherExpenses: 0,
    finalOffer: 15000,
    observations: ''
  },
  signatures: { client: null, appraiser: null }
};

const mockPermissions = {
  admin: {
    create_appraisals: true,
    create_demo: true,
    view_prices: true,
    edit_prices: true,
    edit_all_fields: true,
    maquetar_with_ia: true,
    view_crm: true,
    print_pdf: true,
    view_reports: true,
    view_all_appraisals: true,
    delete_appraisal: true
  }
};

describe('DOTACIÓN and Bought/Sold Automatic Date Features', () => {
  it('renders DOTACIÓN labels and toggle buttons', async () => {
    const userAdmin = {
      id: 'usr-admin',
      username: 'admin',
      role: 'admin' as const
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockAppraisal}
        user={userAdmin}
        onUpdate={() => {}}
        rolePermissions={mockPermissions}
      />
    );

    // Verify Dotacion title
    expect(screen.getByText('Dotación')).toBeInTheDocument();

    // Verify key fields are present
    expect(screen.getAllByText('Ficha Técnica')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Permiso Circulación')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Libro de Mantenimiento')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Llave Secundaria')[0]).toBeInTheDocument();
    expect(screen.getAllByText('itv en Vigor')[0]).toBeInTheDocument();
  });

  it('Vehículo Comprado abre la ventana de compra y no marca el coche hasta guardarla', async () => {
    const userAdmin = {
      id: 'usr-admin',
      username: 'admin',
      role: 'admin' as const
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockAppraisal}
        user={userAdmin}
        onUpdate={() => {}}
        rolePermissions={mockPermissions}
      />
    );

    // Switch to edit/valuation mode by clicking the main edit tab if needed, or by finding the status toggles which are visible.
    const boughtBtn = screen.getByText('Vehículo Comprado');
    expect(boughtBtn).toBeInTheDocument();

    // Toggling on "Vehículo Comprado"
    await act(async () => {
      fireEvent.click(screen.getByTestId('toggle-vehiculo-comprado'));
    });

    // Se abre la ventana con los datos de compra (sociedad incluida), que son obligatorios
    expect(await screen.findByText('Campos Adicionales')).toBeInTheDocument();
    // Hasta guardarla, el coche no aparece como comprado
    expect(screen.queryByLabelText('Fecha de Compra')).not.toBeInTheDocument();
  });

  it('automatically populates sold_date when Vehículo Vendido is clicked, and reveals Date input', async () => {
    const userAdmin = {
      id: 'usr-admin',
      username: 'admin',
      role: 'admin' as const
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={{...mockAppraisal, bought: true}}
        user={userAdmin}
        onUpdate={() => {}}
        rolePermissions={mockPermissions}
      />
    );

    const soldBtn = screen.getByText('Vehículo Vendido');
    expect(soldBtn).toBeInTheDocument();

    // Toggle on "Vehículo Vendido"
    fireEvent.click(soldBtn);

    // Check that "Fecha de Venta *" input shows up (in the SalesDetailsModal popup)
    const dateLabel = await screen.findByText('Fecha de Venta *');
    expect(dateLabel).toBeInTheDocument();

    // Verify today's date splits and is formatted as YYYY-MM-DD
    const todayStr = new Date().toISOString().split('T')[0];
    // In SalesDetailsModal we don't have an id linked to the label, so we can find it by its value (since it's pre-filled)
    const dateInput = screen.getAllByDisplayValue(todayStr)[0];
    expect(dateInput).toBeInTheDocument();
  });
});
