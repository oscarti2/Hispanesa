import type express from 'express';
import axios from 'axios';
import * as stockPhotosService from '../stockPhotosService.js';
import * as stockPackAiService from '../stockPackAiService.js';
import {
  hasConfiguredAiBackend,
  SURGICAL_IMAGE_MODEL,
  PRECISION_IMAGE_MODEL,
  PRO_IMAGE_MODEL,
} from '../aiClient.js';

export interface StockPhotosRoutesDeps {
  bucket: any;
  ai: any;
  requireAdmin: express.RequestHandler;
  requireStockPackAiAccess?: express.RequestHandler;
  requireAdminOrStockAiUpload?: express.RequestHandler;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: any, reqOverride?: any) => Promise<void>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
}

export function registerStockPhotosRoutes(app: express.Express, deps: StockPhotosRoutesDeps): void {
  const { bucket, ai, requireAdmin, runWithReqAuth, safeGetDocs, safeSetDoc, safeUpdateDoc } = deps;
  const requireStockAi = deps.requireStockPackAiAccess || requireAdmin;
  const requireUploadAccess = deps.requireAdminOrStockAiUpload || requireAdmin;

// ==================== ENDPOINTS DE FOTOS DE STOCK (GCS) ====================

app.get("/api/stock-photos/catalog", async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const catalog = await stockPhotosService.getStockPhotosCatalog(bucket, forceRefresh);
    res.json({ success: true, catalog });
  } catch (error: any) {
    console.error("[Stock Photos] Error fetching catalog:", error);
    res.status(500).json({ error: error?.message || "Error al obtener el catálogo de fotos de stock." });
  }
});

app.get("/api/stock-photos/photos", async (req, res) => {
  try {
    const { dirPath, excludeOdometer } = req.query;
    if (!dirPath || typeof dirPath !== 'string') {
      return res.status(400).json({ error: "El parámetro dirPath es requerido." });
    }
    const shouldExcludeOdometer = excludeOdometer !== 'false';
    const photos = await stockPhotosService.getPackPhotos(bucket, dirPath, shouldExcludeOdometer);
    res.json({ success: true, photos });
  } catch (error: any) {
    console.error("[Stock Photos] Error fetching pack photos:", error);
    res.status(500).json({ error: error?.message || "Error al obtener las fotos del lote." });
  }
});

app.post("/api/stock-photos/suggest", async (req, res) => {
  try {
    const { brand, model, year, reg_date, trim_level, color } = req.body || {};
    const catalog = await stockPhotosService.getStockPhotosCatalog(bucket);
    const result = stockPhotosService.suggestStockPack(catalog.packs, {
      brand,
      model,
      year,
      reg_date,
      trim_level,
      color,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Photos] Error suggesting pack:", error);
    res.status(500).json({ error: error?.message || "Error al sugerir lote de fotos de stock." });
  }
});

app.post("/api/stock-photos/upload", requireUploadAccess, async (req, res) => {
  try {
    const { marca, modelo, anio, version, color, files } = req.body || {};
    if (!marca || !modelo || !version || !color) {
      return res.status(400).json({
        error: "Los campos Marca, Modelo, Versión y Color son obligatorios y deben estar en mayúsculas.",
      });
    }
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: "Debe incluir al menos un archivo de imagen en base64." });
    }

    const processedFiles: Array<{ fileName: string; buffer: Buffer; contentType: string; tag?: string }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f.base64) continue;
      const base64Data = f.base64.split(",")[1] || f.base64;
      const contentTypeMatch = f.base64.match(/^data:([^;]+);base64,/);
      const contentType = f.contentType || (contentTypeMatch ? contentTypeMatch[1] : "image/jpeg");
      const ext = contentType.split("/")[1] || "jpg";
      const fileName = f.fileName || `foto_${String(i + 1).padStart(2, '0')}.${ext}`;

      processedFiles.push({
        fileName,
        buffer: Buffer.from(base64Data, 'base64'),
        contentType,
        tag: f.tag,
      });
    }

    if (processedFiles.length === 0) {
      return res.status(400).json({ error: "No se encontraron imágenes válidas para subir." });
    }

    const result = await stockPhotosService.uploadStockPackPhotos(bucket, {
      marca,
      modelo,
      anio: anio || 'TODOS',
      version,
      color,
      files: processedFiles,
    });

    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Photos] Error uploading stock pack:", error);
    res.status(500).json({ error: error?.message || "Error al subir lote de fotos de stock." });
  }
});

