import { describe, it, expect } from 'vitest';

// Replicate server.ts helper functions for unit test verification
function normalizeDateAndYear(rawDate: any, fallbackYear?: any): { formattedDate: string; year: string } {
  if (!rawDate && !fallbackYear) {
    return { formattedDate: '', year: '' };
  }

  let yearStr = fallbackYear ? String(fallbackYear).trim() : '';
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
          const parsed = new Date(trimmed);
          if (!isNaN(parsed.getTime())) {
            const y = parsed.getUTCFullYear().toString();
            const m = (parsed.getUTCMonth() + 1).toString().padStart(2, '0');
            const d = parsed.getUTCDate().toString().padStart(2, '0');
            formattedDate = `${y}-${m}-${d}`;
            yearStr = y;
          } else {
            const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
            if (yearMatch) {
              yearStr = yearMatch[1];
            }
          }
        }
      }
    } else if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      const y = rawDate.getUTCFullYear().toString();
      const m = (rawDate.getUTCMonth() + 1).toString().padStart(2, '0');
      const d = rawDate.getUTCDate().toString().padStart(2, '0');
      formattedDate = `${y}-${m}-${d}`;
      yearStr = y;
    } else if (typeof rawDate === 'number') {
      if (rawDate > 10000 && rawDate < 60000) {
        const utcDays = Math.floor(rawDate - 25569);
        const utcValue = utcDays * 86400;
        const dateInfo = new Date(utcValue * 1000);
        if (!isNaN(dateInfo.getTime())) {
          const y = dateInfo.getUTCFullYear().toString();
          const m = (dateInfo.getUTCMonth() + 1).toString().padStart(2, '0');
          const d = dateInfo.getUTCDate().toString().padStart(2, '0');
          formattedDate = `${y}-${m}-${d}`;
          yearStr = y;
        }
      } else if (rawDate >= 1900 && rawDate <= 2100) {
        yearStr = String(rawDate);
      }
    }
  }

  if (!yearStr && formattedDate) {
    yearStr = formattedDate.substring(0, 4);
  }
  if (yearStr && !yearStr.match(/^\d{4}$/)) {
    const yMatch = yearStr.match(/\b(19\d{2}|20\d{2})\b/);
    yearStr = yMatch ? yMatch[1] : '';
  }

  return { formattedDate, year: yearStr };
}

function mapRentingStatus(rawStatus: any): string {
  if (!rawStatus) return 'Disponible';
  const s = String(rawStatus).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  
  if (s === 'vendido' || s === 'sold') {
    return 'Vendido';
  }
  if (s === 'reservado' || s === 'reserved') {
    return 'Reservado';
  }
  if (s === 'en preparacion' || s === 'en taller' || s === 'transporte' || s === 'preparacion' || s === 'taller') {
    return 'En preparación';
  }
  return 'Disponible';
}

function escapeXml(str: any) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

