import { Bucket, File } from '@google-cloud/storage';
import {
  resolveServerFirestoreDatabaseId,
  resolveStockPhotosRootPrefix,
} from '../config/firestoreDb.js';
import { PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL } from './aiClient.js';

export function getStockPhotosRoot(): string {
  const databaseId = resolveServerFirestoreDatabaseId({
    envDatabaseId: process.env.FIRESTORE_DATABASE_ID,
    nodeEnv: process.env.NODE_ENV,
  });
  return resolveStockPhotosRootPrefix({
    envPrefix: process.env.STOCK_PHOTOS_PREFIX,
    databaseId,
    nodeEnv: process.env.NODE_ENV,
  });
}

export function getStockPhotosGenericasRoot(): string {
  return `${getStockPhotosRoot()}/GENERICAS`;
}

export function getStockPhotosMaquetadasRoot(): string {
  return `${getStockPhotosRoot()}/maquetadas`;
}

export interface StockPhotoItem {
  fileName: string;
  path: string;
  url: string;
  index: number;
  tag?: string;
  isFrontPlate?: boolean;
  isRearPlate?: boolean;
  isOdometer?: boolean;
}

export interface StockPhotoPack {
  id: string;
  dirPath: string;
  marca: string;
  modelo: string;
  anio: string;
  version: string;
  color: string;
  photoCount: number;
  samplePhotoUrl: string;
}

export interface StockPhotosCatalog {
  packs: StockPhotoPack[];
  marcas: string[];
  totalPhotos: number;
  totalPacks: number;
}

export const PHOTO_ANGLE_TAGS = [
  'DIAGONAL DELANTERA DERECHA',
  'FRONTAL',
  'DIAGONAL DELANTERA IZQUIERDA',
  'LATERAL DERECHO',
  'LATERAL IZQUIERDO',
  'TRASERA',
  'DIAGONAL TRASERA DERECHA',
  'DIAGONAL TRASERA IZQUIERDA',
  'INTERIOR / SALPICADERO',
  'ASIENTOS DELANTEROS',
  'ASIENTOS TRASEROS',
  'MALETERO',
  'DETALLE LLANTA',
  'DETALLE',
  'CUENTAKILÓMETROS',
  'OTRA',
] as const;

export type PhotoAngleTag = (typeof PHOTO_ANGLE_TAGS)[number];

// In-memory cache for catalog (keyed by prefix so test/prod overrides never collide)
let cachedCatalog: { prefix: string; timestamp: number; data: StockPhotosCatalog } | null = null;
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export function invalidateCatalogCache(): void {
  cachedCatalog = null;
}

/**
 * Normaliza y limpia cadenas para rutas y visualización en MAYÚSCULAS.
 */
