import React, { ComponentType, lazy } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'bafer_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

export function isDynamicImportChunkError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk') ||
    msg.includes('Unable to preload CSS')
  );
}

/**
 * Wraps React.lazy with automatic retry + single safe page reload when a new deploy
 * invalidates previously cached chunk filenames.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      if (!isDynamicImportChunkError(firstErr)) {
        throw firstErr;
      }

      // Retry once after a short delay (handles transient network hiccups)
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await importer();
      } catch (secondErr) {
        if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
          try {
            const now = Date.now();
            const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || '0');
            if (!lastReload || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
              sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
              window.location.reload();
              // Keep Suspense pending while browser reloads so ErrorBoundary doesn't flash
              return await new Promise<{ default: T }>(() => {});
            }
          } catch {
            // sessionStorage may be blocked in private browsing
          }
        }
        throw secondErr;
      }
    }
  });
}
