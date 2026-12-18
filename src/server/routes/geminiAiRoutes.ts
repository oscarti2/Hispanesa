import type express from 'express';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import rateLimit from 'express-rate-limit';
import { Type } from '@google/genai';
import { extractGcsPathFromUrl, appraisalReferencesGcsPath } from '../mediaSecurity.js';
import { PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL, PRECISION_IMAGE_MODEL } from '../aiClient.js';
import { isFirestoreStaffRole } from '../../lib/permissions.js';

export interface GeminiAiRoutesDeps {
  ai: any;
  bucket: any;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  getImageBase64: (input: string | null | undefined) => Promise<string | null>;
  saveFileWithFallback: (fileName: string, base64Data: string, contentType: string) => Promise<string>;
  cleanPlate: (plateStr: string | null | undefined) => string;
  cleanVin: (vinStr: string | null | undefined) => string;
  parseAndFormatDate: (dateStr: string | null | undefined) => string;
}

/**
 * Construye el prompt de maquetación en showroom (`/api/gemini/maquetar-foto`) aplicando
 * las directivas de matrículas y portaplacas de Grupo Bafer:
 * - Eliminar SIEMPRE cualquier portaplacas o tira publicitaria impresa/coloreada inferior de otros concesionarios (ej. "HISPANESA", "Toyota Huelva").
 * - Matrícula delantera: placa negra mate sin marco con "Toyota Ocasión" o "Lexus Ocasión" (nunca números).
 * - Matrícula trasera: conservar la matrícula europea real totalmente sin marco ni portaplacas/banda publicitaria inferior.
 */
export function buildMaquetarFotoPrompt(params: {
  backgroundType?: string;
  photoLabel?: string;
}): string {
  const bgLower = String(params.backgroundType || '').toLowerCase();
  const isLexus = bgLower.includes('lexus');
  const dealerPlateText = isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión';
  const labelUpper = String(params.photoLabel || '').toUpperCase();
  const isExplicitFront = /FRONTAL|DELANTER/i.test(labelUpper);
  const isExplicitRear = /TRASER/i.test(labelUpper);

  const plateDirective = isExplicitFront
    ? `7. MATRÍCULA DELANTERA Y PORTAPLACAS (OBLIGATORIO): Elimina por completo cualquier matrícula numérica, banda azul europea y cualquier portaplacas, marco plástico o tira publicitaria inferior impresa/coloreada en el borde de la placa (ej. nombres como "HISPANESA", "Toyota Huelva", ciudades, teléfonos o webs). Sustituye la placa delantera por una matrícula negra mate limpia y totalmente SIN MARCO (frameless) con el texto centrado en blanco nítido "${dealerPlateText}" (CERO números ni dígitos). Restaura limpiamente el paragolpes/parrilla donde estaba el portaplacas.`
    : isExplicitRear
      ? `7. MATRÍCULA TRASERA SIN PORTAPLACAS NI PUBLICIDAD (OBLIGATORIO): Conserva legible y sin alterar la matrícula europea real del coche (rectángulo blanco puro, caracteres negros y banda azul europea con la E a la izquierda), pero ELIMINA POR COMPLETO cualquier portaplacas, marco plástico, borde negro y CUALQUIER tira o banda publicitaria inferior impresa/coloreada pegada al borde inferior de la matrícula o dentro del hueco de matrícula (borra nombres de otros concesionarios como "HISPANESA", "Toyota Huelva", bandas azules/cian/negras inferiores, ciudades, teléfonos, logos o webs — CERO texto debajo de los números/letras de la matrícula). La matrícula trasera debe terminar en un borde inferior blanco recto y limpio montada directamente a ras del portón/paragolpes, restaurando limpiamente la pintura original donde estaba el portaplacas o la banda publicitaria.`
      : `7. MATRÍCULAS Y PORTAPLACAS (OBLIGATORIO): ELIMINA POR COMPLETO cualquier portaplacas, marco plástico y CUALQUIER tira o banda publicitaria inferior impresa/coloreada debajo o en el borde inferior de la matrícula (borra cualquier nombre de otro concesionario como "HISPANESA", "Toyota Huelva", bandas azules/cian/negras inferiores, ciudades, teléfonos, logos o webs) restaurando la pintura/paragolpes original para que la placa quede totalmente SIN MARCO (frameless). Además:
   - Si en la foto se ve la matrícula DELANTERA del vehículo: sustituye la matrícula numérica (sin dejar números ni banda azul europea) por una placa negra mate limpia y sin marco con el texto centrado en blanco nítido "${dealerPlateText}".
   - Si en la foto se ve la matrícula TRASERA del vehículo: conserva intacta y legible la matrícula europea real del coche (rectángulo blanco puro, letras/números negros y banda azul europea E), terminando en un borde blanco recto totalmente libre de portaplacas o tira publicitaria inferior.`;

  return `INSTRUCCIÓN DE EDICIÓN PROFESIONAL DE VEHÍCULOS:
Analiza la primera imagen (el coche original) y la segunda imagen (el fondo del showroom de exposición).
Realiza una edición digital fotorrealista de alta calidad con las siguientes directrices:
1. Recorta con total precisión digital el coche de la primera imagen (incluyendo todo su chasis, carrocería, espejos retrovisores, neumáticos, llantas, color, reflejos, cristales y detalles originales intactos, aplicando estrictamente la regla 7 sobre matrículas y portaplacas). No dejes ningún rastro del fondo original.
2. Mantén el coche 100% idéntico a su estado original. NO alteres su forma, modelo, color, marca, proporciones o detalles. El chasis y las llantas deben verse exactamente iguales.
3. Elimina por completo el fondo de la primera imagen y coloca el coche recortado sobre la segunda imagen (el showroom de exposición).
4. El coche debe estar apoyado de forma de perspectiva natural sobre el suelo brillante del showroom de la segunda imagen. Aplica sombras de contacto suaves y reflejos realistas debajo de los neumáticos para que parezca que el coche realmente está allí integrado.
5. Adapta la iluminación y los reflejos de la superficie de la carrocería y los cristales del coche para que armonicen perfectamente con la luz ambiental del showroom de exposición.
6. El coche editado final debe conservar exactamente su pose, ángulo, tamaño proporcional, orientación y perspectiva de la foto original.
${plateDirective}`;
}

export interface MaquetarPlateCheckInput {
  plateVisible: boolean;
  position: 'FRONT' | 'REAR' | 'NONE';
  detectedText: string;
  hasPlateFrameAd: boolean;
  hasDealerAdText: boolean;
  frontHasNumbers?: boolean;
  reason?: string;
}

export interface MaquetarPlateCheckEvaluation {
  clean: boolean;
  position: 'FRONT' | 'REAR' | 'NONE';
  reason: string;
}

/**
 * Función pura que evalúa el resultado de Vision sobre la matrícula tras maquetar una foto.
 * Rechaza cualquier portaplacas, tira publicitaria inferior (ej. "HISPANESA"), texto de otro concesionario
 * o matrícula delantera con números.
 */
