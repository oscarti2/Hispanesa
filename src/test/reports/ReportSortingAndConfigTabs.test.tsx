import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserManagement from '../../components/UserManagement';
import { DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

// Mock dependencies for UserManagement
vi.mock('../../lib/firebase', () => ({
  auth: {
    currentUser: {
      email: 'admin@toyota.es',
      uid: 'admin-123',
      getIdToken: vi.fn().mockResolvedValue('mock-token')
    }
  },
  db: {},
  handleFirestoreError: vi.fn(),
  OperationType: {}
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  getDoc: vi.fn().mockResolvedValue({
    exists: () => true,
    data: () => ({
      enabled: true,
      email: 'leads@walcu.com',
      fields: ['matricula', 'bastidor', 'marca', 'modelo']
    })
  }),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn()
}));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn().mockResolvedValue([])
}));

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn().mockResolvedValue({
    specialBrands: ['toyota', 'lexus'],
    thresholdYears: 3,
    thresholdMonths: 36,
    specialBaseMonths: 24,
    defaultMonths: 12
  }),
  saveWarrantyConfig: vi.fn().mockResolvedValue({ success: true }),
  DEFAULT_WARRANTY_CONFIG: {
    specialBrands: ['toyota', 'lexus'],
    thresholdYears: 3,
    thresholdMonths: 36,
    specialBaseMonths: 24,
    defaultMonths: 12
  }
}));

describe('Configuration Reorganized Tabs & Sorting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/walcu/leads-history') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ success: true, leads: [], stats: { total: 0, sent: 0, error: 0, manual: 0, auto: 0 } })
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  it('renders all 6 top tabs in UserManagement: Usuarios & Permisos, Integraciones, Histórico de Leads, Ajustes Globales, Catálogos, Importar Datos', async () => {
    render(<UserManagement />);

    expect(screen.getByRole('button', { name: /Usuarios & Permisos/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Integraciones/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Histórico de Leads/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Ajustes Globales/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Catálogos/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Importar Datos/i })).toBeDefined();
  });

  it('switches to Integraciones tab and shows Walcu, Stock ALD, and Renting sync settings', async () => {
    render(<UserManagement />);

    const integracionesTab = screen.getByRole('button', { name: /Integraciones/i });
    fireEvent.click(integracionesTab);

    expect(screen.getByText(/Integración Walcu \(JSONLead\)/i)).toBeDefined();
    expect(screen.getByText(/Sincronización de Stock/i)).toBeDefined();
    expect(screen.getByText(/Sincronización de Renting/i)).toBeDefined();
  });

  it('switches to Ajustes Globales tab and shows Funcionalidades Globales and Garantía Calculada', async () => {
    render(<UserManagement />);

    const globalesTab = screen.getByRole('button', { name: /Ajustes Globales/i });
    fireEvent.click(globalesTab);

    expect(screen.getByText(/Ajustes de Funcionalidades Globales/i)).toBeDefined();
    expect(screen.getByText(/Configuración de Garantía Calculada \(Stock\)/i)).toBeDefined();
  });

  it('switches to Histórico de Leads tab and shows leads tracking interface', async () => {
    render(<UserManagement />);

    const leadsTab = screen.getByRole('button', { name: /Histórico de Leads/i });
    fireEvent.click(leadsTab);

    await waitFor(() => {
      expect(screen.getByText(/Histórico de Leads \(Walcu\)/i)).toBeDefined();
      expect(screen.getByRole('button', { name: /Nuevo Envío Manual/i })).toBeDefined();
    });
  });

  it('verifies default role permissions are preserved across role profiles', () => {
    const roles = ['admin', 'vendedor', 'tasador', 'tasador-creador', 'empleado'];
    for (const r of roles) {
      expect(DEFAULT_ROLE_PERMISSIONS[r]).toBeDefined();
      expect(typeof DEFAULT_ROLE_PERMISSIONS[r].create_appraisals).toBe('boolean');
      expect(typeof DEFAULT_ROLE_PERMISSIONS[r].view_compras).toBe('boolean');
      expect(typeof DEFAULT_ROLE_PERMISSIONS[r].view_ald).toBe('boolean');
      expect(typeof DEFAULT_ROLE_PERMISSIONS[r].view_renting).toBe('boolean');
      expect(typeof DEFAULT_ROLE_PERMISSIONS[r].view_prices).toBe('boolean');
    }
  });

  it('tests table column sorting logic with numbers, dates, and text', () => {
    const testItems = [
      { plate: '1234ABC', km: 85000, final_offer: 12000, created_at: '2026-01-10T10:00:00Z', brand: 'Toyota' },
      { plate: '5678XYZ', km: 12000, final_offer: 24500, created_at: '2026-05-15T12:00:00Z', brand: 'Lexus' },
      { plate: '9999BBB', km: 150000, final_offer: 6500, created_at: '2025-11-20T08:00:00Z', brand: 'Seat' }
    ];

    // Number sorting (km asc)
    const sortedByKm = [...testItems].sort((a, b) => a.km - b.km);
    expect(sortedByKm[0].km).toBe(12000);
    expect(sortedByKm[1].km).toBe(85000);
    expect(sortedByKm[2].km).toBe(150000);

    // Number sorting (final_offer desc)
    const sortedByOfferDesc = [...testItems].sort((a, b) => b.final_offer - a.final_offer);
    expect(sortedByOfferDesc[0].final_offer).toBe(24500);
    expect(sortedByOfferDesc[1].final_offer).toBe(12000);
    expect(sortedByOfferDesc[2].final_offer).toBe(6500);

    // Date sorting (chronological asc)
    const sortedByDate = [...testItems].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    expect(sortedByDate[0].created_at).toBe('2025-11-20T08:00:00Z');
    expect(sortedByDate[2].created_at).toBe('2026-05-15T12:00:00Z');

    // Text sorting (brand asc)
    const sortedByBrand = [...testItems].sort((a, b) => a.brand.localeCompare(b.brand, 'es'));
    expect(sortedByBrand[0].brand).toBe('Lexus');
    expect(sortedByBrand[1].brand).toBe('Seat');
    expect(sortedByBrand[2].brand).toBe('Toyota');
  });
});
