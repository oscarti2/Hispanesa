// Viajes de Logística en servidor: asignar órdenes a un viaje (existente o nuevo), cambiar los datos
// de un viaje (se trasladan a sus órdenes), cancelar órdenes (la última anula el viaje), listar viajes
// y recibir un viaje entero. El número de viaje (V-AAAA-NNNN) sale de un contador en la misma transacción.
import {
  COLECCION_ORDENES_TRANSPORTE,
  COLECCION_HISTORIAL_ORDENES,
  COLECCION_TRANSPORTISTAS,
  ErrorLogistica,
  diaEnEspana,
  diaLegible,
  esResponsableLogistico,
  msDeFecha,
  puedeAsignarTransporte,
  puedeCancelarOrden,
} from '../lib/logistica.js';
import {
  COLECCION_CONTADORES,
  COLECCION_VIAJES,
  estadoViaje,
  idContadorViajes,
  numeroViaje,
  ordenesActivas,
  tramoDeOrden,
  validarDatosViaje,
  viajeAbierto,
  type EstadoViaje,
} from '../lib/viajes.js';
import {
  aOrdenJson,
  cambiosEntre,
  comoDate,
  confirmarRecepcion,
  entradaHistorial,
  isoDe,
  leerOrdenTx,
  obtenerOrden,
  ubicacionesDelCatalogo,
  type UsuarioServidor,
} from './logisticaService.js';
import { notificar } from './notificacionesService.js';

export const ULTIMA_ORDEN_VIAJE = 'ULTIMA_ORDEN_VIAJE';
const MAX_COCHES_RECEPCION = 99;

const CAMPOS_FECHA_VIAJE = ['fecha', 'creado_en', 'actualizado_en', 'fecha_anulacion'];

export function aViajeJson(doc: any): Record<string, any> {
  const d = { ...(doc.data() || {}) };
  for (const campo of CAMPOS_FECHA_VIAJE) if (campo in d) d[campo] = isoDe(d[campo]);
  return { id: doc.id, ...d };
}

const fechaCorta = (v: any) => { const ms = msDeFecha(v); return ms === null ? '—' : diaLegible(diaEnEspana(ms)); };

async function ordenesDelViaje(db: any, viajeId: string, tx?: any): Promise<{ id: string; ref: any; datos: Record<string, any> }[]> {
  const q = db.collection(COLECCION_ORDENES_TRANSPORTE).where('viaje_id', '==', viajeId);
  const snap = tx ? await tx.get(q) : await q.get();
  return snap.docs.map((d: any) => ({ id: d.id, ref: d.ref, datos: d.data() || {} }));
}

async function leerViajeTx(db: any, tx: any, id: string) {
  const ref = db.collection(COLECCION_VIAJES).doc(id);
  const doc = await tx.get(ref);
  if (!doc.exists) throw new ErrorLogistica('El viaje no existe.', 404);
  return { ref, datos: doc.data() || {} };
}

async function leerTransportistaTx(db: any, tx: any, id: string, actual?: string) {
  const doc = await tx.get(db.collection(COLECCION_TRANSPORTISTAS).doc(id));
  if (!doc.exists) throw new ErrorLogistica('El transportista no existe.', 404);
  const t = doc.data() || {};
  if (t.activo === false && id !== actual) throw new ErrorLogistica('Ese transportista está desactivado.');
  return String(t.nombre || '');
}

// El día del viaje no puede ser anterior al día en que se pidió el traslado
function comprobarFechaFrenteASolicitud(fechaViajeMs: number, orden: Record<string, any>) {
  const solicitud = msDeFecha(orden.fecha_solicitud);
  if (solicitud !== null && diaEnEspana(fechaViajeMs) < diaEnEspana(solicitud)) {
    throw new ErrorLogistica(`El día del viaje no puede ser anterior a la fecha de solicitud de la orden de ${orden.matricula || 'este coche'} (${fechaCorta(orden.fecha_solicitud)}).`);
  }
}

const anulacion = (usuario: UsuarioServidor, ahora: Date) => ({
  anulado: true, anulado_por_uid: usuario.id, anulado_por_nombre: usuario.nombre, fecha_anulacion: ahora,
});

