// Operaciones de Pólizas de financiación sobre Firestore (Admin SDK). Las que cambian datos
// van en transacción para que el número secuencial y los traspasos queden coherentes.
// Las reglas de negocio están en src/lib/financiacion.ts.
import {
  PolizaFinanciacion, FinanciacionInput, CocheFinanciado,
  validarFinanciacion, validarCierre, validarTraspaso, cocheFinanciable, siguienteNumero, hoyISO,
} from '../lib/financiacion';

export const COL_FINANCIACION = 'polizas_financiacion';
const COL_VEHICULOS = 'vehicles';
const COL_COCHES_LEGACY = 'appraisals';

export class FinanciacionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const ahora = () => new Date().toISOString();
const falla = (error: string | null) => { if (error) throw new FinanciacionError(error); };

const modeloDe = (c: any) => c?.brand_model || [c?.car_features?.brand, c?.car_features?.model].filter(Boolean).join(' ') || '';

const limpiarInput = (i: any): FinanciacionInput => ({
  vehiculo_id: String(i?.vehiculo_id ?? '').trim(),
  nombre_poliza: String(i?.nombre_poliza ?? '').trim().toLocaleUpperCase('es-ES'),
  contrato: String(i?.contrato ?? '').trim().toLocaleUpperCase('es-ES'),
  factura: String(i?.factura ?? '').trim().toLocaleUpperCase('es-ES'),
  financiado: Number(i?.financiado),
  fecha_inicio: String(i?.fecha_inicio ?? ''),
  fecha_fin: String(i?.fecha_fin ?? ''),
  observaciones: String(i?.observaciones ?? '').trim(),
});

const aPoliza = (doc: any): PolizaFinanciacion => ({ id: doc.id, ...doc.data() });

const datosCoche = (id: string, c: any): CocheFinanciado => ({
  vehiculo_id: id,
  matricula: c?.plate || '',
  bastidor: c?.vin || '',
  modelo: modeloDe(c),
});

// Lee el coche y comprueba que se puede financiar y que no tiene otra póliza activa
async function cocheParaPoliza(db: any, tx: any, vehiculoId: string, excluirPolizaId?: string): Promise<CocheFinanciado> {
  let cocheDoc = await tx.get(db.collection(COL_VEHICULOS).doc(vehiculoId));
  if (!cocheDoc?.exists) {
    cocheDoc = await tx.get(db.collection(COL_COCHES_LEGACY).doc(vehiculoId));
  }
  if (!cocheDoc?.exists) throw new FinanciacionError('El coche no existe.', 404);
  const coche = cocheDoc.data();
  if (!cocheFinanciable(coche)) throw new FinanciacionError('Solo se pueden financiar coches comprados que no estén vendidos.');
  const activas = await tx.get(db.collection(COL_FINANCIACION).where('vehiculo_id', '==', vehiculoId).where('estado', '==', 'activa'));
  const otra = activas.docs.find((d: any) => d.id !== excluirPolizaId);
  if (otra) throw new FinanciacionError(`El coche ${coche.plate || ''} ya tiene la póliza activa nº ${otra.data().numero} (${otra.data().nombre_poliza}).`);
  return datosCoche(vehiculoId, coche);
}

async function nuevoNumero(db: any, tx: any): Promise<number> {
  const todas = await tx.get(db.collection(COL_FINANCIACION));
  return siguienteNumero(todas.docs.map((d: any) => d.data().numero));
}

// ---------- Lecturas ----------

export async function listarPolizas(db: any): Promise<PolizaFinanciacion[]> {
  const snap = await db.collection(COL_FINANCIACION).get();
  return snap.docs.map(aPoliza).sort((a: PolizaFinanciacion, b: PolizaFinanciacion) => b.numero - a.numero);
}

export async function polizasDeVehiculo(db: any, vehiculoId: string): Promise<PolizaFinanciacion[]> {
  return (await db.collection(COL_FINANCIACION).where('vehiculo_id', '==', vehiculoId).get())
    .docs.map(aPoliza)
    .sort((a: PolizaFinanciacion, b: PolizaFinanciacion) => b.fecha_inicio.localeCompare(a.fecha_inicio));
}

// Coches que se pueden financiar, indicando si ya tienen póliza activa
export async function cochesFinanciables(db: any) {
  const [vehiculosSnap, activas] = await Promise.all([
    db.collection(COL_VEHICULOS).get().catch(() => ({ docs: [] })),
    db.collection(COL_FINANCIACION).where('estado', '==', 'activa').get(),
  ]);
  const coches = vehiculosSnap.docs.length > 0
    ? vehiculosSnap
    : await db.collection(COL_COCHES_LEGACY).get();
  const porCoche = new Map<string, any>(activas.docs.map((d: any) => [d.data().vehiculo_id, { id: d.id, ...d.data() }]));
  return coches.docs
    .filter((d: any) => cocheFinanciable(d.data() || {}))
    .map((d: any) => {
      const c = d.data();
      const p = porCoche.get(d.id);
      return {
        ...datosCoche(d.id, c),
        car_type: c.car_type || '',
        poliza_activa: p ? { id: p.id, numero: p.numero, nombre_poliza: p.nombre_poliza } : null,
      };
    })
    .sort((a: any, b: any) => a.matricula.localeCompare(b.matricula));
}

