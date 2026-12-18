import { describe, it, expect, vi } from 'vitest';
import { 
  DEFAULT_TIPOS_IVA, 
  getCatalogItems, 
  addCatalogItem 
} from '../../services/catalogService';

vi.mock('../../lib/firebase', () => ({
  db: {},
  handleFirestoreError: vi.fn(),
  OperationType: { READ: 'read', WRITE: 'write' }
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  query: vi.fn((c) => c),
  orderBy: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({
    empty: false,
    docs: [
      { id: 'rebu', data: () => ({ name: 'REBU', percentage: 0 }) },
      { id: 'iva_general', data: () => ({ name: 'IVA 21%', percentage: 21 }) },
      { id: 'iva_reducido', data: () => ({ name: 'IVA Reducido 10%', percentage: 10 }) }
    ]
  }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined)
}));

describe('Catalog Service - Tipos de IVA', () => {
  it('has DEFAULT_TIPOS_IVA configured with REBU and IVA (21%)', () => {
    expect(DEFAULT_TIPOS_IVA).toBeDefined();
    expect(DEFAULT_TIPOS_IVA.length).toBeGreaterThanOrEqual(2);

    const rebu = DEFAULT_TIPOS_IVA.find(i => i.name === 'REBU');
    expect(rebu).toBeDefined();
    expect(rebu?.percentage).toBe(0);

    const iva = DEFAULT_TIPOS_IVA.find(i => i.name.includes('IVA'));
    expect(iva).toBeDefined();
    expect(iva?.percentage).toBe(21);
  });

  it('retrieves tipos_iva catalog items including percentage', async () => {
    const items = await getCatalogItems('tipos_iva');
    expect(items.length).toBe(3);
    expect(items[0]).toEqual({ id: 'rebu', name: 'REBU', percentage: 0 });
    expect(items[1]).toEqual({ id: 'iva_general', name: 'IVA 21%', percentage: 21 });
    expect(items[2]).toEqual({ id: 'iva_reducido', name: 'IVA Reducido 10%', percentage: 10 });
  });

  it('allows adding catalog item with custom percentage', async () => {
    const newItem = await addCatalogItem('tipos_iva', 'IVA Superreducido 4%', undefined, 4);
    expect(newItem.name).toBe('IVA Superreducido 4%');
    expect(newItem.percentage).toBe(4);
  });
});

describe('IVA Calculation Logic in Purchase Logistics', () => {
  const calculateIva = (basePrice: number, tipoIvaName: string, catalogPercentage?: number) => {
    let pct = 21;
    if (catalogPercentage !== undefined && catalogPercentage !== null) {
      pct = catalogPercentage;
    } else if (tipoIvaName.toLowerCase().includes('rebu')) {
      pct = 0;
    }
    return Math.round((basePrice * (pct / 100)) * 100) / 100;
  };

  it('calculates 0 IVA for REBU (0%)', () => {
    const iva = calculateIva(15000, 'REBU', 0);
    expect(iva).toBe(0);
  });

  it('calculates 21% IVA for standard IVA 21%', () => {
    const iva = calculateIva(10000, 'IVA 21%', 21);
    expect(iva).toBe(2100);
  });

  it('calculates custom percentages correctly (e.g. 10%, 4%)', () => {
    const iva10 = calculateIva(20000, 'IVA Reducido 10%', 10);
    expect(iva10).toBe(2000);

    const iva4 = calculateIva(10000, 'IVA Superreducido 4%', 4);
    expect(iva4).toBe(400);
  });

  it('falls back to 0% if tipoIva includes rebu without explicit percentage', () => {
    const iva = calculateIva(12500, 'Régimen Especial REBU');
    expect(iva).toBe(0);
  });

  it('falls back to 21% if non-rebu without explicit percentage', () => {
    const iva = calculateIva(1000, 'IVA General');
    expect(iva).toBe(210);
  });
});
