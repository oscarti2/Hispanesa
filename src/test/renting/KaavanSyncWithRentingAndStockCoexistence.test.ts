import { describe, it, expect } from 'vitest';

// Replicate server.ts logic for testing
const isAyvensVehicle = (data: any): boolean => {
  if (!data) return false;
  // Renting vehicles are separate from stock and should never be purged as Ayvens stock vehicles
  if (data.car_type === 'RENTING' || data.source === 'renting_gmail') return false;
  if (data.car_type === 'ALD') return true;
  if (data.client_name === 'ALD Automotive' || data.client_name === 'Ayvens') return true;
  if (data.car_features?.supplier === 'Ayvens' || data.car_features?.store === 'Ayvens' || data.car_features?.supplier === 'ALD') {
    return true;
  }
  if (typeof data.observations === 'string' && (data.observations.includes('Concesionario: Ayvens') || data.observations.includes('ALD'))) {
    return true;
  }
  if (typeof data.valuation_data?.observations === 'string' && (data.valuation_data.observations.includes('Concesionario: Ayvens') || data.valuation_data.observations.includes('ALD'))) {
    return true;
  }
  return false;
};

// Simulation of syncAldData matching and processing logic
interface MockDoc {
  id: string;
  data: any;
}

function simulateSyncAldData(
  existingDocs: MockDoc[],
  vehicleList: any[]
) {
  const existingMap = new Map<string, any>();
  const existingAldIdsMap = new Map<string, string>();
  const existingManualStockIdsMap = new Map<string, string>();
  const existingFullDocsMap = new Map<string, any>();

  const deletedDocIds: string[] = [];
  const updatedDocs: { id: string; payload: any }[] = [];
  const addedDocs: { id: string; payload: any }[] = [];

  for (const doc of existingDocs) {
    const data = doc.data;
    if (data.status === 'vendido' && isAyvensVehicle(data)) {
      deletedDocIds.push(doc.id);
      continue;
    }

    const vin = data.vin ? String(data.vin).trim().toUpperCase() : (data.car_features?.vin ? String(data.car_features.vin).trim().toUpperCase() : "");
    const plate = data.plate ? String(data.plate).trim().toUpperCase() : "";
    const car_type = data.car_type || 'TASACION';
    const isRenting = car_type === 'RENTING' || data.source === 'renting_gmail';

    existingFullDocsMap.set(doc.id, data);
    existingMap.set(doc.id, { 
      vin, 
      plate, 
      car_type, 
      purchase_option: data.purchase_option || "", 
      bought: data.bought || false, 
      bought_date: data.bought_date || "",
      isRenting
    });

    if (!isRenting) {
      if (car_type === 'ALD') {
        if (vin && vin !== "N/A" && vin.length >= 5) existingAldIdsMap.set(vin, doc.id);
        if (plate && plate !== "N/A" && plate !== "SIN MATRICULA" && plate.length >= 4) existingAldIdsMap.set(plate, doc.id);
      } else {
        if (vin && vin !== "N/A" && vin.length >= 5) existingManualStockIdsMap.set(vin, doc.id);
        if (plate && plate !== "N/A" && plate !== "SIN MATRICULA" && plate.length >= 4) existingManualStockIdsMap.set(plate, doc.id);
      }
    }
  }

  const processedDocIds = new Set<string>();

  for (const v of vehicleList) {
    if (!v) continue;
    const vin = v.vin || v.chassis || "";
    const plate = v.plate || v.registration || "";
    const normVin = vin ? vin.trim().toUpperCase() : "";
    const normPlate = plate ? plate.trim().toUpperCase() : "";

    let matchedDocId: string | null = null;
    if (normVin && existingAldIdsMap.has(normVin)) {
      matchedDocId = existingAldIdsMap.get(normVin)!;
    } else if (normPlate && existingAldIdsMap.has(normPlate)) {
      matchedDocId = existingAldIdsMap.get(normPlate)!;
    } else if (normVin && existingManualStockIdsMap.has(normVin)) {
      matchedDocId = existingManualStockIdsMap.get(normVin)!;
    } else if (normPlate && existingManualStockIdsMap.has(normPlate)) {
      matchedDocId = existingManualStockIdsMap.get(normPlate)!;
    }

    if (matchedDocId) {
      processedDocIds.add(matchedDocId);
      const existingInfo = existingMap.get(matchedDocId);
      if (existingInfo && existingInfo.car_type && existingInfo.car_type !== 'ALD' && !existingInfo.isRenting) {
        if (existingInfo.purchase_option === 'compra_propia') {
          updatedDocs.push({
            id: matchedDocId,
            payload: { status: 'comprado', bought: true }
          });
        }
        continue;
      }

      updatedDocs.push({
        id: matchedDocId,
        payload: {
          brand_model: `${v.make} ${v.model}`,
          km: parseInt(v.km || "0"),
          price: parseFloat(v.price || "0"),
          car_type: 'ALD'
        }
      });
    } else {
      const newDocId = `ald-new-${Math.random().toString(36).substring(2, 8)}`;
      addedDocs.push({
        id: newDocId,
        payload: {
          brand_model: `${v.make} ${v.model}`,
          plate: normPlate,
          vin: normVin,
          km: parseInt(v.km || "0"),
          price: parseFloat(v.price || "0"),
          car_type: 'ALD',
          status: 'comprado',
          bought: true
        }
      });

      if (normVin && normVin.length >= 5) existingAldIdsMap.set(normVin, newDocId);
      if (normPlate && normPlate.length >= 4) existingAldIdsMap.set(normPlate, newDocId);
      existingMap.set(newDocId, { vin: normVin, plate: normPlate, car_type: 'ALD', isRenting: false });
      processedDocIds.add(newDocId);
    }
  }

  // Sold sweep
  for (const [docId, info] of existingMap.entries()) {
    if (info.car_type === 'ALD' && !info.isRenting && !processedDocIds.has(docId)) {
      const fullData = existingFullDocsMap.get(docId);
      if (isAyvensVehicle(fullData)) {
        deletedDocIds.push(docId);
      } else {
        updatedDocs.push({
          id: docId,
          payload: { status: 'vendido' }
        });
      }
    }
  }

  return { addedDocs, updatedDocs, deletedDocIds, processedDocIds };
}

