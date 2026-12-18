import type express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import admin from 'firebase-admin';
import { hasPermission } from '../../lib/permissions.js';
import {
  MAX_PROXIED_IMAGE_BYTES,
  getAllowedImageDomains,
  isPrivateOrMetadataHost,
  getContentTypeForPath,
  sanitizeUploadFileName,
} from '../mediaSecurity.js';

export interface MediaRoutesDeps {
  bucket: any;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  saveFileWithFallback: (fileName: string, base64Data: string, contentType: string) => Promise<string>;
}

export async function getImageBase64(input: string | null | undefined): Promise<string | null> {
  if (!input) {
    return null;
  }
  if (input.startsWith('data:image')) {
    return input.split(',')[1];
  }
  if (input.startsWith('http') || input.startsWith('/api/')) {
    const port = process.env.PORT || 3000;
    const fetchUrl = input.startsWith('/api/') ? `http://127.0.0.1:${port}${input}` : input;
    try {
      const res = await fetch(fetchUrl);
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        return Buffer.from(buffer).toString('base64');
      } else {
        console.warn('[getImageBase64] fetch failed for URL:', fetchUrl, 'status:', res.status);
      }
    } catch (e: any) {
      console.error('Error downloading image for Gemini:', e.message);
    }
  }
  if (input.length > 100 && !input.startsWith('http') && !input.includes(' ')) {
    return input;
  }
  return null;
}

