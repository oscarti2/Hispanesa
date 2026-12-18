import { describe, it, expect } from 'vitest';
import { garantiaParaFeed, normalizarConfigGarantia, DEFAULT_WARRANTY_CONFIG } from '../../lib/garantia';

// Fecha fija para que las pruebas no dependan del día en que se ejecutan
const HOY = new Date(2026, 10, 16); // 16 de noviembre de 2026

describe('Garantía que se publica en los feeds', () => {
  it('un Lexus de más de 3 años lleva 24 meses (caso 9571MDZ, matriculado el 22/02/2023)', () => {
    const lexus = { brand_model: 'LEXUS UX', reg_date: '2023-02-22' };
    expect(garantiaParaFeed(lexus, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('24 meses');
  });

  it('un Toyota de menos de 3 años suma los meses que le faltan: 24 + (36 - meses de antigüedad)', () => {
    // Matriculado en octubre de 2026: 1 mes de antigüedad -> 24 + 35
    expect(garantiaParaFeed({ brand_model: 'Toyota Yaris', reg_date: '2026-10-05' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('59 meses');
    // Matriculado en noviembre de 2024: 24 meses -> 24 + 12
    expect(garantiaParaFeed({ brand_model: 'Toyota Corolla', reg_date: '2024-11-01' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('36 meses');
  });

  it('una marca general lleva los meses por defecto de la configuración', () => {
    const seat = { brand_model: 'SEAT Ibiza', reg_date: '2020-01-01' };
    expect(garantiaParaFeed(seat, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('24 meses');
    expect(garantiaParaFeed(seat, normalizarConfigGarantia({ defaultMonths: 12 }), HOY)).toBe('12 meses');
  });

  it('sin fecha de matriculación, una marca especial lleva los meses base', () => {
    expect(garantiaParaFeed({ brand_model: 'Lexus NX' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('24 meses');
  });

  it('los meses fijados a mano en la ficha mandan sobre el cálculo', () => {
    const base = { brand_model: 'Toyota Aygo X', reg_date: '2015-01-01' };
    expect(garantiaParaFeed({ ...base, garantia_calculada: 36 }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('36 meses');
    expect(garantiaParaFeed({ ...base, meses_garantia: 18 }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('18 meses');
    expect(garantiaParaFeed({ ...base, meses_garantia: '30' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('30 meses');
  });

  it('el texto guardado en el campo garantia se respeta; vacío no cuenta', () => {
    const base = { brand_model: 'Toyota Aygo X', reg_date: '2015-01-01' };
    expect(garantiaParaFeed({ ...base, garantia: 'Garantía Oficial' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('Garantía Oficial');
    expect(garantiaParaFeed({ ...base, garantia: '   ' }, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('24 meses');
  });

  it('lee la marca y la fecha de car_features si no están en la raíz', () => {
    const coche = { car_features: { brand: 'Lexus', registration_date: '2023-02-22' } };
    expect(garantiaParaFeed(coche, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('24 meses');
  });

  it('acepta una fecha de matriculación en formato de Firestore (Timestamp)', () => {
    const coche = { brand_model: 'Toyota Yaris', reg_date: { toDate: () => new Date(2026, 9, 5) } };
    expect(garantiaParaFeed(coche, DEFAULT_WARRANTY_CONFIG, HOY)).toBe('59 meses');
  });

  it('normalizarConfigGarantia completa lo que falte con los valores de fábrica', () => {
    expect(normalizarConfigGarantia(undefined)).toEqual(DEFAULT_WARRANTY_CONFIG);
    expect(normalizarConfigGarantia({ defaultMonths: 12 })).toEqual({ ...DEFAULT_WARRANTY_CONFIG, defaultMonths: 12 });
  });
});
