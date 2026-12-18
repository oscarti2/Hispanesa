import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import ReportsModule from '../../components/ReportsModule';
import { Appraisal } from '../../types';

// Mock the Firebase imports
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

const mockPreset = {
  id: 'preset-iva-test',
  name: 'Preset IVA Test',
  isPublic: true,
  userId: 'admin-uid',
  visibleColumns: ['brand_model', 'has_iva', 'tested', 'fuel'],
  activeFilters: ['has_iva', 'tested', 'fuel'],
  filters: {}
};

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({
    docs: [
      { id: 'preset-iva-test', data: () => mockPreset }
    ]
  })),
  setDoc: vi.fn(() => Promise.resolve()),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: vi.fn()
}));

const mockAppraisals: Appraisal[] = [
  {
    id: 'app-iva-yes',
    client_name: 'Cliente IVA SI',
    client_phone: '123456789',
    client_email: 'cl1@test.com',
    client_dni: '12345678A',
    vn_delivery_date: '2026-07-15',
    plate: 'PLATE1',
    brand_model: 'Model IVA YES',
    km: 15000,
    fuel: 'Híbrido',
    reg_date: '2023-01-01',
    vin: 'VIN1',
    trim_level: 'Active',
    has_iva: true,
    tested: true,
    tested_by: 'Inspector 1',
    bought: false,
    checklist: {
      mechanical: {},
      bodywork: {},
      tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
    },
    photos: [],
    valuation_data: {
      reconditioning: 0,
      otherExpenses: 0,
      finalOffer: 15000,
      observations: ''
    },
    signatures: { client: null, appraiser: null },
    car_type: 'TASACION',
    location: 'Toyota_Burgos',
    appraiser_id: 'tasador-1'
  },
  {
    id: 'app-iva-no',
    client_name: 'Cliente IVA NO',
    client_phone: '987654321',
    client_email: 'cl2@test.com',
    client_dni: '87654321B',
    vn_delivery_date: '2026-07-16',
    plate: 'PLATE2',
    brand_model: 'Model IVA NO',
    km: 25000,
    fuel: 'Gasolina',
    reg_date: '2022-01-01',
    vin: 'VIN2',
    trim_level: 'Style',
    has_iva: false,
    tested: false,
    tested_by: '',
    bought: false,
    checklist: {
      mechanical: {},
      bodywork: {},
      tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
    },
    photos: [],
    valuation_data: {
      reconditioning: 0,
      otherExpenses: 0,
      finalOffer: 12000,
      observations: ''
    },
    signatures: { client: null, appraiser: null },
    car_type: 'TASACION',
    location: 'Toyota_Burgos',
    appraiser_id: 'tasador-1'
  }
];

describe('ReportsModule Dynamic/Configurable Filters', () => {
  it('correctly renders the dynamic filters when configured as filterable', async () => {
    render(<ReportsModule appraisals={mockAppraisals} usersMap={{}} />);

    const presetSelect = await screen.findByTestId('preset-select');
    fireEvent.change(presetSelect, { target: { value: 'preset-iva-test' } });

    // Since they are filterable, the labels should be in the document
    await waitFor(() => {
      expect(screen.getByText('Sujeto a IVA')).toBeInTheDocument();
      expect(screen.getByText('Prueba Dinámica')).toBeInTheDocument();
    }, { timeout: 5000 });
    
    // Combustible is displayed both as a label and inside the table, so verify we find at least one element
    const combustibleElements = screen.getAllByText('Combustible');
    expect(combustibleElements.length).toBeGreaterThan(0);
  });

  it('filters by Sujeto a IVA successfully', async () => {
    render(<ReportsModule appraisals={mockAppraisals} usersMap={{}} />);

    const presetSelect = await screen.findByTestId('preset-select', {}, { timeout: 5000 });
    fireEvent.change(presetSelect, { target: { value: 'preset-iva-test' } });

    // Wait for the async config load so that brand_model is visible
    await waitFor(() => {
      expect(screen.getByText('Model IVA YES')).toBeInTheDocument();
      expect(screen.getByText('Model IVA NO')).toBeInTheDocument();
    }, { timeout: 5000 });

    // Find the "Sujeto a IVA" multi select button
    const label = screen.getByText('Sujeto a IVA');
    const filterContainer = label.parentElement;
    expect(filterContainer).toBeTruthy();

    const dropdownButton = within(filterContainer!).getByRole('button');
    expect(dropdownButton).toBeTruthy();

    // Click to open the dropdown
    fireEvent.click(dropdownButton);

    // Click "SÍ (Régimen G.)" option
    const optionYes = screen.getByText('SÍ (Régimen G.)');
    fireEvent.click(optionYes);

    // Now, ONLY the IVA YES model should be in the list
    expect(screen.getByText('Model IVA YES')).toBeInTheDocument();
    expect(screen.queryByText('Model IVA NO')).not.toBeInTheDocument();

    // Toggle option off
    fireEvent.click(optionYes);

    // Both should be back in the list
    expect(screen.getByText('Model IVA YES')).toBeInTheDocument();
    expect(screen.getByText('Model IVA NO')).toBeInTheDocument();

    // Select "NO (Particular)" option
    const optionNo = screen.getByText('NO (Particular)');
    fireEvent.click(optionNo);

    // Only the IVA NO model should be in the list
    expect(screen.queryByText('Model IVA YES')).not.toBeInTheDocument();
    expect(screen.getByText('Model IVA NO')).toBeInTheDocument();
  });
});
