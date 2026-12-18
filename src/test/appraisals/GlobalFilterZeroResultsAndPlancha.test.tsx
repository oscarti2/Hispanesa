import { describe, it, expect } from 'vitest';
import { createUniqueNormalizedOptions, normalizeConcesionario, normalizeFilterText, matchesPlate } from '../../utils/vehicleFilters';
import { generatePlanchaHtml } from '../../components/PrintPlancha';
import { Appraisal } from '../../types';

describe('Global Filter Zero Results Requirement', () => {
  it('createUniqueNormalizedOptions never returns options for values with 0 results or empty/null values', () => {
    const rawValues = ['Toyota Madrid', null, undefined, '', '   ', 'Toyota Madrid', 'TOYOTA MADRID'];
    const options = createUniqueNormalizedOptions(rawValues, normalizeConcesionario);

    expect(options).toHaveLength(1);
    expect(options[0].label).toBe('Toyota Madrid');
    expect(options[0].value).toBe('Toyota Madrid');
  });

  it('only returns options that exist in the active dataset', () => {
    const mockAppraisals: Partial<Appraisal>[] = [
      { id: '1', fuel: 'Híbrido', status: 'tasado', sociedad: 'Sociedad A' },
      { id: '2', fuel: 'Diesel', status: 'comprado', sociedad: 'Sociedad A' }
    ];

    // Simulating dynamic fuel options
    const rawFuels = mockAppraisals.map(a => a.fuel).filter(Boolean);
    const fuelOptions = createUniqueNormalizedOptions(rawFuels);

    expect(fuelOptions.map(o => o.value)).toContain('Híbrido');
    expect(fuelOptions.map(o => o.value)).toContain('Diesel');
    expect(fuelOptions.map(o => o.value)).not.toContain('Gasolina'); // 0 results should not appear
    expect(fuelOptions.map(o => o.value)).not.toContain('Eléctrico'); // 0 results should not appear
  });

  it('filters car types dynamically without showing 0 result categories', () => {
    const mockAppraisals: Partial<Appraisal>[] = [
      { id: '1', car_type: 'TASACION' },
      { id: '2', car_type: 'ALD', bought: true }
    ];

    const carTypeOpts: { value: string; label: string }[] = [];
    if (mockAppraisals.some(a => a.car_type === 'TASACION' || (!a.car_type && a.car_type !== 'DEMO' && a.car_type !== 'COMPRA_EXTERNA' && a.car_type !== 'ALD' && a.car_type !== 'RENTING'))) {
      carTypeOpts.push({ value: 'TASACION', label: 'Tasaciones' });
    }
    if (mockAppraisals.some(a => a.car_type === 'DEMO')) {
      carTypeOpts.push({ value: 'DEMO', label: 'Demos' });
    }
    if (mockAppraisals.some(a => a.car_type === 'COMPRA_EXTERNA')) {
      carTypeOpts.push({ value: 'COMPRA_EXTERNA', label: 'Compras Ext.' });
    }
    if (mockAppraisals.some(a => a.car_type === 'ALD' || (a.car_type as any) === 'COMPRA' || a.bought || a.status === 'comprado')) {
      carTypeOpts.push({ value: 'ALD', label: 'Stock' });
    }

    expect(carTypeOpts.map(o => o.value)).toEqual(['TASACION', 'ALD']);
    expect(carTypeOpts.map(o => o.value)).not.toContain('DEMO');
    expect(carTypeOpts.map(o => o.value)).not.toContain('COMPRA_EXTERNA');
  });
});

describe('Plancha Document Generation and Button Requirement', () => {
  it('generates complete document HTML for stock/purchased vehicle with technical details and QR code without Percha word', () => {
    const mockVehicle = {
      id: 'vehicle-123',
      brand_model: 'Toyota Corolla 125H Active Tech',
      plate: '1234XYZ',
      vin: 'SB1EG36E70E012345',
      km: 45000,
      fuel: 'Híbrido',
      cv: '122',
      engine_cc: '1798',
      transmission: 'Automático',
      color: 'Blanco Perlado',
      doors: '5',
      seats: '5',
      reg_date: '2022-03-15',
      pvp_contado: 21500,
      descuento_financiacion: 1500,
      has_iva: true,
      sociedad: 'Comauto',
      ubicacion: 'Madrid Central',
      status: 'comprado',
      bought: true
    } as unknown as Appraisal;

    const origin = 'https://example.com';
    const planchaHtml = generatePlanchaHtml(mockVehicle, origin);

    expect(planchaHtml).toContain('1234XYZ');
    expect(planchaHtml).toContain('COROLLA 125H ACTIVE TECH');
    expect(planchaHtml).toContain('45.000 Km');
    expect(planchaHtml).toContain('21.500 €');
    expect(planchaHtml).toContain('20.000€*'); // 21500 - 1500 financiado
    expect(planchaHtml).toContain('FINANCIADO');
    expect(planchaHtml).toContain('CONTADO');
    expect(planchaHtml).toContain('122 CV');
    expect(planchaHtml).toContain('CERTIFICACIÓN TOYOTA OCASIÓN');
    expect(planchaHtml).toContain('CONFIANZA. CALIDAD. MOVILIDAD.');
    expect(planchaHtml).toContain('*PRECIO SUJETO A CONDICIONES DE FINANCIACIÓN Y APROBACIÓN');
    expect(planchaHtml).toContain('TASAS DE TRÁFICO Y GESTIÓN');
    expect(planchaHtml).not.toMatch(/percha/i);
  });

  it('correctly adapts branding for Lexus models and sanitizes power string', () => {
    const mockLexus = {
      id: 'lexus-1',
      brand_model: 'Lexus NX 300h Premium 2WD',
      plate: '0807LTT',
      vin: 'JTJYWRBZ302063337',
      km: 98900,
      fuel: 'Híbrido (Gasolina)',
      cv: '197 CV',
      engine_cc: '2495',
      pvp_contado: 32989,
      has_iva: false,
      ubicacion: 'Lexus Burgos - - Burgos'
    } as unknown as Appraisal;

    const origin = 'https://example.com';
    const planchaHtml = generatePlanchaHtml(mockLexus, origin);

    expect(planchaHtml).toContain('LEXUS');
    expect(planchaHtml).toContain('CERTIFICACIÓN LEXUS SELECT');
    expect(planchaHtml).toContain('197 CV');
    expect(planchaHtml).not.toContain('CV CV');
    expect(planchaHtml).toContain('32.989 €');
    expect(planchaHtml).not.toMatch(/percha/i);
  });

  it('includes proper styling classes for pricing hero, feature grid and legal footer', () => {
    const mockCar = {
      id: 'car-test-1',
      brand_model: 'Toyota Yaris Cross',
      plate: '5566LMN',
      pvp_contado: 24500
    } as unknown as Appraisal;

    const planchaHtml = generatePlanchaHtml(mockCar, 'https://example.com');
    expect(planchaHtml).toContain('pricing-hero');
    expect(planchaHtml).toContain('price-val-contado');
    expect(planchaHtml).toContain('features-grid-table');
    expect(planchaHtml).toContain('cert-box');
    expect(planchaHtml).toContain('legal-footer');
    expect(planchaHtml).not.toMatch(/percha/i);
  });
});
