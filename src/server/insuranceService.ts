// Operaciones de Seguros sobre Firestore (Admin SDK). Cada operación que cambia
// datos se hace en una transacción para que póliza y asignaciones queden siempre
// coherentes. Las reglas de negocio están en src/lib/insurance.ts.
import {
  Poliza, AsignacionPoliza, PolizaInput, MotivoBaja,
  validarPoliza, validarAsignacion, validarFinAsignacion, validarCancelacion, validarRenovacion,
  cocheEnUso, hoyISO,
} from '../lib/insurance';
import { matriculaComprobable, variantesMatricula } from '../lib/matriculaUnica';

export const COL_POLIZAS = 'polizas';
export const COL_ASIGNACIONES = 'asignaciones_poliza';
const COL_VEHICULOS = 'vehicles';
const COL_COCHES_LEGACY = 'appraisals';

export class SegurosError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const ahora = () => new Date().toISOString();
const falla = (error: string | null) => { if (error) throw new SegurosError(error); };

const marcaModelo = (c: any) => c?.brand_model || [c?.car_features?.brand, c?.car_features?.model].filter(Boolean).join(' ') || '';

const limpiarInput = (i: any): PolizaInput => ({
  sociedad: String(i?.sociedad ?? '').trim().toLocaleUpperCase('es-ES'),
  compania: String(i?.compania ?? '').trim().toLocaleUpperCase('es-ES'),
  numero_poliza: String(i?.numero_poliza ?? '').trim(),
  prima: Number(i?.prima),
  franquicia: Number(i?.franquicia),
  fecha_inicio: String(i?.fecha_inicio ?? ''),
  fecha_fin: String(i?.fecha_fin ?? ''),
  observaciones: String(i?.observaciones ?? '').trim(),
});

const aPoliza = (doc: any): Poliza => ({ id: doc.id, ...doc.data() });
const aAsignacion = (doc: any): AsignacionPoliza => ({ id: doc.id, ...doc.data() });

async function existeNumero(db: any, input: PolizaInput, excluirId?: string, tx?: any) {
  const q = db.collection(COL_POLIZAS).where('numero_poliza', '==', input.numero_poliza);
  const snap = tx ? await tx.get(q) : await q.get();
  return snap.docs.some((d: any) =>
    d.id !== excluirId &&
    String(d.data().compania).trim().toLowerCase() === input.compania.toLowerCase() &&
    d.data().estado !== 'cancelada'
  );
}

// ---------- Datos del coche al día ----------
// Cada asignación (y el vehiculo_actual de la póliza) guarda una copia de la matrícula y el
// modelo del coche al asignarlo. Si después se corrigen en la ficha del coche, al leer se
// toman los de la ficha y se guardan, para que Seguros muestre siempre los datos actuales.

async function leerDocCoche(db: any, id: string, tx?: any): Promise<any> {
  const refV = db.collection(COL_VEHICULOS).doc(id);
  const docV = tx ? await tx.get(refV).catch(() => null) : await refV.get().catch(() => null);
  if (docV && docV.exists) return docV;
  const refA = db.collection(COL_COCHES_LEGACY).doc(id);
  return tx ? tx.get(refA).catch(() => null) : refA.get().catch(() => null);
}

async function datosActualesCoches(db: any, ids: string[]): Promise<Map<string, { matricula: string; marca_modelo: string }>> {
  const unicos = Array.from(new Set(ids.filter(Boolean)));
  const docs = await Promise.all(unicos.map(id => leerDocCoche(db, id)));
  const mapa = new Map<string, { matricula: string; marca_modelo: string }>();
  docs.forEach((d: any, i) => {
    if (!d || !d.exists) return;  // coche borrado: se deja la copia guardada
    const c = d.data() || {};
    mapa.set(unicos[i], { matricula: c.plate || '', marca_modelo: marcaModelo(c) });
  });
  return mapa;
}

