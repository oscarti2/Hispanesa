import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { 
  getVehicleBrand, 
  getVehicleModel, 
  normalizeBrandName, 
  createUniqueNormalizedOptions, 
  valueMatchesSelected,
  includesNormalized
} from '../../utils/vehicleFilters';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';
import InviteUsersModal from '../../components/InviteUsersModal';
import { User, Appraisal } from '../../types';

// Mock dependencies
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { 
    currentUser: { 
      uid: 'vendedor-uid-1', 
      email: 'vendedor@bafer.es', 
      getIdToken: vi.fn().mockResolvedValue('mock-vendedor-token') 
    } 
  },
  handleFirestoreError: vi.fn(),
  OperationType: { GET: 'get', LIST: 'list', WRITE: 'write' }
}));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn().mockResolvedValue([
    { id: 'del-1', name: 'Madrid Norte' },
    { id: 'del-2', name: 'Barcelona Centro' }
  ])
}));

describe('Brand and Model Normalized Filters with Exclusion (Stock and Compras)', () => {
  const testVehicles: Partial<Appraisal>[] = [
    {
      id: 'v1',
      brand_model: 'TOYOTA Corolla 1.8 Hybrid Active Tech',
      car_type: 'ALD',
      status: 'comprado',
      bought: true
    },
    {
      id: 'v2',
      brand_model: 'toyota Yaris Cross 116H Style',
      car_features: { brand: 'Toyota', model: 'Yaris Cross' },
      car_type: 'ALD',
      status: 'comprado',
      bought: true
    },
    {
      id: 'v3',
      brand_model: 'LEXUS NX 300h Luxury 4WD',
      car_features: { brand: 'Lexus', model: 'NX' },
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true
    },
    {
      id: 'v4',
      brand_model: 'BMW Serie 3 320d Touring',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true
    },
    {
      id: 'v5',
      brand_model: 'Volkswagen Golf 2.0 TDI Life',
      car_type: 'ALD',
      status: 'comprado',
      bought: true
    }
  ];

  it('correctly extracts and normalizes vehicle brands and models', () => {
    expect(getVehicleBrand(testVehicles[0])).toBe('TOYOTA');
    expect(normalizeBrandName(getVehicleBrand(testVehicles[0]))).toBe('Toyota');
    expect(getVehicleModel(testVehicles[0])).toBe('Corolla 1.8 Hybrid Active Tech');

    expect(getVehicleBrand(testVehicles[2])).toBe('Lexus');
    expect(getVehicleModel(testVehicles[2])).toBe('NX');

    expect(normalizeBrandName('bmw')).toBe('BMW');
    expect(normalizeBrandName('mg')).toBe('MG');
    expect(normalizeBrandName('mercedes-benz')).toBe('Mercedes-Benz');
  });

  it('generates unique normalized brand options without duplicates from case variations', () => {
    const rawBrands = testVehicles.map(v => getVehicleBrand(v));
    const brandOptions = createUniqueNormalizedOptions(rawBrands, normalizeBrandName);

    const optionValues = brandOptions.map(o => o.value);
    expect(optionValues).toContain('Toyota');
    expect(optionValues).toContain('Lexus');
    expect(optionValues).toContain('BMW');
    expect(optionValues).toContain('Volkswagen');

    // Toyota should only appear ONCE despite "TOYOTA" and "toyota" in the raw list
    const toyotaCount = optionValues.filter(v => v.toLowerCase() === 'toyota').length;
    expect(toyotaCount).toBe(1);
  });

  it('filters stock/compras vehicles by brand WITHOUT exclusion', () => {
    const selectedBrands = ['Toyota'];
    const excludeBrand = false;

    const filtered = testVehicles.filter(v => {
      const b = getVehicleBrand(v);
      const isMatch = valueMatchesSelected(b, selectedBrands) || (v.brand_model ? selectedBrands.some(sel => includesNormalized(v.brand_model, sel)) : false);
      return excludeBrand ? !isMatch : isMatch;
    });

    expect(filtered.map(v => v.id)).toEqual(['v1', 'v2']);
  });

  it('filters stock/compras vehicles by brand WITH exclusion (quitar todos los Toyota)', () => {
    const selectedBrands = ['Toyota'];
    const excludeBrand = true;

    const filtered = testVehicles.filter(v => {
      const b = getVehicleBrand(v);
      const isMatch = valueMatchesSelected(b, selectedBrands) || (v.brand_model ? selectedBrands.some(sel => includesNormalized(v.brand_model, sel)) : false);
      return excludeBrand ? !isMatch : isMatch;
    });

    expect(filtered.map(v => v.id)).toEqual(['v3', 'v4', 'v5']);
    expect(filtered.some(v => v.id === 'v1' || v.id === 'v2')).toBe(false);
  });

  it('filters stock/compras vehicles by model WITH exclusion', () => {
    const selectedModels = ['NX'];
    const excludeModel = true;

    const filtered = testVehicles.filter(v => {
      const m = getVehicleModel(v);
      const isMatch = valueMatchesSelected(m, selectedModels) || (v.brand_model ? selectedModels.some(sel => includesNormalized(v.brand_model, sel)) : false);
      return excludeModel ? !isMatch : isMatch;
    });

    expect(filtered.some(v => v.id === 'v3')).toBe(false);
    expect(filtered.map(v => v.id)).toContain('v1');
    expect(filtered.map(v => v.id)).toContain('v2');
    expect(filtered.map(v => v.id)).toContain('v4');
    expect(filtered.map(v => v.id)).toContain('v5');
  });

  describe('Brand and Model Normalized Filters with Exclusion in Appraisals (Tasaciones)', () => {
    const appraisalList: Partial<Appraisal>[] = [
      {
        id: 'app-1',
        brand_model: 'TOYOTA RAV4 2.5 Hybrid Advance',
        car_features: { brand: 'Toyota', model: 'RAV4' },
        vin: 'VIN12345',
        plate: '1234ABC',
        status: 'tasado',
        client_name: 'Carlos Gomez'
      },
      {
        id: 'app-2',
        brand_model: 'toyota Yaris 1.5 125 Active Tech',
        car_features: { brand: 'Toyota', model: 'Yaris' },
        vin: 'VIN67890',
        plate: '5678DEF',
        status: 'pendiente',
        client_name: 'Ana Lopez'
      },
      {
        id: 'app-3',
        brand_model: 'HYUNDAI Tucson 1.6 TGDI Maxx',
        car_features: { brand: 'Hyundai', model: 'Tucson' },
        vin: 'VIN11223',
        plate: '9012GHI',
        status: 'tasado',
        client_name: 'Pedro Martinez'
      },
      {
        id: 'app-4',
        brand_model: 'Audi A3 Sportback 35 TFSI',
        vin: 'VIN44556',
        plate: '3456JKL',
        status: 'tasado',
        client_name: 'Laura Sanchez'
      }
    ];

    it('generates unique normalized brand options for appraisals', () => {
      const rawBrands = appraisalList.map(a => getVehicleBrand(a)).filter(Boolean);
      const brandOptions = createUniqueNormalizedOptions(rawBrands, normalizeBrandName);

      const brandValues = brandOptions.map(o => o.value);
      expect(brandValues).toContain('Toyota');
      expect(brandValues).toContain('Hyundai');
      expect(brandValues).toContain('Audi');
      // Case variations unified
      expect(brandValues.filter(b => b.toLowerCase() === 'toyota')).toHaveLength(1);
    });

    it('filters appraisals by brand without exclusion', () => {
      const selectedBrands = ['Toyota'];
      const excludeBrand = false;

      const filtered = appraisalList.filter(a => {
        const vBrand = getVehicleBrand(a);
        const isBrandMatch = valueMatchesSelected(vBrand, selectedBrands) || (a.brand_model ? selectedBrands.some(b => includesNormalized(a.brand_model, b)) : false);
        return excludeBrand ? !isBrandMatch : isBrandMatch;
      });

      expect(filtered.map(a => a.id)).toEqual(['app-1', 'app-2']);
    });

    it('filters appraisals by brand WITH exclusion (exclude Toyota from appraisals)', () => {
      const selectedBrands = ['Toyota'];
      const excludeBrand = true;

      const filtered = appraisalList.filter(a => {
        const vBrand = getVehicleBrand(a);
        const isBrandMatch = valueMatchesSelected(vBrand, selectedBrands) || (a.brand_model ? selectedBrands.some(b => includesNormalized(a.brand_model, b)) : false);
        if (excludeBrand ? isBrandMatch : !isBrandMatch) return false;
        return true;
      });

      expect(filtered.map(a => a.id)).toEqual(['app-3', 'app-4']);
      expect(filtered.some(a => a.id === 'app-1' || a.id === 'app-2')).toBe(false);
    });

    it('filters appraisals by model WITH exclusion', () => {
      const selectedModels = ['RAV4'];
      const excludeModel = true;

      const filtered = appraisalList.filter(a => {
        const vModel = getVehicleModel(a);
        const isModelMatch = valueMatchesSelected(vModel, selectedModels) || (a.brand_model ? selectedModels.some(m => includesNormalized(a.brand_model, m)) : false);
        if (excludeModel ? isModelMatch : !isModelMatch) return false;
        return true;
      });

      expect(filtered.some(a => a.id === 'app-1')).toBe(false);
      expect(filtered.map(a => a.id)).toContain('app-2');
      expect(filtered.map(a => a.id)).toContain('app-3');
      expect(filtered.map(a => a.id)).toContain('app-4');
    });

    it('calculates model options dynamically based on selected brand', () => {
      const selectedBrands = ['Toyota'];
      const excludeBrand = false;

      const filteredByBrand = selectedBrands.length > 0
        ? appraisalList.filter(a => {
            const b = getVehicleBrand(a);
            const isMatch = valueMatchesSelected(b, selectedBrands) || (a.brand_model ? selectedBrands.some(sel => includesNormalized(a.brand_model, sel)) : false);
            return excludeBrand ? !isMatch : isMatch;
          })
        : appraisalList;

      const rawModels = filteredByBrand.map(a => getVehicleModel(a)).filter(Boolean);
      const modelOptions = createUniqueNormalizedOptions(rawModels);

      const modelValues = modelOptions.map(o => o.value);
      expect(modelValues).toContain('RAV4');
      expect(modelValues).toContain('Yaris');
      expect(modelValues).not.toContain('Tucson');
      expect(modelValues).not.toContain('A3 Sportback 35 TFSI');
    });
  });
});

