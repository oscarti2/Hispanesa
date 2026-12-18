import { Appraisal } from "../types";
import { auth } from "../lib/firebase";
import type {
  AppraisalsCounts,
  AppraisalsFilterOptions,
  AppraisalsPageQuery,
  AppraisalsPageResponse,
} from "../server/appraisalsRepository";

export type {
  AppraisalsCounts,
  AppraisalsFilterOptions,
  AppraisalsPageQuery,
  AppraisalsPageResponse,
};

function buildPageSearchParams(
  params: AppraisalsPageQuery & { fresh?: boolean }
): URLSearchParams {
  const qs = new URLSearchParams();
  if (params.tab) qs.set("tab", params.tab);
  if (params.page !== undefined) qs.set("page", String(params.page));
  if (params.pageSize !== undefined) qs.set("pageSize", String(params.pageSize));
  if (params.incluirAyvens) qs.set("incluirAyvens", "1");
  if (params.plate) qs.set("plate", params.plate);
  if (params.vin) qs.set("vin", params.vin);
  if (params.search) qs.set("search", params.search);
  if (params.brand) qs.set("brand", params.brand);
  if (params.model) qs.set("model", params.model);
  if (params.brands && params.brands.length > 0) qs.set("brands", JSON.stringify(params.brands));
  if (params.excludeBrand) qs.set("excludeBrand", "1");
  if (params.models && params.models.length > 0) qs.set("models", JSON.stringify(params.models));
  if (params.excludeModel) qs.set("excludeModel", "1");
  if (params.versions && params.versions.length > 0) qs.set("versions", JSON.stringify(params.versions));
  if (params.excludeVersion) qs.set("excludeVersion", "1");
  if (params.colors && params.colors.length > 0) qs.set("colors", JSON.stringify(params.colors));
  if (params.excludeColor) qs.set("excludeColor", "1");
  if (params.kmMin !== undefined && Number.isFinite(params.kmMin)) qs.set("kmMin", String(params.kmMin));
  if (params.kmMax !== undefined && Number.isFinite(params.kmMax)) qs.set("kmMax", String(params.kmMax));
  if (params.priceMin !== undefined && Number.isFinite(params.priceMin)) qs.set("priceMin", String(params.priceMin));
  if (params.priceMax !== undefined && Number.isFinite(params.priceMax)) qs.set("priceMax", String(params.priceMax));
  if (params.yearMin !== undefined && Number.isFinite(params.yearMin)) qs.set("yearMin", String(params.yearMin));
  if (params.yearMax !== undefined && Number.isFinite(params.yearMax)) qs.set("yearMax", String(params.yearMax));
  if (params.sociedades && params.sociedades.length > 0) qs.set("sociedades", JSON.stringify(params.sociedades));
  if (params.excludeSociedad) qs.set("excludeSociedad", "1");
  if (params.concesionarios && params.concesionarios.length > 0) qs.set("concesionarios", JSON.stringify(params.concesionarios));
  if (params.excludeConcesionario) qs.set("excludeConcesionario", "1");
  if (params.portalStatuses && params.portalStatuses.length > 0) qs.set("portalStatuses", JSON.stringify(params.portalStatuses));
  if (params.excludePortalStatus) qs.set("excludePortalStatus", "1");
  if (params.estadosCoche && params.estadosCoche.length > 0) qs.set("estadosCoche", JSON.stringify(params.estadosCoche));
  if (params.excludeEstadoCoche) qs.set("excludeEstadoCoche", "1");
  if (params.estadosVenta && params.estadosVenta.length > 0) qs.set("estadosVenta", JSON.stringify(params.estadosVenta));
  if (params.excludeEstadoVenta) qs.set("excludeEstadoVenta", "1");
  if (params.vendedores && params.vendedores.length > 0) qs.set("vendedores", JSON.stringify(params.vendedores));
  if (params.excludeVendedor) qs.set("excludeVendedor", "1");
  if (params.appraisers && params.appraisers.length > 0) qs.set("appraisers", JSON.stringify(params.appraisers));
  if (params.excludeAppraiser) qs.set("excludeAppraiser", "1");
  if (params.statuses && params.statuses.length > 0) qs.set("statuses", JSON.stringify(params.statuses));
  if (params.excludeStatus) qs.set("excludeStatus", "1");
  if (params.filterYear) qs.set("filterYear", params.filterYear);
  if (params.filterMonth) qs.set("filterMonth", params.filterMonth);
  if (params.fresh) qs.set("fresh", "1");
  return qs;
}

const DEFAULT_API_READ_TIMEOUT_MS = 25_000;
const FULL_LIST_API_TIMEOUT_MS = 35_000;

