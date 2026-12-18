// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createProjectedCollectionCache } from '../../server/projectedCollectionCache';
import { createFirestoreRestClient } from '../../server/firestoreRestAdapter';
import { createFirestoreStore, withTimeout } from '../../server/firestoreStore';

describe('Resiliencia anti-504: timeouts, caché proyectada y escrituras masivas', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createProjectedCollectionCache', () => {
    it('deduplica peticiones concurrentes válidas y sirve desde caché dentro del TTL', async () => {
      let now = 1_000;
      const cache = createProjectedCollectionCache<string>({
        ttlMs: 60_000,
        staleMaxAgeMs: 300_000,
        fetchTimeoutMs: 500,
        now: () => now,
      });

      const fetcher = vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 20));
        return ['doc-1', 'doc-2'];
      });

      const [r1, r2] = await Promise.all([
        cache.get('appraisals', fetcher),
        cache.get('appraisals', fetcher),
      ]);
      expect(r1).toEqual(['doc-1', 'doc-2']);
      expect(r2).toEqual(['doc-1', 'doc-2']);
      expect(fetcher).toHaveBeenCalledTimes(1);

      now += 30_000;
      const r3 = await cache.get('appraisals', fetcher);
      expect(r3).toEqual(['doc-1', 'doc-2']);
      expect(fetcher).toHaveBeenCalledTimes(1);
    });

    it('corta una lectura colgada por fetchTimeoutMs, no deja deadlock en inFlight ni cachea [] vacío', async () => {
      const cache = createProjectedCollectionCache<string>({
        ttlMs: 60_000,
        staleMaxAgeMs: 300_000,
        fetchTimeoutMs: 40,
      });

      // Primera llamada: Firestore se queda colgado indefinidamente
      const hungFetcher = vi.fn(() => new Promise<string[]>(() => {}));
      await expect(cache.get('appraisals', hungFetcher)).rejects.toMatchObject({
        code: 'DEADLINE_EXCEEDED',
        status: 504,
      });

      // Siguiente llamada: NO queda atrapada en inFlight ni recibe [] cacheado; se recupera al instante
      const healthyFetcher = vi.fn(async () => ['tasacion-ok']);
      const recovered = await cache.get('appraisals', healthyFetcher);
      expect(recovered).toEqual(['tasacion-ok']);
      expect(healthyFetcher).toHaveBeenCalledTimes(1);
    });

    it('sirve caché stale ante un timeout transitorio cuando no hubo invalidación por escritura, pero nunca tras invalidate() o con forceFresh', async () => {
      let now = 10_000;
      const cache = createProjectedCollectionCache<string>({
        ttlMs: 30_000,
        staleMaxAgeMs: 300_000,
        fetchTimeoutMs: 30,
        now: () => now,
      });

      // Carga inicial exitosa
      const first = await cache.get('appraisals', async () => ['v1']);
      expect(first).toEqual(['v1']);

      // Expira TTL (sin invalidación por escritura) y la recarga sufre un timeout transitorio -> sirve stale
      now += 40_000;
      const staleFallback = await cache.get('appraisals', () => new Promise<string[]>(() => {}));
      expect(staleFallback).toEqual(['v1']);

      // Con forceFresh=true, un timeout NO devuelve stale (propaga el error 504)
      await expect(
        cache.get('appraisals', () => new Promise<string[]>(() => {}), { forceFresh: true })
      ).rejects.toMatchObject({ code: 'DEADLINE_EXCEEDED', status: 504 });

      // Tras markStale() (cron masivo en segundo plano), expira TTL pero mantiene respaldo stale ante timeout
      const freshAfterInvalidate = await cache.get('appraisals', async () => ['v2']);
      expect(freshAfterInvalidate).toEqual(['v2']);
      cache.markStale('appraisals');
      const staleAfterBulk = await cache.get('appraisals', () => new Promise<string[]>(() => {}));
      expect(staleAfterBulk).toEqual(['v2']);

      // Tras invalidate() (escritura interactiva del usuario), un fallo NO devuelve datos previos a la escritura
      cache.invalidate('appraisals');
      await expect(
        cache.get('appraisals', () => new Promise<string[]>(() => {}))
      ).rejects.toMatchObject({ code: 'DEADLINE_EXCEEDED', status: 504 });
    });
  });

  describe('createFirestoreRestClient timeouts', () => {
    it('aborta con DEADLINE_EXCEEDED (504) si una llamada REST se cuelga', async () => {
      const stalledFetch = vi.fn((_url: string, init: any) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr: any = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      });

      const rest = createFirestoreRestClient({
        projectId: 'p',
        databaseId: 'd',
        idToken: 'tok',
        fetcher: stalledFetch as any,
        requestTimeoutMs: 30,
        maxScanTimeoutMs: 50,
      });

      await expect(rest.getDoc('users', 'u1')).rejects.toMatchObject({
        code: 'DEADLINE_EXCEEDED',
        status: 504,
      });
      await expect(rest.getDocs('appraisals')).rejects.toMatchObject({
        code: 'DEADLINE_EXCEEDED',
        status: 504,
      });
    });
  });

  describe('withTimeout y runBulkWrite en firestoreStore', () => {
    it('withTimeout rechaza con DEADLINE_EXCEEDED sin provocar unhandledRejection si la promesa rechaza más tarde', async () => {
      const slowReject = new Promise((_resolve, reject) => {
        setTimeout(() => reject(new Error('late failure')), 60);
      });
      await expect(withTimeout(slowReject, 20, 'test-op')).rejects.toMatchObject({
        code: 'DEADLINE_EXCEEDED',
        status: 504,
      });
      await new Promise((r) => setTimeout(r, 80));
    });

    it('runBulkWrite agrupa múltiples escrituras en una única invalidación por colección con meta.bulk=true', async () => {
      const invalidated: Array<{ col: string; bulk?: boolean }> = [];
      const mockRestFetch = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
      vi.stubGlobal('fetch', mockRestFetch);

      const store = createFirestoreStore({
        fbProjectId: 'p',
        firestoreDbId: 'd',
        fbApiKey: 'k',
        initialUseAdminSdk: false,
        onWrite: (col, _docId, meta) => invalidated.push({ col, bulk: meta?.bulk }),
      });

      const fakeReq = { idToken: 'tok-bulk' };
      await store.runBulkWrite(async () => {
        await store.safeSetDoc('vehicles', 'v1', { plate: '1111AAA' }, {}, fakeReq);
        await store.safeSetDoc('vehicles', 'v2', { plate: '2222BBB' }, {}, fakeReq);
        await store.safeUpdateDoc('vehicles', 'v3', { status: 'vendido' }, fakeReq);
        await store.safeSetDoc('appraisals', 'a1', { plate: '3333CCC' }, {}, fakeReq);
        // Mientras corre el lote, la caché no ha sido invalidada todavía
        expect(invalidated).toEqual([]);
      });

      // Al terminar el lote, cada colección tocada se notifica exactamente 1 vez con bulk: true
      expect(invalidated.map((e) => e.col).sort()).toEqual(['appraisals', 'vehicles']);
      expect(invalidated.every((e) => e.bulk === true)).toBe(true);
    });
  });

  describe('appraisalsApi client timeout', () => {
    it('fetchAppraisalsPageFromApi aborta con error de timeout antes de esperar 60s', async () => {
      vi.resetModules();
      vi.doMock('../../lib/firebase', () => ({
        auth: {
          currentUser: {
            uid: 'u1',
            getIdToken: vi.fn(async () => 'fake-token'),
          },
        },
      }));

      const hungFetch = vi.fn((_url: string, init: any) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr: any = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      });
      vi.stubGlobal('fetch', hungFetch);

      const { fetchAppraisalsPageFromApi } = await import('../../services/appraisalsApi');
      await expect(fetchAppraisalsPageFromApi({ tab: 'appraisals', page: 1 }, 30)).rejects.toThrow(/Timeout/i);
    });
  });

  describe('Firestore Admin preferRest en Cloud Run', () => {
    it('configura preferRest: true una sola vez por instancia en getFirestoreDb() para evitar cuelgues gRPC HTTP/2', async () => {
      vi.resetModules();
      const settingsMock = vi.fn();
      const fakeDb = { settings: settingsMock };
      vi.doMock('firebase-admin', () => ({
        default: {
          apps: [{}],
          app: () => ({}),
          initializeApp: () => ({}),
        },
      }));
      vi.doMock('firebase-admin/firestore', () => ({
        getFirestore: () => fakeDb,
      }));

      const { createFirestoreStore: createStoreFresh } = await import('../../server/firestoreStore');
      const store = createStoreFresh({
        fbProjectId: 'p',
        firestoreDbId: 'baffer-test',
        fbApiKey: 'k',
      });

      store.getFirestoreDb();
      store.getFirestoreDb();
      expect(settingsMock).toHaveBeenCalledTimes(1);
      expect(settingsMock).toHaveBeenCalledWith({ preferRest: true });
    });
  });
});
