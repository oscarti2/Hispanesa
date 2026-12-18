// Logística en servidor: transportistas y órdenes de transporte.
// Recibe `db` con la interfaz de Admin SDK (o sus adaptadores REST / cliente), como los servicios
// de Seguros. Las fechas se guardan como Date (Timestamp en Firestore) con la hora del servidor.
import {
  COLECCION_TRANSPORTISTAS,
  COLECCION_ORDENES_TRANSPORTE,
  COLECCION_HISTORIAL_ORDENES,
  COLECCION_COMENTARIOS_ORDENES,
  COLECCION_UBICACIONES,
  ESTADOS_PENDIENTES,
  ErrorLogistica,
  marcaYModelo,
  msDeFecha,
  normalizarMatricula,
  puedeComentar,
  puedeCerrarOrden,
  puedeReabrirOrden,
  puedeCorregirRecepcion,
  validarFechaRecepcion,
  recepcionDisponibleDesde,
  diaLegible,
  validarCocheRecibido,
  puedeCrearOrden,
  puedeEditarOrden,
  diaEnEspana,
  puedeGestionarTransportistas,
  ubicacionActual,
  validarDatosOrden,
  type EstadoOrden,
  type UsuarioLogistica,
} from '../lib/logistica.js';
import { variantesMatricula } from '../lib/matriculaUnica.js';
import { isStockRecord } from '../lib/vehicleTabs.js';
import { esCocheAyvens } from '../utils/vehicleFilters.js';
import { notificar, responsablesLogisticos } from './notificacionesService.js';
import { OPCIONES_LLAVES } from '../lib/recepcion.js';

export interface UsuarioServidor extends UsuarioLogistica {
  id: string;
  nombre: string;
}

// Fecha de Firestore (Timestamp, ISO del adaptador REST, Date) → ISO para la respuesta JSON.
export const isoDe = (v: any): string | null => {
  const ms = msDeFecha(v);
  return ms === null ? null : new Date(ms).toISOString();
};

// ---------- Transportistas ----------

export interface Transportista {
  id: string;
  nombre: string;
  activo: boolean;
  creado_en: string | null;
}

const aTransportista = (doc: any): Transportista => {
  const d = doc.data() || {};
  return { id: doc.id, nombre: String(d.nombre || ''), activo: d.activo !== false, creado_en: isoDe(d.creado_en) };
};

const nombreLimpio = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');
const clave = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function listarTransportistas(db: any): Promise<Transportista[]> {
  const snap = await db.collection(COLECCION_TRANSPORTISTAS).get();
  return snap.docs.map(aTransportista).sort((a: Transportista, b: Transportista) => a.nombre.localeCompare(b.nombre, 'es'));
}

function exigirGestor(usuario: UsuarioServidor) {
  if (!puedeGestionarTransportistas(usuario)) {
    throw new ErrorLogistica('Solo un responsable logístico o un Súper-Admin puede gestionar transportistas.', 403);
  }
}

async function nombreRepetido(db: any, nombre: string, excluirId?: string) {
  const todos = await listarTransportistas(db);
  return todos.some((t) => t.id !== excluirId && clave(t.nombre) === clave(nombre));
}

export async function crearTransportista(db: any, body: any, usuario: UsuarioServidor): Promise<Transportista> {
  exigirGestor(usuario);
  const nombre = nombreLimpio(body?.nombre);
  if (!nombre) throw new ErrorLogistica('El nombre del transportista es obligatorio.');
  if (nombre.length > 80) throw new ErrorLogistica('El nombre del transportista es demasiado largo.');
  if (await nombreRepetido(db, nombre)) throw new ErrorLogistica(`Ya existe el transportista «${nombre}».`, 409);
  const ref = db.collection(COLECCION_TRANSPORTISTAS).doc();
  const ahora = new Date();
  await ref.set({ nombre, activo: true, creado_en: ahora, creado_por_uid: usuario.id });
  return { id: ref.id, nombre, activo: true, creado_en: ahora.toISOString() };
}

export async function editarTransportista(db: any, id: string, body: any, usuario: UsuarioServidor): Promise<Transportista> {
  exigirGestor(usuario);
  const ref = db.collection(COLECCION_TRANSPORTISTAS).doc(id);
  const doc = await ref.get();
  if (!doc.exists) throw new ErrorLogistica('El transportista no existe.', 404);
  const cambios: Record<string, any> = {};
  if (body?.nombre !== undefined) {
    const nombre = nombreLimpio(body.nombre);
    if (!nombre) throw new ErrorLogistica('El nombre del transportista es obligatorio.');
    if (nombre.length > 80) throw new ErrorLogistica('El nombre del transportista es demasiado largo.');
    if (await nombreRepetido(db, nombre, id)) throw new ErrorLogistica(`Ya existe el transportista «${nombre}».`, 409);
    cambios.nombre = nombre;
  }
  if (body?.activo !== undefined) {
    if (typeof body.activo !== 'boolean') throw new ErrorLogistica('El campo activo debe ser sí o no.');
    cambios.activo = body.activo;
  }
  if (Object.keys(cambios).length === 0) return aTransportista(doc);
  cambios.actualizado_en = new Date();
  cambios.actualizado_por_uid = usuario.id;
  await ref.update(cambios);
  return aTransportista(await ref.get());
}

