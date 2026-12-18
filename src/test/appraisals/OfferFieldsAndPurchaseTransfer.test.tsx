import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { buildVehicleDocFromAppraisal } from '../../lib/entityModel';
import CRMPopup from '../../components/CRMPopup';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async () => []),
  DEFAULT_SOCIEDADES: [],
  DEFAULT_ORIGENES: [],
  DEFAULT_ESTADOS_COCHE: [],
  DEFAULT_UBICACIONES: [],
  DEFAULT_ESTADOS_VENTA: [],
}));

vi.mock('../../services/alertsApi', () => ({
  evaluateAppraisalAlertsApi: vi.fn(async () => ({ triggeredCount: 0, emailsSent: 0, triggeredRules: [] })),
}));

vi.mock('../../services/carfaxService', () => ({
  getCarfaxReport: vi.fn(async () => null),
  saveCarfaxReport: vi.fn(async () => {}),
}));

vi.mock('../../services/geminiService', () => ({
  analyzeMarketValuation: vi.fn(async () => null),
  generateCommercialArgument: vi.fn(async () => ''),
  processShowroomImage: vi.fn(async () => null),
  extractCarfaxDataWithAI: vi.fn(async () => null),
  extractFichaTecnicaData: vi.fn(async () => null),
}));

vi.mock('../../services/jatoService', () => ({
  searchJatoVehicles: vi.fn(async () => []),
  fetchJatoCarSpecs: vi.fn(async () => null),
  formatJatoFieldValue: vi.fn((v: any) => String(v ?? '')),
}));

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn(async () => ({ enabled: false, brands: [], default_price: 0 })),
  DEFAULT_WARRANTY_CONFIG: { enabled: false, brands: [], default_price: 0 },
  calculateWarrantyMonths: vi.fn(() => 12),
}));

const updateDocMock = vi.fn(async () => {});
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, col, id) => ({ col, id })),
  updateDoc: (...args: any[]) => (updateDocMock as any)(...args),
  deleteDoc: vi.fn(async () => {}),
  collection: vi.fn(),
  getDocs: vi.fn(async () => ({
    docs: [
      { id: 'resp-1', data: () => ({ username: 'Óscar Responsable', role: 'tasador-creador', email: 'oscar@bafer.es' }) },
      { id: 'tas-1', data: () => ({ username: 'Laura Tasadora', role: 'tasador', email: 'laura@bafer.es' }) },
    ],
  })),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
  setDoc: vi.fn(async () => {}),
  addDoc: vi.fn(async () => ({ id: 'new-doc' })),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  arrayUnion: vi.fn((v: any) => v),
  serverTimestamp: vi.fn(() => 'TS'),
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
  storage: {},
  auth: {
    currentUser: {
      uid: 'tas-1',
      email: 'laura@bafer.es',
      getIdToken: vi.fn(async () => 'mock-token'),
    },
  },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'write', UPDATE: 'update', GET: 'get', LIST: 'list' },
}));

describe('Oferta Inicial / Oferta Final / Responsable y traspaso Tasación -> Compra', () => {
  beforeEach(() => {
    updateDocMock.mockClear();
  });

  it('buildVehicleDocFromAppraisal transfiere peritacion_danos (reconditioning + otherExpenses) y valor_tasacion (finalOffer)', () => {
    const appraisal = {
      id: 'app-transfer-1',
      plate: '1234KLM',
      brand_model: 'Toyota C-HR',
      photos: [{ id: 'p1', label: 'Frontal', url: 'https://cdn.example.com/1.jpg' }],
      valuation_data: {
        initialOffer: 17000,
        finalOffer: 16500,
        offerAuthorizer: 'Carlos Jefe VO',
        reconditioning: 850,
        otherExpenses: 350,
      },
    };

    const vehicleDoc = buildVehicleDocFromAppraisal('app-transfer-1', appraisal, {
      peritacion_danos: '',
      valor_tasacion: '',
    });

    expect(vehicleDoc.peritacion_danos).toBe(1200);
    expect(vehicleDoc.valor_tasacion).toBe(16500);
    expect(vehicleDoc.photos).toHaveLength(1);
  });

  it('CRMPopup pre-rellena Peritación Daños Estimados y Valor Tasación desde valuation_data', async () => {
    const appraisal: any = {
      id: 'app-crm-1',
      plate: '5678MNP',
      brand_model: 'Toyota Corolla',
      valuation_data: {
        finalOffer: 18400,
        reconditioning: 600,
        otherExpenses: 250,
      },
    };

    render(
      <CRMPopup
        isOpen={true}
        onClose={vi.fn()}
        appraisal={appraisal}
        onSave={vi.fn()}
        user={{ id: 'u1', username: 'Admin', role: 'admin' }}
      />
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('850')).toBeTruthy();
      expect(screen.getAllByDisplayValue('18400').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('AppraisalDetailsModal muestra Oferta Inicial, Oferta Final y Responsable obligatorio cuando difieren', async () => {
    const appraisal: any = {
      id: 'app-offer-1',
      _collection: 'appraisals',
      entity_type: 'tasacion',
      car_type: 'TASACION',
      tipo_tasacion: 'Compra',
      plate: '8888QRS',
      brand_model: 'Toyota RAV4',
      km: 65000,
      year: 2022,
      fuel: 'Híbrido',
      status: 'tasado',
      valuation_data: {
        initialOffer: 20000,
        finalOffer: 20000,
        reconditioning: 500,
        otherExpenses: 0,
      },
    };

    render(
      <AppraisalDetailsModal
        appraisal={appraisal}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
        user={{ id: 'tas-1', username: 'Laura Tasadora', role: 'tasador' }}
        usersMap={{ 'resp-1': 'Óscar Responsable', 'tas-1': 'Laura Tasadora' }}
      />
    );

    const initialInput = (await screen.findByLabelText(/Oferta Inicial/i)) as HTMLInputElement;
    const finalInput = screen.getByLabelText(/Oferta Final/i) as HTMLInputElement;
    const authorizerSelect = screen.getByLabelText(/Responsable de autorización de oferta/i) as HTMLSelectElement;

    expect(initialInput.value).toBe('20000');
    expect(finalInput.value).toBe('20000');

    // Cambiar Oferta Final para que difiera de la Inicial -> guardar debe exigir Responsable
    fireEvent.change(finalInput, { target: { value: '21200' } });

    const saveBtn = screen.getByRole('button', { name: /Actualizar Valoración|Guardar Cambios/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(/debes seleccionar el Responsable que ha autorizado la modificación/i)).toBeTruthy();
    });
    expect(updateDocMock).not.toHaveBeenCalled();

    // Esperar a que carguen los tasadores y seleccionar Responsable
    await waitFor(() => {
      expect(authorizerSelect.innerHTML).toContain('Óscar Responsable');
    });
    fireEvent.change(authorizerSelect, { target: { value: 'Óscar Responsable' } });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateDocMock).toHaveBeenCalledTimes(1);
    });
    const savedPayload = (updateDocMock.mock.calls[0] as any)[1];
    expect(savedPayload.valuation_data.initialOffer).toBe(20000);
    expect(savedPayload.valuation_data.finalOffer).toBe(21200);
    expect(savedPayload.valuation_data.offerAuthorizer).toBe('Óscar Responsable');
  });
});