app.post("/api/stock-photos/save-pack-order", requireAdmin, async (req, res) => {
  try {
    const { dirPath, orderedFileNames } = req.body || {};
    if (!dirPath || !Array.isArray(orderedFileNames)) {
      return res.status(400).json({ error: "Los parámetros dirPath y orderedFileNames son obligatorios." });
    }
    const updatedPhotos = await stockPhotosService.savePackCustomOrder(bucket, dirPath, orderedFileNames);
    res.json({ success: true, dirPath, photos: updatedPhotos });
  } catch (error: any) {
    console.error("[Stock Photos] Error saving pack custom order:", error);
    res.status(500).json({ error: error?.message || "Error al guardar el orden de las fotos de stock." });
  }
});

// Añadir fotos a un lote que ya existe (la subida de un lote nuevo es /upload)
app.post("/api/stock-photos/add-photos", requireAdmin, async (req, res) => {
  try {
    const { dirPath, files } = req.body || {};
    let dir: string;
    try {
      dir = stockPhotosService.validarDirLote(dirPath);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: "Debe incluir al menos una imagen en base64." });
    }
    const procesadas: Array<{ buffer: Buffer; contentType: string; fileName?: string; tag?: string }> = [];
    for (const f of files) {
      if (!f?.base64) continue;
      const base64Data = String(f.base64).split(",")[1] || String(f.base64);
      const tipo = String(f.base64).match(/^data:([^;]+);base64,/)?.[1];
      const contentType = f.contentType || tipo || "image/jpeg";
      if (!String(contentType).startsWith("image/")) continue;
      procesadas.push({ buffer: Buffer.from(base64Data, "base64"), contentType, fileName: f.fileName, tag: f.tag });
    }
    if (procesadas.length === 0) {
      return res.status(400).json({ error: "No se encontraron imágenes válidas para añadir." });
    }
    const result = await stockPhotosService.addPackPhotos(bucket, dir, procesadas);
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Photos] Error adding photos to pack:", error);
    res.status(500).json({ error: error?.message || "Error al añadir las fotos al lote." });
  }
});

// Quitar una foto de un lote. Si algún coche la usa tal cual, se avisa (409) y solo se borra con force:true.
app.post("/api/stock-photos/delete-photo", requireAdmin, async (req, res) => {
  try {
    const { dirPath, fileName, force } = req.body || {};
    let dir: string;
    let nombre: string;
    try {
      dir = stockPhotosService.validarDirLote(dirPath);
      nombre = stockPhotosService.validarNombreFoto(fileName);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }
    if (force !== true) {
      const [vehiclesSnap, appraisalsSnap] = await runWithReqAuth(req, () =>
        Promise.all([
          safeGetDocs("vehicles", undefined, req, ['plate', 'photos', 'maquetadas', 'exposition_photos']).catch(() => ({ docs: [] })),
          safeGetDocs("appraisals", undefined, req, ['plate', 'photos']).catch(() => ({ docs: [] })),
        ])
      );
      const usadaPor = stockPhotosService.cochesQueUsanFoto([...vehiclesSnap.docs, ...appraisalsSnap.docs], `${dir}/${nombre}`);
      if (usadaPor.length > 0) {
        return res.status(409).json({
          error: `La usan ${usadaPor.length} coche(s): si la borras, dejarán de verse en su ficha y en los feeds.`,
          code: "FOTO_EN_USO",
          count: usadaPor.length,
          usedBy: usadaPor.slice(0, 20),
        });
      }
    }
    const result = await stockPhotosService.deletePackPhoto(bucket, dir, nombre);
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Photos] Error deleting pack photo:", error);
    res.status(500).json({ error: error?.message || "Error al borrar la foto del lote." });
  }
});

