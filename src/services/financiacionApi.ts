import { auth, db } from "../lib/firebase";
import { PolizaFinanciacion, FinanciacionInput } from "../lib/financiacion";
import { adaptarDbCliente } from "../server/clientDbAdapter";
import * as financiacionService from "../server/financiacionService";

export interface CocheFinanciable extends FinanciacionInput {
  vehiculo_id: string;
  matricula: string;
  bastidor: string;
  modelo: string;
  car_type: string;
  poliza_activa: { id: string; numero: number; nombre_poliza: string } | null;
}

async function llamar<T>(method: string, url: string, body?: any, fallbackFn?: (clientDb: any, uid: string) => Promise<T>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");
  const token = await user.getIdToken();
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403 || response.status === 400 || response.status === 404 || response.status === 409) {
        throw new Error(data?.error || `Error ${response.status}`);
      }
      if (fallbackFn && response.status >= 500) {
        console.warn(`[FinanciacionApi] Server HTTP ${response.status} on ${url}, falling back to Client SDK...`);
        const clientDb = adaptarDbCliente(db);
        return await fallbackFn(clientDb, user.uid);
      }
      throw new Error(data?.error || `Error ${response.status}`);
    }
    return data as T;
  } catch (err: any) {
    if (err && (err.message?.includes('401') || err.message?.includes('403') || err.message?.includes('400') || err.message?.includes('404') || err.message?.includes('409'))) {
      throw err;
    }
    if (fallbackFn) {
      console.warn(`[FinanciacionApi] Network/Server error on ${url}, falling back to Client SDK:`, err?.message || err);
      const clientDb = adaptarDbCliente(db);
      return await fallbackFn(clientDb, user.uid);
    }
    throw err;
  }
}

export const financiacionApi = {
  listarPolizas: () => llamar<PolizaFinanciacion[]>("GET", "/api/financiacion/polizas", undefined, clientDb => financiacionService.listarPolizas(clientDb)),
  cochesFinanciables: () => llamar<CocheFinanciable[]>("GET", "/api/financiacion/coches", undefined, clientDb => financiacionService.cochesFinanciables(clientDb)),
  polizasDeVehiculo: (vehiculoId: string) => llamar<PolizaFinanciacion[]>("GET", `/api/financiacion/vehiculos/${vehiculoId}/polizas`, undefined, clientDb => financiacionService.polizasDeVehiculo(clientDb, vehiculoId)),
  crear: (datos: FinanciacionInput) => llamar<PolizaFinanciacion>("POST", "/api/financiacion/polizas", datos, (clientDb, uid) => financiacionService.crearPoliza(clientDb, datos, uid)),
  editar: (id: string, datos: FinanciacionInput) => llamar<{ ok: true }>("PUT", `/api/financiacion/polizas/${id}`, datos, async (clientDb, uid) => { await financiacionService.editarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  cancelar: (id: string, datos: { fecha: string; motivo: string }) =>
    llamar<{ ok: true }>("POST", `/api/financiacion/polizas/${id}/cancelar`, datos, async (clientDb, uid) => { await financiacionService.cancelarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  traspasar: (id: string, datos: FinanciacionInput & { cierre_fecha: string }) =>
    llamar<PolizaFinanciacion>("POST", `/api/financiacion/polizas/${id}/traspasar`, datos, (clientDb, uid) => financiacionService.traspasarPoliza(clientDb, id, datos, uid)),
  eliminar: (id: string) => llamar<{ ok: true }>("DELETE", `/api/financiacion/polizas/${id}`, undefined, (clientDb, uid) => financiacionService.eliminarPoliza(clientDb, id, uid)),
};
