// Pure Firestore database ID & stock photos prefix resolution helpers (safe for both Node/CJS and browser/ESM)

export function resolveServerFirestoreDatabaseId(params: {
  envDatabaseId?: string;
  nodeEnv?: string;
  configDatabaseId?: string;
}): string {
  const explicit = (params.envDatabaseId || '').trim();
  if (explicit) return explicit;
  if (params.nodeEnv === 'production') return 'baffer-main';
  const fromConfig = (params.configDatabaseId || '').trim();
  return fromConfig || 'baffer-test';
}

export function resolveClientFirestoreDatabaseId(params: {
  runtimeDatabaseId?: string;
  viteDatabaseId?: string;
  isDevClient: boolean;
  configDatabaseId?: string;
}): string {
  const runtime = (params.runtimeDatabaseId || '').trim();
  if (runtime) return runtime;
  const explicit = (params.viteDatabaseId || '').trim();
  if (explicit) return explicit;
  if (!params.isDevClient) return 'baffer-main';
  const fromConfig = (params.configDatabaseId || '').trim();
  return fromConfig || 'baffer-test';
}

/**
 * Resolves the GCS root prefix for stock photo packs & maquetadas so that
 * test environments (`baffer-test`) never read/mutate production's `stock-photos/`.
 *
 * Precedence:
 * 1. Explicit `STOCK_PHOTOS_PREFIX` env var (stripped of leading/trailing slashes).
 * 2. In Vitest (`NODE_ENV === 'test'`), defaults to `'stock-photos'` for unit test stability unless overridden.
 * 3. If active Firestore DB is `'baffer-test'`, uses `'stock-photos-test'`.
 * 4. Otherwise uses `'stock-photos'`.
 */
export function resolveStockPhotosRootPrefix(params: {
  envPrefix?: string;
  databaseId?: string;
  nodeEnv?: string;
}): string {
  const explicit = (params.envPrefix || '').trim().replace(/^\/+|\/+$/g, '');
  if (explicit) return explicit;
  if (params.nodeEnv === 'test') return 'stock-photos';
  if (params.databaseId === 'baffer-test') return 'stock-photos-test';
  return 'stock-photos';
}
