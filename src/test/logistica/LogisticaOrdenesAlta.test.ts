// @vitest-environment node
// Alta y listado de órdenes de transporte, contra una base en memoria y por HTTP.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { listarVehiculosTrasladables, crearOrden, listarOrdenes } from '../../server/logisticaService';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica } from '../../lib/logistica';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const vendedor = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' }, c: { name: 'TOYOTA RIVAS' } },
  vehicles: {
    propio: { plate: '1234ABC', brand_model: 'TOYOTA C-HR 1.8 HYBRID', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', car_type: 'COMPRA', entity_type: 'vehiculo' },
    conFeatures: { plate: '5555KLM', brand_model: 'X', car_features: { brand: 'LEXUS', model: 'UX 250h' }, sociedad: 'MOTORBAFER', ubicacion: 'M45', car_type: 'COMPRA', entity_type: 'vehiculo' },
    ayvens: { plate: '2222BBB', brand_model: 'SEAT ARONA', sociedad: 'AYVENS', location: 'Ayvens - Leganés', car_type: 'ALD', entity_type: 'vehiculo' },
    vendido: { plate: '3333CCC', brand_model: 'TOYOTA YARIS', sociedad: 'AUTOBAFER', estado_venta: 'Vendido', car_type: 'COMPRA', entity_type: 'vehiculo' },
    dup1: { plate: '4444DDD', brand_model: 'A', sociedad: 'AUTOBAFER', car_type: 'COMPRA', entity_type: 'vehiculo' },
    dup2: { plate: '4444 DDD', brand_model: 'A', sociedad: 'AUTOBAFER', car_type: 'COMPRA', entity_type: 'vehiculo' },
  },
});

const alta = (extra: Record<string, any> = {}) => ({
  vehiculo_id: 'propio', matricula: '1234abc', motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15', ...extra,
});

describe('Logística: coches para el selector', () => {
  let db: ReturnType<typeof base>;
  beforeEach(() => { db = base(); });

  it('lista solo coches propios en Stock, con sus datos, y las ubicaciones del catálogo', async () => {
    const r = await listarVehiculosTrasladables(db);
    expect(r.vehiculos.map((v) => v.matricula)).toEqual(['1234ABC', '4444DDD', '4444DDD', '5555KLM']);
    expect(r.vehiculos[0]).toEqual({ id: 'propio', matricula: '1234ABC', marca: 'TOYOTA', modelo: 'C-HR 1.8 HYBRID', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', orden_pendiente_id: null, repetida: false });
    const lexus = r.vehiculos.find((v) => v.id === 'conFeatures')!;
    expect([lexus.marca, lexus.modelo]).toEqual(['LEXUS', 'UX 250h']);
    expect(r.vehiculos.filter((v) => v.repetida).map((v) => v.id)).toEqual(['dup1', 'dup2']);
    expect(r.ubicaciones).toEqual(['CAMPA BURGOS', 'M45', 'TOYOTA RIVAS']);
  });
});

describe('Logística: alta de orden', () => {
  let db: ReturnType<typeof base>;
  beforeEach(() => { db = base(); });

  it('crea la orden en «solicitado» con los datos del coche, el solicitante y su historial', async () => {
    const o = await crearOrden(db, alta(), vendedor, ahora);
    expect(o).toMatchObject({
      vehiculo_id: 'propio', matricula: '1234ABC', marca: 'TOYOTA', color: 'BLANCO',
      ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45', motivo: 'venta', estado: 'solicitado',
      solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: ahora.toISOString(),
    });
    const guardada = db._leer('ordenes_transporte', o.id);
    expect(guardada.fecha_limite).toBeInstanceOf(Date);
    expect(guardada.fecha_solicitud).toBeInstanceOf(Date);
    const hist = db._todos('ordenes_transporte_historial');
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ orden_id: o.id, uid: 'u1', accion: 'creada' });
    expect(db._leer('vehicles', 'propio').ubicacion).toBe('CAMPA BURGOS');
  });

  it('bloquea una segunda orden pendiente del mismo coche y la búsqueda la enlaza', async () => {
    const o = await crearOrden(db, alta(), vendedor, ahora);
    await expect(crearOrden(db, alta({ ubicacion_destino: 'TOYOTA RIVAS' }), vendedor, ahora)).rejects.toMatchObject({ status: 409 });
    const r = await listarVehiculosTrasladables(db);
    expect(r.vehiculos.find((v) => v.id === 'propio')!.orden_pendiente_id).toBe(o.id);
  });

  it('valida destino del catálogo, fecha límite y coche propio en el servidor', async () => {
    await expect(crearOrden(db, alta({ ubicacion_destino: 'OTRA' }), vendedor, ahora)).rejects.toThrow('catálogo');
    await expect(crearOrden(db, alta({ ubicacion_destino: 'CAMPA BURGOS' }), vendedor, ahora)).rejects.toThrow('ubicación actual');
    await expect(crearOrden(db, alta({ fecha_limite: '2026-12-11' }), vendedor, ahora)).rejects.toThrow('anterior a hoy');
    await expect(crearOrden(db, alta({ vehiculo_id: 'ayvens', matricula: '2222BBB' }), vendedor, ahora)).rejects.toThrow('propios');
    await expect(crearOrden(db, alta({ matricula: '0000XXX' }), vendedor, ahora)).rejects.toThrow('no coincide');
    await expect(crearOrden(db, alta({ vehiculo_id: 'dup1', matricula: '4444DDD' }), vendedor, ahora)).rejects.toThrow('repetida');
    await expect(crearOrden(db, alta({ vehiculo_id: 'vendido', matricula: '3333CCC' }), vendedor, ahora)).rejects.toThrow('no está en Stock');
    await expect(crearOrden(db, alta(), { id: 'x', role: 'invitado', nombre: 'C' }, ahora)).rejects.toBeInstanceOf(ErrorLogistica);
    expect(db._todos('ordenes_transporte')).toHaveLength(0);
  });

  it('lista las pendientes por fecha límite, la más urgente primero', async () => {
    await crearOrden(db, alta({ fecha_limite: '2026-12-20' }), vendedor, ahora);
    await crearOrden(db, alta({ vehiculo_id: 'conFeatures', matricula: '5555KLM', ubicacion_destino: 'CAMPA BURGOS', fecha_limite: '2026-12-13' }), vendedor, ahora);
    const l = await listarOrdenes(db, 'pendientes');
    expect(l.map((o) => o.matricula)).toEqual(['5555KLM', '1234ABC']);
    expect(await listarOrdenes(db, 'recibidas')).toEqual([]);
  });
});

