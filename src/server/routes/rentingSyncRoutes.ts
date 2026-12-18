import type express from 'express';
import axios from 'axios';
import * as XLSX from 'xlsx';
import cron, { type ScheduledTask } from 'node-cron';
import { OAuth2Client, GoogleAuth } from 'google-auth-library';
import { aplicarCargaRenting, type AlmacenRenting } from '../rentingOfertasService.js';
import { idOferta, filasConCuota, type FotoRenting } from '../../lib/rentingOfertas.js';
import { normalizeDateAndYear } from './xmlExportRoutes.js';

export interface RentingSyncRoutesDeps {
  requireAdmin: express.RequestHandler;
  verRenting: express.RequestHandler;
  cronTasks: Record<string, ScheduledTask>;
  port: number;
  internalCronSecret: string;
  almacenRenting: AlmacenRenting;
  isBootGracePeriod: () => boolean;
  getUseAdminSdk: () => boolean;
  getRequestRestClient: (reqOverride?: any) => any;
  getClientDb: () => Promise<any>;
  getClientAuthInstance: () => any;
  requestAuthStorage: { getStore: () => { idToken: string; uid?: string } | undefined };
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: any, reqOverride?: any) => Promise<void>;
  safeAddDoc: (collectionName: string, data: any, reqOverride?: any) => Promise<string>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
  safeDeleteDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<void>;
}

const PHOTO_LABELS = [
  'Frontal', 'Diagonal Delantera Derecha', 'Lateral Derecho', 'Diagonal Trasera Derecha',
  'Trasera', 'Diagonal Trasera Izquierda', 'Lateral Izquierdo', 'Diagonal Delantera Izquierda',
  'Rueda/Llanta Delantera Izquierda', 'Rueda/Llanta Delantera Derecha', 'Rueda/Llanta Trasera Izquierda', 'Rueda/Llanta Trasera Derecha',
  'Cuenta Kilómetros', 'Tapicería', 'Motor', 'Maletero', 'Techo',
  'Ficha Técnica', 'Ficha Técnica por detrás', 'Permiso de Circulación Delante', 'Luna / Parabrisas', 'Foto Toshiko',
];

function buildScrapedPhotosPayload(scraped: { photos: { label: string; url: string }[]; damagePhotos: string[] }) {
  const photos = [
    ...PHOTO_LABELS.map((label, idx) => {
      const matched = scraped.photos.find((p) => p.label === label);
      return {
        id: idx + 1,
        label,
        url: matched ? matched.url : null,
        isValid: Boolean(matched),
      };
    }),
    ...scraped.photos
      .filter((p) => p.label.startsWith('Foto Extra'))
      .map((p, idx) => ({
        id: 23 + idx,
        label: p.label,
        url: p.url,
        isValid: true,
      })),
  ];

  const damage_photos = scraped.damagePhotos.map((url, idx) => ({
    id: `scraped-damage-${idx + 1}`,
    url,
    uploadedAt: new Date().toISOString(),
    damagesDetected: [],
    observations: 'Desperfecto detectado en peritación',
  }));

  return { photos, damage_photos };
}

export function parseCsvContentToRows(csvText: string): any[] {
  if (!csvText) return [];
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length < 1) return [];

  let delimiter = ';';
  let maxDelimiterCount = 0;
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const line = lines[i];
    const commaCount = (line.match(/,/g) || []).length;
    const semiCount = (line.match(/;/g) || []).length;
    const tabCount = (line.match(/\t/g) || []).length;
    if (commaCount > maxDelimiterCount && commaCount > tabCount) {
      maxDelimiterCount = commaCount;
      delimiter = ',';
    } else if (semiCount > maxDelimiterCount) {
      maxDelimiterCount = semiCount;
      delimiter = ';';
    } else if (tabCount > maxDelimiterCount) {
      maxDelimiterCount = tabCount;
      delimiter = '\t';
    }
  }

  const parseLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' || char === "'") {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        result.push(current.trim().replace(/^["']|["']$/g, ''));
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim().replace(/^["']|["']$/g, ''));
    return result;
  };

  const parsedLines = lines.map((line) => parseLine(line));

  let headerRowIndex = 0;
  for (let r = 0; r < Math.min(parsedLines.length, 15); r++) {
    const rowCells = parsedLines[r];
    if (rowCells && Array.isArray(rowCells)) {
      const hasRequiredHeader = rowCells.some((cell) => {
        if (cell === undefined || cell === null) return false;
        const norm = String(cell).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        return norm === 'matricula' || norm === 'bastidor' || norm === 'marca' || norm === 'modelo' || norm.includes('matricula') || norm.includes('bastidor');
      });
      if (hasRequiredHeader) {
        headerRowIndex = r;
        break;
      }
    }
  }

  const rawHeaders = parsedLines[headerRowIndex] || [];
  const headers = rawHeaders.map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());

  const rows: any[] = [];
  for (let i = headerRowIndex + 1; i < parsedLines.length; i++) {
    const values = parsedLines[i];
    if (values.length === 0 || values.every((v) => !v)) continue;
    const rowObj: Record<string, string> = {};
    headers.forEach((h, index) => {
      rowObj[h] = values[index] || '';
    });
    rawHeaders.forEach((rh, index) => {
      rowObj[rh] = values[index] || '';
    });
    rows.push(rowObj);
  }
  return rows;
}

