import { describe, it, expect } from 'vitest';
import { mencionaAyvens } from '../../lib/ayvens';
import { getVehicleConcesionarios, esCocheAyvens } from '../../utils/vehicleFilters';

describe('ALD o Ayvens solo como palabra completa', () => {
  it('reconoce los nombres de Ayvens/ALD', () => {
    for (const t of ['Ayvens', 'AYVENS LEGANÉS', 'Ayvens - Leganés - Madrid', 'ALD Automotive', 'Sistema ALD', 'Concesionario: Ayvens', 'Coche de ALD.']) {
      expect(mencionaAyvens(t)).toBe(true);
    }
  });

  it('no confunde apellidos ni palabras que contienen "ald"', () => {
    for (const t of ['JESUS YAGUE OLALDE', 'Maldonado', 'respaldo del asiento', 'BALDOSAS', 'Aldea', 'GIRALDA', 'OLALDE']) {
      expect(mencionaAyvens(t)).toBe(false);
    }
    expect(mencionaAyvens(undefined)).toBe(false);
    expect(mencionaAyvens('')).toBe(false);
  });
});

describe('Coche de un cliente apellidado OLALDE (E9837LXX)', () => {
  const coche = { car_type: 'COMPRA', client_name: 'JESUS YAGUE OLALDE', concesionario: 'TOYOTA BURGOS', plate: 'E9837LXX' };

  it('no se marca como de Ayvens en Stock ni en el filtro de concesionario', () => {
    expect(esCocheAyvens(coche)).toBe(false);
    expect(getVehicleConcesionarios(coche)).toEqual(['TOYOTA BURGOS']);
  });

  it('un coche con sociedad Ayvens o legacy ALD se marca como Ayvens, pero uno comprado por Bafer a Ayvens no', () => {
    expect(esCocheAyvens({ ...coche, sociedad: 'Ayvens' })).toBe(true);
    expect(esCocheAyvens({ car_type: 'ALD' })).toBe(true);
    // Coche comprado por Bafer a Ayvens (concesionario Bafer, origen/cliente/observaciones Ayvens)
    expect(esCocheAyvens({ ...coche, sociedad: 'GrupoBafer', origen: 'Ayvens', observations: 'Comprado a Ayvens' })).toBe(false);
    expect(esCocheAyvens({ ...coche, client_name: 'Ayvens', origen: 'Ayvens' })).toBe(false);
    // Incluso si vino del feed ALD, al asignarle sociedad de Bafer pasa a ser stock propio
    expect(esCocheAyvens({ car_type: 'ALD', sociedad: 'GrupoBafer', concesionario: 'TOYOTA BURGOS' })).toBe(false);
  });
});
