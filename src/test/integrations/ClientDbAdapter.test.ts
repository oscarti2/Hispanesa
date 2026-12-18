import { describe, it, expect, vi, beforeEach } from 'vitest';

// Firestore cliente en memoria, lo justo para lo que usa el adaptador.
const datos = new Map<string, any>();
let autoId = 0;
const snapDoc = (path: string) => ({
  id: path.split('/')[1],
  exists: () => datos.has(path),
  data: () => datos.get(path),
  ref: { path },
});
const snapQuery = (q: any) => {
  const docs = [...datos.keys()]
    .filter(p => p.startsWith(q.col + '/'))
    .filter(p => q.filtros.every((f: any) => datos.get(p)[f.campo] === f.valor))
    .map(snapDoc);
  return { docs, empty: docs.length === 0, size: docs.length };
};

vi.mock('firebase/firestore', () => ({
  collection: (_db: any, nombre: string) => ({ col: nombre, filtros: [] }),
  doc: (col: any, id?: string) => ({ path: `${col.col}/${id ?? `auto${++autoId}`}`, id: id ?? `auto${autoId}` }),
  where: (campo: string, _op: string, valor: any) => ({ campo, valor }),
  query: (base: any, ...filtros: any[]) => ({ col: base.col, filtros: [...base.filtros, ...filtros] }),
  getDoc: async (r: any) => snapDoc(r.path),
  getDocs: async (q: any) => snapQuery(q),
  setDoc: async (r: any, d: any) => { datos.set(r.path, { ...d }); },
  updateDoc: async (r: any, d: any) => { datos.set(r.path, { ...datos.get(r.path), ...d }); },
  deleteDoc: async (r: any) => { datos.delete(r.path); },
  runTransaction: async (_db: any, fn: any) => {
    const escrituras: Array<() => void> = [];
    const r = await fn({
      get: async (ref: any) => snapDoc(ref.path),
      set: (ref: any, d: any) => { escrituras.push(() => datos.set(ref.path, { ...d })); },
      update: (ref: any, d: any) => { escrituras.push(() => datos.set(ref.path, { ...datos.get(ref.path), ...d })); },
      delete: (ref: any) => { escrituras.push(() => datos.delete(ref.path)); },
    });
    escrituras.forEach(w => w());
    return r;
  },
}));

import { adaptarDbCliente } from '../../server/clientDbAdapter';
import * as seguros from '../../server/insuranceService';

const db = adaptarDbCliente({} as any);
const poliza = { sociedad: 'MotorBafer', compania: 'Mapfre', numero_poliza: 'P-1', prima: 500, franquicia: 300, fecha_inicio: '2026-01-01', fecha_fin: '2026-12-31' };