// Editar metadatos de un lote existente (marca, modelo, año, versión, color) moviendo sus fotos en GCS
app.post("/api/stock-photos/update-pack", requireAdmin, async (req, res) => {
  try {
    const { dirPath, marca, modelo, anio, version, color } = req.body || {};
    let dir: string;
    try {
      dir = stockPhotosService.validarDirLote(dirPath);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }
    if (!marca || !modelo || !version || !color) {
      return res.status(400).json({
        error: "Los campos Marca, Modelo, Versión y Color son obligatorios.",
      });
    }

    const result = await stockPhotosService.updateStockPackMetadata(bucket, dir, {
      marca,
      modelo,
      anio: anio || "TODOS",
      version,
      color,
    });

    // Actualizar referencias en fichas si cambió la ruta del lote
    let syncWarning: string | undefined;
    if (result.dirPath !== result.oldDirPath) {
      try {
        await runWithReqAuth(req, async () => {
          const oldEncoded = encodeURIComponent(result.oldDirPath);
          const newEncoded = encodeURIComponent(result.dirPath);
          const rewriteUrl = (url: any) => {
            if (typeof url !== "string") return url;
            if (url.includes(oldEncoded)) return url.split(oldEncoded).join(newEncoded);
            if (url.includes(result.oldDirPath)) return url.split(result.oldDirPath).join(result.dirPath);
            return url;
          };

          for (const colName of ["vehicles", "appraisals"] as const) {
            const coches = await safeGetDocs(colName, undefined, req, ['plate', 'photos', 'maquetadas', 'exposition_photos']).catch(() => ({ docs: [] }));
            for (const docSnap of coches.docs) {
              const data = docSnap.data();
              let changed = false;
              const patch: Record<string, any> = {};
              for (const field of ["maquetadas", "exposition_photos", "photos"] as const) {
                if (Array.isArray(data?.[field])) {
                  let fieldChanged = false;
                  const updatedList = data[field].map((item: any) => {
                    if (!item || typeof item !== "object") return item;
                    const nextUrl = rewriteUrl(item.url);
                    const nextPackPath =
                      item.stockPackPath === result.oldDirPath ? result.dirPath : item.stockPackPath;
                    if (nextUrl !== item.url || nextPackPath !== item.stockPackPath) {
                      changed = true;
                      fieldChanged = true;
                      return { ...item, url: nextUrl, ...(nextPackPath !== undefined ? { stockPackPath: nextPackPath } : {}) };
                    }
                    return item;
                  });
                  if (fieldChanged) patch[field] = updatedList;
                }
              }
              if (changed && Object.keys(patch).length > 0) {
                await safeUpdateDoc(colName, docSnap.id, patch, req);
              }
            }
          }
        });
      } catch (syncErr: any) {
        console.warn("[Stock Photos] Could not rewrite vehicle photo URLs after pack rename:", syncErr);
        syncWarning = syncErr?.message || "No se pudieron actualizar todas las referencias en fichas de vehículos.";
      }
    }

    res.json({ success: true, ...result, ...(syncWarning ? { syncWarning } : {}) });
  } catch (error: any) {
    if (error?.code === "LOTE_YA_EXISTE") {
      return res.status(409).json({ error: error.message, code: error.code });
    }
    console.error("[Stock Photos] Error updating stock pack:", error);
    res.status(500).json({ error: error?.message || "Error al actualizar el lote de fotos de stock." });
  }
});

