// @vitest-environment node
// Fase 3: editar, asignar transporte y cancelar órdenes, con permisos y transiciones de estado.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { crearOrden, editarOrden, obtenerOrden } from '../../server/logisticaService';
import { asignarTransporte, cancelarOrden } from '../../server/viajesService';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica } from '../../lib/logistica';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const despues = new Date(Date.UTC(2026, 11, 12, 11));
const solicitante = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };
const otro = { id: 'u2', role: 'vendedor', nombre: 'Otro' };
const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, nombre: 'Resp' };
const admin = { id: 'a1', role: 'admin', nombre: 'Admin' };

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' }, c: { name: 'TOYOTA RIVAS' } },
  transportistas: { t1: { nombre: 'Trans Uno', activo: true }, t2: { nombre: 'Trans Dos', activo: false } },
  vehicles: {
    propio: { plate: '1234ABC', brand_model: 'TOYOTA C-HR', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', car_type: 'COMPRA', entity_type: 'vehiculo' },
  },
});

const alta = { vehiculo_id: 'propio', matricula: '1234ABC', motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' };

describe('Logística: editar, asignar y cancelar', () => {
  let db: ReturnType<typeof base>;
  let id: string;
  beforeEach(async () => {
    db = base();
    id = (await crearOrden(db, alta, solicitante, ahora)).id;
  });

  it('el solicitante edita mientras está solicitada y queda en el historial con valor anterior y nuevo', async () => {
    const r = await editarOrden(db, id, { motivo: 'preparar', ubicacion_destino: 'TOYOTA RIVAS', fecha_limite: '2026-12-20' }, solicitante, despues);
    expect(r.orden).toMatchObject({ motivo: 'preparar', ubicacion_destino: 'TOYOTA RIVAS', estado: 'solicitado' });
    const editada = r.historial.find((h) => h.accion === 'editada')!;
    expect(editada.uid).toBe('u1');
    expect(editada.cambios).toEqual(expect.arrayContaining([
      { campo: 'motivo', anterior: 'venta', nuevo: 'preparar' },
      { campo: 'ubicacion_destino', anterior: 'M45', nuevo: 'TOYOTA RIVAS' },
    ]));
    expect(editada.cambios.find((c: any) => c.campo === 'fecha_limite')).toBeTruthy();
  });

  it('otro usuario no puede editar la orden de otro; el destino no puede ser el origen', async () => {
    await expect(editarOrden(db, id, { motivo: 'preparar' }, otro, despues)).rejects.toMatchObject({ status: 403 });
    await expect(editarOrden(db, id, { ubicacion_destino: 'CAMPA BURGOS' }, solicitante, despues)).rejects.toBeInstanceOf(ErrorLogistica);
    await expect(editarOrden(db, id, { fecha_limite: '2026-12-01' }, solicitante, despues)).rejects.toBeInstanceOf(ErrorLogistica);
  });

  it('solo el responsable o el Súper-Admin asignan; pasa a asignado y ya no se puede editar', async () => {
    await expect(asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, solicitante, despues)).rejects.toMatchObject({ status: 403 });
    const r = await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, responsable, despues);
    expect(r.orden).toMatchObject({ estado: 'asignado', transportista_id: 't1', transportista_nombre: 'Trans Uno', asignado_por_uid: 'r1' });
    expect(r.historial.find((h) => h.accion === 'asignada')!.cambios).toEqual(expect.arrayContaining([
      { campo: 'estado', anterior: 'solicitado', nuevo: 'asignado' },
      { campo: 'transportista_nombre', anterior: null, nuevo: 'Trans Uno' },
    ]));
    await expect(editarOrden(db, id, { motivo: 'preparar' }, solicitante, despues)).rejects.toMatchObject({ status: 403 });
    // El responsable sí edita una asignada, sin cambiar el estado ni el transporte
    const e = await editarOrden(db, id, { motivo: 'preparar', ubicacion_destino: 'TOYOTA RIVAS', fecha_limite: '2026-12-22' }, responsable, despues);
    expect(e.orden).toMatchObject({ estado: 'asignado', motivo: 'preparar', ubicacion_destino: 'TOYOTA RIVAS', transportista_id: 't1' });
    // El Súper-Admin puede cambiar el transporte de una asignada
    const r2 = await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-16', anular_viaje: true }, admin, despues);
    expect(r2.historial.some((h) => h.accion === 'reasignada')).toBe(true);
  });

  it('rechaza transportista inactivo o inexistente, sin día, o día anterior a la solicitud', async () => {
    await expect(asignarTransporte(db, id, { transportista_id: 't2', dia_transporte: '2026-12-14' }, responsable, despues)).rejects.toThrow('desactivado');
    await expect(asignarTransporte(db, id, { transportista_id: 'nadie', dia_transporte: '2026-12-14' }, responsable, despues)).rejects.toMatchObject({ status: 404 });
    await expect(asignarTransporte(db, id, { transportista_id: 't1' }, responsable, despues)).rejects.toThrow('Indica la fecha del viaje');
    await expect(asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-10' }, responsable, despues)).rejects.toThrow('anterior');
  });

  it('cancelar: el solicitante mientras está solicitada; asignada, solo el responsable; exige motivo', async () => {
    await expect(cancelarOrden(db, id, { motivo: '' }, solicitante, despues)).rejects.toThrow('motivo');
    await expect(cancelarOrden(db, id, { motivo: 'x' }, otro, despues)).rejects.toMatchObject({ status: 403 });
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, responsable, despues);
    await expect(cancelarOrden(db, id, { motivo: 'ya no' }, solicitante, despues)).rejects.toMatchObject({ status: 403 });
    const r = await cancelarOrden(db, id, { motivo: 'ya no hace falta', anular_viaje: true }, responsable, despues);
    expect(r.orden).toMatchObject({ estado: 'cancelado', motivo_cancelacion: 'ya no hace falta', cancelado_por_uid: 'r1' });
    // Una cancelada ya no se toca
    await expect(cancelarOrden(db, id, { motivo: 'otra vez' }, admin, despues)).rejects.toMatchObject({ status: 403 });
    await expect(asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, admin, despues)).rejects.toMatchObject({ status: 403 });
  });

  it('una orden vencida puede cambiar de motivo sin mover la fecha; pero no a una fecha pasada nueva', async () => {
    const tarde = new Date(Date.UTC(2026, 11, 20, 10));
    const r = await editarOrden(db, id, { motivo: 'preparar' }, responsable, tarde);
    expect(r.orden.motivo).toBe('preparar');
    await expect(editarOrden(db, id, { fecha_limite: '2026-12-16' }, responsable, tarde)).rejects.toThrow('anterior a hoy');
  });

  it('el solicitante puede cancelar su orden solicitada y el historial queda en orden', async () => {
    await cancelarOrden(db, id, { motivo: 'error' }, solicitante, despues);
    const r = await obtenerOrden(db, id);
    expect(r.historial.map((h) => h.accion)).toEqual(['creada', 'cancelada']);
  });
});

