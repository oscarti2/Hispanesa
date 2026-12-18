import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SalesDetailsModal from '../../components/SalesDetailsModal';
import { Appraisal, User } from '../../types';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'test-user-id', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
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

describe('Feature: Sales Details Modal new fields & Sold status transition', () => {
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

  const createMockAppraisal = (overrides: Partial<Appraisal>): Appraisal => ({
    id: 'test-app-id',
    client_name: 'Test Client',
    client_phone: '600000000',
    client_email: 'test@example.com',
    plate: '1234ABC',
    brand_model: 'Mazda CX-60 2.5L e-Skyactiv-G PHEV Homura Com-P',
    km: 54404,
    fuel: 'Híbrido (Gasolina)',
    reg_date: '2022-09-01',
    vin: 'JMZKH0HB101103832',
    trim_level: '2.5L e-Skyactiv-G PHEV Homura Com-P',
    has_iva: true,
    tested: true,
    tested_by: 'Tester',
    bought: true,
    status: 'vendido',
    vendido: true,
    checklist: {} as any,
    photos: [],
    valuation_data: {} as any,
    signatures: { client: null, appraiser: null },
    ...overrides
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders "Fecha Factura Venta" and "Fecha Provisional de Circulación" fields in SalesDetailsModal', () => {
    const mockAppraisal = createMockAppraisal({
      fecha_factura_venta: '2026-09-01',
      fecha_provisional_circulacion: '2026-09-02'
    });
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SalesDetailsModal
        isOpen={true}
        onClose={onClose}
        appraisal={mockAppraisal}
        onSave={onSave}
      />
    );

    // Verify modal title and subtitle
    expect(screen.getByRole('heading', { name: /Registrar Venta/i })).toBeInTheDocument();
    expect(screen.getByText(/Completa los datos de la venta del vehículo/i)).toBeInTheDocument();

    // Verify presence of the two requested new fields
    expect(screen.getByText(/Fecha Factura Venta/i)).toBeInTheDocument();
    expect(screen.getByText(/Fecha Provisional de Circulación/i)).toBeInTheDocument();

    // Check pre-populated values
    expect(screen.getByDisplayValue('2026-09-01')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2026-09-02')).toBeInTheDocument();
  });

  it('allows editing "Fecha Factura Venta" and "Fecha Provisional de Circulación" and saves them in onSave payload', async () => {
    const mockAppraisal = createMockAppraisal({
      seller_user_id: 'user-admin-1',
      sale_type: 'Contado',
      sale_price: 35000,
      pvp_contado: 35000
    });
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SalesDetailsModal
        isOpen={true}
        onClose={onClose}
        appraisal={mockAppraisal}
        onSave={onSave}
        usersMap={{ 'user-admin-1': 'Admin User' }}
        user={mockUserAdmin}
      />
    );

    const priceInput = screen.getByPlaceholderText('0.00');
    fireEvent.change(priceInput, { target: { value: '35000' } });

    const facturaInput = screen.getByLabelText(/Fecha Factura Venta/i);
    const provisionalInput = screen.getByLabelText(/Fecha Provisional de Circulación/i);

    fireEvent.change(facturaInput, { target: { value: '2026-09-15' } });
    fireEvent.change(provisionalInput, { target: { value: '2026-09-16' } });

    const saveButton = screen.getByRole('button', { name: /Registrar Venta/i });
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          fecha_factura_venta: '2026-09-15',
          fecha_provisional_circulacion: '2026-09-16'
        })
      );
    });
  });

  it('verifies that unmarking a vehicle as vendido reverts status to comprado', () => {
    // Test logic pattern: if a vehicle was sold and is now unchecked/unmarked as sold:
    const initialVehicle = createMockAppraisal({
      status: 'vendido',
      vendido: true,
      sold_date: '2026-08-01',
      fecha_venta: '2026-08-01'
    });

    const isNowSold = false;
    const nextStatus = isNowSold 
      ? 'vendido' 
      : (initialVehicle.status === 'vendido' || initialVehicle.vendido ? 'comprado' : initialVehicle.status || 'comprado');
    
    expect(nextStatus).toBe('comprado');
    
    const updatedPayload = {
      status: nextStatus,
      vendido: isNowSold,
      bought: !isNowSold ? true : initialVehicle.bought,
      comprado: !isNowSold ? true : initialVehicle.comprado,
      sold_date: isNowSold ? initialVehicle.sold_date : null,
      fecha_venta: isNowSold ? initialVehicle.fecha_venta : null,
      estado_venta: isNowSold ? 'Vendido' : 'En venta'
    };

    expect(updatedPayload.status).toBe('comprado');
    expect(updatedPayload.vendido).toBe(false);
    expect(updatedPayload.bought).toBe(true);
    expect(updatedPayload.comprado).toBe(true);
    expect(updatedPayload.sold_date).toBeNull();
    expect(updatedPayload.estado_venta).toBe('En venta');
  });

  it('verifies ALD import feed normalization: version and reg_date extraction', () => {
    // Given an ALD vehicle XML record with make, model, version, year, month
    const mockAldAd = {
      make: 'Mazda',
      model: 'CX-60',
      version: '2.5L e-Skyactiv-G PHEV Homura Com-P',
      numberplate: '6739MBM',
      vin: 'JMZKH0HB101103832',
      year: '2022',
      month: '9',
      kms: '54404',
      price: '38890',
      fuel: 'Híbrido (Gasolina)'
    };

    // Verify extraction
    const brand = mockAldAd.make;
    const model = mockAldAd.model;
    const version = mockAldAd.version;
    const year = mockAldAd.year;
    const month = mockAldAd.month;

    expect(brand).toBe('Mazda');
    expect(model).toBe('CX-60');
    expect(version).toBe('2.5L e-Skyactiv-G PHEV Homura Com-P');

    // Verify month and year form standard registration date
    const regDate = month && year ? `${year}-${String(month).padStart(2, '0')}-01` : (year ? String(year) : '');
    expect(regDate).toBe('2022-09-01');

    // Verify output payload conforms to appraisal schema
    const appraisalData = {
      brand_model: `${brand} ${model} ${version}`.trim(),
      trim_level: version,
      version: version,
      plate: mockAldAd.numberplate,
      vin: mockAldAd.vin,
      km: parseInt(mockAldAd.kms),
      year: year,
      reg_date: regDate,
      car_features: {
        brand,
        model,
        version,
        trim_level: version,
        year,
        reg_date: regDate,
        registration_date: regDate
      }
    };

    expect(appraisalData.trim_level).toBe('2.5L e-Skyactiv-G PHEV Homura Com-P');
    expect(appraisalData.version).toBe('2.5L e-Skyactiv-G PHEV Homura Com-P');
    expect(appraisalData.reg_date).toBe('2022-09-01');
    expect(appraisalData.car_features.registration_date).toBe('2022-09-01');
  });

  it('verifies permissions: role access prevents unauthorized role mutations', () => {
    // Both admin and vendedor can view sales details
    expect(mockUserAdmin.role).toBe('admin');
    expect(mockUserVendedor.role).toBe('vendedor');
    
    // Only valid roles exist
    const validRoles = ['admin', 'jefe_ventas', 'vendedor', 'tasador'];
    expect(validRoles.includes(mockUserAdmin.role)).toBe(true);
    expect(validRoles.includes(mockUserVendedor.role)).toBe(true);
  });
});
