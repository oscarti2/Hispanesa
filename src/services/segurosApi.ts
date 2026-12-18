import { auth, db } from "../lib/firebase";
import { Poliza, AsignacionPoliza, PolizaInput, MotivoBaja } from "../lib/insurance";
import { adaptarDbCliente } from "../server/clientDbAdapter";
import * as segurosService from "../server/insuranceService";

export interface CocheEnUso {
  id: string;
  matricula: string;
  marca_modelo: string;
  coche_asignado_a: string;
  ubicacion: string;
  poliza_actual: { poliza_id: string; numero_poliza: string; compania: string } | null;
}

export interface DetallePoliza {
  poliza: Poliza;
  asignaciones: AsignacionPoliza[];
  cadena: Poliza[];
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
        console.warn(`[SegurosApi] Server HTTP ${response.status} on ${url}, falling back to Client SDK...`);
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
      console.warn(`[SegurosApi] Network/Server error on ${url}, falling back to Client SDK:`, err?.message || err);
      const clientDb = adaptarDbCliente(db);
      return await fallbackFn(clientDb, user.uid);
    }
    throw err;
  }
}

export const segurosApi = {
  listarPolizas: () => llamar<Poliza[]>("GET", "/api/seguros/polizas", undefined, clientDb => segurosService.listarPolizas(clientDb)),
  detallePoliza: (id: string) => llamar<DetallePoliza>("GET", `/api/seguros/polizas/${id}`, undefined, clientDb => segurosService.detallePoliza(clientDb, id)),
  listarAsignaciones: () => llamar<AsignacionPoliza[]>("GET", "/api/seguros/asignaciones", undefined, clientDb => segurosService.listarAsignaciones(clientDb)),
  asignacionesVigentes: () => llamar<AsignacionPoliza[]>("GET", "/api/seguros/asignaciones-vigentes", undefined, clientDb => segurosService.asignacionesVigentes(clientDb)),
  asignacionesDeVehiculo: (vehiculoId: string) => llamar<AsignacionPoliza[]>("GET", `/api/seguros/vehiculos/${vehiculoId}/asignaciones`, undefined, clientDb => segurosService.asignacionesDeVehiculo(clientDb, vehiculoId)),
  cochesEnUso: () => llamar<CocheEnUso[]>("GET", "/api/seguros/coches-en-uso", undefined, clientDb => segurosService.cochesEnUso(clientDb)),
  crearPoliza: (datos: PolizaInput) => llamar<Poliza>("POST", "/api/seguros/polizas", datos, (clientDb, uid) => segurosService.crearPoliza(clientDb, datos, uid)),
  editarPoliza: (id: string, datos: PolizaInput) => llamar<{ ok: true }>("PUT", `/api/seguros/polizas/${id}`, datos, async (clientDb, uid) => { await segurosService.editarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  asignar: (id: string, datos: { vehiculo_id: string; desde: string; prima: number; observaciones?: string }) =>
    llamar<{ ok: true }>("POST", `/api/seguros/polizas/${id}/asignar`, datos, async (clientDb, uid) => { await segurosService.asignarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  desasignar: (id: string, datos: { hasta: string; motivo: MotivoBaja; observaciones?: string }) =>
    llamar<{ ok: true }>("POST", `/api/seguros/polizas/${id}/desasignar`, datos, async (clientDb, uid) => { await segurosService.desasignarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  cancelar: (id: string, datos: { fecha: string; motivo: string }) =>
    llamar<{ ok: true }>("POST", `/api/seguros/polizas/${id}/cancelar`, datos, async (clientDb, uid) => { await segurosService.cancelarPoliza(clientDb, id, datos, uid); return { ok: true }; }),
  renovar: (id: string, datos: PolizaInput & { mantener_coche: boolean }) =>
    llamar<Poliza>("POST", `/api/seguros/polizas/${id}/renovar`, datos, (clientDb, uid) => segurosService.renovarPoliza(clientDb, id, datos, uid)),
  eliminar: (id: string) => llamar<{ asignaciones: number }>("DELETE", `/api/seguros/polizas/${id}`, undefined, (clientDb, uid) => segurosService.eliminarPoliza(clientDb, id, uid)),
};