export function evaluateMaquetarPlateCheck(input: MaquetarPlateCheckInput): MaquetarPlateCheckEvaluation {
  const position = input.position === 'FRONT' || input.position === 'REAR' ? input.position : 'NONE';
  if (!input.plateVisible || position === 'NONE') {
    return { clean: true, position: 'NONE', reason: input.reason || 'Sin matrícula visible' };
  }

  if (input.hasPlateFrameAd || input.hasDealerAdText) {
    return {
      clean: false,
      position,
      reason:
        input.reason ||
        'Queda portaplacas o tira publicitaria de otro concesionario alrededor/debajo de la matrícula',
    };
  }

  const detected = String(input.detectedText || '').trim();
  const normalized = detected
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (position === 'FRONT') {
    if (input.frontHasNumbers || /\d{2,}/.test(detected)) {
      return {
        clean: false,
        position: 'FRONT',
        reason: `La matrícula delantera conserva números ("${detected}") en lugar de la placa limpia del concesionario`,
      };
    }
    return { clean: true, position: 'FRONT', reason: input.reason || 'Matrícula delantera verificada limpia' };
  }

  // REAR plate: reject dealer branding or extraneous long dealership words besides the registration
  if (normalized.includes('ocasion') || normalized.includes('toyota') || normalized.includes('lexus')) {
    return {
      clean: false,
      position: 'REAR',
      reason: `La matrícula trasera contiene texto comercial ("${detected}") en lugar de la matrícula europea limpia`,
    };
  }

  // Strip typical Spanish registration tokens (e.g. 7778 KVD, M 5974 WH, E) and detect leftover dealership words (4+ letters)
  const strippedRear = normalized
    .replace(/\b\d{4}\s*[a-z]{3}\b/g, ' ')
    .replace(/\b[a-z]{1,2}\s*\d{4}\s*[a-z]{1,2}\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  const extraTokens = strippedRear
    .split(/\s+/)
    .filter((tok) => tok && tok !== 'e' && (/[a-z]{4,}/.test(tok) || /\d{5,}/.test(tok)));

  if (extraTokens.length > 0) {
    return {
      clean: false,
      position: 'REAR',
      reason: `Se detectó texto adicional/publicidad junto a la matrícula trasera ("${extraTokens.join(' ')}")`,
    };
  }

  return { clean: true, position: 'REAR', reason: input.reason || 'Matrícula trasera verificada sin publicidad' };
}

/**
 * Prompt quirúrgico de corrección post-maquetación cuando Vision detecta que sobrevivió un portaplacas,
 * una tira publicitaria inferior (ej. "HISPANESA") o números en la placa delantera.
 */
export function buildMaquetarPlateCleanupPrompt(params: {
  backgroundType?: string;
  position: 'FRONT' | 'REAR' | 'NONE';
  issueReason: string;
}): string {
  const bgLower = String(params.backgroundType || '').toLowerCase();
  const isLexus = bgLower.includes('lexus');
  const dealerPlateText = isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión';

  if (params.position === 'FRONT') {
    return `SURGICAL POST-EDIT LICENSE PLATE CLEANUP ONLY:
The previous showroom photo failed quality verification because: "${params.issueReason}".
MANDATORY RULE: DO NOT modify the showroom background, lighting, floor, car color, bodywork, wheels, or any pixel outside the FRONT license plate rectangle and its immediate holder/recess.
EXACT FIX REQUIRED:
- Completely erase any license plate numbers, blue EU strip, plastic portaplacas frame, and ANY thin printed/colored bottom advertising strip (e.g. "HISPANESA", "Toyota Huelva", dealership names, phone numbers, URLs).
- Replace ONLY the front license plate with a clean, completely FRAMELESS solid matte-black plate displaying ONLY "${dealerPlateText}" in crisp bold white letters (ZERO digits/numbers).
- Restore clean bumper/grille surface where the old frame or bottom strip was.`;
  }

  return `SURGICAL POST-EDIT REAR LICENSE PLATE CLEANUP ONLY:
The previous showroom photo failed quality verification because: "${params.issueReason}".
MANDATORY RULE: DO NOT modify the showroom background, lighting, floor, car color, taillights, badges, wheels, or any pixel outside the REAR license plate rectangle and its immediate plate recess/holder.
EXACT FIX REQUIRED:
- Preserve the car's exact European rear license plate characters (white reflective rectangle, black registration letters/numbers, left blue EU "E" band) 100% legible and unchanged.
- COMPLETELY ERASE any plastic portaplacas frame, border, AND any thin printed/colored bottom advertising strip/band attached to or underneath the bottom edge of the rear plate (erase ALL dealership names like "HISPANESA", "Toyota Huelva", cyan/blue/black lower bars, phone numbers, logos, cities, or URLs).
- End the rear white plate at a crisp, straight, completely frameless bottom edge and cleanly fill the removed lower advertising strip area with the exact matching painted tailgate/bumper color and natural reflection.`;
}

/**
 * Verifica con Gemini Vision si la foto maquetada cumple la regla de matrículas sin portaplacas ni publicidad.
 * Devuelve null si el modelo de Vision no responde JSON válido (p. ej. fallo transitorio o mock de solo imagen).
 */
export async function verifyMaquetarPlateCleanliness(
  ai: any,
  imageBase64: string,
  params: { backgroundType?: string; photoLabel?: string }
): Promise<MaquetarPlateCheckEvaluation | null> {
  const labelUpper = String(params.photoLabel || '').toUpperCase();
  const hintPosition = /FRONTAL|DELANTER/i.test(labelUpper)
    ? 'FRONT'
    : /TRASER/i.test(labelUpper)
      ? 'REAR'
      : 'AUTO';

  const parts = [
    {
      inlineData: {
        data: imageBase64,
        mimeType: 'image/jpeg',
      },
    },
    {
      text: `You are a strict automotive quality control inspector checking a finished dealership showroom photo.
Inspect ONLY the physical license plate mounted on the car itself and its immediate lower edge/recess (COMPLETELY IGNORE dealership logos or wall signage in the showroom background).
Expected angle hint: "${hintPosition}".

Inspect closely for:
1. ANY plastic license plate frame/holder (portaplacas) around or below the plate.
2. ANY thin printed/colored bottom advertising strip or band attached to the lower edge of the plate or inside the plate recess (for example, dealership names like "HISPANESA", "Toyota Huelva", colored cyan/blue/black lower bands, phone numbers, URLs, cities, or logos — even if subtle, small, faded, or translucent).
3. If the FRONT plate is visible, whether it still has registration numbers/digits instead of a clean matte-black dealer exhibition plate.

Respond ONLY in valid JSON with this exact schema:
{
  "plateVisible": boolean,
  "position": "FRONT" | "REAR" | "NONE",
  "detectedText": string,
  "hasPlateFrameAd": boolean,
  "hasDealerAdText": boolean,
  "frontHasNumbers": boolean,
  "reason": string
}`,
    },
  ];

  for (const modelName of [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL]) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: 'application/json' },
      });
      const rawText = response?.text || response?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = parseGeminiJson<Record<string, any> | null>(rawText, null);
      if (parsed && typeof parsed === 'object' && 'plateVisible' in parsed) {
        const rawPos = String(parsed.position || 'NONE').toUpperCase();
        const resolvedPos: 'FRONT' | 'REAR' | 'NONE' =
          rawPos === 'FRONT' || rawPos === 'REAR'
            ? rawPos
            : hintPosition === 'FRONT' || hintPosition === 'REAR'
              ? hintPosition
              : 'NONE';
        return evaluateMaquetarPlateCheck({
          plateVisible: Boolean(parsed.plateVisible),
          position: resolvedPos,
          detectedText: String(parsed.detectedText || '').trim(),
          hasPlateFrameAd: Boolean(parsed.hasPlateFrameAd),
          hasDealerAdText: Boolean(parsed.hasDealerAdText),
          frontHasNumbers: Boolean(parsed.frontHasNumbers),
          reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
        });
      }
    } catch (err: any) {
      console.warn(`[maquetar-foto] Vision plate verification error (${modelName}):`, err?.message || err);
    }
  }
  return null;
}

