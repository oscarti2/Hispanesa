import { describe, it, expect } from 'vitest';

// Simulates the array-based multi-select filtering logic we added to App.tsx
function filterVehicles(
  vehicles: any[],
  filters: {
    carType?: string;
    status?: string;
    stores?: string[];
    portalStatuses?: string[];
    purchaseOptions?: string[];
  },
  exclusions: {
    excludeCarType?: boolean;
    excludeStatus?: boolean;
    excludeStore?: boolean;
    excludePortalStatus?: boolean;
    excludePurchaseOption?: boolean;
  }
) {
  return vehicles.filter(a => {
    // Car Type Filter
    if (filters.carType) {
      let isCarTypeMatch = false;
      if (filters.carType === 'DEMO') {
        isCarTypeMatch = a.car_type === 'DEMO';
      } else if (filters.carType === 'COMPRA_EXTERNA') {
        isCarTypeMatch = a.car_type === 'COMPRA_EXTERNA';
      } else if (filters.carType === 'ALD') {
        isCarTypeMatch = a.car_type === 'ALD';
      } else if (filters.carType === 'TASACION') {
        isCarTypeMatch = (a.car_type !== 'DEMO' && a.car_type !== 'COMPRA_EXTERNA' && a.car_type !== 'ALD');
      }
      const matches = exclusions.excludeCarType ? !isCarTypeMatch : isCarTypeMatch;
      if (!matches) return false;
    }

    // Status Filter
    if (filters.status) {
      const isStatusMatch = a.status === filters.status;
      const matches = exclusions.excludeStatus ? !isStatusMatch : isStatusMatch;
      if (!matches) return false;
    }

    // Multi-select Store Filter
    if (filters.stores && filters.stores.length > 0) {
      const isStoreMatch = filters.stores.includes(a.car_features?.store || '');
      const matches = exclusions.excludeStore ? !isStoreMatch : isStoreMatch;
      if (!matches) return false;
    }

    // Multi-select Portal Status Filter
    if (filters.portalStatuses && filters.portalStatuses.length > 0) {
      const statusValue = a.portal_status || 'Pendiente';
      const isPortalMatch = filters.portalStatuses.includes(statusValue);
      const matches = exclusions.excludePortalStatus ? !isPortalMatch : isPortalMatch;
      if (!matches) return false;
    }

    // Multi-select Purchase Option Filter
    if (filters.purchaseOptions && filters.purchaseOptions.length > 0) {
      const optionValue = a.purchase_option || 'compra_propia';
      const isOptionMatch = filters.purchaseOptions.includes(optionValue);
      const matches = exclusions.excludePurchaseOption ? !isOptionMatch : isOptionMatch;
      if (!matches) return false;
    }

    return true;
  });
}

describe('ALD Multi-Select and Exclusion Tests', () => {
  const mockVehicles = [
    { id: '1', car_type: 'ALD', status: 'tasado', portal_status: 'Pendiente', purchase_option: 'compra_propia', car_features: { store: 'Madrid Norte' } },
    { id: '2', car_type: 'ALD', status: 'vendido', portal_status: 'Visible', purchase_option: 'compra_venta', car_features: { store: 'Barcelona Sur' } },
    { id: '3', car_type: 'DEMO', status: 'tasado', portal_status: 'Reservado', purchase_option: 'compra_propia', car_features: { store: 'Madrid Norte' } },
    { id: '4', car_type: 'COMPRA_EXTERNA', status: 'comprado', portal_status: 'Visible', purchase_option: 'compra_propia', car_features: { store: 'Valencia Este' } },
    { id: '5', car_type: 'ALD', status: 'tasado', portal_status: 'Pendiente', purchase_option: 'compra_venta', car_features: { store: 'Bilbao Centro' } },
  ];

  it('filters by status without exclusion', () => {
    const result = filterVehicles(mockVehicles, { status: 'tasado' }, {});
    expect(result).toHaveLength(3);
    expect(result.map(v => v.id)).toContain('1');
    expect(result.map(v => v.id)).toContain('3');
    expect(result.map(v => v.id)).toContain('5');
  });

  it('filters by single store without exclusion', () => {
    const result = filterVehicles(mockVehicles, { stores: ['Madrid Norte'] }, {});
    expect(result).toHaveLength(2);
    expect(result.map(v => v.id)).toContain('1');
    expect(result.map(v => v.id)).toContain('3');
  });

  it('filters by multiple stores (several stores selected)', () => {
    const result = filterVehicles(mockVehicles, { stores: ['Madrid Norte', 'Bilbao Centro'] }, {});
    expect(result).toHaveLength(3);
    expect(result.map(v => v.id)).toContain('1');
    expect(result.map(v => v.id)).toContain('3');
    expect(result.map(v => v.id)).toContain('5');
  });

  it('filters by multiple stores WITH exclusion (all stores except Madrid Norte and Bilbao Centro)', () => {
    const result = filterVehicles(mockVehicles, { stores: ['Madrid Norte', 'Bilbao Centro'] }, { excludeStore: true });
    expect(result).toHaveLength(2);
    expect(result.map(v => v.id)).toContain('2');
    expect(result.map(v => v.id)).toContain('4');
  });

  it('filters by multiple portal statuses WITH exclusion (all statuses except Visible)', () => {
    const result = filterVehicles(mockVehicles, { portalStatuses: ['Visible'] }, { excludePortalStatus: true });
    expect(result).toHaveLength(3);
    expect(result.map(v => v.id)).not.toContain('2');
    expect(result.map(v => v.id)).not.toContain('4');
  });

  it('filters by purchase options WITH exclusion (all except compra_venta)', () => {
    const result = filterVehicles(mockVehicles, { purchaseOptions: ['compra_venta'] }, { excludePurchaseOption: true });
    expect(result).toHaveLength(3);
    expect(result.map(v => v.id)).toContain('1');
    expect(result.map(v => v.id)).toContain('3');
    expect(result.map(v => v.id)).toContain('4');
  });

  describe('Brand and Model parsing fallback tests', () => {
    const extractBrandAndModel = (a: { brand_model: string, car_features?: { brand?: string, model?: string } }) => {
      const brand = a.car_features?.brand || a.brand_model?.split(' ')[0] || '—';
      const model = a.car_features?.model || a.brand_model?.split(' ').slice(1).join(' ') || '—';
      return { brand, model };
    };

    it('extracts brand and model from brand_model string when not in car_features', () => {
      const vehicle = { brand_model: 'Volkswagen Golf Life 2.0 TDI' };
      const parsed = extractBrandAndModel(vehicle);
      expect(parsed.brand).toBe('Volkswagen');
      expect(parsed.model).toBe('Golf Life 2.0 TDI');
    });

    it('uses values from car_features if brand and model are present', () => {
      const vehicle = {
        brand_model: 'Toyota Yaris Style',
        car_features: { brand: 'Toyota', model: 'Yaris' }
      };
      const parsed = extractBrandAndModel(vehicle);
      expect(parsed.brand).toBe('Toyota');
      expect(parsed.model).toBe('Yaris');
    });
  });
});
