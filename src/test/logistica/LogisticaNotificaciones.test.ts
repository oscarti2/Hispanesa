// @vitest-environment node
// Fase 6: notificaciones dentro de la aplicación (alta → responsables; asignada → solicitante;
// recibida → solicitante y responsable que asignó).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { crearOrden, confirmarRecepcion, editarOrden } from '../../server/logisticaService';
import { asignarTransporte } from '../../server/viajesService';
import { notificar, responsablesLogisticos } from '../../server/notificacionesService';
import { COLECCION_NOTIFICACIONES } from '../../lib/notificaciones';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const trasDia = new Date(Date.UTC(2026, 11, 14, 16));
const solicitante = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };
const otro = { id: 'u2', role: 'empleado', nombre: 'Otro' };
const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, nombre: 'Resp' };

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' } },
  transportistas: { t1: { nombre: 'Trans Uno', activo: true } },
  users: {
    u1: { username: 'Vendedor', role: 'vendedor' },
    u2: { username: 'Otro', role: 'empleado' },
    r1: { username: 'Resp', role: 'vendedor', responsable_logistico: true },
    r2: { username: 'Resp baja', role: 'vendedor', responsable_logistico: true, deleted: true },
    a1: { username: 'Admin', role: 'admin' },
    i1: { username: 'Inv', role: 'invitado', responsable_logistico: true },
  },
  vehicles: {
    propio: { plate: '1234ABC', brand_model: 'TOYOTA C-HR', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', car_type: 'COMPRA', entity_type: 'vehiculo' },
  },
});
const alta = { vehiculo_id: 'propio', matricula: '1234ABC', motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' };

const avisos = (db: any) => db._todos(COLECCION_NOTIFICACIONES) as any[];
const para = (db: any, tipo: string) => avisos(db).filter((n) => n.tipo === tipo).map((n) => n.destinatario_uid).sort();

describe('Notificaciones de Logística', () => {
  let db: ReturnType<typeof base>;
  beforeEach(() => { db = base(); });

  it('responsables: con la casilla o Súper-Admin, sin bajas ni invitados', async () => {
    expect((await responsablesLogisticos(db)).sort()).toEqual(['a1', 'r1']);
  });

  it('una orden nueva avisa a todos los responsables', async () => {
    const o = await crearOrden(db, alta, solicitante, ahora);
    expect(para(db, 'orden_creada')).toEqual(['a1', 'r1']);
    const n = avisos(db)[0];
    expect(n).toMatchObject({ orden_id: o.id, matricula: '1234ABC', leida: false, remitente_uid: 'u1', canales: ['app'] });
    expect(n.mensaje).toContain('CAMPA BURGOS');
    expect(n.mensaje).toContain('M45');
  });

  it('un responsable que pide un traslado no se avisa a sí mismo', async () => {
    await crearOrden(db, alta, responsable, ahora);
    expect(para(db, 'orden_creada')).toEqual(['a1']);
  });

  it('asignar avisa al solicitante; recibir avisa al solicitante y al responsable que asignó', async () => {
    const { id } = await crearOrden(db, alta, solicitante, ahora);
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, responsable, ahora);
    expect(para(db, 'orden_asignada')).toEqual(['u1']);
    expect(avisos(db).find((n) => n.tipo === 'orden_asignada').mensaje).toContain('Trans Uno el 14/12/2026');
    // Editar no avisa
    await editarOrden(db, id, { motivo: 'preparar' }, responsable, ahora);
    expect(avisos(db)).toHaveLength(3);
    await confirmarRecepcion(db, id, { km: 1000, km_foto: 'https://f/k.jpg', llaves: '1 Llave', llaves_foto: 'https://f/l.jpg', libros: 'ko', libros_foto: 'https://f/b.jpg' }, otro, trasDia);
    expect(para(db, 'orden_recibida')).toEqual(['r1', 'u1']);
  });

  it('si avisar falla, la operación sigue guardada', async () => {
    const roto = {
      ...db,
      collection: (nombre: string) => nombre === COLECCION_NOTIFICACIONES
        ? { doc: () => ({ set: () => Promise.reject(new Error('sin permiso')) }) }
        : db.collection(nombre),
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const o = await crearOrden(roto, alta, solicitante, ahora);
    expect(db._leer('ordenes_transporte', o.id).estado).toBe('solicitado');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('notificar no repite destinatarios ni avisa a quien hace la acción', async () => {
    const n = await notificar(db, ['u1', 'u1', null, 'r1', undefined], { tipo: 'orden_creada', titulo: 't', mensaje: 'm' }, { id: 'r1', nombre: 'Resp' }, ahora);
    expect(n).toBe(1);
    expect(avisos(db).map((a) => a.destinatario_uid)).toEqual(['u1']);
  });
});