function errorUltimaOrden(numero: string, accion: string) {
  return new ErrorLogistica(`Es la única orden del viaje ${numero}: si la ${accion}, el viaje se anulará.`, 409, ULTIMA_ORDEN_VIAJE);
}

// ---------- Asignar a un viaje ----------

// Responsable logístico o Súper-Admin. Cuerpo:
//   { viaje_id }                                    → a un viaje abierto (también para cambiar de viaje)
//   { nuevo_viaje: { origen, destino, fecha, transportista_id, capacidad? } } → crea el viaje
//   { nuevo_viaje: { …, ida_vuelta: true, fecha_vuelta } } → crea los dos tramos (V-…-I y V-…-V) y la orden
//                                                    va en el de su sentido (el otro queda vacío)
//   { transportista_id, dia_transporte }            → viaje nuevo con el origen y destino de la orden
// Si la orden deja vacío su viaje anterior, hace falta { anular_viaje: true }.
export async function asignarTransporte(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const viajeIdPedido = String(body?.viaje_id ?? '').trim();
  const catalogo = viajeIdPedido ? [] : await ubicacionesDelCatalogo(db);
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();
  const nuevoViajeRef = db.collection(COLECCION_VIAJES).doc();
  const parejaRef = db.collection(COLECCION_VIAJES).doc();
  let avisarA: string | null = null;

  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeAsignarTransporte(usuario, datos)) {
      throw new ErrorLogistica(['solicitado', 'asignado'].includes(datos.estado)
        ? 'Solo un responsable logístico o un Súper-Admin puede asignar la orden a un viaje.'
        : 'Solo se asignan a un viaje las órdenes pendientes.', 403);
    }
    if (viajeIdPedido && viajeIdPedido === datos.viaje_id) return;

    // --- Lecturas (todas antes de escribir) ---
    let viaje: { id: string; ref: any; datos: Record<string, any>; nuevo: boolean };
    let contador: { ref: any; secuencia: number; anio: number } | null = null;
    let otroTramo: { ref: any; datos: Record<string, any> } | null = null;
    if (viajeIdPedido) {
      const v = await leerViajeTx(db, tx, viajeIdPedido);
      const estado = estadoViaje(v.datos, (await ordenesDelViaje(db, viajeIdPedido, tx)).map((o) => o.datos), ahora.getTime());
      if (!viajeAbierto(estado)) throw new ErrorLogistica(`El viaje ${v.datos.numero} está ${estado === 'anulado' ? 'anulado' : 'realizado'}: elige otro o crea uno nuevo.`, 409);
      viaje = { id: viajeIdPedido, ref: v.ref, datos: v.datos, nuevo: false };
    } else {
      const pedido = body?.nuevo_viaje ?? {
        origen: datos.ubicacion_origen, destino: datos.ubicacion_destino,
        fecha: body?.dia_transporte, transportista_id: body?.transportista_id, capacidad: body?.capacidad,
      };
      const v = validarDatosViaje(pedido, catalogo, [datos.ubicacion_origen, datos.ubicacion_destino].filter(Boolean));
      const transportista_nombre = await leerTransportistaTx(db, tx, v.transportista_id, datos.transportista_id);
      const anio = Number(diaEnEspana(ahora.getTime()).slice(0, 4));
      const cRef = db.collection(COLECCION_CONTADORES).doc(idContadorViajes(anio));
      const cDoc = await tx.get(cRef);
      contador = { ref: cRef, anio, secuencia: (cDoc.exists ? Number(cDoc.data()?.ultimo || 0) : 0) + 1 };
      const comunes = {
        transportista_id: v.transportista_id, transportista_nombre, capacidad: v.capacidad,
        anulado: false, creado_por_uid: usuario.id, creado_por_nombre: usuario.nombre, creado_en: ahora,
      };
      if (v.fecha_vuelta_ms === null) {
        viaje = {
          id: nuevoViajeRef.id, ref: nuevoViajeRef, nuevo: true,
          datos: { numero: numeroViaje(anio, contador.secuencia), origen: v.origen, destino: v.destino, fecha: new Date(v.fecha_ms), ...comunes },
        };
      } else {
        // Ida y vuelta: dos tramos enlazados; la orden va en el de su sentido
        const ida = { ...comunes, numero: numeroViaje(anio, contador.secuencia, 'ida'), tramo: 'ida', origen: v.origen, destino: v.destino, fecha: new Date(v.fecha_ms) };
        const vuelta = { ...comunes, numero: numeroViaje(anio, contador.secuencia, 'vuelta'), tramo: 'vuelta', origen: v.destino, destino: v.origen, fecha: new Date(v.fecha_vuelta_ms) };
        const enVuelta = tramoDeOrden(v, datos) === 'vuelta';
        const [suyo, otro] = enVuelta ? [vuelta, ida] : [ida, vuelta];
        viaje = { id: nuevoViajeRef.id, ref: nuevoViajeRef, nuevo: true, datos: { ...suyo, pareja_id: parejaRef.id } };
        otroTramo = { ref: parejaRef, datos: { ...otro, pareja_id: nuevoViajeRef.id } };
      }
    }
    // Viaje del que sale (si cambia de viaje)
    let anterior: { ref: any; numero: string; seQuedaVacio: boolean } | null = null;
    if (datos.viaje_id) {
      const v = await leerViajeTx(db, tx, datos.viaje_id).catch(() => null);
      if (v) {
        const otras = ordenesActivas((await ordenesDelViaje(db, datos.viaje_id, tx)).filter((o) => o.id !== id).map((o) => o.datos));
        anterior = { ref: v.ref, numero: v.datos.numero, seQuedaVacio: otras.length === 0 };
      }
    }

    // --- Comprobaciones ---
    const fechaMs = msDeFecha(viaje.datos.fecha)!;
    comprobarFechaFrenteASolicitud(fechaMs, datos);
    if (anterior?.seQuedaVacio && body?.anular_viaje !== true) throw errorUltimaOrden(anterior.numero, 'cambias de viaje');

    // --- Escrituras ---
    if (contador) tx.set(contador.ref, { ultimo: contador.secuencia, actualizado_en: ahora });
    if (viaje.nuevo) tx.set(viaje.ref, viaje.datos);
    if (otroTramo) tx.set(otroTramo.ref, otroTramo.datos);
    if (anterior?.seQuedaVacio) tx.update(anterior.ref, anulacion(usuario, ahora));
    const nuevos = {
      estado: 'asignado',
      viaje_id: viaje.id,
      viaje_numero: viaje.datos.numero,
      transportista_id: viaje.datos.transportista_id,
      transportista_nombre: viaje.datos.transportista_nombre,
      dia_transporte: new Date(fechaMs),
    };
    const cambios = cambiosEntre(
      { ...datos, dia_transporte: comoDate(datos.dia_transporte) },
      nuevos,
      ['estado', 'viaje_numero', 'transportista_nombre', 'dia_transporte'],
    );
    tx.update(ref, { ...nuevos, asignado_por_uid: usuario.id, asignado_por_nombre: usuario.nombre, fecha_asignacion: ahora });
    tx.set(histRef, entradaHistorial(id, usuario, ahora, datos.estado === 'asignado' ? 'reasignada' : 'asignada', cambios));
    avisarA = datos.solicitante_uid || null;
  });

  const detalle = await obtenerOrden(db, id);
  if (avisarA) {
    const o = detalle.orden;
    await notificar(db, [avisarA], {
      tipo: 'orden_asignada',
      titulo: 'Transporte asignado',
      mensaje: `${o.matricula}: viaje ${o.viaje_numero}, ${o.transportista_nombre} el ${fechaCorta(o.dia_transporte)}`,
      orden_id: id,
      matricula: o.matricula,
    }, usuario, ahora);
  }
  return detalle;
}