// ---------- Órdenes de transporte ----------

const CAMPOS_FECHA_ORDEN = [
  'fecha_solicitud', 'fecha_limite', 'dia_transporte', 'fecha_asignacion', 'fecha_cierre',
  'fecha_recepcion', 'fecha_reapertura', 'fecha_cancelacion', 'actualizado_en',
];

// Documento de Firestore → JSON con las fechas en ISO
export function aOrdenJson(doc: any): Record<string, any> {
  const d = { ...(doc.data() || {}) };
  for (const campo of CAMPOS_FECHA_ORDEN) if (campo in d) d[campo] = isoDe(d[campo]);
  return { id: doc.id, ...d };
}

export interface VehiculoParaOrden {
  id: string;
  matricula: string;
  marca: string;
  modelo: string;
  color: string;
  sociedad: string;
  ubicacion: string;
}

const vendidoOFuera = (c: any) => !isStockRecord({ ...c, entity_type: 'vehiculo', _collection: 'vehicles' });

const aVehiculo = (id: string, c: any): VehiculoParaOrden => ({
  id,
  matricula: normalizarMatricula(c.plate),
  ...marcaYModelo(c),
  color: String(c.color || '').trim(),
  sociedad: String(c.sociedad || '').trim(),
  ubicacion: ubicacionActual(c),
});

// Lo que impide pedir un traslado de este coche (o null si se puede)
function motivoNoTrasladable(c: any): string | null {
  if (vendidoOFuera(c)) return 'El coche no está en Stock (está vendido o no es un vehículo de Stock).';
  if (esCocheAyvens(c)) return 'Logística es solo para coches propios de Bafer. Este coche es de Ayvens.';
  return null;
}

export async function ubicacionesDelCatalogo(db: any): Promise<string[]> {
  const snap = await db.collection(COLECCION_UBICACIONES).get();
  const nombres: string[] = snap.docs.map((d: any) => String(d.data()?.name || '').trim()).filter(Boolean);
  return Array.from(new Set(nombres)).sort((a, b) => a.localeCompare(b, 'es'));
}

async function ordenesPendientesDe(db: any, vehiculoId: string, tx?: any): Promise<any[]> {
  const consulta = db.collection(COLECCION_ORDENES_TRANSPORTE).where('vehiculo_id', '==', vehiculoId);
  const snap = tx ? await tx.get(consulta) : await consulta.get();
  return snap.docs.filter((d: any) => ESTADOS_PENDIENTES.includes(d.data()?.estado));
}

export interface VehiculoTrasladable extends VehiculoParaOrden {
  orden_pendiente_id: string | null;
  // Matrícula repetida en Stock: no se puede pedir el traslado hasta corregirla
  repetida: boolean;
}

// Coches propios en Stock para el selector del alta, con su orden pendiente si la tienen.
export async function listarVehiculosTrasladables(db: any): Promise<{ vehiculos: VehiculoTrasladable[]; ubicaciones: string[] }> {
  const [cochesSnap, pendientesSnaps, ubicaciones] = await Promise.all([
    db.collection("vehicles").get(),
    Promise.all(ESTADOS_PENDIENTES.map((e) => db.collection(COLECCION_ORDENES_TRANSPORTE).where("estado", "==", e).get())),
    ubicacionesDelCatalogo(db),
  ]);
  const pendientePorCoche = new Map<string, string>();
  for (const snap of pendientesSnaps) for (const d of snap.docs) pendientePorCoche.set(d.data()?.vehiculo_id, d.id);
  const enStock = cochesSnap.docs.filter((d: any) => !vendidoOFuera(d.data() || {}));
  const porMatricula = new Map<string, number>();
  for (const d of enStock) {
    const m = normalizarMatricula(d.data()?.plate);
    if (m) porMatricula.set(m, (porMatricula.get(m) || 0) + 1);
  }
  const vehiculos = enStock
    .filter((d: any) => !motivoNoTrasladable(d.data() || {}))
    .map((d: any) => {
      const v = aVehiculo(d.id, d.data() || {});
      return { ...v, orden_pendiente_id: pendientePorCoche.get(d.id) || null, repetida: (porMatricula.get(v.matricula) || 0) > 1 };
    })
    .filter((v: VehiculoTrasladable) => v.matricula)
    .sort((a: VehiculoTrasladable, b: VehiculoTrasladable) => a.matricula.localeCompare(b.matricula));
  return { vehiculos, ubicaciones };
}

