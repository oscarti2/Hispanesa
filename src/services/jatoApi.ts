import { auth } from '../lib/firebase';
import type {
  JatoAutoMatchInput,
  JatoAutoMatchResponse,
  JatoBodyTypeItem,
  JatoCatalog,
  JatoEngineItem,
  JatoEnrichmentData,
  JatoGearBoxItem,
  JatoMakeItem,
  JatoModelItem,
  JatoSpecsData,
  JatoVersionItem,
} from '../lib/jato';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('No hay usuario autenticado');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
}

async function jatoFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(url, {
    ...init,
    headers: {
      ...authHeaders,
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error || body?.message || `Error JATO (${res.status})`;
    const err = new Error(msg) as Error & { status?: number; configured?: boolean };
    err.status = res.status;
    if (body?.configured === false) err.configured = false;
    throw err;
  }
  return body as T;
}

export async function fetchJatoStatus(): Promise<{ configured: boolean; catalogs: JatoCatalog[] }> {
  return jatoFetch('/api/jato/status');
}

export async function fetchJatoMakes(catalog: JatoCatalog): Promise<JatoMakeItem[]> {
  const res = await jatoFetch<{ data: JatoMakeItem[] }>(`/api/jato/${catalog}/makes`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoModels(catalog: JatoCatalog, make: string): Promise<JatoModelItem[]> {
  const qs = new URLSearchParams({ make });
  const res = await jatoFetch<{ data: JatoModelItem[] }>(`/api/jato/${catalog}/models?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoYears(catalog: JatoCatalog, make: string, model: string): Promise<number[]> {
  const qs = new URLSearchParams({ make, model });
  const res = await jatoFetch<{ data: number[] }>(`/api/jato/${catalog}/years?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoEngines(
  catalog: JatoCatalog,
  make: string,
  model: string,
  year: number | string
): Promise<JatoEngineItem[]> {
  const qs = new URLSearchParams({ make, model, year: String(year) });
  const res = await jatoFetch<{ data: JatoEngineItem[] }>(`/api/jato/${catalog}/engines?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoGearBoxes(
  catalog: JatoCatalog,
  make: string,
  model: string,
  year: number | string,
  engine: string
): Promise<JatoGearBoxItem[]> {
  const qs = new URLSearchParams({ make, model, year: String(year), engine });
  const res = await jatoFetch<{ data: JatoGearBoxItem[] }>(`/api/jato/${catalog}/gear-boxes?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoBodyTypes(
  catalog: JatoCatalog,
  make: string,
  model: string,
  year: number | string,
  engine: string,
  gearBox: string
): Promise<JatoBodyTypeItem[]> {
  const qs = new URLSearchParams({ make, model, year: String(year), engine, gearBox });
  const res = await jatoFetch<{ data: JatoBodyTypeItem[] }>(`/api/jato/${catalog}/body-types?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoVersions(
  catalog: JatoCatalog,
  make: string,
  model: string,
  year: number | string,
  engine: string,
  gearBox: string,
  bodyType: string
): Promise<JatoVersionItem[]> {
  const qs = new URLSearchParams({ make, model, year: String(year), engine, gearBox, bodyType });
  const res = await jatoFetch<{ data: JatoVersionItem[] }>(`/api/jato/${catalog}/versions?${qs.toString()}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchJatoVehicleEnrichment(
  catalog: JatoCatalog,
  vehicleId: string
): Promise<{ data: JatoEnrichmentData; specs: JatoSpecsData | null }> {
  return jatoFetch(`/api/jato/${catalog}/cars/${encodeURIComponent(vehicleId)}/enrich`);
}

export async function autoMatchJatoVehicle(input: JatoAutoMatchInput): Promise<JatoAutoMatchResponse> {
  return jatoFetch('/api/jato/auto-match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}
