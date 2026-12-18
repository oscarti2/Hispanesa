// @vitest-environment node
// Fase 5: confirmar recepción (orden + coche en una transacción) y reabrir.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { crearOrden, confirmarRecepcion, corregirRecepcion, reabrirOrden, listarUsuariosApp, listarOrdenes } from '../../server/logisticaService';
import { asignarTransporte } from '../../server/viajesService';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica, diaEnEspana } from '../../lib/logistica';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const dia = '2026-12-14';
const trasDia = new Date(Date.UTC(2026, 11, 14, 16));
const solicitante = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };
const otro = { id: 'u2', role: 'empleado', nombre: 'Otro' };
const invitado = { id: 'u9', role: 'invitado', nombre: 'Invitado' };
const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, nombre: 'Resp' };

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' } },
  transportistas: { t1: { nombre: 'Trans Uno', activo: true } },
  users: {
    u1: { username: 'Vendedor', role: 'vendedor' },
    u2: { username: 'Otro', role: 'empleado' },
    u3: { username: 'Baja', role: 'vendedor', deleted: true },
    u9: { username: 'Invitado', role: 'invitado' },
  },
  vehicles: {
    propio: {
      plate: '1234ABC', brand_model: 'TOYOTA C-HR', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', location: 'CAMPA BURGOS',
      car_type: 'COMPRA', entity_type: 'vehiculo', manually_modified_fields: ['km'], vehicle_history: [{ date: '2026-01-01', changes: { km: { old: 1, new: 2 } } }],
    },
  },
});
const COCHE = { km: 12500, km_foto: 'https://fotos.test/km.jpg', llaves: '2 Llaves', llaves_foto: 'https://fotos.test/llaves.jpg', libros: 'ok', libros_foto: 'https://fotos.test/libros.jpg' };
const alta = { vehiculo_id: 'propio', matricula: '1234ABC', motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' };

describe('Logística: confirmar recepción', () => {
  let db: ReturnType<typeof base>;
  let id: string;
  beforeEach(async () => {
    db = base();
    id = (await crearOrden(db, alta, solicitante, ahora)).id;
  });

  it('una orden solicitada (sin transporte) no se puede cerrar', async () => {
    await expect(confirmarRecepcion(db, id, {}, otro, trasDia)).rejects.toMatchObject({ status: 409 });
    expect(db._leer('vehicles', 'propio').ubicacion).toBe('CAMPA BURGOS');
  });

  it('cualquier usuario de Logística cierra una asignada: orden recibida y coche en el destino en la misma operación', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    const r = await confirmarRecepcion(db, id, { ...COCHE, observaciones: ' Sin golpes ' }, otro, trasDia);
    expect(r.orden).toMatchObject({
      estado: 'recibido', cerrado_por_uid: 'u2', cerrado_por_nombre: 'Otro', receptor_uid: 'u2', receptor_nombre: 'Otro',
      observaciones_recepcion: 'Sin golpes', ubicacion_coche_antes: 'CAMPA BURGOS', fecha_recepcion: trasDia.toISOString(),
    });
    const coche = db._leer('vehicles', 'propio');
    expect(coche.ubicacion).toBe('M45');
    expect(coche.location).toBe('M45');
    expect(coche.manually_modified_fields).toEqual(['km', 'ubicacion']);
    expect(coche.ultimo_movimiento).toMatchObject({ orden_id: id, tipo: 'recepcion', origen: 'CAMPA BURGOS', destino: 'M45', receptor_nombre: 'Otro' });
    expect(coche.vehicle_history).toHaveLength(2);
    expect(coche.vehicle_history[1]).toMatchObject({ user_id: 'u2', changes: { ubicacion: { old: 'CAMPA BURGOS', new: 'M45' } } });
    expect(coche.vehicle_history[1].changes.traslado_logistica.new).toContain('recibida en M45');
    expect(r.historial.map((h) => h.accion)).toEqual(['creada', 'asignada', 'recibida']);
    // Pasa a Realizados
    expect((await listarOrdenes(db, 'recibidas')).map((o) => o.id)).toEqual([id]);
    expect(await listarOrdenes(db, 'pendientes')).toEqual([]);
    // No se cierra dos veces
    await expect(confirmarRecepcion(db, id, {}, otro, trasDia)).rejects.toMatchObject({ status: 409 });
  });

  it('el receptor puede ser otro usuario u «Otra persona»; se guarda aparte de quien cierra', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    await expect(confirmarRecepcion(db, id, { ...COCHE, receptor_uid: 'u3' }, otro, trasDia)).rejects.toMatchObject({ status: 404 });
    await expect(confirmarRecepcion(db, id, { otra_persona: true, receptor_nombre: '  ' }, otro, trasDia)).rejects.toThrow('nombre');
    const r = await confirmarRecepcion(db, id, { ...COCHE, receptor_uid: 'u1' }, otro, trasDia);
    expect(r.orden).toMatchObject({ cerrado_por_uid: 'u2', receptor_uid: 'u1', receptor_nombre: 'Vendedor' });

    const db2 = base();
    const id2 = (await crearOrden(db2, alta, solicitante, ahora)).id;
    await asignarTransporte(db2, id2, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    const r2 = await confirmarRecepcion(db2, id2, { ...COCHE, otra_persona: true, receptor_nombre: 'Juan del taller' }, otro, trasDia);
    expect(r2.orden).toMatchObject({ cerrado_por_uid: 'u2', receptor_uid: null, receptor_nombre: 'Juan del taller' });
  });

  it('la fecha no puede ser futura ni anterior al día de transporte; se puede poner antes que ahora', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    const futuro = new Date(trasDia.getTime() + 60 * 60_000).toISOString();
    await expect(confirmarRecepcion(db, id, { fecha_recepcion: futuro }, otro, trasDia)).rejects.toThrow('futura');
    await expect(confirmarRecepcion(db, id, { fecha_recepcion: '2026-12-13T18:00:00.000Z' }, otro, trasDia)).rejects.toThrow('anterior al día de transporte');
    const antes = '2026-12-14T08:30:00.000Z';
    const r = await confirmarRecepcion(db, id, { ...COCHE, fecha_recepcion: antes }, otro, trasDia);
    expect(r.orden.fecha_recepcion).toBe(antes);
    expect(r.orden.fecha_cierre).toBe(trasDia.toISOString());
  });

  it('antes del día de transporte no se puede confirmar; ese mismo día, sí', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    const víspera = new Date(Date.UTC(2026, 11, 13, 22, 30)); // 13/12 a las 23:30 en España
    await expect(confirmarRecepcion(db, id, COCHE, otro, víspera)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('a partir del día de transporte (14/12/2026)') });
    expect(db._leer('vehicles', 'propio').ubicacion).toBe('CAMPA BURGOS');
    const primeraHora = new Date(Date.UTC(2026, 11, 13, 23, 5)); // 14/12 a las 00:05 en España
    const r = await confirmarRecepcion(db, id, COCHE, otro, primeraHora);
    expect(r.orden.estado).toBe('recibido');
  });

  it('exige km, llaves y libros (las fotos, por ahora, opcionales); se guardan en la orden y los km pasan a la ficha', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    await expect(confirmarRecepcion(db, id, {}, otro, trasDia)).rejects.toThrow('Falta: Kilómetros, Juegos de llaves, Libros de documentación (OK / KO).');
    await expect(confirmarRecepcion(db, id, { ...COCHE, llaves: '7 Llaves' }, otro, trasDia)).rejects.toThrow('Juegos de llaves');
    await expect(confirmarRecepcion(db, id, { ...COCHE, km_foto: 'javascript:alert(1)' }, otro, trasDia)).rejects.toThrow('Foto del cuentakilómetros');
    await expect(confirmarRecepcion(db, id, { ...COCHE, km: -5 }, otro, trasDia)).rejects.toThrow('Kilómetros');
    expect(db._leer('ordenes_transporte', id).estado).toBe('asignado');
    const r = await confirmarRecepcion(db, id, { ...COCHE, km: '12500.4' }, otro, trasDia);
    expect(r.orden.recepcion_coche).toEqual({ ...COCHE, km: 12500 });
    const coche = db._leer('vehicles', 'propio');
    expect(coche.km).toBe(12500);
    expect(coche.vehicle_history[1].changes.km).toEqual({ old: null, new: 12500 });
    const recibida = r.historial.find((h) => h.accion === 'recibida')!;
    expect(recibida.cambios).toEqual(expect.arrayContaining([
      { campo: 'km', anterior: null, nuevo: 12500 }, { campo: 'llaves', anterior: null, nuevo: '2 Llaves' }, { campo: 'libros', anterior: null, nuevo: 'OK' },
    ]));
    // Al reabrir se quitan de la orden (el coche conserva los km leídos)
    const re = await reabrirOrden(db, id, { motivo: 'error' }, responsable, trasDia);
    expect(re.orden.recepcion_coche).toBeNull();
    expect(db._leer('vehicles', 'propio').km).toBe(12500);
    // Sin fotos también se puede recibir
    const sinFotos = await confirmarRecepcion(db, id, { km: 13000, llaves: '1 Llave', libros: 'ko' }, otro, trasDia);
    expect(sinFotos.orden.recepcion_coche).toEqual({ km: 13000, km_foto: '', llaves: '1 Llave', llaves_foto: '', libros: 'ko', libros_foto: '' });
  });

  it('un invitado no puede cerrar', async () => {
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    await expect(confirmarRecepcion(db, id, {}, invitado, trasDia)).rejects.toMatchObject({ status: 403 });
  });
});