// Otras fichas en Stock con la misma matrícula (duplicados)
async function fichasEnStockConMatricula(db: any, matricula: string, tx?: any): Promise<number> {
  const consulta = db.collection("vehicles").where("plate", "in", variantesMatricula(matricula));
  const snap = tx ? await tx.get(consulta) : await consulta.get();
  return snap.docs.filter((d: any) => !vendidoOFuera(d.data() || {}) && normalizarMatricula(d.data()?.plate) === matricula).length;
}

export function entradaHistorial(ordenId: string, usuario: UsuarioServidor, fecha: Date, accion: string, cambios: { campo: string; anterior: any; nuevo: any }[] = []) {
  return { orden_id: ordenId, uid: usuario.id, nombre: usuario.nombre, fecha, accion, cambios };
}

export async function crearOrden(db: any, body: any, usuario: UsuarioServidor, ahora: Date = new Date()): Promise<Record<string, any>> {
  if (!puedeCrearOrden(usuario)) throw new ErrorLogistica('No tienes permiso para pedir traslados.', 403);
  const vehiculoId = String(body?.vehiculo_id || '').trim();
  if (!vehiculoId) throw new ErrorLogistica('Busca primero el coche por su matrícula.');
  const catalogo = await ubicacionesDelCatalogo(db);
  const ref = db.collection(COLECCION_ORDENES_TRANSPORTE).doc();
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();

  const orden = await db.runTransaction(async (tx: any) => {
    const cocheDoc = await tx.get(db.collection('vehicles').doc(vehiculoId));
    if (!cocheDoc.exists) throw new ErrorLogistica('El coche ya no está en Stock.', 404);
    const coche = cocheDoc.data() || {};
    const motivo = motivoNoTrasladable(coche);
    if (motivo) throw new ErrorLogistica(motivo, 422);
    if (body?.matricula && normalizarMatricula(body.matricula) !== normalizarMatricula(coche.plate)) {
      throw new ErrorLogistica('La matrícula no coincide con el coche elegido. Vuelve a buscarlo.', 409);
    }
    const matriculaCoche = normalizarMatricula(coche.plate);
    if ((await fichasEnStockConMatricula(db, matriculaCoche, tx)) > 1) {
      throw new ErrorLogistica(`La matrícula ${matriculaCoche} está repetida en Stock. Hay que corregir el duplicado antes de pedir el traslado.`, 409);
    }
    const pendientes = await ordenesPendientesDe(db, vehiculoId, tx);
    if (pendientes.length > 0) {
      const e: any = new ErrorLogistica('Este coche ya tiene una orden de transporte pendiente.', 409);
      throw e;
    }
    const v = aVehiculo(vehiculoId, coche);
    const datos = validarDatosOrden(body || {}, { id: vehiculoId, ubicacion: v.ubicacion }, catalogo, ahora.getTime());
    const nueva = {
      vehiculo_id: vehiculoId,
      matricula: v.matricula,
      marca: v.marca,
      modelo: v.modelo,
      color: v.color,
      sociedad: v.sociedad,
      ubicacion_origen: v.ubicacion,
      ubicacion_destino: datos.ubicacion_destino,
      motivo: datos.motivo,
      fecha_limite: new Date(datos.fecha_limite_ms),
      estado: 'solicitado' as EstadoOrden,
      solicitante_uid: usuario.id,
      solicitante_nombre: usuario.nombre,
      fecha_solicitud: ahora,
    };
    tx.set(ref, nueva);
    tx.set(histRef, entradaHistorial(ref.id, usuario, ahora, 'creada', [
      { campo: 'estado', anterior: null, nuevo: 'solicitado' },
      { campo: 'ubicacion_destino', anterior: null, nuevo: datos.ubicacion_destino },
      { campo: 'fecha_limite', anterior: null, nuevo: new Date(datos.fecha_limite_ms).toISOString() },
    ]));
    return nueva;
  });
  // Aviso a los responsables logísticos (no bloquea si falla)
  await responsablesLogisticos(db)
    .then((ids) => notificar(db, ids, {
      tipo: 'orden_creada',
      titulo: 'Nueva orden de transporte',
      mensaje: `${orden.matricula}: de ${orden.ubicacion_origen || 'sin ubicación'} a ${orden.ubicacion_destino} (pide ${usuario.nombre})`,
      orden_id: ref.id,
      matricula: orden.matricula,
    }, usuario, ahora))
    .catch((err: any) => console.error('[Logística] Aviso de orden nueva:', err?.message || err));
  return aOrdenJson({ id: ref.id, data: () => orden });
}

export type VistaOrdenes = 'pendientes' | 'recibidas' | 'canceladas';

