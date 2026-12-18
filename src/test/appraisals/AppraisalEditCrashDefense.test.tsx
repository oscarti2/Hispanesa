import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AppraisalDetailsModal, { ensureChecklist } from '../../components/AppraisalDetailsModal';
import { Appraisal, User } from '../../types';

// Mock Firebase calls
vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  doc: vi.fn(),
  updateDoc: vi.fn().mockResolvedValue(true),
  deleteDoc: vi.fn().mockResolvedValue(true),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
  setDoc: vi.fn().mockResolvedValue(true),
  addDoc: vi.fn().mockResolvedValue({ id: 'mock-id' }),
  onSnapshot: vi.fn(() => vi.fn())
}));

vi.mock('../../services/firebaseService', () => ({
  db: {},
  auth: {},
  storage: {}
}));

vi.mock('../../services/geminiService', () => ({
  generateMarketValuation: vi.fn(),
  analyzeDamageImages: vi.fn()
}));

describe('AppraisalDetailsModal - Edit Mode Crash Defense', () => {
  const mockUser: User = {
    id: 'user-admin-1',
    email: 'admin@bafer.es',
    username: 'Admin User',
    role: 'admin',
    delegacion: 'Madrid'
  };

  it('ensureChecklist returns full valid structure when given undefined, null or empty object', () => {
    const fromUndefined = ensureChecklist(undefined);
    expect(fromUndefined).toBeDefined();
    expect(fromUndefined.mechanical).toEqual({});
    expect(fromUndefined.bodywork).toEqual({});
    expect(fromUndefined.observations).toBe('');
    expect(fromUndefined.bodywork_damages).toEqual([]);
    expect(fromUndefined.tires).toEqual({
      frontLeft: 100,
      frontRight: 100,
      rearLeft: 100,
      rearRight: 100
    });

    const fromNull = ensureChecklist(null);
    expect(fromNull.mechanical).toEqual({});

    const fromPartial = ensureChecklist({
      mechanical: { engine: true }
    } as any);
    expect(fromPartial.mechanical).toEqual({ engine: true });
    expect(fromPartial.bodywork).toEqual({});
    expect(fromPartial.tires.frontLeft).toBe(100);
  });

  it('opens edit mode on an appraisal with undefined checklist without crashing ("Cannot read properties of undefined (reading mechanical)")', async () => {
    const rawAppraisalWithoutChecklist = {
      id: 'appraisal-no-chk-1',
      brand_model: 'Toyota Corolla 1.8 140H',
      plate: '1234XYZ',
      vin: 'VINTOTEST12345678',
      km: 45000,
      fuel: 'Híbrido',
      reg_date: '2022-01-15',
      trim_level: 'Active Tech',
      has_iva: true,
      tested: false,
      tested_by: '',
      bought: false,
      status: 'pendiente_tasar',
      photos: [],
      client_name: 'Juan Pérez',
      client_phone: '600000000',
      client_email: 'juan@example.com',
      client_dni: '12345678Z',
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
      checklist: undefined as any,
      valuation_data: {
        reconditioning: 0,
        otherExpenses: 0,
        finalOffer: 15000,
        observations: ''
      },
      signatures: {
        client: '',
        appraiser: ''
      }
    } as unknown as Appraisal;

    const onClose = vi.fn();
    const onUpdate = vi.fn();

    render(
      <AppraisalDetailsModal
        appraisal={rawAppraisalWithoutChecklist}
        onClose={onClose}
        user={mockUser}
        onUpdate={onUpdate}
      />
    );

    // Initial render should show the appraisal details
    expect(screen.getAllByText(/Toyota Corolla 1.8 140H/i).length).toBeGreaterThan(0);

    // Find the edit button by title
    const editBtn = screen.getByTitle('Editar Tasación');
    expect(editBtn).toBeInTheDocument();

    // Click "Editar"
    fireEvent.click(editBtn);

    // It should switch to edit mode without throwing any error
    // Verify checklist inputs are rendered
    await waitFor(() => {
      expect(screen.getByText('Estado Mecánico / Eléctrico')).toBeInTheDocument();
      expect(screen.getByText('Carrocería e Interior')).toBeInTheDocument();
      expect(screen.getByText(/Estado de Neumáticos/i)).toBeInTheDocument();
    });

    // Check that we can check/uncheck mechanical item safely (e.g. Frenos / Embrague)
    const brakesLabel = screen.getByText('Frenos');
    const brakesCheckbox = brakesLabel.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(brakesCheckbox).toBeInTheDocument();
    expect(brakesCheckbox.checked).toBe(false);

    fireEvent.click(brakesCheckbox);
    expect(brakesCheckbox.checked).toBe(true);

    // Check that we can toggle bodywork items safely (e.g. Pintura General)
    const paintLabel = screen.getByText('Pintura General');
    const paintCheckbox = paintLabel.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(paintCheckbox).toBeInTheDocument();
    expect(paintCheckbox.checked).toBe(false);

    fireEvent.click(paintCheckbox);
    expect(paintCheckbox.checked).toBe(true);

    // Check that observations textarea works
    const textareas = screen.getAllByRole('textbox');
    const obsTextarea = textareas.find(t => (t as HTMLTextAreaElement).classList.contains('resize-none'));
    if (obsTextarea) {
      fireEvent.change(obsTextarea, { target: { value: 'Vehículo en buen estado mecánico' } });
      expect((obsTextarea as HTMLTextAreaElement).value).toBe('Vehículo en buen estado mecánico');
    }
  });

  it('handles appraisal with empty checklist object in view mode and edit mode', async () => {
    const appraisalWithEmptyChecklist = {
      id: 'appraisal-empty-chk-2',
      brand_model: 'Toyota Yaris Cross',
      plate: '5678ABC',
      status: 'tasado',
      photos: [],
      client_name: 'Maria Lopez',
      client_phone: '600000001',
      client_email: 'maria@example.com',
      km: 20000,
      fuel: 'Gasolina',
      reg_date: '2023-05-10',
      trim_level: 'Style',
      has_iva: true,
      tested: false,
      tested_by: '',
      bought: false,
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
      checklist: {} as any,
      valuation_data: {
        reconditioning: 0,
        otherExpenses: 0,
        finalOffer: 18000,
        observations: ''
      },
      signatures: {
        client: '',
        appraiser: ''
      }
    } as unknown as Appraisal;

    render(
      <AppraisalDetailsModal
        appraisal={appraisalWithEmptyChecklist}
        onClose={vi.fn()}
        user={mockUser}
        onUpdate={vi.fn()}
      />
    );

    // View mode should render cleanly
    expect(screen.getAllByText(/Toyota Yaris Cross/i).length).toBeGreaterThan(0);

    // Click edit
    const editBtn = screen.getByTitle('Editar Tasación');
    fireEvent.click(editBtn);

    // Check mechanical checkboxes exist and are unchecked
    const clutchLabel = screen.getByText('Embrague');
    const clutchCheckbox = clutchLabel.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(clutchCheckbox).toBeInTheDocument();
    expect(clutchCheckbox.checked).toBe(false);

    fireEvent.click(clutchCheckbox);
    expect(clutchCheckbox.checked).toBe(true);
  });
});
