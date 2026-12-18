import { describe, it, expect } from 'vitest';
import { claveRegistro, mergeAppraisalsWithPending, upsertAppraisalSorted } from '../../lib/appraisalState';

// Un coche comprado a partir de una tasación vive en `vehicles/{id}` con el MISMO id que su
// tasación en `appraisals/{id}`. Las listas no pueden quedarse solo con uno de los dos.
const tasacion = { id: 'stock_6466', _collection: 'appraisals', entity_type: 'tasacion', car_type: 'TASACION', status: 'comprado', plate: '6937MCC', created_at: '2026-09-17T22:27:14.422Z' } as any;
const vehiculo = { id: 'stock_6466', _collection: 'vehicles', entity_type: 'vehiculo', car_type: 'COMPRA', status: 'vendido', vendido: true, plate: '6937MCC', created_at: '2026-09-17T22:27:14.422Z' } as any;
const otro = { id: 'stock_6935', _collection: 'vehicles', entity_type: 'vehiculo', car_type: 'COMPRA', status: 'vendido', plate: '6935MCC', created_at: '2026-09-17T22:27:14.422Z' } as any;

describe('Vehículo y tasación con el mismo id', () => {
  it('la clave distingue la colección', () => {
    expect(claveRegistro(tasacion)).toBe('appraisals:stock_6466');
    expect(claveRegistro(vehiculo)).toBe('vehicles:stock_6466');
    expect(claveRegistro({ id: 'x', car_type: 'COMPRA' } as any)).toBe('vehicles:x');
  });

  it('al cargar la lista (p. ej. para Informes) se conservan los dos: el coche vendido no desaparece', () => {
    // El servidor devuelve primero los vehículos y luego las tasaciones
    const lista = mergeAppraisalsWithPending([vehiculo, otro, tasacion], []);
    expect(lista).toHaveLength(3);
    const vendidos = lista.filter((a: any) => a._collection === 'vehicles' && a.status === 'vendido');
    expect(vendidos.map((a) => a.plate).sort()).toEqual(['6935MCC', '6937MCC']);
  });

  it('un registro pendiente no duplica al que ya está en su colección', () => {
    const lista = mergeAppraisalsWithPending([vehiculo, tasacion], [{ ...vehiculo, km: 1 }]);
    expect(lista).toHaveLength(2);
  });

  it('actualizar el vehículo no pisa su tasación (ni al revés)', () => {
    const lista = upsertAppraisalSorted([tasacion, vehiculo], { ...vehiculo, sale_price: 19990 });
    expect(lista).toHaveLength(2);
    expect(lista.find((a: any) => a._collection === 'vehicles')).toMatchObject({ sale_price: 19990 });
    expect(lista.find((a: any) => a._collection === 'appraisals')).not.toHaveProperty('sale_price');
  });
});