export function parseGeminiJson<T>(rawText: string | undefined | null, fallback: T): T {
  if (!rawText || typeof rawText !== 'string') return fallback;
  const trimmed = rawText.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip markdown code fences (```json ... ```) and try extracting outermost JSON object/array
    const withoutFences = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(withoutFences) as T;
    } catch {
      const objStart = withoutFences.indexOf('{');
      const objEnd = withoutFences.lastIndexOf('}');
      if (objStart !== -1 && objEnd > objStart) {
        try {
          return JSON.parse(withoutFences.slice(objStart, objEnd + 1)) as T;
        } catch {
          // fall through to fallback
        }
      }
      return fallback;
    }
  }
}

export function detectImageMimeType(base64Data: string, requestedMime?: string): string {
  try {
    const header = Buffer.from(base64Data.slice(0, 24), 'base64');
    if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return 'image/jpeg';
    }
    if (header.length >= 8 && header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47) {
      return 'image/png';
    }
    if (
      header.length >= 12 &&
      header.subarray(0, 4).toString('ascii') === 'RIFF' &&
      header.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (header.length >= 4 && header.subarray(0, 4).toString('ascii') === 'GIF8') {
      return 'image/gif';
    }
  } catch {
    // fallback below
  }
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (requestedMime && allowed.has(requestedMime.toLowerCase())) {
    return requestedMime.toLowerCase();
  }
  return 'image/jpeg';
}

export function registerGeminiAiRoutes(app: express.Express, deps: GeminiAiRoutesDeps): void {
  const {
    ai,
    bucket,
    safeGetDoc,
    safeGetDocs,
    getImageBase64,
    saveFileWithFallback,
    cleanPlate,
    cleanVin,
    parseAndFormatDate,
  } = deps;

const geminiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { error: "Demasiadas peticiones a los servicios de IA, por favor inténtalo más tarde." }
});

app.use("/api/gemini", geminiRateLimiter);

// Endpoint to delete a photo from GCS (extractGcsPathFromUrl & appraisalReferencesGcsPath imported from mediaSecurity.ts)
app.post("/api/gemini/delete-photo", async (req, res) => {
  try {
    const { url, appraisalId } = req.body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: "La URL de la foto a eliminar es requerida." });
    }

    const userId = (req as any).user?.uid;
    if (!userId) return res.status(401).json({ error: "No autorizado" });

    const gcsPath = extractGcsPathFromUrl(url);

    if (!gcsPath || gcsPath.includes('..')) {
      return res.json({ success: false, message: "La URL no corresponde a un archivo gestionable." });
    }

    // Permissions check
    let isAuthorized = false;

    const userDoc = await safeGetDoc('users', userId, req);
    const userData = userDoc.exists ? userDoc.data() : undefined;
    const userRole = userData?.role;
    if (userRole === 'admin') {
      isAuthorized = true;
    }

    // Non-admins can never delete shared stock photos or CARFAX reports via this endpoint
    const isProtectedPrefix =
      gcsPath.startsWith('stock-photos/GENERICAS/') ||
      gcsPath.startsWith('stock-photos-test/GENERICAS/') ||
      gcsPath.startsWith('informes_carfax/');

    if (!isAuthorized && appraisalId && !isProtectedPrefix) {
      const [vehicleDoc, appraisalDoc] = await Promise.all([
        safeGetDoc('vehicles', appraisalId, req).catch(() => ({ exists: false, data: () => null })),
        safeGetDoc('appraisals', appraisalId, req).catch(() => ({ exists: false, data: () => null })),
      ]);
      for (const candidate of [vehicleDoc, appraisalDoc]) {
        const candidateData = candidate.exists ? candidate.data() : null;
        const canEditRecord = Boolean(
          candidateData && (
            candidateData.userId === userId ||
            candidateData.user_id === userId ||
            isFirestoreStaffRole(userData?.role, userData?.base_role)
          )
        );
        if (canEditRecord && appraisalReferencesGcsPath(candidateData, gcsPath)) {
          isAuthorized = true;
          break;
        }
      }
    }

    // Without appraisalId, non-admins can ONLY clean up temporary form uploads under uploads/ (never stock-photos/, informes_carfax/, etc.)
    if (!isAuthorized && !appraisalId) {
      if (gcsPath.startsWith('uploads/')) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ error: "Permisos insuficientes para eliminar esta foto." });
    }

    const justFileName = path.basename(gcsPath);
    const localPath = path.join(process.cwd(), 'assets', 'uploads', justFileName);
    if (fs.existsSync(localPath)) {
      try {
        fs.unlinkSync(localPath);
        console.log(`[Storage] Deleted local fallback file: ${localPath}`);
      } catch (err: any) {
        console.warn(`[Storage] Failed to delete local file: ${err.message}`);
      }
    }

    try {
      const file = bucket.file(gcsPath);
      const [exists] = await file.exists();
      if (exists) {
        await file.delete();
        console.log(`[Storage] Deleted Cloud Storage file: ${gcsPath}`);
      }
    } catch (gcsErr: any) {
      console.warn(`[Storage] GCS deletion failed or was skipped for ${gcsPath}:`, gcsErr.message || gcsErr);
    }

    return res.json({ success: true });
  } catch (error: any) {
    console.error("Error inside delete-photo endpoint:", error);
    res.status(500).json({ error: error?.message || "No se pudo eliminar la foto del storage." });
  }
});