const difiere = (guardado: { matricula?: string; marca_modelo?: string }, actual: { matricula: string; marca_modelo: string }) =>
  (!!actual.matricula && guardado.matricula !== actual.matricula) || (!!actual.marca_modelo && guardado.marca_modelo !== actual.marca_modelo);

const actualizados = (actual: { matricula: string; marca_modelo: string }, guardado: { matricula?: string; marca_modelo?: string }) => ({
  matricula: actual.matricula || guardado.matricula || '',
  marca_modelo: actual.marca_modelo || guardado.marca_modelo || '',
});

// Nunca hace fallar la lectura: si no puede guardar la corrección, la devuelve igualmente.
async function guardarSinFallar(escrituras: Promise<any>[]) {
  const r = await Promise.allSettled(escrituras);
  const fallos = r.filter(x => x.status === 'rejected');
  if (fallos.length) console.warn(`[Seguros] No se pudieron actualizar ${fallos.length} copias de datos del coche.`);
}

export async function sincronizarAsignaciones(db: any, lista: AsignacionPoliza[]): Promise<AsignacionPoliza[]> {
  if (!lista.length) return lista;
  const actuales = await datosActualesCoches(db, lista.map(a => a.vehiculo_id));
  const escrituras: Promise<any>[] = [];
  const resultado = lista.map(a => {
    const actual = actuales.get(a.vehiculo_id);
    if (!actual || !difiere(a, actual)) return a;
    const cambios = actualizados(actual, a);
    escrituras.push(db.collection(COL_ASIGNACIONES).doc(a.id).update(cambios));
    // La póliza guarda también la copia de su asignación vigente
    if (!a.hasta) escrituras.push(sincronizarVehiculoActual(db, a.poliza_id, a.id, cambios));
    return { ...a, ...cambios };
  });
  await guardarSinFallar(escrituras);
  return resultado;
}

async function sincronizarVehiculoActual(db: any, polizaId: string, asignacionId: string, cambios: { matricula: string; marca_modelo: string }) {
  const ref = db.collection(COL_POLIZAS).doc(polizaId);
  const doc = await ref.get();
  const actual = doc.exists ? doc.data()?.vehiculo_actual : null;
  if (!actual || actual.asignacion_id !== asignacionId) return;
  await ref.update({ vehiculo_actual: { ...actual, ...cambios } });
}

export async function sincronizarPolizas(db: any, lista: Poliza[]): Promise<Poliza[]> {
  const conCoche = lista.filter(p => p.vehiculo_actual?.vehiculo_id);
  if (!conCoche.length) return lista;
  const actuales = await datosActualesCoches(db, conCoche.map(p => p.vehiculo_actual!.vehiculo_id));
  const escrituras: Promise<any>[] = [];
  const resultado = lista.map(p => {
    const va = p.vehiculo_actual;
    const actual = va ? actuales.get(va.vehiculo_id) : undefined;
    if (!va || !actual || !difiere(va, actual)) return p;
    const cambios = actualizados(actual, va);
    const vehiculo_actual = { ...va, ...cambios };
    escrituras.push(db.collection(COL_POLIZAS).doc(p.id).update({ vehiculo_actual }));
    if (va.asignacion_id) escrituras.push(db.collection(COL_ASIGNACIONES).doc(va.asignacion_id).update(cambios));
    return { ...p, vehiculo_actual };
  });
  await guardarSinFallar(escrituras);
  return resultado;
}

// ---------- Lecturas ----------

export async function listarPolizas(db: any): Promise<Poliza[]> {
  const snap = await db.collection(COL_POLIZAS).get();
  return sincronizarPolizas(db, snap.docs.map(aPoliza));
}

