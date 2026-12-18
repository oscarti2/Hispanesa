import { describe, it, expect } from 'vitest';
import { 
  normalizeFilterText, 
  matchesNormalized, 
  includesNormalized, 
  matchesPlate, 
  createUniqueNormalizedOptions, 
  valueMatchesSelected, 
  multiValueMatchesSelected 
} from '../../utils/vehicleFilters';

describe('Vehicle Filters & Text Normalization', () => {
  it('normalizes uppercase, lowercase, tildes/accents, and extra whitespace correctly', () => {
    expect(normalizeFilterText('  Málaga  ')).toBe('malaga');
    expect(normalizeFilterText('CÓRDOBA')).toBe('cordoba');
    expect(normalizeFilterText('Vehículo Ocasión')).toBe('vehiculo ocasion');
    expect(normalizeFilterText('  SEAT   León  ')).toBe('seat leon');
    expect(normalizeFilterText('CAMIÓN / FURGÓN')).toBe('camion / furgon');
  });

  it('matchesNormalized performs exact matching ignoring case, tildes, and spacing', () => {
    expect(matchesNormalized('Málaga', 'malaga')).toBe(true);
    expect(matchesNormalized('CONCESIONARIO MADRID', '  concesionario   madrid ')).toBe(true);
    expect(matchesNormalized('Híbrido Enchufable', 'Hibrido enchufable')).toBe(true);
    expect(matchesNormalized('BMW', 'Audi')).toBe(false);
  });

  it('includesNormalized performs substring matching ignoring accents and casing', () => {
    expect(includesNormalized('Renault Megane GT Line', 'mégane')).toBe(true);
    expect(includesNormalized('Peugeot 3008 Allure', 'PEUGEOT')).toBe(true);
    expect(includesNormalized('Citroën C3', 'citroen')).toBe(true);
    expect(includesNormalized('Volkswagen Golf', 'Polo')).toBe(false);
  });

  it('matchesPlate matches registration plates regardless of formatting, spaces, hyphens, and casing', () => {
    expect(matchesPlate('1234-BBB', '1234bbb')).toBe(true);
    expect(matchesPlate('1234 BBB', '1234-bbb')).toBe(true);
    expect(matchesPlate('9876 XYZ', '9876xyz')).toBe(true);
    expect(matchesPlate('M-1234-AZ', 'm1234az')).toBe(true);
  });

  it('createUniqueNormalizedOptions creates clean options without empty values and normalizes duplicates', () => {
    const rawValues = [
      'Madrid',
      'madrid',
      '  Madrid  ',
      'MÁLAGA',
      'Málaga',
      'malaga',
      '',
      null,
      undefined,
      'Barcelona'
    ];

    const options = createUniqueNormalizedOptions(rawValues);

    expect(options).toHaveLength(3);
    const labels = options.map(o => o.value);
    expect(labels).toContain('Madrid');
    expect(labels).toContain('Málaga');
    expect(labels).toContain('Barcelona');
  });

  it('valueMatchesSelected checks if a vehicle value matches selected filter values ignoring case and accents', () => {
    expect(valueMatchesSelected('Málaga', ['malaga', 'sevilla'])).toBe(true);
    expect(valueMatchesSelected('GASOLINA', ['Gasolina'])).toBe(true);
    expect(valueMatchesSelected('Vehículo Ocasión', ['Vehiculo Ocasion'])).toBe(true);
    expect(valueMatchesSelected('Madrid', ['Barcelona', 'Valencia'])).toBe(false);
  });

  it('multiValueMatchesSelected matches when vehicle has multiple attributes', () => {
    expect(multiValueMatchesSelected(['Málaga', 'Taller Central'], ['malaga'])).toBe(true);
    expect(multiValueMatchesSelected(['Barcelona'], ['Madrid', 'Sevilla'])).toBe(false);
  });
});