describe('Seguros con el SDK cliente (modo de respaldo del servidor)', () => {
  beforeEach(() => {
    datos.clear();
    datos.set('appraisals/c1', { plate: '1111AAA', estado_coche: 'Uso', brand_model: 'Toyota Corolla' });
    datos.set('appraisals/c2', { plate: '2222BBB', estado_coche: 'Uso', brand_model: 'Lexus UX' });
  });

  it('da de alta una póliza y no deja duplicarla', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    expect(p.estado).toBe('activa');
    expect((await seguros.listarPolizas(db)).length).toBe(1);
    await expect(seguros.crearPoliza(db, poliza, 'u1')).rejects.toThrow('Ya existe');
  });

  it('asigna, quita y reasigna dejando historial', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    await expect(seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c2', desde: '2026-02-02', prima: 500 }, 'u1')).rejects.toThrow('ya está asignada');
    await seguros.desasignarPoliza(db, p.id, { hasta: '2026-05-31', motivo: 'puesta_en_venta' }, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c2', desde: '2026-06-01', prima: 600 }, 'u1');
    const d = await seguros.detallePoliza(db, p.id);
    expect(d.poliza.vehiculo_actual?.vehiculo_id).toBe('c2');
    expect(d.asignaciones.length).toBe(2);
    expect((await seguros.asignacionesVigentes(db)).map(a => a.vehiculo_id)).toEqual(['c2']);
  });

  it('renueva manteniendo el coche y cancela', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    const nueva = await seguros.renovarPoliza(db, p.id, { ...poliza, numero_poliza: 'P-2', fecha_inicio: '2027-01-01', fecha_fin: '2027-12-31', mantener_coche: true }, 'u1');
    expect((await seguros.detallePoliza(db, p.id)).poliza.estado).toBe('renovada');
    expect((await seguros.detallePoliza(db, nueva.id)).poliza.vehiculo_actual?.vehiculo_id).toBe('c1');
    await seguros.cancelarPoliza(db, nueva.id, { fecha: '2027-03-01', motivo: 'venta' }, 'u1');
    expect((await seguros.detallePoliza(db, nueva.id)).poliza.estado).toBe('cancelada');
    expect(await seguros.asignacionesVigentes(db)).toEqual([]);
  });

  it('elimina una póliza asignada con su historial y deja el coche libre', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    const r = await seguros.eliminarPoliza(db, p.id, 'u1');
    expect(r.asignaciones).toBe(1);
    expect(await seguros.listarPolizas(db)).toEqual([]);
    expect(await seguros.asignacionesDeVehiculo(db, 'c1')).toEqual([]);
    await expect(seguros.eliminarPoliza(db, p.id, 'u1')).rejects.toThrow('no existe');
  });

  it('al eliminar una renovación, la póliza anterior vuelve a quedar activa', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    const nueva = await seguros.renovarPoliza(db, p.id, { ...poliza, numero_poliza: 'P-2', fecha_inicio: '2027-01-01', fecha_fin: '2027-12-31', mantener_coche: false }, 'u1');
    await seguros.eliminarPoliza(db, nueva.id, 'u1');
    const anterior = (await seguros.detallePoliza(db, p.id)).poliza;
    expect(anterior.estado).toBe('activa');
    expect(anterior.renovada_por).toBeNull();
  });

  it('no deja asegurar otra ficha de coche con la misma matrícula si ya tiene póliza vigente', async () => {
    // Caso real 3357NVF: dos fichas con la misma matrícula (una mal escrita)
    datos.set('appraisals/c3', { plate: '1111 AAA', estado_coche: 'Uso', brand_model: 'Lexus RZ' });
    const p1 = await seguros.crearPoliza(db, poliza, 'u1');
    const p2 = await seguros.crearPoliza(db, { ...poliza, numero_poliza: 'P-2' }, 'u1');
    await seguros.asignarPoliza(db, p1.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    await expect(seguros.asignarPoliza(db, p2.id, { vehiculo_id: 'c3', desde: '2026-02-01', prima: 500 }, 'u1'))
      .rejects.toThrow('ya tiene la póliza P-1');

    // Corregida la matrícula de la ficha duplicada, ya se puede asegurar
    datos.set('appraisals/c3', { ...datos.get('appraisals/c3'), plate: '1112AAA' });
    await seguros.asignarPoliza(db, p2.id, { vehiculo_id: 'c3', desde: '2026-02-01', prima: 500 }, 'u1');
    expect((await seguros.asignacionesVigentes(db)).map(a => a.vehiculo_id).sort()).toEqual(['c1', 'c3']);
  });

  it('bloquea duplicados aunque la póliza vigente se asignara con espacio y la nueva ficha vaya junta, pero no bloquea coches sin matrícula', async () => {
    datos.set('appraisals/c_espacio', { plate: '4455 XYZ', estado_coche: 'Uso', brand_model: 'Toyota Yaris' });
    datos.set('appraisals/c_junta', { plate: '4455XYZ', estado_coche: 'Uso', brand_model: 'Toyota Yaris' });
    datos.set('appraisals/c_sm1', { plate: 'S/M', estado_coche: 'Uso', brand_model: 'Ford Focus' });
    datos.set('appraisals/c_sm2', { plate: 'SIN MATRÍCULA', estado_coche: 'Uso', brand_model: 'Ford Puma' });

    const p1 = await seguros.crearPoliza(db, poliza, 'u1');
    const p2 = await seguros.crearPoliza(db, { ...poliza, numero_poliza: 'P-2' }, 'u1');
    const p3 = await seguros.crearPoliza(db, { ...poliza, numero_poliza: 'P-3' }, 'u1');
    const p4 = await seguros.crearPoliza(db, { ...poliza, numero_poliza: 'P-4' }, 'u1');

    await seguros.asignarPoliza(db, p1.id, { vehiculo_id: 'c_espacio', desde: '2026-02-01', prima: 500 }, 'u1');
    await expect(seguros.asignarPoliza(db, p2.id, { vehiculo_id: 'c_junta', desde: '2026-02-01', prima: 500 }, 'u1'))
      .rejects.toThrow('ya tiene la póliza P-1');

    // Los coches sin matrícula real ("S/M", "SIN MATRÍCULA") pueden asegurarse sin interferir entre sí
    await seguros.asignarPoliza(db, p3.id, { vehiculo_id: 'c_sm1', desde: '2026-02-01', prima: 450 }, 'u1');
    await seguros.asignarPoliza(db, p4.id, { vehiculo_id: 'c_sm2', desde: '2026-02-01', prima: 450 }, 'u1');
    expect((await seguros.asignacionesVigentes(db)).map(a => a.vehiculo_id).sort()).toEqual(['c_espacio', 'c_sm1', 'c_sm2']);
  });

  it('actualiza la matrícula y el modelo guardados cuando se corrigen en la ficha del coche', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    datos.set('appraisals/c1', { ...datos.get('appraisals/c1'), plate: '1119AAA', brand_model: 'Toyota Corolla TS' });

    const [a] = await seguros.listarAsignaciones(db);
    expect(a.matricula).toBe('1119AAA');
    expect(a.marca_modelo).toBe('Toyota Corolla TS');
    const [pol] = await seguros.listarPolizas(db);
    expect(pol.vehiculo_actual?.matricula).toBe('1119AAA');

    // Y queda guardado, no solo en la respuesta
    expect(datos.get(`asignaciones_poliza/${a.id}`).matricula).toBe('1119AAA');
    expect(datos.get(`polizas/${p.id}`).vehiculo_actual.matricula).toBe('1119AAA');
  });

  it('si el coche ya no existe conserva los datos guardados', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    await seguros.asignarPoliza(db, p.id, { vehiculo_id: 'c1', desde: '2026-02-01', prima: 550 }, 'u1');
    datos.delete('appraisals/c1');
    const [a] = await seguros.asignacionesVigentes(db);
    expect(a.matricula).toBe('1111AAA');
  });

  it('al eliminar una póliza ya renovada, la renovación sigue pero sin enlace', async () => {
    const p = await seguros.crearPoliza(db, poliza, 'u1');
    const nueva = await seguros.renovarPoliza(db, p.id, { ...poliza, numero_poliza: 'P-2', fecha_inicio: '2027-01-01', fecha_fin: '2027-12-31', mantener_coche: false }, 'u1');
    await seguros.eliminarPoliza(db, p.id, 'u1');
    const siguiente = (await seguros.detallePoliza(db, nueva.id)).poliza;
    expect(siguiente.estado).toBe('activa');
    expect(siguiente.renovacion_de).toBeNull();
  });
});
