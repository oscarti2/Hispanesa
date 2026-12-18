// Ofertas de renting: coches que otra empresa (Ayvens) cede para que los publiquemos en nuestras webs.
// No son coches propios: no tienen compra, movimientos, concesionario, seguro ni financiación. De cada
// uno interesan los datos del coche, sus fotos (enlazadas a las de Ayvens) y sus cuotas de alquiler según
// los meses y los kilómetros al año. Este módulo es puro (sin Firebase ni navegador).

export interface CuotaRenting {
  meses: number;
  km_anio: number;
  cuota: number; // € al mes con IVA
  // Datos que otras empresas dan por cada combinación y que el fichero de Ayvens de momento no trae. Si algún
  // día llegan, se guardan aquí y los feeds los publican (renting_options).
  precio_km_extra?: number | null;
  precio_km_defecto?: number | null;
  cambios_neumaticos?: number | null;
  por_defecto?: boolean;
}

export interface FotoRenting {
  label: string;
  url: string;
}

export interface OfertaRenting {
  id: string; // matrícula sin espacios ni guiones
  matricula: string;
  bastidor: string;
  marca: string;
  modelo: string;
  version: string;
  color: string;
  fecha_matriculacion: string; // YYYY-MM-DD
  anio: string;
  km: number | null;
  combustible: string;
  potencia_cv: number | null;
  potencia_kw: number | null;
  cilindrada_cc: number | null;
  caja_cambios: string;
  segmento: string;
  codigo_jato: string;
  pvp: number | null; // PVP_VTA
  precio_final: number | null; // Precio final con descuento
  cuotas: CuotaRenting[];
  enlace: string; // ficha del coche en Ayvens (de ahí salen las fotos)
  proveedor: string;
}

// Lo que se guarda: la oferta más su estado y sus fotos
export interface OfertaRentingGuardada extends OfertaRenting {
  estado: 'activo' | 'retirado';
  fotos: FotoRenting[];
  primera_carga?: string;
  ultima_carga?: string;
  retirado_en?: string | null;
  fichero?: string;
}

export const PROVEEDOR_RENTING = 'Ayvens';

// ---------- Lectura de una fila del fichero ----------

