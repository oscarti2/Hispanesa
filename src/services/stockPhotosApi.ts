import { auth, db } from "../lib/firebase";
import { collection, doc, getDocs, setDoc } from "firebase/firestore";
import {
  type MaquetacionExecution,
  type MaquetacionStats,
  calculateMaquetacionStats,
  buildExecutionFromAppraisal,
} from "../lib/maquetacionStats";

export interface StockPhotoItem {
  fileName: string;
  path: string;
  url: string;
  index: number;
  tag?: string;
  isFrontPlate?: boolean;
  isRearPlate?: boolean;
  isOdometer?: boolean;
  includeInMaquetacion?: boolean;
  applyAi?: boolean;
}

export interface StockPhotoPack {
  id: string;
  dirPath: string;
  marca: string;
  modelo: string;
  anio: string;
  version: string;
  color: string;
  photoCount: number;
  samplePhotoUrl: string;
}

export interface StockPhotosCatalog {
  packs: StockPhotoPack[];
  marcas: string[];
  totalPhotos: number;
  totalPacks: number;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

export function isOdometerPhoto(fileName: string, tag?: string): boolean {
  const text = `${fileName || ''} ${tag || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    /cuentakilometro|cuenta.?kilometro|odomet|cuadro|instrument|cluster|speedomet|velocimet|tacometro|km_cerca|cuentakm|odometro|cuenta.?km|cuadro.?mandos/i.test(
      text
    ) ||
    text.includes('cuentakilometros') ||
    text.includes('cuentakilometro') ||
    text.includes('odometer')
  );
}

export async function saveStockPackOrder(
  dirPath: string,
  orderedFileNames: string[]
): Promise<{ success: boolean; dirPath: string; photos?: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/save-pack-order', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ dirPath, orderedFileNames }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al guardar orden de fotos de stock`);
  }
  return response.json();
}

export async function fetchStockPhotosCatalog(forceRefresh = false): Promise<StockPhotosCatalog> {
  const headers = await getAuthHeader();
  const url = `/api/stock-photos/catalog${forceRefresh ? '?refresh=true' : ''}`;
  const response = await fetch(url, { headers });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al cargar catálogo de fotos de stock`);
  }
  const data = await response.json();
  return data.catalog;
}

export async function fetchStockPackPhotos(
  dirPath: string,
  excludeOdometer = true
): Promise<StockPhotoItem[]> {
  const headers = await getAuthHeader();
  const url = `/api/stock-photos/photos?dirPath=${encodeURIComponent(dirPath)}&excludeOdometer=${excludeOdometer ? 'true' : 'false'}`;
  const response = await fetch(url, { headers });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al cargar fotos del lote`);
  }
  const data = await response.json();
  return data.photos;
}

export interface StockPackMatchEvaluation {
  isExactMatch: boolean;
  brandMatch: boolean;
  modelMatch: boolean;
  yearMatch: boolean;
  versionMatch: boolean;
  colorMatch: boolean;
  missingReasons: string[];
}

export interface StockPackSuggestionResponse {
  bestMatch: StockPhotoPack | null;
  suggestions: StockPhotoPack[];
  isExactMatch: boolean;
  matchEvaluation?: StockPackMatchEvaluation | null;
}

export async function suggestStockPack(vehicle: {
  brand?: string;
  model?: string;
  year?: string | number;
  reg_date?: string;
  trim_level?: string;
  color?: string;
}): Promise<StockPackSuggestionResponse> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/suggest', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(vehicle),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al sugerir lote`);
  }
  const data = await response.json();
  return {
    bestMatch: data.bestMatch || null,
    suggestions: data.suggestions || [],
    isExactMatch: Boolean(data.isExactMatch),
    matchEvaluation: data.matchEvaluation || null,
  };
}

export async function uploadStockPhotosPack(data: {
  marca: string;
  modelo: string;
  anio?: string;
  version: string;
  color: string;
  files: Array<{ fileName: string; base64: string; contentType?: string; tag?: string }>;
}): Promise<{ dirPath: string; uploadedCount: number; files: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/upload', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al subir fotos de stock`);
  }
  return response.json();
}

