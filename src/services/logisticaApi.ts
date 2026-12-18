// Cliente de /api/logistica. Todo pasa por el servidor, que comprueba los permisos;
// a diferencia de Seguros no hay respaldo con el SDK del navegador.
import { auth } from '../lib/firebase';
import type { EstadoOrden, MotivoTransporte } from '../lib/logistica';
import type { EstadoViaje } from '../lib/viajes';

export interface Transportista {
  id: string;
  nombre: string;
  activo: boolean;
  creado_en: string | null;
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

export interface VehiculoTrasladable extends VehiculoParaOrden {
  orden_pendiente_id: string | null;
  repetida: boolean;
}

// Fechas en ISO
export interface OrdenTransporte {
  id: string;
  vehiculo_id: string;
  matricula: string;
  marca: string;
  modelo: string;
  color: string;
  sociedad?: string;
  ubicacion_origen: string;
  ubicacion_destino: string;
  motivo: MotivoTransporte;
  fecha_limite: string | null;
  estado: EstadoOrden;
  solicitante_uid: string;
  solicitante_nombre: string;
  fecha_solicitud: string | null;
  transportista_id?: string;
  transportista_nombre?: string;
  dia_transporte?: string | null;
  fecha_recepcion?: string | null;
  fecha_cancelacion?: string | null;
  [campo: string]: any;
}

export interface EntradaHistorial {
  id: string;
  orden_id: string;
  uid: string;
  nombre: string;
  fecha: string | null;
  accion: string;
  cambios: { campo: string; anterior: any; nuevo: any }[];
}

export interface DatosComentario {
  texto: string;
  documentacion: boolean;
  llaves: boolean;
  llaves_num: number | null;
  ficha_tecnica: boolean;
  otros: boolean;
}

export interface ComentarioEntrega extends DatosComentario {
  id: string;
  orden_id: string;
  uid: string;
  nombre: string;
  fecha: string | null;
}

export interface DetalleOrden {
  orden: OrdenTransporte;
  historial: EntradaHistorial[];
  comentarios: ComentarioEntrega[];
}

export interface UsuarioApp { id: string; nombre: string }

export interface DatosRecepcion {
  otra_persona: boolean;
  receptor_uid?: string;
  receptor_nombre?: string;
  fecha_recepcion: string; // ISO
  observaciones: string;
  // Estado del coche al recibirlo (obligatorio)
  km: number | null;
  km_foto: string;
  llaves: string;
  llaves_foto: string;
  libros: '' | 'ok' | 'ko';
  libros_foto: string;
}

export type VistaOrdenes = 'pendientes' | 'recibidas' | 'canceladas';

// ---------- Viajes ----------

export type VistaViajes = 'abiertos' | 'realizados' | 'anulados';

export interface ResumenOrdenViaje {
  id: string; matricula: string; marca: string; modelo: string; color: string; estado: EstadoOrden;
  ubicacion_origen: string; ubicacion_destino: string; solicitante_nombre: string;
}

export interface Viaje {
  id: string;
  numero: string;
  origen: string;
  destino: string;
  fecha: string | null;
  transportista_id: string;
  transportista_nombre: string;
  capacidad: number | null;
  // Ida y vuelta: tramo de este viaje y el otro tramo
  tramo?: 'ida' | 'vuelta' | null;
  pareja_id?: string | null;
  pareja_numero?: string;
  anulado: boolean;
  estado: EstadoViaje;
  total: number;
  recibidas: number;
  creado_por_nombre?: string;
  anulado_por_nombre?: string;
  fecha_anulacion?: string | null;
}

export interface ViajeConOrdenes extends Viaje { ordenes: ResumenOrdenViaje[] }

export interface DetalleViaje {
  viaje: Viaje;
  ordenes: (OrdenTransporte & { bastidor: string })[];
}

export interface DatosNuevoViaje {
  origen: string;
  destino: string;
  fecha: string; // AAAA-MM-DD
  transportista_id: string;
  capacidad: number | null;
  ida_vuelta?: boolean;
  fecha_vuelta?: string; // AAAA-MM-DD
}

// A un viaje existente o a uno nuevo. anular_viaje: confirma que se anula el viaje que se queda vacío.
export type Asignacion = ({ viaje_id: string } | { nuevo_viaje: DatosNuevoViaje }) & { anular_viaje?: boolean };

export type CocheRecibido = Pick<DatosRecepcion, 'km' | 'km_foto' | 'llaves' | 'llaves_foto' | 'libros' | 'libros_foto'> & { orden_id: string };

export interface ResultadoRecepcionViaje extends DetalleViaje {
  resultados: { orden_id: string; matricula: string; ok: boolean; error?: string }[];
}

// Código que manda el servidor cuando hay que confirmar que se anula el viaje
export const ULTIMA_ORDEN_VIAJE = 'ULTIMA_ORDEN_VIAJE';

export class ErrorApi extends Error {
  codigo?: string;
  constructor(message: string, codigo?: string) {
    super(message);
    this.codigo = codigo;
  }
}

async function llamar<T>(method: string, url: string, body?: any): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('No hay usuario autenticado');
  const token = await user.getIdToken();
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ErrorApi(data?.error || `Error ${response.status}`, data?.codigo);
  return data as T;
}

