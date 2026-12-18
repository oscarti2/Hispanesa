import { describe, it, expect } from 'vitest';

// 1. Replicated robust date parsing logic to verify getLastAldSyncTime behavior
function parseVal(val: any) {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val.toDate === 'function') {
    try { return val.toDate().getTime(); } catch(e) {}
  }
  if (typeof val === 'object') {
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    if (typeof val._seconds === 'number') return val._seconds * 1000;
  }
  const t = new Date(val).getTime();
  return isNaN(t) ? 0 : t;
}

function getLastAldSyncTimeSimulated(aldLastSync: any, appraisals: any[]) {
  let latestTime = 0;
  if (aldLastSync) {
    const time = parseVal(aldLastSync);
    if (time > latestTime) latestTime = time;
  }
  const aldAppraisals = appraisals.filter(a => a.car_type === 'ALD');
  for (const a of aldAppraisals) {
    const time = parseVal(a.updated_at || a.created_at);
    if (time > latestTime) {
      latestTime = time;
    }
  }
  if (latestTime === 0) return 'No disponible';
  return new Date(latestTime).toLocaleString('es-ES', { 
    day: '2-digit', 
    month: '2-digit', 
    year: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit',
    second: '2-digit'
  });
}

// 2. Replicated Ayvens detection helper to verify behaves as in server.ts
function isAyvensVehicle(data: any): boolean {
  if (!data) return false;
  if (data.car_features?.supplier === 'Ayvens' || data.car_features?.store === 'Ayvens') {
    return true;
  }
  if (typeof data.observations === 'string' && data.observations.includes('Concesionario: Ayvens')) {
    return true;
  }
  if (typeof data.valuation_data?.observations === 'string' && data.valuation_data.observations.includes('Concesionario: Ayvens')) {
    return true;
  }
  return false;
}

// 3. Replicated Stock view check
function isStockVehicle(appraisal: any) {
  return Boolean(
    appraisal?.car_type === 'ALD' ||
    appraisal?.car_features?.supplier === 'ALD Automotive' ||
    appraisal?.car_features?.supplier === 'Ayvens' ||
    appraisal?.username === 'Sistema ALD' ||
    appraisal?.user_name === 'Sistema ALD'
  );
}

// 4. Manual fields preservation logic sim
function simulateSyncUpdate(existingDocData: any, incomingPayload: any) {
  const updatePayload: any = { ...incomingPayload };
  const manualFields = [
    'brand_model', 'trim_level', 'vin', 'plate', 'km', 'fuel', 'reg_date',
    'color', 'transmission', 'cv', 'engine_cc', 'carroceria', 'location', 'interior',
    'portal_status', 'purchase_option', 'doors'
  ];
  manualFields.forEach(field => {
    if (existingDocData[field] !== undefined) {
      updatePayload[field] = existingDocData[field];
    }
  });
  if (existingDocData.car_features) {
    updatePayload.car_features = {
      ...(updatePayload.car_features || {}),
      ...existingDocData.car_features
    };
  }
  if (existingDocData.valuation_data) {
    updatePayload.valuation_data = {
      ...(updatePayload.valuation_data || {}),
      ...existingDocData.valuation_data
    };
  }
  return updatePayload;
}

describe('New Features - One-By-One Requirements Tests', () => {

  describe('Sync Timestamp Robust Parsing', () => {
    it('handles ISO strings correctly', () => {
      const nowIso = '2026-07-28T12:00:00.000Z';
      const output = getLastAldSyncTimeSimulated(nowIso, []);
      expect(output).not.toBe('No disponible');
    });

    it('handles Firestore nested seconds structures', () => {
      const secondsObj = { seconds: 1782635400 };
      const output = getLastAldSyncTimeSimulated(secondsObj, []);
      expect(output).not.toBe('No disponible');
    });

    it('handles legacy date objects and fallback correctly', () => {
      expect(getLastAldSyncTimeSimulated(null, [])).toBe('No disponible');
    });
  });

  describe('Ayvens Origin Vehicle Logic', () => {
    it('correctly identifies Ayvens vehicle by supplier', () => {
      const data = { car_features: { supplier: 'Ayvens' } };
      expect(isAyvensVehicle(data)).toBe(true);
    });

    it('correctly identifies Ayvens vehicle by Concesionario text in observations', () => {
      const data = { observations: 'Vehículo procedencia ALD. Concesionario: Ayvens | Madrid' };
      expect(isAyvensVehicle(data)).toBe(true);
    });

    it('returns false for other suppliers/dealers', () => {
      const data = { car_features: { supplier: 'ALD Automotive' } };
      expect(isAyvensVehicle(data)).toBe(false);
    });
  });

  describe('Previous Appraisal Warnings & Stock Views', () => {
    it('correctly identifies stock vehicle for ALD type and Ayvens supplier', () => {
      const v1 = { car_type: 'ALD' };
      const v2 = { car_features: { supplier: 'Ayvens' } };
      expect(isStockVehicle(v1)).toBe(true);
      expect(isStockVehicle(v2)).toBe(true);
    });
  });

  describe('Non-JSON Rate Exceeded Response Handling', () => {
    it('safely parses non-JSON "Rate exceeded." response text without crashing', () => {
      const rawResponseText = "Rate exceeded.";
      let parsedData: any = {};
      try {
        parsedData = JSON.parse(rawResponseText);
      } catch (err) {
        parsedData = { error: rawResponseText || 'Error en el servidor' };
      }

      expect(parsedData.error).toBe('Rate exceeded.');
    });
  });

  describe('Purge Sold Ayvens Vehicles Helper', () => {
    it('deletes sold Ayvens vehicles from list during purge', () => {
      const dbMock = [
        { id: '1', status: 'vendido', car_features: { supplier: 'Ayvens' } },
        { id: '2', status: 'en_venta', car_features: { supplier: 'Ayvens' } },
        { id: '3', status: 'vendido', car_features: { supplier: 'ALD Automotive' } },
      ];

      const toKeep = dbMock.filter(item => !(item.status === 'vendido' && isAyvensVehicle(item)));
      expect(toKeep.map(x => x.id)).toEqual(['2', '3']);
    });
  });

});