describe('Logística: reabrir', () => {
  let db: ReturnType<typeof base>;
  let id: string;
  beforeEach(async () => {
    db = base();
    id = (await crearOrden(db, alta, solicitante, ahora)).id;
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    await confirmarRecepcion(db, id, COCHE, otro, trasDia);
  });

  it('solo el responsable o un Súper-Admin, con motivo; la orden vuelve a asignada y el coche a su ubicación anterior', async () => {
    await expect(reabrirOrden(db, id, { motivo: 'error' }, otro, trasDia)).rejects.toMatchObject({ status: 403 });
    await expect(reabrirOrden(db, id, { motivo: '' }, responsable, trasDia)).rejects.toThrow('motivo');
    const r = await reabrirOrden(db, id, { motivo: 'Se confirmó por error' }, responsable, trasDia);
    expect(r.orden).toMatchObject({ estado: 'asignado', receptor_nombre: null, cerrado_por_uid: null, motivo_reapertura: 'Se confirmó por error', reabierto_por_uid: 'r1', transportista_id: 't1' });
    const coche = db._leer('vehicles', 'propio');
    expect(coche.ubicacion).toBe('CAMPA BURGOS');
    expect(coche.location).toBe('CAMPA BURGOS');
    expect(coche.ultimo_movimiento).toMatchObject({ tipo: 'reapertura', origen: 'M45', destino: 'CAMPA BURGOS' });
    expect(coche.vehicle_history).toHaveLength(3);
    expect(r.historial.map((h) => h.accion)).toEqual(['creada', 'asignada', 'recibida', 'reabierta']);
    // Y se puede volver a cerrar
    const otra = await confirmarRecepcion(db, id, COCHE, otro, trasDia);
    expect(otra.orden.estado).toBe('recibido');
    expect(db._leer('vehicles', 'propio').ubicacion).toBe('M45');
  });

  it('si el coche se ha movido desde la recepción, no se reabre', async () => {
    db._leer('vehicles', 'propio');
    await db.collection('vehicles').doc('propio').update({ ubicacion: 'TOYOTA RIVAS', location: 'TOYOTA RIVAS' });
    await expect(reabrirOrden(db, id, { motivo: 'x' }, responsable, trasDia)).rejects.toMatchObject({ status: 409 });
    expect((await listarOrdenes(db, 'recibidas'))).toHaveLength(1);
  });
});