export const logisticaApi = {
  listarVehiculos: () => llamar<{ vehiculos: VehiculoTrasladable[]; ubicaciones: string[] }>('GET', '/api/logistica/vehiculos'),
  listarOrdenes: (vista: VistaOrdenes) => llamar<OrdenTransporte[]>('GET', `/api/logistica/ordenes?vista=${vista}`),
  crearOrden: (datos: { vehiculo_id: string; matricula: string; motivo: string; ubicacion_destino: string; fecha_limite: string }) =>
    llamar<OrdenTransporte>('POST', '/api/logistica/ordenes', datos),

  listarUbicaciones: () => llamar<string[]>('GET', '/api/logistica/ubicaciones'),
  obtenerOrden: (id: string) => llamar<DetalleOrden>('GET', `/api/logistica/ordenes/${encodeURIComponent(id)}`),
  editarOrden: (id: string, datos: { motivo: string; ubicacion_destino: string; fecha_limite: string }) =>
    llamar<DetalleOrden>('PATCH', `/api/logistica/ordenes/${encodeURIComponent(id)}`, datos),
  asignarTransporte: (id: string, datos: Asignacion) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/asignar`, datos),
  agregarComentario: (id: string, datos: DatosComentario) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/comentarios`, datos),
  listarUsuarios: () => llamar<UsuarioApp[]>('GET', '/api/logistica/usuarios'),
  confirmarRecepcion: (id: string, datos: DatosRecepcion) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/recibir`, datos),
  corregirRecepcion: (id: string, datos: DatosRecepcion & { motivo: string }) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/corregir-recepcion`, datos),
  reabrirOrden: (id: string, motivo: string) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/reabrir`, { motivo }),
  cancelarOrden: (id: string, motivo: string, anular_viaje = false) =>
    llamar<DetalleOrden>('POST', `/api/logistica/ordenes/${encodeURIComponent(id)}/cancelar`, { motivo, anular_viaje }),

  listarViajes: (vista: VistaViajes) => llamar<ViajeConOrdenes[]>('GET', `/api/logistica/viajes?vista=${vista}`),
  obtenerViaje: (id: string) => llamar<DetalleViaje>('GET', `/api/logistica/viajes/${encodeURIComponent(id)}`),
  editarViaje: (id: string, datos: Partial<DatosNuevoViaje>) =>
    llamar<DetalleViaje>('PATCH', `/api/logistica/viajes/${encodeURIComponent(id)}`, datos),
  recibirViaje: (id: string, datos: Omit<DatosRecepcion, 'km' | 'km_foto' | 'llaves' | 'llaves_foto' | 'libros' | 'libros_foto'> & { coches: CocheRecibido[] }) =>
    llamar<ResultadoRecepcionViaje>('POST', `/api/logistica/viajes/${encodeURIComponent(id)}/recibir`, datos),

  listarTransportistas: () => llamar<Transportista[]>('GET', '/api/logistica/transportistas'),
  crearTransportista: (nombre: string) => llamar<Transportista>('POST', '/api/logistica/transportistas', { nombre }),
  editarTransportista: (id: string, cambios: { nombre?: string; activo?: boolean }) =>
    llamar<Transportista>('PATCH', `/api/logistica/transportistas/${encodeURIComponent(id)}`, cambios),
};
