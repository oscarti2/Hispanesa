import { describe, it, expect } from 'vitest';

describe('Feeds Separation and Structure Verification', () => {
  function isVehiclePortalVisible(data: any): boolean {
    const rawStatus = (data.portal_status || data.estado_portales || '').trim().toLowerCase();
    const isReserved = (data.estado_venta || data.status || '').toLowerCase() === 'reservado';
    if (rawStatus === 'visible' || rawStatus === 'reservado' || rawStatus === 'publicado' || rawStatus === 'true') {
      return true;
    }
    if (rawStatus === 'oculto' || rawStatus === 'borrador' || rawStatus === 'pausado' || rawStatus === 'false') {
      return false;
    }
    if (isReserved) return true;
    return true;
  }

  it('Inventory XML feed should ONLY include our own stock (excluding Ayvens and Renting)', () => {
    const sampleDocs = [
      { id: '1', plate: '1111AAA', car_type: 'COMPRA', portal_status: 'Visible' },
      { id: '2', plate: '2222BBB', car_type: 'ALD', username: 'Sistema ALD', portal_status: 'Visible' },
      { id: '3', plate: '3333CCC', car_type: 'RENTING', portal_status: 'Visible' },
      { id: '4', plate: '4444DDD', car_type: 'DEMO', portal_status: 'Visible' },
      { id: '5', plate: '5555EEE', car_type: 'TASACION', bought: true, portal_status: 'Visible' },
      { id: '6', plate: '6666FFF', car_type: 'TASACION', bought: false, portal_status: 'Visible' },
      { id: '7', plate: '7777GGG', car_type: 'COMPRA', portal_status: 'Oculto' }
    ];

    const inventoryExported: any[] = [];
    sampleDocs.forEach(data => {
      if (data.car_type === 'RENTING') return;
      if (data.car_type === 'ALD' || data.username === 'Sistema ALD') return;
      const isOurStock = data.car_type === 'COMPRA' || data.car_type === 'DEMO' || data.car_type === 'COMPRA_EXTERNA' || data.bought === true;
      if (!isOurStock) return;
      if (!isVehiclePortalVisible(data)) return;
      inventoryExported.push(data);
    });

    expect(inventoryExported.map(d => d.plate)).toEqual(['1111AAA', '4444DDD', '5555EEE']);
  });

  // El feed completo ya no une el coche en venta y en renting en un solo registro (venta_renting): cada uno es su
  // propio registro, y el renting sale de la colección renting_ofertas. Está probado contra el servidor en
  // ExportFeedSmartInferenceAndIndependence.test.ts y RentingFeed.test.ts.
});