// ---------- Cancelar una orden ----------

// Solicitado: el solicitante o el responsable. Asignado: solo el responsable o un Súper-Admin.
// Si es la última orden de su viaje, el viaje se anula (pide { anular_viaje: true }).
export async function cancelarOrden(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const motivo = String(body?.motivo ?? '').trim();
  if (!motivo) throw new ErrorLogistica('Indica el motivo de la cancelación.');
  if (motivo.length > 500) throw new ErrorLogistica('El motivo de la cancelación es demasiado largo.');
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();
  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeCancelarOrden(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'asignado'
        ? 'La orden ya tiene transporte asignado: solo la puede cancelar un responsable logístico o un Súper-Admin.'
        : datos.estado === 'solicitado'
          ? 'Solo quien pidió el traslado, un responsable logístico o un Súper-Admin pueden cancelarla.'
          : 'Esta orden ya no se puede cancelar.', 403);
    }
    let viajeVacio: { ref: any; numero: string } | null = null;
    if (datos.viaje_id) {
      const v = await leerViajeTx(db, tx, datos.viaje_id).catch(() => null);
      const otras = v ? ordenesActivas((await ordenesDelViaje(db, datos.viaje_id, tx)).filter((o) => o.id !== id).map((o) => o.datos)) : [];
      if (v && !v.datos.anulado && otras.length === 0) viajeVacio = { ref: v.ref, numero: v.datos.numero };
    }
    if (viajeVacio && body?.anular_viaje !== true) throw errorUltimaOrden(viajeVacio.numero, 'cancelas');
    tx.update(ref, {
      estado: 'cancelado',
      cancelado_por_uid: usuario.id,
      cancelado_por_nombre: usuario.nombre,
      fecha_cancelacion: ahora,
      motivo_cancelacion: motivo,
    });
    if (viajeVacio) tx.update(viajeVacio.ref, anulacion(usuario, ahora));
    tx.set(histRef, entradaHistorial(id, usuario, ahora, 'cancelada', [
      { campo: 'estado', anterior: datos.estado, nuevo: 'cancelado' },
      { campo: 'motivo_cancelacion', anterior: null, nuevo: motivo },
      ...(viajeVacio ? [{ campo: 'viaje_anulado', anterior: null, nuevo: viajeVacio.numero }] : []),
    ]));
  });
  return obtenerOrden(db, id);
}

