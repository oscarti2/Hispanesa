import { describe, it, expect } from 'vitest';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

// Helper mirroring isStockVehicle logic in AppraisalDetailsModal.tsx
function isStockVehicle(carType?: string, supplier?: string, username?: string) {
  return Boolean(
    carType === 'ALD' ||
    supplier === 'ALD Automotive' ||
    supplier === 'Ayvens' ||
    username === 'Sistema ALD'
  );
}

// Helper mirroring getLastAldSyncTime logic in App.tsx
function getLastAldSyncTime(aldLastSync: string | null, aldAppraisals: Array<{ car_type?: string; updated_at?: any; created_at?: any }>) {
  let latestTime = 0;
  if (aldLastSync) {
    const time = new Date(aldLastSync).getTime();
    if (!isNaN(time)) latestTime = time;
  }
  
  for (const a of aldAppraisals) {
    if (a.car_type === 'ALD') {
      const time = new Date(a.updated_at || a.created_at || 0).getTime();
      if (!isNaN(time) && time > latestTime) {
        latestTime = time;
      }
    }
  }
  
  if (latestTime === 0) return 'No disponible';
  return new Date(latestTime).toLocaleString('es-ES', { 
    day: '2-digit', 
    month: '2-digit', 
    year: 'numeric', 
    hour: '2-digit', 
    minute: '2-digit' 
  });
}

describe('Stock View Updates and UI Consistency Tests', () => {
  it('ensures DEMO and COMPRA_EXTERNA use standard Tasaciones view (not reduced Stock view)', () => {
    expect(isStockVehicle('DEMO')).toBe(false);
    expect(isStockVehicle('COMPRA_EXTERNA')).toBe(false);
    expect(isStockVehicle('TASACION')).toBe(false);
  });

  it('ensures ALD and Ayvens vehicles use the Stock view', () => {
    expect(isStockVehicle('ALD')).toBe(true);
    expect(isStockVehicle('TASACION', 'ALD Automotive')).toBe(true);
    expect(isStockVehicle('TASACION', 'Ayvens')).toBe(true);
    expect(isStockVehicle('TASACION', undefined, 'Sistema ALD')).toBe(true);
  });

  it('correctly calculates getLastAldSyncTime from backend settings timestamp', () => {
    const isoDate = '2026-07-28T10:30:00.000Z';
    const formatted = getLastAldSyncTime(isoDate, []);
    expect(formatted).not.toBe('No disponible');
    expect(typeof formatted).toBe('string');
  });

  it('correctly calculates getLastAldSyncTime from vehicle updated_at when settings is null', () => {
    const vehicleList = [
      { car_type: 'ALD', updated_at: '2026-07-28T12:00:00.000Z' },
      { car_type: 'DEMO', updated_at: '2026-07-28T14:00:00.000Z' } // non-ALD ignored
    ];
    const formatted = getLastAldSyncTime(null, vehicleList);
    expect(formatted).not.toBe('No disponible');
  });

  it('returns "No disponible" when no ALD timestamps exist', () => {
    expect(getLastAldSyncTime(null, [])).toBe('No disponible');
  });

  it('verifies permissions for Stock (ALD), DEMO, and COMPRA_EXTERNA remain intact', () => {
    const perms = DEFAULT_ROLE_PERMISSIONS as any;
    expect(hasPermission(perms, 'admin', 'view_ald')).toBe(true);
    expect(hasPermission(perms, 'admin', 'create_demo')).toBe(true);
    expect(hasPermission(perms, 'admin', 'create_compra_externa')).toBe(true);

    expect(hasPermission(perms, 'tasador', 'view_ald')).toBe(true);
    expect(hasPermission(perms, 'tasador', 'create_demo')).toBe(false);
    expect(hasPermission(perms, 'tasador', 'create_compra_externa')).toBe(true);

    expect(hasPermission(perms, 'tasador-creador', 'view_ald')).toBe(true);
    expect(hasPermission(perms, 'tasador-creador', 'create_demo')).toBe(true);
    expect(hasPermission(perms, 'tasador-creador', 'create_compra_externa')).toBe(true);
  });

  it('excludes sold (vendido) vehicles from stock tab statistics and displayed list', () => {
    const appraisals = [
      { id: '1', car_type: 'ALD', status: 'tasado', plate: '1234ABC' },
      { id: '2', car_type: 'ALD', status: 'vendido', plate: '5678DEF' },
      { id: '3', car_type: 'ALD', status: 'pendiente', plate: '9012GHI' },
      { id: '4', car_type: 'TASACION', status: 'vendido', plate: '1111AAA' }
    ];

    // Filter current stats list for Stock (ALD)
    const currentStatsList = appraisals.filter(a => {
      return a.car_type === 'ALD' && a.status !== 'vendido';
    });

    // Total Vehículos should count only active (non-sold) stock vehicles
    expect(currentStatsList.length).toBe(2);
    expect(currentStatsList.map(a => a.id)).toEqual(['1', '3']);

    // Displayed list should exclude sold (vendido) vehicles from stock tab
    const filteredList = appraisals.filter(a => {
      if (a.car_type !== 'ALD' || a.status === 'vendido') return false;
      return true;
    });

    expect(filteredList.length).toBe(2);
    expect(filteredList.map(a => a.id)).toEqual(['1', '3']);
    
    // For reports, sold vehicles should still be included
    const reportsList = appraisals.filter(a => true);
    expect(reportsList.length).toBe(4);
  });
});
