// Comprobación ligera de versión desplegada para evitar que navegadores abiertos
// queden colgados en bundles antiguos tras un nuevo despliegue en Cloud Run.

export const VERSION_CHECK_INTERVAL_MS = 5 * 60 * 1000;
export const MIN_VERSION_CHECK_GAP_MS = 30 * 1000;
export const AUTO_RELOAD_COOLDOWN_MS = 30 * 1000;
export const RELOAD_STORAGE_KEY = 'bafer_auto_reload_state';
export const UPDATE_BANNER_ID = 'bafer-update-banner';

export interface VersionCheckOptions {
  initialVersion?: string | null;
  intervalMs?: number;
  minCheckGapMs?: number;
  fetchFn?: typeof fetch;
  reloadFn?: () => void;
  nowFn?: () => number;
}

export function getClientAppVersion(): string | null {
  if (typeof window === 'undefined') return null;
  const v = (window as any).__BAFER_RUNTIME_CONFIG__?.appVersion;
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (!trimmed || trimmed === 'dev') return null;
  return trimmed;
}

export function isChunkLoadErrorMessage(message: unknown): boolean {
  if (typeof message !== 'string' || !message) return false;
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk \S+ failed|Unable to preload CSS/i.test(
    message
  );
}

export function isUserActivelyTyping(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'hidden'].includes(type);
  }
  if (el.isContentEditable) return true;
  return false;
}

export function canTriggerAutoReload(targetVersion: string, nowMs: number = Date.now()): boolean {
  if (!targetVersion) return false;
  try {
    const raw = window.sessionStorage?.getItem(RELOAD_STORAGE_KEY);
    if (raw) {
      const prev = JSON.parse(raw) as { version?: string; at?: number };
      if (prev.version === targetVersion) return false;
      if (typeof prev.at === 'number' && nowMs - prev.at < AUTO_RELOAD_COOLDOWN_MS) return false;
    }
    window.sessionStorage?.setItem(
      RELOAD_STORAGE_KEY,
      JSON.stringify({ version: targetVersion, at: nowMs })
    );
    return true;
  } catch {
    return true;
  }
}

export function showUpdateAvailableBanner(onReloadNow: () => void): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(UPDATE_BANNER_ID)) return;

  const banner = document.createElement('div');
  banner.id = UPDATE_BANNER_ID;
  banner.setAttribute('role', 'status');
  banner.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    'right:0',
    'z-index:99999',
    'background:#0f172a',
    'color:#ffffff',
    'padding:10px 16px',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'gap:12px',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:13px',
    'font-weight:600',
    'box-shadow:0 4px 12px rgba(0,0,0,0.25)',
    'border-bottom:2px solid #E30613',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = 'Hay una nueva versión de la aplicación disponible.';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Actualizar ahora';
  btn.style.cssText = [
    'background:#E30613',
    'color:#ffffff',
    'border:none',
    'border-radius:6px',
    'padding:6px 12px',
    'font-size:12px',
    'font-weight:700',
    'cursor:pointer',
  ].join(';');
  btn.addEventListener('click', () => {
    onReloadNow();
  });

  banner.appendChild(text);
  banner.appendChild(btn);
  document.body?.appendChild(banner);
}

export function installVersionCheck(options: VersionCheckOptions = {}): () => void {
  if (typeof window === 'undefined') return () => {};

  const initialVersion =
    options.initialVersion !== undefined ? options.initialVersion : getClientAppVersion();

  if (!initialVersion || initialVersion === 'dev') {
    return () => {};
  }

  const intervalMs = options.intervalMs ?? VERSION_CHECK_INTERVAL_MS;
  const minCheckGapMs = options.minCheckGapMs ?? MIN_VERSION_CHECK_GAP_MS;
  const fetchFn = options.fetchFn ?? window.fetch.bind(window);
  const reloadFn = options.reloadFn ?? (() => window.location.reload());
  const nowFn = options.nowFn ?? Date.now;

  let lastCheckAt = 0;
  let inFlight = false;
  let pendingNewVersion: string | null = null;

  const triggerReload = (targetVersion: string, forceImmediate = false) => {
    if (!forceImmediate && isUserActivelyTyping()) {
      pendingNewVersion = targetVersion;
      showUpdateAvailableBanner(() => {
        canTriggerAutoReload(targetVersion, nowFn());
        reloadFn();
      });
      return;
    }

    if (canTriggerAutoReload(targetVersion, nowFn())) {
      reloadFn();
    }
  };

  const checkForUpdate = async (force = false) => {
    if (inFlight) return;
    if (pendingNewVersion && !isUserActivelyTyping()) {
      triggerReload(pendingNewVersion, true);
      return;
    }
    const now = nowFn();
    if (!force && lastCheckAt > 0 && now - lastCheckAt < minCheckGapMs) return;

    inFlight = true;
    lastCheckAt = now;
    try {
      const res = await fetchFn('/api/health', { cache: 'no-store' });
      if (!res || !res.ok) return;
      const data = await res.json();
      const remoteVersion = typeof data?.appVersion === 'string' ? data.appVersion.trim() : '';
      if (remoteVersion && remoteVersion !== 'dev' && remoteVersion !== initialVersion) {
        triggerReload(remoteVersion, false);
      }
    } catch {
      // Fallos puntuales de red nunca deben molestar ni recargar
    } finally {
      inFlight = false;
    }
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  };

  const onFocus = () => {
    void checkForUpdate(false);
  };

  const onVitePreloadError = (event: Event) => {
    event.preventDefault?.();
    triggerReload(`chunk-error-${nowFn()}`, true);
  };

  const onWindowError = (event: ErrorEvent) => {
    if (isChunkLoadErrorMessage(event?.message || event?.error?.message)) {
      triggerReload(`chunk-error-${nowFn()}`, true);
    }
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event?.reason;
    const msg = typeof reason === 'string' ? reason : reason?.message;
    if (isChunkLoadErrorMessage(msg)) {
      triggerReload(`chunk-error-${nowFn()}`, true);
    }
  };

  const timerId = window.setInterval(() => {
    if (typeof document === 'undefined' || !document.hidden) {
      void checkForUpdate(true);
    }
  }, intervalMs);

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);
  window.addEventListener('vite:preloadError', onVitePreloadError);
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  return () => {
    window.clearInterval(timerId);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('vite:preloadError', onVitePreloadError);
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    document.getElementById(UPDATE_BANNER_ID)?.remove();
  };
}