app.post("/api/gemini/extract-doc", async (req, res) => {
  try {
    const { base64Image } = req.body;
    const b64 = await getImageBase64(base64Image);
    
    if (!b64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen" });
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{
        role: "user",
        parts: [
          {
            inlineData: {
              data: b64,
              mimeType: detectImageMimeType(b64)
            }
          },
          {
            text: `Analiza esta imagen de un documento de vehículo (Permiso de Circulación o Ficha Técnica). Extrae con precisión los siguientes campos y devuélvelos en formato JSON:
- 'plate' (Matrícula): Sin espacios ni guiones, solo letras y números en mayúsculas (ej. '1234ABC').
- 'vin' (Número de bastidor, casilla E): Usualmente de 17 caracteres alfanuméricos en mayúsculas.
- 'regDate' (Fecha de primera matriculación, casilla I o (I)): Formato estrictamente 'YYYY-MM-DD'. Si el documento muestra '15/10/2018', debes devolver '2018-10-15'.
- 'brand' (Marca y modelo principal, casillas D.1/D.3): Ej. 'Toyota Corolla' o 'Peugeot 3008'.
- 'clientName' (Nombre y Apellidos del Titular/Propietario): Se corresponde con Nombre (C.1.2) y Apellidos (C.1.1). Combínalos en formato 'Nombre Apellidos' en mayúsculas (ej. 'PEDRO GARCIA LOPEZ' o 'JUAN PEREZ SANCHEZ').
- 'katashiko' (Código Katashiko / Model Code): Un código de modelo específico de Toyota/Lexus que típicamente contiene letras y números separados por un guion (ej. 'AXAL52L-ANXGBW' o 'ZRE210L-DHXDKW'). Si no se encuentra en la imagen, devuelve una cadena vacía.`
          }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            plate: { type: Type.STRING },
            vin: { type: Type.STRING },
            regDate: { type: Type.STRING },
            brand: { type: Type.STRING },
            clientName: { type: Type.STRING },
            katashiko: { type: Type.STRING }
          }
        }
      }
    });

    const parsedData = parseGeminiJson<Record<string, any>>(response.text, {});
    
    // Normalize and clean fields for strict compliance
    const responseData = {
      plate: cleanPlate(parsedData.plate),
      vin: cleanVin(parsedData.vin),
      regDate: parseAndFormatDate(parsedData.regDate),
      brand: parsedData.brand ? parsedData.brand.trim() : "",
      clientName: parsedData.clientName ? parsedData.clientName.trim() : "",
      katashiko: parsedData.katashiko ? parsedData.katashiko.trim().toUpperCase() : ""
    };

    res.json(responseData);
  } catch (error: any) {
    console.error("Error extracting document data:", error);
    res.status(500).json({ error: error?.message || "Error processing document" });
  }
});

app.post("/api/gemini/extract-toshiko", async (req, res) => {
  try {
    const { base64Image } = req.body;
    const b64 = await getImageBase64(base64Image);
    
    if (!b64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen" });
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{
        role: "user",
        parts: [
          {
            inlineData: {
              data: b64,
              mimeType: "image/jpeg"
            }
          },
          {
            text: `Analiza esta imagen de pantalla o documento del sistema Toshiko / JATO / catálogo de vehículo. Extrae con precisión la siguiente información del vehículo y devuélvela en formato JSON:
- 'version': El texto completo de la Versión, Acabado o modelo detallado (ej. 'MY22 5P ACTIVE TECH 125H E-CVT', 'ACTIVE TECH', '300h Premium 2WD'). ¡Esto es lo más importante!
- 'plate': Matrícula del vehículo si aparece (sin espacios ni guiones, ej. '1465MDB').
- 'brand': Marca principal (ej. 'Toyota' o 'Lexus').
- 'model': Modelo principal (ej. 'Corolla', 'NX', 'C-HR').
- 'regDate': Fecha de primera matriculación en formato estrictamente 'YYYY-MM-DD' si aparece en la imagen.
- 'fuel': Tipo de combustible (ej. 'Híbrido (Gasolina)', 'Gasolina', 'Diésel', 'Eléctrico').
- 'katashiko': Código Katashiko / Model Code de Toyota/Lexus (ej. 'AXAL52L-ANXGBW' o 'ZRE210L-DHXDKW'). Si no se encuentra, devuelve cadena vacía.`
          }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            version: { type: Type.STRING },
            plate: { type: Type.STRING },
            brand: { type: Type.STRING },
            model: { type: Type.STRING },
            regDate: { type: Type.STRING },
            fuel: { type: Type.STRING },
            katashiko: { type: Type.STRING }
          }
        }
      }
    });

    const parsedData = parseGeminiJson<Record<string, any>>(response.text, {});
    
    const responseData = {
      version: parsedData.version ? parsedData.version.trim() : "",
      plate: cleanPlate(parsedData.plate),
      brand: parsedData.brand ? parsedData.brand.trim() : "",
      model: parsedData.model ? parsedData.model.trim() : "",
      regDate: parseAndFormatDate(parsedData.regDate),
      fuel: parsedData.fuel ? parsedData.fuel.trim() : "",
      katashiko: parsedData.katashiko ? parsedData.katashiko.trim().toUpperCase() : ""
    };

    res.json(responseData);
  } catch (error: any) {
    console.error("Error extracting Toshiko data:", error);
    res.status(500).json({ error: error?.message || "Error al extraer datos con IA" });
  }
});

app.post("/api/gemini/extract-mileage", async (req, res) => {
  try {
    const { base64Image } = req.body;
    const b64 = await getImageBase64(base64Image);
    
    if (!b64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen" });
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{
        role: "user",
        parts: [
          {
            inlineData: {
              data: b64,
              mimeType: detectImageMimeType(b64)
            }
          },
          {
            text: `Analiza esta imagen del cuenta kilómetros (odómetro) de un coche. Encuentra el número de kilómetros totales del coche (kilometraje total). Asegúrate de evitar parciales (trip) si es posible.
Devuelve únicamente el valor en un objeto JSON bajo la clave 'km' (número entero). Si no se detecta de forma clara o la imagen no es de un odómetro, devuelve -1.`
          }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            km: { type: Type.INTEGER }
          },
          required: ["km"]
        }
      }
    });

    const parsedData = parseGeminiJson<{ km?: number }>(response.text, { km: -1 });
    res.json({ km: typeof parsedData.km === 'number' ? parsedData.km : -1 });
  } catch (error: any) {
    console.error("Error extracting mileage data:", error);
    res.status(500).json({ error: error?.message || "Error processing mileage odometer image" });
  }
});

app.post("/api/gemini/validate-photo", async (req, res) => {
  try {
    const { base64Image, label } = req.body;
    const b64 = await getImageBase64(base64Image);
    
    if (!b64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen" });
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{
        role: "user",
        parts: [
          {
            inlineData: {
              data: b64,
              mimeType: detectImageMimeType(b64)
            }
          },
          {
            text: `Analiza si esta foto corresponde a la categoría '${label}' de un vehículo.

REGLAS DE FLEXIBILIDAD:
1. Sé tolerante con la orientación: A veces es difícil distinguir entre el lado izquierdo y derecho si no hay puntos de referencia claros. Si la foto muestra la parte del vehículo correcta (ej. un lateral, una diagonal, un neumático), dalo por válido aunque el lado (izq/der) sea dudoso.
2. Sé tolerante con planos cerrados: Si la imagen es un detalle (como un neumático o una llanta) y coincide con lo solicitado, acéptala aunque no se vea el resto del coche para confirmar la posición exacta.
3. El objetivo es confirmar que NO es una foto de algo totalmente distinto o una vista claramente incorrecta (ej. interior cuando se pide frontal).

Responde en formato JSON con 'isValid' (boolean) y 'reason' (string breve si es rechazada).`
          }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isValid: { type: Type.BOOLEAN },
            reason: { type: Type.STRING }
          },
          required: ["isValid"]
        }
      }
    });

    res.json(parseGeminiJson(response.text, { isValid: false, reason: "Error de análisis" }));
  } catch (error: any) {
    console.error("Error validating photo:", error);
    res.status(500).json({ error: error?.message || "Error validating photo" });
  }
});

