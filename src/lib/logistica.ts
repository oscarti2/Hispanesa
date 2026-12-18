// Logística: órdenes de transporte de coches propios de Bafer entre ubicaciones.
// Reglas de negocio compartidas por servidor (endpoints) y cliente (pantalla), para que ambos
// decidan igual quién puede hacer qué y en qué estado.
import { normalizarMatricula } from './insurance';

export { normalizarMatricula };

export const COLECCION_ORDENES_TRANSPORTE = 'ordenes_transporte';
export const COLECCION_TRANSPORTISTAS = 'transportistas';
export const COLECCION_NOTIFICACIONES = 'notificaciones';
// Historial y comentarios van en colecciones propias (con orden_id) y no en subcolecciones,
// porque el adaptador REST de respaldo del servidor no trabaja con subcolecciones.
export const COLECCION_HISTORIAL_ORDENES = 'ordenes_transporte_historial';
export const COLECCION_COMENTARIOS_ORDENES = 'ordenes_transporte_comentarios';
export const COLECCION_UBICACIONES = 'ubicaciones';

export const MOTIVOS_TRANSPORTE = [
  { valor: 'venta', etiqueta: 'Venta' },
  { valor: 'ensenar', etiqueta: 'Enseñar' },
  { valor: 'preparar', etiqueta: 'Preparar' },
  { valor: 'reubicar', etiqueta: 'Reubicar' },
] as const;
export type MotivoTransporte = (typeof MOTIVOS_TRANSPORTE)[number]['valor'];

export const ESTADOS_ORDEN = [
  { valor: 'solicitado', etiqueta: 'Solicitado' },
  { valor: 'asignado', etiqueta: 'Asignado' },
  { valor: 'recibido', etiqueta: 'Recibido' },
  { valor: 'cancelado', etiqueta: 'Cancelado' },
] as const;
export type EstadoOrden = (typeof ESTADOS_ORDEN)[number]['valor'];

export const ESTADOS_PENDIENTES: EstadoOrden[] = ['solicitado', 'asignado'];

export const esMotivoValido = (v: unknown): v is MotivoTransporte =>
  MOTIVOS_TRANSPORTE.some((m) => m.valor === v);

export const etiquetaMotivo = (v?: string | null) =>
  MOTIVOS_TRANSPORTE.find((m) => m.valor === v)?.etiqueta || v || '';

export const etiquetaEstado = (v?: string | null) =>
  ESTADOS_ORDEN.find((e) => e.valor === v)?.etiqueta || v || '';

export const esPendiente = (estado?: string | null) =>
  ESTADOS_PENDIENTES.includes(estado as EstadoOrden);

// Marca y modelo del coche: de car_features si están; si no, se separa brand_model («SEAT ARONA 1.0 TSI»).
export function marcaYModelo(c: { brand_model?: string; car_features?: { brand?: string; model?: string } }): { marca: string; modelo: string } {
  const marca = String(c.car_features?.brand || '').trim();
  const modelo = String(c.car_features?.model || '').trim();
  if (marca && modelo) return { marca, modelo };
  const texto = String(c.brand_model || '').trim().replace(/\s+/g, ' ');
  if (!texto) return { marca, modelo };
  const [primera, ...resto] = texto.split(' ');
  return { marca: marca || primera, modelo: modelo || resto.join(' ') };
}

export class ErrorLogistica extends Error {
  status: number;
  // Para que la pantalla sepa reaccionar (p. ej. pedir confirmación) sin depender del texto
  codigo?: string;
  constructor(message: string, status = 400, codigo?: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

// ---------- Permisos ----------

export interface UsuarioLogistica {
  id?: string;
  role?: string;
  responsable_logistico?: boolean;
}

export interface OrdenLogistica {
  estado?: string;
  solicitante_uid?: string;
  transportista_id?: string;
  dia_transporte?: unknown;
}

const autenticado = (u?: UsuarioLogistica | null) => !!u?.id && !!u?.role && u.role !== 'invitado';

// Súper-Admin o usuario con la casilla «Responsable logístico».
export const esResponsableLogistico = (u?: UsuarioLogistica | null) =>
  autenticado(u) && (u!.role === 'admin' || u!.responsable_logistico === true);

export const puedeCrearOrden = (u?: UsuarioLogistica | null) => autenticado(u);

// Motivo, destino y fecha límite: el solicitante mientras está «solicitado»;
// el responsable logístico o un Súper-Admin mientras esté pendiente (solicitado o asignado).
export const esSolicitanteEnSolicitado = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  autenticado(u) && o.estado === 'solicitado' && o.solicitante_uid === u!.id;

export const puedeEditarOrden = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  esSolicitanteEnSolicitado(u, o) || (esResponsableLogistico(u) && esPendiente(o.estado));

export const puedeCancelarOrden = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) => {
  if (o.estado === 'solicitado') return esSolicitanteEnSolicitado(u, o) || esResponsableLogistico(u);
  if (o.estado === 'asignado') return esResponsableLogistico(u);
  return false;
};

export const puedeAsignarTransporte = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  esResponsableLogistico(u) && esPendiente(o.estado);

export const puedeComentar = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  autenticado(u) && o.estado === 'asignado';

// Único punto que decide quién puede confirmar la recepción. Hoy: cualquier usuario autenticado
// con la orden asignada. Aquí se añadirá más adelante la restricción por ubicación destino.
export const puedeCerrarOrden = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  autenticado(u) && o.estado === 'asignado' && !!o.transportista_id && !!o.dia_transporte;

export const puedeReabrirOrden = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica) =>
  esResponsableLogistico(u) && o.estado === 'recibido';