export function sanitizeUpper(str: any, defaultVal = 'GENERAL'): string {
  if (!str || typeof str !== 'string') return defaultVal;
  const cleaned = str
    .trim()
    .toUpperCase()
    .replace(/[\/\\?%*:|"<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || defaultVal;
}

/**
 * Detecta si una foto corresponde a un primer plano del cuentakilómetros / cuadro de instrumentos.
 * Estas fotos deben excluirse de las fotos de tasación comerciales según requerimiento de negocio.
 */
export function isOdometerPhoto(fileName: string, tag?: string): boolean {
  const text = `${fileName} ${tag || ''}`.toLowerCase();
  return (
    /cuentakilometro|cuenta.?kilometro|odomet|cuadro|instrument|cluster|speedomet|velocimet|tacometro|km_cerca|cuentakm/i.test(
      text
    ) ||
    /cuentakilometros/i.test(text) ||
    /cuenta[\s_-]?km/i.test(text) ||
    text.includes('cuentakilómetros')
  );
}

/**
 * Detecta si una foto corresponde a la Diagonal Delantera Derecha (vista 3/4 frontal derecha).
 * Esta foto siempre debe mostrarse como foto número 1 / portada de la maquetación.
 */
export function isDiagonalDelanteraDerecha(fileName: string, tag?: string): boolean {
  const text = `${fileName} ${tag || ''}`.toLowerCase();
  if (
    text.includes('diagonal delantera derecha') ||
    text.includes('diagonal_delantera_derecha') ||
    text.includes('diagonal_del_der') ||
    text.includes('delantera_derecha') ||
    text.includes('frontal_derecha')
  ) {
    return true;
  }
  if (
    text.includes('front_right') ||
    text.includes('front_quarter_right') ||
    text.includes('portada') ||
    text.includes('cover')
  ) {
    return true;
  }
  // En la mayoría de packs de estudio estándar, el archivo _01.jpg o (1).jpg es la diagonal delantera derecha
  return /(?:^|[\/_\s\(-])0?1(?:\.|\)|_|\s|$)/i.test(fileName);
}

/**
 * Infiere la etiqueta o ángulo de una fotografía basándose en su nombre de archivo o posición.
 */
export function inferPhotoAngle(fileName: string, index?: number): string {
  const lower = fileName.toLowerCase();
  if (isOdometerPhoto(lower)) return 'CUENTAKILÓMETROS';
  if (isDiagonalDelanteraDerecha(lower) || index === 0) return 'DIAGONAL DELANTERA DERECHA';
  if (lower.includes('diagonal_delantera_izq') || lower.includes('delantera_izquierda'))
    return 'DIAGONAL DELANTERA IZQUIERDA';
  if (lower.includes('frontal') || lower.includes('morro')) return 'FRONTAL';
  if (lower.includes('diagonal_trasera_der') || lower.includes('trasera_derecha'))
    return 'DIAGONAL TRASERA DERECHA';
  if (lower.includes('diagonal_trasera_izq') || lower.includes('trasera_izquierda'))
    return 'DIAGONAL TRASERA IZQUIERDA';
  if (
    lower.includes('trasera') ||
    lower.includes('culera') ||
    lower.includes('detras') ||
    lower.includes('rear') ||
    lower.includes('posterior') ||
    lower.includes('zaga') ||
    lower.includes('maletero')
  )
    return 'TRASERA';
  if (lower.includes('lateral_der') || lower.includes('perfil_der')) return 'LATERAL DERECHO';
  if (lower.includes('lateral_izq') || lower.includes('perfil_izq')) return 'LATERAL IZQUIERDO';
  if (
    lower.includes('interior') ||
    lower.includes('salpicadero') ||
    lower.includes('volante') ||
    lower.includes('dashboard')
  )
    return 'INTERIOR / SALPICADERO';
  if (lower.includes('asiento') || lower.includes('tapiceria')) return 'ASIENTOS DELANTEROS';
  if (lower.includes('llanta') || lower.includes('rueda')) return 'DETALLE LLANTA';
  if (lower.includes('detalle')) return 'DETALLE';

  // Fallback por posición o número de foto en el pack estándar (Foto #4 / #5 suele ser trasera)
  if (index === 3 || /(?:^|[\/_\s\(-])0?4(?:\.|\)|_|\s|$)/i.test(fileName)) return 'TRASERA';
  if (index === 4 || /(?:^|[\/_\s\(-])0?5(?:\.|\)|_|\s|$)/i.test(fileName)) return 'DIAGONAL TRASERA DERECHA';
  if (index === 1 || /(?:^|[\/_\s\(-])0?2(?:\.|\)|_|\s|$)/i.test(fileName)) return 'FRONTAL';

  return 'OTRA';
}

/**
 * Parsea los componentes de ruta de un directorio de fotos de stock.
 * Soporta las variaciones existentes en el bucket:
 * - MARCA / MODELO / ANIO / VERSION / COLOR
 * - MARCA / MODELO / ANIO / VERSION / COLOR / MATRICULA
 * - MARCA / MODELO / VERSION / COLOR
 * - MARCA / MODELO / COLOR
 */
export function parsePackDir(parts: string[]): {
  marca: string;
  modelo: string;
  anio: string;
  version: string;
  color: string;
} {
  const marca = sanitizeUpper(parts[0], 'VARIAS');
  const modelo = sanitizeUpper(parts[1], 'GENERAL');
  let anio = 'TODOS';
  let version = 'GENERAL';
  let color = 'GENERAL';

  const isYearPattern = (s: string) =>
    /\d{4}/.test(s) || /^(TODOS|ALL|SIN[_\s-]*A[ÑN]O)$/i.test(s.trim());

  if (parts.length >= 6) {
    anio = sanitizeUpper(parts[2], 'TODOS');
    version = sanitizeUpper(parts[3], 'GENERAL');
    color = sanitizeUpper(parts[4], 'GENERAL');
  } else if (parts.length === 5) {
    if (isYearPattern(parts[2])) {
      anio = sanitizeUpper(parts[2], 'TODOS');
      version = sanitizeUpper(parts[3], 'GENERAL');
      color = sanitizeUpper(parts[4], 'GENERAL');
    } else {
      version = sanitizeUpper(parts[2], 'GENERAL');
      color = sanitizeUpper(parts[3], 'GENERAL');
    }
  } else if (parts.length === 4) {
    if (isYearPattern(parts[2])) {
      anio = sanitizeUpper(parts[2], 'TODOS');
      color = sanitizeUpper(parts[3], 'GENERAL');
    } else {
      version = sanitizeUpper(parts[2], 'GENERAL');
      color = sanitizeUpper(parts[3], 'GENERAL');
    }
  } else if (parts.length === 3) {
    color = sanitizeUpper(parts[2], 'GENERAL');
  }

  return { marca, modelo, anio, version, color };
}

/**
 * Ordenación natural para nombres de archivo (ej. 01, 02, 10 o (1), (2), (10)).
 */
export function naturalSortFiles<T extends { fileName: string }>(files: T[]): T[] {
  return [...files].sort((a, b) =>
    a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' })
  );
}

/**
 * Ordena las fotos de un pack para la exposición y tasación:
 * 1. Excluye fotos de cuentakilómetros si excludeOdometer = true
 * 2. Ordena naturally por nombre de archivo
 * 3. Garantiza que la Diagonal Delantera Derecha sea SIEMPRE la foto #1 (portada)
 */
export function sortPackPhotosForExposition<T extends { fileName: string; tag?: string }>(
  files: T[],
  excludeOdometer = true
): T[] {
  let list = excludeOdometer ? files.filter((f) => !isOdometerPhoto(f.fileName, f.tag)) : [...files];
  list = naturalSortFiles(list);

  // Buscar Diagonal Delantera Derecha para ponerla al inicio si no lo está ya
  const frontRightIdx = list.findIndex(
    (f) =>
      f.tag === 'DIAGONAL DELANTERA DERECHA' ||
      isDiagonalDelanteraDerecha(f.fileName, f.tag)
  );

  if (frontRightIdx > 0) {
    const [frontRightPhoto] = list.splice(frontRightIdx, 1);
    list.unshift(frontRightPhoto);
  }

  return list;
}

export interface PlateVisionAnalysis {
  hasPlate: boolean;
  platePosition: 'FRONT' | 'REAR' | 'NONE';
  currentText: string;
  alreadyHasDealerText: boolean;
  hasPlateFrameAd?: boolean;
}

export interface PlateReplacementDecision {
  action: 'REPLACE_FRONT_DEALER' | 'REPLACE_REAR_PLATE' | 'OMIT';
  reason: string;
  targetPlateText?: string;
  isDealerPlate?: boolean;
  isFront?: boolean;
  prompt?: string;
}

/**
 * Extrae y parsea JSON de respuestas de IA incluso si vienen envueltas en bloques markdown ```json.
 */
export function parseAiJsonSafe<T = Record<string, any>>(rawText: string): T | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Detecta si un texto de matrícula contiene dígitos numéricos de matriculación (2 o más dígitos seguidos).
 */
export function hasNumericRegistration(text: string): boolean {
  return /\d{2,}/.test(String(text || ''));
}

/**
 * Prompt quirúrgico para la sustitución de la matrícula delantera por la placa de ocasión.
 * Directiva estricta: NO modificar ningún otro píxel de la imagen (pintura, faros, llantas, fondo, etc.),
 * prohibir números/banda azul europea y eliminar portaplacas/publicidad de otros concesionarios.
 */
export function buildFrontPlateSurgicalPrompt(dealerPlateText: string): string {
  return `You are a surgical automotive image editor.
MANDATORY DIRECTIVE: You MUST ONLY edit the vehicle's FRONT license plate rectangle and its immediate license plate holder/frame (portaplacas). Under NO circumstances should any other pixel in the photograph be changed.
PRESERVE UNALTERED: Car paint, bodywork color, headlights, front grille, brand emblem/badge, bumper, hood, windshield, mirrors, wheels, tires, ground, shadows, reflections, and studio background.
EXACT EDIT REQUIRED:
- Detect the front license plate rectangle and any surrounding/bottom plastic license plate frame (portaplacas) OR any thin printed/colored advertising strip along the bottom edge of the plate/acrylic holder.
- COMPLETELY REMOVE any existing license plate numbers, blue EU band, and ANY portaplacas / dealer frame / printed or colored bottom advertising strip with third-party dealership names (such as "HISPANESA", "Toyota Huelva", etc.), cities, phone numbers, logos, or URLs; cleanly restore the exact bumper/grille surface where the frame/strip was.
- Replace ONLY the front license plate with a clean, frameless solid matte-black dealer exhibition plate — with NO numbers, NO digits, NO Spanish registration characters, NO bottom strip, and NO blue European strip.
- Center the exact text "${dealerPlateText}" in crisp, clean, bold white lettering.
- Keep the exact position, size, angle, and perspective of the license plate area without any advertising frame or strip underneath.
- Do NOT modify any other part of the vehicle.`;
}

/**
 * Prompt quirúrgico para la sustitución de la matrícula trasera por la del vehículo.
 * Directiva estricta: NO modificar ningún otro píxel de la imagen, usar formato europeo y
 * eliminar completamente cualquier portaplacas o tira publicitaria impresa debajo de la matrícula trasera.
 */
export function buildRearPlateSurgicalPrompt(targetPlate: string): string {
  return `You are a surgical automotive image editor.
MANDATORY DIRECTIVE: You MUST ONLY edit the vehicle's REAR license plate rectangle and its immediate license plate holder/frame (portaplacas) and recess. Under NO circumstances should any other pixel in the photograph be changed.
PRESERVE UNALTERED: Car paint, bodywork color, taillights, rear bumper, exhaust, model badges, spoiler, wheels, tires, ground, shadows, reflections, and studio background.
EXACT EDIT REQUIRED:
- Detect the rear license plate AND any plastic license plate frame/holder (portaplacas) OR any thin printed/colored bottom advertising band/strip attached to or integrated along the bottom edge of the plate or acrylic holder.
- COMPLETELY REMOVE any portaplacas, plastic frame, border, and ANY printed/colored bottom advertising strip below or on the lower edge of the rear license plate (remove ALL dealership names such as "HISPANESA", "Toyota Huelva", logos, cities, phone numbers, colored cyan/blue/black lower bands, or websites — leave ZERO text or graphic strip under the registration).
- Render a clean, crisp rectangular, completely frameless European license plate: pure white reflective background with black text and the blue EU strip (European Union band with letter E) on the left side, ending cleanly at a straight bottom edge with ZERO lower advertising strip or sub-band.
- Edit ONLY the characters on the rear license plate to display the exact vehicle registration: "${targetPlate}".
- Mount the clean frameless plate directly flush onto the painted tailgate/bumper, cleanly filling the area where the portaplacas/frame/bottom strip was with the exact matching car body paint color, reflections, and natural subtle shadow.
- Do NOT use a black background or dealer text on the rear plate.
- Keep the exact position, angle, and perspective of the license plate area without any portaplacas frame or bottom advertising strip.
- Do NOT modify any other part of the vehicle.`;
}

/**
 * Evalúa las directivas del usuario para la sustitución de matrícula:
 * 1. Si en la foto no se ve una matrícula simplemente OMÍTELA.
 * 2. Si se ve la matrícula DELANTERA: Revisa que ponga toyota o lexus ocasión (sin números ni portaplacas). Si no, LO PONES CON IA. Si ya lo pone limpio, OMÍTELA.
 * 3. Si se ve la matrícula trasera: Cambias la matrícula por la matrícula del coche y eliminas portaplacas/publicidad.
 */
export function evaluatePlateReplacementDecision(params: {
  brand: string;
  vehiclePlate: string;
  analysis: PlateVisionAnalysis;
}): PlateReplacementDecision {
  const { brand, vehiclePlate, analysis } = params;
  const brandUpper = (brand || '').trim().toUpperCase();
  const isLexus = brandUpper.includes('LEXUS');

  // Regla 1: Si no se ve matrícula, omitir
  if (!analysis.hasPlate || analysis.platePosition === 'NONE') {
    return {
      action: 'OMIT',
      reason: 'No license plate visible in photo',
    };
  }

  // Regla 2: Matrícula delantera
  if (analysis.platePosition === 'FRONT') {
    const dealerPlateText = isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión';
    const currentNorm = (analysis.currentText || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const hasNumbers = hasNumericRegistration(analysis.currentText || '');
    const matchesExpectedBrand = isLexus
      ? currentNorm.includes('lexus') && !currentNorm.includes('toyota')
      : currentNorm.includes('toyota') && currentNorm.includes('ocasion') && !currentNorm.includes('lexus');

    const alreadyHasDealer =
      !hasNumbers &&
      !analysis.hasPlateFrameAd &&
      (matchesExpectedBrand || (analysis.alreadyHasDealerText && !currentNorm));

    if (alreadyHasDealer) {
      return {
        action: 'OMIT',
        reason: `Front plate already displays "${dealerPlateText}"`,
      };
    }

    return {
      action: 'REPLACE_FRONT_DEALER',
      reason: hasNumbers
        ? `Replace numeric front plate "${analysis.currentText}" with "${dealerPlateText}" dealer exhibition plate`
        : analysis.hasPlateFrameAd
          ? `Remove front portaplacas/frame and ensure "${dealerPlateText}" dealer exhibition plate`
          : `Replace front plate with "${dealerPlateText}" dealer exhibition plate`,
      targetPlateText: dealerPlateText,
      isDealerPlate: true,
      isFront: true,
      prompt: buildFrontPlateSurgicalPrompt(dealerPlateText),
    };
  }

  // Regla 3: Matrícula trasera
  if (analysis.platePosition === 'REAR') {
    const targetPlate = (vehiclePlate || '').trim().toUpperCase() || '1234 ABC';
    const cleanCurrent = (analysis.currentText || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cleanTarget = targetPlate.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

    if (cleanCurrent && cleanTarget && cleanCurrent === cleanTarget && !analysis.hasPlateFrameAd) {
      return {
        action: 'OMIT',
        reason: `Rear plate already displays vehicle plate "${targetPlate}"`,
      };
    }

    return {
      action: 'REPLACE_REAR_PLATE',
      reason:
        cleanCurrent === cleanTarget && analysis.hasPlateFrameAd
          ? `Remove rear plate frame/portaplacas and keep vehicle registration "${targetPlate}"`
          : `Replace rear plate with vehicle registration "${targetPlate}"`,
      targetPlateText: targetPlate,
      isDealerPlate: false,
      isFront: false,
      prompt: buildRearPlateSurgicalPrompt(targetPlate),
    };
  }

  return {
    action: 'OMIT',
    reason: 'Plate position unhandled or not recognized',
  };
}

/**
 * Analiza la fotografía con Gemini Vision para detectar presencia de matrícula, posición y portaplacas.
 * Devuelve null si todos los modelos de Vision fallan para activar la heurística de respaldo.
 */
export async function detectLicensePlateWithAi(
  ai: any,
  imageBuffer: Buffer,
  mimeType: string,
  _brand: string
): Promise<PlateVisionAnalysis | null> {
  const parts = [
    {
      inlineData: {
        data: imageBuffer.toString('base64'),
        mimeType,
      },
    },
    {
      text: `You are an automotive computer vision expert.
Analyze this car image to determine if a vehicle license plate is clearly visible on the car itself.
Respond strictly in JSON format adhering to this structure:
{
  "hasPlate": boolean,
  "platePosition": "FRONT" | "REAR" | "NONE",
  "currentText": string,
  "alreadyHasDealerText": boolean,
  "hasPlateFrameAd": boolean
}

Rules:
1. CRITICAL: Inspect ONLY the physical license plate mounted on the car's bumper or tailgate. COMPLETELY IGNORE any text, brand logo, banner, or wall signage in the studio background (for example, ignore "Toyota Ocasión" or "Lexus" logos printed on the studio wall).
2. "hasPlate": true ONLY if a vehicle license plate (front or rear) is clearly visible on the vehicle. If this is an interior photo, steering wheel, seats, dashboard, instrument cluster, odometer, wheel/rim, side profile without plates, or open trunk interior, set hasPlate to false.
3. "platePosition": "FRONT" if front plate on the car is visible, "REAR" if rear plate on the car is visible, or "NONE" if no plate is visible.
4. "currentText": Exact text or alphanumeric characters visible ONLY inside the car's physical license plate (e.g. "6408 LYZ", "Toyota Ocasión", "Lexus Ocasión", "1234 ABC", or empty string). NEVER copy wall signage text here.
5. "alreadyHasDealerText": true ONLY if the physical plate mounted on the car itself already displays dealer branding ("Toyota Ocasión" / "Lexus Ocasión") and contains NO registration numbers/digits. If the physical plate has numbers (e.g. "6408 LYZ"), you MUST set this to false even if the studio wall says "Toyota Ocasión".
6. "hasPlateFrameAd": true if there is ANY license plate frame/holder (portaplacas) OR any thin printed/colored bottom advertising strip/band attached to or underneath the bottom edge of the plate or plate recess (e.g., showing a dealership name like "HISPANESA" or "Toyota Huelva", city, phone number, website, logo, or cyan/blue/black lower advertising bar — even if thin, faint, or translucent).`,
    },
  ];

  const candidateModels = [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = response?.text || response?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = parseAiJsonSafe<Record<string, any>>(text);
      if (parsed && typeof parsed === 'object') {
        const currentText = String(parsed.currentText || '').trim();
        const hasNumbers = hasNumericRegistration(currentText);
        return {
          hasPlate: Boolean(parsed.hasPlate),
          platePosition: ['FRONT', 'REAR', 'NONE'].includes(parsed.platePosition)
            ? parsed.platePosition
            : 'NONE',
          currentText,
          alreadyHasDealerText: !hasNumbers && Boolean(parsed.alreadyHasDealerText),
          hasPlateFrameAd: Boolean(parsed.hasPlateFrameAd),
        };
      }
      console.warn(`[AI Plate Detection] Model ${modelName} returned unparseable JSON.`);
    } catch (err) {
      console.warn(`[AI Plate Detection] Vision model ${modelName} analysis error:`, err);
    }
  }

  return null;
}

export interface PlateVerificationResult {
  verified: boolean;
  detectedText: string;
  reason: string;
}

/**
 * Función pura que evalúa si el texto detectado en la matrícula cumple con las directivas de negocio:
 * - Para REPLACE_FRONT_DEALER: Debe mostrar "Toyota Ocasión" o "Lexus Ocasión", NUNCA números y sin portaplacas.
 * - Para REPLACE_REAR_PLATE: Debe mostrar la matrícula del vehículo (targetPlateText), NUNCA texto de ocasión ni publicidad de otros concesionarios y sin portaplacas.
 */
export function evaluatePlateVerificationText(params: {
  action: 'REPLACE_FRONT_DEALER' | 'REPLACE_REAR_PLATE';
  brand: string;
  targetPlateText?: string;
  detectedText: string;
  hasPlateFrameAd?: boolean;
}): { verified: boolean; reason: string } {
  const { action, brand, targetPlateText, detectedText, hasPlateFrameAd } = params;
  const isLexus = (brand || '').toUpperCase().includes('LEXUS');
  const expectedDealer = isLexus ? 'lexus ocasion' : 'toyota ocasion';
  const cleanDetected = (detectedText || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (action === 'REPLACE_FRONT_DEALER') {
    if (hasNumericRegistration(detectedText)) {
      return {
        verified: false,
        reason: `Front plate does not display required dealer branding "${isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión'}" — numeric registration characters remain ("${detectedText}")`,
      };
    }

    if (hasPlateFrameAd) {
      return {
        verified: false,
        reason: 'Front plate still has a portaplacas/advertising frame around or underneath it',
      };
    }

    const hasDealerBrand =
      cleanDetected.includes(expectedDealer) ||
      (cleanDetected.includes('ocasion') && (isLexus ? cleanDetected.includes('lexus') : cleanDetected.includes('toyota')));

    if (hasDealerBrand) {
      return { verified: true, reason: `Front plate correctly verified with dealer branding: "${detectedText}"` };
    }
    return {
      verified: false,
      reason: `Front plate does not display required dealer branding "${isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión'}" (detected: "${detectedText || 'ninguno'}")`,
    };
  }

  if (action === 'REPLACE_REAR_PLATE') {
    if (hasPlateFrameAd) {
      return {
        verified: false,
        reason: 'Rear plate still has a portaplacas/advertising strip underneath or around it',
      };
    }

    // Si la trasera muestra texto de ocasión, es un error de maquetación
    if (cleanDetected.includes('ocasion') || cleanDetected.includes('toyota') || cleanDetected.includes('lexus')) {
      return {
        verified: false,
        reason: `Rear plate incorrectly displays dealer exhibition branding instead of registration "${targetPlateText}"`,
      };
    }

    const cleanTarget = (targetPlateText || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const cleanDetAlpha = (detectedText || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

    if (cleanTarget && cleanDetAlpha.includes(cleanTarget)) {
      // Comprobar que no quede publicidad adicional pegada a la matrícula (p. ej. "7778 KVD HISPANESA" o URLs/teléfonos)
      const remainder = cleanDetAlpha.replace(cleanTarget, '').replace(/^E/, '');
      if (/[A-Z]{4,}/.test(remainder) || /\d{5,}/.test(remainder)) {
        return {
          verified: false,
          reason: `Rear plate still contains extraneous dealership/advertising text besides "${targetPlateText}" (detected: "${detectedText}")`,
        };
      }
      return { verified: true, reason: `Rear plate correctly verified with vehicle registration "${targetPlateText}"` };
    }

    return {
      verified: false,
      reason: `Rear plate does not display required registration "${targetPlateText}" (detected: "${detectedText || 'ninguno'}")`,
    };
  }

  return { verified: false, reason: 'Unknown plate replacement action' };
}

/**
 * Inspecciona con Gemini Vision la imagen generada para verificar si la matrícula fue sustituida según la directiva
 * y si se ha eliminado cualquier portaplacas/publicidad inferior. Nunca aprueba por fallback silencioso.
 */
export async function verifyPlateSubstituted(
  ai: any,
  imageBuffer: Buffer,
  mimeType: string,
  params: {
    action: 'REPLACE_FRONT_DEALER' | 'REPLACE_REAR_PLATE';
    brand: string;
    targetPlateText?: string;
  }
): Promise<PlateVerificationResult> {
  const { action, brand, targetPlateText } = params;
  const isLexus = (brand || '').toUpperCase().includes('LEXUS');
  const expectedDealer = isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión';

  const parts = [
    {
      inlineData: {
        data: imageBuffer.toString('base64'),
        mimeType,
      },
    },
    {
      text: `You are an automotive quality inspection AI verifying a license plate edit.
Examine this car photograph closely (especially the bottom edge of the license plate and plate recess) to check if the physical license plate mounted on the vehicle was properly replaced and ALL dealer frames/portaplacas/advertising strips were completely removed.
CRITICAL: Read ONLY the physical license plate mounted on the car itself; COMPLETELY IGNORE any dealership logos, banners, or wall text in the studio background (such as "Toyota Ocasión" printed on the wall).
Action expected: "${action}".
${
  action === 'REPLACE_FRONT_DEALER'
    ? `The front license plate on the car MUST be a solid black plate showing ONLY "${expectedDealer}" with ZERO digits/numbers and NO portaplacas or printed bottom advertising strip.`
    : `The rear license plate on the car MUST show ONLY the vehicle registration "${targetPlateText}", must NOT have dealer branding, and must be completely frameless with ZERO portaplacas, ZERO colored/printed bottom advertising band (e.g. "HISPANESA", "Toyota Huelva", phone numbers, websites), and ZERO extra text underneath or along the lower border of the plate.`
}

Respond ONLY in JSON format adhering to this schema:
{
  "verified": boolean,
  "detectedText": string,
  "hasPlateFrameAd": boolean,
  "reason": string
}
Rules:
1. "verified": true ONLY if the physical plate on the car clearly and visibly displays the expected text (${action === 'REPLACE_FRONT_DEALER' ? `"${expectedDealer}" with NO digits` : `"${targetPlateText}"`}) AND "hasPlateFrameAd" is false. If the plate still shows numbers on the front, is blank, blurred, wrong, or still has ANY portaplacas or thin printed/colored bottom advertising strip, set "verified": false.
2. "detectedText": ALL text visible on or directly along the border of the car's physical license plate (including any small dealer text printed along the bottom edge, never from the studio wall).
3. "hasPlateFrameAd": true if there is STILL ANY plastic plate frame/holder (portaplacas) OR any thin printed/colored bottom advertising strip/band, dealership name (like "HISPANESA", "Toyota Huelva", etc.), city, URL, phone number, or logo underneath or attached to the lower edge of the plate — even if subtle, faded, or translucent.
4. "reason": Brief explanation of verification decision.`,
    },
  ];

  const candidateModels = [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = response?.text || response?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = parseAiJsonSafe<Record<string, any>>(text);
      if (parsed && typeof parsed === 'object') {
        const detectedText = String(parsed.detectedText || '').trim();
        const hasPlateFrameAd = Boolean(parsed.hasPlateFrameAd);
        const evalResult = evaluatePlateVerificationText({
          action,
          brand,
          targetPlateText,
          detectedText,
          hasPlateFrameAd,
        });

        return {
          verified: Boolean(parsed.verified) && evalResult.verified,
          detectedText,
          reason: evalResult.verified ? (parsed.reason || evalResult.reason) : evalResult.reason,
        };
      }
      console.warn(`[AI Plate Verification] Model ${modelName} returned unparseable JSON.`);
    } catch (err: any) {
      console.warn(`[AI Plate Verification] Vision check call failed (${modelName}):`, err?.message || err);
    }
  }

  return {
    verified: false,
    detectedText: '',
    reason: 'No se pudo verificar la matrícula con Vision',
  };
}

/**
 * Determina la configuración y el prompt de sustitución de matrícula con IA.
 * Regla de negocio:
 * - Matrícula Delantera: Reemplazar con IA por matrícula negra con "Toyota Ocasión" o "Lexus Ocasión" si es Lexus (cualquier otra marca usa Toyota Ocasión).
 * - Matrícula Trasera: Sí debe verse pero hay que poner con IA la matrícula que viene en la ficha del coche.
 */
export function getPlateReplacementConfig(
  brand: string,
  vehiclePlate: string,
  angleOrTag?: string
): {
  isFront: boolean;
  plateText: string;
  isDealerPlate: boolean;
  prompt: string;
} {
  const brandUpper = (brand || '').trim().toUpperCase();
  const isLexus = brandUpper.includes('LEXUS');
  const tagUpper = (angleOrTag || '').trim().toUpperCase();

  const isRear =
    tagUpper.includes('TRASERA') ||
    tagUpper.includes('POSTERIOR') ||
    tagUpper.includes('REAR') ||
    tagUpper.includes('MALETERO') ||
    tagUpper.includes('CULERA') ||
    tagUpper.includes('DETRAS') ||
    tagUpper.includes('BACK') ||
    tagUpper.includes('ZAGA') ||
    tagUpper.includes('04') ||
    tagUpper.includes('05');

  const isFront = !isRear;

  if (isFront) {
    const dealerPlateText = isLexus ? 'Lexus Ocasión' : 'Toyota Ocasión';
    return {
      isFront: true,
      plateText: dealerPlateText,
      isDealerPlate: true,
      prompt: buildFrontPlateSurgicalPrompt(dealerPlateText),
    };
  } else {
    const targetPlate = (vehiclePlate || '').trim().toUpperCase() || '1234 ABC';
    return {
      isFront: false,
      plateText: targetPlate,
      isDealerPlate: false,
      prompt: buildRearPlateSurgicalPrompt(targetPlate),
    };
  }
}

/**
 * Obtiene el catálogo completo de packs disponibles en GCS.
 * La foto de portada (samplePhotoUrl) siempre es la Diagonal Delantera Derecha.
 */
export async function getStockPhotosCatalog(
  bucket: Bucket,
  forceRefresh = false
): Promise<StockPhotosCatalog> {
  const genericasRoot = getStockPhotosGenericasRoot();
  const genericasPrefix = `${genericasRoot}/`;
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedCatalog &&
    cachedCatalog.prefix === genericasPrefix &&
    now - cachedCatalog.timestamp < CACHE_TTL_MS
  ) {
    return cachedCatalog.data;
  }

  const [files] = await bucket.getFiles({ prefix: genericasPrefix });

  const packsMap = new Map<
    string,
    {
      dirPath: string;
      parsed: ReturnType<typeof parsePackDir>;
      sampleFile: string;
      count: number;
    }
  >();

  let totalPhotos = 0;

  for (const file of files) {
    if (file.name.endsWith('/')) continue;
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.jpg') &&
      !lower.endsWith('.jpeg') &&
      !lower.endsWith('.png') &&
      !lower.endsWith('.webp')
    ) {
      continue;
    }

    const relPath = file.name.startsWith(genericasPrefix)
      ? file.name.slice(genericasPrefix.length)
      : file.name;
    const segments = relPath.split('/');
    if (segments.length < 2) continue;

    const fileNameOnly = segments.pop() || '';
    const dir = segments.join('/');
    const fullDirPath = `${genericasRoot}/${dir}`;

    if (!packsMap.has(fullDirPath)) {
      packsMap.set(fullDirPath, {
        dirPath: fullDirPath,
        parsed: parsePackDir(segments),
        sampleFile: file.name,
        count: 0,
      });
    } else {
      const entry = packsMap.get(fullDirPath)!;
      // Elegir como sampleFile la Diagonal Delantera Derecha (y nunca cuentakilometros)
      if (!isOdometerPhoto(fileNameOnly)) {
        if (
          isOdometerPhoto(entry.sampleFile) ||
          isDiagonalDelanteraDerecha(fileNameOnly) ||
          (!isDiagonalDelanteraDerecha(entry.sampleFile) &&
            fileNameOnly.localeCompare(entry.sampleFile, undefined, { numeric: true }) < 0)
        ) {
          entry.sampleFile = file.name;
        }
      }
    }

    const entry = packsMap.get(fullDirPath)!;
    entry.count++;
    totalPhotos++;
  }

  const packs: StockPhotoPack[] = await Promise.all(
    Array.from(packsMap.values()).map(async (entry, idx) => {
      const { marca, modelo, anio, version, color } = entry.parsed;
      let sampleFile = entry.sampleFile;
      try {
        const customOrder = await getCustomPackOrder(bucket, entry.dirPath);
        if (customOrder && customOrder.length > 0) {
          // El primer elemento del custom order es la portada elegida por el usuario
          const firstFile = customOrder[0];
          sampleFile = firstFile.includes('/') ? firstFile : `${entry.dirPath}/${firstFile}`;
        }
      } catch {
        // mantener sampleFile por defecto
      }
      return {
        id: `pack-${idx + 1}-${encodeURIComponent(entry.dirPath)}`,
        dirPath: entry.dirPath,
        marca,
        modelo,
        anio,
        version,
        color,
        photoCount: entry.count,
        samplePhotoUrl: `/api/gemini/view-image?path=${encodeURIComponent(sampleFile)}`,
      };
    })
  );

  // Ordenar packs: Marca -> Modelo -> Año -> Version -> Color
  packs.sort((a, b) => {
    if (a.marca !== b.marca) return a.marca.localeCompare(b.marca);
    if (a.modelo !== b.modelo) return a.modelo.localeCompare(b.modelo);
    if (a.anio !== b.anio) return a.anio.localeCompare(b.anio);
    if (a.version !== b.version) return a.version.localeCompare(b.version);
    return a.color.localeCompare(b.color);
  });

  const marcasSet = new Set<string>();
  packs.forEach((p) => marcasSet.add(p.marca));
  const marcas = Array.from(marcasSet).sort();

  const data: StockPhotosCatalog = {
    packs,
    marcas,
    totalPhotos,
    totalPacks: packs.length,
  };

  cachedCatalog = { prefix: genericasPrefix, timestamp: now, data };
  return data;
}

// In-memory cache for custom pack photo orders
export const customPackOrderCache = new Map<string, string[]>();

export function clearCustomPackOrderCache() {
  customPackOrderCache.clear();
}

export function setCustomPackOrderCache(dirPath: string, order: string[]) {
  const norm = dirPath.replace(/\/+$/, '');
  customPackOrderCache.set(norm, order);
}

/**
 * Obtiene el orden personalizado guardado para un lote, comprobando primero
 * la memoria caché y luego el archivo _order.json en GCS si existe.
 */
export async function getCustomPackOrder(
  bucket: any,
  dirPath: string
): Promise<string[] | null> {
  const norm = dirPath.replace(/\/+$/, '');
  if (customPackOrderCache.has(norm)) {
    return customPackOrderCache.get(norm)!;
  }

  if (bucket && typeof bucket.file === 'function') {
    try {
      const orderFile = bucket.file(`${norm}/_order.json`);
      const [exists] = await orderFile.exists();
      if (exists) {
        const [content] = await orderFile.download();
        const parsed = JSON.parse(content.toString('utf-8'));
        if (Array.isArray(parsed.orderedFileNames)) {
          customPackOrderCache.set(norm, parsed.orderedFileNames);
          return parsed.orderedFileNames;
        }
      }
    } catch {
      // Si no existe o falla la lectura, retornar null para orden por defecto
    }
  }

  return null;
}

/**
 * Guarda el orden personalizado de las fotos de un lote en GCS (_order.json) y memoria caché.
 */
export async function savePackCustomOrder(
  bucket: any,
  dirPath: string,
  orderedFileNames: string[]
): Promise<StockPhotoItem[]> {
  const norm = dirPath.replace(/\/+$/, '');
  const cleanNames = orderedFileNames.map((f) => f.trim()).filter(Boolean);

  // 1. Guardar en memoria caché
  customPackOrderCache.set(norm, cleanNames);

  // 2. Persistir en Cloud Storage si bucket está disponible
  if (bucket && typeof bucket.file === 'function') {
    try {
      const orderFile = bucket.file(`${norm}/_order.json`);
      await orderFile.save(
        JSON.stringify(
          {
            dirPath: norm,
            orderedFileNames: cleanNames,
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        {
          metadata: {
            contentType: 'application/json',
          },
        }
      );
    } catch (gcsErr) {
      console.warn('[Stock Photos] Could not write _order.json to GCS:', gcsErr);
    }
  }

  // Invalidar caché del catálogo para que refleje el nuevo orden
  invalidateCatalogCache();

  return getPackPhotos(bucket, norm, false);
}

// Caché en memoria para etiquetas personalizadas por lote (_tags.json)
export const customPackTagsCache = new Map<string, Record<string, string>>();

export function clearCustomPackTagsCache() {
  customPackTagsCache.clear();
}

export async function getCustomPackTags(
  bucket: any,
  dirPath: string
): Promise<Record<string, string>> {
  const norm = dirPath.replace(/\/+$/, '');
  if (customPackTagsCache.has(norm)) {
    return customPackTagsCache.get(norm)!;
  }

  if (bucket && typeof bucket.file === 'function') {
    try {
      const tagsFile = bucket.file(`${norm}/_tags.json`);
      const [exists] = await tagsFile.exists();
      if (exists) {
        const [content] = await tagsFile.download();
        const parsed = JSON.parse(content.toString('utf-8'));
        if (parsed && typeof parsed.tags === 'object' && parsed.tags !== null) {
          const cleanMap: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed.tags)) {
            if (typeof v === 'string' && v.trim()) {
              cleanMap[k] = v.trim().toUpperCase();
            }
          }
          customPackTagsCache.set(norm, cleanMap);
          return cleanMap;
        }
      }
    } catch {
      // Ignorar si no existe o falla la lectura
    }
  }

  return {};
}

export async function savePackCustomTags(
  bucket: any,
  dirPath: string,
  tagsMap: Record<string, string>
): Promise<void> {
  const norm = dirPath.replace(/\/+$/, '');
  const cleanMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(tagsMap || {})) {
    const key = String(k || '').trim();
    const val = String(v || '').trim().toUpperCase();
    if (key && val) {
      cleanMap[key] = val;
    }
  }
  customPackTagsCache.set(norm, cleanMap);

  if (bucket && typeof bucket.file === 'function') {
    try {
      const tagsFile = bucket.file(`${norm}/_tags.json`);
      await tagsFile.save(
        JSON.stringify(
          {
            dirPath: norm,
            tags: cleanMap,
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        { metadata: { contentType: 'application/json' } }
      );
    } catch (gcsErr) {
      console.warn('[Stock Photos] Could not write _tags.json to GCS:', gcsErr);
    }
  }
}

/**
 * Lista y ordena las fotos dentro de un pack específico:
 * - Respeta el orden personalizado guardado (_order.json o caché) si existe
 * - Respeta las etiquetas personalizadas guardadas (_tags.json o caché) si existen
 * - Excluye fotos de cuentakilómetros por defecto para tasación
 * - Si no hay orden personalizado, sitúa la Diagonal Delantera Derecha como primera foto
 */
export async function getPackPhotos(
  bucket: Bucket,
  dirPath: string,
  excludeOdometer = true
): Promise<StockPhotoItem[]> {
  const normalizedPrefix = dirPath.endsWith('/') ? dirPath : `${dirPath}/`;
  const [files] = await bucket.getFiles({ prefix: normalizedPrefix });
  const customTags = await getCustomPackTags(bucket, dirPath);

  const items: { fileName: string; path: string; tag: string }[] = [];

  for (const file of files) {
    if (file.name.endsWith('/')) continue;
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.jpg') &&
      !lower.endsWith('.jpeg') &&
      !lower.endsWith('.png') &&
      !lower.endsWith('.webp')
    ) {
      continue;
    }
    const fileName = file.name.substring(normalizedPrefix.length);
    if (fileName.startsWith('_') || fileName.endsWith('.json')) continue;
    const tag = customTags[fileName] || inferPhotoAngle(fileName);
    items.push({ fileName, path: file.name, tag });
  }

  // Comprobar si existe un orden guardado previamente
  const customOrder = await getCustomPackOrder(bucket, dirPath);
  let sorted: { fileName: string; path: string; tag: string }[];

  if (customOrder && customOrder.length > 0) {
    const list = excludeOdometer ? items.filter((f) => !isOdometerPhoto(f.fileName, f.tag)) : [...items];
    const orderMap = new Map<string, number>();
    customOrder.forEach((name, idx) => {
      orderMap.set(name, idx);
      const baseName = name.split('/').pop() || name;
      orderMap.set(baseName, idx);
    });

    sorted = [...list].sort((a, b) => {
      const idxA = orderMap.has(a.fileName) ? orderMap.get(a.fileName)! : 9999;
      const idxB = orderMap.has(b.fileName) ? orderMap.get(b.fileName)! : 9999;
      if (idxA !== idxB) return idxA - idxB;
      return a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' });
    });
  } else {
    sorted = sortPackPhotosForExposition(items, excludeOdometer);
  }

  return sorted.map((item, idx) => ({
    fileName: item.fileName,
    path: item.path,
    url: `/api/gemini/view-image?path=${encodeURIComponent(item.path)}`,
    index: idx + 1,
    tag: item.tag,
    isFrontPlate:
      item.tag === 'DIAGONAL DELANTERA DERECHA' ||
      item.tag === 'FRONTAL' ||
      item.tag === 'DIAGONAL DELANTERA IZQUIERDA',
    isRearPlate:
      item.tag === 'TRASERA' ||
      item.tag === 'DIAGONAL TRASERA DERECHA' ||
      item.tag === 'DIAGONAL TRASERA IZQUIERDA',
    isOdometer: isOdometerPhoto(item.fileName, item.tag),
  }));
}

export interface StockPackMatchEvaluation {
  isExactMatch: boolean;
  brandMatch: boolean;
  modelMatch: boolean;
  yearMatch: boolean;
  versionMatch: boolean;
  colorMatch: boolean;
  missingReasons: string[];
}

export interface StockPackSuggestionResult {
  bestMatch: StockPhotoPack | null;
  suggestions: StockPhotoPack[];
  isExactMatch: boolean;
  matchEvaluation?: StockPackMatchEvaluation | null;
}

/**
 * Normaliza cadenas eliminando acentos/diacríticos (NFD decompose + strip),
 * convirtiendo a mayúsculas y limpiando puntuación.
 */
export function normalizeText(str: any): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\/\\?%*:|"<>_.,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Divide un texto normalizado en palabras/tokens significativos.
 */
export function tokenizeText(str: any): string[] {
  return normalizeText(str)
    .split(' ')
    .filter((w) => w.length > 0);
}

/**
 * Limpia el modelo del vehículo eliminando la marca inicial si estuviese presente
 * (ej. "TOYOTA PROACE VERSO" con marca "TOYOTA" devuelve "PROACE VERSO").
 */
export function extractVehicleModelWithoutBrand(vModel: string, vBrand: string): string {
  let cleanModel = (vModel || '').trim();
  if (vBrand) {
    const normBrand = normalizeText(vBrand);
    const normModel = normalizeText(cleanModel);
    if (normModel === normBrand) {
      return '';
    }
    if (normModel.startsWith(normBrand + ' ')) {
      cleanModel = cleanModel.replace(new RegExp(`^\\s*${vBrand}\\s*`, 'i'), '').trim();
    }
  }
  return cleanModel;
}

/**
 * Extrae y limpia los atributos clave del vehículo a partir del objeto proporcionado.
 */
export function extractVehicleCleanAttributes(vehicle: {
  brand?: string;
  model?: string;
  year?: string | number;
  reg_date?: string;
  trim_level?: string;
  color?: string;
  brand_model?: string;
}): {
  rawBrand: string;
  rawModel: string;
  cleanModel: string;
  year: string;
  trim: string;
  color: string;
} {
  let rawBrand = sanitizeUpper(vehicle.brand, '');
  let rawModel = vehicle.model || '';

  if (!rawBrand && (vehicle as any).brand_model) {
    const bm = String((vehicle as any).brand_model).trim();
    const firstSpace = bm.indexOf(' ');
    if (firstSpace > 0) {
      rawBrand = sanitizeUpper(bm.substring(0, firstSpace));
      if (!rawModel) rawModel = bm.substring(firstSpace + 1).trim();
    } else {
      rawBrand = sanitizeUpper(bm);
    }
  }

  const cleanModel = extractVehicleModelWithoutBrand(rawModel, rawBrand);

  let year = '';
  if (vehicle.year) {
    year = String(vehicle.year).trim();
  } else if (vehicle.reg_date) {
    const match = String(vehicle.reg_date).match(/\b(19\d\d|20\d\d)\b/);
    if (match) year = match[1];
  }

  const trim = vehicle.trim_level || '';
  const color = vehicle.color || '';

  return { rawBrand, rawModel, cleanModel, year, trim, color };
}

/**
 * Evalúa si un lote de fotos de stock coincide al 100% exacto con un vehículo
 * comprobando Marca, Modelo, Año, Versión y Color con normalización Unicode.
 */
export function evaluateStockPackMatch(
  pack: StockPhotoPack,
  vehicle: {
    brand?: string;
    model?: string;
    year?: string | number;
    reg_date?: string;
    trim_level?: string;
    color?: string;
    brand_model?: string;
  }
): StockPackMatchEvaluation {
  const { rawBrand, rawModel, cleanModel, year, trim, color } = extractVehicleCleanAttributes(vehicle);

  const upperBrand = sanitizeUpper(rawBrand, '');
  const upperModel = sanitizeUpper(cleanModel || rawModel, '');
  const upperTrim = sanitizeUpper(trim, '');
  const upperColor = sanitizeUpper(color, '');

  const normVBrand = normalizeText(rawBrand);
  const normVModel = normalizeText(cleanModel || rawModel);
  const normVTrim = normalizeText(trim);
  const normVColor = normalizeText(color);

  const normPBrand = normalizeText(pack.marca);
  const normPModel = normalizeText(pack.modelo);
  const normPVersion = normalizeText(pack.version);
  const normPColor = normalizeText(pack.color);

  const missingReasons: string[] = [];

  // 1. Marca matching
  let brandMatch = false;
  if (!normVBrand) {
    missingReasons.push('Marca no especificada en vehículo');
  } else if (normPBrand === normVBrand || normPBrand.includes(normVBrand) || normVBrand.includes(normPBrand)) {
    brandMatch = true;
  } else {
    missingReasons.push(`Marca diferente (${upperBrand} vs lote ${pack.marca})`);
  }

  // 2. Modelo matching
  let modelMatch = false;
  if (!normVModel) {
    missingReasons.push('Modelo no especificado en vehículo');
  } else if (
    normPModel === normVModel ||
    normVModel.startsWith(normPModel) ||
    normPModel.startsWith(normVModel) ||
    normVModel.includes(normPModel) ||
    normPModel.includes(normVModel)
  ) {
    modelMatch = true;
  } else {
    // Comprobar coincidencia de tokens de modelo
    const pTokens = tokenizeText(normPModel);
    const vTokens = tokenizeText(normVModel);
    const sharedTokens = pTokens.filter((t) => vTokens.includes(t));
    if (sharedTokens.length > 0 && sharedTokens.length === pTokens.length) {
      modelMatch = true;
    } else {
      missingReasons.push(`Modelo diferente (${upperModel} vs lote ${pack.modelo})`);
    }
  }

  // 3. Año matching
  let yearMatch = false;
  if (pack.anio === 'TODOS') {
    yearMatch = true;
  } else if (!year) {
    missingReasons.push(`Año no especificado en el vehículo (lote requiere ${pack.anio})`);
  } else if (pack.anio === year) {
    yearMatch = true;
  } else {
    const rangeMatch = pack.anio.match(/(\d{4})\s*-\s*(\d{4})/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const yNum = parseInt(year, 10);
      if (yNum >= start && yNum <= end) {
        yearMatch = true;
      }
    }
    if (!yearMatch) {
      missingReasons.push(`Año no coincide (${year} vs lote ${pack.anio})`);
    }
  }

  // 4. Versión matching
  let versionMatch = false;
  if (!normVTrim) {
    if (pack.version === 'GENERAL') {
      versionMatch = true;
    } else {
      missingReasons.push(`Versión no especificada en el vehículo (lote tiene ${pack.version})`);
    }
  } else {
    if (pack.version === 'GENERAL') {
      missingReasons.push(`Versión específica (${upperTrim}) no cubierta por lote general`);
    } else if (normPVersion === normVTrim || normVTrim.includes(normPVersion) || normPVersion.includes(normVTrim)) {
      versionMatch = true;
    } else {
      const pTokens = tokenizeText(normPVersion);
      const vTokens = tokenizeText(normVTrim);
      const sharedTokens = pTokens.filter((t) => vTokens.includes(t));
      // Si todos los tokens de la versión del lote están en el trim del vehículo
      if (sharedTokens.length > 0 && (sharedTokens.length === pTokens.length || sharedTokens.length === vTokens.length)) {
        versionMatch = true;
      } else {
        missingReasons.push(`Versión no coincide (${upperTrim} vs lote ${pack.version})`);
      }
    }
  }

  // 5. Color matching (insensible a acentos descompuestos NFD vs precompuestos NFC)
  let colorMatch = false;
  if (!normVColor) {
    missingReasons.push('Color no especificado en la tasación');
  } else {
    if (pack.color === 'GENERAL') {
      missingReasons.push(`Color específico (${upperColor}) no cubierto por lote general`);
    } else if (normPColor === normVColor || normVColor.includes(normPColor) || normPColor.includes(normVColor)) {
      colorMatch = true;
    } else {
      const pColTokens = tokenizeText(normPColor);
      const vColTokens = tokenizeText(normVColor);
      const sharedTokens = pColTokens.filter((t) => vColTokens.includes(t));
      if (sharedTokens.length > 0 && (sharedTokens.length === pColTokens.length || sharedTokens.length === vColTokens.length)) {
        colorMatch = true;
      } else {
        missingReasons.push(`Color no coincide (${upperColor} vs lote ${pack.color})`);
      }
    }
  }

  const isExactMatch = brandMatch && modelMatch && yearMatch && versionMatch && colorMatch;

  return {
    isExactMatch,
    brandMatch,
    modelMatch,
    yearMatch,
    versionMatch,
    colorMatch,
    missingReasons,
  };
}

/**
 * Motor de auto-detección jerárquico Nivel por Nivel:
 * - Nivel 1: Marca (filtra candidatos a los de la marca)
 * - Nivel 2: Modelo (encuentra el mejor modelo y filtra estrictamente a ese modelo; nunca salta a otro modelo)
 * - Nivel 3: Año (busca coincidencia de año o 'TODOS')
 * - Nivel 4: Versión (evalúa coincidencia de versión o tokens)
 * - Nivel 5: Color (evalúa coincidencia insensible a acentos/Unicode)
 *
 * Si el match resultante es 100% exacto, se auto-selecciona.
 * Si no es 100% exacto, avisa al usuario, no selecciona nada, y sugiere el lote más próximo encontrado de la cascada.
 */
export function suggestStockPack(
  packs: StockPhotoPack[],
  vehicle: {
    brand?: string;
    model?: string;
    year?: string | number;
    reg_date?: string;
    trim_level?: string;
    color?: string;
    brand_model?: string;
  }
): StockPackSuggestionResult {
  if (!packs || packs.length === 0) {
    return { bestMatch: null, suggestions: [], isExactMatch: false, matchEvaluation: null };
  }

  const { rawBrand, rawModel, cleanModel, year, trim, color } = extractVehicleCleanAttributes(vehicle);

  const normVBrand = normalizeText(rawBrand);
  const normVModel = normalizeText(cleanModel || rawModel);
  const normVTrim = normalizeText(trim);
  const normVColor = normalizeText(color);

  // ----------------------------------------------------
  // NIVEL 1: MARCA
  // ----------------------------------------------------
  let pool = packs;
  let brandMatched = false;
  if (normVBrand) {
    const brandMatches = packs.filter((p) => {
      const pB = normalizeText(p.marca);
      return pB === normVBrand || pB.includes(normVBrand) || normVBrand.includes(pB);
    });
    if (brandMatches.length > 0) {
      pool = brandMatches;
      brandMatched = true;
    } else {
      // La marca especificada no existe en el catálogo disponible
      return {
        bestMatch: null,
        suggestions: [],
        isExactMatch: false,
        matchEvaluation: null,
      };
    }
  }

  // Si no se encontró marca o era desconocida, verificamos si hay packs de una marca conocida
  if (!brandMatched && normVModel) {
    const brandFromModel = packs.find((p) => normVModel.startsWith(normalizeText(p.marca)));
    if (brandFromModel) {
      const pB = normalizeText(brandFromModel.marca);
      pool = packs.filter((p) => normalizeText(p.marca) === pB);
    }
  }

  // ----------------------------------------------------
  // NIVEL 2: MODELO (Aislamiento estricto de modelo)
  // ----------------------------------------------------
  if (normVModel && pool.length > 0) {
    const modelTokens = tokenizeText(normVModel);

    const scoredByModel = pool.map((pack) => {
      const pModel = normalizeText(pack.modelo);
      let score = 0;
      if (pModel === normVModel) {
        score = 1000;
      } else if (normVModel.startsWith(pModel) || pModel.startsWith(normVModel)) {
        score = 800 + pModel.length;
      } else if (normVModel.includes(pModel) || pModel.includes(normVModel)) {
        score = 600 + pModel.length;
      } else {
        const pTokens = tokenizeText(pModel);
        let matchingTokens = 0;
        for (const t of pTokens) {
          if (modelTokens.includes(t)) matchingTokens++;
        }
        if (matchingTokens > 0) {
          score = 300 + (matchingTokens / pTokens.length) * 200;
        }
      }
      return { pack, score, pModel };
    });

    const maxModelScore = Math.max(...scoredByModel.map((s) => s.score));
    if (maxModelScore > 0) {
      // Filtrar el pool estrictamente a los lotes con el mejor modelo
      const bestCandidates = scoredByModel.filter((s) => s.score === maxModelScore);
      const bestModelNorm = bestCandidates[0].pModel;
      pool = pool.filter((p) => normalizeText(p.modelo) === bestModelNorm);
    }
  }

  // ----------------------------------------------------
  // NIVEL 3: AÑO
  // ----------------------------------------------------
  if (year && pool.length > 0) {
    const scoredByYear = pool.map((pack) => {
      let score = 0;
      if (pack.anio === year) {
        score = 300;
      } else if (pack.anio !== 'TODOS') {
        const rangeMatch = pack.anio.match(/(\d{4})\s*-\s*(\d{4})/);
        if (rangeMatch) {
          const start = parseInt(rangeMatch[1], 10);
          const end = parseInt(rangeMatch[2], 10);
          const yNum = parseInt(year, 10);
          if (yNum >= start && yNum <= end) score = 250;
        }
      } else if (pack.anio === 'TODOS') {
        score = 200;
      }
      return { pack, score };
    });

    const maxYearScore = Math.max(...scoredByYear.map((s) => s.score));
    if (maxYearScore > 0) {
      const yearMatches = scoredByYear.filter((s) => s.score === maxYearScore).map((s) => s.pack);
      if (yearMatches.length > 0) {
        pool = yearMatches;
      }
    }
  }

  // ----------------------------------------------------
  // NIVEL 4: VERSIÓN
  // ----------------------------------------------------
  if (normVTrim && pool.length > 0) {
    const trimTokens = tokenizeText(normVTrim);

    const scoredByTrim = pool.map((pack) => {
      const pVer = normalizeText(pack.version);
      let score = 0;
      if (pVer === normVTrim) {
        score = 500;
      } else if (normVTrim.includes(pVer) || pVer.includes(normVTrim)) {
        score = 350 + pVer.length;
      } else {
        const pTokens = tokenizeText(pVer);
        let matchingTokens = 0;
        for (const t of pTokens) {
          if (trimTokens.includes(t)) matchingTokens++;
        }
        if (matchingTokens > 0) {
          score = 100 + (matchingTokens / Math.max(pTokens.length, 1)) * 200;
        } else if (pack.version === 'GENERAL') {
          score = 50;
        }
      }
      return { pack, score };
    });

    const maxTrimScore = Math.max(...scoredByTrim.map((s) => s.score));
    if (maxTrimScore > 0) {
      const trimMatches = scoredByTrim.filter((s) => s.score === maxTrimScore).map((s) => s.pack);
      if (trimMatches.length > 0) {
        pool = trimMatches;
      }
    }
  }

  // ----------------------------------------------------
  // NIVEL 5: COLOR
  // ----------------------------------------------------
  if (pool.length > 0) {
    const colorTokens = tokenizeText(normVColor);

    const scoredByColor = pool.map((pack) => {
      const pCol = normalizeText(pack.color);
      let score = 0;
      if (normVColor && pCol === normVColor) {
        score = 500;
      } else if (normVColor && (normVColor.includes(pCol) || pCol.includes(normVColor))) {
        score = 350 + pCol.length;
      } else if (normVColor) {
        const pTokens = tokenizeText(pCol);
        let matchingTokens = 0;
        for (const t of pTokens) {
          if (colorTokens.includes(t)) matchingTokens++;
        }
        if (matchingTokens > 0) {
          score = 100 + (matchingTokens / Math.max(pTokens.length, 1)) * 200;
        } else if (pack.color === 'GENERAL') {
          score = 20;
        }
      }
      return { pack, score };
    });

    scoredByColor.sort((a, b) => b.score - a.score);
    pool = scoredByColor.map((s) => s.pack);
  }

  const best = pool.length > 0 ? pool[0] : null;

  if (!best) {
    return {
      bestMatch: null,
      suggestions: [],
      isExactMatch: false,
      matchEvaluation: null,
    };
  }

  const matchEvaluation = evaluateStockPackMatch(best, vehicle);
  const suggestions = pool.slice(0, 5);

  return {
    bestMatch: best,
    suggestions,
    isExactMatch: matchEvaluation.isExactMatch,
    matchEvaluation,
  };
}

/**
 * Guarda nuevas fotos en GCS dentro de una estructura estandarizada en MAYÚSCULAS.
 * Admite asignación de etiquetas por foto y orden para garantizar la Diagonal Delantera Derecha.
 */
export async function uploadStockPackPhotos(
  bucket: Bucket,
  params: {
    marca: string;
    modelo: string;
    anio?: string;
    version: string;
    color: string;
    files: Array<{
      fileName: string;
      buffer: Buffer;
      contentType: string;
      tag?: string;
    }>;
  }
): Promise<{ dirPath: string; uploadedCount: number; files: StockPhotoItem[] }> {
  const marca = sanitizeUpper(params.marca, 'VARIAS');
  const modelo = sanitizeUpper(params.modelo, 'GENERAL');
  const anio = sanitizeUpper(params.anio || 'TODOS', 'TODOS');
  const version = sanitizeUpper(params.version, 'GENERAL');
  const color = sanitizeUpper(params.color, 'GENERAL');

  const dirPath = `${getStockPhotosGenericasRoot()}/${marca}/${modelo}/${anio}/${version}/${color}`;

  const uploadedFiles: StockPhotoItem[] = [];

  for (let idx = 0; idx < params.files.length; idx++) {
    const fileData = params.files[idx];
    const rawName = fileData.fileName || `foto_${idx + 1}.jpg`;
    const cleanFileName = rawName.replace(/[\/\\?%*:|"<>]/g, '_');
    const fullPath = `${dirPath}/${cleanFileName}`;

    const gcsFile = bucket.file(fullPath);
    await gcsFile.save(fileData.buffer, {
      metadata: {
        contentType: fileData.contentType || 'image/jpeg',
      },
    });

    const tag = fileData.tag || inferPhotoAngle(cleanFileName, idx);

    uploadedFiles.push({
      fileName: cleanFileName,
      path: fullPath,
      url: `/api/gemini/view-image?path=${encodeURIComponent(fullPath)}`,
      index: idx + 1,
      tag,
      isFrontPlate:
        tag === 'DIAGONAL DELANTERA DERECHA' ||
        tag === 'FRONTAL' ||
        tag === 'DIAGONAL DELANTERA IZQUIERDA',
      isRearPlate:
        tag === 'TRASERA' ||
        tag === 'DIAGONAL TRASERA DERECHA' ||
        tag === 'DIAGONAL TRASERA IZQUIERDA',
      isOdometer: isOdometerPhoto(cleanFileName, tag),
    });
  }

  // Preservar explícitamente el orden elegido en la subida (empezando por la portada con estrella #1) y sus etiquetas
  if (uploadedFiles.length > 0) {
    await savePackCustomOrder(
      bucket,
      dirPath,
      uploadedFiles.map((f) => f.fileName)
    );
    const initialTags: Record<string, string> = {};
    for (const f of uploadedFiles) {
      if (f.tag) initialTags[f.fileName] = f.tag;
    }
    if (Object.keys(initialTags).length > 0) {
      await savePackCustomTags(bucket, dirPath, initialTags);
    }
  }

  // Invalidar caché tras la subida
  invalidateCatalogCache();

  return {
    dirPath,
    uploadedCount: uploadedFiles.length,
    files: uploadedFiles,
  };
}

// ---------------------------------------------------------------------------------------------
// Editar un lote ya cargado: añadir y quitar fotos
// ---------------------------------------------------------------------------------------------

const EXTENSIONES_FOTO = ['jpg', 'jpeg', 'png', 'webp'];

/** Carpeta de un lote: solo se admite una ruta dentro de <stock-photos-root>/GENERICAS, sin "..". */
export function validarDirLote(dirPath: unknown): string {
  const raizLotes = getStockPhotosGenericasRoot();
  const norm = String(dirPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const partes = norm.split('/');
  const valida =
    norm.startsWith(`${raizLotes}/`) &&
    partes.length >= 4 && // <root> / GENERICAS / MARCA / MODELO como mínimo
    partes.every((p) => p !== '' && p !== '.' && p !== '..');
  if (!valida) throw new Error('La ruta del lote no es válida.');
  return norm;
}

/** Nombre de una foto de un lote: sin carpetas, sin ficheros internos (_order.json) y con extensión de imagen. */
export function validarNombreFoto(fileName: unknown): string {
  const nombre = String(fileName || '').trim();
  const ext = nombre.split('.').pop()?.toLowerCase() || '';
  if (!nombre || /[\/\\]/.test(nombre) || nombre.includes('..') || nombre.startsWith('_') || !EXTENSIONES_FOTO.includes(ext)) {
    throw new Error('El nombre de la foto no es válido.');
  }
  return nombre;
}

const extensionDe = (contentType: string, fileName?: string): string => {
  const deTipo = (contentType || '').split('/')[1]?.toLowerCase().replace('jpeg', 'jpg');
  if (deTipo && EXTENSIONES_FOTO.includes(deTipo)) return deTipo;
  const deNombre = (fileName || '').split('.').pop()?.toLowerCase().replace('jpeg', 'jpg') || '';
  return EXTENSIONES_FOTO.includes(deNombre) ? deNombre : 'jpg';
};

/**
 * Añade fotos a un lote que ya existe. Cada foto se guarda como NN_ETIQUETA.ext con un número
 * mayor que todos los del lote (y nunca menor que 6, para que ni 01 ni los números 2, 4 y 5 se
 * confundan con la portada, el frontal o la trasera al inferir el ángulo por el nombre), así que
 * nunca pisa una foto existente. Si el lote tiene un orden guardado, las nuevas van al final.
 */
export async function addPackPhotos(
  bucket: Bucket,
  dirPath: string,
  files: Array<{ buffer: Buffer; contentType: string; fileName?: string; tag?: string }>
): Promise<{ dirPath: string; addedCount: number; added: string[]; photos: StockPhotoItem[] }> {
  const dir = validarDirLote(dirPath);
  const existentes = await getPackPhotos(bucket, dir, false);
  const mayor = existentes.reduce((m, f) => Math.max(m, parseInt(f.fileName.match(/^(\d+)/)?.[1] || '0', 10)), 0);
  let siguiente = Math.max(mayor, existentes.length, 5) + 1;

  const added: string[] = [];
  for (const f of files) {
    const tag = (f.tag || inferPhotoAngle(f.fileName || '')).trim() || 'OTRA';
    const etiqueta = tag.replace(/[\s\/\\]+/g, '_').replace(/[?%*:|"<>]/g, '');
    const nombre = `${String(siguiente).padStart(2, '0')}_${etiqueta}.${extensionDe(f.contentType, f.fileName)}`;
    siguiente += 1;
    await bucket.file(`${dir}/${nombre}`).save(f.buffer, { metadata: { contentType: f.contentType || 'image/jpeg' } });
    added.push(nombre);
  }

  // Con un orden guardado, las fotos nuevas van al final (si no, se ordenarían por nombre)
  const orden = await getCustomPackOrder(bucket, dir);
  if (orden && orden.length > 0) {
    await savePackCustomOrder(bucket, dir, [...orden, ...added]);
  }
  invalidateCatalogCache();
  return { dirPath: dir, addedCount: added.length, added, photos: await getPackPhotos(bucket, dir, false) };
}

/** Quita una foto del lote, de su orden guardado y de sus etiquetas personalizadas. */
export async function deletePackPhoto(
  bucket: Bucket,
  dirPath: string,
  fileName: string
): Promise<{ dirPath: string; photos: StockPhotoItem[] }> {
  const dir = validarDirLote(dirPath);
  const nombre = validarNombreFoto(fileName);
  const archivo = bucket.file(`${dir}/${nombre}`);
  const [existe] = await archivo.exists();
  if (!existe) throw new Error('La foto no existe en el lote.');
  await archivo.delete();

  const orden = await getCustomPackOrder(bucket, dir);
  if (orden && orden.length > 0) {
    await savePackCustomOrder(bucket, dir, orden.filter((n) => (n.split('/').pop() || n) !== nombre));
  }
  const tags = await getCustomPackTags(bucket, dir);
  if (Object.prototype.hasOwnProperty.call(tags, nombre)) {
    const nextTags = { ...tags };
    delete nextTags[nombre];
    await savePackCustomTags(bucket, dir, nextTags);
  }
  invalidateCatalogCache();
  return { dirPath: dir, photos: await getPackPhotos(bucket, dir, false) };
}

function esArchivoImagen(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    !fileName.endsWith('/') &&
    !fileName.split('/').pop()!.startsWith('_') &&
    (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png') || lower.endsWith('.webp'))
  );
}

function contentTypeDeNombre(fileName: string, fallback?: string): string {
  if (fallback && typeof fallback === 'string') return fallback;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'json') return 'application/json';
  return 'image/jpeg';
}

function construirRutaDestinoLote(params: {
  marca: string;
  modelo: string;
  anio?: string;
  version: string;
  color: string;
}) {
  const marca = sanitizeUpper(params.marca, '');
  const modelo = sanitizeUpper(params.modelo, '');
  const anio = sanitizeUpper(params.anio || 'TODOS', 'TODOS');
  const version = sanitizeUpper(params.version, '');
  const color = sanitizeUpper(params.color, '');

  if (!marca || !modelo || !version || !color) {
    throw new Error('Los campos Marca, Modelo, Versión y Color son obligatorios.');
  }

  return {
    marca,
    modelo,
    anio,
    version,
    color,
    dirPath: `${getStockPhotosGenericasRoot()}/${marca}/${modelo}/${anio}/${version}/${color}`,
  };
}

/**
 * Edita los metadatos de un lote existente (marca, modelo, año, versión, color)
 * moviendo sus archivos (fotos, _order.json, _tags.json) al nuevo directorio en GCS.
 */
export async function updateStockPackMetadata(
  bucket: Bucket,
  dirPath: string,
  params: { marca: string; modelo: string; anio?: string; version: string; color: string }
): Promise<{
  oldDirPath: string;
  dirPath: string;
  movedCount: number;
  pack: StockPhotoPack;
  photos: StockPhotoItem[];
}> {
  const oldDir = validarDirLote(dirPath);
  const dest = construirRutaDestinoLote(params);
  const newDir = dest.dirPath;

  if (newDir === oldDir) {
    const photos = await getPackPhotos(bucket, newDir, false);
    return {
      oldDirPath: oldDir,
      dirPath: newDir,
      movedCount: 0,
      pack: {
        id: `pack-1-${encodeURIComponent(newDir)}`,
        dirPath: newDir,
        marca: dest.marca,
        modelo: dest.modelo,
        anio: dest.anio,
        version: dest.version,
        color: dest.color,
        photoCount: photos.length,
        samplePhotoUrl: photos[0]?.url || '',
      },
      photos,
    };
  }

  const oldPrefix = `${oldDir}/`;
  const newPrefix = `${newDir}/`;
  const [srcFiles] = await bucket.getFiles({ prefix: oldPrefix });
  const validSrcFiles = srcFiles.filter((f: any) => !f.name.endsWith('/'));
  if (validSrcFiles.length === 0) {
    throw new Error('El lote original no existe o no contiene archivos.');
  }

  const [existingDestFiles] = await bucket.getFiles({ prefix: newPrefix });
  if (existingDestFiles.some((f: any) => esArchivoImagen(f.name))) {
    const err: any = new Error('Ya existe un lote con esa Marca, Modelo, Año, Versión y Color.');
    err.code = 'LOTE_YA_EXISTE';
    throw err;
  }

  let movedCount = 0;
  for (const srcFile of validSrcFiles) {
    const relName = srcFile.name.substring(oldPrefix.length);
    if (!relName || relName.includes('/')) continue;

    const [content] = typeof srcFile.download === 'function'
      ? await srcFile.download()
      : await bucket.file(srcFile.name).download();
    let destBuffer = content;
    if (relName === '_order.json' || relName === '_tags.json') {
      try {
        const parsed = JSON.parse(content.toString('utf-8'));
        parsed.dirPath = newDir;
        parsed.updatedAt = new Date().toISOString();
        destBuffer = Buffer.from(JSON.stringify(parsed, null, 2), 'utf-8');
      } catch {
        // mantener contenido original si no es JSON válido
      }
    } else if (esArchivoImagen(srcFile.name)) {
      movedCount++;
    }

    const contentType = contentTypeDeNombre(relName, (srcFile as any).metadata?.contentType);
    await bucket.file(`${newDir}/${relName}`).save(destBuffer, { metadata: { contentType } });
    await bucket.file(srcFile.name).delete();
  }

  if (customPackOrderCache.has(oldDir)) {
    const cachedOrder = customPackOrderCache.get(oldDir)!;
    customPackOrderCache.delete(oldDir);
    customPackOrderCache.set(newDir, cachedOrder);
  }
  if (customPackTagsCache.has(oldDir)) {
    const cachedTags = customPackTagsCache.get(oldDir)!;
    customPackTagsCache.delete(oldDir);
    customPackTagsCache.set(newDir, cachedTags);
  }

  invalidateCatalogCache();
  const photos = await getPackPhotos(bucket, newDir, false);
  return {
    oldDirPath: oldDir,
    dirPath: newDir,
    movedCount,
    pack: {
      id: `pack-1-${encodeURIComponent(newDir)}`,
      dirPath: newDir,
      marca: dest.marca,
      modelo: dest.modelo,
      anio: dest.anio,
      version: dest.version,
      color: dest.color,
      photoCount: photos.length,
      samplePhotoUrl: photos[0]?.url || '',
    },
    photos,
  };
}

/**
 * Duplica un lote completo de fotos de stock hacia una nueva combinación
 * de Marca/Modelo/Año/Versión/Color para poder editar rápidamente las fotos del nuevo lote.
 */
export async function duplicateStockPack(
  bucket: Bucket,
  sourceDirPath: string,
  params: { marca: string; modelo: string; anio?: string; version: string; color: string }
): Promise<{
  sourceDirPath: string;
  dirPath: string;
  copiedCount: number;
  pack: StockPhotoPack;
  photos: StockPhotoItem[];
}> {
  const srcDir = validarDirLote(sourceDirPath);
  const dest = construirRutaDestinoLote(params);
  const targetDir = dest.dirPath;

  if (targetDir === srcDir) {
    throw new Error('Para duplicar el lote debes modificar al menos un campo (Marca, Modelo, Año, Versión o Color).');
  }

  const srcPrefix = `${srcDir}/`;
  const targetPrefix = `${targetDir}/`;
  const [srcFiles] = await bucket.getFiles({ prefix: srcPrefix });
  const validSrcFiles = srcFiles.filter((f: any) => !f.name.endsWith('/'));
  const imageFiles = validSrcFiles.filter((f: any) => esArchivoImagen(f.name));
  if (imageFiles.length === 0) {
    throw new Error('El lote origen no existe o no contiene fotos.');
  }

  const [existingDestFiles] = await bucket.getFiles({ prefix: targetPrefix });
  if (existingDestFiles.some((f: any) => esArchivoImagen(f.name))) {
    const err: any = new Error('Ya existe un lote con esa Marca, Modelo, Año, Versión y Color.');
    err.code = 'LOTE_YA_EXISTE';
    throw err;
  }

  let copiedCount = 0;
  for (const srcFile of validSrcFiles) {
    const relName = srcFile.name.substring(srcPrefix.length);
    if (!relName || relName.includes('/')) continue;

    const [content] = typeof srcFile.download === 'function'
      ? await srcFile.download()
      : await bucket.file(srcFile.name).download();
    let destBuffer = content;
    if (relName === '_order.json' || relName === '_tags.json') {
      try {
        const parsed = JSON.parse(content.toString('utf-8'));
        parsed.dirPath = targetDir;
        parsed.updatedAt = new Date().toISOString();
        destBuffer = Buffer.from(JSON.stringify(parsed, null, 2), 'utf-8');
      } catch {
        // mantener contenido original
      }
    } else if (esArchivoImagen(srcFile.name)) {
      copiedCount++;
    }

    const contentType = contentTypeDeNombre(relName, (srcFile as any).metadata?.contentType);
    await bucket.file(`${targetDir}/${relName}`).save(destBuffer, { metadata: { contentType } });
  }

  const srcOrder = await getCustomPackOrder(bucket, srcDir);
  if (srcOrder && srcOrder.length > 0) {
    customPackOrderCache.set(targetDir, [...srcOrder]);
  }
  const srcTags = await getCustomPackTags(bucket, srcDir);
  if (Object.keys(srcTags).length > 0) {
    customPackTagsCache.set(targetDir, { ...srcTags });
  }

  invalidateCatalogCache();
  const photos = await getPackPhotos(bucket, targetDir, false);
  return {
    sourceDirPath: srcDir,
    dirPath: targetDir,
    copiedCount,
    pack: {
      id: `pack-1-${encodeURIComponent(targetDir)}`,
      dirPath: targetDir,
      marca: dest.marca,
      modelo: dest.modelo,
      anio: dest.anio,
      version: dest.version,
      color: dest.color,
      photoCount: photos.length,
      samplePhotoUrl: photos[0]?.url || '',
    },
    photos,
  };
}

/**
 * Edita una foto concreta dentro de un lote existente: permite sustituir su imagen
 * y/o actualizar su etiqueta (ángulo) manteniendo su posición en el lote.
 */
export async function editPackPhoto(
  bucket: Bucket,
  dirPath: string,
  fileName: string,
  params: { buffer?: Buffer; contentType?: string; newTag?: string }
): Promise<{ dirPath: string; fileName: string; photos: StockPhotoItem[] }> {
  const dir = validarDirLote(dirPath);
  const nombre = validarNombreFoto(fileName);
  const archivo = bucket.file(`${dir}/${nombre}`);
  const [existe] = await archivo.exists();
  if (!existe) throw new Error('La foto no existe en el lote.');

  const hasBuffer = Buffer.isBuffer(params.buffer) && params.buffer.length > 0;
  const cleanTag = typeof params.newTag === 'string' && params.newTag.trim()
    ? params.newTag.trim().toUpperCase()
    : undefined;

  if (!hasBuffer && !cleanTag) {
    throw new Error('Debes indicar una nueva imagen o una nueva etiqueta para editar la foto.');
  }

  if (hasBuffer) {
    await archivo.save(params.buffer!, {
      metadata: { contentType: params.contentType || contentTypeDeNombre(nombre) },
    });
  }

  if (cleanTag) {
    const currentTags = await getCustomPackTags(bucket, dir);
    await savePackCustomTags(bucket, dir, { ...currentTags, [nombre]: cleanTag });
  }

  invalidateCatalogCache();
  return {
    dirPath: dir,
    fileName: nombre,
    photos: await getPackPhotos(bucket, dir, false),
  };
}

/**
 * Elimina un lote completo de fotos de stock (todas sus imágenes y ficheros internos _order.json / _tags.json)
 * e invalida las cachés de orden, etiquetas y catálogo.
 */
export async function deleteStockPack(
  bucket: Bucket,
  dirPath: string
): Promise<{ dirPath: string; deletedCount: number }> {
  const dir = validarDirLote(dirPath);
  const prefix = `${dir}/`;
  const [files] = await bucket.getFiles({ prefix });
  const validFiles = files.filter((f: any) => !f.name.endsWith('/'));

  if (validFiles.length === 0) {
    throw new Error('El lote de fotos de stock no existe o ya está vacío.');
  }

  let deletedCount = 0;
  for (const file of validFiles) {
    if (esArchivoImagen(file.name)) {
      deletedCount++;
    }
    if (typeof file.delete === 'function') {
      await file.delete({ ignoreNotFound: true });
    } else {
      await bucket.file(file.name).delete({ ignoreNotFound: true });
    }
  }

  customPackOrderCache.delete(dir);
  customPackTagsCache.delete(dir);
  invalidateCatalogCache();

  return {
    dirPath: dir,
    deletedCount,
  };
}

/**
 * Coches que usan una foto del lote tal cual (sin maquetar): al aplicar las fotos de un lote, la ficha
 * guarda la dirección de cada foto, así que borrarla dejaría esos coches con una imagen rota.
 */
export function cochesQueUsanFoto(
  coches: Array<{ id: string; data: () => any }>,
  rutaFoto: string
): Array<{ id: string; plate: string }> {
  const quita = (u: unknown) => {
    const s = String(u || '');
    try { return decodeURIComponent(s); } catch { return s; }
  };
  return coches
    .filter((c) => {
      const fotos = c.data()?.photos;
      return Array.isArray(fotos) && fotos.some((p: any) => quita(p?.url).includes(rutaFoto));
    })
    .map((c) => ({ id: c.id, plate: String(c.data()?.plate || '') }));
}

/**
 * Coches que referencian alguna foto o ruta perteneciente al lote indicado.
 */
export function cochesQueUsanLote(
  coches: Array<{ id: string; data: () => any }>,
  dirPath: string
): Array<{ id: string; plate: string }> {
  const dirNorm = String(dirPath || '').replace(/\/+$/, '');
  if (!dirNorm) return [];
  const prefix = `${dirNorm}/`;
  const quita = (u: unknown) => {
    const s = String(u || '');
    try { return decodeURIComponent(s); } catch { return s; }
  };
  const usaLote = (arr: any) =>
    Array.isArray(arr) &&
    arr.some(
      (p: any) =>
        p &&
        typeof p === 'object' &&
        (p.stockPackPath === dirNorm || quita(p.url).includes(prefix))
    );

  return coches
    .filter((c) => {
      const d = c.data();
      return usaLote(d?.photos) || usaLote(d?.maquetadas) || usaLote(d?.exposition_photos);
    })
    .map((c) => ({ id: c.id, plate: String(c.data()?.plate || '') }));
}

export {
  type MaquetacionExecution,
  type MaquetacionStats,
  calculateMaquetacionStats,
  buildExecutionFromAppraisal,
} from '../lib/maquetacionStats.js';