// Duplicar un lote completo de fotos de stock hacia otra Marca/Modelo/Año/Versión/Color
app.post("/api/stock-photos/duplicate-pack", requireAdmin, async (req, res) => {
  try {
    const { sourceDirPath, marca, modelo, anio, version, color } = req.body || {};
    let dir: string;
    try {
      dir = stockPhotosService.validarDirLote(sourceDirPath);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }
    if (!marca || !modelo || !version || !color) {
      return res.status(400).json({
        error: "Los campos Marca, Modelo, Versión y Color son obligatorios.",
      });
    }

    const result = await stockPhotosService.duplicateStockPack(bucket, dir, {
      marca,
      modelo,
      anio: anio || "TODOS",
      version,
      color,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (error?.code === "LOTE_YA_EXISTE") {
      return res.status(409).json({ error: error.message, code: error.code });
    }
    if (error?.message?.includes("modificar al menos un campo")) {
      return res.status(400).json({ error: error.message });
    }
    console.error("[Stock Photos] Error duplicating stock pack:", error);
    res.status(500).json({ error: error?.message || "Error al duplicar el lote de fotos de stock." });
  }
});

// Editar una foto concreta dentro de un lote (reemplazar imagen y/o cambiar su etiqueta)
app.post("/api/stock-photos/edit-photo", requireAdmin, async (req, res) => {
  try {
    const { dirPath, fileName, base64, contentType, newTag } = req.body || {};
    let dir: string;
    let nombre: string;
    try {
      dir = stockPhotosService.validarDirLote(dirPath);
      nombre = stockPhotosService.validarNombreFoto(fileName);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }

    let buffer: Buffer | undefined;
    let resolvedType: string | undefined = contentType;
    if (base64) {
      const base64Data = String(base64).split(",")[1] || String(base64);
      const tipo = String(base64).match(/^data:([^;]+);base64,/)?.[1];
      resolvedType = contentType || tipo || "image/jpeg";
      if (!String(resolvedType).startsWith("image/")) {
        return res.status(400).json({ error: "El archivo debe ser una imagen válida." });
      }
      buffer = Buffer.from(base64Data, "base64");
    }

    if (!buffer && (!newTag || !String(newTag).trim())) {
      return res.status(400).json({ error: "Debes enviar una nueva imagen o una nueva etiqueta." });
    }

    const result = await stockPhotosService.editPackPhoto(bucket, dir, nombre, {
      buffer,
      contentType: resolvedType,
      newTag,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Photos] Error editing pack photo:", error);
    res.status(500).json({ error: error?.message || "Error al editar la foto del lote." });
  }
});

// Eliminar un lote completo de fotos de stock. Si algún coche usa fotos del lote, avisa (409) y solo borra con force:true.
app.post("/api/stock-photos/delete-pack", requireAdmin, async (req, res) => {
  try {
    const { dirPath, force } = req.body || {};
    let dir: string;
    try {
      dir = stockPhotosService.validarDirLote(dirPath);
    } catch (e: any) {
      return res.status(400).json({ error: e.message });
    }
    if (force !== true) {
      const [vehiclesSnap, appraisalsSnap] = await runWithReqAuth(req, () =>
        Promise.all([
          safeGetDocs("vehicles", undefined, req, ['plate', 'photos', 'maquetadas', 'exposition_photos']).catch(() => ({ docs: [] })),
          safeGetDocs("appraisals", undefined, req, ['plate', 'photos']).catch(() => ({ docs: [] })),
        ])
      );
      const usadaPor = stockPhotosService.cochesQueUsanLote([...vehiclesSnap.docs, ...appraisalsSnap.docs], dir);
      if (usadaPor.length > 0) {
        return res.status(409).json({
          error: `Hay ${usadaPor.length} coche(s) usando fotos de este lote: si lo eliminas, podrían perder las imágenes asociadas.`,
          code: "LOTE_EN_USO",
          count: usadaPor.length,
          usedBy: usadaPor.slice(0, 20),
        });
      }
    }
    const result = await stockPhotosService.deleteStockPack(bucket, dir);
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (error?.message?.includes("no existe")) {
      return res.status(404).json({ error: error.message });
    }
    console.error("[Stock Photos] Error deleting stock pack:", error);
    res.status(500).json({ error: error?.message || "Error al eliminar el lote de fotos de stock." });
  }
});

app.post("/api/stock-photos/replace-plate", async (req, res) => {
  try {
    const { imageUrl, imageBase64, brand, plate, photoTag } = req.body || {};
    if (!brand) {
      return res.status(400).json({ error: "El campo brand es requerido." });
    }

    console.log(`[AI Plate Replacement] Request received - Brand: ${brand}, Plate: ${plate}, Tag: ${photoTag}`);

    // Filtro rápido: tomas de interior, detalles o cuentakilómetros donde NUNCA hay matrícula
    const tagUpper = (photoTag || '').trim().toUpperCase();
    if (
      tagUpper.includes('INTERIOR') ||
      tagUpper.includes('SALPICADERO') ||
      tagUpper.includes('ASIENTOS') ||
      tagUpper.includes('LLANTA') ||
      tagUpper.includes('RUEDA') ||
      tagUpper.includes('CUENTAKIL') ||
      tagUpper.includes('TAC') ||
      stockPhotosService.isOdometerPhoto(tagUpper)
    ) {
      console.log(`[AI Plate Replacement] Tag "${photoTag}" indicates interior/detail without plates. OMITTING edit.`);
      return res.json({
        success: true,
        url: imageUrl || '',
        omitted: true,
        action: 'OMIT',
        reason: 'interior_or_detail_no_plate',
      });
    }

    let imgBuffer: Buffer | null = null;
    let mimeType = 'image/jpeg';

    if (imageBase64) {
      const match = imageBase64.match(/^data:([^;]+);base64,/);
      if (match) mimeType = match[1];
      const pureBase64 = imageBase64.split(",")[1] || imageBase64;
      imgBuffer = Buffer.from(pureBase64, 'base64');
    } else if (imageUrl && typeof imageUrl === 'string') {
      if (imageUrl.includes("path=")) {
        const parts = imageUrl.split("path=");
        if (parts[1]) {
          const gcsPath = decodeURIComponent(parts[1].split("&")[0]);
          try {
            console.log(`[AI Plate Replacement] Downloading source image from GCS: ${gcsPath}`);
            const [fileContent] = await bucket.file(gcsPath).download();
            imgBuffer = fileContent;
            if (gcsPath.endsWith('.png')) mimeType = 'image/png';
            else if (gcsPath.endsWith('.webp')) mimeType = 'image/webp';
          } catch (dlErr: any) {
            console.warn(`[AI Plate Replacement] GCS download failed for ${gcsPath}:`, dlErr?.message || dlErr);
          }
        }
      }

      if (!imgBuffer && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://"))) {
        try {
          console.log(`[AI Plate Replacement] Downloading source image via HTTP: ${imageUrl}`);
          const httpRes = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 10000 });
          imgBuffer = Buffer.from(httpRes.data);
          const contentType = httpRes.headers['content-type'];
          if (typeof contentType === 'string') mimeType = contentType;
        } catch (httpErr: any) {
          console.warn(`[AI Plate Replacement] HTTP download failed for ${imageUrl}:`, httpErr?.message || httpErr);
        }
      }
    }

    if (!imgBuffer) {
      console.warn("[AI Plate Replacement] Could not obtain image buffer for AI plate processing. Returning original URL.");
      return res.json({
        success: true,
        url: imageUrl || '',
        omitted: true,
        reason: 'image_buffer_unavailable',
        fallback: true,
      });
    }

    const hasAiBackend = hasConfiguredAiBackend(ai);

    // Paso 1: Detección con Gemini Vision
    let visionAnalysis: stockPhotosService.PlateVisionAnalysis | null = null;
    if (hasAiBackend) {
      visionAnalysis = await stockPhotosService.detectLicensePlateWithAi(ai, imgBuffer, mimeType, brand);
      console.log(`[AI Plate Replacement] Vision analysis result:`, visionAnalysis);
    }

    // Heurística de respaldo si no hay conexión o falló el modelo de visión
    if (!visionAnalysis) {
      const isRear =
        tagUpper.includes('TRASERA') ||
        tagUpper.includes('POSTERIOR') ||
        tagUpper.includes('REAR') ||
        tagUpper.includes('MALETERO') ||
        tagUpper.includes('04') ||
        tagUpper.includes('05');
      const isFront =
        tagUpper.includes('FRONTAL') ||
        tagUpper.includes('DELANTERA') ||
        tagUpper.includes('01') ||
        tagUpper.includes('02');

      if (hasAiBackend && !isFront && !isRear) {
        console.warn(`[AI Plate Replacement] Vision analysis failed and tag "${photoTag || ''}" is ambiguous. Failing closed.`);
        return res.json({
          success: true,
          url: imageUrl || '',
          omitted: false,
          plateVerified: false,
          fallback: true,
          attempts: 0,
          error: 'No se pudo analizar la fotografía con IA para detectar la matrícula.',
        });
      }

      visionAnalysis = {
        hasPlate: isFront || isRear,
        platePosition: isRear ? 'REAR' : (isFront ? 'FRONT' : 'NONE'),
        currentText: '',
        alreadyHasDealerText: false,
        hasPlateFrameAd: true,
      };
    }

    // Paso 2: Evaluar la directiva del usuario
    // - Si no se ve matrícula: OMITIR
    // - Si se ve delantera: si ya tiene toyota/lexus ocasión limpio OMITIR, sino poner con IA
    // - Si se ve trasera: poner la matrícula del coche y quitar portaplacas
    const decision = stockPhotosService.evaluatePlateReplacementDecision({
      brand,
      vehiclePlate: plate || '',
      analysis: visionAnalysis,
    });

    console.log(`[AI Plate Replacement] Directiva evaluada: ${decision.action} (${decision.reason})`);

    // Si la directiva es OMIT: NO EDITAR. Conservar la foto original al 100%
    if (decision.action === 'OMIT') {
      return res.json({
        success: true,
        url: imageUrl || '',
        omitted: true,
        action: 'OMIT',
        reason: decision.reason,
      });
    }

    // Fallback simulado solo si no hay ningún backend de IA configurado (ni Vertex ni API Key)
    if (!hasAiBackend) {
      return res.json({
        success: true,
        url: imageUrl || '',
        plateText: decision.targetPlateText,
        isDealerPlate: decision.isDealerPlate,
        isFront: decision.isFront,
        action: decision.action,
        simulated: true,
      });
    }

    // Paso 3: Sustitución quirúrgica de la matrícula con IA (sin alterar nada más)
    // Con bucle de hasta 3 intentos (3 retries) y verificación con IA
    const MAX_RETRIES = 3;
    let finalBase64 = "";
    let plateVerified = false;
    let verificationReason = "";
    let attemptsCount = 0;
    let lastError: any = null;

    const candidateModels = [
      SURGICAL_IMAGE_MODEL,
      PRECISION_IMAGE_MODEL,
      PRO_IMAGE_MODEL,
    ];

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      attemptsCount = attempt;
      console.log(`[AI Plate Replacement] Attempt ${attempt}/${MAX_RETRIES} for ${decision.action}...`);
      const attemptPrompt =
        attempt === 1 || !verificationReason
          ? decision.prompt || ''
          : `${decision.prompt || ''}\n\nCRITICAL RETRY CORRECTION (ATTEMPT ${attempt}/${MAX_RETRIES}): Previous edit failed verification because "${verificationReason}". Fix this exact issue now: ensure zero leftover digits on front plates, exact required plate text, and completely erase ANY portaplacas frame OR thin printed/colored bottom advertising strip/band (e.g. "HISPANESA", dealer names, phone numbers, colored lower edge) under the plate, replacing that lower area with clean car body paint.`;
      const attemptParts = [
        {
          inlineData: {
            data: imgBuffer.toString('base64'),
            mimeType,
          },
        },
        {
          text: attemptPrompt,
        },
      ];
      let generatedBase64 = "";

      for (const modelName of candidateModels) {
        try {
          console.log(`[AI Plate Replacement] Invoking surgical model ${modelName} (attempt ${attempt})...`);
          const aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: [{ role: "user", parts: attemptParts }],
            config: {
              imageConfig: {
                aspectRatio: "4:3",
                imageSize: "1K",
              },
            },
          });

          if (aiResponse.candidates?.[0]?.content?.parts) {
            for (const part of aiResponse.candidates[0].content.parts) {
              if (part.inlineData && part.inlineData.data) {
                generatedBase64 = part.inlineData.data;
                break;
              }
            }
          }

          if (generatedBase64) {
            console.log(`[AI Plate Replacement] Model ${modelName} successfully generated image for attempt ${attempt}`);
            break;
          }
        } catch (err: any) {
          console.warn(`[AI Plate Replacement] Model ${modelName} call failed (attempt ${attempt}):`, err?.message || err);
          lastError = err;
        }
      }

      if (!generatedBase64) {
        console.warn(`[AI Plate Replacement] Attempt ${attempt} failed to generate an image.`);
        continue;
      }

      finalBase64 = generatedBase64;
      const editedBuffer = Buffer.from(generatedBase64, 'base64');

      // Paso de verificación con Gemini Vision
      const verifyResult = await stockPhotosService.verifyPlateSubstituted(
        ai,
        editedBuffer,
        'image/jpeg',
        {
          action: decision.action,
          brand,
          targetPlateText: decision.targetPlateText,
        }
      );

      console.log(`[AI Plate Replacement] Attempt ${attempt} verification:`, verifyResult);
      plateVerified = verifyResult.verified;
      verificationReason = verifyResult.reason;

      if (plateVerified) {
        console.log(`[AI Plate Replacement] Attempt ${attempt} SUCCEEDED and plate was verified!`);
        break;
      } else {
        console.warn(`[AI Plate Replacement] Attempt ${attempt} failed verification (${verificationReason}). Retrying...`);
      }
    }

    if (finalBase64) {
      const cleanPlate = (plate || 'stock').replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
      const savePath = `${stockPhotosService.getStockPhotosMaquetadasRoot()}/${cleanPlate}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.jpg`;
      const gcsFile = bucket.file(savePath);
      await gcsFile.save(Buffer.from(finalBase64, 'base64'), {
        metadata: { contentType: 'image/jpeg' },
      });
      const newUrl = `/api/gemini/view-image?path=${encodeURIComponent(savePath)}`;

      const userErrorMessage = !plateVerified
        ? `No se pudo verificar la sustitución de la matrícula tras ${attemptsCount} intentos (${verificationReason || 'texto no coincidente'}).`
        : null;

      return res.json({
        success: true,
        url: newUrl,
        plateText: decision.targetPlateText,
        isDealerPlate: decision.isDealerPlate,
        isFront: decision.isFront,
        action: decision.action,
        plateVerified,
        attempts: attemptsCount,
        error: userErrorMessage,
        processedWithAi: true,
      });
    }

    console.warn("[AI Plate Replacement] All image models failed after retries. Falling back to original image URL.", lastError?.message);
    return res.json({
      success: true,
      url: imageUrl || '',
      plateText: decision.targetPlateText,
      isDealerPlate: decision.isDealerPlate,
      isFront: decision.isFront,
      action: decision.action,
      plateVerified: false,
      attempts: attemptsCount,
      fallback: true,
      error: `Error al generar la imagen de matrícula tras ${attemptsCount || 3} intentos: ${lastError?.message || 'Servicio no disponible'}`,
    });
  } catch (error: any) {
    console.error("[Stock Photos] Error in replace-plate endpoint:", error);
    res.status(500).json({ error: error?.message || "Error al procesar la sustitución de matrícula." });
  }
});

