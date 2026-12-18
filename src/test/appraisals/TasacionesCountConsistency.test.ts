import { describe, it, expect } from 'vitest';
import { isTasacionRecord, isStockRecord, isCompraRecord, isRentingRecord } from '../../lib/vehicleTabs';

describe('Tasaciones View Count & Tab Classification Consistency', () => {
  it('only includes TASACION in appraisals pool while excluding COMPRA, ALD and RENTING', () => {
    const sample = [
      { id: '1', car_type: 'TASACION', plate: '1111AAA' },
      { id: '2', car_type: 'TASACION', plate: '2222BBB' },
      { id: '3', car_type: 'COMPRA', plate: '3333CCC' },
      { id: '4', car_type: 'COMPRA', plate: '4444DDD' },
      { id: '5', car_type: 'ALD', plate: '5555EEE' },
      { id: '6', car_type: 'RENTING', plate: '6666FFF' },
      { id: '7', car_type: 'TASACION', source: 'renting_gmail', plate: '7777GGG' },
    ];

    const tasaciones = sample.filter(isTasacionRecord);
    expect(tasaciones.map((x) => x.id)).toEqual(['1', '2']);
    expect(sample.filter(isRentingRecord).map((x) => x.id)).toEqual(['6', '7']);
  });

  it('classifies Stock and Compras consistently excluding sold cars from active Stock', () => {
    const appraisals = [
      { id: '1', car_type: 'ALD', status: 'tasado', bought: false },
      { id: '2', car_type: 'DEMO', status: 'comprado', bought: true },
      { id: '3', car_type: 'COMPRA_EXTERNA', status: 'comprado', bought: true },
      { id: '4', car_type: 'TASACION', status: 'comprado', bought: true },
      { id: '5', car_type: 'TASACION', status: 'pendiente_tasar', bought: false },
      { id: '6', car_type: 'ALD', status: 'vendido', bought: true },
      { id: '7', car_type: 'DEMO', status: 'vendido', bought: true },
    ];

    expect(appraisals.filter(isStockRecord).map((a) => a.id)).toEqual(['1', '2', '3', '4']);
    expect(appraisals.filter(isCompraRecord).map((a) => a.id)).toEqual(['2', '3', '4', '7']);
  });
});
