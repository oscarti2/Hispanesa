// Pólizas de financiación: cada una financia la compra de un coche con una póliza bancaria
// (DEMO TFS, SABADELL...). Se cierran por cancelación anticipada o por traspaso a otra
// póliza, que queda enlazada. Este módulo lo comparten la pantalla y el servidor.
import { diasEntre, hoyISO } from './insurance';

export { diasEntre, hoyISO };

export type EstadoGuardadoFinanciacion = 'activa' | 'cancelada' | 'traspasada';
export type EstadoFinanciacion = 'activa' | 'por_vencer' | 'vencida' | 'cancelada' | 'traspasada';

export const DIAS_AVISO_FIN_FINANCIACION = 30;

export interface CocheFinanciado {
  vehiculo_id: string;
  matricula: string;
  bastidor: string;
  modelo: string;
}

export interface PolizaFinanciacion extends CocheFinanciado {
  id: string;
  numero: number;                 // Nº de póliza secuencial que asigna la aplicación
  nombre_poliza: string;          // DEMO TFS, SABADELL... (catálogo)
  producto?: string;              // Vehículo Demo / Vehículo Usado: ya no se pide, se conserva en las antiguas
  contrato: string;
  factura: string;
  financiado: number;
  fecha_inicio: string;           // YYYY-MM-DD
  fecha_fin: string;              // YYYY-MM-DD
  estado: EstadoGuardadoFinanciacion;
  cierre_fecha?: string | null;
  cierre_motivo?: string | null;
  traspaso_de?: string | null;    // póliza anterior del mismo coche
  traspasada_a?: string | null;   // póliza que la sustituye
  observaciones?: string;
  created_at?: string;
  created_by?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface FinanciacionInput {
  vehiculo_id: string;
  nombre_poliza: string;
  contrato: string;
  factura: string;
  financiado: number;
  fecha_inicio: string;
  fecha_fin: string;
  observaciones?: string;
}

export const ETIQUETAS_ESTADO_FINANCIACION: Record<EstadoFinanciacion, string> = {
  activa: 'Activa',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  cancelada: 'Cancelada',
  traspasada: 'Traspasada',
};

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

// Estado que se muestra: las activas pasan a "por vencer" en los últimos días y a "vencida"
// cuando superan su fecha fin sin cancelarse ni traspasarse.
export function estadoFinanciacion(p: Pick<PolizaFinanciacion, 'estado' | 'fecha_fin'>, hoy: string = hoyISO()): EstadoFinanciacion {
  if (p.estado === 'cancelada' || p.estado === 'traspasada') return p.estado;
  const dias = diasEntre(hoy, p.fecha_fin);
  if (dias < 0) return 'vencida';
  if (dias <= DIAS_AVISO_FIN_FINANCIACION) return 'por_vencer';
  return 'activa';
}

// Días en póliza: desde el inicio hasta hoy o, si ya está cerrada, hasta su cierre
export function diasEnPoliza(p: Pick<PolizaFinanciacion, 'fecha_inicio' | 'cierre_fecha'>, hoy: string = hoyISO()): number {
  if (!FECHA_RE.test(p.fecha_inicio || '')) return 0;
  return Math.max(0, diasEntre(p.fecha_inicio, p.cierre_fecha || hoy));
}

const norm = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// Se financian los coches comprados por nosotros que no están vendidos (no Ayvens ni renting)
export function cocheFinanciable(c: any): boolean {
  if (!c) return false;
  if (norm(c.status) === 'vendido' || norm(c.estado_venta) === 'vendido' || c.vendido === true) return false;
  if (c.car_type === 'ALD' || c.car_type === 'RENTING' || c.username === 'Sistema ALD' || c.source === 'renting_gmail') return false;
  return ['COMPRA', 'DEMO', 'COMPRA_EXTERNA'].includes(c.car_type) || c.bought === true || norm(c.status) === 'comprado';
}

export function validarFinanciacion(p: FinanciacionInput): string | null {
  if (!p.vehiculo_id?.trim()) return 'Elige el coche que se financia.';
  if (!p.nombre_poliza?.trim()) return 'El nombre de póliza es obligatorio.';
  if (!p.contrato?.trim()) return 'El contrato es obligatorio.';
  if (typeof p.financiado !== 'number' || !isFinite(p.financiado) || p.financiado <= 0) return 'El importe financiado debe ser mayor que 0.';
  if (!FECHA_RE.test(p.fecha_inicio || '')) return 'La fecha de inicio no es válida.';
  if (!FECHA_RE.test(p.fecha_fin || '')) return 'La fecha de fin no es válida.';
  if (diasEntre(p.fecha_inicio, p.fecha_fin) <= 0) return 'La fecha de fin debe ser posterior a la de inicio.';
  return null;
}

export function validarCierre(p: Pick<PolizaFinanciacion, 'estado' | 'fecha_inicio'>, fecha: string): string | null {
  if (p.estado !== 'activa') return 'Solo se pueden cerrar pólizas activas.';
  if (!FECHA_RE.test(fecha || '')) return 'La fecha de cierre no es válida.';
  if (diasEntre(p.fecha_inicio, fecha) < 0) return 'El cierre no puede ser anterior al inicio de la póliza.';
  return null;
}

// Traspaso: la nueva póliza es del mismo coche y empieza el día del cierre de la anterior o después
export function validarTraspaso(anterior: PolizaFinanciacion, cierre: string, nueva: FinanciacionInput): string | null {
  const errorCierre = validarCierre(anterior, cierre);
  if (errorCierre) return errorCierre;
  const error = validarFinanciacion(nueva);
  if (error) return error;
  if (nueva.vehiculo_id !== anterior.vehiculo_id) return 'La nueva póliza debe ser del mismo coche.';
  if (diasEntre(cierre, nueva.fecha_inicio) < 0) return 'La nueva póliza no puede empezar antes del cierre de la anterior.';
  return null;
}

// Siguiente número secuencial a partir de los ya usados
export const siguienteNumero = (numeros: Array<number | null | undefined>) =>
  numeros.reduce<number>((max, n) => (typeof n === 'number' && n > max ? n : max), 0) + 1;
