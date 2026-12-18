import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  calculateWarrantyMonths, 
  getWarrantyConfig, 
  saveWarrantyConfig, 
  DEFAULT_WARRANTY_CONFIG,
  WarrantyConfig 
} from '../../services/warrantyService';
import { db } from '../../lib/firebase';
import { getDoc, setDoc } from 'firebase/firestore';

vi.mock('../../lib/firebase', () => ({
  db: {},
  handleFirestoreError: vi.fn(),
  OperationType: { READ: 'read', WRITE: 'write' }
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP')
}));

describe('Warranty Calculation and Configuration', () => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  // Helper to construct a date relative to now in months
  const getDateMonthsAgo = (monthsAgo: number) => {
    const d = new Date(currentYear, currentMonth - monthsAgo, 15);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  describe('calculateWarrantyMonths with default config (Toyota/Lexus)', () => {
    it('returns 24 months for Toyota older than 3 years (> 36 months)', () => {
      // 40 months ago (> 3 years)
      const regDate = getDateMonthsAgo(40);
      const result = calculateWarrantyMonths('Toyota Corolla', regDate);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('toyota');
      expect(result.months).toBe(24);
      expect(result.formulaDescription.toLowerCase()).toContain('24 meses');
    });

    it('returns 24 months for Lexus older than 3 years', () => {
      // 48 months ago (4 years)
      const regDate = getDateMonthsAgo(48);
      const result = calculateWarrantyMonths('LEXUS NX 300h', regDate);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('lexus');
      expect(result.months).toBe(24);
    });

    it('calculates 24 + (36 - elapsed) months for Toyota younger than 3 years', () => {
      // 10 months ago
      const regDate = getDateMonthsAgo(10);
      const result = calculateWarrantyMonths('Toyota Yaris Hybrid', regDate);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('toyota');
      // elapsed ~10 months -> remaining ~26 months -> total 24 + 26 = 50 months
      const expectedMonths = 24 + (36 - 10);
      expect(result.months).toBe(expectedMonths);
      expect(result.formulaDescription.toLowerCase()).toContain('50 meses');
    });

    it('calculates 24 + (36 - elapsed) months for Lexus younger than 3 years', () => {
      // 24 months ago (2 years old)
      const regDate = getDateMonthsAgo(24);
      const result = calculateWarrantyMonths('Lexus UX 250h', regDate);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('lexus');
      // elapsed 24 months -> remaining 12 months -> total 24 + 12 = 36 months
      const expectedMonths = 24 + (36 - 24);
      expect(result.months).toBe(expectedMonths);
      expect(result.formulaDescription.toLowerCase()).toContain('36 meses');
    });

    it('returns 24 months for brand other than Toyota or Lexus regardless of vehicle age', () => {
      // Very young car: 5 months old, but Seat
      const regDateYoung = getDateMonthsAgo(5);
      const resultYoung = calculateWarrantyMonths('Seat Leon', regDateYoung);
      expect(resultYoung.isSpecialBrand).toBe(false);
      expect(resultYoung.months).toBe(24);
      expect(resultYoung.formulaDescription).toContain('24 Meses');

      // Older car: 50 months old BMW
      const regDateOld = getDateMonthsAgo(50);
      const resultOld = calculateWarrantyMonths('BMW Serie 3', regDateOld);
      expect(resultOld.isSpecialBrand).toBe(false);
      expect(resultOld.months).toBe(24);
    });

    it('handles case-insensitivity and substring matching (contains lower)', () => {
      const regDate = getDateMonthsAgo(12); // 1 year old -> 24 + (36 - 12) = 48 months

      // uppercase
      const res1 = calculateWarrantyMonths('TOYOTA CHR', regDate);
      expect(res1.isSpecialBrand).toBe(true);
      expect(res1.months).toBe(48);

      // mixed case
      const res2 = calculateWarrantyMonths('lExUs CT200h', regDate);
      expect(res2.isSpecialBrand).toBe(true);
      expect(res2.months).toBe(48);

      // contained in longer model string
      const res3 = calculateWarrantyMonths('Concesionario Toyota Madrid', regDate);
      expect(res3.isSpecialBrand).toBe(true);
      expect(res3.months).toBe(48);
    });

    it('handles missing or invalid registration date gracefully', () => {
      const res1 = calculateWarrantyMonths('Toyota Yaris', '');
      expect(res1.months).toBe(24);

      const res2 = calculateWarrantyMonths('Lexus NX', undefined);
      expect(res2.months).toBe(24);

      const res3 = calculateWarrantyMonths('Toyota RAV4', 'invalid-date');
      expect(res3.months).toBe(24);
    });

    it('handles missing or empty brand gracefully', () => {
      const res = calculateWarrantyMonths('', getDateMonthsAgo(10));
      expect(res.isSpecialBrand).toBe(false);
      expect(res.months).toBe(24);
    });
  });

  describe('Custom WarrantyConfig (Adding future brands and modifying parameters)', () => {
    const customConfig: WarrantyConfig = {
      specialBrands: ['toyota', 'lexus', 'kia', 'hyundai'],
      specialBaseMonths: 36,
      thresholdYears: 5,
      thresholdMonths: 60,
      defaultMonths: 12
    };

    it('applies custom special brand rules to newly configured brands (e.g. Kia, Hyundai)', () => {
      // 20 months ago (< 5 years / 60 months)
      const regDate = getDateMonthsAgo(20);
      const result = calculateWarrantyMonths('Kia Sportage', regDate, customConfig);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('kia');
      // 36 + (60 - 20) = 36 + 40 = 76 months
      expect(result.months).toBe(76);
    });

    it('applies base months to custom brand if older than threshold (e.g. 6 years old)', () => {
      // 72 months ago (> 60 months)
      const regDate = getDateMonthsAgo(72);
      const result = calculateWarrantyMonths('Hyundai Tucson', regDate, customConfig);

      expect(result.isSpecialBrand).toBe(true);
      expect(result.matchedBrand).toBe('hyundai');
      expect(result.months).toBe(36);
    });

    it('applies custom defaultMonths to non-special brands', () => {
      const regDate = getDateMonthsAgo(10);
      const result = calculateWarrantyMonths('Volkswagen Golf', regDate, customConfig);

      expect(result.isSpecialBrand).toBe(false);
      expect(result.months).toBe(12);
      expect(result.formulaDescription).toContain('12 Meses');
    });
  });

  describe('Firestore Persistence (getWarrantyConfig / saveWarrantyConfig)', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('returns default warranty config if Firestore doc does not exist', async () => {
      (getDoc as any).mockResolvedValueOnce({
        exists: () => false
      });

      const config = await getWarrantyConfig();
      expect(config.specialBrands).toEqual(['toyota', 'lexus']);
      expect(config.specialBaseMonths).toBe(24);
      expect(config.thresholdYears).toBe(3);
      expect(config.defaultMonths).toBe(24);
    });

    it('loads custom warranty config from Firestore doc if it exists', async () => {
      (getDoc as any).mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          specialBrands: ['toyota', 'lexus', 'audi'],
          specialBaseMonths: 24,
          thresholdYears: 3,
          thresholdMonths: 36,
          defaultMonths: 24
        })
      });

      const config = await getWarrantyConfig();
      expect(config.specialBrands).toContain('audi');
      expect(config.specialBrands).toContain('toyota');
      expect(config.specialBrands).toContain('lexus');
    });

    it('saves updated warranty config to Firestore', async () => {
      const newConfig: WarrantyConfig = {
        specialBrands: ['toyota', 'lexus', 'kia'],
        specialBaseMonths: 24,
        thresholdYears: 3,
        thresholdMonths: 36,
        defaultMonths: 24
      };

      await saveWarrantyConfig(newConfig);
      expect(setDoc).toHaveBeenCalledWith(
        undefined, // doc ref
        expect.objectContaining({
          specialBrands: ['toyota', 'lexus', 'kia'],
          specialBaseMonths: 24,
          thresholdYears: 3,
          thresholdMonths: 36,
          defaultMonths: 24
        }),
        { merge: true }
      );
    });
  });
});
