import { describe, it, expect } from 'vitest';
import {
  esFichaDeStock, matriculaComprobable, variantesMatricula, fichaStockConMismaMatricula, mensajeMatriculaDuplicada, FichaCoche,
} from '../../lib/matriculaUnica';

const compra = (over: Partial<FichaCoche> = {}): FichaCoche => ({
  id: 'c1', plate: '3357NVF', vin: 'JTHB21B10P2000001', brand_model: 'LEXUS ES300H', car_type: 'COMPRA', status: 'comprado', bought: true, ...over,
});

describe('esFichaDeStock', () => {
  it('compras, Ayvens, tasaciones compradas y vendidos cuentan como Stock', () => {
    expect(esFichaDeStock(compra())).toBe(true);
    expect(esFichaDeStock({ car_type: 'ALD' })).toBe(true);
    expect(esFichaDeStock({ car_type: 'TASACION', bought: true })).toBe(true);
    expect(esFichaDeStock({ car_type: 'COMPRA', status: 'vendido' })).toBe(true);
  });

  it('tasaciones sin comprar y renting no cuentan', () => {
    expect(esFichaDeStock({ car_type: 'TASACION', status: 'tasado' })).toBe(false);
    expect(esFichaDeStock({ car_type: 'RENTING', bought: true })).toBe(false);
    expect(esFichaDeStock({ source: 'renting_gmail', status: 'comprado' })).toBe(false);
  });
});

describe('matriculaComprobable y variantes', () => {
  it('ignora vacías, cortas y "sin matrícula"', () => {
    expect(matriculaComprobable('')).toBe(false);
    expect(matriculaComprobable('S/M')).toBe(false);
    expect(matriculaComprobable('N/A')).toBe(false);
    expect(matriculaComprobable('SIN MATRICULA')).toBe(false);
    expect(matriculaComprobable('SIN MATRÍCULA')).toBe(false);
    expect(matriculaComprobable('sin matrícula')).toBe(false);
    expect(matriculaComprobable('3357NVF')).toBe(true);
  });

  it('busca la matrícula con y sin espacio o guion', () => {
    expect(variantesMatricula('3357 nvf')).toEqual(expect.arrayContaining(['3357NVF', '3357 NVF', '3357-NVF']));
  });
});

describe('fichaStockConMismaMatricula', () => {
  const fichas = [
    compra(),
    { id: 't1', plate: '3357NVF', car_type: 'TASACION', status: 'tasado' },   // tasación anterior: no cuenta
    { id: 'r1', plate: '9999ZZZ', car_type: 'RENTING' },
  ];

  it('encuentra otra ficha de Stock con la misma matrícula aunque se escriba distinto', () => {
    expect(fichaStockConMismaMatricula(fichas, '3357 nvf', 'nuevo')?.id).toBe('c1');
  });

  it('no cuenta la propia ficha que se está guardando', () => {
    expect(fichaStockConMismaMatricula(fichas, '3357NVF', 'c1')).toBeNull();
  });

  it('no cuenta tasaciones sin comprar ni renting', () => {
    expect(fichaStockConMismaMatricula([fichas[1], fichas[2]], '3357NVF', 'nuevo')).toBeNull();
    expect(fichaStockConMismaMatricula(fichas, '9999ZZZ', 'nuevo')).toBeNull();
  });

  it('también bloquea si el coche existente está vendido', () => {
    expect(fichaStockConMismaMatricula([compra({ status: 'vendido', estado_venta: 'Vendido' })], '3357NVF', 'nuevo')?.id).toBe('c1');
  });

  it('no comprueba matrículas vacías, "S/M" o "SIN MATRÍCULA"', () => {
    expect(fichaStockConMismaMatricula([compra({ plate: 'S/M' })], 'S/M', 'nuevo')).toBeNull();
    expect(fichaStockConMismaMatricula([compra({ plate: 'SIN MATRÍCULA' })], 'sin matrícula', 'nuevo')).toBeNull();
  });
});

describe('mensajeMatriculaDuplicada', () => {
  it('indica matrícula, bastidor, modelo y estado del coche existente', () => {
    const msg = mensajeMatriculaDuplicada(compra());
    expect(msg).toContain('3357NVF');
    expect(msg).toContain('JTHB21B10P2000001');
    expect(msg).toContain('LEXUS ES300H');
    expect(msg).toContain('en Stock');
    expect(mensajeMatriculaDuplicada(compra({ status: 'vendido', vin: '' }))).toContain('sin bastidor');
    expect(mensajeMatriculaDuplicada(compra({ status: 'vendido' }))).toContain('vendido');
  });
});
