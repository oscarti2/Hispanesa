import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReportsModule from '../../components/ReportsModule';
import { ReportIndicatorsList } from '../../components/ReportIndicators';
import { Appraisal, ReportIndicator } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';
import { DEFAULT_FIELDS } from '../../components/ReportCustomizer';

const mockCustomIndicators: ReportIndicator[] = [
  {
    id: 'ind-custom-1',
    label: 'Coches Híbridos',
    field: 'fuel',
    aggregation: 'count',
    color: 'emerald',
    isStatic: true,
    staticFilters: [
      {
        id: 'rule-fuel',
        field: 'fuel',
        operator: 'equals',
        value: 'Híbrido'
      }
    ]
  }
];

const mockPresets = [
  {
    id: 'preset-with-indicators',
    name: 'Preset con Indicadores Personalizados',
    isPublic: true,
    createdBy: 'admin-123',
    userId: 'admin-123',
    visibleColumns: ['brand_model', 'plate', 'status'],
    activeFilters: ['filter_search'],
    filters: { search: 'Corolla' },
    indicators: mockCustomIndicators
  }
];

let mockDocs = [...mockPresets];
const mockAddDoc = vi.fn().mockResolvedValue({ id: 'new-preset-id' });
const mockUpdateDoc = vi.fn().mockResolvedValue(undefined);
const mockDeleteDoc = vi.fn().mockResolvedValue(undefined);

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({
    docs: mockDocs.map(p => ({
      id: p.id,
      data: () => p
    }))
  })),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  addDoc: (...args: any[]) => mockAddDoc(...args),
  updateDoc: (...args: any[]) => mockUpdateDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  doc: vi.fn((_db, coll, id) => ({ path: `${coll}/${id}`, id })),
  query: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP')
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: {
    currentUser: {
      uid: 'admin-123',
      displayName: 'Administrador',
      email: 'admin@bafer.es',
      getIdToken: vi.fn(() => Promise.resolve('mock-token'))
    }
  },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

const sampleAppraisals: Appraisal[] = [
  {
    id: 'app-1',
    client_name: 'Ana López',
    plate: '5678XYZ',
    brand_model: 'Toyota Yaris Cross',
    fuel: 'Híbrido',
    status: 'tasado',
    km: 15000,
    car_type: 'TASACION',
    valuation_data: { finalOffer: 22000, reconditioning: 0, otherExpenses: 0, observations: '' },
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal
];

describe('Report Indicators Alphabetical Sorting & Preset Independence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocs = [...mockPresets];
  });

  it('sorts available fields in alphabetical order (A-Z) in indicator configuration modal', () => {
    render(
      <ReportIndicatorsList
        indicators={mockCustomIndicators}
        data={sampleAppraisals}
        allData={sampleAppraisals}
        onUpdate={vi.fn()}
        getFieldValue={(k, a) => (a as any)[k] || ''}
      />
    );

    // Open Configurar Indicadores modal
    const configBtn = screen.getByRole('button', { name: /configurar indicadores/i });
    fireEvent.click(configBtn);

    expect(screen.getByText('Configuración de Indicadores')).toBeInTheDocument();

    // Check data field options
    const selects = screen.getAllByRole('combobox');
    // Find the field selector (which contains options like "Acabado / Versión")
    const fieldSelect = selects.find(s => {
      const options = Array.from(s.querySelectorAll('option')).map(o => o.text);
      return options.some(t => t.includes('Acabado') || t.includes('Bastidor'));
    });

    expect(fieldSelect).toBeDefined();
    if (fieldSelect) {
      const optionTexts = Array.from(fieldSelect.querySelectorAll('option'))
        .map(o => o.text.trim())
        .filter(t => t !== 'Todos los Registros');

      // Verify that options are sorted in ascending alphabetical order
      const sortedTexts = [...optionTexts].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
      expect(optionTexts).toEqual(sortedTexts);
    }
  });

  it('loads preset with its custom indicators, and restores default indicators when cleared', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    // Wait for presets to load from Firestore
    await waitFor(() => {
      expect(screen.getByText(/Preset con Indicadores Personalizados/i)).toBeInTheDocument();
    });

    // Initially, preset is empty, default empty slate
    expect(screen.getByText(/No hay campos seleccionados para mostrar/i)).toBeInTheDocument();

    // Load preset with custom indicators
    const presetSelect = screen.getByTestId('preset-select');
    fireEvent.change(presetSelect, { target: { value: 'preset-with-indicators' } });

    // The custom indicator should now be displayed
    await waitFor(() => {
      expect(screen.getByText('Coches Híbridos')).toBeInTheDocument();
    });

    // An "Actualizar Informe" button should be available when preset is loaded
    expect(screen.getByTestId('update-preset-btn')).toBeInTheDocument();

    // Reset preset
    const clearBtn = screen.getByTestId('clear-preset-btn');
    fireEvent.click(clearBtn);

    // After clearing, custom indicator should be replaced with default indicators
    await waitFor(() => {
      expect(screen.queryByText('Coches Híbridos')).not.toBeInTheDocument();
      expect(screen.getByText('Vehículos')).toBeInTheDocument();
    });
  });

  it('saves current indicators when creating a new preset', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    await waitFor(() => {
      expect(screen.getByTestId('open-save-preset-btn')).toBeInTheDocument();
    });

    // Click "Guardar Filtro Actual"
    const saveBtn = screen.getByTestId('open-save-preset-btn');
    fireEvent.click(saveBtn);

    // Type preset name
    const nameInput = screen.getByTestId('new-preset-name-input');
    fireEvent.change(nameInput, { target: { value: 'Mi Preset Nuevo' } });

    // Confirm save
    const confirmBtn = screen.getByTestId('confirm-save-preset-btn');
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockAddDoc).toHaveBeenCalledTimes(1);
      const savedData = mockAddDoc.mock.calls[0][1];
      expect(savedData.name).toBe('Mi Preset Nuevo');
      expect(savedData.indicators).toBeDefined();
      expect(Array.isArray(savedData.indicators)).toBe(true);
    });
  });

  it('updates preset with indicators when clicking Actualizar Informe', async () => {
    render(<ReportsModule appraisals={sampleAppraisals} usersMap={{}} />);

    await waitFor(() => {
      expect(screen.getByText(/Preset con Indicadores Personalizados/i)).toBeInTheDocument();
    });

    // Load preset
    const presetSelect = screen.getByTestId('preset-select');
    fireEvent.change(presetSelect, { target: { value: 'preset-with-indicators' } });

    await waitFor(() => {
      expect(screen.getByTestId('update-preset-btn')).toBeInTheDocument();
    });

    // Click Actualizar Informe
    const updateBtn = screen.getByTestId('update-preset-btn');
    fireEvent.click(updateBtn);

    await waitFor(() => {
      expect(mockUpdateDoc).toHaveBeenCalled();
      const updatedFields = mockUpdateDoc.mock.calls[0][1];
      expect(updatedFields.indicators).toBeDefined();
    });
  });

  it('verifies report access and indicator permissions', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_reports')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_reports')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'vendedor', 'view_reports')).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'empleado', 'view_reports')).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'view_reports')).toBe(false);
  });
});