export function parseFileBufferToRows(bufferInput: Buffer | string, filename: string = ''): any[] {
  let fileBuf: Buffer;
  if (typeof bufferInput === 'string') {
    if (bufferInput.startsWith('data:') || (bufferInput.length > 50 && !bufferInput.includes('\n') && !bufferInput.includes(';') && !bufferInput.includes(','))) {
      const cleanB64 = bufferInput.includes('base64,') ? bufferInput.split('base64,')[1] : bufferInput;
      fileBuf = Buffer.from(cleanB64, 'base64');
    } else {
      fileBuf = Buffer.from(bufferInput, 'utf-8');
    }
  } else {
    fileBuf = bufferInput;
  }

  if (!fileBuf || fileBuf.length === 0) return [];

  const isExcelFile =
    (filename.toLowerCase().endsWith('.xlsx') || filename.toLowerCase().endsWith('.xls')) &&
    !filename.toLowerCase().endsWith('.csv') &&
    fileBuf.length > 4 &&
    ((fileBuf[0] === 0x50 && fileBuf[1] === 0x4b && fileBuf[2] === 0x03 && fileBuf[3] === 0x04) ||
      (fileBuf[0] === 0xd0 && fileBuf[1] === 0xcf && fileBuf[2] === 0x11 && fileBuf[3] === 0xe0));

  if (isExcelFile) {
    try {
      const workbook = XLSX.read(fileBuf, { type: 'buffer', cellDates: true });
      const firstSheetName = workbook.SheetNames[0];
      if (firstSheetName) {
        const worksheet = workbook.Sheets[firstSheetName];
        const rawGrid: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

        if (rawGrid && rawGrid.length > 0) {
          let headerRowIndex = 0;
          for (let r = 0; r < Math.min(rawGrid.length, 15); r++) {
            const rowCells = rawGrid[r];
            if (rowCells && Array.isArray(rowCells)) {
              const hasRequiredHeader = rowCells.some((cell) => {
                if (cell === undefined || cell === null) return false;
                const norm = String(cell).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                return norm === 'matricula' || norm === 'bastidor' || norm === 'marca' || norm === 'modelo' || norm.includes('matricula') || norm.includes('bastidor');
              });
              if (hasRequiredHeader) {
                headerRowIndex = r;
                break;
              }
            }
          }

          const headerRow = rawGrid[headerRowIndex] || [];
          const headers = headerRow.map((h: any) => String(h).trim());

          const rows: any[] = [];
          for (let r = headerRowIndex + 1; r < rawGrid.length; r++) {
            const rowCells = rawGrid[r];
            if (!rowCells || rowCells.length === 0 || rowCells.every((v) => !v)) continue;
            const rowObj: Record<string, any> = {};
            headers.forEach((h: string, colIdx: number) => {
              if (!h) return;
              const val = rowCells[colIdx] !== undefined ? rowCells[colIdx] : '';
              const normKey = h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
              rowObj[normKey] = val;
              rowObj[h] = val;
            });
            rows.push(rowObj);
          }

          if (rows.length > 0) return rows;
        }
      }
    } catch {
      // Fallback if not binary XLSX
    }
  }

  return parseCsvContentToRows(fileBuf.toString('utf-8'));
}

function resolveUrl(relativeUrl: string, baseUrlStr: string): string {
  try {
    const parsedBase = new URL(baseUrlStr);
    if (relativeUrl.startsWith('//')) return parsedBase.protocol + relativeUrl;
    if (relativeUrl.startsWith('/')) return parsedBase.origin + relativeUrl;
    if (relativeUrl.startsWith('http://') || relativeUrl.startsWith('https://')) return relativeUrl;
    const pathParts = parsedBase.pathname.split('/');
    pathParts.pop();
    return parsedBase.origin + pathParts.join('/') + '/' + relativeUrl;
  } catch {
    return relativeUrl;
  }
}

