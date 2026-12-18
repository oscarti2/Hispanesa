import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal, User } from '../../types';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'vendedor-1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', CREATE: 'create', UPDATE: 'update', DELETE: 'delete' },
}));

vi.mock('firebase/firestore', () => ({
  arrayUnion: vi.fn((...v: any[]) => v),
  doc: vi.fn().mockReturnValue({ id: 'stock_9026NMH' }),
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
  limit: vi.fn(),
}));

describe('UI de Registro de Venta y Reserva en Stock según permiso manage_stock_sales', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const stockAppraisal: Appraisal = {
    id: 'stock_9026NMH',
    client_name: '',
    client_phone: '',
    client_email: '',
    plate: '9026NMH',
    vin: 'VNK1234567890DEMO',
    brand_model: 'Toyota Yaris',
    trim_level: 'Active',
    color: 'Blanco',
    fuel: 'Híbrido',
    km: 12000,
    reg_date: '2025-05-10',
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
    source: 'DEMO',
    status: 'comprado',
    valuation_data: { finalOffer: 0 } as any,
    checklist: {
      mechanical: {},
      documentation: {},
      interior: {},
      exterior: {},
      lights: {},
      tires: {},
      bodywork: {},
      bodywork_damages: [],
      observations: '',
    } as any,
    photos: [],
    created_at: '2026-02-01',
  };

  const vendedorUser: User = {
    id: 'vendedor-1',
    username: 'Paula Gárgoles',
    role: 'vendedor',
  };

  it('para vendedor SIN manage_stock_sales muestra Solo lectura, deshabilita clicks en Reserva/Venta y oculta Actualizar Información', () => {
    render(
      <AppraisalDetailsModal
        appraisal={stockAppraisal}
        onClose={vi.fn()}
        user={vendedorUser}
        onUpdate={vi.fn()}
        rolePermissions={{
          vendedor: {
            view_ald: true,
            view_prices: true,
            edit_prices: false,
            edit_all_fields: false,
            edit_logistics: false,
            manage_stock_sales: false,
          },
        }}
        context="COMPRA"
      />
    );

    expect(screen.getByText('Solo lectura')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Actualizar Información/i })).not.toBeInTheDocument();

    // Pulsar en Reserva de Coche no debe activar la reserva ni abrir campos
    const reservaLabel = screen.getByText('Reserva de Coche');
    expect(reservaLabel.closest('div.cursor-pointer')).toBeNull();
    fireEvent.click(reservaLabel);
    expect(screen.queryByText('Fecha de Reserva')).not.toBeInTheDocument();
  });

  it('para vendedor CON manage_stock_sales activado en ajustes habilita Reserva/Venta y el botón Actualizar Información', () => {
    render(
      <AppraisalDetailsModal
        appraisal={stockAppraisal}
        onClose={vi.fn()}
        user={vendedorUser}
        onUpdate={vi.fn()}
        rolePermissions={{
          vendedor: {
            view_ald: true,
            view_prices: true,
            edit_prices: false,
            edit_all_fields: false,
            edit_logistics: false,
            manage_stock_sales: true,
          },
        }}
        context="COMPRA"
      />
    );

    expect(screen.queryByText('Solo lectura')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Actualizar Información/i })).toBeInTheDocument();

    const reservaCard = screen.getByText('Reserva de Coche').closest('div.cursor-pointer');
    expect(reservaCard).not.toBeNull();
    fireEvent.click(reservaCard!);
    expect(screen.getByText('Fecha de Reserva')).toBeInTheDocument();
  });
});