app.post("/api/gemini/analyze-damages", async (req, res) => {
  try {
    const { base64Image, mimeType } = req.body;
    const b64 = await getImageBase64(base64Image);
    
    if (!b64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen" });
    }

    const resolvedMimeType = detectImageMimeType(b64, mimeType);
    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{
        role: "user",
        parts: [
          {
            inlineData: {
              data: b64,
              mimeType: resolvedMimeType
            }
          },
          {
            text: `Analiza esta foto de un vehículo e identifica desperfectos con un alto nivel de detalle y precisión profesional.
          Mapea los daños a los siguientes IDs si son aplicables:
          Zonas (Diagrama): front, hood, roof, trunk, left_front_door, left_rear_door, right_front_door, right_rear_door, left_front_wing, right_front_wing, left_rear_wing, right_rear_wing.
          Mecánica: engine, clutch, gearbox, brakes, steering, lights, ac, battery.
          Carrocería: windshield, seats, paint, dents, scratches, mirrors.
          
          REGLA ESPECIAL PARA RUEDAS/LLANTAS: Si la foto es de una rueda/llanta, concéntrate especialmente en analizar la llanta: busca marcas de roces de bordillo, golpes en la aleación, arañazos o abolladuras en la llanta.
          
          Responde en JSON con:
          - 'damages': lista de IDs de zonas con daños.
          - 'mechanical': lista de IDs de mecánica con fallos.
          - 'bodywork': lista de IDs de carrocería con fallos.
          - 'observations': descripción DETALLADA y PROFESIONAL (máximo 25 palabras) de los desperfectos específicos encontrados en la imagen (p. ej. "Arañazos moderados en la llanta de aleación" o "Abolladura visible de 5cm con pérdida de pintura"). Si no hay ningún desperfecto, deja el campo totalmente vacío ("").`
          }
        ]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            damages: { type: Type.ARRAY, items: { type: Type.STRING } },
            mechanical: { type: Type.ARRAY, items: { type: Type.STRING } },
            bodywork: { type: Type.ARRAY, items: { type: Type.STRING } },
            observations: { type: Type.STRING }
          }
        }
      }
    });

    res.json(parseGeminiJson(response.text, { damages: [], mechanical: [], bodywork: [], observations: "" }));
  } catch (error: any) {
    console.error("Error analyzing damages:", error);
    res.status(500).json({ error: error?.message || "Error analyzing damages" });
  }
});