// Endpoint para obtener estadísticas y contador de ejecuciones de maquetación (con filtro de mes y año)
app.get("/api/stock-photos/maquetacion-stats", async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  try {
    const yearParam = req.query.year;
    const monthParam = req.query.month;

    const selectedYear = yearParam && yearParam !== 'all' ? Number(yearParam) : 'all';
    const selectedMonth = monthParam && monthParam !== 'all' ? Number(monthParam) : 'all';

    const executionsSnap = await safeGetDocs('maquetacion_executions', undefined, req);

    const executionsList: stockPhotosService.MaquetacionExecution[] = [];
    executionsSnap.docs.forEach((docSnap: any) => {
      const d = docSnap.data();
      executionsList.push({
        id: docSnap.id,
        appraisal_id: d.appraisal_id || '',
        plate: d.plate || '',
        brand_model: d.brand_model || '',
        user_id: d.user_id || '',
        user_name: d.user_name || '',
        execution_type: d.execution_type || 'stock_photos',
        photos_count: Number(d.photos_count) || 0,
        with_plate_replacement: d.with_plate_replacement !== false,
        year: Number(d.year) || new Date(d.created_at).getFullYear(),
        month: Number(d.month) || (new Date(d.created_at).getMonth() + 1),
        created_at: d.created_at || new Date().toISOString(),
      });
    });

    // Si aún no hay registros en la colección, sincronizar ejecuciones históricas desde vehicles/appraisals con maquetadas
    if (executionsList.length === 0) {
      try {
        const vehiclesSnap = await safeGetDocs('vehicles', undefined, req).catch(() => ({ docs: [] }));
        const sourceSnap = vehiclesSnap.docs.length > 0
          ? vehiclesSnap
          : await safeGetDocs('appraisals', undefined, req);
        const toBackfill: stockPhotosService.MaquetacionExecution[] = [];
        for (const aDoc of sourceSnap.docs) {
          const aData = aDoc.data();
          if (Array.isArray(aData.maquetadas) && aData.maquetadas.length > 0) {
            const exec = stockPhotosService.buildExecutionFromAppraisal(aDoc.id, aData);
            executionsList.push(exec);
            toBackfill.push(exec);
          }
        }
        const BATCH_SIZE = 10;
        for (let i = 0; i < toBackfill.length; i += BATCH_SIZE) {
          const batch = toBackfill.slice(i, i + BATCH_SIZE);
          await Promise.allSettled(
            batch.map((exec) => safeSetDoc('maquetacion_executions', exec.id, exec, { merge: true }, req))
          );
        }
      } catch (backfillErr) {
        console.warn("[Maquetacion Stats] Error backfilling from appraisals:", backfillErr);
      }
    }

    const stats = stockPhotosService.calculateMaquetacionStats(
      executionsList,
      selectedYear,
      selectedMonth
    );

    return res.json({ success: true, stats });
  } catch (error: any) {
    console.error("[Maquetacion Stats] Error getting stats:", error);
    return res.status(500).json({ error: error?.message || "Error al obtener estadísticas de maquetación" });
  }
});

