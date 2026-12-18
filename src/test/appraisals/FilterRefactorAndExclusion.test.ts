import { describe, it, expect } from 'vitest';
import { getVehicleConcesionarios, normalizeConcesionario } from '../../utils/vehicleFilters';

describe('Filter Refactor, Concesionario Extraction, Normalization and Exclusion', () => {
  it('normalizes dealership casing properly (e.g. TOYOTA BURGOS -> Toyota Burgos)', () => {
    expect(normalizeConcesionario('TOYOTA BURGOS')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('Toyota Burgos')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('toyota burgos')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('  TOYOTA   BURGOS  ')).toBe('Toyota Burgos');
    expect(normalizeConcesionario('LEXUS VALLADOLID')).toBe('Lexus Valladolid');
    expect(normalizeConcesionario('ALD AUTOMOTIVE')).toBe('ALD Automotive');
    expect(normalizeConcesionario('M300 MADRID')).toBe('M300 Madrid');
    expect(normalizeConcesionario('PARK LOGISTIC CORUÑA')).toBe('Park Logistic Coruña');
  });

  const sampleVehicles = [
    {
      id: 'veh-1',
      brand_model: 'Toyota Yaris 120H',
      plate: '1111AAA',
      sociedad: 'Sociedad Norte',
      origen: 'Compra Particular',
      estado_coche: 'Preparación',
      estado_venta: 'Visible',
      car_features: { store: 'TOYOTA BURGOS' },
      client_name: 'Juan Perez',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
    },
    {
      id: 'veh-2',
      brand_model: 'Toyota RAV4 Hybrid',
      plate: '2222BBB',
      sociedad: 'Ayvens',
      origen: 'ALD / Ayvens',
      estado_coche: 'Stock',
      estado_venta: 'Visible',
      car_features: { store: 'Ayvens Madrid' },
      client_name: 'Ayvens Automotive',
      observations: 'Sincronizado vía ALD Carmarket',
      car_type: 'ALD',
      status: 'comprado',
      bought: true,
    },
    {
      id: 'veh-3',
      brand_model: 'Toyota Corolla TS',
      plate: '3333CCC',
      sociedad: 'Sociedad Norte',
      origen: 'Compra Externa',
      estado_coche: 'Exposición',
      estado_venta: 'Reservado',
      car_features: { store: 'toyota burgos' },
      client_name: 'Empresa Renting',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
    },
    {
      id: 'veh-4',
      brand_model: 'Lexus UX 250h',
      plate: '4444DDD',
      sociedad: 'Ayvens',
      origen: 'ALD / Ayvens',
      estado_coche: 'Taller',
      estado_venta: 'Visible',
      car_features: {},
      client_name: 'ALD Automotive S.A.',
      observations: 'Importado de ALD',
      car_type: 'ALD',
      status: 'comprado',
      bought: true,
    },
  ];

  it('unifies dealership names with different casing (e.g. TOYOTA BURGOS and toyota burgos both become TOYOTA BURGOS)', () => {
    const dealers1 = getVehicleConcesionarios(sampleVehicles[0]);
    const dealers3 = getVehicleConcesionarios(sampleVehicles[2]);

    expect(dealers1).toEqual(['TOYOTA BURGOS']);
    expect(dealers3).toEqual(['TOYOTA BURGOS']);

    // When collecting all dealership options from vehicles:
    const allStores = new Set<string>();
    sampleVehicles.forEach(v => {
      getVehicleConcesionarios(v).forEach(c => allStores.add(c));
    });

    expect(allStores.has('TOYOTA BURGOS')).toBe(true);
    expect(allStores.has('Toyota Burgos')).toBe(false);
    expect(allStores.has('toyota burgos')).toBe(false);
  });

  it('extracts correct concesionarios and identifies Ayvens / ALD correctly', () => {
    const dealers1 = getVehicleConcesionarios(sampleVehicles[0]);
    expect(dealers1).toContain('TOYOTA BURGOS');
    expect(dealers1).not.toContain('AYVENS');

    const dealers2 = getVehicleConcesionarios(sampleVehicles[1]);
    expect(dealers2).toContain('AYVENS');

    const dealers4 = getVehicleConcesionarios(sampleVehicles[3]);
    expect(dealers4).toContain('AYVENS');
  });

  it('filters by Concesionario inclusion correctly', () => {
    const selectedConcesionarios = ['Ayvens'];
    const exclude = false;

    const filtered = sampleVehicles.filter(v => {
      const vehicleDealers = getVehicleConcesionarios(v).map(d => d.toLowerCase());
      const isMatch = selectedConcesionarios.some(c => vehicleDealers.includes(c.toLowerCase()));
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(2);
    expect(filtered.map(f => f.id)).toEqual(['veh-2', 'veh-4']);
  });

  it('filters by Concesionario EXCLUSION correctly (e.g. quitar los coches de Ayvens)', () => {
    const selectedConcesionarios = ['Ayvens'];
    const exclude = true;

    const filtered = sampleVehicles.filter(v => {
      const vehicleDealers = getVehicleConcesionarios(v).map(d => d.toLowerCase());
      const isMatch = selectedConcesionarios.some(c => vehicleDealers.includes(c.toLowerCase()));
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(2);
    expect(filtered.map(f => f.id)).toEqual(['veh-1', 'veh-3']);
    expect(filtered.some(f => getVehicleConcesionarios(f).includes('AYVENS'))).toBe(false);
  });

  it('supports exclusion on Sociedad filter', () => {
    const selectedSociedades = ['Sociedad Norte'];
    const exclude = true;

    const filtered = sampleVehicles.filter(v => {
      const soc = v.sociedad || '';
      const isMatch = selectedSociedades.some(s => s.toLowerCase() === soc.toLowerCase());
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(2);
    expect(filtered.map(f => f.id)).toEqual(['veh-2', 'veh-4']);
  });

  it('supports exclusion on Origen filter', () => {
    const selectedOrigenes = ['ALD / Ayvens'];
    const exclude = true;

    const filtered = sampleVehicles.filter(v => {
      const orig = v.origen || '';
      const isMatch = selectedOrigenes.some(o => o.toLowerCase() === orig.toLowerCase());
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(2);
    expect(filtered.map(f => f.id)).toEqual(['veh-1', 'veh-3']);
  });

  it('supports exclusion on Estado Coche filter', () => {
    const selectedEstadosCoche = ['Taller'];
    const exclude = true;

    const filtered = sampleVehicles.filter(v => {
      const ec = v.estado_coche || '';
      const isMatch = selectedEstadosCoche.some(e => e.toLowerCase() === ec.toLowerCase());
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(3);
    expect(filtered.some(f => f.id === 'veh-4')).toBe(false);
  });

  it('supports exclusion on Estado Venta filter', () => {
    const selectedEstadosVenta = ['Reservado'];
    const exclude = true;

    const filtered = sampleVehicles.filter(v => {
      const ev = (v.estado_venta || '').toLowerCase();
      const isMatch = selectedEstadosVenta.some(s => s.toLowerCase() === ev);
      return exclude ? !isMatch : isMatch;
    });

    expect(filtered.length).toBe(3);
    expect(filtered.some(f => f.id === 'veh-3')).toBe(false);
  });
});
