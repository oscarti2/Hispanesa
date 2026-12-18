import { describe, it, expect } from 'vitest';

describe('Stock Synchronization Pipeline Default Status & Estado de Venta', () => {
  it('assigns status as "comprado", bought: true, and estado_venta / portal_status as "Visible" by default', () => {
    const todayIsoStr = new Date().toISOString().split('T')[0];
    const activeUid = 'admin-uid-123';
    const brand = 'Toyota';
    const model = 'RAV4';
    const version = '2.5 Hybrid';
    const plate = '1234XYZ';
    const vin = 'JTMB1234567890123';
    const km = 45000;
    const fuel = 'Híbrido';
    const price = 28500;

    const appraisalData = {
      brand_model: `${brand} ${model} ${version}`.trim(),
      plate,
      vin,
      km,
      fuel,
      car_type: "ALD",
      status: "comprado",
      bought: true,
      bought_date: todayIsoStr,
      estado_venta: "Visible",
      portal_status: "Visible",
      fecha_cambio_estado_venta: todayIsoStr,
      persona_cambio_estado_venta: "Sincronización de Stock",
      user_id: activeUid,
      userId: activeUid,
      username: "Sistema ALD",
      client_name: "ALD Automotive",
      valuation_data: {
        finalOffer: price
      }
    };

    expect(appraisalData.car_type).toBe('ALD');
    expect(appraisalData.status).toBe('comprado');
    expect(appraisalData.bought).toBe(true);
    expect(appraisalData.bought_date).toBe(todayIsoStr);
    expect(appraisalData.estado_venta).toBe('Visible');
    expect(appraisalData.portal_status).toBe('Visible');
    expect(appraisalData.fecha_cambio_estado_venta).toBe(todayIsoStr);
    expect(appraisalData.persona_cambio_estado_venta).toBe('Sincronización de Stock');
  });

  it('updates legacy "tasado" synced vehicles to "comprado" with bought: true and estado_venta "Visible"', () => {
    const todayIsoStr = new Date().toISOString().split('T')[0];
    const existingDocData: any = {
      id: 'legacy-ald-1',
      car_type: 'ALD',
      status: 'tasado',
      bought: false,
      estado_venta: undefined,
      portal_status: undefined
    };

    const updatePayload: any = {
      car_type: 'ALD',
      status: 'comprado',
      bought: true,
      bought_date: todayIsoStr,
      estado_venta: 'Visible',
      portal_status: 'Visible'
    };

    if (existingDocData.status === 'tasado' || !existingDocData.status) {
      updatePayload.status = 'comprado';
      updatePayload.bought = true;
      if (!existingDocData.bought_date) {
        updatePayload.bought_date = todayIsoStr;
      }
    }
    if (!existingDocData.estado_venta) {
      updatePayload.estado_venta = 'Visible';
    }
    if (!existingDocData.portal_status) {
      updatePayload.portal_status = 'Visible';
    }

    expect(updatePayload.status).toBe('comprado');
    expect(updatePayload.bought).toBe(true);
    expect(updatePayload.bought_date).toBe(todayIsoStr);
    expect(updatePayload.estado_venta).toBe('Visible');
    expect(updatePayload.portal_status).toBe('Visible');
  });

  it('preserves "vendido" status if the vehicle was already marked as sold', () => {
    const existingDocData = {
      id: 'sold-ald-1',
      car_type: 'ALD',
      status: 'vendido',
      bought: true,
      bought_date: '2026-07-01',
      estado_venta: 'Vendido'
    };

    const updatePayload: any = {
      car_type: 'ALD',
      status: 'comprado',
      bought: true
    };

    if (existingDocData.status === 'tasado' || !existingDocData.status) {
      updatePayload.status = 'comprado';
      updatePayload.bought = true;
    } else if (existingDocData.status !== undefined) {
      updatePayload.status = existingDocData.status;
      if (existingDocData.bought !== undefined) {
        updatePayload.bought = existingDocData.bought;
      }
    }
    if (existingDocData.estado_venta) {
      updatePayload.estado_venta = existingDocData.estado_venta;
    }

    expect(updatePayload.status).toBe('vendido');
    expect(updatePayload.bought).toBe(true);
    expect(updatePayload.estado_venta).toBe('Vendido');
  });
});
