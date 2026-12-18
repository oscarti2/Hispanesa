import type { StockPhotoPack } from '../services/stockPhotosApi';

/**
 * Filtros del explorador del catálogo de fotos de stock. Un lote se clasifica por marca, modelo, año,
 * versión y color; se puede filtrar por cada uno de esos campos y, además, buscar texto libre. Los filtros
 * se combinan (todos deben cumplirse) y son encadenados: las opciones de cada desplegable son solo las que
 * existen entre los lotes que cumplen los demás filtros, así nunca se llega a una combinación vacía.
 */
export type CampoLote = 'marca' | 'modelo' | 'anio' | 'version' | 'color';
export const CAMPOS_LOTE: CampoLote[] = ['marca', 'modelo', 'anio', 'version', 'color'];

export interface FiltrosLotes extends Record<CampoLote, string> {
  texto: string;
}

export const FILTROS_VACIOS: FiltrosLotes = { marca: '', modelo: '', anio: '', version: '', color: '', texto: '' };

type LoteBase = Pick<StockPhotoPack, 'marca' | 'modelo' | 'anio' | 'version' | 'color'>;

const normalizar = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

// Cada palabra escrita en la búsqueda debe aparecer en algún campo del lote (sin tildes ni mayúsculas)
function cumpleTexto(p: LoteBase, texto: string): boolean {
  const palabras = normalizar(texto).split(' ').filter(Boolean);
  if (palabras.length === 0) return true;
  const pajar = normalizar(`${p.marca} ${p.modelo} ${p.anio} ${p.version} ${p.color}`);
  return palabras.every(w => pajar.includes(w));
}

function cumple(p: LoteBase, f: FiltrosLotes, ignorar?: CampoLote): boolean {
  for (const c of CAMPOS_LOTE) {
    if (c !== ignorar && f[c] && p[c] !== f[c]) return false;
  }
  return cumpleTexto(p, f.texto);
}

export function filtrarLotes<T extends LoteBase>(lotes: T[], f: FiltrosLotes): T[] {
  return lotes.filter(p => cumple(p, f));
}

/** Opciones de un desplegable: valores de ese campo entre los lotes que cumplen los DEMÁS filtros, con su nº de lotes. */
export function opcionesCampo(lotes: LoteBase[], f: FiltrosLotes, campo: CampoLote): Array<{ valor: string; lotes: number }> {
  const cuenta = new Map<string, number>();
  for (const p of lotes) {
    if (cumple(p, f, campo)) cuenta.set(p[campo], (cuenta.get(p[campo]) || 0) + 1);
  }
  const ordenAnio = (v: string) => (v === 'TODOS' ? '0' : v);
  return Array.from(cuenta.entries())
    .map(([valor, n]) => ({ valor, lotes: n }))
    .sort((a, b) => (campo === 'anio' ? ordenAnio(a.valor).localeCompare(ordenAnio(b.valor)) : a.valor.localeCompare(b.valor, 'es')));
}

/** Al cambiar un filtro, quita los otros que ya no existen con la nueva combinación (para no dejar la lista vacía). */
export function aplicarCambio(lotes: LoteBase[], actuales: FiltrosLotes, campo: CampoLote | 'texto', valor: string): FiltrosLotes {
  let nuevos: FiltrosLotes = { ...actuales, [campo]: valor };
  if (campo === 'texto') return nuevos;
  for (const c of CAMPOS_LOTE) {
    if (c !== campo && nuevos[c] && !opcionesCampo(lotes, nuevos, c).some(o => o.valor === nuevos[c])) {
      nuevos = { ...nuevos, [c]: '' };
    }
  }
  return nuevos;
}

export const hayFiltros = (f: FiltrosLotes) => CAMPOS_LOTE.some(c => f[c]) || !!f.texto.trim();
