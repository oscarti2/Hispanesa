// Carga de las ofertas de renting (colección renting_ofertas). Es independiente de appraisals: el fichero de
// Ayvens es la lista completa de lo disponible, así que lo que no viene se retira, pero sin borrar y recrear
// todo: cada coche conserva su identificador (la matrícula), y solo se escribe lo que ha cambiado.
import {
  FotoRenting,
  OfertaRentingGuardada,
  PlanCarga,
  huellaOfertas,
  ofertasDesdeFilas,
  planificarCarga,
} from '../lib/rentingOfertas';

export const COLECCION_RENTING = 'renting_ofertas';

/** Dónde se guardan las ofertas (Firestore en producción, memoria en las pruebas). */
export interface AlmacenRenting {
  listar(): Promise<OfertaRentingGuardada[]>;
  /** Escribe los campos indicados, mezclándolos con lo que ya hubiera. */
  guardar(id: string, datos: Record<string, any>): Promise<void>;
}

export interface ResultadoCargaRenting {
  aplicada: boolean;
  motivo?: string;
  total: number; // coches de renting en el fichero (con matrícula y alguna cuota)
  nuevos: number;
  actualizados: number;
  reactivados: number;
  retirados: number;
  sinCambios: number;
  fotosActualizadas: number;
  sinMatricula: number;
  sinCuotas: number; // filas sin ninguna cuota: no son de renting y no se cargan
  repetidas: number;
  huella: string;
}

const urls = (fotos: FotoRenting[] | undefined) => JSON.stringify((fotos || []).map((f) => f.url));

export async function aplicarCargaRenting(
  almacen: AlmacenRenting,
  filas: Array<Record<string, any>>,
  meta: { fichero?: string; asunto?: string } = {},
  opciones: { forzar?: boolean; fotos?: Map<string, FotoRenting[]>; ahora?: Date; concurrencia?: number } = {}
): Promise<ResultadoCargaRenting> {
  const { ofertas, sinMatricula, sinCuotas, repetidas } = ofertasDesdeFilas(filas);
  const guardadas = await almacen.listar();
  const plan: PlanCarga = planificarCarga(guardadas, ofertas, { forzar: opciones.forzar });
  const resultado: ResultadoCargaRenting = {
    aplicada: false,
    total: ofertas.length,
    nuevos: plan.nuevos.length,
    actualizados: plan.actualizados.length,
    reactivados: plan.reactivados.length,
    retirados: plan.retirados.length,
    sinCambios: plan.sinCambios,
    fotosActualizadas: 0,
    sinMatricula,
    sinCuotas,
    repetidas: repetidas.length,
    huella: huellaOfertas(ofertas),
  };
  if (plan.bloqueo) return { ...resultado, nuevos: 0, actualizados: 0, reactivados: 0, retirados: 0, sinCambios: 0, motivo: plan.bloqueo };

  const ahora = (opciones.ahora || new Date()).toISOString();
  const previas = new Map(guardadas.map((g) => [g.id, g]));
  const fotosDe = (id: string) => opciones.fotos?.get(id);
  const tareas: Array<() => Promise<void>> = [];

  for (const o of plan.nuevos) {
    tareas.push(() => almacen.guardar(o.id, { ...o, estado: 'activo', fotos: fotosDe(o.id) ?? [], primera_carga: ahora, ultima_carga: ahora, retirado_en: null, fichero: meta.fichero || '' }));
  }
  for (const o of [...plan.actualizados, ...plan.reactivados]) {
    const fotos = fotosDe(o.id) ?? previas.get(o.id)?.fotos ?? [];
    tareas.push(() => almacen.guardar(o.id, { ...o, estado: 'activo', fotos, ultima_carga: ahora, retirado_en: null, fichero: meta.fichero || '' }));
  }
  for (const id of plan.retirados) {
    tareas.push(() => almacen.guardar(id, { estado: 'retirado', retirado_en: ahora }));
  }
  // Coches que no cambian pero cuyas fotos acaban de encontrarse o han cambiado
  if (opciones.fotos) {
    const tocados = new Set([...plan.nuevos, ...plan.actualizados, ...plan.reactivados].map((o) => o.id));
    for (const o of ofertas) {
      const nuevas = opciones.fotos.get(o.id);
      const previa = previas.get(o.id);
      if (tocados.has(o.id) || !previa || previa.estado !== 'activo' || !nuevas || nuevas.length === 0) continue;
      if (urls(nuevas) !== urls(previa.fotos)) {
        resultado.fotosActualizadas++;
        tareas.push(() => almacen.guardar(o.id, { fotos: nuevas }));
      }
    }
  }

  const concurrencia = Math.max(1, opciones.concurrencia ?? 25);
  for (let i = 0; i < tareas.length; i += concurrencia) {
    await Promise.all(tareas.slice(i, i + concurrencia).map((t) => t()));
  }
  return { ...resultado, aplicada: true };
}

/** Las ofertas que se pueden ofrecer ahora, ordenadas por marca, modelo, versión y kilómetros. */
export function ofertasActivas(guardadas: OfertaRentingGuardada[]): OfertaRentingGuardada[] {
  return guardadas
    .filter((g) => g.estado === 'activo')
    .sort(
      (a, b) =>
        a.marca.localeCompare(b.marca) ||
        a.modelo.localeCompare(b.modelo) ||
        a.version.localeCompare(b.version) ||
        (a.km ?? 0) - (b.km ?? 0)
    );
}