// Sin índices compuestos: se filtra por estado y se ordena aquí.
export async function listarOrdenes(db: any, vista: VistaOrdenes): Promise<Record<string, any>[]> {
  const estados: EstadoOrden[] = vista === 'pendientes' ? ESTADOS_PENDIENTES : vista === 'recibidas' ? ['recibido'] : ['cancelado'];
  const snaps = await Promise.all(estados.map((e) => db.collection(COLECCION_ORDENES_TRANSPORTE).where('estado', '==', e).get()));
  const ordenes = snaps.flatMap((s: any) => s.docs.map(aOrdenJson));
  const ms = (o: any, campo: string) => msDeFecha(o[campo]) ?? 0;
  if (vista === 'pendientes') return ordenes.sort((a, b) => ms(a, 'fecha_limite') - ms(b, 'fecha_limite') || ms(a, 'fecha_solicitud') - ms(b, 'fecha_solicitud'));
  if (vista === 'recibidas') return ordenes.sort((a, b) => ms(b, 'fecha_recepcion') - ms(a, 'fecha_recepcion'));
  return ordenes.sort((a, b) => ms(b, 'fecha_cancelacion') - ms(a, 'fecha_cancelacion'));
}

// ---------- Detalle, edición, asignación y cancelación ----------

type Cambio = { campo: string; anterior: any; nuevo: any };

export const comoDate = (v: any): Date | null => { const ms = msDeFecha(v); return ms === null ? null : new Date(ms); };

const valorHistorial = (v: any) => (v instanceof Date ? v.toISOString() : v ?? null);

// Solo se anotan los campos que cambian de verdad
export function cambiosEntre(antes: Record<string, any>, despues: Record<string, any>, campos: string[]): Cambio[] {
  return campos
    .map((campo) => ({ campo, anterior: valorHistorial(antes[campo]), nuevo: valorHistorial(despues[campo]) }))
    .filter((c) => c.anterior !== c.nuevo);
}

const aHistorialJson = (doc: any) => {
  const d = doc.data() || {};
  return { id: doc.id, ...d, fecha: isoDe(d.fecha) };
};

export async function obtenerOrden(db: any, id: string): Promise<{ orden: Record<string, any>; historial: Record<string, any>[]; comentarios: Record<string, any>[] }> {
  const doc = await db.collection(COLECCION_ORDENES_TRANSPORTE).doc(id).get();
  if (!doc.exists) throw new ErrorLogistica('La orden no existe.', 404);
  const [hist, coms] = await Promise.all([
    db.collection(COLECCION_HISTORIAL_ORDENES).where('orden_id', '==', id).get(),
    db.collection(COLECCION_COMENTARIOS_ORDENES).where('orden_id', '==', id).get(),
  ]);
  const porFecha = (a: any, b: any) => (msDeFecha(a.fecha) ?? 0) - (msDeFecha(b.fecha) ?? 0);
  return {
    orden: aOrdenJson(doc),
    historial: hist.docs.map(aHistorialJson).sort(porFecha),
    comentarios: coms.docs.map(aHistorialJson).sort(porFecha),
  };
}

// Lee la orden dentro de la transacción y comprueba el permiso con su estado actual
export async function leerOrdenTx(db: any, tx: any, id: string) {
  const ref = db.collection(COLECCION_ORDENES_TRANSPORTE).doc(id);
  const doc = await tx.get(ref);
  if (!doc.exists) throw new ErrorLogistica('La orden no existe.', 404);
  return { ref, datos: doc.data() || {} };
}

// El solicitante cambia motivo, destino o fecha límite mientras la orden está «solicitado».
export async function editarOrden(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const catalogo = await ubicacionesDelCatalogo(db);
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();
  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeEditarOrden(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'solicitado'
        ? 'Solo quien pidió el traslado, un responsable logístico o un Súper-Admin pueden editar la orden.'
        : datos.estado === 'asignado'
          ? 'Con el transporte asignado, solo un responsable logístico o un Súper-Admin pueden editar la orden.'
          : 'Esta orden ya no se puede editar.', 403);
    }
    // Lo que no cambia no se vuelve a validar: una orden vencida puede cambiar de motivo sin mover la fecha,
    // y un destino que ya no esté en el catálogo puede quedarse como estaba.
    const diaActual = msDeFecha(datos.fecha_limite) !== null ? diaEnEspana(msDeFecha(datos.fecha_limite)!) : null;
    const fechaPedida = body?.fecha_limite ?? diaActual;
    const destinoPedido = body?.ubicacion_destino ?? datos.ubicacion_destino;
    const v = validarDatosOrden(
      { motivo: body?.motivo ?? datos.motivo, ubicacion_destino: destinoPedido, fecha_limite: fechaPedida },
      { id: datos.vehiculo_id, ubicacion: datos.ubicacion_origen },
      destinoPedido === datos.ubicacion_destino ? [...catalogo, datos.ubicacion_destino] : catalogo,
      fechaPedida === diaActual && diaActual ? Math.min(ahora.getTime(), msDeFecha(datos.fecha_limite)!) : ahora.getTime(),
    );
    const nuevos = { motivo: v.motivo, ubicacion_destino: v.ubicacion_destino, fecha_limite: new Date(v.fecha_limite_ms) };
    const cambios = cambiosEntre({ ...datos, fecha_limite: comoDate(datos.fecha_limite) }, nuevos, ['motivo', 'ubicacion_destino', 'fecha_limite']);
    if (cambios.length === 0) return;
    tx.update(ref, { ...nuevos, actualizado_en: ahora, actualizado_por_uid: usuario.id });
    tx.set(histRef, entradaHistorial(id, usuario, ahora, 'editada', cambios));
  });
  return obtenerOrden(db, id);
}

