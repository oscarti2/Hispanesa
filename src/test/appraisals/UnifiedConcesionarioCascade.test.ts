import { describe, it, expect } from 'vitest';
import { 
  normalizeConcesionario, 
  getEffectiveConcesionario, 
  getVehicleConcesionarios, 
  createUniqueNormalizedOptions, 
  multiValueMatchesSelected 
} from '../../utils/vehicleFilters';

describe('Unified Dealership and Location Cascading', () => {
  it('normalizes underscore formats into clean human-readable names', () => {
    expect(normalizeConcesionario('Lexus_Leon')).toBe('Lexus Leon');
    expect(normalizeConcesionario('LEXUS_LEON')).toBe('Lexus Leon');
    expect(normalizeConcesionario('Toyota_Burgos')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('toyota_burgos')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('Toyota_Miranda')).toBe('Toyota Miranda');
  });

  it('resolves dealership in cascade across all fields', () => {
    // 1. Direct concesionario
    expect(getEffectiveConcesionario({ concesionario: 'Lexus_Leon' })).toBe('LEXUS LEON');

    // 2. Ubicacion (e.g. from purchases or stock)
    expect(getEffectiveConcesionario({ ubicacion: 'Lexus_Burgos' })).toBe('LEXUS BURGOS');

    // 3. Location (e.g. compound or simple)
    expect(getEffectiveConcesionario({ location: 'Toyota_Burgos - - Burgos' })).toBe('TOYOTA BURGOS');
    expect(getEffectiveConcesionario({ location: 'Lexus_Valladolid' })).toBe('LEXUS VALLADOLID');

    // 4. car_features.store (from ALD / Renting sync)
    expect(getEffectiveConcesionario({ car_features: { store: 'Leganés' } })).toBe('LEGANÉS');

    // 5. delegacion (from appraisals created by user)
    expect(getEffectiveConcesionario({ delegacion: 'Lexus_Leon' })).toBe('LEXUS LEON');

    // 6. Observations fallback
    expect(getEffectiveConcesionario({ observations: 'Concesionario: Madrid Norte | Ciudad: Madrid' })).toBe('MADRID NORTE');

    // 7. Ayvens fallback
    expect(getEffectiveConcesionario({ car_type: 'ALD' })).toBe('AYVENS');
  });

  it('deduplicates filter options between underscore and space variations', () => {
    const rawList = ['Lexus_Leon', 'Lexus Leon', 'LEXUS_LEON', 'Toyota_Burgos', 'TOYOTA BURGOS'];
    const options = createUniqueNormalizedOptions(rawList, normalizeConcesionario);

    expect(options).toHaveLength(2);
    expect(options[0].label).toBe('Lexus Leon');
    expect(options[1].label).toBe('Toyota Burgos');
  });

  it('matches filtered vehicles regardless of whether data was stored with underscores or spaces', () => {
    const vehicleFromPurchase = { ubicacion: 'Lexus_Leon' };
    const vehicleFromAld = { car_features: { store: 'Ayvens' } };
    const vehicleFromTasacion = { delegacion: 'Toyota_Burgos' };

    const selectedFilter = ['Lexus Leon'];

    expect(multiValueMatchesSelected(getVehicleConcesionarios(vehicleFromPurchase), selectedFilter)).toBe(true);
    expect(multiValueMatchesSelected(getVehicleConcesionarios(vehicleFromAld), ['Ayvens'])).toBe(true);
    expect(multiValueMatchesSelected(getVehicleConcesionarios(vehicleFromTasacion), ['Toyota Burgos'])).toBe(true);
  });

  it('prevents user delegacion from contaminating filter when vehicle has an explicit ubicacion / concesionario (e.g. 5257GMN case)', () => {
    // 5257GMN was registered with creator delegacion 'Toyota_Aranda de Duero' but destination/location 'Lexus_Leon'
    const car5257GMN = {
      plate: '5257GMN',
      ubicacion: 'Lexus_Leon',
      location: 'Lexus_Leon',
      delegacion: 'Toyota_Aranda de Duero',
      car_type: 'COMPRA',
      status: 'comprado'
    };

    expect(getEffectiveConcesionario(car5257GMN)).toBe('LEXUS LEON');
    const dealers = getVehicleConcesionarios(car5257GMN);
    expect(dealers).toEqual(['LEXUS LEON']);
    expect(dealers).not.toContain('Toyota Aranda de Duero');

    // Filtering by 'Toyota Aranda de Duero' MUST NOT match this car
    expect(multiValueMatchesSelected(dealers, ['Toyota Aranda de Duero'])).toBe(false);
    // Filtering by 'Lexus Leon' MUST match this car
    expect(multiValueMatchesSelected(dealers, ['Lexus Leon'])).toBe(true);
  });

  it('excludes campas from concesionario and resolves proper commercial Title Case dealership', () => {
    // 9911LXR case where campa was saved in concesionario
    const carWithCampa = {
      plate: '9911LXR',
      concesionario: 'CAMPA BURGOS',
      ubicacion: 'Campa Burgos',
      sociedad: 'AutoBafer',
      car_features: { brand: 'Toyota', model: 'Yaris Cross' }
    };

    expect(getEffectiveConcesionario(carWithCampa)).toBe('TOYOTA BURGOS');
    expect(getEffectiveConcesionario(carWithCampa)).not.toContain('Campa');

    const lexusWithCampa = {
      plate: '1234LEX',
      concesionario: 'CAMPA BURGOS',
      ubicacion: 'Campa Burgos',
      car_features: { brand: 'Lexus', model: 'NX 350h' }
    };
    expect(getEffectiveConcesionario(lexusWithCampa)).toBe('LEXUS BURGOS');

    const hispanesaCar = {
      plate: '5678HIS',
      concesionario: 'CAMPA BURGOS',
      sociedad: 'Bafer Hispanesa',
      car_features: { brand: 'Ford' }
    };
    expect(getEffectiveConcesionario(hispanesaCar)).toBe('BAFER HISPANESA');
  });

  it('normalizes uppercase and underscore concessionaires to standard Title Case', () => {
    expect(normalizeConcesionario('LEXUS BURGOS')).toBe('Lexus Burgos');
    expect(normalizeConcesionario('Lexus_Burgos')).toBe('Lexus Burgos');
    expect(normalizeConcesionario('TOYOTA BURGOS')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('LEXUS VALLADOLID')).toBe('Lexus Valladolid');
    expect(normalizeConcesionario('LEXUS LEON')).toBe('Lexus Leon');
  });
});
