import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal, User } from '../../types';
import * as firestore from 'firebase/firestore';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', CREATE: 'create', UPDATE: 'update', DELETE: 'delete' }
}));

vi.mock('firebase/firestore', () => ({
  arrayUnion: vi.fn((...v: any[]) => v),
  doc: vi.fn().mockReturnValue({ id: 'appr-stock-1' }),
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

describe('Walcu Reservation Button - Portal Status and Estado Venta', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const stockAppraisal: Appraisal = {
    id: 'appr-stock-1',
    client_name: 'Test Client',
    client_phone: '611222333',
    client_email: 'test@bafer.es',
    plate: '5678XYZ',
    vin: 'VIN12345678901234',
    brand_model: 'Toyota Yaris Cross',
    trim_level: 'Style',
    color: 'Gris Grafito',
    fuel: 'Híbrido',
    km: 15000,
    reg_date: '2023-05-10',
    has_iva: true,
    tested: true,
    tested_by: 'Tester',
    bought: true,
    is_reserved: false,
    portal_status: 'Visible',
    estado_venta: 'En venta',
    signatures: { client: null, appraiser: null },
    transmission: 'Automático',
    car_type: 'COMPRA',
    status: 'comprado',
    valuation_data: { finalOffer: 22000 } as any,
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
    user_name: 'Vendedor Stock',
    created_at: '2026-02-01'
  };

  const adminUser: User = {
    id: 'admin-1',
    username: 'Bafer Admin',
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
    },
    usuario: {
      create_appraisals: true,
      create_demo: false,
      create_compra_externa: false,
      view_compras: false,
      view_ald: false,
      view_renting: false,
      view_carfax: false,
      view_prices: false,
      edit_prices: false,
      edit_all_fields: false,
      edit_logistics: false,
      maquetar_with_ia: false,
      view_crm: false,
      print_pdf: true,
      view_reports: false,
      view_all_appraisals: false,
      delete_appraisal: false,
      show_purchase_option: false
    }
  };

  const mockCatalogs = {
    sociedades: [{ id: 'GrupoBafer', name: 'GrupoBafer' }],
    origenes: [{ id: 'Stock', name: 'Stock' }],
    estados_coche: [{ id: 'Venta', name: 'Venta' }],
    ubicaciones: [{ id: 'Toyota_Burgos', name: 'Toyota_Burgos' }],
    estados_venta: [
      { id: '1', name: 'Pendiente' },
      { id: '2', name: 'En venta' },
      { id: '3', name: 'Reservado' },
      { id: '4', name: 'Vendido' }
    ],
    estados_portales: [
      { id: '1', name: 'Visible' },
      { id: '2', name: 'No Visible' }
    ]
  };

  const mockUsersMap = {
    'user-1': 'Vendedor Stock',
    'admin-1': 'Bafer Admin'
  };

  it('sets portal_status to "No Visible" and estado_venta to "Reservado" when clicking Walcu reservation button', async () => {
    const onUpdateMock = vi.fn();

    render(
      <AppraisalDetailsModal
        appraisal={stockAppraisal}
        onClose={vi.fn()}
        user={adminUser}
        onUpdate={onUpdateMock}
        rolePermissions={mockRolePermissions as any}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        context="COMPRA"
      />
    );

    // Verify initial portal status is "Visible"
    expect(screen.getByText('Visible')).toBeInTheDocument();

    // Find the Walcu reservation button
    const reservationSection = screen.getByText('Reserva de Coche').closest('div.cursor-pointer');
    expect(reservationSection).toBeInTheDocument();
    expect(screen.getByText('Actualizado desde Walcu')).toBeInTheDocument();

    // Click the reservation button
    fireEvent.click(reservationSection!);

    // Now it should be reserved:
    // 1. Fecha de Reserva input appears
    await waitFor(() => {
      expect(screen.getByText('Fecha de Reserva')).toBeInTheDocument();
    });

    // 2. Estado Portales must show "No Visible" (NOT "Reservado")
    expect(screen.getByText('No Visible')).toBeInTheDocument();
    const portalStatusLabel = screen.getByText('Estado Portales');
    const portalStatusContainer = portalStatusLabel.parentElement;
    expect(portalStatusContainer?.textContent).toContain('No Visible');
    expect(portalStatusContainer?.textContent).not.toContain('Reservado');

    // 3. Save changes and verify payload written to Firestore
    const saveButton = screen.getByRole('button', { name: /actualizar|guardar/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(firestore.updateDoc).toHaveBeenCalled();
    });

    const updatePayload = vi.mocked(firestore.updateDoc).mock.calls[0][1] as any;
    expect(updatePayload.is_reserved).toBe(true);
    expect(updatePayload.portal_status).toBe('No Visible');
    expect(updatePayload.estado_venta).toBe('Reservado');
    expect(updatePayload.portal_status).not.toBe('Reservado');
  });

  it('keeps portal_status valid and does not set "Reservado" when toggling reservation off', async () => {
    const reservedAppraisal: Appraisal = {
      ...stockAppraisal,
      is_reserved: true,
      reservation_date: '2026-09-28',
      portal_status: 'No Visible',
      estado_venta: 'Reservado'
    };

    render(
      <AppraisalDetailsModal
        appraisal={reservedAppraisal}
        onClose={vi.fn()}
        user={adminUser}
        onUpdate={vi.fn()}
        rolePermissions={mockRolePermissions as any}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        context="COMPRA"
      />
    );

    expect(screen.getByText('Fecha de Reserva')).toBeInTheDocument();

    // Click to unreserve
    const reservationSection = screen.getByText('Reserva de Coche').closest('div.cursor-pointer');
    fireEvent.click(reservationSection!);

    // Se avisa de que el coche pasará a «En venta» y hay que confirmar
    expect(screen.getByText(/pasará a Estado de la Venta «En venta»/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar reserva' }));

    // Reservation details should disappear
    await waitFor(() => {
      expect(screen.queryByText('Fecha de Reserva')).not.toBeInTheDocument();
    });

    // Estado Portales must still be "No Visible" and never "Reservado"
    const portalStatusLabel = screen.getByText('Estado Portales');
    const portalStatusContainer = portalStatusLabel.parentElement;
    expect(portalStatusContainer?.textContent).toContain('No Visible');
    expect(portalStatusContainer?.textContent).not.toContain('Reservado');
  });

  it('respects role permissions when interacting with appraisal details', () => {
    const limitedUser: User = {
      id: 'limited-user',
      username: 'Limited User',
      role: 'usuario'
    };

    render(
      <AppraisalDetailsModal
        appraisal={stockAppraisal}
        onClose={vi.fn()}
        user={limitedUser}
        onUpdate={vi.fn()}
        rolePermissions={mockRolePermissions as any}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        context="COMPRA"
      />
    );

    // Limited user without edit_all_fields or view_prices
    expect(screen.queryByText(/Editar Registro de Venta/i)).not.toBeInTheDocument();
  });
});