/** Nombre de columna sin tildes, en minúsculas y con espacios simples. */
export const claveColumna = (k: unknown): string =>
  String(k ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export const idOferta = (matricula: string): string => String(matricula || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Importe en euros: acepta 20.390, 20.390,50, 423, 423,5, 423.5, "423 €" o un número. */
export function parseImporte(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[€$\s]/g, '');
  if (!s) return null;
  if (s.includes('.') && s.includes(',')) {
    // el último separador es el decimal
    s = s.lastIndexOf('.') < s.lastIndexOf(',') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 20.390 -> 20390
  } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
    s = s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

const entero = (v: unknown): number | null => {
  const n = parseImporte(v);
  return n === null ? null : Math.round(n);
};

/** Fecha a YYYY-MM-DD desde un texto (ISO, DD/MM/AAAA, MM/AAAA), una fecha o un número de Excel. */
export function fechaISO(v: unknown): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : `${v.getFullYear()}-${dos(v.getMonth() + 1)}-${dos(v.getDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000)); // número de serie de Excel
    return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${dos(+m[2])}-${dos(+m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${dos(+m[2])}-${dos(+m[1])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[2]}-${dos(+m[1])}-01`;
  return '';
}

/**
 * Columnas de cuota del fichero, tantas como haya. Se reconocen por el nombre: "cuota ... 12 MESES /10000 KMS AÑO",
 * "cuota 24 meses 15.000 km", "cuota 2 años 20000 kms". No hay una lista fija de combinaciones.
 */
export function columnasDeCuota(cabeceras: string[]): Array<{ cabecera: string; meses: number; km_anio: number }> {
  const salida: Array<{ cabecera: string; meses: number; km_anio: number }> = [];
  for (const cabecera of cabeceras) {
    const c = claveColumna(cabecera);
    if (!c.includes('cuota')) continue;
    const meses = c.match(/(\d+)\s*(?:meses|mes)\b/)?.[1];
    const anios = c.match(/(\d+)\s*anos?\b/)?.[1];
    const km = c.match(/(\d[\d.]*)\s*(?:kms?|kilometros?)\b/)?.[1];
    const m = meses ? parseInt(meses, 10) : anios ? parseInt(anios, 10) * 12 : NaN;
    const k = km ? parseInt(km.replace(/\./g, ''), 10) : NaN;
    // Los lectores de ficheros de la aplicación dan cada fila con la cabecera original y con la normalizada
    // (minúsculas, sin tildes): es la misma columna dos veces. Se cuenta una sola vez por combinación.
    if (Number.isFinite(m) && Number.isFinite(k) && m > 0 && k > 0 && !salida.some((c) => c.meses === m && c.km_anio === k)) {
      salida.push({ cabecera, meses: m, km_anio: k });
    }
  }
  return salida;
}

/** Oferta desde una fila del fichero; null si no trae matrícula. */
export function ofertaDesdeFila(
  fila: Record<string, any>,
  cols: Array<{ cabecera: string; meses: number; km_anio: number }> = columnasDeCuota(Object.keys(fila))
): OfertaRenting | null {
  const porClave = new Map<string, any>();
  for (const k of Object.keys(fila)) if (!porClave.has(claveColumna(k))) porClave.set(claveColumna(k), fila[k]);
  // La primera de las columnas indicadas que traiga valor
  const valor = (...claves: string[]) => {
    for (const c of claves) {
      const v = porClave.get(c);
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return undefined;
  };
  const texto = (...claves: string[]) => String(valor(...claves) ?? '').trim();

  const matricula = texto('matricula', 'plate').toUpperCase();
  const id = idOferta(matricula);
  if (!id) return null;

  const fecha = fechaISO(valor('fecha matriculacion', 'fecha_matriculacion', 'matriculacion', 'reg_date', 'fecha mat'));
  const cuotas: CuotaRenting[] = [];
  for (const col of cols) {
    const cuota = parseImporte(fila[col.cabecera]);
    if (cuota !== null && cuota > 0) cuotas.push({ meses: col.meses, km_anio: col.km_anio, cuota });
  }
  cuotas.sort((a, b) => a.meses - b.meses || a.km_anio - b.km_anio);

  return {
    id,
    matricula,
    bastidor: texto('bastidor', 'vin', 'chasis', 'frame').toUpperCase(),
    marca: texto('marca', 'brand', 'make'),
    modelo: texto('modelo', 'model'),
    version: texto('version', 'acabado', 'trim', 'denominacion', 'variante'),
    color: texto('color', 'pintura'),
    fecha_matriculacion: fecha,
    anio: fecha ? fecha.slice(0, 4) : '',
    km: entero(valor('km', 'kilometros', 'kilometraje', 'mileage')),
    combustible: texto('combustible', 'fuel', 'carburante'),
    potencia_cv: entero(valor('potencia', 'cv', 'power')),
    potencia_kw: entero(valor('kw')),
    cilindrada_cc: entero(valor('cc', 'cilindrada')),
    caja_cambios: texto('caja cambios', 'caja_cambios', 'gearbox', 'transmission'),
    segmento: texto('segmento', 'segment'),
    codigo_jato: texto('codigo jato', 'codigo_jato', 'jato', 'jato_id'),
    pvp: parseImporte(valor('pvp_vta', 'pvp vta')),
    precio_final: parseImporte(valor('precio final con descuento', 'precio_final_con_descuento')),
    cuotas,
    enlace: texto('enlace', 'link', 'url'),
    proveedor: PROVEEDOR_RENTING,
  };
}

/**
 * Ofertas de todo el fichero. Una fila solo es un coche de renting si trae matrícula y al menos una cuota: las
 * filas sin ninguna cuota no son de renting y no se cargan. Las repetidas se quedan con la primera.
 */
export function ofertasDesdeFilas(filas: Array<Record<string, any>>): { ofertas: OfertaRenting[]; sinMatricula: number; sinCuotas: number; repetidas: string[] } {
  const cabeceras = new Set<string>();
  for (const f of filas) for (const k of Object.keys(f)) cabeceras.add(k);
  const cols = columnasDeCuota([...cabeceras]);
  const vistas = new Map<string, OfertaRenting>();
  const repetidas: string[] = [];
  let sinMatricula = 0;
  let sinCuotas = 0;
  for (const fila of filas) {
    const o = ofertaDesdeFila(fila, cols);
    if (!o) { sinMatricula++; continue; }
    if (o.cuotas.length === 0) { sinCuotas++; continue; }
    if (vistas.has(o.id)) { repetidas.push(o.id); continue; }
    vistas.set(o.id, o);
  }
  return { ofertas: [...vistas.values()], sinMatricula, sinCuotas, repetidas };
}

/** Las filas del fichero que son de renting (matrícula y alguna cuota), tal cual venían, y cuántas se quedan fuera por no tener cuota. */
export function filasConCuota<T extends Record<string, any>>(filas: T[]): { filas: T[]; sinCuotas: number } {
  const cabeceras = new Set<string>();
  for (const f of filas) for (const k of Object.keys(f)) cabeceras.add(k);
  const cols = columnasDeCuota([...cabeceras]);
  const validas: T[] = [];
  let sinCuotas = 0;
  for (const fila of filas) {
    const o = ofertaDesdeFila(fila, cols);
    if (o && o.cuotas.length === 0) sinCuotas++;
    else validas.push(fila); // las filas sin matrícula las descarta cada carga a su manera
  }
  return { filas: validas, sinCuotas };
}

// ---------- Comparación con lo que ya hay ----------

// Los campos que identifican el contenido de una oferta (sin fotos ni fechas de carga)
const CAMPOS: Array<keyof OfertaRenting> = [
  'matricula', 'bastidor', 'marca', 'modelo', 'version', 'color', 'fecha_matriculacion', 'anio', 'km', 'combustible',
  'potencia_cv', 'potencia_kw', 'cilindrada_cc', 'caja_cambios', 'segmento', 'codigo_jato', 'pvp', 'precio_final', 'cuotas', 'enlace', 'proveedor',
];

const contenido = (o: Partial<OfertaRenting>) => JSON.stringify(CAMPOS.map((c) => o[c] ?? null));

export const ofertasIguales = (a: Partial<OfertaRenting>, b: Partial<OfertaRenting>): boolean => contenido(a) === contenido(b);

/** Huella del contenido de un fichero: si no cambia, no hace falta volver a cargarlo. */
export function huellaOfertas(ofertas: OfertaRenting[]): string {
  const texto = [...ofertas].sort((a, b) => a.id.localeCompare(b.id)).map(contenido).join('\n');
  // cyrb53: un hash corto y estable, suficiente para detectar cambios
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export interface PlanCarga {
  nuevos: OfertaRenting[];
  actualizados: OfertaRenting[]; // ya estaban activos y han cambiado
  reactivados: OfertaRenting[]; // estaban retirados y vuelven a venir
  retirados: string[]; // ids activos que ya no vienen
  sinCambios: number;
  bloqueo: string | null; // motivo por el que no se debe aplicar
}

/** Mínimo de coches activos a partir del cual se vigila que un fichero no venga recortado. */
export const MIN_ACTIVAS_PARA_VIGILAR = 20;
/** Un fichero con menos de esta parte de los coches activos se considera incompleto. */
export const RATIO_MINIMO = 0.5;

/**
 * Compara el fichero con lo guardado. El fichero es siempre la lista completa de lo disponible: lo que no viene
 * se retira. Un fichero vacío o muy recortado se bloquea, salvo que se fuerce.
 */
export function planificarCarga(
  guardadas: Array<Pick<OfertaRentingGuardada, 'id' | 'estado'> & Partial<OfertaRenting>>,
  nuevas: OfertaRenting[],
  opciones: { forzar?: boolean } = {}
): PlanCarga {
  const previas = new Map(guardadas.map((g) => [g.id, g]));
  const activas = guardadas.filter((g) => g.estado === 'activo').length;
  const plan: PlanCarga = { nuevos: [], actualizados: [], reactivados: [], retirados: [], sinCambios: 0, bloqueo: null };

  if (nuevas.length === 0) {
    plan.bloqueo = 'El fichero no trae ningún coche de renting (con matrícula y alguna cuota).';
  } else if (!opciones.forzar && activas >= MIN_ACTIVAS_PARA_VIGILAR && nuevas.length < activas * RATIO_MINIMO) {
    plan.bloqueo = `El fichero trae ${nuevas.length} coches y hay ${activas} activos: parece incompleto, no se aplica.`;
  }
  if (plan.bloqueo) return plan;

  const enFichero = new Set<string>();
  for (const o of nuevas) {
    enFichero.add(o.id);
    const previa = previas.get(o.id);
    if (!previa) plan.nuevos.push(o);
    else if (previa.estado === 'retirado') plan.reactivados.push(o);
    else if (!ofertasIguales(previa, o)) plan.actualizados.push(o);
    else plan.sinCambios++;
  }
  for (const g of guardadas) if (g.estado === 'activo' && !enFichero.has(g.id)) plan.retirados.push(g.id);
  return plan;
}
