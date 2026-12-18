// @vitest-environment node
// Permisos de /api/logistica/transportistas probados con peticiones HTTP directas.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica } from '../../lib/logistica';
import { crearFakeDb } from './fakeDb';

const usuarios: Record<string, any> = {
  vendedor: { role: 'vendedor', username: 'Vendedor' },
  responsable: { role: 'empleado', username: 'Resp', responsable_logistico: true },
  admin: { role: 'admin', username: 'Admin' },
  invitado: { role: 'invitado', username: 'Cliente', responsable_logistico: true },
  borrado: { role: 'vendedor', username: 'Borrado', deleted: true },
};

function montar({ fallarLectura = false, permisos = null as any } = {}) {
  const db = crearFakeDb({ transportistas: { t1: { nombre: 'Transportes Pérez', activo: true } } });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const uid = req.header('x-uid');
    if (uid) (req as any).user = { uid };
    next();
  });
  const leerDoc = async (col: string, id: string) => {
    if (fallarLectura) throw new Error('Firestore no disponible');
    if (col === 'settings') return { exists: !!permisos, data: () => permisos };
    return { exists: !!usuarios[id], data: () => usuarios[id] };
  };
  registerLogisticaRoutes(app, {
    ...crearMiddlewaresLogistica(leerDoc as any),
    logisticaHandler: (fn) => async (req, res) => {
      try {
        res.json(await fn(db, req));
      } catch (err: any) {
        if (err instanceof ErrorLogistica) return res.status(err.status).json({ error: err.message });
        res.status(500).json({ error: 'Error interno' });
      }
    },
  });
  return { app, db };
}

describe('API Logística: transportistas', () => {
  let ctx: ReturnType<typeof montar>;
  beforeEach(() => { ctx = montar(); });

  it('sin token: 401', async () => {
    await request(ctx.app).get('/api/logistica/transportistas').expect(401);
  });

  it('un vendedor ve la lista pero no puede crear ni editar', async () => {
    const lista = await request(ctx.app).get('/api/logistica/transportistas').set('x-uid', 'vendedor').expect(200);
    expect(lista.body.map((t: any) => t.nombre)).toEqual(['Transportes Pérez']);
    await request(ctx.app).post('/api/logistica/transportistas').set('x-uid', 'vendedor').send({ nombre: 'Nuevo' }).expect(403);
    await request(ctx.app).patch('/api/logistica/transportistas/t1').set('x-uid', 'vendedor').send({ activo: false }).expect(403);
    expect(ctx.db._todos('transportistas')).toHaveLength(1);
    expect(ctx.db._leer('transportistas', 't1').activo).toBe(true);
  });

  it('invitados y usuarios borrados no entran aunque tengan la casilla', async () => {
    await request(ctx.app).get('/api/logistica/transportistas').set('x-uid', 'invitado').expect(403);
    await request(ctx.app).post('/api/logistica/transportistas').set('x-uid', 'invitado').send({ nombre: 'X' }).expect(403);
    await request(ctx.app).get('/api/logistica/transportistas').set('x-uid', 'borrado').expect(403);
    await request(ctx.app).get('/api/logistica/transportistas').set('x-uid', 'desconocido').expect(403);
  });

  it('el responsable logístico crea, renombra y desactiva; no se repiten nombres', async () => {
    const creado = await request(ctx.app).post('/api/logistica/transportistas').set('x-uid', 'responsable').send({ nombre: '  Grúas   Norte ' }).expect(200);
    expect(creado.body).toMatchObject({ nombre: 'Grúas Norte', activo: true });
    await request(ctx.app).post('/api/logistica/transportistas').set('x-uid', 'admin').send({ nombre: 'gruas norte' }).expect(409);
    await request(ctx.app).post('/api/logistica/transportistas').set('x-uid', 'admin').send({ nombre: '' }).expect(400);
    const editado = await request(ctx.app).patch('/api/logistica/transportistas/t1').set('x-uid', 'admin').send({ activo: false }).expect(200);
    expect(editado.body.activo).toBe(false);
    await request(ctx.app).patch('/api/logistica/transportistas/nope').set('x-uid', 'admin').send({ activo: false }).expect(404);
  });

  it('si no se pueden leer los permisos, deniega (falla cerrado)', async () => {
    const roto = montar({ fallarLectura: true });
    await request(roto.app).get('/api/logistica/transportistas').set('x-uid', 'admin').expect(503);
  });

  it('respeta la matriz de permisos: sin «Ver Logística» no entra', async () => {
    const sinPermiso = montar({ permisos: { vendedor: { view_logistica: false } } });
    await request(sinPermiso.app).get('/api/logistica/transportistas').set('x-uid', 'vendedor').expect(403);
  });
});
