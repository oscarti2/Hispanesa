import { describe, it, expect } from 'vitest';
import { calcularCambios, conHistorico, conHistoricoDeSociedad, creacionDe, entradaHistorico, SISTEMA_ALD } from '../../lib/historico';
import { prepararRecepcion } from '../../lib/recepcion';

describe('Cambios que se anotan en el histórico', () => {
  it('detecta valores modificados y añadidos, también los campos nuevos', () => {
    expect(calcularCambios({ reacond: 100 }, { reacond: 200, franquicias: 300, valor_tasacion: 9000 })).toEqual({
      reacond: { old: 100, new: 200 },
      franquicias: { old: null, new: 300 },
      valor_tasacion: { old: null, new: 9000 },
    });
  });

  it('no anota lo que no cambia: mayúsculas, número como texto, vacíos u orden', () => {
    const antes = { color: 'BLANCO', cv: 110, notas: null, car_features: { a: 1, b: 2 } };
    expect(calcularCambios(antes, { color: 'Blanco', cv: '110', notas: '', car_features: { b: 2, a: 1 } })).toEqual({});
  });

  it('ignora los datos internos', () => {
    expect(calcularCambios({}, { updated_at: new Date(), created_at: new Date(), vehicle_history: [{}], manually_modified_fields: ['km'], id: 'x' })).toEqual({});
  });

  it('de un objeto guarda solo lo que cambia', () => {
    const c = calcularCambios({ car_features: { color: 'A', puertas: 5 } }, { car_features: { color: 'B', puertas: 5 } });
    expect(c.car_features).toEqual({ old: { color: 'A' }, new: { color: 'B' } });
  });

  it('las fotos e informes se resumen, con una clave que la sincronización no toma por campo', () => {
    const c = calcularCambios(
      { exposition_photos: [{ url: 'a' }], carfax_data: null },
      { exposition_photos: [{ url: 'a' }, { url: 'b' }], carfax_data: { enorme: true } }
    );
    expect(c).toEqual({
      fotos_exposicion: { old: '1 foto', new: '2 fotos' },
      informe_carfax: { old: null, new: 'Actualizado' },
    });
    expect(calcularCambios({ photos: [{ url: 'a' }] }, { photos: [{ url: 'b' }] }).fotos.new).toBe('1 foto (modificadas)');
  });

  it('la entrada lleva quién y cuándo, sin copia del coche', () => {
    const e = entradaHistorico({ km: { old: 1, new: 2 } }, { id: 'u1', nombre: 'Ana' });
    expect(e).toMatchObject({ user_id: 'u1', user_name: 'Ana', changes: { km: { old: 1, new: 2 } } });
    expect(e.date).toEqual(expect.any(String));
    expect(e).not.toHaveProperty('snapshot');
  });
});

describe('Cambios hechos por las sincronizaciones', () => {
  it('añade la entrada al histórico existente a nombre del sistema', () => {
    const coche = { status: 'comprado', vehicle_history: [{ date: 'x' }] };
    const res = conHistorico(coche, { status: 'vendido', updated_at: new Date() }, SISTEMA_ALD);
    expect(res.vehicle_history).toHaveLength(2);
    expect(res.vehicle_history[1]).toMatchObject({ user_id: 'system', user_name: 'Sistema ALD', changes: { status: { old: 'comprado', new: 'vendido' } } });
  });

  it('si nada cambia no añade entrada', () => {
    const datos = { status: 'vendido', updated_at: new Date() };
    expect(conHistorico({ status: 'vendido' }, datos, SISTEMA_ALD)).toEqual(datos);
  });
});

describe('Cargas automáticas: solo coches de nuestras sociedades', () => {
  const datos = { status: 'vendido', updated_at: new Date() };

  it('un coche de Ayvens, sin sociedad, no anota nada', () => {
    expect(conHistoricoDeSociedad({ status: 'comprado' }, datos, SISTEMA_ALD)).toEqual(datos);
    expect(conHistoricoDeSociedad({ status: 'comprado', sociedad: '' }, datos, SISTEMA_ALD)).toEqual(datos);
  });

  it('un coche con sociedad sí', () => {
    const res = conHistoricoDeSociedad({ status: 'comprado', sociedad: 'AUTOBAFER' }, datos, SISTEMA_ALD);
    expect(res.vehicle_history).toHaveLength(1);
  });
});

describe('Alta del coche', () => {
  it('sale de los datos del propio coche, también en los antiguos', () => {
    const fecha = new Date('2026-01-15T10:00:00.000Z');
    expect(creacionDe({ created_at: { toDate: () => fecha }, entry_user_name: 'Ana', username: 'Otro' })).toEqual({ fecha, usuario: 'Ana' });
    expect(creacionDe({ created_at: { seconds: fecha.getTime() / 1000 }, username: 'Sistema ALD' })).toEqual({ fecha, usuario: 'Sistema ALD' });
    expect(creacionDe({ created_at: '2026-01-15T10:00:00.000Z' }).fecha).toEqual(fecha);
  });

  it('sin datos lo dice en vez de inventarlo', () => {
    expect(creacionDe({})).toEqual({ fecha: null, usuario: 'No registrado' });
    expect(creacionDe({ created_at: 'no es fecha' }).fecha).toBeNull();
  });
});

describe('Recepción en el histórico', () => {
  const completa = { km: 45000, km_foto: 'f1', llaves: '2 Llaves', llaves_foto: 'f2', libros: 'ok', libros_foto: 'f3', ubicacion: 'A', completar: true };

  it('queda anotada aunque km y ubicación no cambien', () => {
    const c = prepararRecepcion({ km: 45000, ubicacion: 'A' }, completa, { id: 'u1', nombre: 'Ana', role: 'vendedor' }, '2026-11-01T10:00:00.000Z');
    expect(Object.keys(c.vehicle_history[0].changes)).toEqual(['recepcion']);
    expect(c.vehicle_history[0].user_name).toBe('Ana');
  });
});
