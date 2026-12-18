import { pasaAVenta, AsignacionPoliza } from "../lib/insurance";
import { segurosApi } from "./segurosApi";

export const EVENTO_AVISO_POLIZA = "poliza-aviso";

// Tras guardar un coche: si acaba de pasar a venta y tiene una póliza asignada,
// lanza un evento para que el aviso global proponga quitarla. Nunca bloquea el guardado.
export async function comprobarPolizaTrasCambio(antes: any, despues: any, vehiculoId?: string): Promise<void> {
  if (!vehiculoId || !antes || !despues || !pasaAVenta(antes, despues)) return;
  try {
    const asignaciones = await segurosApi.asignacionesDeVehiculo(vehiculoId);
    const vigente = asignaciones.find(a => !a.hasta);
    if (!vigente) return;
    window.dispatchEvent(new CustomEvent<AsignacionPoliza>(EVENTO_AVISO_POLIZA, { detail: vigente }));
  } catch {
    // Sin permiso de ver seguros o error de red: el guardado del coche ya se hizo, no avisamos.
  }
}
