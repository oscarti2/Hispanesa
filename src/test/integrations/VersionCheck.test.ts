import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  installVersionCheck,
  isChunkLoadErrorMessage,
  RELOAD_STORAGE_KEY,
  UPDATE_BANNER_ID,
  VERSION_CHECK_INTERVAL_MS,
} from '../../services/versionCheckService';
import { registerMonitoringRoutes } from '../../server/routes/monitoringRoutes';

describe('Comprobación ligera de versión y recarga automática segura', () => {
  const cleanups: Array<() => void> = [];

  const registerCleanup = (fn: () => void) => {
    cleanups.push(fn);
    return fn;
  };

  beforeEach(() => {
    window.sessionStorage.clear();
    document.getElementById(UPDATE_BANNER_ID)?.remove();
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
    vi.useRealTimers();
    document.getElementById(UPDATE_BANNER_ID)?.remove();
    delete (window as any).__BAFER_RUNTIME_CONFIG__;
  });

  it('no hace nada si la versión inicial es dev o no está definida', async () => {
    const fetchFn = vi.fn();
    const reloadFn = vi.fn();

    registerCleanup(installVersionCheck({ initialVersion: 'dev', fetchFn: fetchFn as any, reloadFn }));
    registerCleanup(installVersionCheck({ initialVersion: null, fetchFn: fetchFn as any, reloadFn }));

    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);

    expect(fetchFn).not.toHaveBeenCalled();
    expect(reloadFn).not.toHaveBeenCalled();
  });

  it('recarga automáticamente al volver a la pestaña o en el intervalo periódico si /api/health devuelve una versión nueva', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', appVersion: 'rev-00204:new123' }),
    });
    const reloadFn = vi.fn();

    registerCleanup(
      installVersionCheck({
        initialVersion: 'rev-00203:old123',
        fetchFn: fetchFn as any,
        reloadFn,
        nowFn: () => 1_700_000_000_000,
      })
    );

    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchFn).toHaveBeenCalledWith('/api/health', { cache: 'no-store' });
    expect(reloadFn).toHaveBeenCalledTimes(1);

    // También comprueba en el intervalo periódico si aparece otra versión nueva
    fetchFn.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'ok', appVersion: 'rev-00205:newer456' }),
    });
    window.sessionStorage.clear();
    await vi.advanceTimersByTimeAsync(VERSION_CHECK_INTERVAL_MS);
    expect(reloadFn).toHaveBeenCalledTimes(2);
  });

  it('no recarga cuando la versión del servidor coincide con la actual', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', appVersion: 'rev-00203:same123' }),
    });
    const reloadFn = vi.fn();

    registerCleanup(
      installVersionCheck({
        initialVersion: 'rev-00203:same123',
        fetchFn: fetchFn as any,
        reloadFn,
        nowFn: () => 1_700_000_000_000,
      })
    );

    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(reloadFn).not.toHaveBeenCalled();
  });

  it('evita bucles infinitos de recarga para la misma versión destino', async () => {
    window.sessionStorage.setItem(
      RELOAD_STORAGE_KEY,
      JSON.stringify({ version: 'rev-00204:new123', at: 1_700_000_000_000 })
    );

    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', appVersion: 'rev-00204:new123' }),
    });
    const reloadFn = vi.fn();

    registerCleanup(
      installVersionCheck({
        initialVersion: 'rev-00203:old123',
        fetchFn: fetchFn as any,
        reloadFn,
        nowFn: () => 1_700_000_100_000,
      })
    );

    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();

    expect(reloadFn).not.toHaveBeenCalled();
  });

  it('si el usuario está escribiendo en un input, muestra el banner en lugar de recargar bruscamente y permite actualizar con el botón', async () => {
    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);
    input.focus();

    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ok', appVersion: 'rev-00205:fresh' }),
    });
    const reloadFn = vi.fn();

    registerCleanup(
      installVersionCheck({
        initialVersion: 'rev-00203:old',
        fetchFn: fetchFn as any,
        reloadFn,
        nowFn: () => 1_700_000_000_000,
      })
    );

    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();

    expect(reloadFn).not.toHaveBeenCalled();
    const banner = document.getElementById(UPDATE_BANNER_ID);
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('nueva versión');

    const btn = banner?.querySelector('button');
    btn?.click();
    expect(reloadFn).toHaveBeenCalledTimes(1);
  });

  it('recarga inmediatamente ante un error de carga de chunk obsoleto (vite:preloadError / dynamic import)', () => {
    expect(isChunkLoadErrorMessage('Failed to fetch dynamically imported module: https://app/assets/Modal-OLD.js')).toBe(true);
    expect(isChunkLoadErrorMessage('Normal error')).toBe(false);

    const reloadFn = vi.fn();
    registerCleanup(
      installVersionCheck({
        initialVersion: 'rev-00203:old',
        fetchFn: vi.fn() as any,
        reloadFn,
        nowFn: () => 1_700_000_000_000,
      })
    );

    window.dispatchEvent(new Event('vite:preloadError'));
    expect(reloadFn).toHaveBeenCalledTimes(1);
  });

  it('el endpoint /api/health expone appVersion con cabecera Cache-Control no-store', async () => {
    vi.useRealTimers();
    const app = express();
    registerMonitoringRoutes(app, {
      requireAdmin: (_req, _res, next) => next(),
      safeGetDoc: vi.fn() as any,
      runWithReqAuth: (_req, fn) => fn(),
      firestoreDatabaseId: 'baffer-test',
      stockPhotosPrefix: 'stock-photos-test',
      appVersion: 'bafer-test-00005:abc123def456',
      errorMonitor: {
        recordError: vi.fn() as any,
        listErrors: vi.fn() as any,
        updateErrorStatus: vi.fn() as any,
        clearResolvedErrors: vi.fn() as any,
        getAlertingConfig: vi.fn() as any,
        saveAlertingConfig: vi.fn() as any,
      },
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.appVersion).toBe('bafer-test-00005:abc123def456');
  });
});