// ---------- Consultar viajes ----------

export type VistaViajes = 'abiertos' | 'realizados' | 'anulados';

export interface ResumenOrdenViaje {
  id: string; matricula: string; marca: string; modelo: string; color: string; estado: string;
  ubicacion_origen: string; ubicacion_destino: string; solicitante_nombre: string;
}

const resumenOrden = (id: string, o: Record<string, any>): ResumenOrdenViaje => ({
  id, matricula: o.matricula || '', marca: o.marca || '', modelo: o.modelo || '', color: o.color || '', estado: o.estado || '',
  ubicacion_origen: o.ubicacion_origen || '', ubicacion_destino: o.ubicacion_destino || '', solicitante_nombre: o.solicitante_nombre || '',
});

function conEstado(viaje: Record<string, any>, ordenes: ResumenOrdenViaje[], ahora: Date): Record<string, any> {
  const activas = ordenesActivas(ordenes);
  return {
    ...viaje,
    estado: estadoViaje(viaje, ordenes, ahora.getTime()) as EstadoViaje,
    total: activas.length,
    recibidas: activas.filter((o) => o.estado === 'recibido').length,
    ordenes: ordenes.sort((a, b) => a.matricula.localeCompare(b.matricula)),
  };
}

// Sin índices compuestos: se leen los viajes y sus órdenes (por lotes de 30) y se filtra aquí.
export async function listarViajes(db: any, vista: VistaViajes, ahora: Date = new Date()) {
  const viajes = (await db.collection(COLECCION_VIAJES).get()).docs.map(aViajeJson);
  const porViaje = new Map<string, ResumenOrdenViaje[]>(viajes.map((v: any) => [v.id, []]));
  const ids = viajes.map((v: any) => v.id);
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await db.collection(COLECCION_ORDENES_TRANSPORTE).where('viaje_id', 'in', ids.slice(i, i + 30)).get();
    for (const d of snap.docs) {
      const o = d.data() || {};
      porViaje.get(o.viaje_id)?.push(resumenOrden(d.id, o));
    }
  }
  const numeros = new Map<string, string>(viajes.map((v: any) => [v.id, v.numero]));
  const lista = viajes.map((v: any) => conEstado({ ...v, ...(v.pareja_id ? { pareja_numero: numeros.get(v.pareja_id) || '' } : {}) }, porViaje.get(v.id) || [], ahora));
  const ms = (v: any) => msDeFecha(v.fecha) ?? 0;
  if (vista === 'abiertos') return lista.filter((v: any) => viajeAbierto(v.estado)).sort((a: any, b: any) => ms(a) - ms(b) || a.numero.localeCompare(b.numero));
  const estado = vista === 'realizados' ? 'realizado' : 'anulado';
  return lista.filter((v: any) => v.estado === estado).sort((a: any, b: any) => ms(b) - ms(a) || b.numero.localeCompare(a.numero));
}

