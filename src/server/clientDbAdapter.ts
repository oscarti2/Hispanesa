// Envuelve una base de datos del SDK cliente de Firestore con la forma del Admin SDK
// (db.collection().doc().get(), .where().get(), db.runTransaction(tx => ...)) para que
// los servicios del servidor funcionen igual cuando el servidor usa el modo de respaldo
// (Admin SDK sin permisos en Firestore -> SDK cliente autenticado como admin@bafer.local).
import {
  collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc, deleteDoc, runTransaction,
  Firestore, DocumentReference, Query, QueryConstraint,
} from 'firebase/firestore';

const aSnapDoc = (s: any) => ({ id: s.id, exists: s.exists(), ref: s.ref, data: () => s.data() });
const aSnapQuery = (s: any) => ({ docs: s.docs.map(aSnapDoc), empty: s.empty, size: s.size });

function refDoc(r: DocumentReference) {
  return {
    id: r.id,
    _ref: r,
    get: async () => aSnapDoc(await getDoc(r)),
    set: (data: any, opts?: any) => setDoc(r, data, opts || {}),
    update: (data: any) => updateDoc(r, data),
    delete: () => deleteDoc(r),
  };
}

function refQuery(base: Query, filtros: QueryConstraint[] = []) {
  const q = filtros.length ? query(base, ...filtros) : base;
  return {
    _query: q,
    where: (campo: string, op: any, valor: any) => refQuery(base, [...filtros, where(campo, op, valor)]),
    get: async () => aSnapQuery(await getDocs(q)),
  };
}

export function adaptarDbCliente(cDb: Firestore) {
  const coleccion = (nombre: string) => {
    const col = collection(cDb, nombre);
    return {
      ...refQuery(col),
      doc: (id?: string) => refDoc(id ? doc(col, id) : doc(col)),
    };
  };
  return {
    collection: coleccion,
    runTransaction: <T>(fn: (tx: any) => Promise<T>) =>
      runTransaction(cDb, async (t) => fn({
        // El SDK cliente no admite consultas dentro de una transacción: se leen fuera de ella.
        get: async (r: any) => r._query ? aSnapQuery(await getDocs(r._query)) : aSnapDoc(await t.get(r._ref)),
        set: (r: any, data: any, opts?: any) => t.set(r._ref, data, opts || {}),
        update: (r: any, data: any) => t.update(r._ref, data),
        delete: (r: any) => t.delete(r._ref),
      })),
  };
}