// Asignar a un viaje y cancelar: ver viajesService (dependen del viaje).

export async function listarUbicaciones(db: any): Promise<string[]> {
  return ubicacionesDelCatalogo(db);
}

// ---------- Comentarios de entrega ----------

export const MAX_LLAVES = 20;
export const MAX_TEXTO_COMENTARIO = 1000;

// Valida el comentario: texto libre y casillas rápidas (Documentación, Llaves con nº, Ficha técnica, Otros).
export function validarComentario(body: any) {
  const texto = String(body?.texto ?? '').trim();
  if (texto.length > MAX_TEXTO_COMENTARIO) throw new ErrorLogistica('El comentario es demasiado largo.');
  const documentacion = body?.documentacion === true;
  const ficha_tecnica = body?.ficha_tecnica === true;
  const otros = body?.otros === true;
  const llaves = body?.llaves === true;
  let llaves_num: number | null = null;
  if (llaves) {
    llaves_num = Number(body?.llaves_num);
    if (!Number.isInteger(llaves_num) || llaves_num < 1 || llaves_num > MAX_LLAVES) {
      throw new ErrorLogistica(`Indica cuántas llaves (de 1 a ${MAX_LLAVES}).`);
    }
  }
  if (otros && !texto) throw new ErrorLogistica('Con «Otros», explica en el comentario qué se entrega.');
  if (!texto && !documentacion && !ficha_tecnica && !otros && !llaves) {
    throw new ErrorLogistica('Escribe un comentario o marca lo que se entrega.');
  }
  return { texto, documentacion, llaves, llaves_num, ficha_tecnica, otros };
}

// Solo se añaden (no se editan ni se borran) y solo con la orden asignada.
export async function agregarComentario(db: any, ordenId: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const datosComentario = validarComentario(body);
  const ref = db.collection(COLECCION_COMENTARIOS_ORDENES).doc();
  await db.runTransaction(async (tx: any) => {
    const { datos } = await leerOrdenTx(db, tx, ordenId);
    if (!puedeComentar(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'solicitado'
        ? 'Los comentarios de entrega se añaden cuando la orden tiene el transporte asignado.'
        : 'Esta orden ya no admite comentarios.', 403);
    }
    tx.set(ref, { orden_id: ordenId, uid: usuario.id, nombre: usuario.nombre, fecha: ahora, ...datosComentario });
  });
  return obtenerOrden(db, ordenId);
}

// ---------- Recepción y reapertura ----------

export interface UsuarioApp { id: string; nombre: string }

// Usuarios de la aplicación para elegir quién recibe el coche (sin dados de baja ni invitados).
export async function listarUsuariosApp(db: any): Promise<UsuarioApp[]> {
  const snap = await db.collection('users').get();
  return snap.docs
    .map((d: any) => ({ id: d.id, datos: d.data() || {} }))
    .filter(({ datos }: any) => !datos.deleted && datos.role && datos.role !== 'invitado')
    .map(({ id, datos }: any) => ({ id, nombre: String(datos.username || datos.email || id) }))
    .sort((a: UsuarioApp, b: UsuarioApp) => a.nombre.localeCompare(b.nombre, 'es'));
}

const MAX_NOMBRE_RECEPTOR = 100;
const MAX_OBSERVACIONES = 1000;

// Movimiento del coche: ubicación nueva, último movimiento y entrada en el histórico de la ficha.
// 'ubicacion' queda como campo modificado a mano para que las sincronizaciones no la pisen.
function movimientoDelCoche(coche: any, destino: string, movimiento: Record<string, any>, usuario: UsuarioServidor, ahora: Date, nota: string) {
  const anterior = coche.ubicacion ?? coche.location ?? null;
  return {
    ubicacion: destino,
    location: destino,
    ultimo_movimiento: movimiento,
    manually_modified_fields: Array.from(new Set([...(Array.isArray(coche.manually_modified_fields) ? coche.manually_modified_fields : []), 'ubicacion'])),
    vehicle_history: [...(Array.isArray(coche.vehicle_history) ? coche.vehicle_history : []), {
      date: ahora.toISOString(),
      user_id: usuario.id,
      user_name: usuario.nombre,
      changes: {
        ubicacion: { old: anterior, new: destino },
        traslado_logistica: { old: null, new: nota },
      },
    }],
  };
}

