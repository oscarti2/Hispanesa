import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  estadoFinanciacion, diasEnPoliza, validarFinanciacion, validarTraspaso, cocheFinanciable, siguienteNumero,
} from '../../lib/financiacion';

// Firestore cliente en memoria, como en ClientDbAdapter.test.ts
const datos = new Map<string, any>();
let autoId = 0;
const snapDoc = (path: string) => ({ id: path.split('/')[1], exists: () => datos.has(path), data: () => datos.get(path), ref: { path } });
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
import * as financiacion from '../../server/financiacionService';

const db = adaptarDbCliente({} as any);
const alta = {
  vehiculo_id: 'c1', nombre_poliza: 'demo tfs', contrato: 'tf2603818373', factura: 'N260035906',
  financiado: 32150.23, fecha_inicio: '2026-03-18', fecha_fin: '2026-11-13',
};

describe('Reglas de las pólizas de financiación', () => {
  it('días en póliza: hasta hoy o hasta el cierre (ejemplo del Excel: 222 días)', () => {
    expect(diasEnPoliza({ fecha_inicio: '2026-03-18' }, '2026-10-26')).toBe(222);
    expect(diasEnPoliza({ fecha_inicio: '2026-03-18', cierre_fecha: '2026-04-17' }, '2026-10-26')).toBe(30);
  });

  it('estado: por vencer en los últimos 30 días, vencida después y cerradas tal cual', () => {
    const p = { estado: 'activa' as const, fecha_fin: '2026-11-13' };
    expect(estadoFinanciacion(p, '2026-09-01')).toBe('activa');
    expect(estadoFinanciacion(p, '2026-11-01')).toBe('por_vencer');
    expect(estadoFinanciacion(p, '2026-11-20')).toBe('vencida');
    expect(estadoFinanciacion({ ...p, estado: 'traspasada' }, '2026-11-20')).toBe('traspasada');
  });

  it('valida los datos obligatorios y las fechas', () => {
    expect(validarFinanciacion(alta)).toBeNull();
    expect(validarFinanciacion({ ...alta, nombre_poliza: '' })).toMatch(/nombre de póliza/);
    expect(validarFinanciacion({ ...alta, financiado: 0 })).toMatch(/financiado/);
    expect(validarFinanciacion({ ...alta, fecha_fin: '2026-03-01' })).toMatch(/posterior/);
  });

  it('el traspaso es del mismo coche y empieza en el cierre o después', () => {
    const anterior: any = { ...alta, id: 'p1', numero: 1, estado: 'activa' };
    expect(validarTraspaso(anterior, '2026-06-01', { ...alta, fecha_inicio: '2026-06-01' })).toBeNull();
    expect(validarTraspaso(anterior, '2026-06-01', { ...alta, fecha_inicio: '2026-05-31' })).toMatch(/antes del cierre/);
    expect(validarTraspaso(anterior, '2026-06-01', { ...alta, vehiculo_id: 'c2', fecha_inicio: '2026-06-01' })).toMatch(/mismo coche/);
  });

  it('se financian coches propios sin vender', () => {
    expect(cocheFinanciable({ car_type: 'DEMO' })).toBe(true);
    expect(cocheFinanciable({ car_type: 'TASACION', bought: true })).toBe(true);
    expect(cocheFinanciable({ car_type: 'COMPRA', status: 'vendido' })).toBe(false);
    expect(cocheFinanciable({ car_type: 'ALD', bought: true })).toBe(false);
    expect(siguienteNumero([3, undefined, 7])).toBe(8);
  });
});

