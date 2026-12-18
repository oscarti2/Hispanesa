// @vitest-environment node
// Viajes: toda orden asignada va en un viaje (V-AAAA-NNNN). Asignar a uno existente o nuevo, cambiar
// de viaje, cancelar la última orden (anula el viaje), cambiar el viaje (se traslada a las órdenes),
// estado automático y recibir el viaje entero.
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { crearOrden, confirmarRecepcion, obtenerOrden } from '../../server/logisticaService';
import {
  asignarTransporte, cancelarOrden, editarViaje, listarViajes, obtenerViaje, recibirViaje, ULTIMA_ORDEN_VIAJE,
} from '../../server/viajesService';
import { registerLogisticaRoutes, crearMiddlewaresLogistica } from '../../server/routes/logisticaRoutes';
import { ErrorLogistica } from '../../lib/logistica';
import { avisosAsignacion, estadoViaje, numeroViaje, validarCapacidad } from '../../lib/viajes';
import { crearFakeDb } from './fakeDb';

const ahora = new Date(Date.UTC(2026, 11, 12, 10));
const elDia = new Date(Date.UTC(2026, 11, 14, 16)); // 14/12 por la tarde
const solicitante = { id: 'u1', role: 'vendedor', nombre: 'Vendedor' };
const otro = { id: 'u2', role: 'empleado', nombre: 'Otro' };
const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, nombre: 'Resp' };
const COCHE = { km: 1000, km_foto: 'https://fotos.test/k.jpg', llaves: '2 Llaves', llaves_foto: 'https://fotos.test/l.jpg', libros: 'ok', libros_foto: 'https://fotos.test/b.jpg' };

const coche = (plate: string, vin: string, ubicacion = 'CAMPA BURGOS') => ({
  plate, vin, brand_model: 'TOYOTA C-HR', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion, location: ubicacion,
  car_type: 'COMPRA', entity_type: 'vehiculo',
});

const base = () => crearFakeDb({
  ubicaciones: { a: { name: 'CAMPA BURGOS' }, b: { name: 'M45' }, c: { name: 'TOYOTA RIVAS' } },
  transportistas: { t1: { nombre: 'Trans Uno', activo: true }, t2: { nombre: 'Trans Dos', activo: true }, t3: { nombre: 'Baja', activo: false } },
  users: { u1: { username: 'Vendedor', role: 'vendedor' }, u2: { username: 'Otro', role: 'empleado' } },
  vehicles: { c1: coche('1111AAA', 'VIN1'), c2: coche('2222BBB', 'VIN2'), c3: coche('3333CCC', 'VIN3', 'TOYOTA RIVAS') },
});

const nuevaOrden = async (db: any, vehiculo: string, matricula: string, destino = 'M45') =>
  (await crearOrden(db, { vehiculo_id: vehiculo, matricula, motivo: 'venta', ubicacion_destino: destino, fecha_limite: '2026-12-20' }, solicitante, ahora)).id;

const NUEVO = { origen: 'CAMPA BURGOS', destino: 'M45', fecha: '2026-12-14', transportista_id: 't1', capacidad: 2 };

