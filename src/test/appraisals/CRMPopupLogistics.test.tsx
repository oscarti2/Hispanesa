import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CRMPopup from '../../components/CRMPopup';
import { Appraisal, User } from '../../types';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('fake-token') } },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', CREATE: 'create', UPDATE: 'update', DELETE: 'delete' }
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn().mockReturnValue({ id: 'appr-123' }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
  getDocs: vi.fn().mockResolvedValue({ forEach: vi.fn(), docs: [] }),
  collection: vi.fn().mockReturnValue({}),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'new-doc' }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn()
}));

describe('CRMPopup Compra / Logística Fields & Mandatory Validation', () => {
  const mockAppraisal: Appraisal = {
    id: 'appr-123',
    client_name: 'Cliente Test',
    client_phone: '600000000',
    client_email: 'cliente@test.com',
    plate: '1234ABC',
    vin: 'VIN12345678901234',
    brand_model: 'Toyota Corolla 125H',
    trim_level: 'Active Tech',
    color: 'Blanco',
    fuel: 'Híbrido',
    km: 10000,
    reg_date: '2020-01-01',
    has_iva: true,
    tested: true,
    tested_by: 'Tester',
    bought: false,
    signatures: { client: null, appraiser: null },
    transmission: 'Automático',
    car_type: 'TASACION',
    status: 'pendiente_tasar',
    valuation_data: { finalOffer: 15000 } as any,
    checklist: {
      mechanical: {},
      documentation: {},
      interior: {},
      exterior: {},
      lights: {},
      tires: {},
      bodywork: {},
      bodywork_damages: [],
      observations: ''
    } as any,
    photos: [],
    userId: 'user-1',
    user_name: 'Vendedor 1',
    created_at: '2026-01-01'
  };

  const mockCatalogs = {
    sociedades: [{ id: 'GrupoBafer', name: 'GrupoBafer' }, { id: 'Hispanesa', name: 'Hispanesa' }],
    origenes: [{ id: 'Demo', name: 'Demo' }, { id: 'Renovacion', name: 'Renovación' }],
    estados_coche: [{ id: 'Venta', name: 'Venta' }, { id: 'Uso', name: 'Uso' }],
    ubicaciones: [{ id: 'Toyota_Burgos', name: 'Toyota_Burgos' }, { id: 'Lexus_Leon', name: 'Lexus_Leon' }],
    estados_venta: [{ id: 'Pendiente', name: 'Pendiente' }, { id: 'Visible', name: 'Visible' }]
  };

  const mockUsersMap = {
    'user-1': 'Juan Receptores',
    'user-2': 'Admin Bafer'
  };

  const mockUser: User = {
    id: 'user-1',
    username: 'Juan Receptores',
    role: 'tasador'
  };

  it('renders Compra / Logística fields in CRMPopup', () => {
    render(
      <CRMPopup
        isOpen={true}
        onClose={vi.fn()}
        appraisal={mockAppraisal}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        user={mockUser}
      />
    );

    expect(screen.getByText(/Campos Adicionales/i)).toBeInTheDocument();
    expect(screen.getByText(/Completa los datos finales para el inventario/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^Datos de Compra$/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/^Sociedad$/i)).toBeInTheDocument();
    expect(screen.getByText(/Fecha de Factura/i)).toBeInTheDocument();
    expect(screen.getByText(/Estado del Coche \*/i)).toBeInTheDocument();
    expect(screen.getByText(/Ubicación del Coche \*/i)).toBeInTheDocument();
    expect(screen.getByText(/Movimiento Destino/i)).toBeInTheDocument();
    expect(screen.getByText(/Estado de la Venta/i)).toBeInTheDocument();
  });

  it('validates mandatory Compra / Logística fields before saving', async () => {
    const onSave = vi.fn();
    render(
      <CRMPopup
        isOpen={true}
        onClose={vi.fn()}
        appraisal={mockAppraisal}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        user={mockUser}
        onSave={onSave}
      />
    );

    // Click Guardar or submit form without selecting required logistics fields
    const form = document.getElementById('crm-form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText(/Es obligatorio completar los siguientes campos de Compra \/ Logística/i)).toBeInTheDocument();
    });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('submits successfully and calls onSave when all required logistics fields are filled', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    const appraisalWithLogistics: Appraisal = {
      ...mockAppraisal,
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-02-15',
      origen: 'Demo',
      estado_coche: 'Venta',
      ubicacion: 'Toyota_Burgos',
      movimiento_destino: 'Lexus_Leon',
      persona_receptora: 'Juan Receptores',
      estado_venta: 'Visible'
    };

    render(
      <CRMPopup
        isOpen={true}
        onClose={onClose}
        appraisal={appraisalWithLogistics}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        user={mockUser}
        onSave={onSave}
      />
    );

    const form = document.getElementById('crm-form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          sociedad: 'GrupoBafer',
          fecha_entrada: '2026-02-15',
          origen: 'Demo',
          estado_coche: 'Venta',
          ubicacion: 'Toyota_Burgos',
          movimiento_destino: 'Lexus_Leon',
          persona_receptora: 'Juan Receptores',
          estado_venta: 'Visible',
          bought: true,
          status: 'comprado'
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/¡Datos Guardados!/i)).toBeInTheDocument();
    });
  });

  it('submits successfully when fecha_factura, movimiento_destino, and persona_receptora are empty (optional fields)', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    const appraisalWithoutOptionalFields: Appraisal = {
      ...mockAppraisal,
      sociedad: 'GrupoBafer',
      fecha_entrada: '2026-02-15',
      fecha_factura: '',
      origen: 'Demo',
      estado_coche: 'Venta',
      ubicacion: 'Toyota_Burgos',
      movimiento_destino: '',
      persona_receptora: '',
      estado_venta: 'Visible'
    };

    render(
      <CRMPopup
        isOpen={true}
        onClose={onClose}
        appraisal={appraisalWithoutOptionalFields}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        user={mockUser}
        onSave={onSave}
      />
    );

    const form = document.getElementById('crm-form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          sociedad: 'GrupoBafer',
          fecha_entrada: '2026-02-15',
          estado_coche: 'Venta',
          ubicacion: 'Toyota_Burgos',
          estado_venta: 'Visible',
          bought: true,
          status: 'comprado',
          from_tasacion: true,
          origin_tab: 'tasaciones'
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/¡Datos Guardados!/i)).toBeInTheDocument();
    });
  });

  it('opens CRMPopup with Compra / Logística fields when clicking Vehículo Comprado in AppraisalDetailsModal', async () => {
    const { default: AppraisalDetailsModal } = await import('../../components/AppraisalDetailsModal');

    const adminUser: User = {
      id: 'admin-1',
      username: 'Admin Bafer',
      role: 'admin'
    };

    const mockRolePermissions = {
      admin: {
        create_appraisals: true,
        create_demo: true,
        create_compra_externa: true,
        view_compras: true,
        view_ald: true,
        view_renting: true,
        view_carfax: true,
        view_prices: true,
        edit_prices: true,
        edit_all_fields: true,
        edit_logistics: true,
        maquetar_with_ia: true,
        view_crm: true,
        print_pdf: true,
        view_reports: true,
        view_all_appraisals: true,
        delete_appraisal: true,
        show_purchase_option: true
      }
    };

    render(
      <AppraisalDetailsModal
        appraisal={mockAppraisal}
        onClose={vi.fn()}
        user={adminUser}
        onUpdate={vi.fn()}
        rolePermissions={mockRolePermissions as any}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
      />
    );

    // Find and click on "Vehículo Comprado" container
    const toggleVehiculoComprado = screen.getByTestId('toggle-vehiculo-comprado');
    fireEvent.click(toggleVehiculoComprado);

    // Verify CRM popup opens with "Campos Adicionales" and "Datos de Compra"
    await waitFor(() => {
      expect(screen.getByText('Campos Adicionales')).toBeInTheDocument();
      expect(screen.getAllByText('Datos de Compra')[0]).toBeInTheDocument();
      expect(screen.getByText(/^Sociedad$/i)).toBeInTheDocument();
    });
  });
});