// Cualquier usuario de Logística confirma la recepción de una orden asignada (ver puedeCerrarOrden).
// En una sola transacción: la orden pasa a «recibido» y el coche pasa a la ubicación destino.
// Observaciones de la recepción y nombre libre de quien recibe (se validan antes que lo demás)
function leerObservaciones(body: any): string {
  const observaciones = String(body?.observaciones ?? '').trim();
  if (observaciones.length > MAX_OBSERVACIONES) throw new ErrorLogistica('Las observaciones son demasiado largas.');
  const receptorLibre = String(body?.receptor_nombre ?? '').trim();
  if (body?.otra_persona === true && !receptorLibre) throw new ErrorLogistica('Escribe el nombre de quien recibe el coche.');
  if (receptorLibre.length > MAX_NOMBRE_RECEPTOR) throw new ErrorLogistica('El nombre de quien recibe es demasiado largo.');
  return observaciones;
}

// Receptor: un usuario de la aplicación (por defecto, quien hace la operación) u «Otra persona» con nombre libre
async function leerReceptor(db: any, tx: any, body: any, usuario: UsuarioServidor): Promise<{ uid: string | null; nombre: string }> {
  const receptorUid = String(body?.receptor_uid ?? '').trim();
  const receptorLibre = String(body?.receptor_nombre ?? '').trim();
  if (body?.otra_persona === true) {
    return { uid: null, nombre: receptorLibre };
  }
  if (receptorUid && receptorUid !== usuario.id) {
    const uDoc = await tx.get(db.collection('users').doc(receptorUid));
    const u = uDoc.exists ? uDoc.data() || {} : null;
    if (!u || u.deleted) throw new ErrorLogistica('El usuario que recibe no existe.', 404);
    return { uid: receptorUid, nombre: String(u.username || u.email || receptorUid) };
  }
  return { uid: usuario.id, nombre: usuario.nombre };
}

export async function confirmarRecepcion(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const observaciones = leerObservaciones(body);
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();

  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeCerrarOrden(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'solicitado'
        ? 'La orden todavía no tiene transporte asignado: no se puede confirmar la recepción.'
        : datos.estado === 'asignado'
          ? 'No tienes permiso para confirmar la recepción de esta orden.'
          : 'Esta orden ya no está pendiente de recepción.', datos.estado === 'asignado' ? 403 : 409);
    }
    const desde = recepcionDisponibleDesde(datos, ahora.getTime());
    if (desde) throw new ErrorLogistica(`La recepción se podrá confirmar a partir del día de transporte (${diaLegible(desde)}).`, 409);
    const fechaMs = validarFechaRecepcion(body?.fecha_recepcion || undefined, datos.dia_transporte, ahora.getTime());
    const estadoCoche = validarCocheRecibido(body, OPCIONES_LLAVES);

    const receptor = await leerReceptor(db, tx, body, usuario);

    const cocheRef = db.collection('vehicles').doc(datos.vehiculo_id);
    const cocheDoc = await tx.get(cocheRef);
    if (!cocheDoc.exists) throw new ErrorLogistica('El coche de la orden ya no existe en Stock.', 409);
    const coche = cocheDoc.data() || {};
    const fecha = new Date(fechaMs);

    tx.update(ref, {
      estado: 'recibido',
      fecha_recepcion: fecha,
      cerrado_por_uid: usuario.id,
      cerrado_por_nombre: usuario.nombre,
      fecha_cierre: ahora,
      receptor_uid: receptor.uid,
      receptor_nombre: receptor.nombre,
      observaciones_recepcion: observaciones,
      recepcion_coche: estadoCoche,
      // Para poder deshacer el movimiento si se reabre
      ubicacion_coche_antes: coche.ubicacion ?? coche.location ?? null,
    });
    const movimiento = movimientoDelCoche(coche, datos.ubicacion_destino, {
      orden_id: id,
      tipo: 'recepcion',
      origen: datos.ubicacion_origen || null,
      destino: datos.ubicacion_destino,
      fecha,
      receptor_nombre: receptor.nombre,
      usuario_uid: usuario.id,
    }, usuario, ahora, `Orden de transporte recibida en ${datos.ubicacion_destino} (recibe ${receptor.nombre})`);
    // Los km que se leen al recibirlo pasan a la ficha (y al histórico si cambian)
    if (coche.km !== estadoCoche.km) {
      movimiento.vehicle_history[movimiento.vehicle_history.length - 1].changes.km = { old: coche.km ?? null, new: estadoCoche.km };
    }
    tx.update(cocheRef, {
      ...movimiento,
      km: estadoCoche.km,
      manually_modified_fields: Array.from(new Set([...movimiento.manually_modified_fields, 'km'])),
    });
    tx.set(histRef, entradaHistorial(id, usuario, ahora, 'recibida', [
      { campo: 'estado', anterior: 'asignado', nuevo: 'recibido' },
      { campo: 'receptor_nombre', anterior: null, nuevo: receptor.nombre },
      { campo: 'fecha_recepcion', anterior: null, nuevo: fecha.toISOString() },
      { campo: 'km', anterior: null, nuevo: estadoCoche.km },
      { campo: 'llaves', anterior: null, nuevo: estadoCoche.llaves },
      { campo: 'libros', anterior: null, nuevo: estadoCoche.libros.toUpperCase() },
      ...(observaciones ? [{ campo: 'observaciones_recepcion', anterior: null, nuevo: observaciones }] : []),
    ]));
  });
  const detalle = await obtenerOrden(db, id);
  const o = detalle.orden;
  // Al solicitante y al responsable que asignó el transporte (si no consta, a todos los responsables)
  const responsables = o.asignado_por_uid ? [o.asignado_por_uid] : await responsablesLogisticos(db).catch(() => []);
  await notificar(db, [o.solicitante_uid, ...responsables], {
    tipo: 'orden_recibida',
    titulo: 'Coche recibido',
    mensaje: `${o.matricula} ya está en ${o.ubicacion_destino} (recibe ${o.receptor_nombre})`,
    orden_id: id,
    matricula: o.matricula,
  }, usuario, ahora);
  return detalle;
}

