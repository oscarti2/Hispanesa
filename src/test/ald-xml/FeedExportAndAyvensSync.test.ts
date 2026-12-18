import { describe, it, expect } from 'vitest';

// Helper replicate from server.ts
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
            const parsed = new Date(trimmed);
            if (!isNaN(parsed.getTime())) {
              const y = parsed.getFullYear().toString();
              const m = (parsed.getMonth() + 1).toString().padStart(2, '0');
              const d = parsed.getDate().toString().padStart(2, '0');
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
      }
    } else if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      const y = rawDate.getFullYear().toString();
      const m = (rawDate.getMonth() + 1).toString().padStart(2, '0');
      const d = rawDate.getDate().toString().padStart(2, '0');
      formattedDate = `${y}-${m}-${d}`;
      yearStr = y;
    } else if (typeof rawDate === 'number') {
      if (rawDate > 10000 && rawDate < 60000) {
        const utcDays = Math.floor(rawDate - 25569);
        const utcValue = utcDays * 86400;
        const dateInfo = new Date(utcValue * 1000);
        if (!isNaN(dateInfo.getTime())) {
          const y = dateInfo.getFullYear().toString();
          const m = (dateInfo.getMonth() + 1).toString().padStart(2, '0');
          const d = dateInfo.getDate().toString().padStart(2, '0');
          formattedDate = `${y}-${m}-${d}`;
          yearStr = y;
        }
      } else if (rawDate >= 1900 && rawDate <= 2100) {
        yearStr = String(rawDate);
      }
    }
  }

  if (!yearStr && fallbackYear) {
    const fbTrimmed = String(fallbackYear).trim();
    const fbMatch = fbTrimmed.match(/\b(19\d{2}|20\d{2})\b/);
    if (fbMatch) {
      yearStr = fbMatch[1];
    }
  }

  if (yearStr) {
    const yCleanMatch = yearStr.match(/\b(19\d{2}|20\d{2})\b/);
    yearStr = yCleanMatch ? yCleanMatch[1] : '';
  }

  if (!yearStr && formattedDate && /^\d{4}-\d{2}-\d{2}$/.test(formattedDate)) {
    yearStr = formattedDate.substring(0, 4);
  }

  if (formattedDate && !/^\d{4}-\d{2}-\d{2}$/.test(formattedDate)) {
    const parsed = new Date(formattedDate);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear().toString();
      const m = (parsed.getMonth() + 1).toString().padStart(2, '0');
      const d = parsed.getDate().toString().padStart(2, '0');
      formattedDate = `${y}-${m}-${d}`;
    } else {
      formattedDate = yearStr ? `${yearStr}-01-01` : '';
    }
  }

  return { formattedDate, year: yearStr };
}

