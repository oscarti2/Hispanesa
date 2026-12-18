import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COLECCION_NOTIFICACIONES, type Notificacion } from '../lib/notificaciones';

const msDe = (v: any): number => {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const ms = new Date(v).getTime();
  return isNaN(ms) ? 0 : ms;
};

// Notificaciones sin leer del usuario, en tiempo real (onSnapshot). Las reglas solo dejan leer las propias.
export function useNotificacionesApp(uid: string | null | undefined) {
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([]);

  useEffect(() => {
    if (!uid) {
      setNotificaciones([]);
      return;
    }
    const q = query(collection(db, COLECCION_NOTIFICACIONES), where('destinatario_uid', '==', uid), where('leida', '==', false));
    const parar = onSnapshot(
      q,
      (snap) => {
        const docs = Array.isArray((snap as any)?.docs) ? snap.docs : [];
        const lista = docs.map((d) => ({ id: d.id, ...(d.data() as any) }) as Notificacion);
        setNotificaciones(lista.sort((a, b) => msDe(b.fecha) - msDe(a.fecha)));
      },
      (err) => {
        // Sin permiso o sin conexión: la campana sigue funcionando con el resto de avisos
        console.warn('[Notificaciones] No se pueden leer:', err?.message || err);
        setNotificaciones([]);
      },
    );
    return parar;
  }, [uid]);

  const marcarLeida = async (id: string) => {
    setNotificaciones((l) => l.filter((n) => n.id !== id));
    try {
      await updateDoc(doc(db, COLECCION_NOTIFICACIONES, id), { leida: true, fecha_lectura: new Date() });
    } catch (err: any) {
      console.warn('[Notificaciones] No se ha podido marcar como leída:', err?.message || err);
    }
  };

  const marcarTodasLeidas = async () => {
    const ids = notificaciones.map((n) => n.id);
    setNotificaciones([]);
    if (!ids.length) return;
    try {
      const lote = writeBatch(db);
      const ahora = new Date();
      ids.forEach((id) => lote.update(doc(db, COLECCION_NOTIFICACIONES, id), { leida: true, fecha_lectura: ahora }));
      await lote.commit();
    } catch (err: any) {
      console.warn('[Notificaciones] No se han podido marcar como leídas:', err?.message || err);
    }
  };

  return { notificaciones, marcarLeida, marcarTodasLeidas, msDe };
}