describe('Logística: corregir una recepción', () => {
  let db: ReturnType<typeof base>;
  let id: string;
  const despues = new Date(Date.UTC(2026, 11, 15, 9));
  beforeEach(async () => {
    db = base();
    id = (await crearOrden(db, alta, solicitante, ahora)).id;
    await asignarTransporte(db, id, { transportista_id: 't1', dia_transporte: dia }, responsable, ahora);
    await confirmarRecepcion(db, id, { ...COCHE, observaciones: 'Sin golpes' }, otro, trasDia);
  });
  const corregido = (cambios: Record<string, any> = {}) => ({ ...COCHE, observaciones: 'Sin golpes', fecha_recepcion: trasDia.toISOString(), motivo: 'Km mal tecleados', ...cambios });

  it('quien la confirmó la corrige con motivo: cambia la orden, los km de la ficha y queda en el historial', async () => {
    const r = await corregirRecepcion(db, id, corregido({ km: 12650, llaves: '1 Llave', km_foto: '/api/gemini/view-image?path=uploads%2Fkm.jpg', llaves_foto: '' }), otro, despues);
    expect(r.orden).toMatchObject({ estado: 'recibido', recepcion_corregida_por_uid: 'u2', ubicacion_coche_antes: 'CAMPA BURGOS' });
    expect(r.orden.recepcion_coche).toMatchObject({ km: 12650, llaves: '1 Llave', llaves_foto: '', km_foto: '/api/gemini/view-image?path=uploads%2Fkm.jpg' });
    const coche = db._leer('vehicles', 'propio');
    expect(coche.km).toBe(12650);
    expect(coche.ubicacion).toBe('M45');
    expect(coche.vehicle_history.at(-1).changes.km).toEqual({ old: 12500, new: 12650 });
    const entrada = r.historial.find((h: any) => h.accion === 'recepcion_corregida');
    expect(entrada.cambios.map((c: any) => c.campo)).toEqual(['km', 'llaves', 'km_foto', 'llaves_foto', 'motivo_correccion']);
  });

  it('aplica las mismas reglas que la recepción, y pide motivo y algún cambio', async () => {
    await expect(corregirRecepcion(db, id, corregido({ motivo: '' }), otro, despues)).rejects.toThrow('Indica el motivo de la corrección.');
    await expect(corregirRecepcion(db, id, corregido({ km: '', libros: '' }), otro, despues)).rejects.toThrow('Falta: Kilómetros, Libros de documentación (OK / KO).');
    await expect(corregirRecepcion(db, id, corregido({ fecha_recepcion: '2026-12-13T10:00:00.000Z' }), otro, despues)).rejects.toThrow('anterior al día de transporte');
    await expect(corregirRecepcion(db, id, corregido({ fecha_recepcion: '2026-12-20T10:00:00.000Z' }), otro, despues)).rejects.toThrow('no puede ser futura');
    await expect(corregirRecepcion(db, id, corregido({ km_foto: 'javascript:alert(1)' }), otro, despues)).rejects.toThrow('No se ha podido leer');
    await expect(corregirRecepcion(db, id, corregido(), otro, despues)).rejects.toThrow('No has cambiado ningún dato de la recepción.');
    expect(db._leer('vehicles', 'propio').km).toBe(12500);
  });

  it('solo el responsable, un Súper-Admin o quien la confirmó; y solo si está recibida', async () => {
    await expect(corregirRecepcion(db, id, corregido({ km: 1 }), solicitante, despues)).rejects.toMatchObject({ status: 403 });
    await expect(corregirRecepcion(db, id, corregido({ observaciones: 'Un rayón' }), responsable, despues)).resolves.toBeTruthy();
    await reabrirOrden(db, id, { motivo: 'error' }, responsable, despues);
    await expect(corregirRecepcion(db, id, corregido({ km: 1 }), responsable, despues)).rejects.toMatchObject({ status: 409 });
  });

  it('si los km se han cambiado en Stock después, no los pisa', async () => {
    await db.collection('vehicles').doc('propio').update({ km: 13000 });
    await expect(corregirRecepcion(db, id, corregido({ km: 12650 }), otro, despues)).rejects.toThrow('se han cambiado en Stock después de la recepción (ahora 13000)');
    // Otros datos sí se pueden corregir
    await expect(corregirRecepcion(db, id, corregido({ libros: 'ko' }), otro, despues)).resolves.toBeTruthy();
    expect(db._leer('vehicles', 'propio').km).toBe(13000);
  });
});