app.post("/api/gemini/compare-photos", async (req, res) => {
  try {
    const { originalPhotos, newPhotos } = req.body;
    
    const parts: any[] = [];
    
    // Describe the situation
    parts.push({ text: "Estás realizando una re-inspección de un vehículo. Compara las IMÁGENES ORIGINALES del estado previo con las IMÁGENES NUEVAS subidas hoy." });

    // Process original photos (limit to 3 for token safety)
    const originalsToCompare = (originalPhotos || [])
      .filter((p: any) => p.url && p.isValid !== false)
      .slice(0, 3);
      
    for (const p of originalsToCompare) {
      const b64 = await getImageBase64(p.url);
      if (b64) {
        parts.push({ text: `[ORIGINAL - ${p.label}]` });
        parts.push({
          inlineData: {
            data: b64,
            mimeType: "image/jpeg"
          }
        });
      }
    }

    // Process new photos (limit to 3 for token safety)
    const newsToCompare = (newPhotos || [])
      .filter((p: any) => p.url)
      .slice(0, 3);
      
    for (const p of newsToCompare) {
      const b64 = await getImageBase64(p.url);
      if (b64) {
        parts.push({ text: `[NUEVA - ${p.label}]` });
        parts.push({
          inlineData: {
            data: b64,
            mimeType: "image/jpeg"
          }
        });
      }
    }

    parts.push({ 
      text: "\nIdentifica discrepancias visuales: ¿Hay nuevos roces, abolladuras o suciedad que no estaban en las originales? ¿Se han reparado daños? Genera un MINI párrafo (máximo 50 palabras) muy directo. Si no hay cambios, di simplemente que el estado es idéntico." 
    });

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{ role: "user", parts: parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING }
          },
          required: ["summary"]
        }
      }
    });

    res.json(parseGeminiJson(response.text, { summary: "No se detectaron cambios significativos." }));
  } catch (error: any) {
    console.error("Error comparing photos:", error);
    res.status(500).json({ error: error?.message || "Error al comparar las fotos con IA" });
  }
});
app.post("/api/gemini/maquetar-foto", async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  try {
    const { base64Image, backgroundBase64, promptText, backgroundType, photoLabel } = req.body;
    console.log("[maquetar-foto] Received request via Sharp+imgly");

    if (!base64Image) {
      return res.status(400).json({ error: "Falta la imagen original" });
    }

    const origBase64 = await getImageBase64(base64Image);
    if (!origBase64) {
      return res.status(400).json({ error: "No se pudo procesar la imagen original de entrada en formato base64." });
    }
    const origBuffer = Buffer.from(origBase64, "base64");

    let finalBackgroundBase64 = "";
    if (backgroundType === 'toyota') {
      const localPath = path.join(process.cwd(), 'assets', 'showroom_toyota.jpg');
      if (fs.existsSync(localPath)) {
        finalBackgroundBase64 = fs.readFileSync(localPath, "base64");
      }
    } else if (backgroundType === 'lexus_cero') {
      const localPath = path.join(process.cwd(), 'assets', 'showroom_lexus_cero.jpg');
      if (fs.existsSync(localPath)) {
        finalBackgroundBase64 = fs.readFileSync(localPath, "base64");
      }
    } else if (backgroundType === 'lexus_eco') {
      const localPath = path.join(process.cwd(), 'assets', 'showroom_lexus_eco.jpg');
      if (fs.existsSync(localPath)) {
        finalBackgroundBase64 = fs.readFileSync(localPath, "base64");
      }
    }

    if (!finalBackgroundBase64 && backgroundBase64) {
      if (backgroundBase64.startsWith("http")) {
        const fetchRes = await fetch(backgroundBase64);
        if (fetchRes.ok) {
          const arrayBuffer = await fetchRes.arrayBuffer();
          finalBackgroundBase64 = Buffer.from(arrayBuffer).toString("base64");
        }
      } else {
        finalBackgroundBase64 = backgroundBase64.split(',')[1] || backgroundBase64;
      }
    }

    if (!finalBackgroundBase64) {
      const toyotaPath = path.join(process.cwd(), 'assets', 'showroom_toyota.jpg');
      if (fs.existsSync(toyotaPath)) {
        finalBackgroundBase64 = fs.readFileSync(toyotaPath, "base64");
      }
    }

    const bgBuffer = Buffer.from(finalBackgroundBase64, "base64");

    const bgMetadata = await sharp(bgBuffer).metadata();
    const bgWidth = bgMetadata.width || 1024;
    const bgHeight = bgMetadata.height || 768;
    const bgFormat = bgMetadata.format || "jpeg";
    const bgMimeType = bgFormat === "png" ? "image/png" : "image/jpeg";

    const origMetadata = await sharp(origBuffer).metadata();
    const origFormat = origMetadata.format || "jpeg";
    const origMimeType = origFormat === "png" ? "image/png" : "image/jpeg";

    const ratio = bgWidth / bgHeight;
    let configAspectRatio = "4:3"; // Default for showroom
    if (Math.abs(ratio - 1) < 0.1) configAspectRatio = "1:1";
    else if (Math.abs(ratio - (16/9)) < 0.1) configAspectRatio = "16:9";
    else if (Math.abs(ratio - (4/3)) < 0.1) configAspectRatio = "4:3";
    else if (Math.abs(ratio - (3/4)) < 0.1) configAspectRatio = "3:4";
    else if (Math.abs(ratio - (9/16)) < 0.1) configAspectRatio = "9:16";

    console.log(`[maquetar-foto] Editing image with gemini-3.1-flash-image (aspectRatio: ${configAspectRatio}, formats - orig: ${origMimeType}, bg: ${bgMimeType})...`);

    // We pass:
    // 1. The original car image
    // 2. The desired background image
    // 3. Clear professional instructions to segment the car perfectly and place it realism-preserving in the showroom
    const maquetarPrompt = buildMaquetarFotoPrompt({ backgroundType, photoLabel });

    const parts = [
      {
        inlineData: {
          data: origBase64,
          mimeType: origMimeType
        }
      },
      {
        inlineData: {
          data: finalBackgroundBase64,
          mimeType: bgMimeType
        }
      },
      {
        text: maquetarPrompt
      }
    ];

    const aiResponse = await ai.models.generateContent({
      model: PRECISION_IMAGE_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        imageConfig: {
          aspectRatio: configAspectRatio as any,
          imageSize: "1K"
        }
      }
    });

    let finalBase64 = "";
    if (aiResponse.candidates?.[0]?.content?.parts) {
      for (const part of aiResponse.candidates[0].content.parts) {
        if (part.inlineData && part.inlineData.data) {
          finalBase64 = part.inlineData.data;
          break;
        }
      }
    }

    if (!finalBase64) {
      throw new Error("No se recibió la imagen editada en la respuesta de Gemini.");
    }

    // Verificación Vision post-maquetación para asegurar eliminación de portaplacas / tiras publicitarias (ej. "HISPANESA")
    let plateCheck = await verifyMaquetarPlateCleanliness(ai, finalBase64, {
      backgroundType,
      photoLabel,
    });
    let plateCleanupAttempts = 0;
    const MAX_PLATE_CLEANUP_ATTEMPTS = 2;

    while (plateCheck && !plateCheck.clean && plateCleanupAttempts < MAX_PLATE_CLEANUP_ATTEMPTS) {
      plateCleanupAttempts += 1;
      console.warn(
        `[maquetar-foto] Plate check failed (${plateCheck.reason}). Running surgical cleanup attempt ${plateCleanupAttempts}/${MAX_PLATE_CLEANUP_ATTEMPTS}...`
      );
      try {
        const cleanupPrompt = buildMaquetarPlateCleanupPrompt({
          backgroundType,
          position: plateCheck.position,
          issueReason: plateCheck.reason,
        });
        const cleanupRes = await ai.models.generateContent({
          model: PRECISION_IMAGE_MODEL,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    data: finalBase64,
                    mimeType: "image/jpeg",
                  },
                },
                { text: cleanupPrompt },
              ],
            },
          ],
          config: {
            imageConfig: {
              aspectRatio: configAspectRatio as any,
              imageSize: "1K",
            },
          },
        });
        let cleanedBase64 = "";
        if (cleanupRes.candidates?.[0]?.content?.parts) {
          for (const part of cleanupRes.candidates[0].content.parts) {
            if (part.inlineData && part.inlineData.data) {
              cleanedBase64 = part.inlineData.data;
              break;
            }
          }
        }
        if (!cleanedBase64) break;
        finalBase64 = cleanedBase64;
        plateCheck = await verifyMaquetarPlateCleanliness(ai, finalBase64, {
          backgroundType,
          photoLabel,
        });
      } catch (cleanupErr: any) {
        console.warn(`[maquetar-foto] Plate cleanup attempt ${plateCleanupAttempts} error:`, cleanupErr?.message || cleanupErr);
        break;
      }
    }

    const fileName = `uploads/maq-${Date.now()}.jpg`;
    console.log("[maquetar-foto] Saving final image with fileName:", fileName);
    const publicUrl = await saveFileWithFallback(fileName, finalBase64, "image/jpeg");
    console.log("[maquetar-foto] File saved, URL:", publicUrl);

    res.json({
      success: true,
      url: publicUrl,
      plateVerified: plateCheck ? plateCheck.clean : false,
      plateCheckReason: plateCheck?.reason || null,
      plateCleanupAttempts,
    });
  } catch (error: any) {
    console.error("Error in maquetar-foto:", error);
    res.status(500).json({ error: error?.message || "No se pudo maquetar la foto. Hubo un error de procesamiento." });
  }
});
app.post("/api/gemini/classify-photos", async (req, res) => {
  console.log("[API] Hit classify-photos route");
  try {
    const { images, labels } = req.body;
    if (!images || !Array.isArray(images) || images.length === 0) {
      console.warn("[API] Classify-photos: Missing or invalid images array");
      return res.status(400).json({ error: "Faltan imágenes para clasificar" });
    }
    const validLabels = Array.isArray(labels)
      ? labels.map((l: any) => String(l || '').trim()).filter(Boolean)
      : [];
    if (validLabels.length === 0) {
      return res.status(400).json({ error: "Faltan etiquetas permitidas para clasificar" });
    }
    console.log(`[API] Classifying ${images.length} images...`);

    const parts: any[] = [];
    parts.push({ text: `Analiza estas ${images.length} imágenes de un vehículo. Clasifica CADA UNA de las imágenes asignándole una de las categorías del listado proporcionado. 

LISTADO DE CATEGORÍAS PERMITIDAS:
${validLabels.join(", ")}

REGLAS DE CLASIFICACIÓN (SÉ FLEXIBLE):
1. Una imagen SOLO puede pertenecer a UNA categoría.
2. Sé tolerante con la orientación: Si es difícil distinguir entre izquierda/derecha (ej. en neumáticos o laterales), asígnala a la categoría que mejor encaje aunque el lado sea incierto.
3. Sé tolerante con planos cerrados: Si la imagen es un detalle (llanta, neumático) asígnala a la categoría correspondiente (ej. Neumático Delantero Izquierdo) aunque falte contexto para confirmarlo al 100%.
4. Prioriza etiquetar todas las fotos con la mejor coincidencia posible.

Devuelve únicamente un objeto JSON donde cada clave sea el índice de la imagen (0, 1, 2...) y el valor sea la etiqueta exacta del listado anterior.` });

    // Process images (limit to 24 for safety)
    let addedImages = 0;
    for (let i = 0; i < Math.min(images.length, 24); i++) {
        const b64 = await getImageBase64(images[i]);
        if (b64) {
            addedImages += 1;
            parts.push({ text: `Imagen con índice [${i}]:` });
            parts.push({
                inlineData: {
                    data: b64,
                    mimeType: detectImageMimeType(b64)
                }
            });
        }
    }

    if (addedImages === 0) {
      return res.status(400).json({ error: "No se pudo decodificar ninguna imagen para clasificar" });
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [{ role: "user", parts: parts }],
      config: {
        responseMimeType: "application/json",
      }
    });

    res.json(parseGeminiJson<Record<string, string>>(response.text, {}));
  } catch (error: any) {
    console.error("Error classifying photos:", error);
    res.status(500).json({ error: error?.message || "Error classifying photos" });
  }
});

