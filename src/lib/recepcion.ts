// Recepción del coche: quien lo recibe indica kms, llaves, libros y ubicación, con foto de
// comprobante. Se puede guardar a medias; al completarla, los kms y la ubicación pasan a la ficha.

export const OPCIONES_LLAVES = ['2 Llaves', '1 Llave'];

export interface DatosRecepcion {
  km: number | null;
  km_foto: string;
  llaves: string;
  llaves_foto: string;
  libros: '' | 'ok' | 'ko';
  libros_foto: string;
  ubicacion: string;
}

export interface Recepcion extends DatosRecepcion {
  estado: 'borrador' | 'completada';
  usuario_id: string;
  usuario_nombre: string;
  actualizada_en: string;
  completada_en?: string;
}

export const RECEPCION_VACIA: DatosRecepcion = {
  km: null, km_foto: '', llaves: '', llaves_foto: '', libros: '', libros_foto: '', ubicacion: '',
};

export class ErrorRecepcion extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const texto = (v: any) => String(v ?? '').trim();

function limpiar(d: any): DatosRecepcion {
  const km = Number(d?.km);
  const libros = texto(d?.libros);
  return {
    km: d?.km !== '' && d?.km !== null && d?.km !== undefined && Number.isFinite(km) && km >= 0 ? Math.round(km) : null,
    km_foto: texto(d?.km_foto),
    llaves: OPCIONES_LLAVES.includes(texto(d?.llaves)) ? texto(d?.llaves) : '',
    llaves_foto: texto(d?.llaves_foto),
    libros: libros === 'ok' || libros === 'ko' ? libros : '',
    libros_foto: texto(d?.libros_foto),
    ubicacion: texto(d?.ubicacion),
  };
}

// Lo que falta para poder completar la recepción
export function faltanRecepcion(d: DatosRecepcion): string[] {
  const faltan: string[] = [];
  if (!d.km) faltan.push('Kilómetros');
  if (!d.km_foto) faltan.push('Foto del cuentakilómetros');
  if (!d.llaves) faltan.push('Juegos de llaves');
  if (!d.llaves_foto) faltan.push('Foto de las llaves');
  if (!d.libros) faltan.push('Libros de documentación (OK / KO)');
  if (!d.libros_foto) faltan.push('Foto de los libros');
  if (!d.ubicacion) faltan.push('Ubicación');
  return faltan;
}

// Calcula lo que hay que guardar en el coche. Una recepción completada solo la corrige un Súper-Admin.
export function prepararRecepcion(
  coche: any,
  body: any,
  usuario: { id: string; nombre: string; role?: string },
  ahora: string = new Date().toISOString(),
): Record<string, any> {
  if (usuario.role === 'invitado') throw new ErrorRecepcion('No tienes permiso para registrar recepciones.', 403);
  if (coche?.recepcion?.estado === 'completada' && usuario.role !== 'admin') {
    throw new ErrorRecepcion('Esta recepción ya está completada. Solo un administrador puede corregirla.', 403);
  }

  const datos = limpiar(body);
  const comun = { ...datos, usuario_id: usuario.id, usuario_nombre: usuario.nombre, actualizada_en: ahora };
  if (!body?.completar) {
    return { recepcion: { ...comun, estado: 'borrador' } as Recepcion };
  }

  const faltan = faltanRecepcion(datos);
  if (faltan.length) throw new ErrorRecepcion(`Falta: ${faltan.join(', ')}.`);

  const cambios: Record<string, any> = {
    recepcion: { ...comun, estado: 'completada', completada_en: ahora } as Recepcion,
    recepcionado: true,
    fecha_recepcion: ahora.slice(0, 10),
    recepcionado_por: usuario.nombre,
    persona_receptora: usuario.nombre,
    km: datos.km,
    ubicacion: datos.ubicacion,
    location: datos.ubicacion,
    // Para que las sincronizaciones no pisen lo que ha comprobado quien recibe el coche
    manually_modified_fields: Array.from(new Set([...(coche?.manually_modified_fields || []), 'km', 'ubicacion'])),
  };

  const cambiosHistorico: Record<string, { old: any; new: any }> = {};
  if (coche?.km !== datos.km) cambiosHistorico.km = { old: coche?.km ?? null, new: datos.km };
  if (coche?.ubicacion !== datos.ubicacion) cambiosHistorico.ubicacion = { old: coche?.ubicacion ?? null, new: datos.ubicacion };
  cambiosHistorico.recepcion = { old: coche?.recepcion?.estado ?? null, new: 'completada' };
  if (Object.keys(cambiosHistorico).length) {
    cambios.vehicle_history = [...(coche?.vehicle_history || []), {
      date: ahora,
      user_id: usuario.id,
      user_name: usuario.nombre,
      changes: cambiosHistorico,
    }];
  }
  return cambios;
}