// Endpoint para registrar una nueva ejecución de maquetación
app.post("/api/stock-photos/record-execution", async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  try {
    const {
      appraisal_id,
      plate,
      brand_model,
      execution_type,
      photos_count,
      with_plate_replacement,
      user_id,
      user_name,
    } = req.body;

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const docId = `exec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const executionRecord: stockPhotosService.MaquetacionExecution = {
      id: docId,
      appraisal_id: appraisal_id || '',
      plate: plate || '',
      brand_model: brand_model || '',
      user_id: user_id || 'unknown',
      user_name: user_name || 'Usuario',
      execution_type: execution_type || 'stock_photos',
      photos_count: Number(photos_count) || 0,
      with_plate_replacement: with_plate_replacement !== false,
      year,
      month,
      created_at: now.toISOString(),
    };

    await safeSetDoc('maquetacion_executions', docId, executionRecord, {}, req);

    return res.json({ success: true, id: docId, record: executionRecord });
  } catch (error: any) {
    console.error("[Maquetacion Stats] Error recording execution:", error);
    return res.status(500).json({ error: error?.message || "Error al registrar la ejecución de maquetación" });
  }
});

// ==================== GENERADOR IA DE LOTES DE FOTOS (2K + REFERENCIAS) ====================

app.post("/api/stock-photos/ai/search-references", requireStockAi, async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  try {
    const { marca, modelo, anio, version, color, transmision, notasAdicionales, maxResults, targetAngle, excludeUrls, vehicleSpec, colorFocus } = req.body || {};
    if (!marca || !modelo) {
      return res.status(400).json({ error: "Los campos Marca y Modelo son obligatorios para buscar referencias." });
    }
    if (!hasConfiguredAiBackend(ai)) {
      return res.status(503).json({ error: "El servicio de IA (Vertex AI / Gemini) no está configurado." });
    }
    const cleanExcludeUrls = Array.isArray(excludeUrls)
      ? excludeUrls.filter((u): u is string => typeof u === 'string' && u.startsWith('http')).slice(0, 120)
      : undefined;
    const result = await stockPackAiService.searchReferencePhotos(ai, {
      marca: String(marca).trim(),
      modelo: String(modelo).trim(),
      anio: anio ? String(anio).trim() : undefined,
      version: version ? String(version).trim() : undefined,
      color: color ? String(color).trim() : undefined,
      transmision: transmision ? String(transmision).trim() : undefined,
      notasAdicionales: notasAdicionales ? String(notasAdicionales).trim().slice(0, 400) : undefined,
      maxResults: Number(maxResults) || (targetAngle ? 5 : 16),
      targetAngle: targetAngle ? String(targetAngle).trim().toUpperCase() : undefined,
      excludeUrls: cleanExcludeUrls,
      vehicleSpec: stockPackAiService.sanitizeVehicleVisualSpec(vehicleSpec),
      colorFocus: Boolean(colorFocus),
    });
    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Pack AI] Error searching reference photos:", error);
    return res.status(500).json({ error: error?.message || "Error al buscar fotos de referencia." });
  }
});

app.post("/api/stock-photos/ai/generate-photo", requireStockAi, async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  try {
    const body = req.body || {};
    const mode = body.mode === 'repaint_pack' ? 'repaint_pack' : 'new_vehicle';
    const marca = String(body.marca || '').trim();
    const modelo = String(body.modelo || '').trim();
    const color = String(body.color || '').trim();
    const angleTag = String(body.angleTag || 'OTRA').trim();

    if (!marca || !modelo || !color) {
      return res.status(400).json({ error: "Los campos Marca, Modelo y Color son obligatorios." });
    }
    if (mode === 'repaint_pack' && !body.sourcePhotoPath) {
      return res.status(400).json({ error: "El parámetro sourcePhotoPath es obligatorio en modo cambio de color." });
    }
    const preserveInterior = body.preserveInteriorWithoutAi !== false;
    const isInteriorRepaint =
      mode === 'repaint_pack' &&
      preserveInterior &&
      stockPackAiService.isInteriorAngleTag(angleTag, String(body.sourcePhotoPath || ''));
    if (mode === 'repaint_pack' && !isInteriorRepaint) {
      const refs = Array.isArray(body.referenceImages) ? body.referenceImages : [];
      const hasColorRef = refs.some(
        (r: any) => typeof r?.base64 === 'string' && r.base64.trim().length > 0 && (!r.role || r.role === 'color_ref')
      );
      if (!hasColorRef) {
        return res.status(400).json({
          error: "Es obligatorio seleccionar una foto de referencia del nuevo color antes de repintar el lote.",
        });
      }
    }
    if (!hasConfiguredAiBackend(ai)) {
      return res.status(503).json({ error: "El servicio de IA (Vertex AI / Gemini) no está configurado." });
    }

    const result = await stockPackAiService.generateStockPackPhoto(ai, bucket, {
      mode,
      marca,
      modelo,
      anio: body.anio ? String(body.anio).trim() : undefined,
      version: body.version ? String(body.version).trim() : undefined,
      color,
      angleTag,
      transmision: body.transmision ? String(body.transmision).trim() : undefined,
      notasAdicionales: body.notasAdicionales ? String(body.notasAdicionales).trim() : undefined,
      studioStyle: body.studioStyle || 'toyota_ocasion',
      plateText: body.plateText ? String(body.plateText).trim() : undefined,
      sourcePhotoPath: body.sourcePhotoPath ? String(body.sourcePhotoPath) : undefined,
      templatePhotoPath: body.templatePhotoPath ? String(body.templatePhotoPath) : undefined,
      headerTemplatePhotoPath: body.headerTemplatePhotoPath ? String(body.headerTemplatePhotoPath) : undefined,
      flipTemplateFloor: Boolean(body.flipTemplateFloor),
      vehicleSpec: stockPackAiService.sanitizeVehicleVisualSpec(body.vehicleSpec),
      referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages.slice(0, 4) : undefined,
      preserveInteriorWithoutAi: body.preserveInteriorWithoutAi !== false,
      regenerationFeedback: body.regenerationFeedback
        ? String(body.regenerationFeedback).trim().slice(0, 600)
        : undefined,
      previousGeneratedBase64:
        typeof body.previousGeneratedBase64 === 'string' && body.previousGeneratedBase64.length > 0
          ? body.previousGeneratedBase64
          : undefined,
    });

    return res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[Stock Pack AI] Error generating stock pack photo:", error);
    const status = /Ruta de foto|inválida|obligatorio/i.test(String(error?.message || '')) ? 400 : 500;
    return res.status(status).json({ error: error?.message || "Error al generar foto del lote con IA." });
  }
});
}