// Añadir fotos a un lote que ya existe
export async function addStockPackPhotos(
  dirPath: string,
  files: Array<{ base64: string; contentType?: string; fileName?: string; tag?: string }>
): Promise<{ dirPath: string; addedCount: number; added: string[]; photos: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/add-photos', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dirPath, files }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al añadir fotos al lote`);
  }
  return response.json();
}

// La foto que se quiere borrar la usan coches: hay que confirmarlo expresamente
export class FotoEnUsoError extends Error {
  usedBy: Array<{ id: string; plate: string }>;
  count: number;
  constructor(message: string, usedBy: Array<{ id: string; plate: string }>, count: number) {
    super(message);
    this.name = 'FotoEnUsoError';
    this.usedBy = usedBy;
    this.count = count;
  }
}

// Quitar una foto de un lote. Sin force, el servidor avisa si algún coche la usa.
export async function deleteStockPackPhoto(
  dirPath: string,
  fileName: string,
  force = false
): Promise<{ dirPath: string; photos: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/delete-photo', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dirPath, fileName, force }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    if (response.status === 409 && err.code === 'FOTO_EN_USO') {
      throw new FotoEnUsoError(err.error, err.usedBy || [], err.count || 0);
    }
    throw new Error(err.error || `Error ${response.status} al borrar la foto del lote`);
  }
  return response.json();
}

export async function updateStockPackMetadata(params: {
  dirPath: string;
  marca: string;
  modelo: string;
  anio?: string;
  version: string;
  color: string;
}): Promise<{ oldDirPath: string; dirPath: string; movedCount: number; pack: StockPhotoPack; photos: StockPhotoItem[]; syncWarning?: string }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/update-pack', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al editar el lote de fotos de stock`);
  }
  return response.json();
}

export async function duplicateStockPack(params: {
  sourceDirPath: string;
  marca: string;
  modelo: string;
  anio?: string;
  version: string;
  color: string;
}): Promise<{ sourceDirPath: string; dirPath: string; copiedCount: number; pack: StockPhotoPack; photos: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/duplicate-pack', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al duplicar el lote de fotos de stock`);
  }
  return response.json();
}

export async function editStockPackPhoto(params: {
  dirPath: string;
  fileName: string;
  base64?: string;
  contentType?: string;
  newTag?: string;
}): Promise<{ dirPath: string; fileName: string; photos: StockPhotoItem[] }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/edit-photo', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al editar la foto del lote`);
  }
  return response.json();
}

export class LoteEnUsoError extends Error {
  usedBy: Array<{ id: string; plate: string }>;
  count: number;
  constructor(message: string, usedBy: Array<{ id: string; plate: string }>, count: number) {
    super(message);
    this.name = 'LoteEnUsoError';
    this.usedBy = usedBy;
    this.count = count;
  }
}

export async function deleteStockPack(
  dirPath: string,
  force = false
): Promise<{ success: boolean; dirPath: string; deletedCount: number }> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/delete-pack', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ dirPath, force }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    if (response.status === 409 && err.code === 'LOTE_EN_USO') {
      throw new LoteEnUsoError(err.error, err.usedBy || [], err.count || 0);
    }
    throw new Error(err.error || `Error ${response.status} al eliminar el lote de fotos de stock`);
  }
  return response.json();
}

export interface ReplacePlateResponse {
  success: boolean;
  url: string;
  plateText?: string;
  isDealerPlate?: boolean;
  isFront?: boolean;
  omitted?: boolean;
  action?: string;
  reason?: string;
  plateVerified?: boolean;
  attempts?: number;
  error?: string | null;
  processedWithAi?: boolean;
  simulated?: boolean;
  fallback?: boolean;
}

export async function replaceStockPhotoPlate(params: {
  imageUrl?: string;
  imageBase64?: string;
  brand: string;
  plate: string;
  photoTag?: string;
}): Promise<ReplacePlateResponse> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/replace-plate', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al reemplazar matrícula con IA`);
  }
  return response.json();
}

export type { MaquetacionExecution, MaquetacionStats };