// Corregir los datos de una recepción ya confirmada: el responsable logístico, un Súper-Admin
// o quien la confirmó. La orden sigue «recibida» y el coche, en el destino.
export const puedeCorregirRecepcion = (u: UsuarioLogistica | null | undefined, o: OrdenLogistica & { cerrado_por_uid?: string | null }) =>
  o.estado === 'recibido' && (esResponsableLogistico(u) || (autenticado(u) && !!u!.id && u!.id === o.cerrado_por_uid));

export const puedeGestionarTransportistas = (u?: UsuarioLogistica | null) => esResponsableLogistico(u);

// ---------- Fechas ----------
// Los días (fecha límite, día de transporte) se tratan en hora de España. Se guardan como
// Timestamp a las 12:00 UTC de ese día para que ningún cambio de huso los mueva de día.

const ZONA = 'Europe/Madrid';
const RE_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

export const diaEnEspana = (ms: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

export function msDeDia(dia: unknown): number | null {
  const m = RE_DIA.exec(String(dia ?? '').trim());
  if (!m) return null;
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mes - 1, d, 12);
  const f = new Date(ms);
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return ms;
}

// Acepta Timestamp de Firestore (cliente o Admin), {seconds}/{_seconds}, Date, número o ISO.
export function msDeFecha(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (typeof v === 'object') {
    const s = typeof v.seconds === 'number' ? v.seconds : typeof v._seconds === 'number' ? v._seconds : null;
    return s === null ? null : s * 1000;
  }
  if (typeof v === 'string') {
    const dia = msDeDia(v);
    if (dia !== null) return dia;
    const ms = new Date(v).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function validarFechaLimite(dia: unknown, ahoraMs: number = Date.now()): number {
  const ms = msDeDia(dia);
  if (ms === null) throw new ErrorLogistica('La fecha límite es obligatoria.');
  if (diaEnEspana(ms) < diaEnEspana(ahoraMs)) throw new ErrorLogistica('La fecha límite no puede ser anterior a hoy.');
  return ms;
}

export function validarDiaTransporte(dia: unknown): number {
  const ms = msDeDia(dia);
  if (ms === null) throw new ErrorLogistica('El día de transporte es obligatorio.');
  return ms;
}

// La recepción se puede confirmar a partir del día de transporte (en hora de España).
// Devuelve el día (AAAA-MM-DD) desde el que se podrá, o null si ya se puede.
export function recepcionDisponibleDesde(o: { dia_transporte?: unknown }, ahoraMs: number = Date.now()): string | null {
  const diaT = msDeFecha(o.dia_transporte);
  if (diaT === null) return null;
  const dia = diaEnEspana(diaT);
  return diaEnEspana(ahoraMs) < dia ? dia : null;
}

export const diaLegible = (dia: string) => dia.split('-').reverse().join('/');

// Recepción: ni en el futuro (margen de 5 min por relojes) ni antes del día de transporte.
export function validarFechaRecepcion(fecha: unknown, diaTransporte: unknown, ahoraMs: number = Date.now()): number {
  const ms = msDeFecha(fecha) ?? ahoraMs;
  if (ms > ahoraMs + 5 * 60_000) throw new ErrorLogistica('La fecha de recepción no puede ser futura.');
  const diaT = msDeFecha(diaTransporte);
  if (diaT !== null && diaEnEspana(ms) < diaEnEspana(diaT)) {
    throw new ErrorLogistica('La fecha de recepción no puede ser anterior al día de transporte.');
  }
  return ms;
}

// ---------- Estado del coche al recibirlo ----------
// Los mismos datos que la recepción de Stock (km, llaves, libros, con foto de cada uno), pero de cada traslado.

export interface DatosCocheRecibido {
  km: number;
  km_foto: string;
  llaves: string;
  llaves_foto: string;
  libros: 'ok' | 'ko';
  libros_foto: string;
}

// Por ahora las fotos de la recepción de Logística son opcionales, hasta ver cómo se trabaja.
// Para exigirlas, poner true (y en firestore.rules, función esCocheRecibido, quitar la opción de foto vacía).
export const FOTOS_RECEPCION_OBLIGATORIAS = false;

const MAX_URL_FOTO = 2000;
const fotoValida = (v: unknown) => {
  const url = String(v ?? '').trim();
  // Dirección web completa o de la propia aplicación (la subida de fotos devuelve
  // /api/gemini/view-image?path=… o /assets/uploads/…)
  return /^(https?:\/\/|\/[^/])/i.test(url) && url.length <= MAX_URL_FOTO ? url : '';
};
// Una foto que no se ha puesto vale '' (y falta solo si son obligatorias); una puesta tiene que ser válida
const revisarFoto = (v: unknown, nombre: string, faltan: string[], malas: string[]) => {
  const texto = String(v ?? '').trim();
  if (!texto) { if (FOTOS_RECEPCION_OBLIGATORIAS) faltan.push(nombre); }
  else if (!fotoValida(texto)) malas.push(nombre);
};

export function validarCocheRecibido(body: any, opcionesLlaves: readonly string[]): DatosCocheRecibido {
  const malas: string[] = [];
  const faltan: string[] = [];
  const kmTexto = body?.km;
  const km = Number(kmTexto);
  const kmValido = kmTexto !== '' && kmTexto !== null && kmTexto !== undefined && Number.isFinite(km) && km > 0 && km < 10_000_000;
  if (!kmValido) faltan.push('Kilómetros');
  const km_foto = fotoValida(body?.km_foto);
  revisarFoto(body?.km_foto, 'Foto del cuentakilómetros', faltan, malas);
  const llaves = String(body?.llaves ?? '').trim();
  if (!opcionesLlaves.includes(llaves)) faltan.push('Juegos de llaves');
  const llaves_foto = fotoValida(body?.llaves_foto);
  revisarFoto(body?.llaves_foto, 'Foto de las llaves', faltan, malas);
  const libros = String(body?.libros ?? '').trim();
  if (libros !== 'ok' && libros !== 'ko') faltan.push('Libros de documentación (OK / KO)');
  const libros_foto = fotoValida(body?.libros_foto);
  revisarFoto(body?.libros_foto, 'Foto de los libros', faltan, malas);
  if (faltan.length) throw new ErrorLogistica(`Falta: ${faltan.join(', ')}.`);
  if (malas.length) throw new ErrorLogistica(`No se ha podido leer: ${malas.join(', ')}. Vuelve a subirla.`);
  return { km: Math.round(km), km_foto, llaves, llaves_foto, libros: libros as 'ok' | 'ko', libros_foto };
}

export type Urgencia = 'vencida' | 'proxima' | null;

// Vencida si ya pasó el día límite; próxima si quedan menos de 48 h para que acabe ese día.
export function urgenciaOrden(o: { estado?: string; fecha_limite?: unknown }, ahoraMs: number = Date.now()): Urgencia {
  if (!esPendiente(o.estado)) return null;
  const ms = msDeFecha(o.fecha_limite);
  if (ms === null) return null;
  const dia = diaEnEspana(ms);
  const hoy = diaEnEspana(ahoraMs);
  if (dia < hoy) return 'vencida';
  const finDelDia = ms + 12 * 3_600_000; // 24:00 UTC del día ≈ fin del día en España (±2 h)
  return finDelDia - ahoraMs < 48 * 3_600_000 ? 'proxima' : null;
}

// ---------- Validación del alta ----------

export interface CocheParaOrden {
  id: string;
  plate?: string;
  ubicacion?: string;
  location?: string;
}

export const ubicacionActual = (c: { ubicacion?: string; location?: string }) =>
  String(c.ubicacion || c.location || '').trim();

export interface DatosNuevaOrden {
  motivo?: unknown;
  ubicacion_destino?: unknown;
  fecha_limite?: unknown;
}

export function validarDatosOrden(
  datos: DatosNuevaOrden,
  coche: CocheParaOrden,
  ubicacionesCatalogo: string[],
  ahoraMs: number = Date.now(),
): { motivo: MotivoTransporte; ubicacion_destino: string; fecha_limite_ms: number } {
  if (!esMotivoValido(datos.motivo)) throw new ErrorLogistica('Elige un motivo válido.');
  const destino = String(datos.ubicacion_destino ?? '').trim();
  if (!destino) throw new ErrorLogistica('Elige la ubicación destino.');
  if (!ubicacionesCatalogo.includes(destino)) {
    throw new ErrorLogistica('La ubicación destino no está en el catálogo de ubicaciones.');
  }
  if (destino === ubicacionActual(coche)) throw new ErrorLogistica('La ubicación destino es la ubicación actual del coche.');
  const fecha_limite_ms = validarFechaLimite(datos.fecha_limite, ahoraMs);
  return { motivo: datos.motivo, ubicacion_destino: destino, fecha_limite_ms };
}