// Viaje con sus órdenes y el bastidor de cada coche (para la hoja de carga)
export async function obtenerViaje(db: any, id: string, ahora: Date = new Date()) {
  const doc = await db.collection(COLECCION_VIAJES).doc(id).get();
  if (!doc.exists) throw new ErrorLogistica('El viaje no existe.', 404);
  const ordenes = await ordenesDelViaje(db, id);
  const bastidores = await Promise.all(ordenes.map(async (o) => {
    if (!o.datos.vehiculo_id) return '';
    const c = await db.collection('vehicles').doc(o.datos.vehiculo_id).get().catch(() => null);
    return String(c?.data?.()?.vin || '').trim();
  }));
  const completas: Record<string, any>[] = ordenes.map((o, i) => ({ ...aOrdenJson({ id: o.id, data: () => o.datos }), bastidor: bastidores[i] }));
  const datos = aViajeJson(doc);
  if (datos.pareja_id) {
    const p = await db.collection(COLECCION_VIAJES).doc(datos.pareja_id).get().catch(() => null);
    datos.pareja_numero = p?.exists ? String(p.data()?.numero || '') : '';
  }
  const viaje = conEstado(datos, completas.map((o) => resumenOrden(o.id, o)), ahora);
  const { ordenes: _resumen, ...soloViaje } = viaje;
  return { viaje: soloViaje as Record<string, any>, ordenes: completas.sort((a, b) => String(a.matricula).localeCompare(String(b.matricula))) };
}

// ---------- Cambiar un viaje ----------

// Lo que cambia en las órdenes asignadas de un viaje (transportista y día): escribe y anota en su historial
function trasladarAOrdenes(db: any, tx: any, numero: string, asignadas: { id: string; ref: any; datos: Record<string, any> }[],
  enOrden: { transportista_id: string; transportista_nombre: string; dia_transporte: Date }, usuario: UsuarioServidor, ahora: Date,
  afectadas: { id: string; solicitante_uid: string; matricula: string; numero: string }[]) {
  for (const o of asignadas) {
    const cambios = cambiosEntre({ ...o.datos, dia_transporte: comoDate(o.datos.dia_transporte) }, enOrden, ['transportista_nombre', 'dia_transporte']);
    if (cambios.length === 0) continue;
    tx.update(o.ref, enOrden);
    tx.set(db.collection(COLECCION_HISTORIAL_ORDENES).doc(), entradaHistorial(o.id, usuario, ahora, 'viaje_cambiado', [
      { campo: 'viaje_numero', anterior: null, nuevo: numero }, ...cambios,
    ]));
    afectadas.push({ id: o.id, solicitante_uid: o.datos.solicitante_uid, matricula: o.datos.matricula, numero });
  }
}

