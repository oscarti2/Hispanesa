import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal } from '../../types';
import { extractToshikoData } from '../../services/geminiService';

// Mock Firebase & Firestore
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'test-user-id', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' }
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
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

// Mock geminiService
vi.mock('../../services/geminiService', () => ({
  compareVehiclePhotos: vi.fn(),
  maquetarPhotoConIA: vi.fn(),
  getMarketValuation: vi.fn(),
  deletePhotoFromGCS: vi.fn(),
  uploadPhotoToGCS: vi.fn(() => Promise.resolve('https://example.com/uploaded.jpg')),
  analyzeImageForDamages: vi.fn(),
  validateVehiclePhoto: vi.fn(),
  classifyPhotos: vi.fn(),
  extractToshikoData: vi.fn(() => Promise.resolve({
    brand: 'Toyota',
    model: 'Corolla',
    plate: '1234ABC',
    vin: 'VIN123456789',
    color: 'Rojo',
    transmission: 'Automático',
    fuel: 'Híbrido',
    cv: '122',
    km: 15000
  }))
}));

const mockBaseAppraisal: Appraisal = {
  id: 'test-appraisal-toshiko',
  client_name: 'Ana García',
  client_phone: '987654321',
  client_email: 'ana@garcia.com',
  vn_delivery_date: '2026-07-20',
  plate: '5678XYZ',
  brand_model: 'Toyota Yaris Hybrid',
  km: 25000,
  fuel: 'Híbrido',
  reg_date: '2023-01-10',
  vin: 'SB123456789ABC',
  trim_level: 'Active Tech',
  has_iva: true,
  tested: false,
  tested_by: '',
  verified: false,
  verified_by: '',
  verified_at: '',
  checklist: {
    mechanical: { engine_oil: true, brakes: true },
    bodywork: { scratches: false },
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
  },
  photos: [
    { id: 1, label: 'Foto Toshiko', url: 'https://example.com/toshiko.jpg', isValid: true }
  ],
  car_type: 'TASACION',
  bought: false,
  status: 'pendiente_tasar',
  valuation_data: {
    reconditioning: 0,
    otherExpenses: 0,
    finalOffer: 15000,
    observations: ''
  },
  signatures: { client: null, appraiser: null }
};

const userAdmin = {
  id: 'usr-admin',
  username: 'admin',
  role: 'admin' as const
};

describe('Toshiko Data Extraction & Stock Layout Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders standard layout elements but shows main CRM details when not isStockVehicle', () => {
    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockBaseAppraisal}
        user={userAdmin}
        onUpdate={() => {}}
      />
    );

    // Standard view has general vehicle details sections
    expect(screen.getByText('Detalles del Vehículo')).toBeDefined();
    // Section specifically named "Datos Principales" is only for stock
    expect(screen.queryByText('Datos Principales')).toBeNull();
  });

  it('renders stock-specific layouts when isStockVehicle is true (car_type === "ALD")', () => {
    const stockAppraisal: Appraisal = {
      ...mockBaseAppraisal,
      car_type: 'ALD'
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={stockAppraisal}
        user={userAdmin}
        onUpdate={() => {}}
      />
    );

    // "Datos Principales" should be displayed
    expect(screen.getByText('Datos Principales')).toBeDefined();
    // Other stock sections should also be rendered
    expect(screen.getByText('Especificaciones Técnicas')).toBeDefined();
    expect(screen.getByText(/Datos de Venta/i)).toBeDefined();
    expect(screen.getByText('Estado y Varios')).toBeDefined();
  });

  it('renders standard appraisal layout for a bought vehicle when context is TASACION', () => {
    const boughtAppraisal: Appraisal = {
      ...mockBaseAppraisal,
      bought: true,
      status: 'comprado'
    };

    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={boughtAppraisal}
        user={userAdmin}
        context="TASACION"
        onUpdate={() => {}}
      />
    );

    // Standard view has general vehicle details sections
    expect(screen.getByText('Detalles del Vehículo')).toBeDefined();
    // Section specifically named "Datos Principales" is only for stock/purchase layout and should be null
    expect(screen.queryByText('Datos Principales')).toBeNull();
  });

  it('renders stock-specific layouts for an appraisal when context is COMPRA', () => {
    render(
      <AppraisalDetailsModal
        onClose={() => {}}
        appraisal={mockBaseAppraisal}
        user={userAdmin}
        context="COMPRA"
        onUpdate={() => {}}
      />
    );

    // "Datos Principales" should be displayed because of context="COMPRA"
    expect(screen.getByText('Datos Principales')).toBeDefined();
  });

  it('verifies extractToshikoData integration is defined and imported', () => {
    expect(extractToshikoData).toBeDefined();
  });
});
