// Notificaciones dentro de la aplicación (colección `notificaciones`). Cada documento es para un único
// destinatario, que solo puede leer las suyas y marcarlas como leídas.
// Pensado para añadir más adelante otros canales (correo): `notificar` es el único punto de envío y
// guarda en `canales` por dónde se ha avisado; hoy solo 'app'.
import { COLECCION_NOTIFICACIONES, type TipoNotificacion } from '../lib/notificaciones.js';

export interface DatosNotificacion {
  tipo: TipoNotificacion;
  titulo: string;
  mensaje: string;
  orden_id?: string;
  matricula?: string;
}

export interface Remitente { id?: string; nombre?: string }

// Escribe una notificación por destinatario (sin repetir y sin avisar a quien hace la acción).
// No lanza errores: un fallo al avisar no debe deshacer la operación que ya se ha guardado.
export async function notificar(db: any, destinatarios: (string | null | undefined)[], datos: DatosNotificacion, remitente: Remitente, ahora: Date = new Date()): Promise<number> {
  const unicos = Array.from(new Set(destinatarios.filter((d): d is string => !!d && d !== remitente.id)));
  let enviadas = 0;
  await Promise.all(unicos.map(async (uid) => {
    try {
      await db.collection(COLECCION_NOTIFICACIONES).doc().set({
        destinatario_uid: uid,
        remitente_uid: remitente.id || null,
        remitente_nombre: remitente.nombre || '',
        tipo: datos.tipo,
        titulo: datos.titulo,
        mensaje: datos.mensaje,
        orden_id: datos.orden_id || null,
        matricula: datos.matricula || null,
        fecha: ahora,
        leida: false,
        canales: ['app'],
      });
      enviadas++;
    } catch (err: any) {
      console.error('[Notificaciones] No se ha podido avisar a', uid, err?.message || err);
    }
  }));
  return enviadas;
}

// Responsables logísticos: los que tienen la casilla y los Súper-Admin (sin bajas ni invitados).
export async function responsablesLogisticos(db: any): Promise<string[]> {
  const [conCasilla, admins] = await Promise.all([
    db.collection('users').where('responsable_logistico', '==', true).get(),
    db.collection('users').where('role', '==', 'admin').get(),
  ]);
  const ids = new Set<string>();
  for (const snap of [conCasilla, admins]) {
    for (const d of snap.docs) {
      const u = d.data() || {};
      if (!u.deleted && u.role && u.role !== 'invitado') ids.add(d.id);
    }
  }
  return Array.from(ids);
}
