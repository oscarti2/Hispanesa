import { describe, it, expect } from 'vitest';

describe('Sold Vehicles Portal Visibility & Backfill Logic', () => {
  function isVehiclePortalVisible(data: any): boolean {
    if (!data) return false;
    const status = String(data.status || '').trim().toLowerCase();
    const estadoVenta = String(data.estado_venta || '').trim().toLowerCase();
    if (status === 'vendido' || estadoVenta === 'vendido' || data.vendido === true) {
      return false;
    }
    const portalStatus = String(data.portal_status || data.estado_portales || (data.publish_in_portals ? 'Visible' : '') || '').trim().toLowerCase();
    return portalStatus === 'visible';
  }

  it('isVehiclePortalVisible should return FALSE for sold vehicles even if portal_status was Visible', () => {
    const soldCar1 = {
      plate: '1111AAA',
      status: 'vendido',
      portal_status: 'Visible',
      estado_portales: 'Visible'
    };
    expect(isVehiclePortalVisible(soldCar1)).toBe(false);

    const soldCar2 = {
      plate: '2222BBB',
      status: 'comprado',
      estado_venta: 'Vendido',
      portal_status: 'Visible',
      estado_portales: 'Visible'
    };
    expect(isVehiclePortalVisible(soldCar2)).toBe(false);

    const soldCar3 = {
      plate: '3333CCC',
      vendido: true,
      portal_status: 'Visible'
    };
    expect(isVehiclePortalVisible(soldCar3)).toBe(false);
  });

  it('isVehiclePortalVisible should return TRUE for active non-sold vehicles with portal_status=Visible', () => {
    const activeCar = {
      plate: '4444DDD',
      status: 'comprado',
      estado_venta: 'En venta',
      portal_status: 'Visible'
    };
    expect(isVehiclePortalVisible(activeCar)).toBe(true);

    const hiddenCar = {
      plate: '5555EEE',
      status: 'comprado',
      estado_venta: 'En venta',
      portal_status: 'No Visible'
    };
    expect(isVehiclePortalVisible(hiddenCar)).toBe(false);
  });

  it('Backfill should identify sold vehicles not yet marked as No Visible and update them', () => {
    const mockDb = [
      { id: '1', plate: '1111AAA', status: 'vendido', portal_status: 'Visible', estado_portales: 'Visible', publish_in_portals: true },
      { id: '2', plate: '2222BBB', status: 'comprado', estado_venta: 'Vendido', portal_status: 'Visible', publish_in_portals: true },
      { id: '3', plate: '3333CCC', status: 'vendido', portal_status: 'No Visible', estado_portales: 'No Visible', publish_in_portals: false },
      { id: '4', plate: '4444DDD', status: 'comprado', estado_venta: 'En venta', portal_status: 'Visible', publish_in_portals: true }
    ];

    const updates: Array<{ id: string; payload: any }> = [];

    for (const doc of mockDb) {
      const status = String(doc.status || '').trim().toLowerCase();
      const estadoVenta = String(doc.estado_venta || '').trim().toLowerCase();
      const isSold = status === 'vendido' || estadoVenta === 'vendido' || (doc as any).vendido === true;

      if (!isSold) continue;

      const rawPortalStatus = String(doc.portal_status || '').trim();
      const rawEstadoPortales = String(doc.estado_portales || '').trim();
      const publishInPortals = doc.publish_in_portals;

      if (rawPortalStatus !== 'No Visible' || rawEstadoPortales !== 'No Visible' || publishInPortals === true) {
        updates.push({
          id: doc.id,
          payload: {
            portal_status: 'No Visible',
            estado_portales: 'No Visible',
            publish_in_portals: false
          }
        });
      }
    }

    expect(updates.length).toBe(2);
    expect(updates.map(u => u.id)).toEqual(['1', '2']);
    expect(updates[0].payload).toEqual({
      portal_status: 'No Visible',
      estado_portales: 'No Visible',
      publish_in_portals: false
    });
  });
});