// Corregir una recepción confirmada (responsable logístico, Súper-Admin o quien la confirmó), con las mismas
// reglas que al confirmarla y un motivo. La orden sigue «recibida» y el coche en el destino. Si cambian los km,
// se cambian también en la ficha, salvo que en Stock se hayan tocado después de la recepción.
export async function corregirRecepcion(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const motivo = String(body?.motivo ?? '').trim();
  if (!motivo) throw new ErrorLogistica('Indica el motivo de la corrección.');
  if (motivo.length > 500) throw new ErrorLogistica('El motivo de la corrección es demasiado largo.');
  const observaciones = leerObservaciones(body);
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();

  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeCorregirRecepcion(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'recibido'
        ? 'Solo un responsable logístico, un Súper-Admin o quien confirmó la recepción pueden corregirla.'
        : 'Solo se corrigen recepciones de órdenes recibidas.', datos.estado === 'recibido' ? 403 : 409);
    }
    const fechaMs = validarFechaRecepcion(body?.fecha_recepcion || undefined, datos.dia_transporte, ahora.getTime());
    const estadoCoche = validarCocheRecibido(body, OPCIONES_LLAVES);
    const receptor = await leerReceptor(db, tx, body, usuario);
    const antes = datos.recepcion_coche || {};
    const fechaAntes = msDeFecha(datos.fecha_recepcion);

    const cambios: { campo: string; anterior: any; nuevo: any }[] = [];
    const anota = (campo: string, anterior: any, nuevo: any) => { if ((anterior ?? null) !== (nuevo ?? null)) cambios.push({ campo, anterior: anterior ?? null, nuevo: nuevo ?? null }); };
    anota('receptor_nombre', datos.receptor_nombre, receptor.nombre);
    if (fechaAntes !== fechaMs) cambios.push({ campo: 'fecha_recepcion', anterior: fechaAntes === null ? null : new Date(fechaAntes).toISOString(), nuevo: new Date(fechaMs).toISOString() });
    anota('km', antes.km, estadoCoche.km);
    anota('llaves', antes.llaves, estadoCoche.llaves);
    anota('libros', antes.libros ? String(antes.libros).toUpperCase() : null, estadoCoche.libros.toUpperCase());
    anota('km_foto', antes.km_foto || '', estadoCoche.km_foto);
    anota('llaves_foto', antes.llaves_foto || '', estadoCoche.llaves_foto);
    anota('libros_foto', antes.libros_foto || '', estadoCoche.libros_foto);
    anota('observaciones_recepcion', datos.observaciones_recepcion || '', observaciones);
    if (!cambios.length) throw new ErrorLogistica('No has cambiado ningún dato de la recepción.');

    // Los km de la ficha solo se corrigen si siguen siendo los de esta recepción
    const cambiaKm = antes.km !== estadoCoche.km;
    let cocheRef: any = null; let coche: any = null;
    if (cambiaKm) {
      cocheRef = db.collection('vehicles').doc(datos.vehiculo_id);
      const cocheDoc = await tx.get(cocheRef);
      if (!cocheDoc.exists) throw new ErrorLogistica('El coche de la orden ya no existe en Stock.', 409);
      coche = cocheDoc.data() || {};
      if (antes.km != null && coche.km !== antes.km) {
        throw new ErrorLogistica(`Los kilómetros del coche se han cambiado en Stock después de la recepción (ahora ${coche.km ?? 'sin dato'}). Corrígelos en la ficha del coche.`, 409);
      }
    }

    tx.update(ref, {
      fecha_recepcion: new Date(fechaMs),
      receptor_uid: receptor.uid,
      receptor_nombre: receptor.nombre,
      observaciones_recepcion: observaciones,
      recepcion_coche: estadoCoche,
      recepcion_corregida_por_uid: usuario.id,
      recepcion_corregida_por_nombre: usuario.nombre,
      fecha_correccion_recepcion: ahora,
    });
    if (cambiaKm) {
      tx.update(cocheRef, {
        km: estadoCoche.km,
        manually_modified_fields: Array.from(new Set([...(Array.isArray(coche.manually_modified_fields) ? coche.manually_modified_fields : []), 'km'])),
        vehicle_history: [...(Array.isArray(coche.vehicle_history) ? coche.vehicle_history : []), {
          date: ahora.toISOString(),
          user_id: usuario.id,
          user_name: usuario.nombre,
          changes: {
            km: { old: coche.km ?? null, new: estadoCoche.km },
            traslado_logistica: { old: null, new: `Recepción de la orden de transporte corregida (${motivo})` },
          },
        }],
      });
    }
    tx.set(histRef, entradaHistorial(id, usuario, ahora, 'recepcion_corregida', [...cambios, { campo: 'motivo_correccion', anterior: null, nuevo: motivo }]));
  });
  return obtenerOrden(db, id);
}