function normalizeExecutionCreatedAt(value: any): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value?.toDate === 'function') return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function normalizeExecutionDoc(id: string, d: any): MaquetacionExecution {
  const createdAt = normalizeExecutionCreatedAt(d?.created_at);
  const parsedDate = new Date(createdAt);
  const fallbackYear = Number.isNaN(parsedDate.getTime()) ? new Date().getFullYear() : parsedDate.getFullYear();
  const fallbackMonth = Number.isNaN(parsedDate.getTime()) ? new Date().getMonth() + 1 : parsedDate.getMonth() + 1;

  return {
    id,
    appraisal_id: d?.appraisal_id || '',
    plate: d?.plate || '',
    brand_model: d?.brand_model || '',
    user_id: d?.user_id || '',
    user_name: d?.user_name || '',
    execution_type: d?.execution_type || 'stock_photos',
    photos_count: Number(d?.photos_count) || 0,
    with_plate_replacement: d?.with_plate_replacement !== false,
    year: Number(d?.year) || fallbackYear,
    month: Number(d?.month) || fallbackMonth,
    created_at: createdAt,
  };
}

async function fetchMaquetacionStatsFromClientSdk(
  year: number | 'all',
  month: number | 'all'
): Promise<MaquetacionStats> {
  const executionsSnap = await getDocs(collection(db, 'maquetacion_executions'));
  const executionsList: MaquetacionExecution[] = executionsSnap.docs.map((docSnap) =>
    normalizeExecutionDoc(docSnap.id, docSnap.data())
  );

  if (executionsList.length === 0) {
    const vehiclesSnap = await getDocs(collection(db, 'vehicles')).catch(() => ({ docs: [] as any[] }));
    const sourceSnap = vehiclesSnap.docs.length > 0
      ? vehiclesSnap
      : await getDocs(collection(db, 'appraisals'));
    const toBackfill: MaquetacionExecution[] = [];
    for (const aDoc of sourceSnap.docs) {
      const aData = aDoc.data();
      if (Array.isArray(aData?.maquetadas) && aData.maquetadas.length > 0) {
        const exec = buildExecutionFromAppraisal(aDoc.id, aData);
        executionsList.push(exec);
        toBackfill.push(exec);
      }
    }

    const BATCH_SIZE = 10;
    for (let i = 0; i < toBackfill.length; i += BATCH_SIZE) {
      const batch = toBackfill.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map((exec) => setDoc(doc(db, 'maquetacion_executions', exec.id), exec, { merge: true }))
      );
    }
  }

  return calculateMaquetacionStats(executionsList, year, month);
}

export async function fetchMaquetacionStats(
  year: number | 'all' = 'all',
  month: number | 'all' = 'all'
): Promise<MaquetacionStats> {
  const headers = await getAuthHeader();
  const queryParams = new URLSearchParams();
  if (year !== 'all') queryParams.set('year', String(year));
  if (month !== 'all') queryParams.set('month', String(month));
  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';

  let apiErrorMessage: string | null = null;
  let serverStats: MaquetacionStats | null = null;

  try {
    const response = await fetch(`/api/stock-photos/maquetacion-stats${queryString}`, { headers });
    if (response.ok) {
      const data = await response.json();
      if (data?.stats) {
        serverStats = data.stats as MaquetacionStats;
        if (serverStats.totalExecutions > 0) {
          return serverStats;
        }
      }
    } else {
      const err = await response.json().catch(() => ({}));
      apiErrorMessage = err.error || `Error ${response.status} al cargar estadísticas de maquetación`;
    }
  } catch (err: any) {
    apiErrorMessage = err?.message || 'Error de red al cargar estadísticas de maquetación';
  }

  try {
    const clientStats = await fetchMaquetacionStatsFromClientSdk(year, month);
    return clientStats;
  } catch (fbErr: any) {
    if (serverStats) {
      return serverStats;
    }
    throw new Error(apiErrorMessage || fbErr?.message || 'Error al cargar estadísticas de maquetación');
  }
}