describe('Viajes: reglas compartidas', () => {
  it('número V-AAAA-NNNN, capacidad opcional entre 1 y 99', () => {
    expect(numeroViaje(2026, 7)).toBe('V-2026-0007');
    expect(validarCapacidad('')).toBeNull();
    expect(validarCapacidad('8')).toBe(8);
    expect(() => validarCapacidad(0)).toThrow('capacidad');
    expect(() => validarCapacidad(2.5)).toThrow('capacidad');
  });

  it('estado automático: pendiente, en curso (llega el día o algún coche), realizado y anulado', () => {
    const v = { fecha: '2026-12-14T12:00:00.000Z' };
    const antes = Date.UTC(2026, 11, 13, 10);
    expect(estadoViaje(v, [{ estado: 'asignado' }], antes)).toBe('pendiente');
    expect(estadoViaje(v, [{ estado: 'asignado' }], elDia.getTime())).toBe('en_curso');
    expect(estadoViaje(v, [{ estado: 'recibido' }, { estado: 'asignado' }], antes)).toBe('en_curso');
    expect(estadoViaje(v, [{ estado: 'recibido' }, { estado: 'cancelado' }], antes)).toBe('realizado');
    expect(estadoViaje({ ...v, anulado: true }, [], antes)).toBe('anulado');
  });

  it('avisos que no bloquean: otro origen, otro destino, capacidad superada', () => {
    const v = { origen: 'CAMPA BURGOS', destino: 'M45', capacidad: 1 };
    expect(avisosAsignacion(v, { ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45' }, 0)).toEqual([]);
    const avisos = avisosAsignacion(v, { ubicacion_origen: 'TOYOTA RIVAS', ubicacion_destino: 'TOYOTA RIVAS' }, 1);
    expect(avisos).toHaveLength(3);
    expect(avisos[0]).toContain('TOYOTA RIVAS');
    expect(avisos[2]).toContain('llevaría 2');
  });
});

describe('Viajes: asignar', () => {
  let db: ReturnType<typeof base>;
  let o1: string, o2: string, o3: string;
  beforeEach(async () => {
    db = base();
    o1 = await nuevaOrden(db, 'c1', '1111AAA');
    o2 = await nuevaOrden(db, 'c2', '2222BBB');
    o3 = await nuevaOrden(db, 'c3', '3333CCC', 'CAMPA BURGOS');
  });

  it('nuevo viaje con número correlativo; la orden toma su transportista y su día', async () => {
    const r = await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora);
    expect(r.orden).toMatchObject({ estado: 'asignado', viaje_numero: 'V-2026-0001', transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2026-12-14T12:00:00.000Z' });
    expect(r.historial.find((h) => h.accion === 'asignada')!.cambios).toEqual(expect.arrayContaining([{ campo: 'viaje_numero', anterior: null, nuevo: 'V-2026-0001' }]));
    const r2 = await asignarTransporte(db, o3, { nuevo_viaje: { ...NUEVO, origen: 'TOYOTA RIVAS', destino: 'CAMPA BURGOS' } }, responsable, ahora);
    expect(r2.orden.viaje_numero).toBe('V-2026-0002');
    expect(db._leer('contadores', 'viajes-2026')).toMatchObject({ ultimo: 2 });
    expect(db._leer('viajes', r.orden.viaje_id)).toMatchObject({ numero: 'V-2026-0001', origen: 'CAMPA BURGOS', destino: 'M45', capacidad: 2, anulado: false, creado_por_uid: 'r1' });
  });

  it('a un viaje existente; solo responsables; ni anulado ni realizado; no antes de la solicitud', async () => {
    const viajeId = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await expect(asignarTransporte(db, o2, { viaje_id: viajeId }, solicitante, ahora)).rejects.toMatchObject({ status: 403 });
    const r = await asignarTransporte(db, o2, { viaje_id: viajeId }, responsable, ahora);
    expect(r.orden).toMatchObject({ viaje_id: viajeId, viaje_numero: 'V-2026-0001', transportista_nombre: 'Trans Uno' });
    await expect(asignarTransporte(db, o3, { viaje_id: 'nada' }, responsable, ahora)).rejects.toMatchObject({ status: 404 });
    await expect(asignarTransporte(db, o3, { nuevo_viaje: { ...NUEVO, transportista_id: 't3' } }, responsable, ahora)).rejects.toThrow('desactivado');
    await expect(asignarTransporte(db, o3, { nuevo_viaje: { ...NUEVO, fecha: '2026-12-01' } }, responsable, ahora)).rejects.toThrow('anterior a la fecha de solicitud');
    await expect(asignarTransporte(db, o3, { nuevo_viaje: { ...NUEVO, destino: 'CAMPA BURGOS' } }, responsable, ahora)).rejects.toThrow('mismo');
    await expect(asignarTransporte(db, o3, { nuevo_viaje: { ...NUEVO, origen: 'MARTE' } }, responsable, ahora)).rejects.toThrow('catálogo');
    // Realizado: llegan los dos coches
    await confirmarRecepcion(db, o1, COCHE, otro, elDia);
    await confirmarRecepcion(db, o2, COCHE, otro, elDia);
    await expect(asignarTransporte(db, o3, { viaje_id: viajeId }, responsable, elDia)).rejects.toThrow('realizado');
  });

  it('cambiar de viaje: si el anterior se queda vacío pide confirmación y lo anula', async () => {
    const v1 = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    const v2 = (await asignarTransporte(db, o2, { nuevo_viaje: { ...NUEVO, transportista_id: 't2' } }, responsable, ahora)).orden.viaje_id;
    await expect(asignarTransporte(db, o1, { viaje_id: v2 }, responsable, ahora)).rejects.toMatchObject({ status: 409, codigo: ULTIMA_ORDEN_VIAJE });
    expect(db._leer('ordenes_transporte', o1).viaje_id).toBe(v1);
    const r = await asignarTransporte(db, o1, { viaje_id: v2, anular_viaje: true }, responsable, ahora);
    expect(r.orden).toMatchObject({ viaje_id: v2, transportista_nombre: 'Trans Dos' });
    expect(r.historial.find((h) => h.accion === 'reasignada')!.cambios).toEqual(expect.arrayContaining([
      { campo: 'viaje_numero', anterior: 'V-2026-0001', nuevo: 'V-2026-0002' },
      { campo: 'transportista_nombre', anterior: 'Trans Uno', nuevo: 'Trans Dos' },
    ]));
    expect(db._leer('viajes', v1)).toMatchObject({ anulado: true, anulado_por_uid: 'r1' });
    // Volver al mismo viaje no cambia nada
    const igual = await asignarTransporte(db, o1, { viaje_id: v2 }, responsable, ahora);
    expect(igual.historial.filter((h) => h.accion === 'reasignada')).toHaveLength(1);
  });
});

describe('Viajes: cancelar órdenes', () => {
  it('se cancelan una a una; la última pide confirmación y anula el viaje', async () => {
    const db = base();
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const o2 = await nuevaOrden(db, 'c2', '2222BBB');
    const v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await asignarTransporte(db, o2, { viaje_id: v }, responsable, ahora);
    await cancelarOrden(db, o1, { motivo: 'vendido' }, responsable, ahora);
    expect(db._leer('viajes', v).anulado).toBe(false);
    await expect(cancelarOrden(db, o2, { motivo: 'tampoco' }, responsable, ahora)).rejects.toMatchObject({ status: 409, codigo: ULTIMA_ORDEN_VIAJE });
    expect(db._leer('ordenes_transporte', o2).estado).toBe('asignado');
    const r = await cancelarOrden(db, o2, { motivo: 'tampoco', anular_viaje: true }, responsable, ahora);
    expect(r.orden.estado).toBe('cancelado');
    expect(db._leer('viajes', v).anulado).toBe(true);
    expect((await listarViajes(db, 'anulados', ahora)).map((x: any) => x.id)).toEqual([v]);
    expect(await listarViajes(db, 'abiertos', ahora)).toEqual([]);
  });

  it('si en el viaje queda un coche ya recibido, no se anula: queda realizado', async () => {
    const db = base();
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const o2 = await nuevaOrden(db, 'c2', '2222BBB');
    const v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await asignarTransporte(db, o2, { viaje_id: v }, responsable, ahora);
    await confirmarRecepcion(db, o1, COCHE, otro, elDia);
    await cancelarOrden(db, o2, { motivo: 'no llegó a cargarse' }, responsable, elDia);
    expect((await listarViajes(db, 'realizados', elDia)).map((x: any) => [x.id, x.total, x.recibidas])).toEqual([[v, 1, 1]]);
  });
});

describe('Viajes: cambiar el viaje', () => {
  it('la fecha y el transportista pasan a sus órdenes asignadas, con historial y aviso a quien las pidió', async () => {
    const db = base();
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const o2 = await nuevaOrden(db, 'c2', '2222BBB');
    const v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await asignarTransporte(db, o2, { viaje_id: v }, responsable, ahora);
    await expect(editarViaje(db, v, { fecha: '2026-12-15' }, solicitante, ahora)).rejects.toMatchObject({ status: 403 });
    await expect(editarViaje(db, v, { fecha: '2026-12-01' }, responsable, ahora)).rejects.toThrow('anterior a la fecha de solicitud');
    const r = await editarViaje(db, v, { fecha: '2026-12-16', transportista_id: 't2', capacidad: '' }, responsable, ahora);
    expect(r.viaje).toMatchObject({ transportista_nombre: 'Trans Dos', fecha: '2026-12-16T12:00:00.000Z', capacidad: null, estado: 'pendiente', total: 2 });
    for (const id of [o1, o2]) {
      const d = await obtenerOrden(db, id);
      expect(d.orden).toMatchObject({ transportista_id: 't2', transportista_nombre: 'Trans Dos', dia_transporte: '2026-12-16T12:00:00.000Z' });
      expect(d.historial.at(-1)).toMatchObject({ accion: 'viaje_cambiado' });
    }
    const avisos = db._todos('notificaciones').filter((n: any) => n.tipo === 'viaje_cambiado');
    expect(avisos.map((n: any) => [n.destinatario_uid, n.orden_id])).toEqual([['u1', o1], ['u1', o2]]);
    expect(avisos[0].mensaje).toContain('V-2026-0001');
  });

  it('con coches ya recibidos no se cambia la fecha; anulado o realizado, nada', async () => {
    const db = base();
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const o2 = await nuevaOrden(db, 'c2', '2222BBB');
    const v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await asignarTransporte(db, o2, { viaje_id: v }, responsable, ahora);
    await confirmarRecepcion(db, o1, COCHE, otro, elDia);
    await expect(editarViaje(db, v, { fecha: '2026-12-16' }, responsable, elDia)).rejects.toThrow('no se puede cambiar la fecha');
    const r = await editarViaje(db, v, { transportista_id: 't2' }, responsable, elDia);
    // La recibida conserva su transportista; la pendiente cambia
    expect((await obtenerOrden(db, o1)).orden.transportista_nombre).toBe('Trans Uno');
    expect((await obtenerOrden(db, o2)).orden.transportista_nombre).toBe('Trans Dos');
    expect(r.viaje.estado).toBe('en_curso');
    await confirmarRecepcion(db, o2, COCHE, otro, elDia);
    await expect(editarViaje(db, v, { capacidad: 5 }, responsable, elDia)).rejects.toThrow('realizado');
  });
});

describe('Viajes: consultar y recibir entero', () => {
  let db: ReturnType<typeof base>;
  let o1: string, o2: string, v: string;
  beforeEach(async () => {
    db = base();
    o1 = await nuevaOrden(db, 'c1', '1111AAA');
    o2 = await nuevaOrden(db, 'c2', '2222BBB');
    v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
    await asignarTransporte(db, o2, { viaje_id: v }, responsable, ahora);
  });

  it('el detalle trae las órdenes con el bastidor (para la hoja de carga) y el listado, los contadores', async () => {
    const d = await obtenerViaje(db, v, ahora);
    expect(d.viaje).toMatchObject({ numero: 'V-2026-0001', estado: 'pendiente', total: 2, recibidas: 0 });
    expect(d.ordenes.map((o: any) => [o.matricula, o.bastidor, o.color])).toEqual([['1111AAA', 'VIN1', 'BLANCO'], ['2222BBB', 'VIN2', 'BLANCO']]);
    const lista = await listarViajes(db, 'abiertos', ahora);
    expect(lista).toHaveLength(1);
    expect(lista[0].ordenes.map((o: any) => o.matricula)).toEqual(['1111AAA', '2222BBB']);
  });

  it('quien recibe y la fecha una vez; cada coche con sus datos; los que faltan siguen pendientes', async () => {
    await expect(recibirViaje(db, v, { coches: [] }, otro, elDia)).rejects.toThrow('al menos un coche');
    const r = await recibirViaje(db, v, {
      otra_persona: true, receptor_nombre: 'Juan del taller', observaciones: 'Llegó el camión',
      coches: [{ orden_id: o1, ...COCHE, km: 1500 }, { orden_id: 'ajena', ...COCHE }],
    }, otro, elDia);
    expect(r.resultados).toEqual([
      { orden_id: o1, matricula: '1111AAA', ok: true },
      { orden_id: 'ajena', matricula: '', ok: false, error: 'Esta orden no es de este viaje.' },
    ]);
    expect((await obtenerOrden(db, o1)).orden).toMatchObject({ estado: 'recibido', receptor_nombre: 'Juan del taller', recepcion_coche: { km: 1500 } });
    expect((await obtenerOrden(db, o2)).orden.estado).toBe('asignado');
    expect(r.viaje).toMatchObject({ estado: 'en_curso', recibidas: 1, total: 2 });
    // Un coche con datos que faltan no se recibe, el resto sí
    const r2 = await recibirViaje(db, v, { coches: [{ orden_id: o2, ...COCHE, llaves: '' }] }, otro, elDia);
    expect(r2.resultados[0]).toMatchObject({ ok: false, error: expect.stringContaining('Juegos de llaves') });
    const r3 = await recibirViaje(db, v, { coches: [{ orden_id: o2, ...COCHE }] }, otro, elDia);
    expect(r3.viaje.estado).toBe('realizado');
  });
});

describe('API Viajes: permisos por petición directa', () => {
  it('cambiar un viaje solo el responsable; la API devuelve el código para pedir confirmación', async () => {
    const db = base();
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const v = (await asignarTransporte(db, o1, { nuevo_viaje: NUEVO }, responsable, ahora)).orden.viaje_id;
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
          if (err instanceof ErrorLogistica) return res.status(err.status).json({ error: err.message, ...(err.codigo ? { codigo: err.codigo } : {}) });
          res.status(500).json({ error: String(err?.message) });
        }
      },
    });
    await request(app).patch(`/api/logistica/viajes/${v}`).set('x-uid', 'vend').send({ capacidad: 3 }).expect(403);
    await request(app).patch(`/api/logistica/viajes/${v}`).set('x-uid', 'resp').send({ capacidad: 3 }).expect(200);
    expect((await request(app).get('/api/logistica/viajes?vista=abiertos').set('x-uid', 'vend').expect(200)).body).toHaveLength(1);
    const r = await request(app).post(`/api/logistica/ordenes/${o1}/cancelar`).set('x-uid', 'resp').send({ motivo: 'x' }).expect(409);
    expect(r.body.codigo).toBe(ULTIMA_ORDEN_VIAJE);
  });
});