// Responsable logístico o Súper-Admin, con el viaje abierto. La fecha y el transportista se trasladan
// a sus órdenes asignadas (con una entrada en su historial y aviso a quien las pidió).
// En un ida y vuelta, el transportista y el trayecto (al revés) pasan también al otro tramo si sigue
// abierto; las fechas son de cada tramo, pero la vuelta no puede quedar antes que la ida.
export async function editarViaje(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  if (!esResponsableLogistico(usuario)) throw new ErrorLogistica('Solo un responsable logístico o un Súper-Admin puede cambiar un viaje.', 403);
  const catalogo = await ubicacionesDelCatalogo(db);
  const afectadas: { id: string; solicitante_uid: string; matricula: string; numero: string }[] = [];
  await db.runTransaction(async (tx: any) => {
    // --- Lecturas ---
    const { ref, datos } = await leerViajeTx(db, tx, id);
    const ordenes = await ordenesDelViaje(db, id, tx);
    const estado = estadoViaje(datos, ordenes.map((o) => o.datos), ahora.getTime());
    if (!viajeAbierto(estado)) throw new ErrorLogistica(`El viaje ${datos.numero} está ${estado === 'anulado' ? 'anulado' : 'realizado'} y ya no se puede cambiar.`, 409);
    const fechaActual = msDeFecha(datos.fecha) !== null ? diaEnEspana(msDeFecha(datos.fecha)!) : '';
    const v = validarDatosViaje({
      origen: body?.origen ?? datos.origen,
      destino: body?.destino ?? datos.destino,
      fecha: body?.fecha ?? fechaActual,
      transportista_id: body?.transportista_id ?? datos.transportista_id,
      capacidad: body && 'capacidad' in body ? body.capacidad : datos.capacidad,
    }, catalogo, [datos.origen, datos.destino]);
    const transportista_nombre = v.transportista_id === datos.transportista_id
      ? datos.transportista_nombre
      : await leerTransportistaTx(db, tx, v.transportista_id, datos.transportista_id);
    let pareja: { ref: any; datos: Record<string, any>; ordenes: { id: string; ref: any; datos: Record<string, any> }[]; abierta: boolean } | null = null;
    if (datos.pareja_id) {
      const p = await leerViajeTx(db, tx, datos.pareja_id).catch(() => null);
      if (p) {
        const ordenesPareja = await ordenesDelViaje(db, datos.pareja_id, tx);
        pareja = { ...p, ordenes: ordenesPareja, abierta: viajeAbierto(estadoViaje(p.datos, ordenesPareja.map((o) => o.datos), ahora.getTime())) };
      }
    }

    // --- Comprobaciones ---
    const cambiaFecha = diaEnEspana(v.fecha_ms) !== fechaActual;
    if (cambiaFecha && ordenes.some((o) => o.datos.estado === 'recibido')) {
      throw new ErrorLogistica('Ya han llegado coches de este viaje: no se puede cambiar la fecha.', 409);
    }
    const asignadas = ordenes.filter((o) => o.datos.estado === 'asignado');
    if (cambiaFecha) for (const o of asignadas) comprobarFechaFrenteASolicitud(v.fecha_ms, o.datos);
    const fechaPareja = pareja && !pareja.datos.anulado ? msDeFecha(pareja.datos.fecha) : null;
    if (cambiaFecha && fechaPareja !== null) {
      const dia = diaEnEspana(v.fecha_ms); const diaPareja = diaEnEspana(fechaPareja);
      if (datos.tramo === 'ida' && dia > diaPareja) throw new ErrorLogistica(`La ida no puede ser después de la vuelta (${diaLegible(diaPareja)}).`);
      if (datos.tramo === 'vuelta' && dia < diaPareja) throw new ErrorLogistica(`La vuelta no puede ser antes que la ida (${diaLegible(diaPareja)}).`);
    }

    // --- Escrituras ---
    const nuevos = {
      origen: v.origen, destino: v.destino, fecha: new Date(v.fecha_ms),
      transportista_id: v.transportista_id, transportista_nombre, capacidad: v.capacidad,
    };
    const cambiosViaje = cambiosEntre({ ...datos, fecha: comoDate(datos.fecha) }, nuevos, ['origen', 'destino', 'fecha', 'transportista_nombre', 'capacidad']);
    if (cambiosViaje.length === 0) return;
    tx.update(ref, { ...nuevos, actualizado_en: ahora, actualizado_por_uid: usuario.id });
    trasladarAOrdenes(db, tx, datos.numero, asignadas,
      { transportista_id: v.transportista_id, transportista_nombre, dia_transporte: new Date(v.fecha_ms) }, usuario, ahora, afectadas);

    // El otro tramo: mismo transportista y el trayecto al revés
    if (pareja?.abierta) {
      const enPareja = { origen: v.destino, destino: v.origen, transportista_id: v.transportista_id, transportista_nombre };
      const cambiosPareja = cambiosEntre(pareja.datos, enPareja, ['origen', 'destino', 'transportista_nombre']);
      if (cambiosPareja.length) {
        tx.update(pareja.ref, { ...enPareja, actualizado_en: ahora, actualizado_por_uid: usuario.id });
        trasladarAOrdenes(db, tx, pareja.datos.numero, pareja.ordenes.filter((o) => o.datos.estado === 'asignado'),
          { transportista_id: v.transportista_id, transportista_nombre, dia_transporte: comoDate(pareja.datos.fecha)! }, usuario, ahora, afectadas);
      }
    }
  });
  const detalle = await obtenerViaje(db, id, ahora);
  for (const o of afectadas) {
    const viaje = o.numero === detalle.viaje.numero ? detalle.viaje : (await obtenerViaje(db, detalle.viaje.pareja_id, ahora)).viaje;
    await notificar(db, [o.solicitante_uid], {
      tipo: 'viaje_cambiado',
      titulo: 'Cambio en el viaje',
      mensaje: `${o.matricula}: viaje ${o.numero}, ${viaje.transportista_nombre} el ${fechaCorta(viaje.fecha)}`,
      orden_id: o.id,
      matricula: o.matricula,
    }, usuario, ahora);
  }
  return detalle;
}

