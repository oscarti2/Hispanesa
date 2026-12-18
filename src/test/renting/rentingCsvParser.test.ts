// @vitest-environment node
import { describe, it, expect } from 'vitest';

// Redefine parser helpers to verify their exact behavior against various CSV patterns
const findVal = (row: any, keys: string[]): string => {
  // 1. Try exact matches first
  for (const k of Object.keys(row)) {
    const normalizedK = k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    if (keys.some(target => normalizedK === target)) {
      if (row[k] !== undefined && row[k] !== null) return String(row[k]).trim();
    }
  }
  // 2. Try substring matching as a fallback
  for (const k of Object.keys(row)) {
    const normalizedK = k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    if (keys.some(target => normalizedK.includes(target))) {
      if (row[k] !== undefined && row[k] !== null) return String(row[k]).trim();
    }
  }
  return '';
};

const parsePrice = (priceStr: string): number => {
  if (!priceStr) return 0;
  let clean = priceStr.trim().replace(/[€$\s]/g, '');
  if (clean.includes('.') && clean.includes(',')) {
    const dotIndex = clean.indexOf('.');
    const commaIndex = clean.indexOf(',');
    if (dotIndex < commaIndex) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    const parts = clean.split(',');
    if (parts.length === 2 && parts[1].length === 3) {
      clean = clean.replace(/,/g, '');
    } else {
      clean = clean.replace(',', '.');
    }
  } else if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 2 && parts[1].length === 3) {
      clean = clean.replace(/\./g, '');
    }
  }
  return parseFloat(clean) || 0;
};

const parseKm = (kmStr: string): number => {
  if (!kmStr) return 0;
  return Math.round(parsePrice(kmStr));
};

const resolveUrl = (relativeUrl: string, baseUrlStr: string): string => {
  try {
    const parsedBase = new URL(baseUrlStr);
    if (relativeUrl.startsWith('//')) {
      return parsedBase.protocol + relativeUrl;
    }
    if (relativeUrl.startsWith('/')) {
      return parsedBase.origin + relativeUrl;
    }
    if (relativeUrl.startsWith('http://') || relativeUrl.startsWith('https://')) {
      return relativeUrl;
    }
    const pathParts = parsedBase.pathname.split('/');
    pathParts.pop();
    const basePath = pathParts.join('/');
    return parsedBase.origin + basePath + '/' + relativeUrl;
  } catch (e) {
    return relativeUrl;
  }
};