export async function detallePoliza(db: any, id: string) {
  const doc = await db.collection(COL_POLIZAS).doc(id).get();
  if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
  const [poliza] = await sincronizarPolizas(db, [aPoliza(doc)]);

  const asignaciones = (await sincronizarAsignaciones(db,
    (await db.collection(COL_ASIGNACIONES).where('poliza_id', '==', id).get()).docs.map(aAsignacion)))
    .sort((a: AsignacionPoliza, b: AsignacionPoliza) => b.desde.localeCompare(a.desde));

  // Cadena de renovaciones: de la más antigua a la más reciente
  const cadena: Poliza[] = [poliza];
  let anterior = poliza.renovacion_de;
  while (anterior && cadena.length < 50) {
    const d = await db.collection(COL_POLIZAS).doc(anterior).get();
    if (!d.exists) break;
    cadena.unshift(aPoliza(d));
    anterior = d.data().renovacion_de;
  }
  let siguiente = poliza.renovada_por;
  while (siguiente && cadena.length < 50) {
    const d = await db.collection(COL_POLIZAS).doc(siguiente).get();
    if (!d.exists) break;
    cadena.push(aPoliza(d));
    siguiente = d.data().renovada_por;
  }

  return { poliza, asignaciones, cadena };
}

export async function asignacionesDeVehiculo(db: any, vehiculoId: string): Promise<AsignacionPoliza[]> {
  return (await sincronizarAsignaciones(db,
    (await db.collection(COL_ASIGNACIONES).where('vehiculo_id', '==', vehiculoId).get()).docs.map(aAsignacion)))
    .sort((a: AsignacionPoliza, b: AsignacionPoliza) => b.desde.localeCompare(a.desde));
}

export async function listarAsignaciones(db: any): Promise<AsignacionPoliza[]> {
  return sincronizarAsignaciones(db, (await db.collection(COL_ASIGNACIONES).get()).docs.map(aAsignacion));
}

export async function asignacionesVigentes(db: any): Promise<AsignacionPoliza[]> {
  return sincronizarAsignaciones(db, (await db.collection(COL_ASIGNACIONES).where('hasta', '==', null).get()).docs.map(aAsignacion));
}

// Coches que se pueden asegurar (Estado del coche = Uso), indicando si ya tienen póliza.
export async function cochesEnUso(db: any) {
  const [vehiculosSnap, vigentes] = await Promise.all([
    db.collection(COL_VEHICULOS).get().catch(() => ({ docs: [] })),
    asignacionesVigentes(db),
  ]);
  const coches = vehiculosSnap.docs.length > 0
    ? vehiculosSnap
    : await db.collection(COL_COCHES_LEGACY).get();
  const porCoche = new Map(vigentes.map(a => [a.vehiculo_id, a]));
  return coches.docs
    .filter((d: any) => cocheEnUso(d.data() || {}))
    .map((d: any) => {
      const c = d.data();
      const a = porCoche.get(d.id);
      return {
        id: d.id,
        matricula: c.plate || '',
        marca_modelo: marcaModelo(c),
        coche_asignado_a: c.coche_asignado_a || '',
        ubicacion: c.ubicacion || '',
        poliza_actual: a ? { poliza_id: a.poliza_id, numero_poliza: a.numero_poliza, compania: a.compania } : null,
      };
    })
    .sort((a: any, b: any) => a.matricula.localeCompare(b.matricula));
}

// ---------- Escrituras ----------

export async function crearPoliza(db: any, datos: any, uid: string): Promise<Poliza> {
  const input = limpiarInput(datos);
  falla(validarPoliza(input));
  if (await existeNumero(db, input)) throw new SegurosError(`Ya existe la póliza ${input.numero_poliza} de ${input.compania}.`);
  const ref = db.collection(COL_POLIZAS).doc();
  const poliza = {
    ...input,
    estado: 'activa',
    renovacion_de: null,
    renovada_por: null,
    vehiculo_actual: null,
    created_at: ahora(),
    created_by: uid,
  };
  await ref.set(poliza);
  return { id: ref.id, ...poliza } as Poliza;
}