describe('Vendedor Permissions & Invite Users Modal in Appraisals View', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('vendedor role has invite_users: true in DEFAULT_ROLE_PERMISSIONS', () => {
    expect(DEFAULT_ROLE_PERMISSIONS['vendedor'].invite_users).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'vendedor', 'invite_users')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'invite_users')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'invitado', 'invite_users')).toBe(false);
  });

  it('renders InviteUsersModal and sends invites with POST /api/users/invite', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        total: 2,
        successful: 2,
        failed: 0,
        results: [
          { email: 'cliente1@concesionario.es', success: true },
          { email: 'cliente2@concesionario.es', success: true }
        ]
      })
    });
    global.fetch = fetchMock;

    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <InviteUsersModal 
        isOpen={true} 
        onClose={onClose} 
        onSuccess={onSuccess} 
      />
    );

    // Verify modal header is rendered
    expect(screen.getByText('Invitar Usuarios')).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/usuario1@ejemplo\.com/i)).toBeInTheDocument();

    // Type emails
    const textarea = screen.getByPlaceholderText(/usuario1@ejemplo\.com/i);
    fireEvent.change(textarea, {
      target: { value: 'cliente1@concesionario.es, cliente2@concesionario.es' }
    });

    // Select delegation
    await waitFor(() => {
      expect(screen.getByText('Madrid Norte')).toBeInTheDocument();
    });
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'Madrid Norte' } });

    // Submit form
    const submitBtn = screen.getByRole('button', { name: /enviar invitaciones/i });
    fireEvent.click(submitBtn);

    // Verify API call was made with expected body and headers
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/users/invite', expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'Authorization': 'Bearer mock-vendedor-token'
        }),
        body: JSON.stringify({
          emails: 'cliente1@concesionario.es, cliente2@concesionario.es',
          delegacion: 'Madrid Norte',
          expiresInDays: 1,
          appUrl: window.location.origin
        })
      }));
    });

    // Verify success feedback
    await waitFor(() => {
      expect(screen.getByText(/Se han procesado correctamente 2 de 2 usuario\(s\) invitado\(s\)/i)).toBeInTheDocument();
      expect(screen.getByText('cliente1@concesionario.es')).toBeInTheDocument();
      expect(screen.getByText('cliente2@concesionario.es')).toBeInTheDocument();
    });

    expect(onSuccess).toHaveBeenCalled();
  });
});