describe('API Logística: órdenes por HTTP', () => {
  it('un usuario sin acceso no puede crear órdenes; uno con acceso sí', async () => {
    const db = base();
    const usuarios: Record<string, any> = { vend: { role: 'vendedor', username: 'Vend' }, cli: { role: 'invitado', username: 'Cli' } };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { const uid = req.header('x-uid'); if (uid) (req as any).user = { uid }; next(); });
    registerLogisticaRoutes(app, {
      ...crearMiddlewaresLogistica((async (col: string, id: string) =>
        col === 'settings' ? { exists: false, data: () => null } : { exists: !!usuarios[id], data: () => usuarios[id] }) as any),
      logisticaHandler: (fn) => async (req, res) => {
        try { res.json(await fn(db, req)); } catch (err: any) {
          if (err instanceof ErrorLogistica) return res.status(err.status).json({ error: err.message });
          res.status(500).json({ error: String(err?.message) });
        }
      },
    });
    const futuro = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    await request(app).post('/api/logistica/ordenes').set('x-uid', 'cli').send(alta({ fecha_limite: futuro })).expect(403);
    const ok = await request(app).post('/api/logistica/ordenes').set('x-uid', 'vend').send(alta({ fecha_limite: futuro })).expect(200);
    expect(ok.body).toMatchObject({ estado: 'solicitado', solicitante_uid: 'vend', solicitante_nombre: 'Vend' });
    const lista = await request(app).get('/api/logistica/ordenes?vista=pendientes').set('x-uid', 'vend').expect(200);
    expect(lista.body).toHaveLength(1);
    const coches = await request(app).get('/api/logistica/vehiculos').set('x-uid', 'vend').expect(200);
    expect(coches.body.vehiculos.some((v: any) => v.matricula === '2222BBB')).toBe(false);
    await request(app).get('/api/logistica/vehiculos').set('x-uid', 'cli').expect(403);
  });
});