// ---------- Recibir un viaje entero ----------

// Quien recibe y la fecha se indican una vez; km, llaves y libros (con fotos) para cada coche que ha
// llegado. Cada coche se confirma por separado: si alguno falla, los demás quedan recibidos y ese
// sigue pendiente (se devuelve el resultado de cada uno).
export async function recibirViaje(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const coches = Array.isArray(body?.coches) ? body.coches : [];
  if (coches.length === 0) throw new ErrorLogistica('Marca al menos un coche que haya llegado.');
  if (coches.length > MAX_COCHES_RECEPCION) throw new ErrorLogistica('Demasiados coches en una sola recepción.');
  const viajeDoc = await db.collection(COLECCION_VIAJES).doc(id).get();
  if (!viajeDoc.exists) throw new ErrorLogistica('El viaje no existe.', 404);
  const delViaje = new Map((await ordenesDelViaje(db, id)).map((o) => [o.id, o.datos]));
  const comunes = {
    otra_persona: body?.otra_persona, receptor_uid: body?.receptor_uid, receptor_nombre: body?.receptor_nombre,
    fecha_recepcion: body?.fecha_recepcion, observaciones: body?.observaciones,
  };
  const resultados: { orden_id: string; matricula: string; ok: boolean; error?: string }[] = [];
  const vistas = new Set<string>();
  for (const c of coches) {
    const ordenId = String(c?.orden_id ?? '');
    const o = delViaje.get(ordenId);
    if (!o || vistas.has(ordenId)) {
      resultados.push({ orden_id: ordenId, matricula: o?.matricula || '', ok: false, error: o ? 'Repetido.' : 'Esta orden no es de este viaje.' });
      continue;
    }
    vistas.add(ordenId);
    try {
      await confirmarRecepcion(db, ordenId, {
        ...comunes,
        km: c.km, km_foto: c.km_foto, llaves: c.llaves, llaves_foto: c.llaves_foto, libros: c.libros, libros_foto: c.libros_foto,
      }, usuario, ahora);
      resultados.push({ orden_id: ordenId, matricula: o.matricula, ok: true });
    } catch (err: any) {
      if (!(err instanceof ErrorLogistica)) throw err;
      resultados.push({ orden_id: ordenId, matricula: o.matricula, ok: false, error: err.message });
    }
  }
  return { resultados, ...(await obtenerViaje(db, id, ahora)) };
}

