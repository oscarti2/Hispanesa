// @vitest-environment node
// Fase 4: comentarios de entrega (solo se añaden, con la orden asignada).
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { crearOrden, agregarComentario, validarComentario } from '../../server/logisticaService';
import { asignarTransporte, cancelarOrden } from '../../server/viajesService';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica, COLECCION_COMENTARIOS_ORDENES } from '../../lib/logistica';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const despues = new Date(Date.UTC(2026, 11, 12, 11));
const solicitante = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };
const otro = { id: 'u2', role: 'empleado', nombre: 'Otro' };
const invitado = { id: 'u9', role: 'invitado', nombre: 'Invitado' };
const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, nombre: 'Resp' };

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' } },
  transportistas: { t1: { nombre: 'Trans Uno', activo: true } },
  vehicles: {
    propio: { plate: '1234ABC', brand_model: 'TOYOTA C-HR', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', car_type: 'COMPRA', entity_type: 'vehiculo' },
  },
});
const alta = { vehiculo_id: 'propio', matricula: '1234ABC', motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' };

describe('Logística: validar comentario de entrega', () => {
  it('exige texto o alguna casilla; llaves con número de 1 a 20; «Otros» con texto', () => {
    expect(() => validarComentario({})).toThrow('Escribe un comentario');
    expect(() => validarComentario({ llaves: true })).toThrow('llaves');
    expect(() => validarComentario({ llaves: true, llaves_num: 0 })).toThrow('llaves');
    expect(() => validarComentario({ llaves: true, llaves_num: 21 })).toThrow('llaves');
    expect(() => validarComentario({ otros: true })).toThrow('Otros');
    expect(() => validarComentario({ texto: 'x'.repeat(1001) })).toThrow('largo');
    expect(validarComentario({ documentacion: true, llaves: true, llaves_num: '2', texto: '  ok ' })).toEqual({
      texto: 'ok', documentacion: true, llaves: true, llaves_num: 2, ficha_tecnica: false, otros: false,
    });
    // Sin la casilla de llaves no se guarda el número
    expect(validarComentario({ texto: 'a', llaves_num: 3 }).llaves_num).toBeNull();
  });
});

describe('Logística: comentarios de entrega', () => {
  let db: ReturnType<typeof base>;
  let id: string;
  beforeEach(async () => {
    db = base();
    id = (await crearOrden(db, alta, solicitante, ahora)).id;
  });

  it('con la orden solicitada no se puede comentar', async () => {
    await expect(agregarComentario(db, id, { texto: 'hola' }, solicitante, despues)).rejects.toMatchObject({ status: 403 });
  });

  it('con la orden asignada comenta cualquier usuario de Logística, con autor y fecha, y se listan en orden', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, responsable, despues);
    await agregarComentario(db, id, { documentacion: true, llaves: true, llaves_num: 2 }, otro, despues);
    const r = await agregarComentario(db, id, { texto: 'Falta la rueda de repuesto' }, solicitante, new Date(despues.getTime() + 60_000));
    expect(r.comentarios).toHaveLength(2);
    expect(r.comentarios[0]).toMatchObject({ uid: 'u2', nombre: 'Otro', documentacion: true, llaves: true, llaves_num: 2, orden_id: id });
    expect(r.comentarios[0].fecha).toBe(despues.toISOString());
    expect(r.comentarios[1]).toMatchObject({ uid: 'u1', texto: 'Falta la rueda de repuesto' });
    await expect(agregarComentario(db, id, { texto: 'x' }, invitado, despues)).rejects.toMatchObject({ status: 403 });
  });

  it('una orden cancelada no admite comentarios y los anteriores se conservan', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: '2026-12-14' }, responsable, despues);
    await agregarComentario(db, id, { ficha_tecnica: true }, otro, despues);
    await cancelarOrden(db, id, { motivo: 'no', anular_viaje: true }, responsable, despues);
    await expect(agregarComentario(db, id, { texto: 'x' }, otro, despues)).rejects.toThrow('ya no admite');
    expect(db._todos(COLECCION_COMENTARIOS_ORDENES)).toHaveLength(1);
  });
});

describe('API Logística: comentarios por petición directa', () => {
  it('no se puede comentar sin acceso ni en una orden sin asignar; no hay ruta para editar o borrar', async () => {
    const db = base();
    const usuarios: Record<string, any> = {
      vend: { role: 'vendedor', username: 'Vend' },
      cli: { role: 'invitado', username: 'Cli' },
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
    const id = (await request(app).post('/api/logistica/ordenes').set('x-uid', 'vend').send({ ...alta, fecha_limite: futuro }).expect(200)).body.id;
    await request(app).post(`/api/logistica/ordenes/${id}/comentarios`).set('x-uid', 'vend').send({ texto: 'a' }).expect(403);
    await request(app).post(`/api/logistica/ordenes/${id}/asignar`).set('x-uid', 'resp').send({ transportista_id: 't1', dia_transporte: futuro }).expect(200);
    await request(app).post(`/api/logistica/ordenes/${id}/comentarios`).send({ texto: 'a' }).expect(401);
    await request(app).post(`/api/logistica/ordenes/${id}/comentarios`).set('x-uid', 'cli').send({ texto: 'a' }).expect(403);
    const ok = await request(app).post(`/api/logistica/ordenes/${id}/comentarios`).set('x-uid', 'vend').send({ texto: 'Con 2 llaves', llaves: true, llaves_num: 2 }).expect(200);
    expect(ok.body.comentarios).toHaveLength(1);
    const cid = ok.body.comentarios[0].id;
    await request(app).patch(`/api/logistica/ordenes/${id}/comentarios/${cid}`).set('x-uid', 'resp').send({ texto: 'b' }).expect(404);
    await request(app).delete(`/api/logistica/ordenes/${id}/comentarios/${cid}`).set('x-uid', 'resp').expect(404);
  });
});
