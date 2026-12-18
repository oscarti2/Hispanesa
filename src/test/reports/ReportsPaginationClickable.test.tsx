import { render, screen, fireEvent } from '@testing-library/react';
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

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({
    docs: [
      { id: 'toyota_burgos', data: () => ({ name: 'Toyota_Burgos' }) }
    ]
  })),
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

const createMockAppraisals = (count: number): Appraisal[] => {
  return Array.from({ length: count }, (_, i) => ({
    id: `app-${i + 1}`,
    client_name: `Cliente ${i + 1}`,
    client_phone: '123456789',
    client_email: `cliente${i + 1}@test.com`,
    client_dni: '12345678A',
    vn_delivery_date: '2026-07-15',
    plate: `PLATE${i + 1}`,
    brand_model: `Model ${i + 1}`,
    km: 10000 + i,
    fuel: 'Híbrido',
    reg_date: '2023-01-01',
    vin: `VIN-${i + 1}`,
    trim_level: 'Active',
    has_iva: true,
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
      finalOffer: 15000,
      observations: ''
    },
    signatures: { client: null, appraiser: null },
    car_type: 'TASACION',
    location: 'Toyota_Burgos',
    appraiser_id: `tasador-${(i % 2) + 1}`,
    appraiser_name: `Tasador Name ${(i % 2) + 1}`
  }));
};

describe('ReportsModule Pagination & Clickable Row Features', () => {
  it('correctly paginates when there are more than 10 appraisals', () => {
    const manyAppraisals = createMockAppraisals(15);
    render(<ReportsModule appraisals={manyAppraisals} usersMap={{}} />);

    // Open Configurar Informe and enable all columns
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('button', { name: /^todas$/i }));
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    // First page should show the first 10 items (Model 1 to Model 10)
    expect(screen.getByText('Model 1')).toBeInTheDocument();
    expect(screen.getByText('Model 10')).toBeInTheDocument();
    
    // Model 11 should not be displayed on the first page
    expect(screen.queryByText('Model 11')).not.toBeInTheDocument();

    // Check pagination controls
    expect(screen.getByText('Página 1 de 2 (15 registros)')).toBeInTheDocument();

    // Click "Siguiente" to go to the second page
    const nextButton = screen.getByText('Siguiente');
    fireEvent.click(nextButton);

    // Second page should show Model 11 to Model 15
    expect(screen.queryByText('Model 1')).not.toBeInTheDocument();
    expect(screen.getByText('Model 11')).toBeInTheDocument();
    expect(screen.getByText('Model 15')).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 2 (15 registros)')).toBeInTheDocument();
  });

  it('triggers onSelectAppraisal when a row is clicked', () => {
    const mockSelect = vi.fn();
    const manyAppraisals = createMockAppraisals(2);
    render(<ReportsModule appraisals={manyAppraisals} usersMap={{}} onSelectAppraisal={mockSelect} />);

    // Open Configurar Informe and enable all columns
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('button', { name: /^todas$/i }));
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    // Click the row containing Model 1
    const modelRowElement = screen.getByText('Model 1').closest('tr')!;
    fireEvent.click(modelRowElement);

    expect(mockSelect.mock.calls[0][0]).toEqual(manyAppraisals[0]);
  });

  it('resolves the appraiser filter dropdown with fallback names when usersMap is empty', () => {
    const manyAppraisals = createMockAppraisals(4);
    render(<ReportsModule appraisals={manyAppraisals} usersMap={{}} />);

    // Open Configurar Informe and enable all columns and filters
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /^todas$/i })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^todos$/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    // Tasador Name 1 should already be visible in the table rows
    const initialElements = screen.getAllByText('Tasador Name 1');
    expect(initialElements.length).toBeGreaterThan(0);

    // Get the specific button inside the Tasador filter container
    const tasadorLabel = screen.getByText('Tasador');
    const container = tasadorLabel.parentElement;
    const filterBtn = container?.querySelector('button');
    
    expect(filterBtn).toBeDefined();
    if (filterBtn) {
      fireEvent.click(filterBtn);
      // Now options inside the dropdown should be displayed, so there should be more elements with the text "Tasador Name 1"
      const openElements = screen.getAllByText('Tasador Name 1');
      expect(openElements.length).toBeGreaterThan(initialElements.length);
    }
  });

  it('correctly handles and renders appraisals with vendido status as Vendido/Comprado in ReportsModule', () => {
    const appraisalWithVendido: Appraisal = {
      id: 'vendido-id-1',
      brand_model: 'Toyota Yaris',
      plate: '1111BBB',
      client_name: 'Test Client',
      client_phone: '123456789',
      client_email: 'test@client.com',
      vn_delivery_date: '2026-07-16',
      km: 15000,
      fuel: 'Gasolina',
      reg_date: '2022-01-01',
      vin: 'VIN123456789',
      trim_level: 'Active',
      has_iva: true,
      tested: true,
      tested_by: 'Tester',
      bought: false,
      car_type: 'ALD',
      status: 'vendido',
      created_at: '2026-07-16T12:00:00Z',
      checklist: {
        mechanical: {},
        bodywork: {},
        tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
      },
      photos: [],
      valuation_data: {
        reconditioning: 0,
        otherExpenses: 0,
        finalOffer: 25000,
        observations: ''
      },
      signatures: { client: null, appraiser: null }
    };

    render(<ReportsModule appraisals={[appraisalWithVendido]} usersMap={{}} />);
    // Es un vehículo (Ayvens/ALD vendido): el informe tiene que ser de Vehículos
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Vehículos/ }));
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    // Es un coche de Ayvens: por defecto el informe no lo cuenta (filtro "No Incluir" junto a Ámbito)
    // La tarjeta de estadísticas «Vehículos» (el nombre de la entidad del informe también dice Vehículos)
    expect(screen.getAllByText('Vehículos').map(e => e.closest('.card')).find(Boolean)).toHaveTextContent('0');
    const filtroAyvens = screen.getByLabelText('Incluir Ayvens') as HTMLSelectElement;
    expect(filtroAyvens.tagName).toBe('SELECT');
    expect(filtroAyvens.value).toBe('no');
    fireEvent.change(filtroAyvens, { target: { value: 'si' } });

    // Open Configurar Informe and enable all columns
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('button', { name: /^todas$/i }));
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    // En un informe de Vehículos no hay columna Estado de tasación: el coche sale como vendido en «Vehículo Vendido»
    expect(screen.getAllByText('VIN123456789').length).toBeGreaterThan(0);
    expect(screen.getByText('Vehículo Vendido')).toBeInTheDocument();

    // Check that the stats card displays this as a bought car
    // Stats cards: 'Vehículos' (1), 'Compras' (1), 'Media Compra' (25,000 € or 25.000 €)
    expect(screen.getByText('Compras').closest('.card')).toHaveTextContent('1');
    const mediaCompraCard = screen.getByText('Media Compra').closest('.card')!;
    expect(mediaCompraCard.textContent).toMatch(/25[.,]000\s*€/);
  });
});
