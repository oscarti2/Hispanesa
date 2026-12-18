/**
 * Dias de vencimiento de un coche, igual que la formula del Excel de stock:
 *   Destino SUSTITUCION          -> fecha de matriculacion + 180 dias - hoy
 *   Destino DEMO, KM0 o SPONSOR  -> fecha de matriculacion + 120 dias - hoy
 *   cualquier otro Destino       -> sin vencimiento
 * Los dias de cada regla salen del catalogo `reglas_vencimiento` (se busca por nombre,
 * sin distinguir mayusculas) y la clave es el campo Destino del coche, no el Origen.
 * Devuelve null si no hay regla para ese Destino o falta la fecha de matriculacion.
 */
export interface ReglaVencimiento {
  name?: string;
  days?: number;
}

export function calcularDiasVencimiento(
  destino: string | undefined | null,
  fechaMatricula: string | Date | undefined | null,
  reglas: ReglaVencimiento[],
  hoy: Date = new Date(),
): number | null {
  if (!destino || !fechaMatricula) return null;
  const clave = destino.trim().toLowerCase();
  const regla = reglas.find(r => r.name?.trim().toLowerCase() === clave);
  if (!regla || typeof regla.days !== 'number') return null;

  const matricula = new Date(fechaMatricula);
  if (isNaN(matricula.getTime())) return null;
  matricula.setHours(0, 0, 0, 0);
  const ahora = new Date(hoy.getTime());
  ahora.setHours(0, 0, 0, 0);

  const vencimiento = new Date(matricula.getTime() + regla.days * 24 * 3600 * 1000);
  return Math.floor((vencimiento.getTime() - ahora.getTime()) / (1000 * 3600 * 24));
}
