import { auth, db } from '../lib/firebase';
import { OfertaRentingGuardada } from '../lib/rentingOfertas';
import { collection, getDocs, getDoc, doc } from 'firebase/firestore';

export interface EstadoCargaRenting {
  actualizado?: string;
  fichero?: string;
  aplicada?: boolean;
  motivo?: string;
  total?: number;
  nuevos?: number;
  actualizados?: number;
  reactivados?: number;
  retirados?: number;
  sin_cambios?: number;
}

export interface RespuestaOfertasRenting {
  ofertas: OfertaRentingGuardada[];
  retiradas: number;
  estado: EstadoCargaRenting | null;
}

async function llamar<T>(method: string, url: string, body?: unknown, fallbackFn?: () => Promise<T>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('No hay usuario autenticado');
  const token = await user.getIdToken();
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403 || response.status === 400 || response.status === 404) {
        throw new Error(data?.error || data?.message || `Error ${response.status}`);
      }
      if (fallbackFn && response.status >= 500) {
        console.warn(`[RentingApi] Server HTTP ${response.status} on ${url}, falling back to Client SDK...`);
        return await fallbackFn();
      }
      throw new Error(data?.error || data?.message || `Error ${response.status}`);
    }
    return data as T;
  } catch (err: any) {
    if (err && (err.message?.includes('401') || err.message?.includes('403') || err.message?.includes('400') || err.message?.includes('404'))) {
      throw err;
    }
    if (fallbackFn) {
      console.warn(`[RentingApi] Network/Server error on ${url}, falling back to Client SDK:`, err?.message || err);
      return await fallbackFn();
    }
    throw err;
  }
}

async function fallbackRentingListar(): Promise<RespuestaOfertasRenting> {
  const [snapOfertas, snapEstado] = await Promise.all([
    getDocs(collection(db, 'renting_ofertas')),
    getDoc(doc(db, 'settings', 'renting_ofertas_estado'))
  ]);
  const todas: OfertaRentingGuardada[] = snapOfertas.docs.map(d => ({ id: d.id, ...d.data() } as any));
  const activas = todas.filter(o => o.estado === 'activo').sort((a, b) => (a.marca || '').localeCompare(b.marca || ''));
  const retiradas = todas.filter(o => o.estado === 'retirado').length;
  const estado = snapEstado.exists() ? (snapEstado.data() as EstadoCargaRenting) : null;
  return { ofertas: activas, retiradas, estado };
}

const leerBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = String(reader.result || '');
      resolve(r.includes('base64,') ? r.split('base64,')[1] : r);
    };
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
    reader.readAsDataURL(file);
  });

const exigirExito = (data: { success?: boolean; message?: string; error?: string }) => {
  if (!data.success) throw new Error(data.error || data.message || 'No se pudo completar la carga de Renting.');
  return data;
};

export const rentingApi = {
  listar: () => llamar<RespuestaOfertasRenting>('GET', '/api/renting/ofertas', undefined, fallbackRentingListar),
  sincronizar: async () => exigirExito(await llamar<{ success?: boolean; message?: string; error?: string; last_sync?: string }>('POST', '/api/renting/sync', {})),
  subirFichero: async (file: File) =>
    exigirExito(await llamar<{ success?: boolean; message?: string; error?: string; last_sync?: string }>('POST', '/api/renting/upload-csv', { fileBase64: await leerBase64(file), filename: file.name })),
};
