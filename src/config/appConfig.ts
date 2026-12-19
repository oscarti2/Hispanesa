// Centralized app configuration constants (avoids scattering hardcoded emails across UI/server)

function readEnv(key: string): string | undefined {
  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.[key]) {
    return String((import.meta as any).env[key]).trim();
  }
  if (typeof process !== 'undefined' && process.env?.[key]) {
    return String(process.env[key]).trim();
  }
  return undefined;
}

export const DEFAULT_OWNER_EMAIL =
  readEnv('VITE_OWNER_EMAIL') ||
  readEnv('OWNER_EMAIL') ||
  // Hispanesa: sin propietario fijo por correo (el Súper-Admin se asigna en la base de datos)
  '';

/** true solo si hay propietario configurado y el correo coincide (nunca con correos vacíos). */
export function esCorreoPropietario(email?: string | null): boolean {
  const owner = DEFAULT_OWNER_EMAIL.trim().toLowerCase();
  return Boolean(owner) && (email || '').trim().toLowerCase() === owner;
}

export const DEFAULT_LOCAL_ADMIN_EMAIL =
  readEnv('VITE_LOCAL_ADMIN_EMAIL') ||
  'admin@bafer.local';

export {
  resolveServerFirestoreDatabaseId,
  resolveClientFirestoreDatabaseId,
  resolveStockPhotosRootPrefix,
} from './firestoreDb';
