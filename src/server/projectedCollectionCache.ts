import { withTimeout } from './firestoreStore.js';

export interface ProjectedCollectionCacheOptions {
  /** Fresh TTL for cached collection docs (default 60_000 ms). */
  ttlMs?: number;
  /** Maximum age of a non-invalidated stale snapshot allowed on transient timeout/error (default 5 min). */
  staleMaxAgeMs?: number;
  /** Hard deadline per Firestore collection fetch to avoid Firebase Hosting's 60s 504 (default 25_000 ms). */
  fetchTimeoutMs?: number;
  /** Clock provider for deterministic testing. */
  now?: () => number;
}

interface CacheEntry<T> {
  docs: T[];
  expiresAt: number;
  fetchedAt: number;
  invalidated: boolean;
}

interface InFlightEntry<T> {
  promise: Promise<T[]>;
  startedAt: number;
}

/**
 * In-memory per-collection projection cache with:
 * - Hard timeout on every in-flight fetch (prevents permanent in-flight deadlocks / 60s 504 cascades).
 * - Automatic eviction of aged in-flight promises.
 * - Never caches empty results on error/timeout.
 * - Stale-while-error fallback (only for non-invalidated snapshots within staleMaxAgeMs when !forceFresh).
 */
export function createProjectedCollectionCache<T = any>(options: ProjectedCollectionCacheOptions = {}) {
  const ttlMs = options.ttlMs ?? 60_000;
  const staleMaxAgeMs = options.staleMaxAgeMs ?? 5 * 60_000;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? 25_000;
  const nowFn = options.now ?? (() => Date.now());

  const caches = new Map<string, CacheEntry<T>>();
  const inFlights = new Map<string, InFlightEntry<T>>();

  function invalidate(collectionName: string) {
    const existing = caches.get(collectionName);
    if (existing) {
      existing.expiresAt = 0;
      existing.invalidated = true;
    }
  }

  /**
   * Soft invalidation for background cron/bulk syncs (ALD/Renting): expires the TTL so the next
   * request refreshes from Firestore, while keeping the last known snapshot available as
   * stale-while-error fallback if Firestore spikes or times out (avoids post-cron 504s).
   */
  function markStale(collectionName: string) {
    const existing = caches.get(collectionName);
    if (existing) {
      existing.expiresAt = 0;
    }
  }

  function clearAll() {
    caches.clear();
    inFlights.clear();
  }

  async function get(
    collectionName: string,
    fetcher: () => Promise<T[]>,
    opts: { forceFresh?: boolean; bypassCache?: boolean } = {}
  ): Promise<T[]> {
    const forceFresh = Boolean(opts.forceFresh);
    const bypassCache = Boolean(opts.bypassCache);
    const cacheAllowed = !bypassCache && !forceFresh;
    const now = nowFn();

    if (cacheAllowed) {
      const cached = caches.get(collectionName);
      if (cached && !cached.invalidated && cached.expiresAt > now) {
        return cached.docs;
      }

      const existingInFlight = inFlights.get(collectionName);
      if (existingInFlight) {
        if (now - existingInFlight.startedAt < fetchTimeoutMs) {
          return existingInFlight.promise;
        }
        // Defensa en profundidad: si una promesa en vuelo superó su deadline, descartarla para evitar deadlock.
        console.warn(
          `[ProjectedCache] Evicting stale in-flight fetch for "${collectionName}" (age ${now - existingInFlight.startedAt} ms)`
        );
        inFlights.delete(collectionName);
      }
    }

    const startedAt = nowFn();
    const entryPromise = (async (): Promise<T[]> => {
      try {
        const docs = await withTimeout(
          fetcher(),
          fetchTimeoutMs,
          `projectedCollection(${collectionName})`
        );
        if (!bypassCache) {
          const completedAt = nowFn();
          caches.set(collectionName, {
            docs,
            expiresAt: completedAt + ttlMs,
            fetchedAt: completedAt,
            invalidated: false,
          });
        }
        return docs;
      } catch (err: any) {
        const fallback = caches.get(collectionName);
        if (
          !bypassCache &&
          !forceFresh &&
          fallback &&
          !fallback.invalidated &&
          nowFn() - fallback.fetchedAt <= staleMaxAgeMs
        ) {
          console.warn(
            `[ProjectedCache] Serving stale snapshot for "${collectionName}" after fetch failure (${err?.code || err?.message || err})`
          );
          return fallback.docs;
        }
        throw err;
      }
    })();

    const inFlightEntry: InFlightEntry<T> = { promise: entryPromise, startedAt };
    if (cacheAllowed) {
      inFlights.set(collectionName, inFlightEntry);
    }

    try {
      return await entryPromise;
    } finally {
      if (inFlights.get(collectionName) === inFlightEntry) {
        inFlights.delete(collectionName);
      }
    }
  }

  return {
    get,
    invalidate,
    markStale,
    clearAll,
  };
}
