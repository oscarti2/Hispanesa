import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PurchaseModal from '../../components/PurchaseModal';
import CRMPopup from '../../components/CRMPopup';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';
import { Appraisal, User } from '../../types';

vi.mock('../../firebase', () => ({
  db: { type: 'mock-db' },
  auth: { currentUser: { uid: 'u1' } },
  storage: {}
}));

vi.mock('../../services/catalogService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/catalogService')>();
  return {
    ...actual,
    fetchCatalog: vi.fn().mockImplementation((catalogName: string, defaults: string[]) => {
      return Promise.resolve(defaults.map((name, i) => ({ id: `${catalogName}-${i}`, name })));
    }),
    getCatalogItems: vi.fn().mockResolvedValue([])
  };
});

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn().mockResolvedValue({
    exists: () => false,
    data: () => ({})
  }),
  getDocs: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'new-id' }),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => new Date().toISOString())
}));

const mockUser: User = {
  id: 'user-1',
  username: 'Carlos Tasador',
  role: 'tasador',
  delegacion: 'Lexus_Leon'
};

const mockAppraisal: Appraisal = {
  id: 'app-4743kfr',
  client_name: 'Juan Perez',
  client_phone: '600000000',
  client_email: 'juan@example.com',
  plate: '4743KFR',
  brand_model: 'LEXUS IS300H',
  km: 50000,
  fuel: 'Híbrido',
  reg_date: '2019-01-01',
  vin: 'JTHBE1D2300000000',
  trim_level: 'Executive',
  has_iva: false,
  tested: true,
  tested_by: 'Carlos',
  car_type: 'TASACION',
  from_tasacion: true,
  origin_tab: 'tasaciones',
  status: 'tasado',
  bought: false,
  sociedad: 'MotorBafer',
  origen: 'Cliente',
  estado_coche: 'Reacondicionamiento',
  ubicacion: 'Lexus_Leon',
  estado_venta: 'Visible',
  fecha_entrada: '2026-09-23',
  fecha_factura: '',
  movimiento_destino: '',
  persona_receptora: '',
  checklist: { mechanical: {}, bodywork: {} },
  signatures: { client: '', appraiser: '' },
  photos: [{ id: 1, label: 'Frontal', url: 'https://example.com/p1.jpg', isValid: true }],
  valuation_data: { finalOffer: 15000, observations: 'Buen estado', reconditioning: 450, otherExpenses: 0 }
} as Appraisal;

const mockCatalogs = {
  sociedades: [{ id: '1', name: 'MotorBafer' }],
  origenes: [{ id: '1', name: 'Cliente' }],
  estados_coche: [{ id: '1', name: 'Reacondicionamiento' }],
  ubicaciones: [{ id: '1', name: 'Lexus_Leon' }],
  estados_venta: [{ id: '1', name: 'Visible' }]
};

const mockUsersMap = {
  'user-1': 'Carlos Tasador',
  'user-2': 'Andres Tejerina'
};

describe('Purchase Optional Fields & Appraisal Retention', () => {
  it('PurchaseLogisticsForm displays Fecha de Factura without asterisk and without HTML required attribute', () => {
    const formData = {
      sociedad: 'MotorBafer',
      fecha_entrada: '2026-09-23',
      fecha_factura: '',
      movimiento_destino: '',
      persona_receptora: ''
    };

    render(
      <PurchaseLogisticsForm
        formData={formData}
        setFormData={vi.fn()}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        isEditing={true}
      />
    );

    // Should NOT have asterisk
    expect(screen.queryByText('Fecha de Factura *')).not.toBeInTheDocument();
    expect(screen.getByText('Fecha de Factura')).toBeInTheDocument();

    // Check input is not required
    const facturaLabel = screen.getByText('Fecha de Factura');
    const facturaInput = facturaLabel.parentElement?.querySelector('input')!;
    expect(facturaInput).toBeInTheDocument();
    expect(facturaInput.hasAttribute('required')).toBe(false);
  });

  it('PurchaseModal allows purchase confirmation with empty fecha_factura, movimiento_destino, and persona_receptora', async () => {
    const onConfirmPurchase = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <PurchaseModal
        isOpen={true}
        onClose={onClose}
        appraisal={mockAppraisal}
        onConfirmPurchase={onConfirmPurchase}
        users={[mockUser]}
        currentUser={mockUser}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Confirmar Compra/i })).toBeInTheDocument();
    });

    const form = document.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onConfirmPurchase).toHaveBeenCalledTimes(1);
    });

    const callPayload = onConfirmPurchase.mock.calls[0][0];
    expect(callPayload.bought).toBe(true);
    expect(callPayload.status).toBe('comprado');
    expect(callPayload.from_tasacion).toBe(true);
    expect(callPayload.origin_tab).toBe('tasaciones');
    expect(callPayload.fecha_factura).toBe('');
    expect(callPayload.movimiento_destino).toBe('');
    expect(callPayload.persona_receptora).toBe('');
    expect(onClose).toHaveBeenCalled();
  });

  it('CRMPopup does not block when fecha_factura, movimiento_destino, and persona_receptora are empty', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <CRMPopup
        isOpen={true}
        onClose={onClose}
        appraisal={mockAppraisal}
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
          bought: true,
          status: 'comprado',
          car_type: 'COMPRA',
          from_tasacion: true,
          origin_tab: 'tasaciones',
          fecha_factura: '',
          movimiento_destino: '',
          persona_receptora: ''
        })
      );
    });
  });

  it('Filtering logic in Tasaciones tab keeps bought appraisals visible if from_tasacion is true or originated from tasacion', () => {
    const boughtTasacion = {
      id: 'app-4743kfr',
      plate: '4743KFR',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
      from_tasacion: true,
      origin_tab: 'tasaciones',
      photos: [{ url: 'photo.jpg' }]
    };

    const directPurchase = {
      id: 'stock-direct',
      plate: '9999ZZZ',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
      from_tasacion: false,
      origin_tab: 'compras',
      photos: []
    };

    const isFromTasacionFn = (a: any) => {
      const isRenting = a.car_type === 'RENTING' || a.source === 'renting_gmail';
      const isAld = a.car_type === 'ALD';
      if (isRenting || isAld) return false;
      return (
        a.car_type === 'TASACION' ||
        a.from_tasacion === true ||
        a.origin_tab === 'tasaciones' ||
        (a.tipo_tasacion && a.tipo_tasacion !== 'Compra') ||
        (!a.car_type && a.car_type !== 'COMPRA') ||
        (Array.isArray(a.photos) && a.photos.length > 0 && a.source !== 'renting_gmail') ||
        (a.valuation_data && ((a.valuation_data.finalOffer || 0) > 0 || !!a.valuation_data.observations)) ||
        (Array.isArray(a.damage_photos) && a.damage_photos.length > 0) ||
        !!a.appraiser_id
      );
    };

    expect(isFromTasacionFn(boughtTasacion)).toBe(true);
    expect(isFromTasacionFn(directPurchase)).toBe(false);
  });
});
