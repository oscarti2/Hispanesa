// Notificaciones dentro de la aplicación: datos comunes a cliente y servidor.

export const COLECCION_NOTIFICACIONES = 'notificaciones';

// viaje_cambiado: el viaje de la orden cambia de fecha o de transportista
export type TipoNotificacion = 'orden_creada' | 'orden_asignada' | 'orden_recibida' | 'viaje_cambiado';

export const TIPOS_NOTIFICACION: TipoNotificacion[] = ['orden_creada', 'orden_asignada', 'orden_recibida', 'viaje_cambiado'];

export interface Notificacion {
  id: string;
  destinatario_uid: string;
  remitente_uid: string | null;
  remitente_nombre: string;
  tipo: TipoNotificacion;
  titulo: string;
  mensaje: string;
  orden_id: string | null;
  matricula: string | null;
  fecha: any;
  leida: boolean;
}