async function scrapeAldPeritacion(url: string): Promise<{ photos: { label: string; url: string }[]; damagePhotos: string[] }> {
  try {
    if (!url || !url.startsWith('http')) return { photos: [], damagePhotos: [] };
    console.log(`[ALD-SCRAPER] Fetching ALD Peritacion page: ${url}`);
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      timeout: 10000,
    });
    const html = response.data;
    if (typeof html !== 'string') return { photos: [], damagePhotos: [] };

    const allFound = new Map<string, { alt: string; title: string }>();

    const imgRegex = /<img([^>]+)>/gi;
    let match;
    while ((match = imgRegex.exec(html)) !== null) {
      const attributesStr = match[1];
      const srcMatch = attributesStr.match(/src=["']([^"']+)["']/i);
      if (!srcMatch) continue;
      const src = resolveUrl(srcMatch[1], url);
      if (src.includes('logo') || src.includes('icon') || src.includes('pixel') || src.includes('spacer') || src.includes('.gif') || src.includes('vIm=') || src.includes('legend')) {
        continue;
      }
      const altMatch = attributesStr.match(/alt=["']([^"']+)["']/i);
      const titleMatch = attributesStr.match(/title=["']([^"']+)["']/i);
      if (!allFound.has(src)) {
        allFound.set(src, { alt: altMatch ? altMatch[1] : '', title: titleMatch ? titleMatch[1] : '' });
      }
    }

    const aRegex = /<a[^>]+href=["']([^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["'][^>]*>/gi;
    let aMatch;
    while ((aMatch = aRegex.exec(html)) !== null) {
      const src = resolveUrl(aMatch[1], url);
      if (src.includes('logo') || src.includes('icon') || src.includes('pixel') || src.includes('spacer') || src.includes('.gif')) {
        continue;
      }
      const titleMatch = aMatch[0].match(/title=["']([^"']+)["']/i);
      if (!allFound.has(src)) {
        allFound.set(src, { alt: '', title: titleMatch ? titleMatch[1] : '' });
      }
    }

    const scriptUrlRegex = /https?:\/\/[^"'\s<>]+?\.(?:jpe?g|png|webp)/gi;
    let scriptMatch;
    while ((scriptMatch = scriptUrlRegex.exec(html)) !== null) {
      const src = scriptMatch[0];
      if (src.includes('logo') || src.includes('icon') || src.includes('pixel') || src.includes('spacer') || src.includes('.gif')) {
        continue;
      }
      if (!allFound.has(src)) {
        allFound.set(src, { alt: '', title: '' });
      }
    }

    const photosList: { label: string; url: string }[] = [];
    const damagePhotos: string[] = [];
    let labelIndex = 0;
    let extraIndex = 1;

    const filteredUrls = Array.from(allFound.keys()).slice(2);
    for (const src of filteredUrls) {
      if (labelIndex < PHOTO_LABELS.length) {
        photosList.push({ label: PHOTO_LABELS[labelIndex], url: src });
        labelIndex++;
      } else {
        photosList.push({ label: `Foto Extra ${extraIndex}`, url: src });
        extraIndex++;
      }
    }

    return { photos: photosList, damagePhotos };
  } catch (err: any) {
    console.error(`[ALD-SCRAPER] Scraping error for ${url}:`, err.message);
    return { photos: [], damagePhotos: [] };
  }
}

