import path from 'path';

export const ALLOWED_IMAGE_DOMAINS: readonly string[] = [
  'images.unsplash.com',
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'lh3.googleusercontent.com',
  'maps.googleapis.com',
  'online.ald-automotive.es',
  'online.ayvens.es',
];

export const MAX_PROXIED_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

export function getAllowedImageDomains(): string[] {
  const extra = (process.env.PROXY_ALLOWED_IMAGE_DOMAINS || '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...ALLOWED_IMAGE_DOMAINS, ...extra]));
}

export function isPrivateOrMetadataHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'metadata' ||
    host === '127.0.0.1' ||
    host.startsWith('127.') ||
    host === '0.0.0.0' ||
    host.startsWith('0.') ||
    host === '::1' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('::ffff:') ||
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
    /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./.test(host)
  );
}

export function getContentTypeForPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export function sanitizeUploadFileName(
  requestedFileName: unknown,
  fallbackFileName: string
): { fileName?: string; error?: string } {
  if (!requestedFileName || typeof requestedFileName !== 'string') {
    return { fileName: fallbackFileName };
  }
  if (requestedFileName.includes('..') || requestedFileName.includes('\\')) {
    return { error: 'Nombre de archivo no válido.' };
  }
  const cleanBase = path.basename(requestedFileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleanBase || cleanBase.startsWith('.')) {
    return { fileName: fallbackFileName };
  }
  return { fileName: `uploads/${cleanBase}` };
}

export function extractGcsPathFromUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.includes('/api/gemini/view-image?path=')) {
    const parts = rawUrl.split('path=');
    if (parts[1]) {
      try {
        return decodeURIComponent(parts[1].split('&')[0]);
      } catch {
        return parts[1].split('&')[0];
      }
    }
  } else if (rawUrl.includes('storage.googleapis.com/')) {
    const parts = rawUrl.split('storage.googleapis.com/');
    if (parts[1]) {
      const pathParts = parts[1].split('/');
      pathParts.shift(); // remove bucket-name
      return pathParts.join('/').split('?')[0];
    }
  } else if (rawUrl.includes('firebasestorage.googleapis.com/')) {
    const parts = rawUrl.split('/o/');
    if (parts[1]) {
      try {
        return decodeURIComponent(parts[1].split('?')[0]);
      } catch {
        return parts[1].split('?')[0];
      }
    }
  } else if (rawUrl.includes('/assets/uploads/')) {
    const parts = rawUrl.split('/assets/uploads/');
    if (parts[1]) {
      return 'uploads/' + parts[1].split('?')[0];
    }
  }
  return '';
}

export function appraisalReferencesGcsPath(appraisalData: Record<string, any> | null | undefined, targetGcsPath: string): boolean {
  if (!appraisalData || !targetGcsPath) return false;
  const normalizedTarget = targetGcsPath.replace(/^\/+/, '');
  const urls: string[] = [];

  const collectFromValue = (val: unknown) => {
    if (!val) return;
    if (typeof val === 'string') {
      urls.push(val);
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) collectFromValue(item);
      return;
    }
    if (typeof val === 'object') {
      const rec = val as Record<string, unknown>;
      for (const key of ['url', 'originalUrl', 'maquetadaUrl', 'src', 'path', 'gcsPath', 'client', 'appraiser']) {
        if (typeof rec[key] === 'string') urls.push(rec[key] as string);
      }
    }
  };

  for (const field of [
    'photos',
    'damage_photos',
    'maquetadas',
    'exposition_photos',
    'extra_photos',
    'documents',
    'signatures',
    'photo_url',
    'image_url',
    'cover_photo',
  ]) {
    collectFromValue(appraisalData[field]);
  }

  return urls.some((u) => {
    const extracted = extractGcsPathFromUrl(u).replace(/^\/+/, '');
    return extracted === normalizedTarget || u.replace(/^\/+/, '') === normalizedTarget;
  });
}