function cleanAndValidateSources(sources: any[]): any[] {
  if (!Array.isArray(sources)) return [];

  const seenUrls = new Set<string>();
  const cleaned: any[] = [];

  for (const src of sources) {
    if (!src || !src.uri) continue;
    let uri = src.uri.trim();
    const title = src.title || "Referencia real de mercado";
    const price = src.price || "";

    try {
      // Basic normalization of protocol
      if (uri.startsWith("http://")) {
        uri = "https://" + uri.substring(7);
      }
      if (!uri.startsWith("https://")) {
        continue;
      }

      const urlObj = new URL(uri);
      const host = urlObj.hostname.toLowerCase();
      const pathname = urlObj.pathname.toLowerCase();
      
      const ALLOWED_DOMAINS = [
        "coches.net",
        "autoscout24.es",
        "flexicar.es",
        "coches.com",
        "autocasion.com",
        "clicars.com",
        "milanuncios.com",
        "autohero.com"
      ];

      const isAllowedDomain = ALLOWED_DOMAINS.some(domain => host === domain || host === `www.${domain}`);
      if (!isAllowedDomain) {
        continue;
      }

      // REJECT GENERIC LINKS: Check if the path is too shallow or just the search root
      // Based on user requirements for specific path structures
      if (host.includes("coches.net")) {
        if (pathname === "/segunda-mano/" || pathname === "/segunda-mano") continue;
      } else if (host.includes("autoscout24")) {
        if (pathname === "/lst" || pathname === "/lst/") continue;
      } else if (host.includes("flexicar")) {
        if (pathname === "/segunda-mano/" || pathname === "/segunda-mano") continue;
      } else if (host.includes("coches.com")) {
        if (pathname === "/coches-segunda-mano" || pathname === "/coches-segunda-mano/") continue;
      } else if (host.includes("autocasion")) {
        if (pathname === "/coches-segunda-mano" || pathname === "/coches-segunda-mano/") continue;
      } else if (host.includes("clicars")) {
        if (pathname === "/coches-segunda-mano-ocasion" || pathname === "/coches-segunda-mano-ocasion/") continue;
      } else if (host.includes("milanuncios")) {
        if (pathname === "/coches-de-segunda-mano" || pathname === "/coches-de-segunda-mano/") continue;
      } else if (host.includes("autohero")) {
        if (pathname === "/es/search" || pathname === "/es/search/" || !urlObj.searchParams.has("brand")) continue;
      }

      // Check for generic landing page URLs
      if (pathname === "/" || pathname === "" || pathname === "/index.html") {
        continue;
      }

      // Build unique key to avoid duplication (ignore protocol and trailing slash)
      const cleanKey = `${host}${pathname.replace(/\/$/, "")}`;
      if (seenUrls.has(cleanKey)) {
        continue;
      }
      seenUrls.add(cleanKey);

      // Score the source to prioritize top portals
      let score = 50;
      if (host.includes("coches.net")) score = 100;
      else if (host.includes("autoscout24")) score = 95;
      else if (host.includes("flexicar")) score = 90;
      else if (host.includes("clicars")) score = 85;
      else if (host.includes("coches.com")) score = 80;
      else if (host.includes("autocasion")) score = 75;
      else if (host.includes("milanuncios")) score = 70;
      else if (host.includes("autohero")) score = 65;

      cleaned.push({
        title,
        uri,
        price: 0,
        score
      });

    } catch (e) {
      // Ignore invalid URL formatting
    }
  }

  // Sort by score (descending) and return without the score property
  return cleaned
    .sort((a, b) => b.score - a.score)
    .map(({ title, uri, price }) => ({ title, uri, price }));
}