describe('Operaciones del servidor', () => {
  beforeEach(() => {
    datos.clear();
    datos.set('appraisals/c1', { plate: 'X8955NLL', vin: 'JTMBBBBD80J003558', brand_model: 'Toyota C-HR+', car_type: 'DEMO' });
    datos.set('appraisals/c2', { plate: '2222BBB', vin: 'VIN2', brand_model: 'Lexus UX', car_type: 'COMPRA' });
    datos.set('appraisals/c3', { plate: '3333CCC', car_type: 'COMPRA', status: 'vendido' });
  });

  it('da de alta con número secuencial y los datos del coche', async () => {
    const p1 = await financiacion.crearPoliza(db, alta, 'u1');
    const p2 = await financiacion.crearPoliza(db, { ...alta, vehiculo_id: 'c2' }, 'u1');
    expect([p1.numero, p2.numero]).toEqual([1, 2]);
    expect(p1).toMatchObject({ matricula: 'X8955NLL', bastidor: 'JTMBBBBD80J003558', modelo: 'Toyota C-HR+', nombre_poliza: 'DEMO TFS', contrato: 'TF2603818373', estado: 'activa' });
  });

  it('un coche no puede tener dos pólizas activas ni financiarse si está vendido', async () => {
    await financiacion.crearPoliza(db, alta, 'u1');
    await expect(financiacion.crearPoliza(db, alta, 'u1')).rejects.toThrow('ya tiene la póliza activa nº 1');
    await expect(financiacion.crearPoliza(db, { ...alta, vehiculo_id: 'c3' }, 'u1')).rejects.toThrow('no estén vendidos');
  });

  it('cancelación anticipada con la fecha elegida', async () => {
    const p = await financiacion.crearPoliza(db, alta, 'u1');
    await financiacion.cancelarPoliza(db, p.id, { fecha: '2026-06-30', motivo: '' }, 'u1');
    const [cerrada] = await financiacion.listarPolizas(db);
    expect(cerrada).toMatchObject({ estado: 'cancelada', cierre_fecha: '2026-06-30', cierre_motivo: 'Cancelación anticipada' });
    await expect(financiacion.cancelarPoliza(db, p.id, { fecha: '2026-07-01' }, 'u1')).rejects.toThrow('Solo se pueden cerrar');
  });

  it('traspaso: cierra la activa y crea la nueva del mismo coche, enlazadas', async () => {
    const p = await financiacion.crearPoliza(db, alta, 'u1');
    const nueva = await financiacion.traspasarPoliza(db, p.id, {
      ...alta, vehiculo_id: 'otro', nombre_poliza: 'SABADELL', contrato: 'S-1', cierre_fecha: '2026-06-01', fecha_inicio: '2026-06-01', fecha_fin: '2027-06-01',
    }, 'u1');
    expect(nueva).toMatchObject({ numero: 2, vehiculo_id: 'c1', nombre_poliza: 'SABADELL', estado: 'activa', traspaso_de: p.id });
    const anterior = (await financiacion.listarPolizas(db)).find(x => x.id === p.id)!;
    expect(anterior).toMatchObject({ estado: 'traspasada', cierre_fecha: '2026-06-01', traspasada_a: nueva.id });
    expect(anterior.cierre_motivo).toContain('nº 2');
    expect((await financiacion.polizasDeVehiculo(db, 'c1')).map(x => x.numero)).toEqual([2, 1]);
  });

  it('borrar un traspaso devuelve la póliza anterior a activa', async () => {
    const p = await financiacion.crearPoliza(db, alta, 'u1');
    const nueva = await financiacion.traspasarPoliza(db, p.id, { ...alta, nombre_poliza: 'BBVA', cierre_fecha: '2026-06-01', fecha_inicio: '2026-06-01', fecha_fin: '2027-06-01' }, 'u1');
    await financiacion.eliminarPoliza(db, nueva.id, 'u1');
    const [unica] = await financiacion.listarPolizas(db);
    expect(unica).toMatchObject({ id: p.id, estado: 'activa', cierre_fecha: null, traspasada_a: null });
  });

  it('lista los coches financiables indicando la póliza activa', async () => {
    await financiacion.crearPoliza(db, alta, 'u1');
    const coches = await financiacion.cochesFinanciables(db);
    expect(coches.map(c => c.matricula)).toEqual(['2222BBB', 'X8955NLL']);
    expect(coches.find(c => c.vehiculo_id === 'c1')?.poliza_activa?.numero).toBe(1);
  });
});