export async function editarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const input = limpiarInput(datos);
  falla(validarPoliza(input));
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
    const poliza = aPoliza(doc);
    if (poliza.estado !== 'activa') throw new SegurosError('Solo se pueden editar pólizas activas.');
    if (await existeNumero(db, input, id, tx)) throw new SegurosError(`Ya existe la póliza ${input.numero_poliza} de ${input.compania}.`);
    const actual = poliza.vehiculo_actual;
    if (actual && input.fecha_inicio > actual.desde) {
      throw new SegurosError(`La póliza está asignada desde el ${actual.desde}; el inicio no puede ser posterior.`);
    }
    const cambios: any = { ...input, updated_at: ahora(), updated_by: uid };
    // Si cambia la prima con un coche asignado, la asignación vigente toma la nueva prima
    if (actual && actual.prima !== input.prima) {
      cambios.vehiculo_actual = { ...actual, prima: input.prima };
      tx.update(db.collection(COL_ASIGNACIONES).doc(actual.asignacion_id), { prima: input.prima });
    }
    tx.update(ref, cambios);
  });
}

// Póliza vigente asignada a OTRA ficha de coche que hoy tiene la misma matrícula (coche
// duplicado o matrícula mal escrita). Se miran las matrículas actuales de las fichas, no las
// copias guardadas en asignaciones antiguas, para no bloquear cuando una matrícula ya se corrigió.
// Solo lecturas, para poder usarse dentro de la transacción.
async function asignacionVigenteMismaMatricula(db: any, tx: any, vehiculoId: string, matricula: any): Promise<AsignacionPoliza | null> {
  if (!matriculaComprobable(matricula)) return null;
  const variantes = Array.from(new Set([String(matricula).trim(), ...variantesMatricula(matricula)])).filter(Boolean);

  const [fichasV, fichasA] = await Promise.all([
    Promise.all(variantes.map(v => tx.get(db.collection(COL_VEHICULOS).where('plate', '==', v)).catch(() => ({ docs: [] })))),
    Promise.all(variantes.map(v => tx.get(db.collection(COL_COCHES_LEGACY).where('plate', '==', v)).catch(() => ({ docs: [] })))),
  ]);
  const fichas = [...fichasV, ...fichasA];
  const otrasFichas = new Set<string>(fichas.flatMap((s: any) => s.docs.map((d: any) => d.id)).filter((fid: string) => fid !== vehiculoId));
  const vigentes = await Promise.all([...otrasFichas].map(fid =>
    tx.get(db.collection(COL_ASIGNACIONES).where('vehiculo_id', '==', fid).where('hasta', '==', null))));
  const a = vigentes.flatMap((s: any) => s.docs.map(aAsignacion))[0];
  // El mensaje muestra la matrícula de la ficha que se quiere asegurar
  return a ? { ...a, matricula: String(matricula) } : null;
}

export async function asignarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const vehiculoId = String(datos?.vehiculo_id ?? '');
  const desde = String(datos?.desde ?? hoyISO());
  const prima = Number(datos?.prima);
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const [polizaDoc, cocheDoc, vigPoliza, vigCoche] = await Promise.all([
      tx.get(ref),
      vehiculoId ? leerDocCoche(db, vehiculoId, tx) : Promise.resolve(null),
      tx.get(db.collection(COL_ASIGNACIONES).where('poliza_id', '==', id).where('hasta', '==', null)),
      vehiculoId ? tx.get(db.collection(COL_ASIGNACIONES).where('vehiculo_id', '==', vehiculoId).where('hasta', '==', null)) : Promise.resolve({ docs: [] }),
    ]);
    if (!polizaDoc.exists) throw new SegurosError('La póliza no existe.', 404);
    const poliza = aPoliza(polizaDoc);
    const coche = cocheDoc && cocheDoc.exists ? { id: cocheDoc.id, ...cocheDoc.data() } : null;
    const mismaMatricula = coche ? await asignacionVigenteMismaMatricula(db, tx, vehiculoId, (coche as any).plate) : null;
    falla(validarAsignacion({
      poliza,
      vehiculo: coche,
      asignacionVigentePoliza: vigPoliza.docs[0] ? aAsignacion(vigPoliza.docs[0]) : null,
      asignacionVigenteVehiculo: vigCoche.docs[0] ? aAsignacion(vigCoche.docs[0]) : null,
      asignacionVigenteMismaMatricula: mismaMatricula,
      desde,
      prima,
    }));

    const asigRef = db.collection(COL_ASIGNACIONES).doc();
    const asignacion = {
      poliza_id: id,
      compania: poliza.compania,
      numero_poliza: poliza.numero_poliza,
      vehiculo_id: vehiculoId,
      matricula: (coche as any).plate || '',
      marca_modelo: marcaModelo(coche),
      desde,
      hasta: null,
      prima,
      motivo_baja: null,
      observaciones: String(datos?.observaciones ?? '').trim(),
      created_at: ahora(),
      created_by: uid,
      closed_by: null,
    };
    tx.set(asigRef, asignacion);
    tx.update(ref, {
      prima,
      vehiculo_actual: {
        asignacion_id: asigRef.id,
        vehiculo_id: vehiculoId,
        matricula: asignacion.matricula,
        marca_modelo: asignacion.marca_modelo,
        desde,
        prima,
      },
      updated_at: ahora(),
      updated_by: uid,
    });
  });
}

