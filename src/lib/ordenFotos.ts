import { PHOTO_LABELS } from '../constants/photos';

// Orden de las fotos del coche en la ficha y en los feeds, según su nombre. Las que no están en
// la lista (fotos extra, documentos...) van detrás, en el orden en que se guardaron.
export const ORDEN_FOTOS = [
  'Diagonal Delantera Izquierda',
  'Diagonal Trasera Izquierda',
  'Lateral Izquierdo',
  'Trasera',
  'Frontal',
  'Diagonal Delantera Derecha',
  'Lateral Derecho',
  'Diagonal Trasera Derecha',
  'Tapicería',
  'Maletero',
  'Cuenta Kilómetros',
  'Motor',
  'Techo',
  'Luna / Parabrisas',
  'Rueda/Llanta Delantera Izquierda',
  'Rueda/Llanta Delantera Derecha',
  'Rueda/Llanta Trasera Izquierda',
  'Rueda/Llanta Trasera Derecha',
];

const normalizar = (s: any) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const POSICION = new Map(ORDEN_FOTOS.map((nombre, i) => [normalizar(nombre), i]));

// La importación de Excel (coches de BaferOcasion) puso los nombres por posición, en el orden de los
// huecos de la tasación, sin mirar la imagen. Esos nombres no sirven para ordenar.
export function nombresPorPosicion(fotos: any[]): boolean {
  return fotos.length >= 3 && fotos.every((f, i) => f?.label === PHOTO_LABELS[i]);
}

export const esPortada = (f: any): boolean =>
  Boolean(
    f &&
      typeof f === 'object' &&
      (f.isPortada === true ||
        f.is_portada === true ||
        f.isCover === true ||
        /\(\s*portada\s*\)/i.test(String(f.label ?? f.tag ?? '')))
  );

const esFotoStockOMaquetada = (f: any): boolean =>
  Boolean(
    f &&
      typeof f === 'object' &&
      (f.isStockPhoto === true ||
        Boolean(f.stockPackPath) ||
        /stock-photos(?:-test)?(?:\/|%2F)(?:GENERICAS|maquetadas)(?:\/|%2F)/i.test(String(f.url ?? '')))
  );

export function ordenarFotos<T>(fotos: T[] | null | undefined): T[] {
  if (!Array.isArray(fotos)) return [];
  if (nombresPorPosicion(fotos)) return [...fotos];

  const hayPortadaExplicita = fotos.some(esPortada);
  const idxPrimeraStock = !hayPortadaExplicita && fotos.some(esFotoStockOMaquetada)
    ? fotos.findIndex(esFotoStockOMaquetada)
    : -1;

  const posicion = (f: any, idx: number) => {
    if (esPortada(f) || idx === idxPrimeraStock) return -1;
    return POSICION.get(normalizar(f?.label)) ?? ORDEN_FOTOS.length;
  };
  // Orden estable: entre fotos con el mismo nombre se mantiene el que tenían
  return fotos.map((f, i) => ({ f, i })).sort((a, b) => posicion(a.f, a.i) - posicion(b.f, b.i) || a.i - b.i).map(x => x.f);
}

/**
 * Resuelve la lista ordenada de fotos de exposición/maquetadas de un vehículo para UI y feeds XML,
 * garantizando que la foto marcada como portada (en `maquetadas` o `exposition_photos`) siempre
 * salga en primera posición (#1), incluso en fichas heredadas donde `exposition_photos` no propagó `isPortada`.
 */
export function fotosExposicionDeVehiculo(v: any): any[] {
  if (!v) return [];
  const exposition = Array.isArray(v.exposition_photos) ? v.exposition_photos.filter(Boolean) : [];
  const maquetadas = Array.isArray(v.maquetadas) ? v.maquetadas.filter(Boolean) : [];

  if (exposition.length === 0 && maquetadas.length === 0) {
    return [];
  }

  if (exposition.length === 0) {
    return ordenarFotos(maquetadas);
  }

  if (maquetadas.length === 0) {
    return ordenarFotos(exposition);
  }

  // Si exposition_photos ya tiene portada explícita, respetar su orden con portada primero.
  if (exposition.some(esPortada)) {
    return ordenarFotos(exposition);
  }

  // Si maquetadas tiene una portada explícita (o su #1 es la portada elegida), propagarla a exposition_photos.
  const portadaMaq = maquetadas.find(esPortada) || maquetadas[0];
  const portadaUrl = typeof portadaMaq === 'string' ? portadaMaq : portadaMaq?.url;
  if (portadaUrl) {
    const matchIdx = exposition.findIndex((p: any) => (typeof p === 'string' ? p : p?.url) === portadaUrl);
    if (matchIdx >= 0) {
      const enriched = exposition.map((p: any, i: number) =>
        i === matchIdx && typeof p === 'object' ? { ...p, isPortada: true } : p
      );
      return ordenarFotos(enriched);
    }
  }

  return ordenarFotos(exposition);
}

/**
 * Devuelve la URL de la foto de portada que debe mostrarse como miniatura principal en la UI.
 * Prioriza siempre la foto marcada como portada en maquetadas / exposición antes de buscar por etiqueta.
 */
export function obtenerFotoPortada(v: any): string | undefined {
  if (!v) return undefined;
  const getPhotoUrl = (p: any): string | undefined => {
    if (!p) return undefined;
    const url = typeof p === 'string' ? p : p.url;
    return typeof url === 'string' && url.trim() ? url : undefined;
  };

  // 1. Maquetadas / exposición ordenadas con portada explícita primero
  const expoOrdenadas = fotosExposicionDeVehiculo(v);
  for (const p of expoOrdenadas) {
    const url = getPhotoUrl(p);
    if (url) return url;
  }

  // 2. Fallback para tasaciones sin fotos de exposición/maquetadas: usar photos originales
  const photosList = Array.isArray(v.photos) ? v.photos : [];
  const portadaOrig = photosList.find((p: any) => esPortada(p) && getPhotoUrl(p));
  if (portadaOrig) return getPhotoUrl(portadaOrig);

  const isFrontalLabel = (p: any) => {
    const lbl = String(p?.label || p?.tag || '').toUpperCase();
    return lbl.includes('FRONTAL') || lbl.includes('DIAGONAL DELANTERA DERECHA');
  };
  const frontalOrig = photosList.find((p: any) => isFrontalLabel(p) && getPhotoUrl(p));
  if (frontalOrig) return getPhotoUrl(frontalOrig);

  for (const p of photosList) {
    const url = getPhotoUrl(p);
    if (url) return url;
  }
  return undefined;
}

// Sin fotos de exposición el coche no se puede publicar en portales y en el listado sale tapado
export const tieneFotosExposicion = (v: any): boolean => {
  if (!v) return false;
  const hasExposition = Array.isArray(v.exposition_photos) && v.exposition_photos.some((f: any) => f && (f.url || typeof f === 'string'));
  const hasMaquetadas = Array.isArray(v.maquetadas) && v.maquetadas.some((f: any) => f && (f.url || typeof f === 'string'));
  return hasExposition || hasMaquetadas;
};

export const FOTO_COCHE_EN_PREPARACION = '/assets/coche-en-preparacion.jpg';
