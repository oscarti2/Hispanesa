import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ImportModule, { ENUM_CONFIGS } from '../../components/ImportModule';
import React from 'react';

// Mock PapaParse
vi.mock('papaparse', () => ({
  default: {
    parse: vi.fn((file, config: any) => {
      config.complete({
        meta: { fields: ['matricula', 'km', 'estado_crm', 'combustible'] },
        data: [{ matricula: '1234ABC', km: '50000', estado_crm: 'Pendiente de Tasación', combustible: 'Gasolina' }]
      });
    })
  }
}));

// Mock Firebase DB and Auth
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: {
    currentUser: {
      getIdToken: vi.fn().mockResolvedValue('mock-token'),
      uid: 'user-123',
      email: 'admin@toyota.es'
    }
  },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'LIST', GET: 'GET', CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((db, path) => ({ path })),
  doc: vi.fn(),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  addDoc: vi.fn().mockResolvedValue({ id: 'imported-doc-1' }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  getDocs: vi.fn().mockImplementation((ref: any) => {
    const path = ref?.path || '';
    if (path === 'users') {
      return Promise.resolve({
        docs: [],
        forEach: () => {}
      });
    }
    return Promise.resolve({
      docs: [],
      forEach: () => {}
    });
  }),
  query: vi.fn((col) => col),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: vi.fn().mockReturnValue('2026-07-29T00:00:00.000Z')
}));

// Mock fetch
global.fetch = vi.fn() as any;

