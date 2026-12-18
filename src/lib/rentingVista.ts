// Lógica de la ventana de Renting: combinaciones de cuota, filtros, orden, foto de portada y Excel.
// Es pura (sin React ni Firebase) para poder probarla por separado.
import { CuotaRenting, OfertaRentingGuardada } from './rentingOfertas';
import { ColumnaExcel } from './exportarExcel';
import { formatoMiles } from './formato';

export interface Combinacion {
  meses: number;
  km_anio: number;
}

export const claveCombo = (c: Combinacion): string => `${c.meses}-${c.km_anio}`;
export const etiquetaCombo = (c: Combinacion): string => `${c.meses} meses · ${formatoMiles(c.km_anio)} km/año`;
export const comboDeClave = (clave: string): Combinacion | undefined => {
  const [m, k] = clave.split('-').map(Number);
  return Number.isFinite(m) && Number.isFinite(k) ? { meses: m, km_anio: k } : undefined;
};

/** Todas las combinaciones de meses y km al año que aparecen en las ofertas, con cuántos coches la tienen. */
export function combinacionesDe(ofertas: OfertaRentingGuardada[]): Array<Combinacion & { coches: number }> {
  const cuenta = new Map<string, Combinacion & { coches: number }>();
  for (const o of ofertas) {
    for (const c of o.cuotas || []) {
      const k = claveCombo(c);
      const previa = cuenta.get(k);
      if (previa) previa.coches++;
      else cuenta.set(k, { meses: c.meses, km_anio: c.km_anio, coches: 1 });
    }
  }
  return [...cuenta.values()].sort((a, b) => a.meses - b.meses || a.km_anio - b.km_anio);
}

export const cuotaDe = (o: OfertaRentingGuardada, c?: Combinacion): number | undefined =>
  c ? (o.cuotas || []).find((q) => q.meses === c.meses && q.km_anio === c.km_anio)?.cuota : cuotaMinima(o)?.cuota;

export const cuotaMinima = (o: OfertaRentingGuardada): CuotaRenting | undefined =>
  [...(o.cuotas || [])].sort((a, b) => a.cuota - b.cuota)[0];

/** Precio del coche: el final con descuento si lo hay y, si no, el PVP. */
export const precioOferta = (o: OfertaRentingGuardada): number | null => o.precio_final ?? o.pvp ?? null;

/** Foto de portada: la diagonal delantera derecha si existe; si no, la primera con dirección. */
export function fotoPortada(o: OfertaRentingGuardada): string | undefined {
  const fotos = (o.fotos || []).filter((f) => f && f.url);
  return (fotos.find((f) => /diagonal delantera derecha/i.test(f.label || '')) || fotos[0])?.url;
}

// ---------- Filtros ----------

export interface FiltrosRenting {
  texto: string;
  marca: string;
  combustible: string;
  kmMax: string;
  cuotaMax: string;
}

export const FILTROS_RENTING_VACIOS: FiltrosRenting = { texto: '', marca: '', combustible: '', kmMax: '', cuotaMax: '' };

export const hayFiltrosRenting = (f: FiltrosRenting): boolean => Object.values(f).some((v) => v !== '');

const normaliza = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Filtra las ofertas. La cuota máxima se aplica a la combinación elegida (y, sin combinación, a la cuota más baja de
 * cada coche): un coche que no tiene cuota para esa combinación no sale cuando se pide una cuota máxima.
 */
export function filtrarOfertas(ofertas: OfertaRentingGuardada[], f: FiltrosRenting, combo?: Combinacion): OfertaRentingGuardada[] {
  const palabras = normaliza(f.texto).split(/\s+/).filter(Boolean);
  const kmMax = f.kmMax.trim() === '' ? null : Number(f.kmMax);
  const cuotaMax = f.cuotaMax.trim() === '' ? null : Number(f.cuotaMax);
  return ofertas.filter((o) => {
    if (f.marca && o.marca !== f.marca) return false;
    if (f.combustible && o.combustible !== f.combustible) return false;
    if (kmMax !== null && Number.isFinite(kmMax) && (o.km === null || o.km > kmMax)) return false;
    if (cuotaMax !== null && Number.isFinite(cuotaMax)) {
      const cuota = cuotaDe(o, combo);
      if (cuota === undefined || cuota > cuotaMax) return false;
    }
    if (palabras.length) {
      const texto = normaliza([o.matricula, o.bastidor, o.marca, o.modelo, o.version, o.color, o.combustible].join(' '));
      if (!palabras.every((p) => texto.includes(p))) return false;
    }
    return true;
  });
}

// ---------- Orden ----------

export type OrdenRenting = 'marca' | 'cuota_asc' | 'cuota_desc' | 'km_asc' | 'anio_desc' | 'precio_asc';