async function fetchWithClientTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  label: string
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err: any) {
    if (timedOut || err?.name === "AbortError") {
      throw new Error(`Timeout (${Math.round(timeoutMs / 1000)}s) en ${label}`);
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Pide al servidor el listado completo de appraisals visible para el usuario conectado
// (usado por Informes, exportación a Excel y compatibilidad con consumidores existentes).
export async function fetchAppraisalsFromApi(timeoutMs = FULL_LIST_API_TIMEOUT_MS): Promise<Appraisal[]> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const response = await fetchWithClientTimeout(
    "/api/appraisals",
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
    timeoutMs,
    "GET /api/appraisals"
  );
  if (!response.ok) {
    throw new Error(`GET /api/appraisals respondió ${response.status}`);
  }

  const body = await response.json();
  if (!Array.isArray(body?.appraisals)) {
    throw new Error("Respuesta de /api/appraisals sin listado");
  }
  return body.appraisals as Appraisal[];
}

// Carga paginada real: trae solo los N registros de la página solicitada + contadores y opciones de filtro.
export async function fetchAppraisalsPageFromApi(
  params: AppraisalsPageQuery & { fresh?: boolean } = {},
  timeoutMs = DEFAULT_API_READ_TIMEOUT_MS
): Promise<AppraisalsPageResponse<Appraisal>> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const qs = buildPageSearchParams({ page: 1, pageSize: 10, ...params });
  const response = await fetchWithClientTimeout(
    `/api/appraisals?${qs.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
    timeoutMs,
    "GET /api/appraisals?page"
  );
  if (!response.ok) {
    throw new Error(`GET /api/appraisals?page respondió ${response.status}`);
  }

  const body = await response.json();
  if (!Array.isArray(body?.appraisals) || !body?.counts) {
    throw new Error("Respuesta paginada de /api/appraisals inválida");
  }
  return body as AppraisalsPageResponse<Appraisal>;
}

// Contadores y opciones de filtro ligeros (sin descargar los registros).
export async function fetchAppraisalsCountsFromApi(
  params: AppraisalsPageQuery & { fresh?: boolean } = {},
  timeoutMs = DEFAULT_API_READ_TIMEOUT_MS
): Promise<{ counts: AppraisalsCounts; filterOptions: AppraisalsFilterOptions }> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const qs = buildPageSearchParams(params);
  const response = await fetchWithClientTimeout(
    `/api/appraisals/counts?${qs.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
    timeoutMs,
    "GET /api/appraisals/counts"
  );
  if (!response.ok) {
    throw new Error(`GET /api/appraisals/counts respondió ${response.status}`);
  }

  const body = await response.json();
  if (!body?.counts) {
    throw new Error("Respuesta de /api/appraisals/counts inválida");
  }
  return body as { counts: AppraisalsCounts; filterOptions: AppraisalsFilterOptions };
}

// Carga el documento completo de una tasación o vehículo al abrir su ficha de detalle.
export async function fetchAppraisalByIdFromApi(
  id: string,
  entity?: 'tasacion' | 'vehiculo',
  timeoutMs = DEFAULT_API_READ_TIMEOUT_MS
): Promise<Appraisal> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const qs = entity ? `?entity=${encodeURIComponent(entity)}` : "";
  const response = await fetchWithClientTimeout(
    `/api/appraisals/${encodeURIComponent(id)}${qs}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
    timeoutMs,
    `GET /api/appraisals/${id}`
  );
  if (!response.ok) {
    throw new Error(`GET /api/appraisals/${id} respondió ${response.status}`);
  }

  const body = await response.json();
  if (!body?.appraisal) {
    throw new Error("Respuesta de /api/appraisals/:id sin registro");
  }
  return body.appraisal as Appraisal;
}

export interface DuplicateCheckResponse {
  duplicate: boolean;
  duplicateId: string | null;
  collection?: 'appraisals' | 'vehicles';
  canOverwrite?: boolean;
  match: Appraisal | null;
}

// Comprueba duplicados/historial previo vía servidor para evitar lecturas globales
// de Firestore denegadas por reglas a roles como 'vendedor'.
export async function checkAppraisalDuplicateFromApi(params: {
  plate?: string;
  vin?: string;
  excludeId?: string;
  entity?: 'tasacion' | 'vehiculo' | 'all';
}): Promise<DuplicateCheckResponse> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const qs = new URLSearchParams();
  if (params.plate) qs.set("plate", params.plate);
  if (params.vin) qs.set("vin", params.vin);
  if (params.excludeId) qs.set("excludeId", params.excludeId);
  if (params.entity) qs.set("entity", params.entity);

  const token = await user.getIdToken();
  const response = await fetch(`/api/appraisals/check-duplicate?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`GET /api/appraisals/check-duplicate respondió ${response.status}`);
  }

  return (await response.json()) as DuplicateCheckResponse;
}

export interface ConvertToVehicleResponse {
  ok: boolean;
  id: string;
  vehicle: Appraisal;
  appraisal: Appraisal;
}

// Convierte una tasación (`appraisals/{id}`) en un vehículo en Stock/Compras (`vehicles/{id}`)
// de forma atómica manteniendo el mismo ID y conservando la tasación histórica enlazada.
export async function convertAppraisalToVehicleApi(
  appraisalId: string,
  payload: Record<string, unknown> = {}
): Promise<ConvertToVehicleResponse> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const response = await fetch(
    `/api/appraisals/${encodeURIComponent(appraisalId)}/convert-to-vehicle`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );
  if (!response.ok) {
    const errBody = await response.json().catch(() => ({} as { error?: string }));
    throw new Error(
      errBody?.error || `POST /api/appraisals/${appraisalId}/convert-to-vehicle respondió ${response.status}`
    );
  }
  return (await response.json()) as ConvertToVehicleResponse;
}

export interface StockCommercialUpdateResponse {
  ok: boolean;
  id: string;
  updatedFields: string[];
  appraisal?: Appraisal;
}

// Actualiza campos comerciales (reserva y registro de venta) en vehículos de Stock a través
// del servidor para que roles como 'vendedor' no fallen por firestore.rules cuando no son
// propietarios del documento.
export async function updateStockCommercialFromApi(
  appraisalId: string,
  payload: Record<string, unknown>
): Promise<StockCommercialUpdateResponse> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay usuario autenticado");

  const token = await user.getIdToken();
  const response = await fetch(
    `/api/appraisals/${encodeURIComponent(appraisalId)}/stock-commercial`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({} as { error?: string }));
    throw new Error(
      errBody?.error || `PATCH /api/appraisals/${appraisalId}/stock-commercial respondió ${response.status}`
    );
  }

  return (await response.json()) as StockCommercialUpdateResponse;
}

