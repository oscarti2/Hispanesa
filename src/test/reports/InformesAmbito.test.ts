import { describe, it, expect, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ db: {}, auth: {}, handleFirestoreError: vi.fn(), OperationType: {} }));

import { isTasacionRecord, isStockRecord, isCompraRecord, isRentingRecord } from '../../lib/vehicleTabs';
import { coincideSeleccion, SIN_VALOR } from '../../components/ReportsModule';

describe('Ámbito del informe: misma definición que las pestañas', () => {
  it('Tasaciones: incluye las tasaciones compradas y deja fuera Ayvens y renting', () => {
    expect(isTasacionRecord({ car_type: 'TASACION', status: 'pendiente_tasar' })).toBe(true);
    expect(isTasacionRecord({ car_type: 'COMPRA', from_tasacion: true, status: 'comprado' })).toBe(true);
    expect(isTasacionRecord({ car_type: 'COMPRA', origin_tab: 'compras' })).toBe(false);
    expect(isTasacionRecord({ car_type: 'ALD', appraiser_id: 'x' })).toBe(false);
    expect(isTasacionRecord({ car_type: 'RENTING', photos: [{ url: 'a' }] })).toBe(false);
    expect(isTasacionRecord({ source: 'renting_gmail', photos: [{ url: 'a' }] })).toBe(false);
  });

  it('una tasación comprada sin vender está a la vez en Tasaciones, Compras y Stock', () => {
    const coche = { car_type: 'TASACION', bought: true, status: 'comprado' };
    expect([isTasacionRecord(coche), isCompraRecord(coche), isStockRecord(coche), isRentingRecord(coche)]).toEqual([true, true, true, false]);
  });
});

describe('Opción "(Sin valor)" en los filtros', () => {
  it('encuentra los coches sin el dato', () => {
    expect(coincideSeleccion([''], [SIN_VALOR])).toBe(true);
    expect(coincideSeleccion([], [SIN_VALOR])).toBe(true);
    expect(coincideSeleccion(['AUTOBAFER'], [SIN_VALOR])).toBe(false);
  });

  it('se combina con valores normales', () => {
    expect(coincideSeleccion(['MOTORBAFER'], ['MOTORBAFER', SIN_VALOR])).toBe(true);
    expect(coincideSeleccion([''], ['MOTORBAFER', SIN_VALOR])).toBe(true);
    expect(coincideSeleccion(['AUTOBAFER'], ['MOTORBAFER', SIN_VALOR])).toBe(false);
    expect(coincideSeleccion(['TOYOTA BURGOS', 'AYVENS'], ['AYVENS'])).toBe(true);
  });
});