export const ORDENES_RENTING: Array<{ valor: OrdenRenting; etiqueta: string }> = [
  { valor: 'marca', etiqueta: 'Marca y modelo' },
  { valor: 'cuota_asc', etiqueta: 'Cuota: de menor a mayor' },
  { valor: 'cuota_desc', etiqueta: 'Cuota: de mayor a menor' },
  { valor: 'km_asc', etiqueta: 'Kilómetros: menos primero' },
  { valor: 'anio_desc', etiqueta: 'Más nuevos primero' },
  { valor: 'precio_asc', etiqueta: 'Precio: de menor a mayor' },
];

/** Ordena sin tocar la lista original. Los que no tienen el dato que se ordena van al final. */
export function ordenarOfertas(ofertas: OfertaRentingGuardada[], orden: OrdenRenting, combo?: Combinacion): OfertaRentingGuardada[] {
  const porNombre = (a: OfertaRentingGuardada, b: OfertaRentingGuardada) =>
    a.marca.localeCompare(b.marca) || a.modelo.localeCompare(b.modelo) || a.version.localeCompare(b.version) || (a.km ?? 0) - (b.km ?? 0);
  const alFinal = (x: number | null | undefined, y: number | null | undefined, asc: boolean) => {
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return asc ? x - y : y - x;
  };
  const lista = [...ofertas];
  switch (orden) {
    case 'cuota_asc': return lista.sort((a, b) => alFinal(cuotaDe(a, combo), cuotaDe(b, combo), true) || porNombre(a, b));
    case 'cuota_desc': return lista.sort((a, b) => alFinal(cuotaDe(a, combo), cuotaDe(b, combo), false) || porNombre(a, b));
    case 'km_asc': return lista.sort((a, b) => alFinal(a.km, b.km, true) || porNombre(a, b));
    case 'anio_desc': return lista.sort((a, b) => (b.fecha_matriculacion || '').localeCompare(a.fecha_matriculacion || '') || porNombre(a, b));
    case 'precio_asc': return lista.sort((a, b) => alFinal(precioOferta(a), precioOferta(b), true) || porNombre(a, b));
    default: return lista.sort(porNombre);
  }
}

export const opcionesDe = (ofertas: OfertaRentingGuardada[], campo: 'marca' | 'combustible'): string[] =>
  [...new Set(ofertas.map((o) => o[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// ---------- Cuotas de un coche ----------

/** Cuotas de un coche como tabla: una fila por duración y una columna por kilómetros al año. */
export function tablaCuotas(o: OfertaRentingGuardada): { kms: number[]; filas: Array<{ meses: number; cuotas: Record<number, number | undefined> }> } {
  const kms = [...new Set((o.cuotas || []).map((c) => c.km_anio))].sort((a, b) => a - b);
  const meses = [...new Set((o.cuotas || []).map((c) => c.meses))].sort((a, b) => a - b);
  return {
    kms,
    filas: meses.map((m) => ({
      meses: m,
      cuotas: Object.fromEntries(kms.map((k) => [k, (o.cuotas || []).find((c) => c.meses === m && c.km_anio === k)?.cuota])),
    })),
  };
}

// ---------- Excel ----------

export function columnasExcelRenting(combos: Combinacion[]): ColumnaExcel<OfertaRentingGuardada>[] {
  return [
    { titulo: 'Matrícula', valor: (o) => o.matricula },
    { titulo: 'Bastidor', valor: (o) => o.bastidor },
    { titulo: 'Marca', valor: (o) => o.marca },
    { titulo: 'Modelo', valor: (o) => o.modelo },
    { titulo: 'Versión', valor: (o) => o.version },
    { titulo: 'Color', valor: (o) => o.color },
    { titulo: 'Fecha matriculación', valor: (o) => o.fecha_matriculacion, formato: 'fecha' },
    { titulo: 'Km', valor: (o) => o.km, formato: 'entero' },
    { titulo: 'Combustible', valor: (o) => o.combustible },
    { titulo: 'Cambio', valor: (o) => o.caja_cambios },
    { titulo: 'Potencia (CV)', valor: (o) => o.potencia_cv, formato: 'entero' },
    { titulo: 'Cilindrada (cc)', valor: (o) => o.cilindrada_cc, formato: 'entero' },
    { titulo: 'Segmento', valor: (o) => o.segmento },
    { titulo: 'Código JATO', valor: (o) => o.codigo_jato },
    { titulo: 'PVP (€)', valor: (o) => o.pvp, formato: 'euros' },
    { titulo: 'Precio final (€)', valor: (o) => o.precio_final, formato: 'euros' },
    ...combos.map((c): ColumnaExcel<OfertaRentingGuardada> => ({ titulo: `Cuota ${etiquetaCombo(c)} (€)`, valor: (o) => cuotaDe(o, c), formato: 'euros' })),
    { titulo: 'Enlace a Ayvens', valor: (o) => o.enlace },
  ];
}