describe('Logística: usuarios para elegir receptor', () => {
  it('lista usuarios activos sin invitados', async () => {
    expect(await listarUsuariosApp(base())).toEqual([{ id: 'u2', nombre: 'Otro' }, { id: 'u1', nombre: 'Vendedor' }]);
  });
});

describe('API Logística: recepción y reapertura por petición directa', () => {
  it('nadie cierra una solicitada; un usuario normal cierra una asignada pero no puede reabrir', async () => {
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
    const hoy = diaEnEspana(Date.now());
    const futuro = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const id = (await request(app).post('/api/logistica/ordenes').set('x-uid', 'vend').send({ ...alta, fecha_limite: futuro }).expect(200)).body.id;
    await request(app).post(`/api/logistica/ordenes/${id}/recibir`).set('x-uid', 'resp').send({}).expect(409);
    await request(app).post(`/api/logistica/ordenes/${id}/asignar`).set('x-uid', 'resp').send({ transportista_id: 't1', dia_transporte: hoy }).expect(200);
    await request(app).post(`/api/logistica/ordenes/${id}/recibir`).send({}).expect(401);
    await request(app).post(`/api/logistica/ordenes/${id}/recibir`).set('x-uid', 'cli').send({}).expect(403);
    const ok = await request(app).post(`/api/logistica/ordenes/${id}/recibir`).set('x-uid', 'vend').send({ ...COCHE, observaciones: 'ok' }).expect(200);
    expect(ok.body.orden).toMatchObject({ estado: 'recibido', cerrado_por_uid: 'vend' });
    await request(app).post(`/api/logistica/ordenes/${id}/reabrir`).set('x-uid', 'vend').send({ motivo: 'x' }).expect(403);
    await request(app).post(`/api/logistica/ordenes/${id}/reabrir`).set('x-uid', 'resp').send({ motivo: 'x' }).expect(200);
    await request(app).get('/api/logistica/usuarios').set('x-uid', 'cli').expect(403);
  });
});
