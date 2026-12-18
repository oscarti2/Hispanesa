// Seguros: pólizas que la empresa contrata y asigna a coches en uso.
// Las pólizas son una entidad independiente de los coches: una misma póliza puede
// cubrir distintos coches a lo largo de su vida, y cada cambio queda en el historial
// de asignaciones (asignaciones_poliza). Este módulo lo comparten la pantalla y el
// servidor para aplicar las mismas reglas en ambos sitios.

export type EstadoGuardadoPoliza = 'activa' | 'renovada' | 'cancelada';
export type EstadoPoliza = 'activa' | 'por_vencer' | 'vencida' | 'renovada' | 'cancelada';

export type MotivoBaja = 'puesta_en_venta' | 'cambio_de_coche' | 'cancelacion' | 'renovacion' | 'otro';

export interface VehiculoAsegurado {
  asignacion_id: string;
  vehiculo_id: string;
  matricula: string;
  marca_modelo: string;
  desde: string;
  prima: number;
}

export interface Poliza {
  id: string;
  sociedad?: string;             // sociedad de Bafer a la que pertenece (las antiguas pueden no tenerla)
  compania: string;
  numero_poliza: string;
  prima: number;
  franquicia: number;
  fecha_inicio: string;          // YYYY-MM-DD
  fecha_fin: string;             // YYYY-MM-DD
  estado: EstadoGuardadoPoliza;
  renovacion_de?: string | null;
  renovada_por?: string | null;
  cancelada_fecha?: string | null;
  cancelada_motivo?: string | null;
  observaciones?: string;
  vehiculo_actual?: VehiculoAsegurado | null;
  created_at?: string;
  created_by?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface AsignacionPoliza {
  id: string;
  poliza_id: string;
  compania: string;
  numero_poliza: string;
  vehiculo_id: string;
  matricula: string;
  marca_modelo: string;
  desde: string;
  hasta: string | null;          // null = vigente
  prima: number;
  motivo_baja?: MotivoBaja | null;
  observaciones?: string;
  created_at?: string;
  created_by?: string;
  closed_by?: string | null;
}

export interface PolizaInput {
  sociedad: string;
  compania: string;
  numero_poliza: string;
  prima: number;
  franquicia: number;
  fecha_inicio: string;
  fecha_fin: string;
  observaciones?: string;
}

export const DIAS_AVISO_VENCIMIENTO = 30;

export const MOTIVOS_BAJA: Record<MotivoBaja, string> = {
  puesta_en_venta: 'Coche puesto a la venta',
  cambio_de_coche: 'Cambio a otro coche',
  cancelacion: 'Cancelación de la póliza',
  renovacion: 'Renovación de la póliza',
  otro: 'Otro motivo',
};

export const ETIQUETAS_ESTADO: Record<EstadoPoliza, string> = {
  activa: 'Activa',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  renovada: 'Renovada',
  cancelada: 'Cancelada',
};

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

export const hoyISO = (now: Date = new Date()): string => {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Días naturales desde `desde` hasta `hasta` (ambas YYYY-MM-DD). Negativo si `hasta` es anterior.
export const diasEntre = (desde: string, hasta: string): number => {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.round((b - a) / 86400000);
};

// Estado que se muestra: las pólizas activas pasan a "por vencer" en los últimos
// días y a "vencida" cuando superan su fecha fin sin renovarse ni cancelarse.
export function estadoPoliza(p: Pick<Poliza, 'estado' | 'fecha_fin'>, hoy: string = hoyISO()): EstadoPoliza {
  if (p.estado === 'renovada' || p.estado === 'cancelada') return p.estado;
  const dias = diasEntre(hoy, p.fecha_fin);
  if (dias < 0) return 'vencida';
  if (dias <= DIAS_AVISO_VENCIMIENTO) return 'por_vencer';
  return 'activa';
}

// Pólizas que van al Excel: al renovar, la versión anterior queda como "renovada" con el mismo
// número de póliza, así que se omite para no duplicar la póliza. Solo se exportan si el usuario
// ha filtrado expresamente por el estado "Renovada".
export function polizasParaExportar<T extends Pick<Poliza, 'estado' | 'fecha_fin'>>(
  lista: T[], filtroEstado: string, hoy: string = hoyISO(),
): T[] {
  if (filtroEstado === 'renovada') return lista;
  return lista.filter(p => estadoPoliza(p, hoy) !== 'renovada');
}

// Matrícula comparable: sin tildes, sin espacios ni guiones y en mayúsculas ("3357 nvf" == "3357NVF")
export const normalizarMatricula = (m: any): string =>
  String(m ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]/g, '').toUpperCase();

const norm = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// Un coche se puede asegurar si su Estado del coche es "Uso" y no está vendido.
export function cocheEnUso(a: { estado_coche?: string; status?: string; estado_venta?: string }): boolean {
  if (norm(a.status) === 'vendido' || norm(a.estado_venta) === 'vendido') return false;
  return norm(a.estado_coche) === 'uso';
}

// El coche deja de estar en uso y pasa a la venta (para avisar de que tiene póliza).
export function pasaAVenta(
  antes: { estado_coche?: string; estado_venta?: string; status?: string },
  despues: { estado_coche?: string; estado_venta?: string; status?: string }
): boolean {
  const enVenta = (a: typeof antes) =>
    norm(a.estado_coche) === 'venta' || norm(a.estado_venta) === 'en venta' || norm(a.estado_venta) === 'vendido' || norm(a.status) === 'vendido';
  return !enVenta(antes) && enVenta(despues);
}

const esImporte = (v: any) => typeof v === 'number' && isFinite(v) && v >= 0;

export function validarPoliza(p: PolizaInput): string | null {
  if (!p.sociedad?.trim()) return 'La sociedad es obligatoria.';
  if (!p.compania?.trim()) return 'La compañía es obligatoria.';
  if (!p.numero_poliza?.trim()) return 'El número de póliza es obligatorio.';
  if (!esImporte(p.prima)) return 'La prima debe ser un importe igual o mayor que 0.';
  if (!esImporte(p.franquicia)) return 'La franquicia debe ser un importe igual o mayor que 0.';
  if (!FECHA_RE.test(p.fecha_inicio || '')) return 'La fecha de inicio no es válida.';
  if (!FECHA_RE.test(p.fecha_fin || '')) return 'La fecha de fin no es válida.';
  if (diasEntre(p.fecha_inicio, p.fecha_fin) <= 0) return 'La fecha de fin debe ser posterior a la de inicio.';
  return null;
}

export function validarAsignacion(args: {
  poliza: Poliza;
  vehiculo: { id: string; estado_coche?: string; status?: string; estado_venta?: string } | null;
  asignacionVigentePoliza: AsignacionPoliza | null;
  asignacionVigenteVehiculo: AsignacionPoliza | null;
  // Póliza vigente en OTRA ficha de coche con la misma matrícula (coche duplicado o matrícula mal escrita)
  asignacionVigenteMismaMatricula?: AsignacionPoliza | null;
  desde: string;
  prima: number;
}): string | null {
  const { poliza, vehiculo, asignacionVigentePoliza, asignacionVigenteVehiculo, asignacionVigenteMismaMatricula, desde, prima } = args;
  if (poliza.estado !== 'activa') return 'Solo se pueden asignar pólizas activas.';
  if (!vehiculo) return 'El coche no existe.';
  if (!cocheEnUso(vehiculo)) return 'Solo se pueden asegurar coches con Estado del coche = Uso.';
  if (asignacionVigentePoliza) return `La póliza ya está asignada al coche ${asignacionVigentePoliza.matricula}. Quítala antes de asignarla a otro.`;
  if (asignacionVigenteVehiculo) return `El coche ya tiene la póliza ${asignacionVigenteVehiculo.numero_poliza} (${asignacionVigenteVehiculo.compania}).`;
  if (asignacionVigenteMismaMatricula) {
    const a = asignacionVigenteMismaMatricula;
    return `La matrícula ${a.matricula} ya tiene la póliza ${a.numero_poliza} (${a.compania}) en otra ficha de coche (${a.marca_modelo || 'sin modelo'}). Revisa si el coche está duplicado o la matrícula mal escrita.`;
  }
  if (!FECHA_RE.test(desde || '')) return 'La fecha de asignación no es válida.';
  if (diasEntre(poliza.fecha_inicio, desde) < 0) return 'La asignación no puede empezar antes del inicio de la póliza.';
  if (diasEntre(desde, poliza.fecha_fin) < 0) return 'La asignación no puede empezar después del fin de la póliza.';
  if (!esImporte(prima)) return 'La prima debe ser un importe igual o mayor que 0.';
  return null;
}

export function validarFinAsignacion(asignacion: AsignacionPoliza | null, hasta: string): string | null {
  if (!asignacion) return 'La póliza no está asignada a ningún coche.';
  if (!FECHA_RE.test(hasta || '')) return 'La fecha no es válida.';
  if (diasEntre(asignacion.desde, hasta) < 0) return 'La fecha no puede ser anterior al inicio de la asignación.';
  return null;
}

export function validarCancelacion(poliza: Poliza, fecha: string): string | null {
  if (poliza.estado !== 'activa') return 'Solo se pueden cancelar pólizas activas.';
  if (!FECHA_RE.test(fecha || '')) return 'La fecha de cancelación no es válida.';
  if (diasEntre(poliza.fecha_inicio, fecha) < 0) return 'La cancelación no puede ser anterior al inicio de la póliza.';
  return null;
}

export function validarRenovacion(anterior: Poliza, nueva: PolizaInput): string | null {
  if (anterior.estado !== 'activa') return 'Solo se pueden renovar pólizas activas.';
  const error = validarPoliza(nueva);
  if (error) return error;
  if (diasEntre(anterior.fecha_inicio, nueva.fecha_inicio) <= 0) return 'La renovación debe empezar después del inicio de la póliza anterior.';
  return null;
}