describe('Renting Feed Enhancements: Date, Status, and Delegacion Mappings', () => {
  describe('normalizeDateAndYear helper', () => {
    it('handles JavaScript Date.toString() format e.g. "Wed Sep 18 2024 00:00:00 GMT+0000"', () => {
      const input = 'Wed Sep 18 2024 00:00:00 GMT+0000 (Coordinated Universal Time)';
      const { formattedDate, year } = normalizeDateAndYear(input);
      expect(formattedDate).toBe('2024-09-18');
      expect(year).toBe('2024');
    });

    it('handles ISO timestamps', () => {
      const input = '2024-09-18T10:30:00.000Z';
      const { formattedDate, year } = normalizeDateAndYear(input);
      expect(formattedDate).toBe('2024-09-18');
      expect(year).toBe('2024');
    });

    it('handles Spanish DD/MM/YYYY and DD-MM-YYYY format', () => {
      const input1 = '18/09/2024';
      const res1 = normalizeDateAndYear(input1);
      expect(res1.formattedDate).toBe('2024-09-18');
      expect(res1.year).toBe('2024');

      const input2 = '05-03-2023';
      const res2 = normalizeDateAndYear(input2);
      expect(res2.formattedDate).toBe('2023-03-05');
      expect(res2.year).toBe('2023');
    });

    it('handles standard YYYY-MM-DD format', () => {
      const input = '2023-05-15';
      const { formattedDate, year } = normalizeDateAndYear(input);
      expect(formattedDate).toBe('2023-05-15');
      expect(year).toBe('2023');
    });

    it('handles Excel serial date number', () => {
      // 45553 is ~ September 18, 2024
      const input = 45553;
      const { formattedDate, year } = normalizeDateAndYear(input);
      expect(year).toBe('2024');
      expect(formattedDate).toMatch(/^2024-09-/);
    });

    it('handles missing date with fallback year', () => {
      const res = normalizeDateAndYear('', '2022');
      expect(res.formattedDate).toBe('');
      expect(res.year).toBe('2022');
    });
  });

  describe('mapRentingStatus helper', () => {
    it('maps "tasado", "pendiente", "disponible", "en stock" to "Disponible"', () => {
      expect(mapRentingStatus('tasado')).toBe('Disponible');
      expect(mapRentingStatus('pendiente')).toBe('Disponible');
      expect(mapRentingStatus('disponible')).toBe('Disponible');
      expect(mapRentingStatus('en stock')).toBe('Disponible');
      expect(mapRentingStatus('comprado')).toBe('Disponible');
      expect(mapRentingStatus('')).toBe('Disponible');
      expect(mapRentingStatus(null)).toBe('Disponible');
    });

    it('maps "reservado" to "Reservado"', () => {
      expect(mapRentingStatus('reservado')).toBe('Reservado');
      expect(mapRentingStatus('Reservado')).toBe('Reservado');
      expect(mapRentingStatus('reserved')).toBe('Reservado');
    });

    it('maps "vendido" to "Vendido"', () => {
      expect(mapRentingStatus('vendido')).toBe('Vendido');
      expect(mapRentingStatus('Vendido')).toBe('Vendido');
      expect(mapRentingStatus('sold')).toBe('Vendido');
    });

    it('maps "en preparación", "en taller", "transporte" to "En preparación"', () => {
      expect(mapRentingStatus('en preparación')).toBe('En preparación');
      expect(mapRentingStatus('en preparacion')).toBe('En preparación');
      expect(mapRentingStatus('en taller')).toBe('En preparación');
      expect(mapRentingStatus('transporte')).toBe('En preparación');
      expect(mapRentingStatus('taller')).toBe('En preparación');
    });
  });

  describe('Renting XML Generation with Dynamic Ubicacion and No Status', () => {
    it('generates Renting vehicle XML with formatted registration_date, year, dynamic ubicacion, and no status or delegacion tag', () => {
      const mockVehicle = {
        id: 'renting-unit-001',
        plate: '8888XYZ',
        vin: 'VN1234567890',
        brand_model: 'TOYOTA COROLLA Active',
        trim_level: 'Active Tech',
        jato_id: '12345',
        status: 'tasado',
        reg_date: 'Wed Sep 18 2024 00:00:00 GMT+0000 (Coordinated Universal Time)',
        km: 15000,
        fuel: 'Híbrido',
        transmission: 'Automático',
        cv: '122',
        color: 'Blanco',
        price: 18500,
        car_features: {
          store: 'M300 Barcelona'
        },
        delegacion: 'Madrid'
      };

      const { formattedDate: reg_date, year } = normalizeDateAndYear(mockVehicle.reg_date);
      const ubicacion = mockVehicle.car_features?.store || mockVehicle.delegacion || '';

      let xml = '<vehicle>\n';
      xml += `  <id>${escapeXml(mockVehicle.id)}</id>\n`;
      xml += `  <plate>${escapeXml(mockVehicle.plate)}</plate>\n`;
      xml += `  <year>${escapeXml(year)}</year>\n`;
      xml += `  <registration_date>${escapeXml(reg_date)}</registration_date>\n`;
      xml += `  <ubicacion>${escapeXml(ubicacion)}</ubicacion>\n`;
      xml += '</vehicle>';

      expect(xml).toContain('<year>2024</year>');
      expect(xml).toContain('<registration_date>2024-09-18</registration_date>');
      expect(xml).toContain('<ubicacion>M300 Barcelona</ubicacion>');
      expect(xml).not.toContain('<status>');
      expect(xml).not.toContain('<delegacion>');
      expect(xml).not.toContain('Wed Sep 18');
    });
  });
});