describe('Kaavan / ALD Sync with Renting and Stock Coexistence', () => {
  it('does NOT ignore vehicles from Kaavan feed that already exist in Renting; creates them as Stock (ALD) vehicles', () => {
    const existingDocs: MockDoc[] = [
      {
        id: 'renting-doc-101',
        data: {
          plate: '1234ABC',
          vin: 'VIN1234567890ABCDE',
          car_type: 'RENTING',
          brand_model: 'PEUGEOT 2008',
          status: 'disponible',
          ubicacion: 'M300 Barcelona'
        }
      }
    ];

    const kaavanFeed = [
      {
        plate: '1234ABC',
        vin: 'VIN1234567890ABCDE',
        make: 'Peugeot',
        model: '2008',
        km: '25000',
        price: '16900'
      }
    ];

    const result = simulateSyncAldData(existingDocs, kaavanFeed);

    // 1. Must NOT ignore the vehicle!
    expect(result.addedDocs).toHaveLength(1);
    expect(result.addedDocs[0].payload.car_type).toBe('ALD');
    expect(result.addedDocs[0].payload.plate).toBe('1234ABC');
    expect(result.addedDocs[0].payload.vin).toBe('VIN1234567890ABCDE');

    // 2. The Renting doc must NOT be updated or deleted
    expect(result.updatedDocs).toHaveLength(0);
    expect(result.deletedDocIds).not.toContain('renting-doc-101');
  });

  it('updates the ALD stock vehicle when a car exists in BOTH Renting and Stock, leaving Renting untouched', () => {
    const existingDocs: MockDoc[] = [
      {
        id: 'renting-doc-101',
        data: {
          plate: '1234ABC',
          vin: 'VIN1234567890ABCDE',
          car_type: 'RENTING',
          brand_model: 'PEUGEOT 2008',
          status: 'disponible',
          ubicacion: 'M300 Barcelona'
        }
      },
      {
        id: 'ald-stock-doc-202',
        data: {
          plate: '1234ABC',
          vin: 'VIN1234567890ABCDE',
          car_type: 'ALD',
          brand_model: 'PEUGEOT 2008',
          km: 20000,
          price: 17500,
          status: 'comprado',
          client_name: 'Ayvens'
        }
      }
    ];

    const kaavanFeed = [
      {
        plate: '1234ABC',
        vin: 'VIN1234567890ABCDE',
        make: 'Peugeot',
        model: '2008',
        km: '25000',
        price: '16900'
      }
    ];

    const result = simulateSyncAldData(existingDocs, kaavanFeed);

    // 1. Should NOT create a duplicate
    expect(result.addedDocs).toHaveLength(0);

    // 2. Should update the ALD stock vehicle, NOT the Renting doc
    expect(result.updatedDocs).toHaveLength(1);
    expect(result.updatedDocs[0].id).toBe('ald-stock-doc-202');
    expect(result.updatedDocs[0].payload.km).toBe(25000);
    expect(result.updatedDocs[0].payload.price).toBe(16900);

    // 3. Neither doc should be deleted during sweep
    expect(result.deletedDocIds).not.toContain('renting-doc-101');
    expect(result.deletedDocIds).not.toContain('ald-stock-doc-202');
  });

  it('isAyvensVehicle returns false for RENTING vehicles and renting_gmail source to protect from sold purge', () => {
    expect(isAyvensVehicle({ car_type: 'RENTING', status: 'vendido' })).toBe(false);
    expect(isAyvensVehicle({ car_type: 'RENTING', client_name: 'Ayvens', status: 'vendido' })).toBe(false);
    expect(isAyvensVehicle({ source: 'renting_gmail', status: 'vendido' })).toBe(false);
    expect(isAyvensVehicle({ car_type: 'ALD', client_name: 'Ayvens' })).toBe(true);
    expect(isAyvensVehicle({ car_type: 'ALD' })).toBe(true);
  });

  it('marks manual Compra Propia appraisals as comprado and does not duplicate in ALD stock', () => {
    const existingDocs: MockDoc[] = [
      {
        id: 'manual-compra-303',
        data: {
          plate: '5555XYZ',
          vin: 'VIN5555555555XYZ',
          car_type: 'COMPRA',
          purchase_option: 'compra_propia',
          status: 'tasado',
          brand_model: 'SEAT LEON'
        }
      }
    ];

    const kaavanFeed = [
      {
        plate: '5555XYZ',
        vin: 'VIN5555555555XYZ',
        make: 'Seat',
        model: 'Leon',
        km: '50000',
        price: '12000'
      }
    ];

    const result = simulateSyncAldData(existingDocs, kaavanFeed);

    expect(result.addedDocs).toHaveLength(0);
    expect(result.updatedDocs).toHaveLength(1);
    expect(result.updatedDocs[0].id).toBe('manual-compra-303');
    expect(result.updatedDocs[0].payload.status).toBe('comprado');
    expect(result.updatedDocs[0].payload.bought).toBe(true);
  });
});