describe('Viajes: ida y vuelta', () => {
  let db: ReturnType<typeof base>;
  const IDA_VUELTA = { ...NUEVO, ida_vuelta: true, fecha_vuelta: '2026-12-16' };
  beforeEach(async () => {
    db = base();
    await db.collection('vehicles').doc('c4').set(coche('4444DDD', 'VIN4', 'M45'));
  });
  const viajes = () => db._todos('viajes');

  it('crea dos tramos con el mismo número (-I y -V), enlazados; la orden va en la ida', async () => {
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    const r = await asignarTransporte(db, o1, { nuevo_viaje: IDA_VUELTA }, responsable, ahora);
    expect(r.orden).toMatchObject({ viaje_numero: 'V-2026-0001-I', transportista_id: 't1' });
    const [ida, vuelta] = ['ida', 'vuelta'].map((t) => viajes().find((v: any) => v.tramo === t)!);
    expect(ida).toMatchObject({ numero: 'V-2026-0001-I', origen: 'CAMPA BURGOS', destino: 'M45', pareja_id: vuelta.id, capacidad: 2 });
    expect(vuelta).toMatchObject({ numero: 'V-2026-0001-V', origen: 'M45', destino: 'CAMPA BURGOS', pareja_id: ida.id, transportista_id: 't1', capacidad: 2 });
    expect(new Date(vuelta.fecha).toISOString().slice(0, 10)).toBe('2026-12-16');
    expect(db._leer('contadores', 'viajes-2026').ultimo).toBe(1);
    expect(r.orden.viaje_id).toBe(ida.id);

    // Una orden en sentido contrario se asigna a la vuelta, que se puede recibir el día de la vuelta
    const o2 = await nuevaOrden(db, 'c4', '4444DDD', 'CAMPA BURGOS');
    const r2 = await asignarTransporte(db, o2, { viaje_id: vuelta.id }, responsable, ahora);
    expect(r2.orden.viaje_numero).toBe('V-2026-0001-V');
    await expect(confirmarRecepcion(db, o2, COCHE, otro, elDia)).rejects.toThrow('a partir del día de transporte (16/12/2026)');

    // Los dos tramos se ven en la lista, cada uno con el número del otro
    const lista = await listarViajes(db, 'abiertos', ahora);
    expect(lista.map((v: any) => [v.numero, v.pareja_numero, v.total])).toEqual([['V-2026-0001-I', 'V-2026-0001-V', 1], ['V-2026-0001-V', 'V-2026-0001-I', 1]]);
  });

  it('si la orden va en el sentido de la vuelta, entra en la vuelta y la ida queda libre', async () => {
    const o = await nuevaOrden(db, 'c4', '4444DDD', 'CAMPA BURGOS');
    const r = await asignarTransporte(db, o, { nuevo_viaje: IDA_VUELTA }, responsable, ahora);
    expect(r.orden.viaje_numero).toBe('V-2026-0001-V');
    expect(new Date(r.orden.dia_transporte).toISOString().slice(0, 10)).toBe('2026-12-16');
  });

  it('fecha de vuelta obligatoria y no antes de la ida', async () => {
    const o = await nuevaOrden(db, 'c1', '1111AAA');
    await expect(asignarTransporte(db, o, { nuevo_viaje: { ...IDA_VUELTA, fecha_vuelta: '' } }, responsable, ahora)).rejects.toThrow('Indica la fecha de vuelta.');
    await expect(asignarTransporte(db, o, { nuevo_viaje: { ...IDA_VUELTA, fecha_vuelta: '2026-12-13' } }, responsable, ahora)).rejects.toThrow('La fecha de vuelta no puede ser anterior a la de ida.');
    expect(viajes()).toHaveLength(0);
  });

  it('cambiar el transportista o el trayecto pasa al otro tramo (y a sus órdenes); las fechas no se cruzan', async () => {
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    await asignarTransporte(db, o1, { nuevo_viaje: IDA_VUELTA }, responsable, ahora);
    const vuelta = viajes().find((v: any) => v.tramo === 'vuelta')!;
    const ida = viajes().find((v: any) => v.tramo === 'ida')!;
    const o2 = await nuevaOrden(db, 'c4', '4444DDD', 'CAMPA BURGOS');
    await asignarTransporte(db, o2, { viaje_id: vuelta.id }, responsable, ahora);

    await editarViaje(db, ida.id, { transportista_id: 't2', destino: 'TOYOTA RIVAS' }, responsable, ahora);
    expect(db._leer('viajes', vuelta.id)).toMatchObject({ transportista_id: 't2', transportista_nombre: 'Trans Dos', origen: 'TOYOTA RIVAS', destino: 'CAMPA BURGOS' });
    expect(db._leer('ordenes_transporte', o2)).toMatchObject({ transportista_id: 't2', transportista_nombre: 'Trans Dos' });
    expect(new Date(db._leer('ordenes_transporte', o2).dia_transporte).toISOString().slice(0, 10)).toBe('2026-12-16');

    await expect(editarViaje(db, ida.id, { fecha: '2026-12-17' }, responsable, ahora)).rejects.toThrow('La ida no puede ser después de la vuelta (16/12/2026).');
    await expect(editarViaje(db, vuelta.id, { fecha: '2026-12-13' }, responsable, ahora)).rejects.toThrow('La vuelta no puede ser antes que la ida (14/12/2026).');
    await expect(editarViaje(db, vuelta.id, { fecha: '2026-12-15' }, responsable, ahora)).resolves.toBeTruthy();
  });

  it('un tramo vacío sigue abierto hasta su día; pasado su día sin coches, queda anulado', async () => {
    const o1 = await nuevaOrden(db, 'c1', '1111AAA');
    await asignarTransporte(db, o1, { nuevo_viaje: IDA_VUELTA }, responsable, ahora);
    const vuelta = viajes().find((v: any) => v.tramo === 'vuelta')!;
    expect(estadoViaje(vuelta, [], Date.UTC(2026, 11, 15, 10))).toBe('pendiente');
    expect(estadoViaje(vuelta, [], Date.UTC(2026, 11, 16, 10))).toBe('en_curso');
    expect(estadoViaje(vuelta, [], Date.UTC(2026, 11, 17, 10))).toBe('anulado');
    expect(numeroViaje(2026, 7, 'vuelta')).toBe('V-2026-0007-V');
  });
});