describe('ImportModule Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders correctly and parses CSV, fetching AI matching', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ matricula: 'plate', km: 'km', estado_crm: 'status', combustible: 'fuel' })
    });

    render(<ImportModule />);
    
    // Check initial state
    expect(screen.getByText('Importación de Datos Avanzada')).toBeInTheDocument();
    
    // Upload a fake file
    const file = new File(['matricula,km,estado_crm,combustible\n1234ABC,50000,Pendiente de Tasación,Gasolina'], 'test.csv', { type: 'text/csv' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });
    
    // Click map columns button
    const matchBtn = screen.getByText(/Mapear Columnas/);
    fireEvent.click(matchBtn);
    
    // Wait for step 2 to show up
    await waitFor(() => {
      expect(screen.getByText('Emparejamiento Inteligente Completado')).toBeInTheDocument();
    });
    
    // Verify mapping tables
    expect(screen.getAllByText('matricula').length).toBeGreaterThan(0);
    expect(screen.getAllByText('km').length).toBeGreaterThan(0);
    expect(screen.getAllByText('estado_crm').length).toBeGreaterThan(0);

    // Verify Enum enforcement section exists
    expect(screen.getByText(/Transformación y Reglas de Enums/)).toBeInTheDocument();
    
    // Go to step 3
    const previewBtn = screen.getByText(/Ver Vista Previa/);
    fireEvent.click(previewBtn);
    
    // Wait for preview to show up
    await waitFor(() => {
      expect(screen.getByText(/Vista Previa Resumida/)).toBeInTheDocument();
    });
    
    expect(screen.getAllByText('1234ABC').length).toBeGreaterThan(0);
    expect(screen.getAllByText('50000').length).toBeGreaterThan(0);

    // Test Pop-up detail preview button
    const popupBtn = screen.getByText(/Ver en Pop-up/);
    fireEvent.click(popupBtn);

    // Verify pop-up opened
    await waitFor(() => {
      expect(screen.getByText('Detalles del Vehículo')).toBeInTheDocument();
    });
  });

  it('supports adding custom fields via Añadir al Mapeo and assigns them properly', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ matricula: 'plate', id_externo: 'ignore' })
    });

    render(<ImportModule />);

    const file = new File(['matricula,id_externo\n1234ABC,EXT-999'], 'test.csv', { type: 'text/csv' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    const matchBtn = screen.getByText(/Mapear Columnas/);
    fireEvent.click(matchBtn);

    await waitFor(() => {
      expect(screen.getByText('Emparejamiento Inteligente Completado')).toBeInTheDocument();
    });

    // Enter a custom field name
    const customInput = screen.getByPlaceholderText(/Ej: Código Proveedor, ID Externo.../);
    fireEvent.change(customInput, { target: { value: 'ID Externo' } });

    // Click "Añadir al Mapeo"
    const addCustomBtn = screen.getByText('Añadir al Mapeo');
    fireEvent.click(addCustomBtn);

    // Verify option is selected or added
    await waitFor(() => {
      const selects = screen.getAllByRole('combobox');
      const hasCustomField = selects.some(select => (select as HTMLSelectElement).value === 'id_externo');
      expect(hasCustomField).toBe(true);
    });
  });

  it('has ENUM_CONFIGS configured for all required enum fields and no CRM in labels', () => {
    expect(ENUM_CONFIGS.status).toBeDefined();
    expect(ENUM_CONFIGS.status.options.some(o => o.value === 'pendiente_tasar')).toBe(true);
    expect(ENUM_CONFIGS.car_type.options.some(o => o.label.includes('CRM'))).toBe(false);
    expect(ENUM_CONFIGS.car_type).toBeDefined();
    expect(ENUM_CONFIGS.fuel).toBeDefined();
    expect(ENUM_CONFIGS.transmission).toBeDefined();
    expect(ENUM_CONFIGS.dgt_label).toBeDefined();
    expect(ENUM_CONFIGS.vehicle_condition).toBeDefined();
    // La importación ya no tiene la columna Tipo de Compra (Compra Propia / Compra Venta)
    expect((ENUM_CONFIGS as any).purchase_option).toBeUndefined();
    expect(ENUM_CONFIGS.portal_status).toBeDefined();
  });

  it('handles duplicate override setting correctly during import execution', async () => {
    const { setDoc } = await import('firebase/firestore');

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ matricula: 'plate' })
    });

    const { getDocs } = await import('firebase/firestore');
    (getDocs as any).mockImplementation((ref: any) => {
      const path = ref?.path || '';
      if (path === 'users') {
        return Promise.resolve({
          docs: [],
          forEach: () => {}
        });
      }
      return Promise.resolve({
        docs: [{ id: 'existing-doc-123', data: () => ({ plate: '1234ABC' }) }],
        forEach: (cb: any) => cb({ id: 'existing-doc-123', data: () => ({ plate: '1234ABC' }) })
      });
    });

    render(<ImportModule />);

    // Step 1: Upload CSV and check override option
    const overrideCheckbox = screen.getByLabelText(/Sobrescribir \/ Actualizar vehículos duplicados/i);
    expect(overrideCheckbox).not.toBeChecked();
    fireEvent.click(overrideCheckbox);
    expect(overrideCheckbox).toBeChecked();

    const file = new File(['matricula\n1234ABC'], 'test.csv', { type: 'text/csv' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    const matchBtn = screen.getByText(/Mapear Columnas/);
    fireEvent.click(matchBtn);

    await waitFor(() => {
      expect(screen.getByText('Emparejamiento Inteligente Completado')).toBeInTheDocument();
    });

    // Go to step 3
    const previewBtn = screen.getByText(/Ver Vista Previa/);
    fireEvent.click(previewBtn);

    await waitFor(() => {
      expect(screen.getByText(/Vista Previa Resumida/)).toBeInTheDocument();
    });

    // Confirm and import
    const confirmBtn = screen.getByText(/Confirmar e Importar/);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText('Importación Finalizada')).toBeInTheDocument();
    });

    // Expect setDoc to have been called for existing-doc-123
    expect(setDoc).toHaveBeenCalled();
  });

  it('allows manually selecting a seller and applies it to imported vehicles when not in CSV', async () => {
    const { addDoc, getDocs } = await import('firebase/firestore');
    
    (getDocs as any).mockImplementation((ref: any) => {
      const path = ref?.path || '';
      if (path === 'users') {
        return Promise.resolve({
          docs: [
            { id: 'seller-abc', data: () => ({ username: 'vendedor_test', email: 'vendedor@bafer.es', role: 'vendedor' }) }
          ],
          forEach: (cb: any) => cb({ id: 'seller-abc', data: () => ({ username: 'vendedor_test', email: 'vendedor@bafer.es', role: 'vendedor' }) })
        });
      }
      return Promise.resolve({
        docs: [],
        forEach: () => {}
      });
    });

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ matricula: 'plate' })
    });

    render(<ImportModule />);

    // Wait for the users list to fetch and verify the dropdown contains the seller
    await waitFor(() => {
      expect(screen.getByText(/vendedor_test/)).toBeInTheDocument();
    });

    // Select the manually assigned seller
    const sellerSelect = screen.getByLabelText(/Vendedor Asignado/i) as HTMLSelectElement;
    fireEvent.change(sellerSelect, { target: { value: 'seller-abc' } });

    // Upload a fake file
    const file = new File(['matricula\n1234XYZ'], 'test.csv', { type: 'text/csv' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Move to step 2
    const matchBtn = screen.getByText(/Mapear Columnas/);
    fireEvent.click(matchBtn);

    await waitFor(() => {
      expect(screen.getByText('Emparejamiento Inteligente Completado')).toBeInTheDocument();
    });

    // Go to step 3 (Preview)
    const previewBtn = screen.getByText(/Ver Vista Previa/);
    fireEvent.click(previewBtn);

    await waitFor(() => {
      expect(screen.getByText(/Vista Previa Resumida/)).toBeInTheDocument();
    });

    // Confirm and import
    const confirmBtn = screen.getByText(/Confirmar e Importar/);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText('Importación Finalizada')).toBeInTheDocument();
    });

    // Verify that the document was imported with the chosen seller's details
    expect(addDoc).toHaveBeenCalled();
    const lastCallArg = (addDoc as any).mock.calls[(addDoc as any).mock.calls.length - 1][1];
    expect(lastCallArg.user_id).toBe('seller-abc');
    expect(lastCallArg.user_name).toBe('vendedor_test');
  });
});