export function registerRentingSyncRoutes(app: express.Express, deps: RentingSyncRoutesDeps) {
  const {
    requireAdmin,
    verRenting,
    cronTasks,
    port,
    internalCronSecret,
    almacenRenting,
    isBootGracePeriod,
    getUseAdminSdk,
    getRequestRestClient,
    getClientDb,
    getClientAuthInstance,
    requestAuthStorage,
    runWithReqAuth,
    safeGetDoc,
    safeGetDocs,
    safeSetDoc,
    safeAddDoc,
    safeUpdateDoc,
    safeDeleteDoc,
  } = deps;

  async function getRentingConfig(reqOverride?: any) {
    const doc = await safeGetDoc('settings', 'renting_config', reqOverride);
    if (doc.exists) {
      return doc.data();
    }
    return {
      auto_sync_enabled: false,
      sync_hour: 8,
      target_email: 'me',
      sender_email: '',
    };
  }

  async function getGmailAccessToken(providedToken?: string, reqOverride?: any): Promise<string> {
    try {
      const config = await getRentingConfig(reqOverride);
      if (config && config.refresh_token && config.client_id && config.client_secret) {
        const oauth2Client = new OAuth2Client(config.client_id, config.client_secret);
        oauth2Client.setCredentials({ refresh_token: config.refresh_token });
        const tokenRes = await oauth2Client.getAccessToken();
        if (tokenRes && tokenRes.token) return tokenRes.token;
      }
    } catch (e: any) {
      console.warn('[Gmail API] Refresh Token from Firestore failed:', e?.message || e);
    }

    const refreshToken = process.env.GMAIL_REFRESH_TOKEN || '';
    const clientId = process.env.GMAIL_CLIENT_ID || '';
    const clientSecret = process.env.GMAIL_CLIENT_SECRET || '';

    if (refreshToken && clientId && clientSecret) {
      try {
        const oauth2Client = new OAuth2Client(clientId, clientSecret);
        oauth2Client.setCredentials({ refresh_token: refreshToken });
        const tokenRes = await oauth2Client.getAccessToken();
        if (tokenRes && tokenRes.token) return tokenRes.token;
      } catch (e: any) {
        console.warn('[Gmail API] Refresh Token from env failed:', e?.message || e);
      }
    }

    if (process.env.GMAIL_ACCESS_TOKEN || process.env.GMAIL_TOKEN) {
      return process.env.GMAIL_ACCESS_TOKEN || process.env.GMAIL_TOKEN || '';
    }

    if (providedToken && typeof providedToken === 'string' && providedToken.trim() && !providedToken.trim().startsWith('eyJ')) {
      return providedToken.trim();
    }

    try {
      const googleAuth = new GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
      });
      const client = await googleAuth.getClient();
      const tokenRes = await client.getAccessToken();
      if (tokenRes && tokenRes.token) return tokenRes.token;
    } catch (e: any) {
      console.warn('[Gmail API] ADC Token lookup failed:', e?.message || e);
    }

    return '';
  }

  async function extractCsvAttachmentsFromGmail(token: string, searchQuery?: string, targetUser: string = 'me') {
    const query = searchQuery || 'has:attachment (filename:xlsx OR filename:csv OR filename:xls OR renting)';
    const userParam = encodeURIComponent(targetUser);
    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/${userParam}/messages?q=${encodeURIComponent(query)}&maxResults=15`;

    const listRes = await axios.get(listUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const messages = listRes.data?.messages || [];
    if (messages.length === 0) return [];

    const results = [];
    for (const msgRef of messages) {
      try {
        const msgUrl = `https://gmail.googleapis.com/gmail/v1/users/${userParam}/messages/${msgRef.id}?format=full`;
        const msgRes = await axios.get(msgUrl, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const msgData = msgRes.data;
        const headers = msgData?.payload?.headers || [];
        const getHeader = (name: string) => headers.find((h: any) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

        const subject = getHeader('Subject');
        const from = getHeader('From');
        const date = getHeader('Date');

        const findAttachmentParts = (part: any): any[] => {
          let found: any[] = [];
          if (!part) return found;
          const fname = (part.filename || '').toLowerCase();
          const mime = (part.mimeType || '').toLowerCase();
          const isSpreadsheet =
            fname.endsWith('.xlsx') ||
            fname.endsWith('.xls') ||
            fname.endsWith('.csv') ||
            mime.includes('excel') ||
            mime.includes('spreadsheetml') ||
            mime.includes('csv') ||
            (fname.includes('renting') && (mime.includes('octet-stream') || mime.includes('application')));

          if (isSpreadsheet && (part.body?.attachmentId || part.body?.data)) {
            found.push(part);
          }

          if (part.parts && Array.isArray(part.parts)) {
            for (const subPart of part.parts) {
              found = found.concat(findAttachmentParts(subPart));
            }
          }
          return found;
        };

        const csvParts = findAttachmentParts(msgData?.payload);

        for (const part of csvParts) {
          let rawData = part.body?.data;
          if (!rawData && part.body?.attachmentId) {
            const attachUrl = `https://gmail.googleapis.com/gmail/v1/users/${userParam}/messages/${msgRef.id}/attachments/${part.body.attachmentId}`;
            const attachRes = await axios.get(attachUrl, {
              headers: { Authorization: `Bearer ${token}` },
            });
            rawData = attachRes.data?.data;
          }

          if (rawData) {
            let b64 = rawData.replace(/-/g, '+').replace(/_/g, '/');
            while (b64.length % 4) b64 += '=';
            const fileBuffer = Buffer.from(b64, 'base64');
            let finalCsvContent = fileBuffer.toString('utf-8');
            const fname = (part.filename || '').toLowerCase();
            if (fname.endsWith('.xlsx') || fname.endsWith('.xls')) {
              try {
                const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
                const sheetName = workbook.SheetNames[0];
                if (sheetName) {
                  finalCsvContent = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName], { FS: ';' });
                }
              } catch (err) {
                console.warn('Failed to parse XLSX attachment to CSV', err);
              }
            }

            results.push({
              id: `${msgRef.id}-${part.body?.attachmentId || part.filename}`,
              messageId: msgRef.id,
              filename: (part.filename || 'adjunto.xlsx').replace(/\.xlsx?$/i, '.csv'),
              originalFilename: part.filename || 'adjunto.xlsx',
              subject,
              from,
              date,
              size: part.body?.size || fileBuffer.length,
              csvContent: finalCsvContent,
              fileBuffer,
            });
          }
        }
      } catch (msgErr: any) {
        console.warn(`[Gmail API] Failed to fetch message ${msgRef.id}:`, msgErr?.message || msgErr);
      }
    }

    return results;
  }

  async function replaceRentingVehiclesWithCsvRows(filasFichero: any[], fileMeta?: { filename?: string; subject?: string }) {
    const { filas: rows, sinCuotas: filasSinCuota } = filasConCuota(filasFichero);
    if (filasSinCuota > 0) console.log(`[RENTING-SYNC] ${filasSinCuota} filas sin ninguna cuota: no son de renting y no se cargan.`);
    if (rows.length === 0) {
      throw new Error('El fichero no trae ningún coche de renting (con matrícula y alguna cuota de renting). No se ha cambiado nada.');
    }
    console.log(`[RENTING-SYNC] Replacing all Renting vehicles with ${rows.length} new records...`);
    if (!getUseAdminSdk() && !getRequestRestClient()) {
      await getClientDb();
    }

    const fotosOferta = new Map<string, FotoRenting[]>();

    await safeSetDoc('settings', 'renting_sync_status', {
      isSyncing: true,
      total: rows.length,
      current: 0,
      phase: 'Preparando ofertas de renting...',
      updatedAt: new Date().toISOString(),
    });

    const findVal = (row: any, keys: string[]): string => {
      for (const k of Object.keys(row)) {
        const normalizedK = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (keys.some((target) => normalizedK === target)) {
          if (row[k] !== undefined && row[k] !== null) return String(row[k]).trim();
        }
      }
      for (const k of Object.keys(row)) {
        const normalizedK = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (keys.some((target) => normalizedK.includes(target))) {
          if (row[k] !== undefined && row[k] !== null) return String(row[k]).trim();
        }
      }
      return '';
    };

    let processedCount = 0;
    const nowStr = new Date().toISOString();

    const scrapeBatchSize = 10;
    for (let i = 0; i < rows.length; i += scrapeBatchSize) {
      await safeSetDoc('settings', 'renting_sync_status', {
        isSyncing: true,
        total: rows.length,
        current: processedCount,
        phase: `Procesando fotos y ofertas de renting (${processedCount}/${rows.length})...`,
        updatedAt: new Date().toISOString(),
      }, { merge: true });

      const chunk = rows.slice(i, i + scrapeBatchSize);
      await Promise.all(
        chunk.map(async (row) => {
          const plate = findVal(row, ['matricula', 'plate']);
          const enlace = findVal(row, ['enlace', 'link', 'url']);

          if (plate && enlace && (enlace.startsWith('http://') || enlace.startsWith('https://'))) {
            try {
              const scraped = await scrapeAldPeritacion(enlace);
              fotosOferta.set(idOferta(plate), scraped.photos.map((p) => ({ label: p.label, url: p.url })));
            } catch (scrapeErr: any) {
              console.error(`[RENTING-SYNC] Error scraping photos during import for ${plate}:`, scrapeErr.message);
            }
          }
          processedCount++;
        })
      );
    }

    const oferta = await aplicarCargaRenting(almacenRenting, rows, { fichero: fileMeta?.filename, asunto: fileMeta?.subject }, { fotos: fotosOferta });
    await safeSetDoc('settings', 'renting_ofertas_estado', {
      actualizado: new Date().toISOString(),
      fichero: fileMeta?.filename || '',
      aplicada: oferta.aplicada,
      motivo: oferta.motivo || '',
      total: oferta.total,
      nuevos: oferta.nuevos,
      actualizados: oferta.actualizados,
      reactivados: oferta.reactivados,
      retirados: oferta.retirados,
      sin_cambios: oferta.sinCambios,
      fotos_actualizadas: oferta.fotosActualizadas,
      sin_matricula: oferta.sinMatricula,
      sin_cuotas: filasSinCuota,
      repetidas: oferta.repetidas,
      huella: oferta.huella,
    }, { merge: true });

    const totalLoaded = oferta.total || processedCount;
    await safeSetDoc('settings', 'renting_config', {
      last_sync: nowStr,
      filename: fileMeta?.filename || 'CSV Renting',
      subject: fileMeta?.subject || 'Sincronización Automática Gmail',
      total_vehicles: totalLoaded,
    }, { merge: true });

    await safeSetDoc('settings', 'renting_sync_status', {
      isSyncing: false,
      total: rows.length,
      current: totalLoaded,
      phase: 'Completado',
      updatedAt: new Date().toISOString(),
    }, { merge: true });

    return { success: true, total: totalLoaded, last_sync: nowStr };
  }

  async function syncRentingData() {
    console.log('[Renting Auto-Sync] Beginning scheduled Renting Gmail sync...');
    try {
      const config = await getRentingConfig();
      if (!config.auto_sync_enabled) return;

      const token = await getGmailAccessToken();
      if (!token) {
        console.error('[Renting Auto-Sync] Cannot perform scheduled sync: no Gmail token available.');
        return;
      }

      const searchQuery = config.sender_email
        ? `from:${config.sender_email} has:attachment (filename:xlsx OR filename:csv OR filename:xls OR renting)`
        : 'has:attachment (filename:xlsx OR filename:csv OR filename:xls OR renting)';

      const targetUser = config.target_email || 'me';
      let attachments: any[] = [];
      try {
        attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, targetUser);
      } catch (err: any) {
        if (targetUser === 'me' && [400, 401, 403, 404].includes(err?.response?.status)) {
          try {
            attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, 'apraiviabafer@gmail.com');
          } catch (innerErr: any) {
            console.error('[Renting Auto-Sync] Gmail search failed for both me and secondary user:', innerErr.message);
            return;
          }
        } else {
          console.error('[Renting Auto-Sync] Gmail search failed:', err.message);
          return;
        }
      }

      if (!attachments || attachments.length === 0) return;

      const latest = attachments[0];
      const rows = parseFileBufferToRows(latest.fileBuffer || latest.csvContent, latest.originalFilename || latest.filename);
      if (rows.length === 0) return;

      const result = await replaceRentingVehiclesWithCsvRows(rows, { filename: latest.filename, subject: latest.subject });
      console.log(`[Renting Auto-Sync] Successfully sync'd ${result.total} vehicles from Gmail: ${latest.filename}`);
    } catch (err: any) {
      console.error('[Renting Auto-Sync] Error during scheduled execution:', err.message);
    }
  }

  function updateRentingSchedules(hour: number) {
    if (cronTasks['renting_sync']) {
      cronTasks['renting_sync'].stop();
      delete cronTasks['renting_sync'];
    }

    const sched = `0 ${hour} * * *`;
    try {
      cronTasks['renting_sync'] = cron.schedule(sched, () => {
        if (isBootGracePeriod()) {
          console.log(`[CRON] Skipped Renting sync at ${hour}:00 during server startup grace period.`);
          return;
        }
        fetch(`http://127.0.0.1:${port}/api/renting/sync-internal`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-cron-secret': internalCronSecret,
          },
        })
          .then(async (r) => console.log('[CRON] Loopback Renting sync HTTP response:', await r.text()))
          .catch((err) => console.error('[CRON] Loopback Renting sync HTTP call failed:', err.message));
      });
      console.log(`[CRON] Scheduled Renting daily sync at ${hour}:00 (${sched})`);
    } catch (e) {
      console.error(`[CRON] Invalid renting sync cron expression: ${sched}`, e);
    }
  }

  async function initializeRentingSync() {
    try {
      const config = await getRentingConfig();
      if (config && config.auto_sync_enabled) {
        updateRentingSchedules(config.sync_hour ?? 8);
        console.log('[Renting] Cron schedules initialized from DB');
      }
    } catch (err) {
      console.error('[Renting] Failed to initialize Renting cron from DB:', err);
    }
  }

  const handleFetchGmailCsv = async (req: express.Request, res: express.Response) => {
    try {
      let token = req.method === 'POST' ? (req.body?.token || '') : '';
      const authHeader = req.headers.authorization;
      if (!token && authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.substring(7);
      }
      if (!token && req.method === 'GET' && typeof req.query.token === 'string') {
        token = req.query.token;
      }

      token = await getGmailAccessToken(token);
      if (!token) {
        return res.status(401).json({
          success: false,
          error: 'No Google OAuth access token provided. Please sign in with Google or supply a Bearer token.',
        });
      }

      const searchQuery =
        (req.method === 'POST' ? req.body?.q : (req.query.q as string)) ||
        'has:attachment (filename:xlsx OR filename:csv OR filename:xls OR renting)';
      let attachments: any[] = [];
      try {
        attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, 'me');
      } catch (err: any) {
        if (err?.response?.status === 404 || err?.response?.status === 403) {
          attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, 'apraiviabafer@gmail.com');
        } else {
          throw err;
        }
      }

      return res.json({
        success: true,
        email: 'apraiviabafer@gmail.com',
        query: searchQuery,
        count: attachments.length,
        attachments,
      });
    } catch (error: any) {
      console.error('[Gmail Fetch CSV Error]:', error?.response?.data || error?.message || error);
      return res.status(500).json({
        success: false,
        error: error?.response?.data?.error?.message || error?.message || 'Failed to fetch CSV attachments from Gmail',
      });
    }
  };

  app.get('/api/gmail/fetch-csv', verRenting, handleFetchGmailCsv);
  app.post('/api/gmail/fetch-csv', verRenting, handleFetchGmailCsv);

  app.post('/api/renting/upload-csv', verRenting, async (req, res) => {
    try {
      const { csvContent, fileBase64, filename } = req.body || {};
      const inputContent = fileBase64 || csvContent;
      if (!inputContent) {
        return res.status(400).json({ success: false, error: 'Contenido del archivo (XLSX o CSV) es obligatorio' });
      }

      const rows = parseFileBufferToRows(inputContent, filename || 'upload.xlsx');
      if (rows.length === 0) {
        return res.status(400).json({ success: false, error: 'El archivo Excel/CSV no contiene filas válidas' });
      }

      const syncResult = await runWithReqAuth(req, () =>
        replaceRentingVehiclesWithCsvRows(rows, { filename: filename || 'manual_upload.xlsx', subject: 'Carga manual de Excel/CSV Renting' })
      );

      return res.json({
        success: true,
        last_sync: new Date().toISOString(),
        message: `Sincronización completada con éxito. Se han cargado ${syncResult.total} coches de renting (${rows.length - syncResult.total} filas del fichero no se cargan: sin matrícula o sin ninguna cuota).`,
      });
    } catch (err: any) {
      console.error('[Renting Upload File Error]:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Error procesando el archivo de Renting' });
    }
  });

  app.post('/api/renting/sync', verRenting, async (req, res) => {
    try {
      let token = req.body?.gmailToken || req.body?.token || req.headers['x-gmail-token'] || '';
      token = await getGmailAccessToken(token, req);

      if (!token) {
        return res.status(200).json({
          success: false,
          message: "No hay token de autenticación de Gmail configurado. Puedes cargar el archivo Excel (.xlsx) o CSV manualmente con el botón 'Cargar XLSX / CSV Manual'.",
        });
      }

      const searchQuery = 'has:attachment (filename:xlsx OR filename:csv OR filename:xls OR renting)';
      let attachments: any[] = [];
      try {
        attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, 'me');
      } catch (err: any) {
        if ([400, 401, 403, 404].includes(err?.response?.status)) {
          try {
            attachments = await extractCsvAttachmentsFromGmail(token, searchQuery, 'apraiviabafer@gmail.com');
          } catch {
            return res.status(200).json({
              success: false,
              message: "La autenticación con Gmail no está configurada o el token es inválido. Por favor, usa el botón 'Cargar XLSX / CSV Manual'.",
            });
          }
        } else {
          return res.status(200).json({
            success: false,
            message: `Error al acceder a Gmail (${err?.message || 'Token no válido'}). Por favor, usa la carga manual XLSX / CSV.`,
          });
        }
      }

      if (!attachments || attachments.length === 0) {
        return res.json({
          success: false,
          message: 'No se encontraron adjuntos (XLSX/CSV) recientes en Gmail.',
        });
      }

      const latest = attachments[0];
      const rows = parseFileBufferToRows(latest.fileBuffer || latest.csvContent, latest.originalFilename || latest.filename);
      if (rows.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'El adjunto de Gmail (Excel/CSV) no contiene datos parseables',
        });
      }

      const syncResult = await runWithReqAuth(req, () =>
        replaceRentingVehiclesWithCsvRows(rows, { filename: latest.filename, subject: latest.subject })
      );

      return res.json({
        success: true,
        last_sync: new Date().toISOString(),
        message: `Sincronización Gmail completada con éxito desde el archivo: ${latest.filename}. Se han cargado ${syncResult.total} coches de renting (${rows.length - syncResult.total} filas del fichero no se cargan: sin matrícula o sin ninguna cuota).`,
      });
    } catch (err: any) {
      console.error('[Renting Sync Error]:', err?.response?.data || err?.message || err);
      return res.status(500).json({
        success: false,
        error: err?.response?.data?.error?.message || err?.message || 'Error al sincronizar Renting desde Gmail',
      });
    }
  });

  app.post('/api/renting/sync-internal', async (req, res) => {
    if (req.headers['x-internal-cron-secret'] !== internalCronSecret) {
      return res.status(403).json({ success: false, error: 'Acceso denegado a endpoint interno' });
    }
    try {
      await syncRentingData();
      return res.json({ success: true, message: 'Internal renting sync completed successfully.' });
    } catch (err: any) {
      console.error('[Renting Loopback HTTP] Error during syncRentingData:', err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/renting/scrape-photos', verRenting, async (req, res) => {
    try {
      const targetId = String(req.body?.offerId || req.body?.appraisalId || '').trim();
      if (!targetId) {
        return res.status(400).json({ success: false, error: 'Falta el ID de la oferta de renting' });
      }

      const offerSnap = await safeGetDoc('renting_ofertas', targetId, req);
      if (offerSnap.exists) {
        const offerData = offerSnap.data() || {};
        const enlace = offerData.enlace;
        if (!enlace) {
          return res.json({ success: true, message: 'No hay enlace de peritación para este vehículo', photos: [], damagePhotos: [] });
        }
        const scraped = await scrapeAldPeritacion(enlace);
        const fotos = scraped.photos.map((p) => ({ label: p.label, url: p.url }));
        await safeSetDoc('renting_ofertas', targetId, { fotos, ultima_carga: new Date().toISOString() }, { merge: true }, req);
        const { photos: updatedPhotos, damage_photos: updatedDamagePhotos } = buildScrapedPhotosPayload(scraped);
        return res.json({ success: true, photos: updatedPhotos, damage_photos: updatedDamagePhotos, fotos });
      }

      const docSnap = await safeGetDoc('appraisals', targetId, req);
      if (!docSnap.exists) {
        return res.status(404).json({ success: false, error: 'Oferta de renting no encontrada' });
      }

      const data = docSnap.data();
      const enlace = data.car_features?.enlace;
      if (!enlace) {
        return res.json({ success: true, message: 'No hay enlace de peritación para este vehículo', photos: [], damagePhotos: [] });
      }

      const scraped = await scrapeAldPeritacion(enlace);
      const { photos: updatedPhotos, damage_photos: updatedDamagePhotos } = buildScrapedPhotosPayload(scraped);

      await safeUpdateDoc('appraisals', targetId, {
        photos: updatedPhotos,
        damage_photos: updatedDamagePhotos,
        updated_at: new Date(),
      }, req);

      return res.json({
        success: true,
        photos: updatedPhotos,
        damage_photos: updatedDamagePhotos,
      });
    } catch (err: any) {
      console.error('[RENTING-SCRAPE-ERROR]:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/renting/settings', verRenting, async (req, res) => {
    try {
      const config = await getRentingConfig(req);
      const { client_secret, refresh_token, ...safeConfig } = config || {};
      res.json({
        auto_sync_enabled: false,
        sync_hour: 8,
        target_email: 'me',
        sender_email: '',
        last_sync: null,
        total_vehicles: 0,
        filename: null,
        ...safeConfig,
        has_client_secret: Boolean(client_secret),
        has_refresh_token: Boolean(refresh_token),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/renting/settings', requireAdmin, async (req, res) => {
    try {
      const { auto_sync_enabled, sync_hour, target_email, sender_email, refresh_token, client_id, client_secret } = req.body;
      const payload: any = {
        auto_sync_enabled: !!auto_sync_enabled,
        sync_hour: typeof sync_hour === 'number' ? sync_hour : 8,
        target_email: target_email || 'me',
        sender_email: sender_email || '',
        updated_at: new Date(),
      };
      if (refresh_token !== undefined) payload.refresh_token = refresh_token;
      if (client_id !== undefined) payload.client_id = client_id;
      if (client_secret !== undefined) payload.client_secret = client_secret;

      await safeSetDoc('settings', 'renting_config', payload, { merge: true }, req);

      if (auto_sync_enabled) {
        updateRentingSchedules(sync_hour);
      } else if (cronTasks['renting_sync']) {
        cronTasks['renting_sync'].stop();
        delete cronTasks['renting_sync'];
      }

      res.json({ success: true });
    } catch (err: any) {
      console.error('[Renting] FATAL ERROR saving settings:', err);
      res.status(500).json({
        error: 'Error interno al guardar la configuración',
        details: err.message || String(err),
      });
    }
  });

  return {
    getRentingConfig,
    syncRentingData,
    updateRentingSchedules,
    initializeRentingSync,
  };
}