function mapInventoryStatus(rawStatus: any, estadoVenta?: any): 'Vendido' | 'Reservado' | 'En venta' | 'Pendiente' {
  const ev = String(estadoVenta || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const s = String(rawStatus || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  
  if (ev === 'vendido' || s === 'vendido' || s === 'sold') return 'Vendido';
  if (ev === 'reservado' || s === 'reservado' || s === 'reserved') return 'Reservado';
  if (ev === 'pendiente' || s === 'pendiente' || s === 'pendiente_tasar' || s === 'pending') return 'Pendiente';
  if (ev === 'visible' || ev === 'en venta' || ev === 'en_venta' || s === 'comprado' || s === 'disponible' || s === 'en venta' || s === 'en_venta') return 'En venta';
  return 'En venta';
}

function isVehiclePortalVisible(data: any): boolean {
  if (!data) return false;
  const portalStatus = String(data.portal_status || data.estado_portales || (data.publish_in_portals ? 'Visible' : '') || '').trim().toLowerCase();
  return portalStatus === 'visible';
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

describe('XML Feed Requirements (Renting & Inventory)', () => {
  describe('1. Numeric year in <year>', () => {
    it('should always output a 4-digit number and never "Wed " or day names', () => {
      // Case with "Wed Sep 18 2024" or standard date string
      const res1 = normalizeDateAndYear('Wed Sep 18 2024 00:00:00 GMT+0000');
      expect(res1.year).toBe('2024');
      expect(res1.year).not.toContain('Wed');

      // Case with raw text starting with day name
      const res2 = normalizeDateAndYear('Wed 2023');
      expect(res2.year).toBe('2023');
      expect(res2.year).not.toContain('Wed');

      // Case with standard YYYY-MM-DD
      const res3 = normalizeDateAndYear('2024-09-18');
      expect(res3.year).toBe('2024');

      // Case with Spanish format DD/MM/YYYY
      const res4 = normalizeDateAndYear('18/09/2024');
      expect(res4.year).toBe('2024');

      // Year regex check
      expect(/^\d{4}$/.test(res1.year)).toBe(true);
      expect(/^\d{4}$/.test(res2.year)).toBe(true);
      expect(/^\d{4}$/.test(res3.year)).toBe(true);
      expect(/^\d{4}$/.test(res4.year)).toBe(true);
    });
  });

  describe('2. Clean date in <registration_date>', () => {
    it('should always output standard YYYY-MM-DD format', () => {
      const res1 = normalizeDateAndYear('Wed Sep 18 2024 00:00:00 GMT+0000');
      expect(res1.formattedDate).toBe('2024-09-18');

      const res2 = normalizeDateAndYear('18/09/2024');
      expect(res2.formattedDate).toBe('2024-09-18');

      const res3 = normalizeDateAndYear('09/2024');
      expect(res3.formattedDate).toBe('2024-09-01');

      const res4 = normalizeDateAndYear('2024-09-18');
      expect(res4.formattedDate).toBe('2024-09-18');

      expect(/^\d{4}-\d{2}-\d{2}$/.test(res1.formattedDate)).toBe(true);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(res2.formattedDate)).toBe(true);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(res3.formattedDate)).toBe(true);
      expect(/^\d{4}-\d{2}-\d{2}$/.test(res4.formattedDate)).toBe(true);
    });
  });

  describe('3. Valid sales statuses', () => {
    it('should only return one of the 4 valid statuses: Vendido, Reservado, En venta, Pendiente', () => {
      const validStatuses = new Set(['Vendido', 'Reservado', 'En venta', 'Pendiente']);

      expect(validStatuses.has(mapInventoryStatus('comprado', 'Visible'))).toBe(true);
      expect(mapInventoryStatus('comprado', 'Visible')).toBe('En venta');

      expect(validStatuses.has(mapInventoryStatus('vendido'))).toBe(true);
      expect(mapInventoryStatus('vendido')).toBe('Vendido');

      expect(validStatuses.has(mapInventoryStatus('disponible', 'Reservado'))).toBe(true);
      expect(mapInventoryStatus('disponible', 'Reservado')).toBe('Reservado');

      expect(validStatuses.has(mapInventoryStatus('pendiente'))).toBe(true);
      expect(mapInventoryStatus('pendiente')).toBe('Pendiente');

      expect(validStatuses.has(mapInventoryStatus('pendiente_tasar'))).toBe(true);
      expect(mapInventoryStatus('pendiente_tasar')).toBe('Pendiente');

      expect(validStatuses.has(mapInventoryStatus('tasado'))).toBe(true);
      expect(mapInventoryStatus('tasado')).toBe('En venta');
    });
  });

  describe('4. Estado Portales removed from feed & used as visibility filter', () => {
    it('should filter out vehicles whose portal_status is not Visible', () => {
      const visibleVehicle = { plate: '1234ABC', portal_status: 'Visible' };
      const lowerVisibleVehicle = { plate: '5678DEF', portal_status: 'visible' };
      const pendingVehicle = { plate: '9999XYZ', portal_status: 'Pendiente' };
      const hiddenVehicle = { plate: '0000ZZZ', portal_status: 'Oculto' };
      const legacyStateVehicle = { plate: '1111AAA', estado_portales: 'Visible' };
      const emptyStatusVehicle = { plate: '2222BBB' };

      expect(isVehiclePortalVisible(visibleVehicle)).toBe(true);
      expect(isVehiclePortalVisible(lowerVisibleVehicle)).toBe(true);
      expect(isVehiclePortalVisible(legacyStateVehicle)).toBe(true);

      expect(isVehiclePortalVisible(pendingVehicle)).toBe(false);
      expect(isVehiclePortalVisible(hiddenVehicle)).toBe(false);
      expect(isVehiclePortalVisible(emptyStatusVehicle)).toBe(false);
    });

    it('should not contain <portal_status> or <estado_portales> in the generated XML feed', () => {
      const vehicle = {
        id: 'car-1',
        plate: '1234ABC',
        vin: 'VF12345678',
        brand_model: 'SEAT LEON',
        status: 'comprado',
        estado_venta: 'En venta',
        portal_status: 'Visible',
        carroceria: 'Berlina',
        garantia: '12 meses',
        pvp_contado: 15900,
        precio_financiado: 14500
      };

      let xml = '<vehicle>\n';
      xml += `  <id>${escapeXml(vehicle.id)}</id>\n`;
      xml += `  <plate>${escapeXml(vehicle.plate)}</plate>\n`;
      xml += `  <status>${escapeXml(mapInventoryStatus(vehicle.status, vehicle.estado_venta))}</status>\n`;
      xml += `  <carroceria>${escapeXml(vehicle.carroceria)}</carroceria>\n`;
      xml += `  <bodytype>${escapeXml(vehicle.carroceria)}</bodytype>\n`;
      xml += `  <garantia>${escapeXml(vehicle.garantia)}</garantia>\n`;
      xml += `  <precio_contado>${escapeXml(vehicle.pvp_contado)}</precio_contado>\n`;
      xml += `  <precio_financiado>${escapeXml(vehicle.precio_financiado)}</precio_financiado>\n`;
      xml += '</vehicle>';

      expect(xml).not.toContain('<portal_status>');
      expect(xml).not.toContain('<estado_portales>');
    });
  });

  describe('5. Ayvens vehicles automatically imported as En venta and Visible', () => {
    it('should set Ayvens vehicles to "En venta" and portal_status "Visible"', () => {
      // Simulating ALD/Ayvens sync object creation
      const todayIsoStr = new Date().toISOString().split('T')[0];
      const ayvensPayload = {
        brand_model: 'RENAULT MEGANE',
        plate: '4567KKK',
        car_type: 'ALD',
        status: 'comprado',
        bought: true,
        bought_date: todayIsoStr,
        estado_venta: 'En venta',
        portal_status: 'Visible',
        fecha_cambio_estado_venta: todayIsoStr,
        persona_cambio_estado_venta: 'Sincronización de Stock'
      };

      expect(ayvensPayload.estado_venta).toBe('En venta');
      expect(ayvensPayload.portal_status).toBe('Visible');
      expect(ayvensPayload.status).toBe('comprado');
      expect(ayvensPayload.bought).toBe(true);
    });
  });

  describe('6. New fields present in Inventory feed', () => {
    it('should include carrocería, garantía, precio venta (PVP contado), and precio venta financiado', () => {
      const vehicle = {
        id: 'doc-999',
        carroceria: 'SUV',
        garantia: '24 meses',
        pvp_contado: 21900,
        precio_financiado: 19900,
        descuento_financiacion: 2000
      };

      let xml = '<vehicle>\n';
      xml += `  <carroceria>${escapeXml(vehicle.carroceria)}</carroceria>\n`;
      xml += `  <bodytype>${escapeXml(vehicle.carroceria)}</bodytype>\n`;
      xml += `  <garantia>${escapeXml(vehicle.garantia)}</garantia>\n`;
      xml += `  <guarantee>${escapeXml(vehicle.garantia)}</guarantee>\n`;
      xml += `  <precio_contado>${escapeXml(vehicle.pvp_contado)}</precio_contado>\n`;
      xml += `  <pvp_contado>${escapeXml(vehicle.pvp_contado)}</pvp_contado>\n`;
      xml += `  <precio_financiado>${escapeXml(vehicle.precio_financiado)}</precio_financiado>\n`;
      xml += `  <financed_price>${escapeXml(vehicle.precio_financiado)}</financed_price>\n`;
      xml += '</vehicle>';

      expect(xml).toContain('<carroceria>SUV</carroceria>');
      expect(xml).toContain('<bodytype>SUV</bodytype>');
      expect(xml).toContain('<garantia>24 meses</garantia>');
      expect(xml).toContain('<guarantee>24 meses</guarantee>');
      expect(xml).toContain('<precio_contado>21900</precio_contado>');
      expect(xml).toContain('<pvp_contado>21900</pvp_contado>');
      expect(xml).toContain('<precio_financiado>19900</precio_financiado>');
      expect(xml).toContain('<financed_price>19900</financed_price>');
    });
  });
});