app.post("/api/gemini/market-valuation", async (req, res) => {
  console.log("[API] Hit market-valuation route");
  try {
    const { brand_model, trim_level, reg_date, km, fuel, checklist } = req.body;

    // Calculate ranges for URLs as requested by user
    const yearFromDate = reg_date ? parseInt(reg_date.substring(0, 4)) : NaN;
    const numKm = parseInt(km);
    const minYear = isNaN(yearFromDate) ? "" : (yearFromDate - 1).toString();
    const maxYear = isNaN(yearFromDate) ? "" : (yearFromDate + 1).toString();
    const minKm = isNaN(numKm) ? "0" : Math.max(0, numKm - 50000).toString();
    const maxKm = isNaN(numKm) ? "" : (numKm + 50000).toString();
    
    // Process damages/mechanical checklist for a text summary to pass to the model
    const mechanicalIssues = checklist?.mechanical 
      ? Object.keys(checklist.mechanical).filter(key => checklist.mechanical[key] === true)
      : [];
    const bodyworkIssues = checklist?.bodywork
      ? Object.keys(checklist.bodywork).filter(key => checklist.bodywork[key] === true)
      : [];
    const mainDamages = checklist?.bodywork_damages || [];
    const observations = checklist?.observations || "";

    const searchQuery = `${brand_model} ${trim_level || ''} ${reg_date ? reg_date.substring(0,4) : ''} ${km ? km + ' km' : ''} precio de mercado España segunda mano`;
    console.log(`[API] Vehicle valuation query: "${searchQuery}"`);

    // Fetch approved feedback from the valuation_feedback collection to calibrate AI valuations
    let feedbackPromptSection = "";
    try {
      const feedbackSnap = await safeGetDocs("valuation_feedback", [
        { field: "is_approved", op: "==", value: true }
      ], req);
        
      if (feedbackSnap.docs.length > 0) {
        feedbackPromptSection = "\n\nFEEDBACK HISTÓRICO Y CORRECCIONES DE LOS TASADORES (Utiliza estrictamente estos comentarios reales de tasadores humanos para calibrar y ajustar tus estimaciones de precio):\n";
        feedbackSnap.docs.forEach((docSnap) => {
          const fb = docSnap.data();
          feedbackPromptSection += `- Vehículo: ${fb.vehicle_details || "N/D"} | Sugerencia IA anterior: ${fb.ai_recommended_price || "N/D"} € | Corrección del tasador: "${fb.feedback_text}"\n`;
        });
        feedbackPromptSection += "\nToma este feedback como lección aprendida: si un tasador indica que el precio de un modelo de coche es más alto o más bajo debido a factores como alta demanda local, devaluación o motorizaciones específicas, calibra tu valoración actual correspondientemente.";
      }
    } catch (fbErr) {
      console.warn("Could not load valuation feedback to inject into prompt:", fbErr);
    }

    const response = await ai.models.generateContent({
      model: PRIMARY_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Eres un sistema experto de valoración de vehículos usados para concesionarios en España.
Tus usuarios son tasadores profesionales de vehículos que necesitan evaluar el precio real de mercado basándose en la situación del mercado de segunda mano actual.

REGLA CRÍTICA DE BÚSQUEDA Y FUENTES:
Solo puedes realizar búsquedas y referenciar anuncios de los siguientes portales, respetando estrictamente sus estructuras de URL.
NUNCA utilices links genéricos (ej: https://www.coches.net/segunda-mano/). El link DEBE ser específico al modelo y aplicar los filtros indicados abajo.

Estructuras permitidas (RESPETAR ESTRICTAMENTE):
1. Coches.net (REGLA ESPECIAL): 
   URL base: https://www.coches.net/{marca}/{modelo}/segunda-mano/
   FILTROS OBLIGATORIOS (RANGOS CALCULADOS):
   - Año: Entre ${minYear} y ${maxYear} (MinYear=${minYear}&MaxYear=${maxYear})
   - Kilómetros: Entre ${minKm} y ${maxKm} (MinKms=${minKm}&MaxKms=${maxKm})
   Ejemplo de URL completa: https://www.coches.net/{marca}/{modelo}/segunda-mano/?MinYear=${minYear}&MaxYear=${maxYear}&MinKms=${minKm}&MaxKms=${maxKm}

2. AutoScout24: https://www.autoscout24.es/lst/{marca}/{modelo}
3. Flexicar: https://www.flexicar.es/{marca}/{modelo}/segunda-mano/
4. Coches.com: https://www.coches.com/coches-segunda-mano/{marca}-{modelo}.htm
5. Autocasion: https://www.autocasion.com/coches-segunda-mano/{marca}-{modelo}-ocasion
6. Clicars: https://www.clicars.com/coches-segunda-mano-ocasion/{marca}/{modelo}
7. Milanuncios: https://www.milanuncios.com/coches-de-segunda-mano/{marca}-{modelo}.htm
8. Autohero: https://www.autohero.com/es/search/?brand={marca}&model={modelo}

NUNCA pongas un link roto o genérico. Cualquier link que sea simplemente el dominio o la raíz del buscador será rechazado.
Si no encuentras el modelo exacto en un portal, usa el listado filtrado por marca/modelo en ese portal aplicando los mismos rangos.

Por favor, realiza un estudio del estado del mercado para el siguiente coche:
- Marca y modelo: ${brand_model}
- Acabado/Equipamiento/Versión: ${trim_level || 'De serie / No especificado'}
- Año o fecha de primera matriculación: ${reg_date || 'No especificado'}
- Kilometraje: ${km || 0} km
- Combustible: ${fuel || 'No especificado'}

Estado reportado:
- Incidencias mecánicas detectadas: ${mechanicalIssues.length > 0 ? mechanicalIssues.join(", ") : "Ninguna detectada"}
- Incidencias generales de carrocería: ${bodyworkIssues.length > 0 ? bodyworkIssues.join(", ") : "Ninguna detectada"}
- Zonas de chapa dañadas detectadas: ${mainDamages.length > 0 ? mainDamages.join(", ") : "Ninguna detectada"}
- Observaciones de inspección: "${observations || "Ninguna adicional"}"

Instrucciones de búsqueda:
Utiliza obligatoriamente la herramienta de Google Search para localizar anuncios reales de este coche en España (del mismo año y kilometraje aproximado) ÚNICAMENTE en los portales listados arriba.
Analiza las referencias de precios de venta al público (PVP) que encuentres.

DEBES incluir el link o URL exacta de la web de donde estás extrayendo los precios de tasación.
NUNCA incluyas un link roto o genérico. El link debe llevar directamente al anuncio o al listado filtrado específico.
${feedbackPromptSection}

Genera un JSON estructurado con los siguientes valores:
1. 'retailMin': El precio de venta al público mínimo razonable de mercado secundario (en euros).
2. 'retailMax': El precio de venta al público máximo razonable de mercado secundario (en euros).
3. 'marketAverage': El precio de venta al público medio de vehículos similares (en euros).
4. 'recommendedOffer': La oferta de compra o tasación que el concesionario le debería proponer al cliente que vende el coche (en euros). Debe ser menor que 'marketAverage' para cubrir recondicionamientos e incluir margen de beneficio (idealmente entre un 15% y un 30% por debajo del mercado, descontando también un estimado para reparar los daños reportados).
5. 'reasoning': Análisis detallado en español (en markdown, un párrafo o dos) justificando el valor de tasación propuesto.
6. 'sources': Un array de objetos con ofertas reales que has visto en la búsqueda. Cada objeto debe tener:
   - 'title': Título del anuncio real.
   - 'uri': La URL exacta, directa y completa (real y funcional).
   - 'price': El precio del anuncio (ej: "15.900 €").

IMPORTANTE: Toda la respuesta debe estar estructurada exactamente bajo el esquema JSON solicitado.`
            }
          ]
        }
      ],
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            retailMin: { type: Type.NUMBER },
            retailMax: { type: Type.NUMBER },
            marketAverage: { type: Type.NUMBER },
            recommendedOffer: { type: Type.NUMBER },
            reasoning: { type: Type.STRING },
            sources: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  uri: { type: Type.STRING },
                  price: { type: Type.STRING }
                },
                required: ["title", "uri"]
              }
            }
          },
          required: ["retailMin", "retailMax", "marketAverage", "recommendedOffer", "reasoning", "sources"]
        }
      }
    });

    const parsedData = parseGeminiJson<Record<string, any>>(response.text, {});
    
    // Extraer enlaces de búsqueda 100% reales y verificados directamente de los metadatos de Google Search Grounding
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const verifiedLinks = groundingChunks
      .map((chunk: any) => {
        if (chunk?.web?.uri) {
          return {
            title: chunk.web.title || "Referencia real de mercado",
            uri: chunk.web.uri,
            price: ""
          };
        }
        return null;
      })
      .filter(Boolean);

    console.log(`[API] Grounding metadata returned ${verifiedLinks.length} verified real links.`);

    const mergedList = [
      ...(parsedData.sources || []),
      ...verifiedLinks
    ];

    parsedData.sources = cleanAndValidateSources(mergedList).slice(0, 6);

    res.json(parsedData);
  } catch (error: any) {
    console.error("Error in market-valuation Gemini:", error);
    res.status(500).json({ error: error?.message || "Error al obtener la valoración del coche con IA" });
  }
});
}
