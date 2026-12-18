import { describe, it, expect } from 'vitest';
import { esCocheAyvens } from '../../utils/vehicleFilters';

describe('Casilla "Incluir Ayvens" de Stock', () => {
  it('reconoce los coches de Ayvens por sociedad = Ayvens y respaldo legacy ALD', () => {
    expect(esCocheAyvens({ car_type: 'COMPRA', sociedad: 'Ayvens', concesionario: 'TOYOTA BURGOS' })).toBe(true);
    expect(esCocheAyvens({ car_type: 'ALD', sociedad: 'Ayvens', ubicacion: 'CAT SOTO' })).toBe(true);
    expect(esCocheAyvens({ car_type: 'ALD', ubicacion: 'CAT SOTO' })).toBe(true);
    expect(esCocheAyvens({ username: 'Sistema ALD' })).toBe(true);
    expect(esCocheAyvens({ car_type: 'COMPRA', concesionario: 'Ayvens - Leganés - Madrid' })).toBe(true);
  });

  it('los coches de Bafer no son de Ayvens aunque vengan de origen Ayvens', () => {
    expect(esCocheAyvens({ car_type: 'COMPRA', sociedad: 'GrupoBafer', origen: 'Ayvens', concesionario: 'TOYOTA BURGOS' })).toBe(false);
    expect(esCocheAyvens({ car_type: 'COMPRA', origen: 'Ayvens', concesionario: 'TOYOTA BURGOS', observations: 'Comprado a Ayvens' })).toBe(false);
    expect(esCocheAyvens({ car_type: 'COMPRA', concesionario: 'TOYOTA BURGOS' })).toBe(false);
    expect(esCocheAyvens({ car_type: 'DEMO', ubicacion: 'Lexus_Leon' })).toBe(false);
    expect(esCocheAyvens({})).toBe(false);
  });
});
