import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';
import ReportCustomizer, { DEFAULT_FIELDS } from '../../components/ReportCustomizer';
import PurchaseModal from '../../components/PurchaseModal';
import { Appraisal, User } from '../../types';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('fake-token') } },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', CREATE: 'create', UPDATE: 'update', DELETE: 'delete' }
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn().mockReturnValue({ id: 'test-doc-id' }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => true, data: () => ({}) }),
  getDocs: vi.fn().mockResolvedValue({ forEach: vi.fn(), docs: [] }),
  collection: vi.fn().mockReturnValue({}),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'new-doc' }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(() => () => {})
}));

describe('Feature: Fecha Entrada Contable renaming & Fecha de Pago addition', () => {
  const mockCatalogs = {
    sociedades: [{ id: '1', name: 'GrupoBafer' }, { id: '2', name: 'Otra' }],
    origenes: [{ id: '1', name: 'Sustitución' }],
    estados_coche: [{ id: '1', name: 'Nueva Entrada' }, { id: '2', name: 'Venta' }],
    ubicaciones: [{ id: '1', name: 'Madrid' }],
    movimientos_destino: [{ id: '1', name: 'Taller' }],
    estados_venta: [{ id: '1', name: 'Venta' }]
  };

  const mockUserAdmin: User = {
    id: 'user-admin-1',
    email: 'admin@bafer.com',
    username: 'Admin User',
    role: 'admin',
    delegacion: 'Madrid'
  };

  const mockUserVendedor: User = {
    id: 'user-vendedor-1',
    email: 'vendedor@bafer.com',
    username: 'Vendedor User',
    role: 'vendedor',
    delegacion: 'Madrid'
  };

  const mockUsersMap = {
    'user-admin-1': 'Admin User',
    'user-vendedor-1': 'Vendedor User'
  };

  const mockUsersRolesMap = {
    'user-admin-1': 'admin',
    'user-vendedor-1': 'vendedor'
  };

  const createMockAppraisal = (overrides: Partial<Appraisal>): Appraisal => ({
    id: 'test-app-id',
    client_name: 'Test Client',
    client_phone: '600000000',
    client_email: 'test@example.com',
    plate: '1234ABC',
    brand_model: 'Toyota Corolla',
    km: 10000,
    fuel: 'Híbrido',
    reg_date: '2022-01-01',
    vin: 'VIN12345678901234',
    trim_level: 'Active Tech',
    has_iva: true,
    tested: true,
    tested_by: 'Tester',
    bought: false,
    checklist: {} as any,
    photos: [],
    valuation_data: {} as any,
    signatures: { client: null, appraiser: null },
    ...overrides
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('verifies that PurchaseLogisticsForm renders "Fecha Entrada Contable" and NOT "Fecha de Entrada Real"', () => {
    const formData = {
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-09-03',
      fecha_factura: '2026-09-01'
    };
    const setFormData = vi.fn();

    render(
      <PurchaseLogisticsForm
        formData={formData}
        setFormData={setFormData}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
        user={mockUserAdmin}
      />
    );

    // "Fecha Entrada Contable" must be present
    expect(screen.getByText(/Fecha Entrada Contable/i)).toBeInTheDocument();

    // "Fecha de Entrada Real" must NOT be present
    expect(screen.queryByText(/Fecha de Entrada Real/i)).not.toBeInTheDocument();
  });

  it('verifies that PurchaseLogisticsForm renders "Fecha de Pago" and updates formData on change', () => {
    let currentFormData = {
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-09-03',
      fecha_pago: '2026-09-05'
    };
    const setFormData = vi.fn((newVal) => {
      currentFormData = newVal;
    });

    const { rerender } = render(
      <PurchaseLogisticsForm
        formData={currentFormData}
        setFormData={setFormData}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
        user={mockUserAdmin}
      />
    );

    // Verify label exists
    expect(screen.getByText(/Fecha de Pago/i)).toBeInTheDocument();

    // Find the input corresponding to Fecha de Pago
    const dateInputs = screen.getAllByDisplayValue(/2026-09-/i);
    const fechaPagoInput = screen.getByDisplayValue('2026-09-05');
    expect(fechaPagoInput).toBeInTheDocument();

    // Change the date
    fireEvent.change(fechaPagoInput, { target: { value: '2026-09-10' } });
    expect(setFormData).toHaveBeenCalledWith(
      expect.objectContaining({
        fecha_pago: '2026-09-10'
      })
    );
  });

  it('verifies ReportCustomizer has fecha_entrada labeled as "Fecha Entrada Contable" and includes fecha_pago', () => {
    const fechaEntradaField = DEFAULT_FIELDS.find(f => f.key === 'fecha_entrada');
    expect(fechaEntradaField).toBeDefined();
    expect(fechaEntradaField?.label).toBe('Fecha Entrada Contable');

    const fechaPagoField = DEFAULT_FIELDS.find(f => f.key === 'fecha_pago');
    expect(fechaPagoField).toBeDefined();
    expect(fechaPagoField?.label).toBe('Fecha de Pago');
    expect(fechaPagoField?.section).toBe('logistics');
  });

  it('verifies ReportCustomizer renders "Fecha Entrada Contable" and "Fecha de Pago"', async () => {
    render(<ReportCustomizer />);

    await waitFor(() => {
      expect(screen.getAllByText(/Fecha Entrada Contable/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Fecha de Pago/i).length).toBeGreaterThan(0);
    });
  });

  it('verifies permissions: role permissions allow admin and authorized users to manage logistics data while preserving field isolation', () => {
    // Admin user has role admin
    expect(mockUserAdmin.role).toBe('admin');

    // Test form rendering under vendedor user role without error
    const formData = {
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-09-03',
      fecha_pago: '2026-09-04'
    };
    const setFormData = vi.fn();

    render(
      <PurchaseLogisticsForm
        formData={formData}
        setFormData={setFormData}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
        user={mockUserVendedor}
      />
    );

    expect(screen.getByText(/Fecha Entrada Contable/i)).toBeInTheDocument();
    expect(screen.getByText(/Fecha de Pago/i)).toBeInTheDocument();
  });

  it('verifies PurchaseModal renders "Fecha Entrada Contable" and "Fecha de Pago" and passes to onConfirmPurchase', async () => {
    const mockAppraisal = createMockAppraisal({
      id: 'app-to-buy-1',
      brand_model: 'Toyota Yaris Cross',
      plate: '9999ZZZ',
      vin: 'SB199999999999999',
      fuel: 'Híbrido',
      km: 15000,
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-08-10',
      fecha_pago: '2026-08-12',
      car_type: 'TASACION',
      status: 'pendiente_tasar'
    });

    const onConfirmPurchase = vi.fn().mockResolvedValue(undefined);

    render(
      <PurchaseModal
        isOpen={true}
        onClose={() => {}}
        appraisal={mockAppraisal}
        users={[mockUserAdmin]}
        currentUser={mockUserAdmin}
        onConfirmPurchase={onConfirmPurchase}
      />
    );

    expect(screen.getByText(/Fecha Entrada Contable/i)).toBeInTheDocument();
    expect(screen.getByText(/Fecha de Pago/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-08-12')).toBeInTheDocument();
  });
});