async function cerrarAsignacionVigente(db: any, tx: any, polizaId: string) {
  const snap = await tx.get(db.collection(COL_ASIGNACIONES).where('poliza_id', '==', polizaId).where('hasta', '==', null));
  return snap.docs[0] ? aAsignacion(snap.docs[0]) : null;
}

export async function desasignarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const hasta = String(datos?.hasta ?? hoyISO());
  const motivo: MotivoBaja = datos?.motivo || 'otro';
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
    const vigente = await cerrarAsignacionVigente(db, tx, id);
    falla(validarFinAsignacion(vigente, hasta));
    tx.update(db.collection(COL_ASIGNACIONES).doc(vigente!.id), {
      hasta,
      motivo_baja: motivo,
      observaciones: String(datos?.observaciones ?? vigente!.observaciones ?? '').trim(),
      closed_by: uid,
    });
    tx.update(ref, { vehiculo_actual: null, updated_at: ahora(), updated_by: uid });
  });
}

export async function cancelarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const fecha = String(datos?.fecha ?? hoyISO());
  const motivo = String(datos?.motivo ?? '').trim();
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
    const poliza = aPoliza(doc);
    falla(validarCancelacion(poliza, fecha));
    const vigente = await cerrarAsignacionVigente(db, tx, id);
    if (vigente) {
      falla(validarFinAsignacion(vigente, fecha));
      tx.update(db.collection(COL_ASIGNACIONES).doc(vigente.id), { hasta: fecha, motivo_baja: 'cancelacion', closed_by: uid });
    }
    tx.update(ref, {
      estado: 'cancelada',
      cancelada_fecha: fecha,
      cancelada_motivo: motivo,
      vehiculo_actual: null,
      updated_at: ahora(),
      updated_by: uid,
    });
  });
}

// Eliminar borra la póliza y todo su historial de coches, esté en el estado que esté.
// Si era la renovación de otra, la anterior vuelve a quedar pendiente de decidir (activa);
// si otra la había renovado, esa sigue igual pero pierde el enlace.
export async function eliminarPoliza(db: any, id: string, uid: string): Promise<{ asignaciones: number }> {
  return db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
    const poliza = aPoliza(doc);
    const asignaciones = await tx.get(db.collection(COL_ASIGNACIONES).where('poliza_id', '==', id));
    const anteriorRef = poliza.renovacion_de ? db.collection(COL_POLIZAS).doc(poliza.renovacion_de) : null;
    const siguienteRef = poliza.renovada_por ? db.collection(COL_POLIZAS).doc(poliza.renovada_por) : null;
    const anterior = anteriorRef ? await tx.get(anteriorRef) : null;
    const siguiente = siguienteRef ? await tx.get(siguienteRef) : null;

    asignaciones.docs.forEach((a: any) => tx.delete(db.collection(COL_ASIGNACIONES).doc(a.id)));
    if (anterior?.exists && anterior.data().renovada_por === id) {
      tx.update(anteriorRef, {
        renovada_por: null,
        ...(anterior.data().estado === 'renovada' ? { estado: 'activa' } : {}),
        updated_at: ahora(),
        updated_by: uid,
      });
    }
    if (siguiente?.exists && siguiente.data().renovacion_de === id) {
      tx.update(siguienteRef, { renovacion_de: null, updated_at: ahora(), updated_by: uid });
    }
    tx.delete(ref);
    return { asignaciones: asignaciones.docs.length };
  });
}