// ---------- Escrituras ----------

export async function crearPoliza(db: any, datos: any, uid: string): Promise<PolizaFinanciacion> {
  const input = limpiarInput(datos);
  falla(validarFinanciacion(input));
  let creada: any = null;
  await db.runTransaction(async (tx: any) => {
    const coche = await cocheParaPoliza(db, tx, input.vehiculo_id);
    const numero = await nuevoNumero(db, tx);
    const ref = db.collection(COL_FINANCIACION).doc();
    creada = {
      ...input,
      ...coche,
      numero,
      estado: 'activa',
      cierre_fecha: null,
      cierre_motivo: null,
      traspaso_de: null,
      traspasada_a: null,
      created_at: ahora(),
      created_by: uid,
    };
    tx.set(ref, creada);
    creada = { id: ref.id, ...creada };
  });
  return creada as PolizaFinanciacion;
}

export async function editarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const input = limpiarInput(datos);
  falla(validarFinanciacion(input));
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_FINANCIACION).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new FinanciacionError('La póliza no existe.', 404);
    const poliza = aPoliza(doc);
    if (poliza.estado !== 'activa') throw new FinanciacionError('Solo se pueden editar pólizas activas.');
    // Cambiar de coche solo si el nuevo se puede financiar y no tiene otra póliza activa
    const coche = input.vehiculo_id !== poliza.vehiculo_id ? await cocheParaPoliza(db, tx, input.vehiculo_id, id) : {};
    tx.update(ref, { ...input, ...coche, updated_at: ahora(), updated_by: uid });
  });
}

export async function cancelarPoliza(db: any, id: string, datos: any, uid: string): Promise<void> {
  const fecha = String(datos?.fecha ?? hoyISO());
  const motivo = String(datos?.motivo ?? '').trim();
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_FINANCIACION).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new FinanciacionError('La póliza no existe.', 404);
    falla(validarCierre(aPoliza(doc), fecha));
    tx.update(ref, { estado: 'cancelada', cierre_fecha: fecha, cierre_motivo: motivo || 'Cancelación anticipada', updated_at: ahora(), updated_by: uid });
  });
}

// Traspaso: cierra la póliza activa y crea la nueva para el mismo coche, enlazadas
export async function traspasarPoliza(db: any, id: string, datos: any, uid: string): Promise<PolizaFinanciacion> {
  const cierre = String(datos?.cierre_fecha ?? hoyISO());
  let nueva: any = null;
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_FINANCIACION).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new FinanciacionError('La póliza no existe.', 404);
    const anterior = aPoliza(doc);
    const input = limpiarInput({ ...datos, vehiculo_id: anterior.vehiculo_id });
    falla(validarTraspaso(anterior, cierre, input));
    const coche = await cocheParaPoliza(db, tx, anterior.vehiculo_id, id);
    const numero = await nuevoNumero(db, tx);
    const nuevaRef = db.collection(COL_FINANCIACION).doc();
    nueva = {
      ...input,
      ...coche,
      numero,
      estado: 'activa',
      cierre_fecha: null,
      cierre_motivo: null,
      traspaso_de: id,
      traspasada_a: null,
      created_at: ahora(),
      created_by: uid,
    };
    tx.set(nuevaRef, nueva);
    tx.update(ref, {
      estado: 'traspasada',
      cierre_fecha: cierre,
      cierre_motivo: `Traspaso a la póliza nº ${numero} (${input.nombre_poliza})`,
      traspasada_a: nuevaRef.id,
      updated_at: ahora(),
      updated_by: uid,
    });
    nueva = { id: nuevaRef.id, ...nueva };
  });
  return nueva as PolizaFinanciacion;
}

// Eliminar es para corregir errores de alta. Si era el traspaso de otra, la anterior vuelve a
// estar activa; si otra la sustituía, esa pierde el enlace.
export async function eliminarPoliza(db: any, id: string, uid: string): Promise<{ ok: true }> {
  await db.runTransaction(async (tx: any) => {
    const ref = db.collection(COL_FINANCIACION).doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new FinanciacionError('La póliza no existe.', 404);
    const poliza = aPoliza(doc);
    const anteriorRef = poliza.traspaso_de ? db.collection(COL_FINANCIACION).doc(poliza.traspaso_de) : null;
    const siguienteRef = poliza.traspasada_a ? db.collection(COL_FINANCIACION).doc(poliza.traspasada_a) : null;
    const anterior = anteriorRef ? await tx.get(anteriorRef) : null;
    const siguiente = siguienteRef ? await tx.get(siguienteRef) : null;
    if (anterior?.exists && anterior.data().traspasada_a === id) {
      tx.update(anteriorRef, { estado: 'activa', cierre_fecha: null, cierre_motivo: null, traspasada_a: null, updated_at: ahora(), updated_by: uid });
    }
    if (siguiente?.exists && siguiente.data().traspaso_de === id) {
      tx.update(siguienteRef, { traspaso_de: null, updated_at: ahora(), updated_by: uid });
    }
    tx.delete(ref);
  });
  return { ok: true };
}
