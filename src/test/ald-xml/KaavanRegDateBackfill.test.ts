import { describe, it, expect } from 'vitest';

function normalizeDateAndYear(rawDate: any, fallbackYear?: any): { formattedDate: string; year: string } {
  if (!rawDate && !fallbackYear) {
    return { formattedDate: '', year: '' };
  }

  let yearStr = '';
  let formattedDate = '';

  if (rawDate) {
    if (typeof rawDate === 'string') {
      const trimmed = rawDate.trim();
      const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (isoMatch) {
        const y = isoMatch[1];
        const m = isoMatch[2].padStart(2, '0');
        const d = isoMatch[3].padStart(2, '0');
        formattedDate = `${y}-${m}-${d}`;
        yearStr = y;
      } else {
        const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
        if (dmyMatch) {
          const d = dmyMatch[1].padStart(2, '0');
          const m = dmyMatch[2].padStart(2, '0');
          const y = dmyMatch[3];
          formattedDate = `${y}-${m}-${d}`;
          yearStr = y;
        } else {
          const myMatch = trimmed.match(/^(\d{1,2})[-/.](\d{4})/);
          if (myMatch) {
            const m = myMatch[1].padStart(2, '0');
            const y = myMatch[2];
            formattedDate = `${y}-${m}-01`;
            yearStr = y;
          } else {
            const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
            if (yearMatch) {
              yearStr = yearMatch[1];
            }
          }
        }
      }
    }
  }

  if (!yearStr && fallbackYear) {
    yearStr = String(fallbackYear);
  }

  return { formattedDate, year: yearStr };
}

describe('Kaavan Registration Date Backfill and Sync Normalization', () => {
  it('normalizes month and year from Kaavan feed properly', () => {
    const month = 8;
    const year = 2023;
    const rawRegInput = (month && year) ? `${month}/${year}` : '';
    const { formattedDate, year: normYear } = normalizeDateAndYear(rawRegInput, year);

    expect(formattedDate).toBe('2023-08-01');
    expect(normYear).toBe('2023');
  });

  it('normalizes single-digit month and year to ISO YYYY-MM-01 format', () => {
    const result = normalizeDateAndYear('2/2022', 2022);
    expect(result.formattedDate).toBe('2022-02-01');
    expect(result.year).toBe('2022');
  });

  it('normalizes Spanish format DD/MM/YYYY to YYYY-MM-DD', () => {
    const result = normalizeDateAndYear('15/07/2021');
    expect(result.formattedDate).toBe('2021-07-15');
    expect(result.year).toBe('2021');
  });

  it('normalizes ISO string date YYYY-MM-DD', () => {
    const result = normalizeDateAndYear('2024-05-20');
    expect(result.formattedDate).toBe('2024-05-20');
    expect(result.year).toBe('2024');
  });

  it('correctly maps appraisal payload with car_features.registration_date and reg_date', () => {
    const v = {
      vin: 'YARVEEHTMGZ262848',
      numberplate: '2369MJX',
      year: 2023,
      month: 8,
      make: 'TOYOTA',
      model: 'YARIS CROSS'
    };

    const rawRegInput = (v.month && v.year) ? `${v.month}/${v.year}` : (v.year ? String(v.year) : '');
    const { formattedDate: normalizedRegDate, year: normalizedYear } = normalizeDateAndYear(rawRegInput, v.year);

    const updatePayload: any = {
      reg_date: normalizedRegDate,
      year: normalizedYear,
      car_features: {
        registration_date: normalizedRegDate,
        reg_date: normalizedRegDate,
        year: normalizedYear
      }
    };

    expect(updatePayload.reg_date).toBe('2023-08-01');
    expect(updatePayload.year).toBe('2023');
    expect(updatePayload.car_features.registration_date).toBe('2023-08-01');
    expect(updatePayload.car_features.reg_date).toBe('2023-08-01');
    expect(updatePayload.car_features.year).toBe('2023');
  });

  it('merges registration date even when existing document has blank car_features.registration_date', () => {
    const existingDocData = {
      brand_model: 'TOYOTA YARIS CROSS',
      reg_date: '',
      year: '',
      car_features: {
        brand: 'TOYOTA',
        model: 'YARIS CROSS',
        registration_date: undefined,
        reg_date: undefined
      }
    };

    const normalizedRegDate = '2023-08-01';
    const normalizedYear = '2023';

    const updatePayload: any = {
      ...existingDocData,
      car_features: {
        ...existingDocData.car_features
      }
    };

    if (normalizedRegDate) {
      updatePayload.reg_date = normalizedRegDate;
      if (normalizedYear) updatePayload.year = normalizedYear;
      if (updatePayload.car_features) {
        updatePayload.car_features.reg_date = normalizedRegDate;
        updatePayload.car_features.registration_date = normalizedRegDate;
        if (normalizedYear) updatePayload.car_features.year = normalizedYear;
      }
    }

    expect(updatePayload.reg_date).toBe('2023-08-01');
    expect(updatePayload.year).toBe('2023');
    expect(updatePayload.car_features.registration_date).toBe('2023-08-01');
    expect(updatePayload.car_features.reg_date).toBe('2023-08-01');
  });
});