// Responsable logístico o Súper-Admin: la orden vuelve a «asignado» y el coche a la ubicación que tenía.
// Si el coche se ha movido desde la recepción, no se deshace nada (habría que revisarlo a mano).
export async function reabrirOrden(db: any, id: string, body: any, usuario: UsuarioServidor, ahora: Date = new Date()) {
  const motivo = String(body?.motivo ?? '').trim();
  if (!motivo) throw new ErrorLogistica('Indica el motivo de la reapertura.');
  if (motivo.length > 500) throw new ErrorLogistica('El motivo de la reapertura es demasiado largo.');
  const histRef = db.collection(COLECCION_HISTORIAL_ORDENES).doc();

  await db.runTransaction(async (tx: any) => {
    const { ref, datos } = await leerOrdenTx(db, tx, id);
    if (!puedeReabrirOrden(usuario, datos)) {
      throw new ErrorLogistica(datos.estado === 'recibido'
        ? 'Solo un responsable logístico o un Súper-Admin pueden reabrir una orden.'
        : 'Solo se reabren órdenes recibidas.', 403);
    }
    const cocheRef = db.collection('vehicles').doc(datos.vehiculo_id);
    const cocheDoc = await tx.get(cocheRef);
    if (!cocheDoc.exists) throw new ErrorLogistica('El coche de la orden ya no existe en Stock.', 409);
    const coche = cocheDoc.data() || {};
    const actual = coche.ubicacion ?? coche.location ?? null;
    if (actual !== datos.ubicacion_destino || (coche.ultimo_movimiento?.orden_id && coche.ultimo_movimiento.orden_id !== id)) {
      throw new ErrorLogistica(
        `El coche ya no está en ${datos.ubicacion_destino} (ahora: ${actual || 'sin ubicación'}). Revisa la ubicación en Stock antes de reabrir.`, 409);
    }
    const vuelta = datos.ubicacion_coche_antes ?? datos.ubicacion_origen ?? null;

    tx.update(ref, {
      estado: 'asignado',
      fecha_recepcion: null,
      cerrado_por_uid: null,
      cerrado_por_nombre: null,
      fecha_cierre: null,
      receptor_uid: null,
      receptor_nombre: null,
      observaciones_recepcion: null,
      recepcion_coche: null,
      ubicacion_coche_antes: null,
      reabierto_por_uid: usuario.id,
      reabierto_por_nombre: usuario.nombre,
      fecha_reapertura: ahora,
      motivo_reapertura: motivo,
    });
    tx.update(cocheRef, movimientoDelCoche(coche, vuelta, {
      orden_id: id,
      tipo: 'reapertura',
      origen: datos.ubicacion_destino,
      destino: vuelta,
      fecha: ahora,
      usuario_uid: usuario.id,
    }, usuario, ahora, `Orden de transporte reabierta: vuelve a ${vuelta || 'sin ubicación'} (${motivo})`));
    tx.set(histRef, entradaHistorial(id, usuario, ahora, 'reabierta', [
      { campo: 'estado', anterior: 'recibido', nuevo: 'asignado' },
      { campo: 'receptor_nombre', anterior: datos.receptor_nombre ?? null, nuevo: null },
      { campo: 'motivo_reapertura', anterior: null, nuevo: motivo },
    ]));
  });
  return obtenerOrden(db, id);
}