export async function getOrGenerateShowroomImageBuffer(typeStr: string): Promise<{ buffer: Buffer; contentType: string }> {
  let fileName = 'showroom.jpg';
  let fallbackSvg = `<svg width="1200" height="750" viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#18181b"/><text x="50%" y="50%" font-family="sans-serif" font-size="48" font-weight="bold" fill="#ffffff" text-anchor="middle">EXPOSICIÓN PRINCIPAL</text></svg>`;

  if (typeStr === 'toyota') {
    fileName = 'showroom_toyota.jpg';
    fallbackSvg = `<svg width="1200" height="750" viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="w" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#18181c"/><stop offset="60%" stop-color="#282830"/><stop offset="100%" stop-color="#3a3a46"/></linearGradient><linearGradient id="f" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#1a1a20"/><stop offset="30%" stop-color="#121216"/><stop offset="100%" stop-color="#0a0a0d"/></linearGradient><radialGradient id="s" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#eb0a1e" stop-opacity="0.35"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient><linearGradient id="r" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#eb0a1e" stop-opacity="0"/><stop offset="50%" stop-color="#eb0a1e" stop-opacity="0.8"/><stop offset="100%" stop-color="#eb0a1e" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="420" fill="url(#w)"/><rect x="0" y="416" width="1200" height="8" fill="url(#r)"/><rect y="420" width="1200" height="330" fill="url(#f)"/><g stroke="#ffffff" stroke-opacity="0.05" stroke-width="1"><line x1="600" y1="420" x2="-200" y2="750"/><line x1="600" y1="420" x2="200" y2="750"/><line x1="600" y1="420" x2="600" y2="750"/><line x1="600" y1="420" x2="1000" y2="750"/><line x1="600" y1="420" x2="1400" y2="750"/></g><ellipse cx="600" cy="580" rx="420" ry="120" fill="url(#s)"/><text x="600" y="240" font-family="system-ui, sans-serif" font-size="64" font-weight="900" fill="#ffffff" fill-opacity="0.06" text-anchor="middle" letter-spacing="12">EXPOSICIÓN TOYOTA</text><text x="600" y="280" font-family="system-ui, sans-serif" font-size="18" font-weight="700" fill="#eb0a1e" fill-opacity="0.4" text-anchor="middle" letter-spacing="6">SELLO OFICIAL TOYOTA</text></svg>`;
  } else if (typeStr === 'lexus_cero') {
    fileName = 'showroom_lexus_cero.jpg';
    fallbackSvg = `<svg width="1200" height="750" viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="cw" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#070c14"/><stop offset="60%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient><linearGradient id="cf" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0f172a"/><stop offset="30%" stop-color="#090d16"/><stop offset="100%" stop-color="#020617"/></linearGradient><radialGradient id="cs" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#0284c7" stop-opacity="0.4"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient><linearGradient id="ca" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0"/><stop offset="50%" stop-color="#38bdf8" stop-opacity="0.85"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="400" fill="url(#cw)"/><rect x="0" y="396" width="1200" height="6" fill="url(#ca)"/><rect y="400" width="1200" height="350" fill="url(#cf)"/><g stroke="#38bdf8" stroke-opacity="0.08" stroke-width="1"><line x1="600" y1="400" x2="-200" y2="750"/><line x1="600" y1="400" x2="200" y2="750"/><line x1="600" y1="400" x2="600" y2="750"/><line x1="600" y1="400" x2="1000" y2="750"/><line x1="600" y1="400" x2="1400" y2="750"/></g><ellipse cx="600" cy="570" rx="440" ry="120" fill="url(#cs)"/><text x="600" y="220" font-family="system-ui, sans-serif" font-size="58" font-weight="900" fill="#ffffff" fill-opacity="0.07" text-anchor="middle" letter-spacing="14">LEXUS CERO</text><text x="600" y="260" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#38bdf8" fill-opacity="0.5" text-anchor="middle" letter-spacing="6">SELLO AMBIENTAL CERO EMISIONES</text></svg>`;
  } else if (typeStr === 'lexus_eco') {
    fileName = 'showroom_lexus_eco.jpg';
    fallbackSvg = `<svg width="1200" height="750" viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="ew" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#021a10"/><stop offset="60%" stop-color="#064e3b"/><stop offset="100%" stop-color="#047857"/></linearGradient><linearGradient id="ef" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#064e3b"/><stop offset="30%" stop-color="#022c22"/><stop offset="100%" stop-color="#011711"/></linearGradient><radialGradient id="es" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#34d399" stop-opacity="0.4"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient><linearGradient id="ea" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#34d399" stop-opacity="0"/><stop offset="50%" stop-color="#34d399" stop-opacity="0.9"/><stop offset="100%" stop-color="#34d399" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="400" fill="url(#ew)"/><rect x="0" y="396" width="1200" height="6" fill="url(#ea)"/><rect y="400" width="1200" height="350" fill="url(#ef)"/><g stroke="#34d399" stroke-opacity="0.08" stroke-width="1"><line x1="600" y1="400" x2="-200" y2="750"/><line x1="600" y1="400" x2="200" y2="750"/><line x1="600" y1="400" x2="600" y2="750"/><line x1="600" y1="400" x2="1000" y2="750"/><line x1="600" y1="400" x2="1400" y2="750"/></g><ellipse cx="600" cy="570" rx="440" ry="120" fill="url(#es)"/><text x="600" y="220" font-family="system-ui, sans-serif" font-size="58" font-weight="900" fill="#ffffff" fill-opacity="0.07" text-anchor="middle" letter-spacing="14">LEXUS ECO</text><text x="600" y="260" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#34d399" fill-opacity="0.5" text-anchor="middle" letter-spacing="6">SELLO AMBIENTAL ECO HÍBRIDO</text></svg>`;
  }

  const assetsDir = path.join(process.cwd(), 'assets');
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }

  const localPath = path.join(assetsDir, fileName);

  if (fs.existsSync(localPath) && fs.statSync(localPath).size > 1000) {
    try {
      const existingBuffer = fs.readFileSync(localPath);
      const meta = await sharp(existingBuffer).metadata();
      let contentType = 'image/jpeg';
      if (meta.format === 'png') contentType = 'image/png';
      else if (meta.format === 'webp') contentType = 'image/webp';
      return { buffer: existingBuffer, contentType };
    } catch {
      console.warn(`[SHOWROOM-BG] File on disk ${fileName} is corrupt or unparseable. Regenerating...`);
    }
  }

  let finalBuffer: Buffer;
  try {
    finalBuffer = await sharp(Buffer.from(fallbackSvg)).jpeg({ quality: 95 }).toBuffer();
  } catch (err) {
    console.error(`[SHOWROOM-BG] Error creating SVG buffer for ${fileName}:`, err);
    finalBuffer = await sharp({
      create: {
        width: 1200,
        height: 750,
        channels: 3,
        background: { r: 24, g: 24, b: 27 }
      }
    }).jpeg().toBuffer();
  }

  try {
    fs.writeFileSync(localPath, finalBuffer);
    console.log(`[SHOWROOM-BG] Successfully saved verified image ${fileName} (${finalBuffer.length} bytes)`);
  } catch (writeErr) {
    console.error(`[SHOWROOM-BG] Failed to write ${fileName} to disk:`, writeErr);
  }

  return { buffer: finalBuffer, contentType: 'image/jpeg' };
}