describe('API Logística: transiciones por petición directa', () => {
  it('un usuario normal no puede asignar ni cancelar una asignada llamando a la API', async () => {
    const db = base();
    const usuarios: Record<string, any> = {
      vend: { role: 'vendedor', username: 'Vend' },
      resp: { role: 'vendedor', username: 'Resp', responsable_logistico: true },
    };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { const uid = req.header('x-uid'); if (uid) (req as any).user = { uid }; next(); });
    registerLogisticaRoutes(app, {
      ...crearMiddlewaresLogistica((async (col: string, uid: string) =>
        col === 'settings' ? { exists: false, data: () => null } : { exists: !!usuarios[uid], data: () => usuarios[uid] }) as any),
      logisticaHandler: (fn) => async (req, res) => {
        try { res.json(await fn(db, req)); } catch (err: any) {
          if (err instanceof ErrorLogistica) return res.status(err.status).json({ error: err.message });
          res.status(500).json({ error: String(err?.message) });
        }
      },
    });
    const futuro = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const creada = await request(app).post('/api/logistica/ordenes').set('x-uid', 'vend').send({ ...alta, fecha_limite: futuro }).expect(200);
    const id = creada.body.id;
    await request(app).post(`/api/logistica/ordenes/${id}/asignar`).set('x-uid', 'vend').send({ transportista_id: 't1', dia_transporte: futuro }).expect(403);
    await request(app).post(`/api/logistica/ordenes/${id}/asignar`).set('x-uid', 'resp').send({ transportista_id: 't1', dia_transporte: futuro }).expect(200);
    await request(app).patch(`/api/logistica/ordenes/${id}`).set('x-uid', 'vend').send({ motivo: 'preparar' }).expect(403);
    await request(app).patch(`/api/logistica/ordenes/${id}`).set('x-uid', 'resp').send({ motivo: 'preparar' }).expect(200);
    await request(app).post(`/api/logistica/ordenes/${id}/cancelar`).set('x-uid', 'vend').send({ motivo: 'x' }).expect(403);
    const detalle = await request(app).get(`/api/logistica/ordenes/${id}`).set('x-uid', 'vend').expect(200);
    expect(detalle.body.orden.estado).toBe('asignado');
    await request(app).post(`/api/logistica/ordenes/${id}/cancelar`).set('x-uid', 'resp').send({ motivo: 'x', anular_viaje: true }).expect(200);
    await request(app).get(`/api/logistica/ordenes/${id}`).expect(401);
  });
});
