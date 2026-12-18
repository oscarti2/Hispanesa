// Viajes de Logística: un camión (transportista) que hace un trayecto origen → destino en un día
// y lleva uno o varios coches. Toda orden asignada va en un viaje. El estado del viaje no se guarda:
// sale de sus órdenes y de la fecha (ver estadoViaje).
import { ErrorLogistica, diaEnEspana, msDeDia, msDeFecha } from './logistica';

export const COLECCION_VIAJES = 'viajes';
export const COLECCION_CONTADORES = 'contadores';

export type EstadoViaje = 'pendiente' | 'en_curso' | 'realizado' | 'anulado';

export const ESTADOS_VIAJE: { valor: EstadoViaje; etiqueta: string }[] = [
  { valor: 'pendiente', etiqueta: 'Pendiente' },
  { valor: 'en_curso', etiqueta: 'En curso' },
  { valor: 'realizado', etiqueta: 'Realizado' },
  { valor: 'anulado', etiqueta: 'Anulado' },
];

export const etiquetaEstadoViaje = (v?: string | null) => ESTADOS_VIAJE.find((e) => e.valor === v)?.etiqueta || v || '';

// V-2026-0007. Un viaje de ida y vuelta son dos tramos con el mismo número y la letra del tramo:
// V-2026-0007-I (ida) y V-2026-0007-V (vuelta).
export type TramoViaje = 'ida' | 'vuelta';
export const numeroViaje = (anio: number, secuencia: number, tramo?: TramoViaje | null) =>
  `V-${anio}-${String(secuencia).padStart(4, '0')}${tramo ? (tramo === 'ida' ? '-I' : '-V') : ''}`;
export const etiquetaTramo = (t?: string | null) => (t === 'ida' ? 'Ida' : t === 'vuelta' ? 'Vuelta' : '');

// En qué tramo de un ida y vuelta va una orden: en la vuelta solo si su trayecto es justo el de la vuelta
export function tramoDeOrden(ida: { origen: string; destino: string }, orden: OrdenDeViaje): TramoViaje {
  return orden.ubicacion_origen === ida.destino && orden.ubicacion_destino === ida.origen ? 'vuelta' : 'ida';
}
export const idContadorViajes = (anio: number) => `viajes-${anio}`;

export const MAX_CAPACIDAD = 99;

export interface ViajeLogistica {
  tramo?: TramoViaje | null;
  origen?: string;
  destino?: string;
  fecha?: unknown;
  capacidad?: number | null;
  anulado?: boolean;
}

export interface OrdenDeViaje {
  estado?: string;
  ubicacion_origen?: string;
  ubicacion_destino?: string;
}

// Órdenes que cuentan para el viaje (las canceladas ya no van en él)
export const ordenesActivas = <T extends OrdenDeViaje>(ordenes: T[]) => ordenes.filter((o) => o.estado !== 'cancelado');

// Pendiente: aún no ha llegado el día. En curso: ya es el día (o después) o han llegado algunos coches.
// Realizado: han llegado todos. Anulado: se canceló su última orden, o es un tramo de ida y vuelta que
// pasó su día sin ningún coche.
export function estadoViaje(v: ViajeLogistica, ordenes: OrdenDeViaje[], ahoraMs: number = Date.now()): EstadoViaje {
  if (v.anulado) return 'anulado';
  const activas = ordenesActivas(ordenes);
  const recibidas = activas.filter((o) => o.estado === 'recibido').length;
  if (activas.length > 0 && recibidas === activas.length) return 'realizado';
  const fecha = msDeFecha(v.fecha);
  if (activas.length === 0 && fecha !== null && diaEnEspana(ahoraMs) > diaEnEspana(fecha)) return 'anulado';
  if (recibidas > 0 || (fecha !== null && diaEnEspana(ahoraMs) >= diaEnEspana(fecha))) return 'en_curso';
  return 'pendiente';
}

// Se le pueden añadir coches y cambiar datos mientras no esté realizado ni anulado
export const viajeAbierto = (e: EstadoViaje) => e === 'pendiente' || e === 'en_curso';

export interface DatosNuevoViaje {
  origen: string;
  destino: string;
  fecha_ms: number;
  transportista_id: string;
  capacidad: number | null;
  // Ida y vuelta: día de la vuelta (destino → origen)
  fecha_vuelta_ms: number | null;
}

export function validarCapacidad(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CAPACIDAD) throw new ErrorLogistica(`La capacidad tiene que ser un número entre 1 y ${MAX_CAPACIDAD}.`);
  return n;
}

// Datos de un viaje nuevo (o editado). Origen y destino tienen que ser del catálogo de ubicaciones
// salvo que no cambien (pueden venir de una ubicación que ya no está en el catálogo).
export function validarDatosViaje(body: any, catalogo: string[], permitidas: string[] = []): DatosNuevoViaje {
  const origen = String(body?.origen ?? '').trim();
  const destino = String(body?.destino ?? '').trim();
  const validas = new Set([...catalogo, ...permitidas]);
  if (!origen) throw new ErrorLogistica('Indica el origen del viaje.');
  if (!destino) throw new ErrorLogistica('Indica el destino del viaje.');
  if (!validas.has(origen)) throw new ErrorLogistica('El origen no está en el catálogo de ubicaciones.');
  if (!validas.has(destino)) throw new ErrorLogistica('El destino no está en el catálogo de ubicaciones.');
  if (origen === destino) throw new ErrorLogistica('El origen y el destino del viaje no pueden ser el mismo.');
  const fecha_ms = msDeDia(body?.fecha);
  if (fecha_ms === null) throw new ErrorLogistica('Indica la fecha del viaje.');
  const transportista_id = String(body?.transportista_id ?? '').trim();
  if (!transportista_id) throw new ErrorLogistica('Elige el transportista.');
  let fecha_vuelta_ms: number | null = null;
  if (body?.ida_vuelta === true) {
    fecha_vuelta_ms = msDeDia(body?.fecha_vuelta);
    if (fecha_vuelta_ms === null) throw new ErrorLogistica('Indica la fecha de vuelta.');
    if (fecha_vuelta_ms < fecha_ms) throw new ErrorLogistica('La fecha de vuelta no puede ser anterior a la de ida.');
  }
  return { origen, destino, fecha_ms, transportista_id, capacidad: validarCapacidad(body?.capacidad), fecha_vuelta_ms };
}

// Avisos que no impiden asignar: el coche sale de otro sitio o va a otro, o el camión va lleno.
export function avisosAsignacion(v: ViajeLogistica, orden: OrdenDeViaje, cochesYaEnViaje: number): string[] {
  const avisos: string[] = [];
  if (orden.ubicacion_origen && v.origen && orden.ubicacion_origen !== v.origen) {
    avisos.push(`El coche está en ${orden.ubicacion_origen} y el viaje sale de ${v.origen} (el camión tendrá que pasar a recogerlo).`);
  }
  if (orden.ubicacion_destino && v.destino && orden.ubicacion_destino !== v.destino) {
    avisos.push(`La orden va a ${orden.ubicacion_destino} y el viaje, a ${v.destino}.`);
  }
  if (v.capacidad && cochesYaEnViaje + 1 > v.capacidad) {
    avisos.push(`El viaje es para ${v.capacidad} coche${v.capacidad === 1 ? '' : 's'} y con este llevaría ${cochesYaEnViaje + 1}.`);
  }
  return avisos;
}
