import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import ReportsModule from '../../components/ReportsModule';
import { DEFAULT_FIELDS } from '../../components/ReportCustomizer';
import { Appraisal } from '../../types';
import { hasPermission } from '../../lib/permissions';

// Mock Firebase
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

const mockPresets = [
  {
    id: 'preset-1',
    name: 'Preset Tasaciones Básico',
    isPublic: true,
    createdBy: 'admin-uid',
    userId: 'admin-uid',
    visibleColumns: ['brand_model', 'plate', 'status'],
    activeFilters: ['filter_search', 'filter_status'],
    filters: {
      search: '',
      statuses: []
    }
  }
];

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({
    docs: mockPresets.map(p => ({
      id: p.id,
      data: () => p
    }))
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

const sampleAppraisals: Appraisal[] = [
  {
    id: 'app-1',
    client_name: 'Juan Pérez',
    client_phone: '600111222',
    client_email: 'juan@test.com',
    client_dni: '12345678A',
    vn_delivery_date: '2026-07-15',
    plate: '1234ABC',
    brand_model: 'Toyota Corolla 125H',
    status: 'tasado',
    km: 25000,
    fuel: 'Híbrido',
    reg_date: '2023-01-01',
    vin: 'VIN123456789',
    trim_level: 'Active Tech',
    has_iva: true,
    tested: true,
    tested_by: 'Tester',
    bought: false,
    car_type: 'TASACION',
    checklist: { mechanical: {}, bodywork: {}, tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 } },
    photos: [],
    valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 16500, observations: '' },
    signatures: { client: null, appraiser: null }
  }
];

describe('ReportsModule - Default Empty Slate (No Fields/Filters without Preset)', () => {
  it('DEFAULT_FIELDS must all default to visible: false and filterable: false', () => {
    DEFAULT_FIELDS.forEach(f => {
      expect(f.visible).toBe(false);
      expect(f.filterable).toBe(false);
    });
  });

  it('renders with no visible column headers or filter controls by default on clean load', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    // Check that the empty state placeholder in the table is displayed
    expect(
      screen.getByText(/No hay campos seleccionados para mostrar/i)
    ).toBeInTheDocument();

    // Brand and model text should not be visible in the table since no columns are enabled
    expect(screen.queryByText('Toyota Corolla 125H')).not.toBeInTheDocument();

    // Standard filter inputs should not be present (e.g. search input, type filter)
    expect(screen.queryByPlaceholderText('Matrícula, modelo...')).not.toBeInTheDocument();
    expect(screen.queryByText('Tipo Vehículo')).not.toBeInTheDocument();
  });

  it('loads preset and displays only the preset fields and filters, then resets to clean slate on clear', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    // Wait for presets dropdown to populate with options
    const option = await screen.findByRole('option', { name: /Preset Tasaciones Básico/i });
    expect(option).toBeInTheDocument();

    // Select the preset
    const presetSelect = screen.getByTestId('preset-select') as HTMLSelectElement;
    fireEvent.change(presetSelect, { target: { value: 'preset-1' } });

    // After loading the preset, columns should appear
    await waitFor(() => {
      expect(screen.getByText('Marca y Modelo')).toBeInTheDocument();
      expect(screen.getByText('Matrícula')).toBeInTheDocument();
      expect(screen.getByText('Toyota Corolla 125H')).toBeInTheDocument();
      expect(screen.getByText('1234ABC')).toBeInTheDocument();
    });

    // Preset filters (like Search input and Status filter) should now appear
    expect(screen.getByPlaceholderText('Matrícula, modelo...')).toBeInTheDocument();
    expect(screen.getAllByText('Estado').length).toBeGreaterThanOrEqual(1);

    // Now click the "Restablecer" button (clear preset)
    const clearButton = screen.getByTestId('clear-preset-btn');
    fireEvent.click(clearButton);

    // Should return to empty slate
    await waitFor(() => {
      expect(screen.getByText(/No hay campos seleccionados para mostrar/i)).toBeInTheDocument();
      expect(screen.queryByText('Toyota Corolla 125H')).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText('Matrícula, modelo...')).not.toBeInTheDocument();
    });
  });

  it('allows manual configuration via Configurar Informe modal and saves dynamic state', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    // Open Configurar Informe
    const configBtn = screen.getByRole('button', { name: /configurar informe/i });
    fireEvent.click(configBtn);

    // Modal is open
    expect(screen.getAllByText('Configurar Informe').length).toBeGreaterThanOrEqual(1);

    // Select "Todas" columns and "Todos" filters
    const todasBtn = screen.getAllByRole('button', { name: /^todas$/i })[0];
    const todosBtn = screen.getAllByRole('button', { name: /^todos$/i })[0];
    fireEvent.click(todasBtn);
    fireEvent.click(todosBtn);

    // Close/Save modal
    const saveConfigBtn = screen.getByRole('button', { name: /cerrar y aplicar/i });
    fireEvent.click(saveConfigBtn);

    // Now data and filters should be shown
    expect(screen.getByText('Toyota Corolla 125H')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Matrícula, modelo...')).toBeInTheDocument();
  });

  it('verifies permissions integrity: role permissions for reports and presets are maintained', () => {
    // Admin has full report permissions
    expect(hasPermission(null, 'admin', 'view_reports')).toBe(true);
    expect(hasPermission(null, 'admin', 'delete_appraisal')).toBe(true);

    // Appraiser / Tasador has report view permissions
    expect(hasPermission(null, 'tasador', 'view_reports')).toBe(true);
    expect(hasPermission(null, 'tasador', 'delete_appraisal')).toBe(false);

    // Guest / Invitado
    expect(hasPermission(null, 'invitado', 'view_reports')).toBe(false);
  });
});
