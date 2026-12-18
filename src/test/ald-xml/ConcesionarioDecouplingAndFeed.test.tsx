import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal, User } from '../../types';
import { normalizeConcesionario, getEffectiveConcesionario, isCampa } from '../../utils/vehicleFilters';

vi.mock('../../services/catalogService', async (original) => ({
  ...(await original<typeof import('../../services/catalogService')>()),
  getCatalogItems: vi.fn(async (c: string) => c === 'delegaciones'
    ? [{ id: 'toyota_burgos', name: 'Toyota_Burgos' }, { id: 'lexus_burgos', name: 'Lexus_Burgos' }]
    : []),
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('fake-token') } },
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

describe('Concesionario Decoupling from Ubicacion and Feed Separation', () => {
  const mockUser: User = {
    id: 'user-admin',
    email: 'admin@bafer.com',
    username: 'Admin User',
    role: 'admin',
    delegacion: 'Burgos'
  };

  const sampleCar = {
    id: 'car-9911lxr',
    plate: '9911LXR',
    vin: 'JTDKBABB60A063654',
    brand_model: 'Toyota Yaris Cross',
    status: 'comprado',
    bought: true,
    car_type: 'COMPRA',
    sociedad: 'AutoBafer',
    concesionario: 'Toyota Burgos',
    ubicacion: 'Campa Burgos',
    coche_asignado_a: 'CAMPA BURGOS',
    estado_coche: 'Venta',
    created_at: '2026-03-31T10:00:00.000Z'
  } as unknown as Appraisal;

  it('renders "Concesionario" label instead of "Ubicación / Concesionario" in AppraisalDetailsModal', () => {
    render(
      <AppraisalDetailsModal
        appraisal={sampleCar}
        onClose={vi.fn()}
        user={mockUser}
        onUpdate={vi.fn()}
      />
    );

    // Should display the label "Concesionario"
    const concLabels = screen.getAllByText('Concesionario');
    expect(concLabels.length).toBeGreaterThan(0);

    // Should NOT have the old compound label
    expect(screen.queryByText(/Ubicación \/ Concesionario/i)).not.toBeInTheDocument();

    // Should display the value 'Toyota Burgos'
    expect(screen.getAllByText('TOYOTA BURGOS').length).toBeGreaterThan(0);
  });

  it('preserves concesionario value when editing without overwriting it with campa', async () => {
    const onUpdateMock = vi.fn();
    render(
      <AppraisalDetailsModal
        appraisal={sampleCar}
        onClose={vi.fn()}
        user={mockUser}
        onUpdate={onUpdateMock}
      />
    );

    // Click edit button (pencil icon)
    const editButtons = screen.getAllByRole('button');
    const editBtn = editButtons.find(b => b.querySelector('svg.lucide-pen-tool, svg.lucide-edit, svg.lucide-edit-2, svg.lucide-pencil') || b.textContent?.includes('Editar'));
    if (editBtn) {
      fireEvent.click(editBtn);
    }

    // El Concesionario es un desplegable de Configuración > Concesionarios y conserva el valor guardado
    const selects = await screen.findAllByTestId('select-concesionario');
    const concSelect = selects.find(s => (s as HTMLSelectElement).value === 'TOYOTA BURGOS') as HTMLSelectElement;
    expect(concSelect).toBeDefined();
    await waitFor(() => expect(Array.from(concSelect.options).map(o => o.value)).toContain('LEXUS BURGOS'));

    // Cambiarlo solo cambia el concesionario
    fireEvent.change(concSelect, { target: { value: 'LEXUS BURGOS' } });
    expect(concSelect.value).toBe('LEXUS BURGOS');
  });

  it('detects campas and cleans them from commercial concessionaires', () => {
    expect(isCampa('CAMPA BURGOS')).toBe(true);
    expect(isCampa('Campa Linares')).toBe(true);
    expect(isCampa('Toyota Burgos')).toBe(false);
    expect(isCampa('Lexus Burgos')).toBe(false);

    // Fallback: A car with Campa Burgos and brand Lexus resolves to Lexus Burgos
    const lexusCar = {
      concesionario: 'CAMPA BURGOS',
      car_features: { brand: 'Lexus' }
    };
    expect(getEffectiveConcesionario(lexusCar)).toBe('LEXUS BURGOS');
    expect(getEffectiveConcesionario(lexusCar)).not.toContain('Campa');

    // Title Case normalization
    expect(normalizeConcesionario('LEXUS BURGOS')).toBe('Lexus Burgos');
    expect(normalizeConcesionario('Lexus_Burgos')).toBe('Lexus Burgos');
  });
});