export async function recordStockPhotosExecution(data: {
  appraisal_id?: string;
  plate?: string;
  brand_model?: string;
  execution_type?: 'stock_photos' | 'single_photo' | 'plate_replacement' | 'manual';
  photos_count: number;
  with_plate_replacement?: boolean;
  user_id?: string;
  user_name?: string;
}): Promise<{ success: boolean; id: string }> {
  const headers = await getAuthHeader();
  let apiErrorMessage: string | null = null;

  try {
    const response = await fetch('/api/stock-photos/record-execution', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    if (response.ok) {
      return response.json();
    }
    const err = await response.json().catch(() => ({}));
    apiErrorMessage = err.error || `Error ${response.status} al registrar ejecución de maquetación`;
  } catch (err: any) {
    apiErrorMessage = err?.message || 'Error de red al registrar ejecución de maquetación';
  }

  try {
    const now = new Date();
    const docId = `exec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const executionRecord: MaquetacionExecution = {
      id: docId,
      appraisal_id: data.appraisal_id || '',
      plate: data.plate || '',
      brand_model: data.brand_model || '',
      user_id: data.user_id || auth.currentUser?.uid || 'unknown',
      user_name: data.user_name || auth.currentUser?.email || 'Usuario',
      execution_type: data.execution_type || 'stock_photos',
      photos_count: Number(data.photos_count) || 0,
      with_plate_replacement: data.with_plate_replacement !== false,
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      created_at: now.toISOString(),
    };
    await setDoc(doc(db, 'maquetacion_executions', docId), executionRecord);
    return { success: true, id: docId };
  } catch (fbErr: any) {
    throw new Error(apiErrorMessage || fbErr?.message || 'Error al registrar ejecución de maquetación');
  }
}

export type AiStudioStyle = 'toyota_ocasion' | 'lexus_select' | 'neutro';

export interface AiVehicleVisualSpec {
  faceliftName: string;
  officialColorName: string;
  exteriorCues: string;
  wheelCues: string;
  rearCues: string;
  interiorCues: string;
  avoidCues: string;
  searchAliasEn: string;
}

export interface AiReferencePhotoCandidate {
  id: string;
  sourceUrl: string;
  sourceDomain: string;
  dataUrl: string;
  contentType: string;
  suggestedAngle: string;
  description: string;
  matchesVehicle: boolean;
  matchScore?: number;
  colorMatches?: boolean;
  matchesModelAndYear?: number;
  matchesColor?: number;
  matchesVersion?: number;
  matchesNotes?: number;
  angleMatchScore?: number;
  maquetacionQuality?: number;
}

export interface AiFidelityAudit {
  fidelidadPorcentaje: number;
  aprobado: boolean;
  observaciones: string;
}

export interface GenerateAiStockPhotoParams {
  mode: 'new_vehicle' | 'repaint_pack';
  marca: string;
  modelo: string;
  anio?: string;
  version?: string;
  color: string;
  angleTag: string;
  transmision?: string;
  notasAdicionales?: string;
  studioStyle?: AiStudioStyle;
  plateText?: string;
  sourcePhotoPath?: string;
  templatePhotoPath?: string;
  headerTemplatePhotoPath?: string;
  flipTemplateFloor?: boolean;
  vehicleSpec?: AiVehicleVisualSpec | null;
  referenceImages?: Array<{ base64: string; contentType?: string; role?: 'angle_ref' | 'anchor_front' | 'color_ref' }>;
  preserveInteriorWithoutAi?: boolean;
  regenerationFeedback?: string;
  previousGeneratedBase64?: string;
}

export interface GenerateAiStockPhotoResponse {
  success: boolean;
  base64: string;
  contentType: string;
  tag: string;
  modelUsed: string;
  copiedWithoutAi: boolean;
  audit?: AiFidelityAudit | null;
  elapsedMs: number;
  deterministicHeaderApplied?: boolean;
}

export async function searchAiReferencePhotos(params: {
  marca: string;
  modelo: string;
  anio?: string;
  version?: string;
  color?: string;
  transmision?: string;
  notasAdicionales?: string;
  maxResults?: number;
  targetAngle?: string;
  excludeUrls?: string[];
  vehicleSpec?: AiVehicleVisualSpec | null;
  colorFocus?: boolean;
}): Promise<{
  candidates: AiReferencePhotoCandidate[];
  searchedSources: string[];
  vehicleSpec?: AiVehicleVisualSpec | null;
}> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/ai/search-references', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al buscar fotos de referencia`);
  }
  const data = await response.json();
  return {
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
    searchedSources: Array.isArray(data.searchedSources) ? data.searchedSources : [],
    vehicleSpec: data.vehicleSpec || null,
  };
}

export async function generateAiStockPackPhoto(
  params: GenerateAiStockPhotoParams
): Promise<GenerateAiStockPhotoResponse> {
  const headers = await getAuthHeader();
  const response = await fetch('/api/stock-photos/ai/generate-photo', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Error ${response.status} al generar foto con IA`);
  }
  return response.json();
}