export function registerMediaRoutes(app: express.Express, deps: MediaRoutesDeps): void {
  const { bucket, safeGetDoc, saveFileWithFallback } = deps;

  app.get('/api/gemini/proxy-external-image', async (req, res) => {
    try {
      const { url } = req.query;
      if (!url || typeof url !== 'string') {
        return res.status(400).send('Falta la URL de la imagen');
      }

      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        return res.status(400).send('URL inválida (debe empezar con http/https)');
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
          return res.status(400).send('Protocolo no permitido');
        }
        if (parsedUrl.username || parsedUrl.password) {
          return res.status(403).send('Credenciales en URL no permitidas');
        }
        if (parsedUrl.port && parsedUrl.port !== '80' && parsedUrl.port !== '443') {
          return res.status(403).send('Puerto no permitido');
        }

        const host = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
        if (isPrivateOrMetadataHost(host)) {
          console.warn(`Blocked external image proxy request for private/metadata host: ${host}`);
          return res.status(403).send('Dirección de red privada no permitida');
        }

        const allowedDomains = getAllowedImageDomains();
        if (!allowedDomains.includes(host)) {
          console.warn(`Blocked external image proxy request for non-allowlisted domain: ${host}`);
          return res.status(403).send('Dominio de imagen no permitido');
        }
      } catch {
        return res.status(400).send('URL malformada');
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const imgResponse = await fetch(parsedUrl.toString(), {
        signal: controller.signal,
        redirect: 'manual',
      });
      clearTimeout(timeoutId);

      if (imgResponse.status >= 300 && imgResponse.status < 400) {
        console.warn(`Blocked redirect (${imgResponse.status}) in external image proxy for: ${parsedUrl.hostname}`);
        return res.status(403).send('Redirecciones no permitidas en el proxy de imágenes');
      }

      if (!imgResponse.ok) {
        throw new Error(`Failed to fetch image: ${imgResponse.statusText} (status: ${imgResponse.status})`);
      }

      const rawContentType = (imgResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!rawContentType || !rawContentType.startsWith('image/') || rawContentType === 'image/svg+xml') {
        console.warn(`Blocked non-image content-type in proxy: ${rawContentType || '(empty)'}`);
        return res.status(415).send('El recurso remoto no es una imagen válida');
      }

      const contentLengthHeader = Number(imgResponse.headers.get('content-length') || 0);
      if (contentLengthHeader > MAX_PROXIED_IMAGE_BYTES) {
        return res.status(413).send('La imagen remota supera el tamaño máximo permitido');
      }

      const arrayBuffer = await imgResponse.arrayBuffer();
      if (arrayBuffer.byteLength > MAX_PROXIED_IMAGE_BYTES) {
        return res.status(413).send('La imagen remota supera el tamaño máximo permitido');
      }
      const buffer = Buffer.from(arrayBuffer);

      res.setHeader('Content-Type', rawContentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      res.send(buffer);
    } catch (err: any) {
      console.error('Error inside proxy-external-image endpoint:', err);
      res.status(500).send('Error al intermediar la imagen remota');
    }
  });

  app.get('/api/gemini/showroom-bg', async (req, res) => {
    try {
      const type = (req.query.type as string) || 'default';
      const { buffer, contentType } = await getOrGenerateShowroomImageBuffer(type);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.send(buffer);
    } catch (err) {
      console.error('[SHOWROOM-BG] Error serving showroom background:', err);
      try {
        const emergencySvg = `<svg width="800" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1e293b"/><text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="24" text-anchor="middle">Showroom Background</text></svg>`;
        const fallbackJpeg = await sharp(Buffer.from(emergencySvg)).jpeg().toBuffer();
        res.setHeader('Content-Type', 'image/jpeg');
        return res.send(fallbackJpeg);
      } catch {
        res.status(500).send('Error al servir imagen de fondo');
      }
    }
  });

  app.get('/api/gemini/view-image', async (req, res) => {
    try {
      const { path: rawPath } = req.query;
      if (!rawPath || typeof rawPath !== 'string') {
        return res.status(400).send('El parámetro path es requerido.');
      }
      if (rawPath.includes('..') || rawPath.includes('\\') || rawPath.includes('\0')) {
        return res.status(400).send('Ruta de archivo no válida.');
      }
      const safePath = rawPath.replace(/^\/+/, '');
      if (!safePath) {
        return res.status(400).send('Ruta de archivo no válida.');
      }

      const isProtectedDocument = safePath.startsWith('informes_carfax/') || safePath.toLowerCase().endsWith('.pdf');
      if (isProtectedDocument) {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          return res.status(401).json({ error: 'No autorizado: Se requiere autenticación para acceder a este documento.' });
        }
        if (!admin.apps.length) {
          return res.status(503).json({ error: 'Servicio de autenticación no disponible' });
        }
        const idToken = authHeader.split('Bearer ')[1];
        let decodedToken: any;
        try {
          decodedToken = await admin.auth().verifyIdToken(idToken);
        } catch {
          return res.status(401).json({ error: 'No autorizado: Token inválido o expirado' });
        }
        (req as any).user = decodedToken;
        (req as any).idToken = idToken;
        const [userDoc, permDoc] = await Promise.all([
          safeGetDoc('users', decodedToken.uid, req),
          safeGetDoc('settings', 'role_permissions', req),
        ]);
        const role = userDoc.exists ? userDoc.data()?.role : undefined;
        if (!hasPermission(permDoc.exists ? permDoc.data() : null, role, 'view_carfax')) {
          return res.status(403).json({ error: 'Permisos insuficientes para ver informes CARFAX' });
        }
      }

      const justFileName = path.basename(safePath);
      const uploadsDir = path.resolve(process.cwd(), 'assets', 'uploads');
      const localPath = path.resolve(uploadsDir, justFileName);
      const isLocalPathSafe = localPath.startsWith(uploadsDir + path.sep);

      const contentType = getContentTypeForPath(safePath);
      const cacheControlHeader = isProtectedDocument ? 'private, no-store' : 'public, max-age=31536000';

      if (isLocalPathSafe && fs.existsSync(localPath)) {
        res.setHeader('Content-Type', contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', cacheControlHeader);
        return fs.createReadStream(localPath).pipe(res);
      }
      const file = bucket.file(safePath);

      const [exists] = await file.exists();
      if (!exists) {
        return res.status(404).send('El archivo solicitado no existe.');
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', cacheControlHeader);
      file.createReadStream()
        .on('error', (err: any) => {
          console.error('Error reading file stream from bucket:', err);
          if (!res.headersSent) {
            res.status(500).send('Error al leer el archivo desde el bucket');
          }
        })
        .pipe(res);
    } catch (err: any) {
      console.error('Error inside view-image proxy:', err);
      if (!res.headersSent) {
        res.status(500).send('Error de servidor al servir el archivo');
      }
    }
  });

  app.post('/api/gemini/upload-photo', async (req, res) => {
    try {
      const { base64Image, fileName: requestedFileName } = req.body;
      if (!base64Image) {
        return res.status(400).json({ error: 'La imagen base64 es requerida.' });
      }

      const base64Data = base64Image.split(',')[1] || base64Image;
      const contentTypeMatch = base64Image.match(/^data:([^;]+);base64,/);
      const contentType = contentTypeMatch ? contentTypeMatch[1] : 'image/jpeg';
      const ext = (contentType.split('/')[1] || 'jpg').replace(/[^a-zA-Z0-9]/g, '') || 'jpg';

      const uniqueId = crypto.randomBytes(4).toString('hex');
      const fallbackName = `uploads/photo-${Date.now()}-${uniqueId}.${ext}`;
      const sanitized = sanitizeUploadFileName(requestedFileName, fallbackName);
      if (sanitized.error || !sanitized.fileName) {
        return res.status(400).json({ error: sanitized.error || 'Nombre de archivo no válido.' });
      }
      const fileName = sanitized.fileName;

      const publicUrl = await saveFileWithFallback(fileName, base64Data, contentType);

      res.json({ success: true, url: publicUrl });
    } catch (error: any) {
      console.error('Error inside upload-photo endpoint:', error);
      res.status(500).json({ error: error?.message || 'No se pudo subir la foto a Cloud Storage.' });
    }
  });
}
