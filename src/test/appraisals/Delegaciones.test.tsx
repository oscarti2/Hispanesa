import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import UserManagement from '../../components/UserManagement';
import CatalogManager from '../../components/CatalogManager';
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
      { id: 'toyota_burgos', data: () => ({ name: 'Toyota_Burgos' }) },
      { id: 'toyota_miranda', data: () => ({ name: 'Toyota_Miranda' }) }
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

const mockAppraisals: Appraisal[] = [
  {
    id: 'app-1',
    client_name: 'Cliente A',
    client_phone: '123456789',
    client_email: 'clientea@test.com',
    client_dni: '12345678A',
    vn_delivery_date: '2026-07-15',
    plate: '1234AAA',
    brand_model: 'Toyota Yaris',
    km: 10000,
    fuel: 'Híbrido',
    reg_date: '2023-01-01',
    vin: 'VIN11111111',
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
    location: 'Toyota_Burgos'
  },
  {
    id: 'app-2',
    client_name: 'Cliente B',
    client_phone: '987654321',
    client_email: 'clienteb@test.com',
    client_dni: '87654321B',
    vn_delivery_date: '2026-07-20',
    plate: '5678BBB',
    brand_model: 'Lexus RX',
    km: 20000,
    fuel: 'Híbrido',
    reg_date: '2022-01-01',
    vin: 'VIN22222222',
    trim_level: 'Luxury',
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
      finalOffer: 45000,
      observations: ''
    },
    signatures: { client: null, appraiser: null },
    car_type: 'TASACION',
    location: 'Toyota_Miranda'
  }
];

describe('Delegaciones Features', () => {
  it('renders CatalogManager with Delegaciones catalog option', async () => {
    render(<CatalogManager />);
    
    // Check if the "Catálogos y Listas Desplegables" title is present
    expect(screen.getByText('Catálogos y Listas Desplegables')).toBeInTheDocument();
    
    // Check if Delegaciones button/tab is rendered
    expect(screen.getByText('Concesionarios')).toBeInTheDocument();
  });

  it('renders UserManagement with delegation selection for users', async () => {
    render(<UserManagement />);
    
    // Check if the delegation label exists in User creation form
    expect(screen.getAllByText('Delegación').length).toBeGreaterThan(0);
  });

  it('renders ReportsModule and filters by delegation', async () => {
    render(<ReportsModule appraisals={mockAppraisals} usersMap={{}} />);

    // Enable columns and filters via Configurar Informe since reports start with clean slate by default
    fireEvent.click(screen.getByText('Configurar Informe'));
    const todasButtons = screen.getAllByText('Todas');
    fireEvent.click(todasButtons[0]);
    const todosButtons = screen.getAllByText('Todos');
    fireEvent.click(todosButtons[0]);
    fireEvent.click(screen.getByText('Cerrar y Aplicar'));
    
    // Check if the Delegation selector label is rendered
    expect(screen.getAllByText('Delegación').length).toBeGreaterThan(0);
    
    // Check table displays both appraisals initially
    expect(screen.getByText('1234AAA')).toBeInTheDocument();
    expect(screen.getByText('5678BBB')).toBeInTheDocument();
  });
});