describe('Renting Excel/XML Parser Unit Tests', () => {
  
  describe('parsePrice', () => {
    it('should parse standard thousands separated by comma', () => {
      expect(parsePrice('20,690')).toBe(20690);
      expect(parsePrice('18,600')).toBe(18600);
    });

    it('should parse thousands separated by dot', () => {
      expect(parsePrice('20.690')).toBe(20690);
    });

    it('should parse standard decimals with dot', () => {
      expect(parsePrice('733.11')).toBe(733.11);
    });

    it('should parse standard decimals with comma', () => {
      expect(parsePrice('733,11')).toBe(733.11);
    });

    it('should strip out currency signs and whitespace', () => {
      expect(parsePrice(' 20,690 € ')).toBe(20690);
      expect(parsePrice('$ 57.790,00')).toBe(57790);
    });
  });

  describe('parseKm', () => {
    it('should parse simple integers', () => {
      expect(parseKm('37515')).toBe(37515);
    });

    it('should parse thousands-formatted KM', () => {
      expect(parseKm('37.515')).toBe(37515);
      expect(parseKm('37,515')).toBe(37515);
    });

    it('should round any decimal KM values to integers', () => {
      expect(parseKm('37515,20')).toBe(37515);
    });
  });

  describe('findVal Header Priority Matcher', () => {
    it('should prioritize exact match over partial matches', () => {
      const mockRow = {
        'MATRICULA NUEVA EN STOCK': '0000XXX',
        'MATRICULA': '0076LZD'
      };

      const matchedPlate = findVal(mockRow, ['matricula', 'plate']);
      expect(matchedPlate).toBe('0076LZD');
    });

    it('should fall back to partial matches if exact matches are not available', () => {
      const mockRow = {
        'MATRICULA NUEVA EN STOCK': '0000XXX'
      };

      const matchedPlate = findVal(mockRow, ['matricula', 'plate']);
      expect(matchedPlate).toBe('0000XXX');
    });
  });

  describe('resolveUrl', () => {
    const base = 'https://online.ald-automotive.es/sigweb/2d/fichaperitacion.aspx';

    it('should resolve relative path starting with slash to absolute domain origin', () => {
      expect(resolveUrl('/SIGWeb/fotojato.aspx', base)).toBe('https://online.ald-automotive.es/SIGWeb/fotojato.aspx');
    });

    it('should resolve relative path without slash relative to the directory path', () => {
      expect(resolveUrl('fotojato.aspx', base)).toBe('https://online.ald-automotive.es/sigweb/2d/fotojato.aspx');
    });

    it('should leave absolute URLs untouched', () => {
      expect(resolveUrl('https://online.ayvens.es/photo.jpg', base)).toBe('https://online.ayvens.es/photo.jpg');
    });
  });

  describe('Dynamic Excel Header Detection', () => {
    it('should correctly skip initial blank/title rows and locate the correct header row', () => {
      // Mock raw grid returned from sheet_to_json with { header: 1 }
      const mockRawGrid = [
        [], // empty first row
        ['', 'LISTADO DE VEHICULOS EN STOCK RENTING', ''], // Title/banner row
        [], // another empty row
        ['MATRICULA', 'BASTIDOR', 'MARCA', 'MODELO', 'KM'], // ACTUAL HEADER ROW!
        ['1234ABC', 'VIN123456789', 'Toyota', 'Yaris', '15000'], // Data row 1
        ['5678DEF', 'VIN987654321', 'Lexus', 'UX', '25000'] // Data row 2
      ];

      // Simulate the scanner logic implemented in server.ts
      let headerRowIndex = 0;
      for (let r = 0; r < Math.min(mockRawGrid.length, 15); r++) {
        const rowCells = mockRawGrid[r];
        if (rowCells && Array.isArray(rowCells)) {
          const hasRequiredHeader = rowCells.some(cell => {
            if (cell === undefined || cell === null) return false;
            const norm = String(cell).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            return norm === 'matricula' || norm === 'bastidor' || norm === 'marca' || norm === 'modelo' || norm.includes('matricula') || norm.includes('bastidor');
          });
          if (hasRequiredHeader) {
            headerRowIndex = r;
            break;
          }
        }
      }

      expect(headerRowIndex).toBe(3); // Header row should be found at index 3!

      const headerRow = mockRawGrid[headerRowIndex] || [];
      const headers = headerRow.map((h: any) => String(h).trim());

      const parsedRows: any[] = [];
      for (let r = headerRowIndex + 1; r < mockRawGrid.length; r++) {
        const rowCells = mockRawGrid[r];
        if (!rowCells || rowCells.length === 0 || rowCells.every(v => !v)) continue;
        const rowObj: Record<string, any> = {};
        headers.forEach((h: string, colIdx: number) => {
          if (!h) return;
          const val = rowCells[colIdx] !== undefined ? rowCells[colIdx] : '';
          const normKey = h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
          rowObj[normKey] = val;
          rowObj[h] = val;
        });
        parsedRows.push(rowObj);
      }

      expect(parsedRows.length).toBe(2);
      expect(parsedRows[0]['matricula']).toBe('1234ABC');
      expect(parsedRows[0]['marca']).toBe('Toyota');
      expect(parsedRows[0]['modelo']).toBe('Yaris');
      expect(parsedRows[1]['matricula']).toBe('5678DEF');
      expect(parsedRows[1]['marca']).toBe('Lexus');
      expect(parsedRows[1]['modelo']).toBe('UX');
    });
  });

  describe('Dynamic CSV Header Detection', () => {
    it('should correctly skip initial blank/delimiter rows in CSV and locate correct headers', () => {
      const mockCsvContent = `
;;;;
;; LISTADO DE VEHICULOS EN STOCK ;;;
;;;;
MATRICULA;BASTIDOR;MARCA;MODELO;KM
1234ABC;VIN123456789;Toyota;Yaris;15000
5678DEF;VIN987654321;Lexus;UX;25000
`;

      const lines = mockCsvContent.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
      expect(lines.length).toBe(6);

      const delimiter = ';';
      const parseLine = (line: string): string[] => {
        const result: string[] = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          if (char === '"' || char === "'") {
            inQuotes = !inQuotes;
          } else if (char === delimiter && !inQuotes) {
            result.push(current.trim().replace(/^["']|["']$/g, ''));
            current = '';
          } else {
            current += char;
          }
        }
        result.push(current.trim().replace(/^["']|["']$/g, ''));
        return result;
      };

      const parsedLines = lines.map(line => parseLine(line));

      let headerRowIndex = 0;
      for (let r = 0; r < Math.min(parsedLines.length, 15); r++) {
        const rowCells = parsedLines[r];
        if (rowCells && Array.isArray(rowCells)) {
          const hasRequiredHeader = rowCells.some(cell => {
            if (cell === undefined || cell === null) return false;
            const norm = String(cell).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
            return norm === 'matricula' || norm === 'bastidor' || norm === 'marca' || norm === 'modelo' || norm.includes('matricula') || norm.includes('bastidor');
          });
          if (hasRequiredHeader) {
            headerRowIndex = r;
            break;
          }
        }
      }

      expect(headerRowIndex).toBe(3); // skips empty delimiter lines and "LISTADO" line, matching MATRICULA

      const rawHeaders = parsedLines[headerRowIndex] || [];
      const headers = rawHeaders.map(h => h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim());

      const parsedRows: any[] = [];
      for (let i = headerRowIndex + 1; i < parsedLines.length; i++) {
        const values = parsedLines[i];
        if (values.length === 0 || values.every(v => !v)) continue;
        const rowObj: Record<string, string> = {};
        headers.forEach((h, index) => {
          rowObj[h] = values[index] || '';
        });
        parsedRows.push(rowObj);
      }

      expect(parsedRows.length).toBe(2);
      expect(parsedRows[0]['matricula']).toBe('1234ABC');
      expect(parsedRows[0]['marca']).toBe('Toyota');
      expect(parsedRows[0]['modelo']).toBe('Yaris');
      expect(parsedRows[1]['matricula']).toBe('5678DEF');
      expect(parsedRows[1]['marca']).toBe('Lexus');
      expect(parsedRows[1]['modelo']).toBe('UX');
    });
  });

  describe('Renting Notifications and Photo Classification', () => {
    it('should NOT generate notifications for Renting vehicles', () => {
      const isPendingAppraisal = (a: any) => {
        return a.status === 'pendiente_tasar' || a.status === 'pending' || a.status === 'pendiente' || !a.valuation_data?.finalOffer;
      };

      const shouldNotifyUser = (a: any, user: { id: string; role: string }) => {
        if (a.car_type === 'RENTING') return false;
        if (!isPendingAppraisal(a)) return false;

        if (a.appraiser_id === user.id) {
          return true;
        }

        const isUnassigned = !a.appraiser_id;
        const canPickAppraisal = user.role === 'admin' || user.role === 'tasador';

        if (isUnassigned && canPickAppraisal) {
          return true;
        }

        return false;
      };

      const user = { id: 'user-1', role: 'admin' };
      const rentingAppraisal = {
        id: 'rent-1',
        car_type: 'RENTING',
        status: 'pendiente_tasar',
        valuation_data: {}
      };

      const nonRentingAppraisal = {
        id: 'non-rent-1',
        car_type: 'TASACION',
        status: 'pendiente_tasar',
        valuation_data: {}
      };

      expect(shouldNotifyUser(rentingAppraisal, user)).toBe(false);
      expect(shouldNotifyUser(nonRentingAppraisal, user)).toBe(true);
    });

    it('should correctly classify scraped photos into standard car parts and damage photos', () => {
      const classifyPhoto = (srcStr: string, altStr: string, titleStr: string): { type: 'standard' | 'damage' | 'extra', label?: string } => {
        const combined = `${srcStr} ${altStr} ${titleStr}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

        const damageKeywords = [
          'dano', 'desperfecto', 'rozadura', 'abolladura', 'golpe', 'rayajo', 'aranazo', 
          'damage', 'scratch', 'dent', 'recond', 'siniestro', 'defecto', 'rotura', 'defects', 'peritacion'
        ];
        if (damageKeywords.some(kw => combined.includes(kw))) {
          return { type: 'damage' };
        }

        if (combined.includes('frontal') || combined.includes('frente') || (combined.includes('delantera') && !combined.includes('derecha') && !combined.includes('izquierda') && !combined.includes('llanta') && !combined.includes('rueda'))) {
          return { type: 'standard', label: 'Frontal' };
        }
        if (combined.includes('diagonal delantera derecha') || (combined.includes('diagonal') && combined.includes('delantera') && combined.includes('derecha')) || combined.includes('diag del der')) {
          return { type: 'standard', label: 'Diagonal Delantera Derecha' };
        }
        if (combined.includes('diagonal trasera izquierda') || (combined.includes('diagonal') && combined.includes('trasera') && combined.includes('izquierda')) || combined.includes('diag tras izq')) {
          return { type: 'standard', label: 'Diagonal Trasera Izquierda' };
        }
        if (combined.includes('lateral derecho') || combined.includes('lado derecho') || combined.includes('lat der')) {
          return { type: 'standard', label: 'Lateral Derecho' };
        }
        if (combined.includes('motor') || combined.includes('engine')) {
          return { type: 'standard', label: 'Motor' };
        }

        return { type: 'extra' };
      };

      expect(classifyPhoto('https://img.com/frente.jpg', 'Frente del coche', '')).toEqual({ type: 'standard', label: 'Frontal' });
      expect(classifyPhoto('https://img.com/diag.jpg', 'Diagonal delantera derecha', '')).toEqual({ type: 'standard', label: 'Diagonal Delantera Derecha' });
      
      expect(classifyPhoto('https://img.com/side.jpg', 'Rozadura en aleta delantera', '')).toEqual({ type: 'damage' });
      expect(classifyPhoto('https://img.com/damage-1.jpg', '', 'Golpe trasero')).toEqual({ type: 'damage' });
      expect(classifyPhoto('https://img.com/abolladura.jpg', '', '')).toEqual({ type: 'damage' });

      expect(classifyPhoto('https://img.com/random.png', 'Unclassified view', '')).toEqual({ type: 'extra' });
    });
  });
});