// Renovar crea una póliza nueva (puede cambiar número, compañía, prima y franquicia)
// enlazada a la anterior, que queda como "renovada". Si la anterior cubría un coche,
// esa asignación se cierra y, si se pide, el coche pasa a la nueva póliza.
export async function renovarPoliza(db: any, id: string, datos: any, uid: string): Promise<Poliza> {
  const input = limpiarInput(datos);
  const mantenerCoche = datos?.mantener_coche !== false;
  let nueva: any = null;
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_POLIZAS).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new SegurosError('La póliza no existe.', 404);
    const anterior = aPoliza(doc);
    falla(validarRenovacion(anterior, input));
    const mismoNumero = input.numero_poliza === anterior.numero_poliza && input.compania.toLowerCase() === anterior.compania.toLowerCase();
    if (!mismoNumero && await existeNumero(db, input, id, tx)) {
      throw new SegurosError(`Ya existe la póliza ${input.numero_poliza} de ${input.compania}.`);
    }
    const vigente = await cerrarAsignacionVigente(db, tx, id);
    let coche: any = null;
    if (vigente && mantenerCoche) {
      const cocheDoc = await leerDocCoche(db, vigente.vehiculo_id, tx);
      coche = cocheDoc && cocheDoc.exists ? cocheDoc.data() : null;
      if (!coche || !cocheEnUso(coche)) {
        throw new SegurosError(`El coche ${vigente.matricula} ya no está en Uso; renueva sin mantener el coche y asígnala después.`);
      }
    }

    const nuevaRef = db.collection(COL_POLIZAS).doc();
    nueva = {
      ...input,
      estado: 'activa',
      renovacion_de: id,
      renovada_por: null,
      vehiculo_actual: null,
      created_at: ahora(),
      created_by: uid,
    };

    if (vigente) {
      tx.update(db.collection(COL_ASIGNACIONES).doc(vigente.id), {
        hasta: input.fecha_inicio,
        motivo_baja: 'renovacion',
        closed_by: uid,
      });
      if (mantenerCoche) {
        const asigRef = db.collection(COL_ASIGNACIONES).doc();
        tx.set(asigRef, {
          poliza_id: nuevaRef.id,
          compania: input.compania,
          numero_poliza: input.numero_poliza,
          vehiculo_id: vigente.vehiculo_id,
          matricula: vigente.matricula,
          marca_modelo: vigente.marca_modelo,
          desde: input.fecha_inicio,
          hasta: null,
          prima: input.prima,
          motivo_baja: null,
          observaciones: '',
          created_at: ahora(),
          created_by: uid,
          closed_by: null,
        });
        nueva.vehiculo_actual = {
          asignacion_id: asigRef.id,
          vehiculo_id: vigente.vehiculo_id,
          matricula: vigente.matricula,
          marca_modelo: vigente.marca_modelo,
          desde: input.fecha_inicio,
          prima: input.prima,
        };
      }
    }

    tx.set(nuevaRef, nueva);
    tx.update(ref, { estado: 'renovada', renovada_por: nuevaRef.id, vehiculo_actual: null, updated_at: ahora(), updated_by: uid });
    nueva = { id: nuevaRef.id, ...nueva };
  });
  return nueva as Poliza;
}
