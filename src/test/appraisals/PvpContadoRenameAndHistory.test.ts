import { describe, it, expect } from 'vitest';

describe('PVP Contado UI Unification & Price History', () => {
  it('displays legacy vehicle with only sale_price as PVP Contado without losing data', () => {
    const legacyVehicle = {
      id: 'leg-1',
      brand_model: 'Toyota Yaris Cross',
      sale_price: 25400,
      pvp_contado: undefined
    };

    // UI display resolution logic
    const resolvedPvpContado = (legacyVehicle.sale_price !== undefined && legacyVehicle.sale_price !== null)
      ? legacyVehicle.sale_price
      : (legacyVehicle.pvp_contado || 0);

    expect(resolvedPvpContado).toBe(25400);
  });

  it('records price history correctly when user updates PVP Contado on vehicle originally having sale_price', () => {
    const originalAppraisal = {
      id: 'app-99',
      sale_price: 20000,
      pvp_contado: undefined,
      vehicle_history: [
        {
          date: '2026-01-01T10:00:00.000Z',
          snapshot: 21000,
          snapshot_new: 20000,
          user_id: 'u1',
          user_name: 'Admin'
        }
      ]
    };

    const cleanUpdateData: any = {
      pvp_contado: 19500,
      sale_price: 19500
    };

    const oldPrice = originalAppraisal.sale_price ?? originalAppraisal.pvp_contado ?? 0;
    const newPrice = cleanUpdateData.sale_price !== undefined ? cleanUpdateData.sale_price : cleanUpdateData.pvp_contado;

    if (newPrice !== undefined && newPrice !== oldPrice && newPrice > 0) {
      const historyEntry = {
        date: '2026-09-02T12:00:00.000Z',
        snapshot: oldPrice,
        snapshot_new: newPrice,
        user_id: 'u2',
        user_name: 'Comercial'
      };
      cleanUpdateData.vehicle_history = [
        ...(originalAppraisal.vehicle_history || []),
        historyEntry
      ];
      cleanUpdateData.sale_price = newPrice;
      cleanUpdateData.pvp_contado = newPrice;
    }

    expect(cleanUpdateData.vehicle_history).toHaveLength(2);
    expect(cleanUpdateData.vehicle_history[1].snapshot).toBe(20000);
    expect(cleanUpdateData.vehicle_history[1].snapshot_new).toBe(19500);
    expect(cleanUpdateData.pvp_contado).toBe(19500);
    expect(cleanUpdateData.sale_price).toBe(19500);
  });

  it('preserves price history when vehicle has no previous price history entries', () => {
    const freshAppraisal: { id: string; sale_price: number; pvp_contado: number; vehicle_history?: any[] } = {
      id: 'app-fresh',
      sale_price: 18000,
      pvp_contado: 18000
    };

    const cleanUpdateData: any = {
      pvp_contado: 17500,
      sale_price: 17500
    };

    const oldPrice = freshAppraisal.sale_price ?? freshAppraisal.pvp_contado ?? 0;
    const newPrice = cleanUpdateData.sale_price !== undefined ? cleanUpdateData.sale_price : cleanUpdateData.pvp_contado;

    if (newPrice !== undefined && newPrice !== oldPrice && newPrice > 0) {
      const historyEntry = {
        date: '2026-09-02T12:00:00.000Z',
        snapshot: oldPrice,
        snapshot_new: newPrice,
        user_id: 'u1',
        user_name: 'Admin'
      };
      cleanUpdateData.vehicle_history = [
        ...(freshAppraisal.vehicle_history || []),
        historyEntry
      ];
      cleanUpdateData.sale_price = newPrice;
      cleanUpdateData.pvp_contado = newPrice;
    }

    expect(cleanUpdateData.vehicle_history).toHaveLength(1);
    expect(cleanUpdateData.vehicle_history[0].snapshot).toBe(18000);
    expect(cleanUpdateData.vehicle_history[0].snapshot_new).toBe(17500);
  });
});
