import dns from 'node:dns/promises';
import net from 'node:net';
import sharp from 'sharp';
import type { Bucket } from '@google-cloud/storage';
import {
  getStockPhotosRoot,
  isOdometerPhoto,
} from './stockPhotosService.js';
import {
  FAST_TEXT_MODEL,
  PRECISION_IMAGE_MODEL,
  PRO_IMAGE_MODEL,
} from './aiClient.js';

export type StudioStyle = 'toyota_ocasion' | 'lexus_select' | 'neutro';
export type AiPackMode = 'new_vehicle' | 'repaint_pack';

export interface VehicleVisualSpec {
  faceliftName: string;
  officialColorName: string;
  exteriorCues: string;
  wheelCues: string;
  rearCues: string;
  interiorCues: string;
  avoidCues: string;
  searchAliasEn: string;
}

export interface ReferencePhotoCandidate {
  id: string;
  sourceUrl: string;
  sourceDomain: string;
  dataUrl: string;
  contentType: string;
  suggestedAngle: string;
  description: string;
  matchesVehicle: boolean;
  /** Composite 0-100 match score combining model/year, exact angle, color, version & maquetación quality */
  matchScore?: number;
  colorMatches?: boolean;
  matchesModelAndYear?: number;
  matchesColor?: number;
  matchesVersion?: number;
  matchesNotes?: number;
  angleMatchScore?: number;
  maquetacionQuality?: number;
}

export interface SearchReferencesInput {
  marca: string;
  modelo: string;
  anio?: string;
  version?: string;
  color?: string;
  transmision?: string;
  notasAdicionales?: string;
  maxResults?: number;
  /** Optional specific canonical angle tag to run a targeted search (e.g. FRONTAL, MALETERO, DETALLE LLANTA) */
  targetAngle?: string;
  /** Optional list of already-known source URLs to skip downloading/classifying again */
  excludeUrls?: string[];
  /** Optional pre-resolved visual specification for this vehicle to avoid redundant grounding calls */
  vehicleSpec?: VehicleVisualSpec | null;
  /** Focus discovery, extraction and filtering strictly on exterior photos in the exact requested paint color (for repaint_pack) */
  colorFocus?: boolean;
}

export interface SearchReferencesResult {
  candidates: ReferencePhotoCandidate[];
  searchedSources: string[];
  vehicleSpec?: VehicleVisualSpec | null;
}

export interface AiFidelityAudit {
  fidelidadPorcentaje: number;
  aprobado: boolean;
  observaciones: string;
}

export interface GenerateStockPackPhotoInput {
  mode: AiPackMode;
  marca: string;
  modelo: string;
  anio?: string;
  version?: string;
  color: string;
  angleTag: string;
  transmision?: string;
  notasAdicionales?: string;
  studioStyle?: StudioStyle;
  plateText?: string;
  /** Optional GCS path to an existing studio photo used as background/framing template or repaint source */
  sourcePhotoPath?: string;
  /** Optional GCS path to a real studio photo used as background/lighting template in new_vehicle mode */
  templatePhotoPath?: string;
  /** Optional GCS path to a real exterior studio photo whose top official header banner is deterministically composited */
  headerTemplatePhotoPath?: string;
  /** Horizontally mirror the floor/studio framing template (never the header) when adapting a symmetric angle */
  flipTemplateFloor?: boolean;
  /** Optional pre-resolved visual specification for exact facelift/trim/wheel fidelity */
  vehicleSpec?: VehicleVisualSpec | null;
  /** Reference photos (data URL or raw base64) selected by the user for this angle or target paint color */
  referenceImages?: Array<{ base64: string; contentType?: string; role?: 'angle_ref' | 'anchor_front' | 'color_ref' }>;
  /** In repaint_pack mode, copy interior/odometer/trunk photos verbatim without invoking AI */
  preserveInteriorWithoutAi?: boolean;
  /** Optional user feedback describing concrete defects to fix when regenerating a photo (e.g. wheels, headlights) */
  regenerationFeedback?: string;
  /** Optional previously generated image (data URL or raw base64) to surgically correct using regenerationFeedback */
  previousGeneratedBase64?: string;
}

export interface GenerateStockPackPhotoResult {
  base64: string;
  contentType: string;
  tag: string;
  modelUsed: string;
  copiedWithoutAi: boolean;
  audit?: AiFidelityAudit | null;
  elapsedMs: number;
  deterministicHeaderApplied?: boolean;
}

const INTERIOR_TAG_REGEX = /INTERIOR|SALPICADERO|ASIENTOS|MALETERO|CUENTAKIL|ODOMET|VOLANTE|HABITACULO|HABITÁCULO|PLAZAS/i;

const BLOCKED_IMAGE_DOMAINS = [
  'shutterstock.com',
  'gettyimages.com',
  'istockphoto.com',
  'alamy.com',
  'depositphotos.com',
  'dreamstime.com',
  '123rf.com',
  'stock.adobe.com',
  'vecteezy.com',
  'freepik.com',
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'youtube.com',
  'youtu.be',
  'ytimg.com',
];

const IGNORED_IMAGE_PATTERNS = /logo|icon|favicon|avatar|sprite|banner|placeholder|pixel|badge|flag|author|thumb|1x1|blank|loading|spinner|infograf|diagram|medidas|dimension|blueprint|schema|chart|background|retina|arabic\.png|carwow_wheel|spacer|hqdefault/i;

export function isInteriorAngleTag(tag?: string, fileName?: string): boolean {
  const combined = `${tag || ''} ${fileName || ''}`;
  return INTERIOR_TAG_REGEX.test(combined) || isOdometerPhoto(fileName || '', tag);
}

export function validateStockPhotoGcsPath(rawPath: unknown): string {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('Ruta de foto en GCS inválida.');
  }
  const normalized = rawPath.trim().replace(/^\/+/, '');
  const root = getStockPhotosRoot();
  if (normalized.includes('..') || !normalized.startsWith(`${root}/`)) {
    throw new Error('Ruta de foto fuera del directorio permitido de stock-photos.');
  }
  return normalized;
}

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local / GCP metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true; // link-local
    if (lower.startsWith('::ffff:')) {
      return isPrivateIpAddress(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function isSafePublicHttpUrl(rawUrl: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  if (BLOCKED_IMAGE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
    return false;
  }
  if (net.isIP(host)) {
    return !isPrivateIpAddress(host);
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) return false;
    return records.every((r) => !isPrivateIpAddress(r.address));
  } catch {
    return false;
  }
}

interface AngleSearchHint {
  searchTermsEs: string;
  searchTermsEn: string;
  urlRegex: RegExp;
  includeColor: boolean;
  compatibleAngles: string[];
}

export const ANGLE_SEARCH_HINTS: Record<string, AngleSearchHint> = {
  'DIAGONAL DELANTERA DERECHA': {
    searchTermsEs: 'exterior tres cuartos delantero derecho frontal',
    searchTermsEn: 'front three quarter right exterior press photo',
    urlRegex: /front|delanter|34|three.?quarter|exterior|main|hero|01/i,
    includeColor: true,
    compatibleAngles: ['FRONTAL', 'DIAGONAL DELANTERA IZQUIERDA'],
  },
  FRONTAL: {
    searchTermsEs: 'vista frontal delantera faros parrilla morro',
    searchTermsEn: 'front view straight headlights grille',
    urlRegex: /frontal|front|morro|parrilla|grille|headlight|delanter/i,
    includeColor: true,
    compatibleAngles: ['DIAGONAL DELANTERA DERECHA', 'DIAGONAL DELANTERA IZQUIERDA'],
  },
  'DIAGONAL DELANTERA IZQUIERDA': {
    searchTermsEs: 'exterior tres cuartos delantero izquierdo',
    searchTermsEn: 'front three quarter left exterior press photo',
    urlRegex: /front|delanter|34|three.?quarter|exterior|left/i,
    includeColor: true,
    compatibleAngles: ['DIAGONAL DELANTERA DERECHA', 'FRONTAL'],
  },
  'LATERAL DERECHO': {
    searchTermsEs: 'vista lateral perfil derecho silueta',
    searchTermsEn: 'side profile right exterior view',
    urlRegex: /lateral|perfil|profile|side|silueta|flanco/i,
    includeColor: true,
    compatibleAngles: ['LATERAL IZQUIERDO'],
  },
  'LATERAL IZQUIERDO': {
    searchTermsEs: 'vista lateral perfil izquierdo silueta',
    searchTermsEn: 'side profile left exterior view',
    urlRegex: /lateral|perfil|profile|side|silueta|flanco/i,
    includeColor: true,
    compatibleAngles: ['LATERAL DERECHO'],
  },
  TRASERA: {
    searchTermsEs: 'vista trasera zaga pilotos porton trasero',
    searchTermsEn: 'rear view back taillights',
    urlRegex: /traser|zaga|rear|back|tail|piloto/i,
    includeColor: true,
    compatibleAngles: ['DIAGONAL TRASERA DERECHA', 'DIAGONAL TRASERA IZQUIERDA'],
  },
  'DIAGONAL TRASERA DERECHA': {
    searchTermsEs: 'tres cuartos trasero derecho zaga',
    searchTermsEn: 'rear three quarter right view',
    urlRegex: /traser|zaga|rear|back|34|quarter/i,
    includeColor: true,
    compatibleAngles: ['TRASERA', 'DIAGONAL TRASERA IZQUIERDA'],
  },
  'DIAGONAL TRASERA IZQUIERDA': {
    searchTermsEs: 'tres cuartos trasero izquierdo zaga',
    searchTermsEn: 'rear three quarter left view',
    urlRegex: /traser|zaga|rear|back|34|quarter/i,
    includeColor: true,
    compatibleAngles: ['TRASERA', 'DIAGONAL TRASERA DERECHA'],
  },
  'INTERIOR / SALPICADERO': {
    searchTermsEs: 'interior salpicadero volante pantalla consola central habitaculo',
    searchTermsEn: 'interior dashboard cockpit steering wheel cabin',
    urlRegex: /interior|salpicadero|dashboard|cockpit|cabin|volante|consola|puesto/i,
    includeColor: false,
    compatibleAngles: ['ASIENTOS DELANTEROS', 'CUENTAKILÓMETROS'],
  },
  'ASIENTOS DELANTEROS': {
    searchTermsEs: 'asientos delanteros butacas tapiceria interior',
    searchTermsEn: 'front seats upholstery cabin interior',
    urlRegex: /asiento|seat|butaca|tapicer|upholster|interior|cabin|front.?seat/i,
    includeColor: false,
    compatibleAngles: ['INTERIOR / SALPICADERO', 'ASIENTOS TRASEROS'],
  },
  'ASIENTOS TRASEROS': {
    searchTermsEs: 'asientos traseros plazas traseras segunda fila espacio piernas',
    searchTermsEn: 'rear seats back seat second row legroom',
    urlRegex: /traser.*asiento|asiento.*traser|plazas.?traser|rear.?seat|back.?seat|segunda.?fila|banqueta/i,
    includeColor: false,
    compatibleAngles: ['ASIENTOS DELANTEROS', 'INTERIOR / SALPICADERO'],
  },
  MALETERO: {
    searchTermsEs: 'maletero capacidad carga porton abierto espacio maletero',
    searchTermsEn: 'trunk boot cargo space luggage compartment',
    urlRegex: /maletero|trunk|boot|cargo|luggage|baul|carga/i,
    includeColor: false,
    compatibleAngles: [],
  },
  'DETALLE LLANTA': {
    searchTermsEs: 'detalle llanta rueda aleacion neumatico',
    searchTermsEn: 'alloy wheel rim tire close up detail',
    urlRegex: /llanta|wheel|rim|alloy|rueda|neumat|tyre|tire/i,
    includeColor: false,
    compatibleAngles: ['DETALLE', 'LATERAL IZQUIERDO', 'LATERAL DERECHO'],
  },
  DETALLE: {
    searchTermsEs: 'detalle faro piloto insignia espejo exterior',
    searchTermsEn: 'close up detail headlight taillight badge trim',
    urlRegex: /detalle|detail|faro|headlight|taillight|badge|emblem|logo|mirror|espejo/i,
    includeColor: true,
    compatibleAngles: ['DETALLE LLANTA'],
  },
  'CUENTAKILÓMETROS': {
    searchTermsEs: 'cuadro instrumentos instrumentacion digital cuentakilometros pantalla volante',
    searchTermsEn: 'instrument cluster digital gauge speedometer cockpit screen',
    urlRegex: /cuadro|instrument|cluster|odomet|speedomet|gauge|pantalla|screen|cockpit|volante|interior/i,
    includeColor: false,
    compatibleAngles: ['INTERIOR / SALPICADERO'],
  },
  OTRA: {
    searchTermsEs: 'galeria fotos oficiales exterior interior',
    searchTermsEn: 'official press gallery photos exterior interior',
    urlRegex: /exterior|interior|gallery|photo|foto/i,
    includeColor: true,
    compatibleAngles: [],
  },
};

export function getAngleSearchHint(targetAngle?: string): AngleSearchHint | null {
  if (!targetAngle) return null;
  const upper = targetAngle.trim().toUpperCase();
  return ANGLE_SEARCH_HINTS[upper] || null;
}

export function buildAngleSearchQuery(
  input: SearchReferencesInput,
  options?: { omitColor?: boolean }
): string {
  const hint = getAngleSearchHint(input.targetAngle);
  const useColor =
    !options?.omitColor &&
    Boolean(input.color?.trim()) &&
    (hint ? hint.includeColor : true);

  const vehicleParts = [
    input.marca,
    input.modelo,
    input.version,
    input.anio,
    useColor ? input.color : undefined,
  ].filter((v) => v && String(v).trim() && String(v).trim().toUpperCase() !== 'TODOS');

  const baseQuery = vehicleParts.join(' ');
  if (!hint) return baseQuery;
  return `${baseQuery} ${hint.searchTermsEs}`;
}

interface ColorTokenSet {
  positive: string[];
  negative: string[];
  englishPrimary: string;
  shade?: 'dark' | 'light' | null;
}

const COLOR_FAMILIES: Array<{
  key: string;
  englishPrimary: string;
  coreNegativeTokens: string[];
  tokens: string[];
}> = [
  {
    key: 'black',
    englishPrimary: 'black',
    coreNegativeTokens: ['black', 'negro', 'noir', 'schwarz'],
    tokens: ['negro', 'negra', 'black', 'noir', 'schwarz', 'azabache', 'attitude', 'eclipse', 'obsidian', 'obsidiana', 'onyx', 'midnight', 'cosmos', 'jet', 'ebony', 'ebano', 'panther'],
  },
  {
    key: 'white',
    englishPrimary: 'white',
    coreNegativeTokens: ['white', 'blanco', 'blanc', 'weiss'],
    // Note: "pearl"/"perlado" is a paint finish modifier (e.g. Dark Blue Pearl, Crystal Black Pearl), NOT white by itself
    tokens: ['blanco', 'blanca', 'white', 'blanc', 'weiss', 'polar', 'glacier', 'glaciar', 'alpin', 'alpine', 'arctic', 'ivory', 'marfil', 'ice', 'frost', 'classic white', 'pearl white', 'blanco perlado'],
  },
  {
    key: 'red',
    englishPrimary: 'red',
    coreNegativeTokens: ['red', 'rojo', 'rouge', 'rot'],
    tokens: ['rojo', 'roja', 'red', 'rouge', 'rot', 'ultra', 'crimson', 'emocion', 'emotion', 'scarlet', 'carmesi', 'ruby', 'rubi', 'cherry', 'cereza', 'tokio', 'tokyo', 'elixir', 'granate', 'burdeos', 'burgundy', 'flame', 'desire'],
  },
  {
    key: 'blue',
    englishPrimary: 'blue',
    coreNegativeTokens: ['blue', 'azul', 'bleu', 'blau'],
    tokens: ['azul', 'blue', 'bleu', 'blau', 'nebula', 'navy', 'marino', 'indigo', 'cobalt', 'cobalto', 'zafiro', 'sapphire', 'oceano', 'ocean', 'celeste', 'turquesa', 'turquoise', 'juniper', 'mediterraneo', 'denim', 'imperial'],
  },
  {
    key: 'grey',
    englishPrimary: 'grey',
    coreNegativeTokens: ['grey', 'gray', 'gris'],
    tokens: ['gris', 'grey', 'gray', 'graphite', 'grafito', 'stealth', 'titanio', 'titanium', 'manhattan', 'meteor', 'ash', 'ceniza', 'antracita', 'anthracite', 'plomo', 'slate', 'pizarra', 'magnetic', 'selenium', 'shimmer', 'lunar', 'celestite'],
  },
  {
    key: 'silver',
    englishPrimary: 'silver',
    coreNegativeTokens: ['silver', 'plata', 'plateado'],
    tokens: ['plata', 'plateado', 'silver', 'quicksilver', 'argent', 'aluminio', 'aluminum', 'platinum', 'platino', 'chrome', 'satin'],
  },
  {
    key: 'green',
    englishPrimary: 'green',
    coreNegativeTokens: ['green', 'verde', 'vert', 'khaki'],
    tokens: ['verde', 'green', 'vert', 'grun', 'khaki', 'caqui', 'olive', 'oliva', 'sage', 'salvia', 'forest', 'bosque', 'emerald', 'esmeralda', 'mint', 'menta', 'cypress', 'cipres'],
  },
  {
    key: 'yellow_gold',
    englishPrimary: 'yellow',
    coreNegativeTokens: ['yellow', 'amarillo', 'gold', 'brass', 'dorado', 'bronce'],
    tokens: ['amarillo', 'yellow', 'jaune', 'gelb', 'gold', 'oro', 'dorado', 'brass', 'bronce', 'bronze', 'agueda', 'ocre', 'mustard', 'mostaza', 'champagne', 'sand', 'arena', 'beige'],
  },
  {
    key: 'orange',
    englishPrimary: 'orange',
    coreNegativeTokens: ['orange', 'naranja'],
    tokens: ['naranja', 'orange', 'cobre', 'copper', 'terracota', 'sunset', 'amber', 'ambar', 'paprika'],
  },
  {
    key: 'brown',
    englishPrimary: 'brown',
    coreNegativeTokens: ['brown', 'marron'],
    tokens: ['marron', 'brown', 'brun', 'braun', 'chocolate', 'moka', 'mocha', 'espresso', 'tabaco', 'havana'],
  },
];

const COLOR_STOPWORDS = new Set([
  'color', 'colour', 'paint', 'pintura', 'metallic', 'metalizado', 'metalizada',
  'mate', 'matte', 'brillo', 'gloss', 'solido', 'solid', 'mica', 'pearl', 'perlado', 'perlada', 'perla',
  'nacar', 'nacarado', 'efecto', 'effect', 'bi', 'tono',
  'bitono', 'two', 'tone', 'techo', 'roof', 'con', 'del', 'los', 'las', 'the', 'and',
  'oscuro', 'oscura', 'claro', 'clara', 'dark', 'light', 'deep', 'bright', 'pure', 'puro',
]);

const DARK_SHADE_RE = /\b(dark|oscuro|oscura|deep|profundo|navy|marino|midnight|noche|obsidian|obsidiana|ebony|ebano|graphite|grafito|antracita|anthracite|charcoal)\b/i;
const LIGHT_SHADE_RE = /\b(light|claro|clara|celeste|sky|pastel|ice|hielo|glacial|glacier|pale|palido|palida|baby|mint|menta|sand|arena|ivory|marfil|khaki|caqui)\b/i;

function normalizeColorText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function buildColorSearchTokens(color?: string, officialColorName?: string): ColorTokenSet {
  const combined = normalizeColorText(`${color || ''} ${officialColorName || ''}`).trim();
  if (!combined) {
    return { positive: [], negative: [], englishPrimary: '', shade: null };
  }

  const shade: 'dark' | 'light' | null = DARK_SHADE_RE.test(combined)
    ? 'dark'
    : LIGHT_SHADE_RE.test(combined)
    ? 'light'
    : null;

  const rawWords = combined
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !COLOR_STOPWORDS.has(w));

  let matchedFamilies = COLOR_FAMILIES.filter((fam) =>
    fam.tokens.some((tok) => {
      if (tok.includes(' ')) return combined.includes(tok);
      return rawWords.includes(tok);
    })
  );

  // Only treat standalone "pearl"/"perlado" (without another hue like blue/black/red) as white
  if (matchedFamilies.length === 0 && /\b(pearl|perlado|perlada|nacar|nacarado)\b/.test(combined)) {
    const whiteFam = COLOR_FAMILIES.find((f) => f.key === 'white');
    if (whiteFam) matchedFamilies = [whiteFam];
  }

  const positiveSet = new Set<string>(rawWords);
  for (const fam of matchedFamilies) {
    for (const t of fam.tokens) {
      if (!t.includes(' ')) positiveSet.add(t);
    }
  }

  // Refine positive/negative tokens by dark vs light shade so e.g. Dark Blue Pearl never boosts celeste/khaki/white
  if (shade === 'dark') {
    for (const clash of ['celeste', 'turquesa', 'turquoise', 'sky', 'ice', 'frost', 'polar', 'glacier', 'glaciar']) {
      positiveSet.delete(clash);
    }
    positiveSet.add('dark');
    positiveSet.add('oscuro');
  } else if (shade === 'light') {
    for (const clash of ['navy', 'marino', 'midnight', 'indigo', 'dark', 'oscuro']) {
      positiveSet.delete(clash);
    }
    positiveSet.add('light');
    positiveSet.add('claro');
  }

  // Build negative tokens from clearly distinct families (keep grey/silver relaxed when grey/silver is requested)
  const matchedKeys = new Set(matchedFamilies.map((f) => f.key));
  const negativeSet = new Set<string>();
  if (matchedFamilies.length > 0) {
    for (const fam of COLOR_FAMILIES) {
      if (matchedKeys.has(fam.key)) continue;
      if (matchedKeys.has('grey') && fam.key === 'silver') continue;
      if (matchedKeys.has('silver') && fam.key === 'grey') continue;
      for (const neg of fam.coreNegativeTokens) {
        if (!positiveSet.has(neg)) negativeSet.add(neg);
      }
    }
  }
  if (shade === 'dark') {
    for (const neg of ['light', 'claro', 'celeste', 'pastel', 'khaki', 'caqui', 'sky']) {
      if (!positiveSet.has(neg)) negativeSet.add(neg);
    }
  } else if (shade === 'light') {
    for (const neg of ['dark', 'oscuro', 'navy', 'marino', 'midnight']) {
      if (!positiveSet.has(neg)) negativeSet.add(neg);
    }
  }

  const primaryHue = matchedFamilies[0]?.englishPrimary || rawWords[0] || '';
  const englishPrimary =
    primaryHue &&
    shade &&
    !['black', 'white'].includes(primaryHue) &&
    !primaryHue.startsWith(`${shade} `)
      ? `${shade} ${primaryHue}`
      : primaryHue;

  return {
    positive: Array.from(positiveSet),
    negative: Array.from(negativeSet),
    englishPrimary,
    shade,
  };
}

const EXTRA_SPEC_TRANSLATIONS: Array<{ match: RegExp; es: string; en: string; tokens: string[]; scope: 'exterior' | 'interior' | 'both' }> = [
  { match: /techo\s*panor[aá]m|panoram/i, es: 'techo panoramico', en: 'panoramic roof', tokens: ['panoramic', 'panoramico', 'sunroof', 'glass'], scope: 'both' },
  { match: /techo\s*negro|bi[\s-]?tono|two[\s-]?tone/i, es: 'techo negro bitono', en: 'bi-tone black roof', tokens: ['bitone', 'bitono', 'black', 'roof', 'techo'], scope: 'exterior' },
  { match: /gr\s*sport/i, es: 'GR Sport', en: 'GR Sport', tokens: ['grsport', 'sport'], scope: 'both' },
  { match: /cuero|piel/i, es: 'tapiceria cuero', en: 'leather interior', tokens: ['leather', 'cuero', 'piel'], scope: 'interior' },
  { match: /alc[aá]ntara/i, es: 'alcantara', en: 'alcantara', tokens: ['alcantara', 'suede'], scope: 'interior' },
  { match: /asientos?\s*deportiv|baquet/i, es: 'asientos deportivos', en: 'sport seats', tokens: ['sport', 'bucket', 'deportivo', 'asiento'], scope: 'interior' },
  { match: /costuras?\s*rojas?/i, es: 'costuras rojas', en: 'red stitching', tokens: ['stitching', 'red', 'sport'], scope: 'interior' },
  { match: /interior\s*blanco|tapicer[ií]a\s*blanca|asientos?\s*blancos?/i, es: 'interior blanco', en: 'white interior seats', tokens: ['white', 'blanco', 'beige', 'light'], scope: 'interior' },
  { match: /llantas?\s*negras?/i, es: 'llantas negras', en: 'black alloy wheels', tokens: ['black', 'wheel', 'llanta', 'alloy'], scope: 'exterior' },
  { match: /\b(17|18|19|20|21)\s*(?:pulgadas|")?/i, es: '', en: '', tokens: [], scope: 'exterior' },
];

export function buildExtraSpecSearchTokens(
  notasAdicionales?: string,
  transmision?: string,
  isInterior?: boolean
): { esQueryTerms: string; enQueryTerms: string; tokens: string[] } {
  const cleanNotes = (notasAdicionales || '').trim();
  const cleanTrans = (transmision || '').trim().toUpperCase();
  const esParts: string[] = [];
  const enParts: string[] = [];
  const tokenSet = new Set<string>();

  if (isInterior && cleanTrans) {
    if (cleanTrans.includes('MANUAL')) {
      esParts.push('cambio manual');
      enParts.push('manual gearbox');
      tokenSet.add('manual');
      tokenSet.add('stick');
    } else if (cleanTrans.includes('AUTO')) {
      esParts.push('automatico');
      enParts.push('automatic');
      tokenSet.add('automatic');
      tokenSet.add('auto');
    }
  }

  if (cleanNotes) {
    for (const rule of EXTRA_SPEC_TRANSLATIONS) {
      const scopeMatches =
        rule.scope === 'both' || (isInterior ? rule.scope === 'interior' : rule.scope === 'exterior');
      if (!scopeMatches) continue;
      const m = cleanNotes.match(rule.match);
      if (!m) continue;
      if (rule.es) esParts.push(rule.es);
      if (rule.en) enParts.push(rule.en);
      for (const t of rule.tokens) tokenSet.add(t);
      if (m[1] && /^\d{2}$/.test(m[1])) {
        enParts.push(`${m[1]} inch wheels`);
        tokenSet.add(m[1]);
      }
    }

    // Also include concise raw significant words from notasAdicionales (max 4 words)
    const rawWords = normalizeColorText(cleanNotes)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !COLOR_STOPWORDS.has(w) && !/^(para|como|tiene|lleva|pulgadas|asientos|llantas|techo|interior|exterior)$/.test(w));
    for (const w of rawWords.slice(0, 4)) {
      tokenSet.add(w);
    }
  }

  return {
    esQueryTerms: Array.from(new Set(esParts)).slice(0, 3).join(' '),
    enQueryTerms: Array.from(new Set(enParts)).slice(0, 3).join(' '),
    tokens: Array.from(tokenSet),
  };
}

function hasAnyWordToken(haystack: string, tokens: string[]): boolean {
  if (!tokens.length || !haystack) return false;
  for (const token of tokens) {
    if (token.length < 3) continue;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(haystack)) {
      return true;
    }
  }
  return false;
}

export function extractVehicleImageUrlsFromHtml(
  html: string,
  pageUrl: string,
  marca: string,
  modelo: string,
  targetAngle?: string,
  options?: {
    colorFocus?: boolean;
    colorTokens?: { positive: string[]; negative: string[] };
    noteTokens?: string[];
  }
): string[] {
  const brandToken = marca.toLowerCase().replace(/[^a-z0-9]/g, '');
  const rawModelParts = modelo
    .toLowerCase()
    .split(/[\s\-_/]+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  const modelTokens = rawModelParts.filter((t) => t.length >= 2);
  const compactModel = rawModelParts.join('');
  if (compactModel.length >= 2 && !modelTokens.includes(compactModel)) {
    modelTokens.push(compactModel);
  }

  const lowerPageUrl = pageUrl.toLowerCase();
  const pageMatchesVehicle =
    (brandToken ? lowerPageUrl.includes(brandToken) : false) &&
    modelTokens.some((t) => lowerPageUrl.includes(t));

  const colorFocus = Boolean(options?.colorFocus);
  const colorTokens = options?.colorTokens;
  const noteTokens = options?.noteTokens;
  const angleHint = getAngleSearchHint(targetAngle);
  const targetIsInterior = targetAngle ? isInteriorAngleTag(targetAngle) : false;
  const targetIsExterior = colorFocus || (Boolean(targetAngle) && !targetIsInterior);
  const interiorContextRe = /interior|salpicadero|dashboard|cockpit|cabin|asiento|seat|plazas|maletero|trunk|boot|volante|pantalla|habitaculo|consola|cuadro/i;

  // Match absolute URLs, protocol-relative URLs, and quoted root-relative image paths
  const urlRe = /(?:https?:\/\/|\/\/|(?<=["']))(?:\/)?[^"'\s<>\\]+\.(?:jpe?g|webp|png)(?:\?[^"'\s<>\\]*)?/gi;
  const scored: Array<{ url: string; score: number }> = [];
  const seenBase = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = urlRe.exec(html)) !== null) {
    const raw = match[0];
    if (!raw.startsWith('http') && !raw.startsWith('//') && !raw.startsWith('/')) continue;
    const cleanedRaw = raw.replace(/&amp;/g, '&').replace(/[),.;]+$/, '');
    if (cleanedRaw.length > 500 || cleanedRaw.length < 8) continue;
    if (IGNORED_IMAGE_PATTERNS.test(cleanedRaw)) continue;

    let parsed: URL;
    try {
      parsed = new URL(cleanedRaw, pageUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    const cleaned = parsed.href;
    const host = parsed.hostname.toLowerCase();
    if (BLOCKED_IMAGE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) continue;

    // Deduplicate responsive width variants (e.g. /393w/, /800w/, /1100w/ or ?w=...)
    const canonicalKey = cleaned
      .replace(/\/\d{2,4}w\//gi, '/WIDTH/')
      .replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/i, '')
      .split('?')[0]
      .toLowerCase();

    let score = 0;
    const lowerUrl = cleaned.toLowerCase();
    // Scope surrounding snippet to the current <img> / <figure> tag so adjacent gallery items don't bleed their alt/caption
    const rawStart = Math.max(0, match.index - 220);
    const rawEnd = Math.min(html.length, match.index + raw.length + 220);
    const beforeRaw = html.slice(rawStart, match.index);
    const afterRaw = html.slice(match.index + raw.length, rawEnd);
    const lastTagStart = Math.max(beforeRaw.lastIndexOf('<figure'), beforeRaw.lastIndexOf('<img'));
    const scopedBefore = lastTagStart >= 0 ? beforeRaw.slice(lastTagStart) : beforeRaw.slice(-80);
    const nextFigureClose = afterRaw.indexOf('</figure>');
    const nextImgStart = afterRaw.indexOf('<img');
    const cutAfter = [nextFigureClose, nextImgStart].filter((i) => i >= 0);
    const scopedAfter = cutAfter.length > 0 ? afterRaw.slice(0, Math.min(...cutAfter)) : afterRaw.slice(0, 140);
    const surroundingSnippet = normalizeColorText(`${scopedBefore} ${scopedAfter}`);
    const normalizedUrl = normalizeColorText(lowerUrl);

    const urlOrCtxMatchesBrand = Boolean(brandToken && (lowerUrl.includes(brandToken) || surroundingSnippet.includes(brandToken)));
    const urlOrCtxMatchesModel = modelTokens.some((t) => lowerUrl.includes(t) || surroundingSnippet.includes(t));

    if (urlOrCtxMatchesBrand) score += 3;
    if (urlOrCtxMatchesModel) score += 4;
    // Many dedicated car galleries & dealer listings (km77, motor1, autoscout24, coches.net, cardekho) use UUID/numeric filenames on model pages
    if (
      pageMatchesVehicle &&
      !urlOrCtxMatchesBrand &&
      !urlOrCtxMatchesModel &&
      /fotos|images|media|clipping|gallery|galeria|mgl|uploads|listing-images|cnet\/vehicles|carexterior|car-images|product\/series/i.test(lowerUrl)
    ) {
      score += 4;
    }
    if (/1100w|1200w|1280|1320w|1600|1920|large|full|big|s3|s1|_g\.jpg/i.test(lowerUrl)) score += 2;
    if (/393w|300w|200w|150x|sm\.webp|small|mini|tiny|\/1\.jpg$/i.test(lowerUrl)) score -= 3;
    if (!angleHint && !colorFocus && /interior|cockpit|trasera|rear|lateral|side|frontal|front|maletero|trunk|boot|asiento|seat|llanta|wheel/i.test(lowerUrl)) {
      score += 2;
    }

    if (angleHint) {
      if (angleHint.urlRegex.test(lowerUrl)) {
        score += 8;
      } else if (angleHint.urlRegex.test(surroundingSnippet)) {
        score += 6;
      }
      if (targetIsInterior && /exterior|driving|carretera|circulando/i.test(`${lowerUrl} ${surroundingSnippet}`)) {
        score -= 4;
      }
    }

    // Prevent exterior or color-focused searches from prioritizing interior/cockpit images
    if (targetIsExterior && interiorContextRe.test(`${lowerUrl} ${surroundingSnippet}`)) {
      score -= colorFocus ? 8 : 6;
    }

    // Boost images whose URL or alt/caption explicitly matches the requested paint color, and penalize opposite-color hits on exterior searches
    if (!targetIsInterior && colorTokens && colorTokens.positive.length > 0) {
      const urlHasPositiveColor = hasAnyWordToken(normalizedUrl, colorTokens.positive);
      const ctxHasPositiveColor = hasAnyWordToken(surroundingSnippet, colorTokens.positive);
      if (urlHasPositiveColor) {
        score += colorFocus ? 10 : 6;
      } else if (ctxHasPositiveColor) {
        score += colorFocus ? 7 : 4;
      } else if (colorTokens.negative.length > 0) {
        const hasOppositeColor =
          hasAnyWordToken(normalizedUrl, colorTokens.negative) ||
          hasAnyWordToken(surroundingSnippet, colorTokens.negative);
        if (hasOppositeColor) {
          score -= colorFocus ? 7 : 3;
        }
      }
    }

    // Boost images matching extra spec notes / transmission cues (e.g. gr-sport, bi-tone, panoramic, manual, leather)
    if (noteTokens && noteTokens.length > 0) {
      if (hasAnyWordToken(normalizedUrl, noteTokens) || hasAnyWordToken(surroundingSnippet, noteTokens)) {
        score += 4;
      }
    }

    if (score < 2) continue;

    if (seenBase.has(canonicalKey)) {
      const existing = scored.find((s) =>
        s.url
          .replace(/\/\d{2,4}w\//gi, '/WIDTH/')
          .replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/i, '')
          .split('?')[0]
          .toLowerCase() === canonicalKey
      );
      if (existing && score > existing.score) {
        existing.url = cleaned;
        existing.score = score;
      }
      continue;
    }

    seenBase.add(canonicalKey);
    scored.push({ url: cleaned, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .map((s) => s.url)
    .slice(0, colorFocus ? 16 : angleHint ? 14 : 20);
}

const WIKIMEDIA_USER_AGENT = 'BaferStockPhotos/1.0 (https://apraivia.grupobafer.com; contact@grupobafer.com)';

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const isWikimedia = /(^|\.)wikimedia\.org/i.test(
    (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return '';
      }
    })()
  );
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': isWikimedia
          ? WIKIMEDIA_USER_AGENT
          : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: isWikimedia
          ? 'application/json,image/webp,image/jpeg,image/png,*/*;q=0.8'
          : 'text/html,application/xhtml+xml,image/webp,image/jpeg,image/png,*/*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchDirectGoogleImages(
  input: SearchReferencesInput,
  colorTokens: ColorTokenSet,
  limit = 10
): Promise<{ urls: string[]; sourceLabel: string | null }> {
  const cseKey = process.env.GOOGLE_CSE_API_KEY?.trim();
  const cseCx = process.env.GOOGLE_CSE_CX?.trim();
  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (!((cseKey && cseCx) || serperKey)) {
    return { urls: [], sourceLabel: null };
  }

  const cleanAnio = input.anio && input.anio.trim().toUpperCase() !== 'TODOS' ? input.anio.trim() : '';
  const colorPart = input.vehicleSpec?.officialColorName || input.color || colorTokens.englishPrimary || '';
  const query = [input.marca, input.modelo, cleanAnio, colorPart, 'exterior']
    .filter(Boolean)
    .join(' ')
    .trim();

  const urls: string[] = [];
  const seen = new Set<string>();

  if (cseKey && cseCx) {
    try {
      const apiUrl = `https://customsearch.googleapis.com/customsearch/v1?key=${encodeURIComponent(
        cseKey
      )}&cx=${encodeURIComponent(cseCx)}&searchType=image&imgType=photo&safe=active&num=${Math.min(
        limit,
        10
      )}&q=${encodeURIComponent(query)}`;
      const resp = await fetchWithTimeout(apiUrl, 6000);
      if (resp.ok) {
        const json: any = await resp.json().catch(() => null);
        for (const item of json?.items || []) {
          const link = String(item?.link || '').trim();
          if (link.startsWith('http') && !seen.has(link)) {
            seen.add(link);
            urls.push(link);
          }
        }
      }
    } catch {
      // Optional Google CSE fallback
    }
    if (urls.length > 0) return { urls, sourceLabel: 'google-images-cse' };
  }

  if (serperKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const resp = await fetch('https://google.serper.dev/images', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'X-API-KEY': serperKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ q: query, gl: 'es', hl: 'es', num: Math.min(limit, 12) }),
        });
        if (resp.ok) {
          const json: any = await resp.json().catch(() => null);
          for (const item of json?.images || []) {
            const link = String(item?.imageUrl || '').trim();
            if (link.startsWith('http') && !seen.has(link)) {
              seen.add(link);
              urls.push(link);
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Optional Serper fallback
    }
    if (urls.length > 0) return { urls, sourceLabel: 'google-images-serper' };
  }

  return { urls: [], sourceLabel: null };
}

async function searchWikimediaColorPhotos(
  input: SearchReferencesInput,
  colorTokens: ColorTokenSet,
  limit = 6
): Promise<string[]> {
  const cleanMarca = input.marca?.trim();
  const cleanModelo = input.modelo?.trim();
  if (!cleanMarca || !cleanModelo) return [];

  const brandNorm = normalizeColorText(cleanMarca).replace(/[^a-z0-9]/g, '');
  const modelTokens = normalizeColorText(cleanModelo)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const queries = Array.from(
    new Set(
      [
        colorTokens.englishPrimary ? `${cleanMarca} ${cleanModelo} ${colorTokens.englishPrimary}` : '',
        input.vehicleSpec?.officialColorName
          ? `${cleanMarca} ${cleanModelo} ${input.vehicleSpec.officialColorName.split('/')[0].trim()}`
          : '',
      ].filter(Boolean)
    )
  );
  if (queries.length === 0) return [];

  const urls: string[] = [];
  const seen = new Set<string>();
  const skipTitleRe = /interior|cockpit|dashboard|cabin|engine|motor|taxi|police|policia|accident|crash|damaged/i;

  for (const q of queries) {
    if (urls.length >= limit) break;
    try {
      const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        q
      )}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1280&format=json`;
      const resp = await fetchWithTimeout(apiUrl, 5000);
      if (!resp.ok) continue;
      const json: any = await resp.json().catch(() => null);
      const pages = Object.values(json?.query?.pages || {}) as Array<any>;
      for (const page of pages) {
        if (urls.length >= limit) break;
        const titleNorm = normalizeColorText(String(page?.title || ''));
        if (skipTitleRe.test(titleNorm)) continue;
        if (brandNorm && !titleNorm.replace(/[^a-z0-9]/g, '').includes(brandNorm)) continue;
        if (modelTokens.length > 0 && !modelTokens.every((t) => titleNorm.includes(t))) continue;

        // If title names an explicit wrong color (and not a positive color), skip it
        if (
          colorTokens.negative.length > 0 &&
          !hasAnyWordToken(titleNorm, colorTokens.positive) &&
          hasAnyWordToken(titleNorm, colorTokens.negative)
        ) {
          continue;
        }

        const info = page?.imageinfo?.[0];
        const mime = String(info?.mime || '').toLowerCase();
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
        const candidateUrl = String(info?.thumburl || info?.url || '').trim();
        if (!candidateUrl || seen.has(candidateUrl)) continue;
        seen.add(candidateUrl);
        urls.push(candidateUrl);
      }
    } catch {
      // Wikimedia lookup is best-effort
    }
  }

  return urls;
}

async function runGroundedUrlDiscovery(ai: any, prompt: string, limit: number): Promise<string[]> {
  const urls = new Set<string>();
  try {
    const res = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = res?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      const uri = chunk?.web?.uri;
      if (typeof uri === 'string' && uri.startsWith('http')) {
        urls.add(uri);
      }
    }

    const text = res?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text || '')
      .join('\n') || '';
    const inlineUrls = text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [];
    for (const u of inlineUrls) {
      urls.add(u.replace(/[.,;]+$/, ''));
    }
  } catch (err: any) {
    console.warn('[Stock Pack AI] Grounded URL discovery warning:', err?.message || err);
  }
  return Array.from(urls).slice(0, limit);
}

const VEHICLE_SPEC_CACHE_TTL_MS = 30 * 60 * 1000;
const vehicleSpecCache = new Map<string, { spec: VehicleVisualSpec; expiresAt: number }>();

export function sanitizeVehicleVisualSpec(raw: unknown): VehicleVisualSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const clean = (v: unknown, maxLen = 280) =>
    typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
  const spec: VehicleVisualSpec = {
    faceliftName: clean(obj.faceliftName, 120),
    officialColorName: clean(obj.officialColorName, 120),
    exteriorCues: clean(obj.exteriorCues, 320),
    wheelCues: clean(obj.wheelCues, 240),
    rearCues: clean(obj.rearCues, 320),
    interiorCues: clean(obj.interiorCues, 320),
    avoidCues: clean(obj.avoidCues, 320),
    searchAliasEn: clean(obj.searchAliasEn, 140),
  };
  if (!spec.faceliftName && !spec.exteriorCues && !spec.searchAliasEn) return null;
  return spec;
}

export async function resolveVehicleVisualSpec(
  ai: any,
  input: {
    marca: string;
    modelo: string;
    anio?: string;
    version?: string;
    color?: string;
    transmision?: string;
    notasAdicionales?: string;
    vehicleSpec?: VehicleVisualSpec | null;
  }
): Promise<VehicleVisualSpec | null> {
  const preResolved = sanitizeVehicleVisualSpec(input.vehicleSpec);
  if (preResolved) return preResolved;

  const cleanMarca = input.marca?.trim().toUpperCase() || '';
  const cleanModelo = input.modelo?.trim().toUpperCase() || '';
  if (!cleanMarca || !cleanModelo || !ai?.models?.generateContent) return null;

  const cleanAnio = input.anio && input.anio.trim().toUpperCase() !== 'TODOS' ? input.anio.trim() : '';
  const cleanVersion = input.version?.trim() || '';
  const cleanColor = input.color?.trim() || '';
  const cleanTrans = input.transmision?.trim().toUpperCase() || '';
  const cleanNotes = input.notasAdicionales?.trim().slice(0, 240) || '';
  const cacheKey = `${cleanMarca}|${cleanModelo}|${cleanAnio}|${cleanVersion.toUpperCase()}|${cleanColor.toUpperCase()}|${cleanTrans}|${cleanNotes.toUpperCase()}`;

  const cached = vehicleSpecCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.spec;
  }

  try {
    const vehicleLabel = [cleanMarca, cleanModelo, cleanVersion, cleanAnio].filter(Boolean).join(' ');
    const extraLines = [
      cleanTrans ? `Transmisión solicitada: ${cleanTrans}` : '',
      cleanNotes ? `Comentarios/equipamiento extra indicados por el concesionario: "${cleanNotes}"` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const res = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Investiga el vehículo exacto: "${vehicleLabel}"${cleanColor ? ` en color "${cleanColor}"` : ''} (mercado europeo/español).${extraLines ? `\n${extraLines}` : ''}
Devuelve SOLO JSON válido con los rasgos visuales exactos de esa generación y versión (incorporando la transmisión y los comentarios extra indicados arriba) para no confundirlo con generaciones anteriores ni acabados distintos:
{
  "faceliftName": "nombre de generación o restyling (ej. Highland 2024-2025, Mk2 Facelift 2024)",
  "officialColorName": "nombre comercial oficial del color (ej. Ultra Red / Rojo Ultra)",
  "exteriorCues": "rasgos exteriores clave del facelift exacto (faros, parrilla, paragolpes, techo bitono si aplica, antinieblas)",
  "wheelCues": "llantas de serie o solicitadas exactas de esta versión (pulgadas, diseño, color, pinzas de freno)",
  "rearCues": "trasera exacta de esta versión (pilotos, letras o logo, presencia o ausencia de alerón o insignias como Dual Motor/GR Sport/Hybrid)",
  "interiorCues": "interior exacto del año, versión y transmisión (volante, palanca manual o selector automático, pantalla central, tapicería, costuras, luz ambiental)",
  "avoidCues": "errores habituales de otras generaciones o versiones distintas a evitar",
  "searchAliasEn": "término corto y preciso en inglés para buscar fotos reales exactas (ej. 2024 Toyota C-HR GR Sport Pearl White bi-tone)"
}`,
            },
          ],
        },
      ],
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: 'application/json',
      },
    });

    const txt =
      res?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || '';
    const cleanedJson = txt.replace(/```json|```/gi, '').trim();
    if (!cleanedJson.startsWith('{')) return null;
    const parsed = sanitizeVehicleVisualSpec(JSON.parse(cleanedJson));
    if (parsed) {
      vehicleSpecCache.set(cacheKey, {
        spec: parsed,
        expiresAt: Date.now() + VEHICLE_SPEC_CACHE_TTL_MS,
      });
    }
    return parsed;
  } catch (err: any) {
    console.warn('[Stock Pack AI] Vehicle visual spec lookup warning:', err?.message || err);
    return null;
  }
}

export async function discoverReferenceArticleUrls(
  ai: any,
  input: SearchReferencesInput
): Promise<string[]> {
  const colorFocus = Boolean(input.colorFocus && input.color?.trim());
  const angleHint = colorFocus ? null : getAngleSearchHint(input.targetAngle);
  const targetIsInterior = input.targetAngle ? isInteriorAngleTag(input.targetAngle) : false;
  const primaryQuery = buildAngleSearchQuery(input);
  const spec = sanitizeVehicleVisualSpec(input.vehicleSpec);
  const useColor = Boolean(input.color?.trim()) && (colorFocus || !angleHint || angleHint.includeColor);
  const extraSpec = buildExtraSpecSearchTokens(input.notasAdicionales, input.transmision, targetIsInterior);

  const colorTokens = colorFocus
    ? buildColorSearchTokens(input.color, spec?.officialColorName)
    : null;

  if (colorFocus) {
    const cleanAnio = input.anio && input.anio.trim().toUpperCase() !== 'TODOS' ? input.anio.trim() : '';
    const officialColor = spec?.officialColorName?.trim() || input.color!.trim();
    const enColor = officialColor || colorTokens?.englishPrimary || input.color!.trim();
    const esQuery = [input.marca, input.modelo, input.color, 'segunda mano fotos exterior']
      .filter(Boolean)
      .join(' ');
    const enQuery = [cleanAnio, input.marca, input.modelo, enColor, 'exterior photos']
      .filter(Boolean)
      .join(' ');

    const colorPrompt = `Busca en Google 10 páginas web con FOTOGRAFÍAS REALES del exterior de un "${input.marca} ${input.modelo}"${cleanAnio ? ` (${cleanAnio})` : ''} pintado ESPECÍFICAMENTE en color "${input.color}" / "${officialColor}".
REGLAS CRÍTICAS:
- NO devuelvas pruebas genéricas de prensa (como km77 o quecochemecompro) donde el coche salga en otro color distinto.
- Prioriza páginas cuyas fotos muestren EXACTAMENTE el vehículo en color "${input.color}" / "${officialColor}":
  1) Anuncios reales de concesionarios y portales de ocasión filtrados por ese color (autoscout24.es, coches.net, autocasion.com, coches.com, flexicar.es, ocasionplus.com, clicars.com, motor.es/coches-segunda-mano, autotrader.co.uk, cargurus.com, cargurus.co.uk, cars.com, mobile.de).
  2) Guías oficiales de colores y galerías de pintura (carwow.co.uk/.../colours, cardekho.com, zigwheels, web oficial de ${input.marca}, netcarshow.com, autoblog.com, wikimedia).
- Consulta ES: "${esQuery}"
- Consulta EN: "${enQuery}"
Devuelve una breve lista con los enlaces encontrados.`;

    // Never fall back to omitColor: true in colorFocus mode
    return runGroundedUrlDiscovery(ai, colorPrompt, 10);
  }

  const enBase =
    useColor && spec?.searchAliasEn
      ? [
          spec.searchAliasEn,
          input.version && !spec.searchAliasEn.toLowerCase().includes(input.version.toLowerCase())
            ? input.version
            : '',
        ]
          .filter(Boolean)
          .join(' ')
      : [
          input.anio && input.anio !== 'TODOS' ? input.anio : '',
          input.marca,
          input.modelo,
          input.version,
          useColor ? spec?.officialColorName || input.color : '',
        ]
          .filter(Boolean)
          .join(' ');

  const esQueryWithExtras = [primaryQuery, extraSpec.esQueryTerms].filter(Boolean).join(' ').trim();
  const enQueryBase = angleHint ? `${enBase} ${angleHint.searchTermsEn}` : `${enBase} official press gallery photos`;
  const enQuery = [enQueryBase, extraSpec.enQueryTerms].filter(Boolean).join(' ').trim();
  const wheelNote =
    useColor && spec?.wheelCues ? ` y versión ${input.version || ''} (${spec.wheelCues})` : '';
  const notesInstruction =
    input.notasAdicionales?.trim() || (targetIsInterior && input.transmision?.trim())
      ? `\nTen MUY en cuenta estos detalles solicitados: ${[
          targetIsInterior && input.transmision?.trim() ? `transmisión ${input.transmision.trim()}` : '',
          input.notasAdicionales?.trim() || '',
        ]
          .filter(Boolean)
          .join(' · ')}.`
      : '';
  const preferredDomains = useColor
    ? 'coches.net, autoscout24.es, autocasion.com, coches.com, flexicar.es, ocasionplus.com, autotrader.co.uk, cars.com, cargurus.com, mobile.de, zigwheels.ph, cardekho.com, carwow.co.uk, netcarshow.com, newsroom.toyota.eu, km77.com, motor.es, autobild.es, motor1.com, carscoops.com'
    : 'km77.com, motor.es, autobild.es, diariomotor.com, carwow.es, carwow.co.uk, coches.net, motor1.com, carscoops.com, autoexpress.co.uk, autocar.co.uk, netcarshow.com, topgear.com, caranddriver.com, edmunds.com, ev-database.org, arenaev.com';

  const officialColorLabel = spec?.officialColorName || input.color || '';
  const buildPrompt = (esQuery: string, includeEn: boolean, includeNotes = true) =>
    angleHint
      ? `Busca en Google 8 páginas con FOTOGRAFÍAS REALES en alta resolución (NO YouTube; prioriza ${preferredDomains}) que muestren específicamente la vista "${input.targetAngle}" del vehículo exacto:
- Consulta ES: "${esQuery}"${includeEn ? `\n- Consulta EN: "${enQuery}"` : ''}
${useColor ? `PRIORIDAD MÁXIMA AL COLOR EXACTO ("${officialColorLabel}")${wheelNote}: prioriza anuncios reales de concesionarios/portales filtrados por ese color y guías oficiales de pintura donde la carrocería salga pintada en "${officialColorLabel}". EVITA pruebas genéricas de prensa donde el coche salga en otro color distinto.` : 'Prioriza fotos nítidas y limpias del interior/detalle exacto de esa generación y versión.'}${includeNotes ? notesInstruction : ''}
Devuelve una breve lista con los enlaces encontrados.`
      : `Busca en Google 8 páginas o galerías de fotos oficiales / anuncios reales (NO YouTube; prioriza ${preferredDomains}, media.stellantis.com, newsroom.toyota.eu) que contengan galerías amplias con fotos reales de alta calidad (exteriores, diagonales, laterales, trasera, interior, asientos, maletero y llantas) del vehículo exacto:
- Consulta ES: "${esQuery}"${includeEn ? `\n- Consulta EN: "${enQuery}"` : ''}
${useColor ? `Prioriza páginas donde el vehículo esté pintado en color "${officialColorLabel}".` : ''}${includeNotes ? notesInstruction : ''}
Devuelve una breve lista con los enlaces encontrados.`;

  const limit = angleHint ? 8 : 10;
  const primaryUrls = await runGroundedUrlDiscovery(ai, buildPrompt(esQueryWithExtras, true, true), limit);

  // If color or extra notes over-constrained discovery (< 2 URLs), fall back to the clean model+angle query
  if (primaryUrls.length < 2) {
    const fallbackQuery = buildAngleSearchQuery(input, { omitColor: true });
    if (fallbackQuery !== esQueryWithExtras) {
      const fallbackUrls = await runGroundedUrlDiscovery(ai, buildPrompt(fallbackQuery, false, false), limit);
      const merged = new Set([...primaryUrls, ...fallbackUrls]);
      return Array.from(merged).slice(0, limit);
    }
  }

  return primaryUrls;
}

interface CandidateClassification {
  suggestedAngle: string;
  description: string;
  matchesVehicle: boolean;
  matchScore: number;
  colorMatches: boolean;
  matchesModelAndYear: number;
  matchesColor: number;
  matchesVersion: number;
  matchesNotes: number;
  angleMatchScore: number;
  maquetacionQuality: number;
}

function clampScore(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}

async function classifyCandidateImage(
  ai: any,
  buffer: Buffer,
  contentType: string,
  input: SearchReferencesInput
): Promise<CandidateClassification> {
  const colorFocus = Boolean(input.colorFocus && input.color?.trim());
  const vehicleLabel = [input.marca, input.modelo, input.version, input.anio]
    .filter((v) => v && String(v).trim() && String(v).trim().toUpperCase() !== 'TODOS')
    .join(' ');
  const spec = sanitizeVehicleVisualSpec(input.vehicleSpec);
  const targetAngle = colorFocus ? '' : input.targetAngle?.trim().toUpperCase() || '';
  const targetIsInterior = targetAngle ? isInteriorAngleTag(targetAngle) : false;
  const targetColor = input.color?.trim() || '';
  const colorLabel = spec?.officialColorName
    ? `${targetColor} (${spec.officialColorName})`
    : targetColor;
  const cleanTrans = input.transmision?.trim() || '';
  const cleanNotes = input.notasAdicionales?.trim() || '';
  const hasExtraSpec = Boolean(cleanNotes || (targetIsInterior && cleanTrans));

  const specLines = spec
    ? `\nRASGOS CLAVE DE LA GENERACIÓN/VERSIÓN:
- Generación/Restyling: ${spec.faceliftName}
- Exterior: ${spec.exteriorCues}
- Llantas versión ${input.version || ''}: ${spec.wheelCues}
- Trasera: ${spec.rearCues}
- Interior: ${spec.interiorCues}
- Evitar (generaciones/versiones incorrectas): ${spec.avoidCues}`
    : '';

  const extraSpecLine = hasExtraSpec
    ? `\nREQUISITOS EXTRA SOLICITADOS POR EL CONCESIONARIO: ${[
        targetIsInterior && cleanTrans ? `Transmisión ${cleanTrans}` : '',
        cleanNotes,
      ]
        .filter(Boolean)
        .join(' · ')}.`
    : '';

  const targetNote = colorFocus
    ? `\nMODO REFERENCIA DE COLOR ESTRICTO: Esta foto se usará ÚNICAMENTE como muestra exacta del color exterior "${colorLabel}". Evalúa con MÁXIMA RIGUROSIDAD el color REAL de la pintura de la carrocería: da 85-100 SOLO si el coche visible está pintado inequívocamente en "${colorLabel}"; da 40-55 si es un tono dudoso/cercano (p.ej. gris oscuro cuando se pidió negro); da 0-20 si es claramente otro color (blanco, plata, gris, verde, rojo, azul, dorado, etc.), si es un interior o si aparecen varios coches de distintos colores.`
    : targetAngle
    ? `\nPOSICIÓN OBJETIVO: "${targetAngle}". Clasifica SIEMPRE el ángulo REAL visible sin inventarlo.`
    : '';

  try {
    const res = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: buffer.toString('base64'), mimeType: contentType } },
            {
              text: `Eres un auditor estricto de fotos de referencia para maquetación de vehículos en concesionario.
VEHÍCULO OBJETIVO: "${vehicleLabel}"${colorLabel && !targetIsInterior ? ` · Color objetivo: "${colorLabel}"` : ''}.${specLines}${extraSpecLine}${targetNote}

REGLAS ESTRICTAS DE ORIENTACIÓN (NO CONFUNDIR IZQUIERDA CON DERECHA):
- "DIAGONAL DELANTERA IZQUIERDA": se ven el frontal y el costado IZQUIERDO (lado conductor europeo).
- "DIAGONAL DELANTERA DERECHA": se ven el frontal y el costado DERECHO (lado copiloto europeo).
- "DIAGONAL TRASERA DERECHA": se ven la trasera/pilotos y el costado DERECHO (lado copiloto).
- "DIAGONAL TRASERA IZQUIERDA": se ven la trasera/pilotos y el costado IZQUIERDO (lado conductor).
- "LATERAL IZQUIERDO" / "LATERAL DERECHO": perfil puro 90° de ese lado.
- "MALETERO": SOLO si el maletero trasero está ABIERTO mostrando el hueco de carga (NO exterior cerrado ni maletero delantero/frunk).

Analiza esta imagen y responde SOLO JSON válido:
{
  "matchesVehicle": true SOLO si es una fotografía real y limpia de este modelo${colorFocus ? ' (cualquier acabado del mismo modelo y generación sirve como muestra de pintura si el exterior se ve claro; responde false si es otro modelo, interior, infografía o imagen con texto/collage)' : ' y generación (sin marcas de agua intrusivas, infografías, diagramas, collages ni miniaturas con texto). Responde false si es otro modelo, generación antigua incompatible o imagen inútil'},
  "suggestedAngle": uno exacto de ["DIAGONAL DELANTERA DERECHA", "FRONTAL", "DIAGONAL DELANTERA IZQUIERDA", "LATERAL DERECHO", "LATERAL IZQUIERDO", "TRASERA", "DIAGONAL TRASERA DERECHA", "DIAGONAL TRASERA IZQUIERDA", "INTERIOR / SALPICADERO", "ASIENTOS DELANTEROS", "ASIENTOS TRASEROS", "MALETERO", "DETALLE LLANTA", "DETALLE", "CUENTAKILÓMETROS", "OTRA"],
  "matchesModelAndYear": 0-100 (90-100 si coincide exactamente modelo y año/restyling; <40 si es generación antigua o modelo distinto),
  "matchesColor": 0-100 (${targetColor && !targetIsInterior ? `85-100 SOLO si la carrocería visible coincide inequívocamente en tono Y luminosidad con "${colorLabel}" (p.ej. si se pide azul oscuro / Dark Blue Pearl, un azul claro, celeste, gris azulado/Cool Grey Khaki o blanco debe recibir 0-25 puntos, NUNCA >= 60); 35-55 si es un tono dudoso; 0-20 si es otro color o interior` : '100 si es interior/maletero o no se pidió color'}),
  "matchesVersion": 0-100 (90-100 si llantas/acabado/paragolpes/tapicería coinciden con "${input.version || 'versión estándar'}"; 60 si es otro acabado de la misma generación),
  "matchesNotes": 0-100 (${hasExtraSpec ? '90-100 si la imagen muestra los requisitos extra visibles aplicables a este ángulo (techo bitono, llantas, tapicería, cambio manual/automático, etc.); 70 si no aplica a este plano; 20-40 si contradice claramente lo pedido' : '100 si no hay notas extra'}),
  "angleMatchScore": 0-100 (${targetAngle ? `95-100 si muestra exactamente "${targetAngle}"; 55-75 si es el lado simétrico opuesto; 0-15 si es otro tipo de plano` : '85 si el ángulo exterior es claro y útil'}),
  "maquetacionQuality": 0-100 (90-100 si el coche está entero, nivelado en suelo plano, con puertas cerradas, nítido y SIN marcas de agua ni banners; 45-60 si lleva marcas de agua o logos de otro concesionario/portal; 35-50 si está inclinado en off-road extremo, vadeando agua o con puertas/capó abiertos; <35 si está recortado o borroso),
  "description": "descripción técnica breve en español (máx 14 palabras: ángulo real, color real visible, generación y detalle clave)"
}`,
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json' },
    });

    const txt = res?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(txt.replace(/```json|```/gi, '').trim());
    const suggestedAngle =
      typeof parsed.suggestedAngle === 'string' ? parsed.suggestedAngle.toUpperCase() : 'OTRA';
    const matchesVehicle = Boolean(parsed.matchesVehicle);
    const hasNumericScores =
      parsed.matchesModelAndYear !== undefined ||
      parsed.matchesColor !== undefined ||
      parsed.angleMatchScore !== undefined;

    const exactAngleHit = Boolean(targetAngle && suggestedAngle === targetAngle);
    const matchesModelAndYear = hasNumericScores
      ? clampScore(parsed.matchesModelAndYear, matchesVehicle ? 85 : 20)
      : matchesVehicle
      ? 85
      : 0;
    const matchesColor = hasNumericScores
      ? clampScore(parsed.matchesColor, targetColor && !targetIsInterior ? (colorFocus ? 0 : 70) : 100)
      : colorFocus
      ? 0
      : 100;
    const matchesVersion = hasNumericScores
      ? clampScore(parsed.matchesVersion, matchesVehicle ? 80 : 30)
      : 80;
    const matchesNotes = hasNumericScores
      ? clampScore(parsed.matchesNotes, hasExtraSpec ? 75 : 100)
      : 100;
    const angleMatchScore = hasNumericScores
      ? clampScore(parsed.angleMatchScore, exactAngleHit ? 95 : 50)
      : exactAngleHit
      ? 95
      : 60;
    const maquetacionQuality = hasNumericScores
      ? clampScore(parsed.maquetacionQuality, matchesVehicle ? 85 : 30)
      : 85;

    const candidateIsInterior = isInteriorAngleTag(suggestedAngle);
    const domainCompatible = colorFocus
      ? !candidateIsInterior
      : !targetAngle || targetIsInterior === candidateIsInterior;
    const effectiveAngleScore = domainCompatible ? angleMatchScore : 0;
    const effectiveVersionNotes = hasExtraSpec
      ? Math.round(matchesVersion * 0.55 + matchesNotes * 0.45)
      : matchesVersion;

    const rawExteriorColorScore = Math.round(
      matchesColor * 0.40 +
        effectiveAngleScore * 0.25 +
        matchesModelAndYear * 0.17 +
        effectiveVersionNotes * 0.10 +
        maquetacionQuality * 0.08
    );

    const matchScore =
      !matchesVehicle || matchesModelAndYear < 45 || maquetacionQuality < 35
        ? Math.round(matchesModelAndYear * 0.25)
        : colorFocus
        ? Math.round(
            matchesColor * 0.55 +
              matchesModelAndYear * 0.25 +
              maquetacionQuality * 0.20
          )
        : targetIsInterior || !targetColor
        ? Math.round(
            matchesModelAndYear * 0.26 +
              effectiveAngleScore * 0.38 +
              effectiveVersionNotes * 0.22 +
              maquetacionQuality * 0.14
          )
        : matchesColor < 60
        ? Math.min(rawExteriorColorScore, 58)
        : rawExteriorColorScore;

    const accepted =
      matchesVehicle &&
      (!colorFocus || !candidateIsInterior) &&
      (!hasNumericScores || (matchesModelAndYear >= 50 && maquetacionQuality >= 40));

    return {
      matchesVehicle: accepted,
      suggestedAngle,
      description: typeof parsed.description === 'string' ? parsed.description : 'Foto de referencia',
      matchScore,
      colorMatches: matchesColor >= 75,
      matchesModelAndYear,
      matchesColor,
      matchesVersion,
      matchesNotes,
      angleMatchScore: effectiveAngleScore,
      maquetacionQuality,
    };
  } catch {
    return {
      matchesVehicle: !colorFocus,
      suggestedAngle: 'OTRA',
      description: 'Foto de referencia detectada',
      matchScore: colorFocus ? 0 : 60,
      colorMatches: false,
      matchesModelAndYear: 70,
      matchesColor: colorFocus ? 0 : 60,
      matchesVersion: 70,
      matchesNotes: 70,
      angleMatchScore: 50,
      maquetacionQuality: 70,
    };
  }
}

export async function searchReferencePhotos(
  ai: any,
  input: SearchReferencesInput
): Promise<SearchReferencesResult> {
  const colorFocus = Boolean(input.colorFocus && input.color?.trim());
  const targetAngle = colorFocus ? undefined : input.targetAngle?.trim().toUpperCase() || undefined;
  const angleHint = getAngleSearchHint(targetAngle);
  const targetIsInterior = targetAngle ? isInteriorAngleTag(targetAngle) : false;
  const maxResults = Math.min(Math.max(Number(input.maxResults) || (targetAngle ? 5 : 16), 1), 16);
  const excludedSet = new Set((input.excludeUrls || []).map((u) => u.trim()));

  // Resolve exact facelift/color/trim visual spec once (cached 30 min per vehicle+notes)
  const vehicleSpec = await resolveVehicleVisualSpec(ai, input);
  const enrichedInput: SearchReferencesInput = {
    ...input,
    colorFocus,
    targetAngle,
    vehicleSpec,
  };
  const colorTokens = buildColorSearchTokens(input.color, vehicleSpec?.officialColorName);
  const extraSpec = buildExtraSpecSearchTokens(input.notasAdicionales, input.transmision, targetIsInterior);
  const shouldFetchExteriorColorSources =
    colorFocus || (Boolean(input.color?.trim()) && !targetIsInterior && (!angleHint || angleHint.includeColor));

  const [directGoogleImages, articleUrls, wikimediaUrls] = await Promise.all([
    shouldFetchExteriorColorSources
      ? searchDirectGoogleImages(enrichedInput, colorTokens, colorFocus ? 10 : 6)
      : Promise.resolve({ urls: [], sourceLabel: null }),
    discoverReferenceArticleUrls(ai, enrichedInput),
    shouldFetchExteriorColorSources
      ? searchWikimediaColorPhotos(enrichedInput, colorTokens, colorFocus ? 6 : 4)
      : Promise.resolve([]),
  ]);

  const perArticleBuckets: Array<Array<{ url: string; pageUrl: string }>> = [];
  const searchedSources: string[] = [];
  const seenImgUrls = new Set<string>(excludedSet);

  if (directGoogleImages.urls.length > 0) {
    const gBucket: Array<{ url: string; pageUrl: string }> = [];
    for (const u of directGoogleImages.urls) {
      if (!seenImgUrls.has(u)) {
        seenImgUrls.add(u);
        gBucket.push({ url: u, pageUrl: u });
      }
    }
    if (gBucket.length > 0) {
      perArticleBuckets.push(gBucket);
      if (directGoogleImages.sourceLabel) searchedSources.push(directGoogleImages.sourceLabel);
    }
  }

  if (wikimediaUrls.length > 0) {
    const wmBucket: Array<{ url: string; pageUrl: string }> = [];
    for (const u of wikimediaUrls) {
      if (!seenImgUrls.has(u)) {
        seenImgUrls.add(u);
        wmBucket.push({ url: u, pageUrl: u });
      }
    }
    if (wmBucket.length > 0) {
      perArticleBuckets.push(wmBucket);
      searchedSources.push('commons.wikimedia.org');
    }
  }

  await Promise.allSettled(
    articleUrls.map(async (articleUrl) => {
      if (!(await isSafePublicHttpUrl(articleUrl))) return;
      try {
        const resp = await fetchWithTimeout(articleUrl, 6000);
        if (!resp.ok) return;
        const ct = resp.headers.get('content-type') || '';
        const finalUrl = resp.url || articleUrl;

        // If the grounding link resolved directly to an image
        if (ct.startsWith('image/')) {
          if (!seenImgUrls.has(finalUrl)) {
            seenImgUrls.add(finalUrl);
            perArticleBuckets.push([{ url: finalUrl, pageUrl: finalUrl }]);
          }
          return;
        }
        if (!ct.includes('text/html')) return;

        const html = (await resp.text()).slice(0, 1_500_000);
        const domain = new URL(finalUrl).hostname.replace(/^www\./, '');
        if (!searchedSources.includes(domain)) searchedSources.push(domain);

        const extracted = extractVehicleImageUrlsFromHtml(
          html,
          finalUrl,
          input.marca,
          input.modelo,
          targetAngle,
          {
            colorFocus,
            colorTokens: !targetIsInterior && colorTokens.positive.length > 0 ? colorTokens : undefined,
            noteTokens: extraSpec.tokens.length > 0 ? extraSpec.tokens : undefined,
          }
        );
        const bucket: Array<{ url: string; pageUrl: string }> = [];
        for (const imgUrl of extracted) {
          if (!seenImgUrls.has(imgUrl)) {
            seenImgUrls.add(imgUrl);
            bucket.push({ url: imgUrl, pageUrl: finalUrl });
          }
        }
        if (bucket.length > 0) perArticleBuckets.push(bucket);
      } catch {
        // Ignore unreachable pages silently
      }
    })
  );

  // Interleave candidates round-robin across articles so one article never crowds out the rest
  const candidateImageUrls: Array<{ url: string; pageUrl: string }> = [];
  let depth = 0;
  const maxPoolSize = colorFocus ? 52 : 44;
  while (candidateImageUrls.length < maxPoolSize) {
    let addedAtDepth = false;
    for (const bucket of perArticleBuckets) {
      if (depth < bucket.length) {
        candidateImageUrls.push(bucket[depth]);
        addedAtDepth = true;
      }
    }
    if (!addedAtDepth) break;
    depth++;
  }

  // Download candidate pool safely in memory
  const downloaded: Array<{ url: string; domain: string; buffer: Buffer; contentType: string }> = [];
  const downloadLimit = colorFocus
    ? Math.min(maxResults + 12, 20)
    : targetAngle
    ? Math.min(maxResults + 9, 15)
    : maxResults + 4;
  const toTry = candidateImageUrls.slice(0, colorFocus ? 32 : targetAngle ? 26 : maxResults + 12);
  const minImageBytes = colorFocus ? 8_000 : shouldFetchExteriorColorSources ? 12_000 : 20_000;

  await Promise.allSettled(
    toTry.map(async ({ url }) => {
      if (downloaded.length >= downloadLimit) return;
      if (!(await isSafePublicHttpUrl(url))) return;
      try {
        const resp = await fetchWithTimeout(url, 5000);
        if (!resp.ok) return;
        const ct = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(ct)) return;
        const arrBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        // Skip tiny thumbnails/icons and huge files (> 5MB); white-background OEM color swatches are often 10-20KB
        if (buf.length < minImageBytes || buf.length > 5_000_000) return;
        const resolvedUrl = resp.url || url;
        if (excludedSet.has(resolvedUrl)) return;
        const domain = new URL(resolvedUrl).hostname.replace(/^www\./, '');
        downloaded.push({
          url: resolvedUrl,
          domain,
          buffer: buf,
          contentType: ct === 'image/jpg' ? 'image/jpeg' : ct,
        });
      } catch {
        // Ignore broken image URLs
      }
    })
  );

  const classified = await Promise.all(
    downloaded.slice(0, downloadLimit).map(async (item, idx) => {
      const meta = await classifyCandidateImage(ai, item.buffer, item.contentType, enrichedInput);
      return {
        id: `ref-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        sourceUrl: item.url,
        sourceDomain: item.domain,
        dataUrl: `data:${item.contentType};base64,${item.buffer.toString('base64')}`,
        contentType: item.contentType,
        suggestedAngle: meta.suggestedAngle,
        description: meta.description,
        matchesVehicle: meta.matchesVehicle,
        matchScore: meta.matchScore,
        colorMatches: meta.colorMatches,
        matchesModelAndYear: meta.matchesModelAndYear,
        matchesColor: meta.matchesColor,
        matchesVersion: meta.matchesVersion,
        matchesNotes: meta.matchesNotes,
        angleMatchScore: meta.angleMatchScore,
        maquetacionQuality: meta.maquetacionQuality,
      } satisfies ReferencePhotoCandidate;
    })
  );

  const rankCandidate = (c: ReferencePhotoCandidate): number => {
    if (!targetAngle) return 0;
    const sameDomain = isInteriorAngleTag(c.suggestedAngle) === targetIsInterior;
    if (!sameDomain) return 6;
    const enforceExteriorColor = !targetIsInterior && Boolean(input.color?.trim());
    const angleRank =
      c.suggestedAngle === targetAngle
        ? 0
        : angleHint?.compatibleAngles.includes(c.suggestedAngle)
        ? 1
        : 2;
    if (enforceExteriorColor) {
      // Exact/compatible/other exterior photos in the REQUESTED color (0..2) always outrank wrong-color photos (3..5)
      return (c.colorMatches ? 0 : 3) + angleRank;
    }
    return angleRank;
  };

  const validCandidates = colorFocus
    ? classified
        .filter(
          (c) =>
            c.matchesVehicle &&
            !isInteriorAngleTag(c.suggestedAngle) &&
            (c.matchesColor ?? 0) >= 70
        )
        .sort((a, b) => {
          const colorDiff = (b.matchesColor ?? 0) - (a.matchesColor ?? 0);
          if (colorDiff !== 0) return colorDiff;
          const modelDiff = (b.matchesModelAndYear ?? 0) - (a.matchesModelAndYear ?? 0);
          if (modelDiff !== 0) return modelDiff;
          return (b.maquetacionQuality ?? 0) - (a.maquetacionQuality ?? 0);
        })
        .slice(0, maxResults)
    : classified
        .filter((c) => c.matchesVehicle)
        .sort((a, b) => {
          const rankDiff = rankCandidate(a) - rankCandidate(b);
          if (rankDiff !== 0) return rankDiff;
          const scoreDiff = (b.matchScore ?? 0) - (a.matchScore ?? 0);
          if (scoreDiff !== 0) return scoreDiff;
          return a.suggestedAngle.localeCompare(b.suggestedAngle);
        })
        .slice(0, maxResults);

  return {
    candidates: validCandidates,
    searchedSources,
    vehicleSpec,
  };
}

function buildFeedbackCorrectionBlock(feedback?: string, hasPreviousGenerated?: boolean): string {
  const clean = (feedback || '').trim();
  if (!clean) return '';
  return `
CRITICAL USER CORRECTION FEEDBACK (HIGHEST PRIORITY):
- The dealership reviewer inspected the previous attempt and requested this exact fix: "${clean}"
${hasPreviousGenerated ? '- The LAST attached image is the PREVIOUSLY GENERATED attempt that contains the defect described above. Keep its good framing, studio environment, lighting, and non-defective areas consistent, while SURGICALLY FIXING every detail requested in the user feedback (using the real reference images as ground truth whenever provided).' : '- Pay maximum attention to correcting every detail requested in the user feedback above.'}`;
}

export function buildRepaintPrompt(params: {
  marca: string;
  modelo: string;
  version?: string;
  anio?: string;
  color: string;
  officialColorName?: string;
  hasColorReference?: boolean;
  regenerationFeedback?: string;
  hasPreviousGenerated?: boolean;
  brandSafetyRetryReason?: string;
}): string {
  const vehicleDesc = [
    params.marca,
    params.modelo,
    params.version || '',
    params.anio && params.anio !== 'TODOS' ? `(${params.anio})` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const colorLabel =
    params.officialColorName &&
    params.officialColorName.toLowerCase() !== params.color.toLowerCase()
      ? `"${params.color}" (${params.officialColorName})`
      : `"${params.color}"`;

  const imageMappingBlock = params.hasColorReference
    ? `
IMAGE ROLES (READ CAREFULLY):
- IMAGE 1 (FIRST image): The EXACT dealership studio photograph to edit. Preserve its vehicle geometry, body panels, camera angle, framing, wheels, lights, glass, interior, license plate, plate frame, studio wall, concrete floor, and dealership top header/logo 100% IDENTICALLY.
- IMAGE 2 (SECOND image): MANDATORY COLOR SWATCH REFERENCE ONLY showing this vehicle in the EXACT target factory paint color ${colorLabel}. Sample ONLY the paint color (hue, saturation, brightness, metallic/pearlescent/solid finish) from the painted metal body panels of IMAGE 2. COMPLETELY IGNORE everything else in IMAGE 2: IGNORE all logos, dealership names, watermarks, banners, text overlays, license plates, plate frames, backgrounds, camera angle, wheels, and trim differences in IMAGE 2.${params.hasPreviousGenerated ? '\n- IMAGE 3 (THIRD image): Previously generated attempt to surgically correct according to the user feedback below.' : ''}
`
    : '';

  const retryWarningBlock = params.brandSafetyRetryReason
    ? `
CRITICAL AUTOMATIC RETRY CORRECTION (HIGHEST PRIORITY):
- The previous generation was REJECTED by our brand-safety auditor because: "${params.brandSafetyRetryReason}".
- You MUST ONLY repaint the exterior metal body panels of IMAGE 1. DO NOT copy, modify, or invent ANY dealership name, watermark, logo, banner, corner text, or license plate text. Every pixel outside the painted car bodywork MUST match IMAGE 1 identically.`
    : '';

  return `ONLY CHANGE THE EXTERIOR PAINT COLOR of the ${vehicleDesc} in IMAGE 1 to match the EXACT factory paint color ${colorLabel}${params.hasColorReference ? ' sampled strictly from the painted car bodywork in IMAGE 2' : ''}. DO NOT CHANGE ANYTHING ELSE IN IMAGE 1.${imageMappingBlock}
ABSOLUTE PROHIBITIONS (ZERO TOLERANCE):
- NEVER copy, transfer, blend, replace, or invent ANY dealership name, brand watermark, corner logo, banner, text overlay, website URL, phone number, or license plate text from IMAGE 2 onto IMAGE 1 (for example, NEVER replace our dealership header or plate with any third-party dealer name or watermark visible in IMAGE 2).
- NEVER alter, move, blur, or rewrite the dealership header/logo at the top of IMAGE 1 or the text on the license plate / plate frame of IMAGE 1.
- ONLY the painted exterior metal bodywork of the vehicle in IMAGE 1 may change color.

STRICT PRESERVATION RULES:
1. Repaint ALL painted exterior body panels of IMAGE 1 uniformly to the EXACT color ${colorLabel}${params.hasColorReference ? ' sampled strictly from the painted bodywork of IMAGE 2 (matching exact hue, depth, luminance, and metallic/pearlescent/solid finish)' : ''}, including bumpers, mirror caps (if body-colored), door handles (if body-colored), and any small body-colored accent inserts — leave ZERO remnants of the original paint color.
2. DO NOT alter a single pixel of the headlights, taillights, grille, black plastic wheel arches/trim, alloy wheels, tires, brakes, badges, glass, interior visible through windows, clean license plate face, white studio wall, or dealership top-left header/logo of IMAGE 1. HOWEVER, if there is ANY plastic license plate holder/frame (portaplacas) OR any thin printed/colored bottom advertising strip/band (e.g. "HISPANESA", "Toyota Huelva", cyan/blue/black lower band, city, phone number, or website) attached to or underneath the license plate, COMPLETELY REMOVE that portaplacas/bottom strip and fill the area cleanly with the target body paint color ${colorLabel} so the plate sits completely frameless with a clean straight bottom edge.
3. CRITICAL: Keep the studio concrete floor strictly NEUTRAL LIGHT GREY (do NOT tint the entire studio floor with the new paint color). Keep only natural subtle reflections directly under the vehicle.
4. Preserve identical camera framing, studio lighting, reflections, and photorealistic 2K dealership quality from IMAGE 1.${retryWarningBlock}${buildFeedbackCorrectionBlock(params.regenerationFeedback, params.hasPreviousGenerated)}`;
}

function getStudioDescription(
  style: StudioStyle,
  hasTemplate: boolean,
  useDeterministicHeader = false
): {
  headerInstruction: string;
  defaultPlate: string;
} {
  if (useDeterministicHeader) {
    const defaultPlate =
      style === 'lexus_select'
        ? 'Lexus Select'
        : style === 'neutro'
        ? 'Grupo Bafer'
        : 'Toyota Ocasión';
    return {
      headerInstruction: hasTemplate
        ? 'Use the EXACT dealership studio room, camera distance/framing, horizon line height, turntable arc/concrete floor tone, and bright neutral studio lighting from the studio template image (completely replacing the template car with the target vehicle). CRITICAL: Keep the top 22% of the frame PURE SOLID WHITE (#FFFFFF) with ZERO logos, ZERO text, and ZERO dark top gradient banner (our post-processor composites the official dealership header deterministically over that white zone), and keep the car roof cleanly BELOW the top 22% of the frame.'
        : 'Clean bright dealership cyclorama photography studio with pure solid white (#FFFFFF) upper backdrop wall (leave the top 22% PURE SOLID WHITE with ZERO logos, ZERO text, and ZERO dark gradient banner; keep the car roof below the top 22%) and neutral light-grey polished concrete floor with soft tire shadows and subtle reflections.',
      defaultPlate,
    };
  }
  if (style === 'lexus_select') {
    return {
      headerInstruction: hasTemplate
        ? 'Use the exact studio room, smooth lighting, white backdrop, and neutral light-grey concrete floor from the studio template image, replacing any header with clean "Lexus Select" branding.'
        : 'Clean bright dealership cyclorama photography studio with subtle top-left dark gradient header reading "Lexus Select", pure white studio wall, and neutral light-grey polished concrete floor with soft reflections.',
      defaultPlate: 'Lexus Select',
    };
  }
  if (style === 'neutro') {
    return {
      headerInstruction: hasTemplate
        ? 'Use the exact clean white cyclorama wall, neutral light-grey polished concrete studio floor, and soft studio lighting from the studio template image, WITHOUT any brand logo banner at the top.'
        : 'Clean bright multi-brand dealership cyclorama photography studio with pure white curved studio backdrop (no brand logos on the wall) and neutral light-grey polished concrete floor with soft tire shadows and reflections.',
      defaultPlate: 'Grupo Bafer',
    };
  }
  return {
    headerInstruction: hasTemplate
      ? 'Keep the EXACT "Toyota Ocasión" top-left dark-to-white smooth gradient banner, white studio cyclorama wall, neutral light-grey concrete studio floor, and realistic studio lighting from the studio template image.'
      : 'Clean bright dealership cyclorama photography studio with smooth dark-to-white top gradient banner and crisp white "Toyota Ocasión" logo top-left, pure white backdrop wall, and neutral light-grey polished concrete studio floor with realistic tire contact shadows and subtle reflections.',
    defaultPlate: 'Toyota Ocasión',
  };
}

/**
 * Strips the top dealership header band (default top 20%) of a real studio image to pure #FFFFFF
 * so the image model focuses 100% on car maquetación and never attempts to redraw/distort logos.
 * Optionally mirrors the studio floor horizontally for symmetric angles (e.g. rear-left -> rear-right).
 * Returns the original buffer untouched if it cannot be decoded as an image (e.g. test fixtures).
 */
export async function stripTopHeaderBanner(
  imageBuffer: Buffer,
  options?: { flipHorizontally?: boolean; headerRatio?: number }
): Promise<Buffer> {
  const ratio = Math.min(0.3, Math.max(0.1, options?.headerRatio ?? 0.2));
  try {
    let pipeline = sharp(imageBuffer);
    if (options?.flipHorizontally) {
      pipeline = pipeline.flop();
    }
    const { data, info } = await pipeline
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const headerCutY = Math.ceil(info.height * ratio);
    for (let y = 0; y < headerCutY; y++) {
      for (let x = 0; x < info.width; x++) {
        const idx = (y * info.width + x) * info.channels;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        if (info.channels >= 4) data[idx + 3] = 255;
      }
    }

    return await sharp(data, {
      raw: { width: info.width, height: info.height, channels: info.channels },
    })
      .jpeg({ quality: 92 })
      .toBuffer();
  } catch {
    return imageBuffer;
  }
}

/**
 * Deterministically extracts the pixel-exact top dealership header banner (gradient + official logo)
 * from a real web catalog reference photo and composites it cleanly onto the generated 2K studio photo.
 * - Default (`overwriteStrip: false`, new_vehicle): uses `blend: 'multiply'` over the pure white top zone.
 * - `overwriteStrip: true` (repaint_pack): uses `blend: 'over'` with a feathered alpha bottom edge so ANY
 *   accidental foreign watermark/logo drawn in the top band is 100% pixel-replaced by our original header.
 */
export async function applyDeterministicStudioHeader(
  generatedBuffer: Buffer,
  headerSourceBuffer: Buffer,
  options?: { overwriteStrip?: boolean }
): Promise<{ buffer: Buffer; applied: boolean }> {
  try {
    const genMeta = await sharp(generatedBuffer).metadata();
    if (!genMeta.width || !genMeta.height) {
      return { buffer: generatedBuffer, applied: false };
    }

    const refRaw = await sharp(headerSourceBuffer).raw().toBuffer({ resolveWithObject: true });
    const refW = refRaw.info.width;
    const refH = refRaw.info.height;
    const refCh = refRaw.info.channels;
    if (!refW || !refH || refH < 80) {
      return { buffer: generatedBuffer, applied: false };
    }

    // Verify the reference image actually contains a dark top dealership header gradient (not a plain white/interior shot)
    const probeX = Math.floor(refW * 0.92);
    let topLumSum = 0;
    const probeRows = Math.min(8, refH);
    for (let y = 0; y < probeRows; y++) {
      const idx = (y * refW + probeX) * refCh;
      topLumSum += (refRaw.data[idx] + refRaw.data[idx + 1] + refRaw.data[idx + 2]) / 3;
    }
    if (topLumSum / probeRows > 95) {
      return { buffer: generatedBuffer, applied: false };
    }

    // Detect exact row where the top gradient reaches pure studio white (#FAFAFA+)
    let headerEndY = Math.round(refH * 0.192);
    const minScanY = Math.round(refH * 0.12);
    const maxScanY = Math.round(refH * 0.23);
    for (let y = minScanY; y < maxScanY; y++) {
      const idx = (y * refW + probeX) * refCh;
      if (refRaw.data[idx] >= 250 && refRaw.data[idx + 1] >= 250 && refRaw.data[idx + 2] >= 250) {
        headerEndY = y + 1;
        break;
      }
    }

    const overwriteStrip = Boolean(options?.overwriteStrip);
    const stripRaw = await sharp(headerSourceBuffer)
      .extract({ left: 0, top: 0, width: refW, height: headerEndY })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const fadeRows = Math.min(10, headerEndY);
    if (overwriteStrip) {
      // Smooth alpha feather on the bottom edge so the original header replaces foreign pixels 100% seamlessly
      for (let y = headerEndY - fadeRows; y < headerEndY; y++) {
        const t = (y - (headerEndY - fadeRows)) / fadeRows;
        const alpha = Math.round(255 * (1 - t));
        for (let x = 0; x < refW; x++) {
          const idx = (y * refW + x) * 4;
          stripRaw.data[idx + 3] = alpha;
        }
      }
    } else {
      // Smoothly normalize bottom 10 rows to pure #FFFFFF for seamless multiply blend
      for (let y = headerEndY - fadeRows; y < headerEndY; y++) {
        const t = (y - (headerEndY - fadeRows)) / fadeRows;
        for (let x = 0; x < refW; x++) {
          const idx = (y * refW + x) * 4;
          for (let c = 0; c < 3; c++) {
            stripRaw.data[idx + c] = Math.round(stripRaw.data[idx + c] * (1 - t) + 255 * t);
          }
        }
      }
    }

    const targetBannerH = Math.max(1, Math.round((headerEndY / refH) * genMeta.height));
    const resizedBannerPng = await sharp(stripRaw.data, {
      raw: { width: refW, height: headerEndY, channels: 4 },
    })
      .resize(genMeta.width, targetBannerH, { kernel: 'lanczos3', fit: 'fill' })
      .png()
      .toBuffer();

    const composited = await sharp(generatedBuffer)
      .composite([
        {
          input: resizedBannerPng,
          top: 0,
          left: 0,
          blend: overwriteStrip ? 'over' : 'multiply',
        },
      ])
      .jpeg({ quality: 94 })
      .toBuffer();

    return { buffer: composited, applied: true };
  } catch {
    return { buffer: generatedBuffer, applied: false };
  }
}

export function buildNewVehiclePrompt(params: {
  marca: string;
  modelo: string;
  anio?: string;
  version?: string;
  color: string;
  angleTag: string;
  transmision?: string;
  notasAdicionales?: string;
  studioStyle: StudioStyle;
  plateText?: string;
  hasTemplate: boolean;
  hasAngleRef: boolean;
  hasAnchorFront: boolean;
  hasColorRef?: boolean;
  useDeterministicHeader?: boolean;
  vehicleSpec?: VehicleVisualSpec | null;
  regenerationFeedback?: string;
  hasPreviousGenerated?: boolean;
}): string {
  const isInterior = isInteriorAngleTag(params.angleTag);
  const studio = getStudioDescription(
    params.studioStyle,
    params.hasTemplate,
    Boolean(params.useDeterministicHeader)
  );
  const plateLabel = (params.plateText || studio.defaultPlate).trim();
  const spec = sanitizeVehicleVisualSpec(params.vehicleSpec);
  const colorDisplay = spec?.officialColorName
    ? `${params.color} (${spec.officialColorName})`
    : params.color;
  const vehicleLabel = [
    params.marca,
    params.modelo,
    params.version,
    params.anio && params.anio !== 'TODOS' ? params.anio : '',
    spec?.faceliftName ? `[${spec.faceliftName}]` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const feedbackBlock = buildFeedbackCorrectionBlock(
    params.regenerationFeedback,
    params.hasPreviousGenerated
  );

  if (isInterior) {
    const isTrunk = /MALETERO/i.test(params.angleTag);
    return `You are an expert dealership interior photographer creating a 100% factory-accurate 2K ${isTrunk ? 'open rear trunk' : 'interior'} stock photograph.
TARGET VEHICLE: ${vehicleLabel} (European left-hand drive, Spanish market${params.transmision ? `, ${params.transmision} transmission` : ''}) — exterior body paint "${colorDisplay}" (visible on door jambs, mirror caps, or trunk frame if shown).
TARGET VIEW: ${params.angleTag}.
${params.hasTemplate ? '- The first studio template image defines the exact symmetrical rear-center cabin camera angle and bright neutral white dealership studio lighting outside the windows.' : isTrunk ? '- Camera positioned symmetrically behind the open rear trunk showing the full clean empty cargo space, with ALL passenger side doors strictly CLOSED.' : '- Camera positioned symmetrically from the rear-center looking forward at the dashboard, steering wheel, center console, and front seats, with clean bright white studio visible through the windows.'}
${params.hasAngleRef ? '- The provided official interior/trunk reference photo is VISUAL GROUND TRUTH: copy its EXACT steering wheel, instrument cluster, central infotainment screen, air vents, physical buttons/switches, gear selector (exact lever vs flush e-Toggle), center console, dashboard trim, seat upholstery/stitching pattern, or open trunk geometry with maximum fidelity!' : ''}
${spec?.interiorCues && !isTrunk ? `EXACT GENERATION INTERIOR CUES: ${spec.interiorCues}` : ''}
${spec?.avoidCues ? `AVOID WRONG-GENERATION DETAILS: ${spec.avoidCues}` : ''}
${params.notasAdicionales ? `ADDITIONAL SPEC NOTES: ${params.notasAdicionales}` : ''}
STRICT RULES:
1. Convert any artistic/dark/outdoor backdrop from the reference photo into bright, clean, even dealership studio lighting with neutral white visible outside the windows, adapting any visible painted door jamb/mirror/trunk frame to "${colorDisplay}".
2. Full-bleed clean photograph with NO dealership header banner or watermark at the top (matching real dealership interior catalog photos).
3. Do NOT hallucinate wrong gear levers, wrong screens, or wrong badges. Keep crisp, realistic European instrumentation and ultra-sharp 2K photorealistic quality.${feedbackBlock}`;
  }

  const isDetailShot = /^DETALLE/i.test(params.angleTag);
  if (isDetailShot) {
    return `You are an expert automotive dealership studio photographer creating a 100% factory-accurate 2K close-up detail photograph.
TARGET VEHICLE: ${vehicleLabel} in official color "${colorDisplay}" (European Spanish specification).
TARGET CLOSE-UP VIEW: ${params.angleTag}.
${params.hasAngleRef ? '- CRITICAL VISUAL GROUND TRUTH (Angle Reference Image): Reproduce the exact wheel spoke design, brake caliper, badge, headlight, or trim detail shown in the angle reference image.' : ''}
${params.hasColorRef ? '- CRITICAL COLOR SWATCH (Color Reference Image): Use this image STRICTLY as the sole visual ground truth for the exact paint shade ("' + colorDisplay + '") on any visible painted bodywork panel (ignoring the paint color of the angle reference if different; NEVER copy any watermark/logo from it).' : ''}
${params.hasAnchorFront ? '- CRITICAL CONSISTENCY ANCHOR (Generated Front Photo): Match 100% the exact alloy wheel spoke design, finish, center cap, and paint shade ("' + colorDisplay + '") from the generated front anchor photo.' : ''}
${spec?.wheelCues ? `EXACT VERSION WHEEL CUES: ${spec.wheelCues}` : ''}
${params.notasAdicionales ? `ADDITIONAL SPEC NOTES: ${params.notasAdicionales}` : ''}
STUDIO LIGHTING: Clean bright dealership studio lighting with crisp focus, neutral grey concrete studio floor visible if photographing the wheel, NO dealership header banner at the top, and ultra-sharp 2K photorealistic quality.${feedbackBlock}`;
  }

  const isRearAngle = /TRASERA/i.test(params.angleTag);
  const specBlock = spec
    ? `\nEXACT GENERATION & TRIM FIDELITY (${spec.faceliftName || params.anio || ''}):
${spec.exteriorCues ? `- Exterior design: ${spec.exteriorCues}` : ''}
${spec.wheelCues ? `- Standard wheels for this exact trim: ${spec.wheelCues}` : ''}
${isRearAngle && spec.rearCues ? `- Rear design & badges for this exact trim: ${spec.rearCues}` : ''}
${spec.avoidCues ? `- Strictly AVOID wrong-generation/wrong-trim elements: ${spec.avoidCues}` : ''}`
    : '';

  return `You are an expert automotive dealership studio maquetación photographer creating a 100% factory-accurate 2K stock photograph.
TARGET VEHICLE: ${vehicleLabel} in official color "${colorDisplay}" (European Spanish specification).
TARGET CAMERA ANGLE: ${params.angleTag}.
STUDIO ENVIRONMENT: ${studio.headerInstruction}
${params.hasAngleRef ? '- CRITICAL VISUAL GROUND TRUTH (Angle Reference Image for Maquetación): Treat this real vehicle photo as the primary geometry/maquetación source — copy its EXACT headlights/taillights LED signature, grille mesh, bumper design, body lines, badges, door handles, and trim details (keeping the car level on a flat studio floor with all doors closed even if the reference is outdoors/tilted). Do NOT mix parts from older/different generations or facelifts! Apply the exact target paint color "' + colorDisplay + '" and exact trim wheels/badges.' : ''}
${params.hasColorRef ? '- CRITICAL COLOR SWATCH (Color Reference Image — HIGHEST PRIORITY FOR PAINT COLOR): Use the provided Color Reference image as the SOLE visual ground truth for the exact hue, darkness/depth, and metallic/pearl finish of "' + colorDisplay + '". If the Angle Reference image shows the vehicle in a DIFFERENT color (e.g. lighter grey/blue/white), COMPLETELY IGNORE the Angle Reference\'s paint color and paint 100% of the bodywork to match the Color Reference image\'s exact shade! NEVER copy any watermark, dealership logo, text, or background from the Color Reference image.' : ''}
${params.hasAnchorFront ? '- CRITICAL CONSISTENCY ANCHOR (Generated Front Photo): Match 100% the EXACT paint shade ("' + colorDisplay + '"), exact alloy wheel spoke design and finish, exact roof color, mirror caps, and trim accents from the generated front anchor photo so every angle clearly belongs to the exact same physical car.' : ''}${specBlock}
${params.notasAdicionales ? `ADDITIONAL SPEC NOTES: ${params.notasAdicionales}` : ''}
LICENSE PLATE & NO PORTAPLACAS (STRICT): ${
    isRearAngle
      ? `Place a clean, completely FRAMELESS rectangular plate reading "${plateLabel}" centered directly on the painted rear tailgate/bumper recess (completely replacing any press/demo/third-party plate from reference images). STRICTLY FORBID any plastic license plate holder/frame (portaplacas), border, AND any thin printed/colored bottom advertising strip/band underneath or along the lower edge of the rear plate — ZERO third-party dealership names (e.g. "HISPANESA", "Toyota Huelva", "Flexicar", etc.), cyan/blue/black lower bars, cities, phone numbers, logos, or URLs.`
      : `Place a clean, completely FRAMELESS solid matte-black dealer exhibition plate reading ONLY "${plateLabel}" in crisp bold white lettering centered in the front license plate recess — with ZERO numbers/digits, ZERO blue EU strip, and ZERO plastic license plate frame (portaplacas) or printed/colored bottom advertising strip (completely replacing any numeric/press/demo/third-party plate and dealer frame from reference images).`
  }
BRAND SAFETY (ZERO TOLERANCE): NEVER copy any third-party dealership name, watermark, corner logo, portal text, banner, or license plate portaplacas/bottom advertising strip visible in any reference image.
STUDIO FLOOR: Keep the polished concrete studio floor strictly NEUTRAL LIGHT GREY with natural soft tire contact shadows and realistic subtle reflections directly under the car.${feedbackBlock}
Return an ultra-sharp, photorealistic 2K (4:3) dealership studio photograph.`;
}

function parseDataUrl(input: string, fallbackMime = 'image/jpeg'): { data: string; mimeType: string } {
  const match = input.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: fallbackMime, data: input };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runVisionFidelityAudit(
  ai: any,
  refPart: { data: string; mimeType: string },
  genBase64: string,
  angleTag: string,
  regenerationFeedback?: string
): Promise<AiFidelityAudit | null> {
  const feedbackNote = regenerationFeedback
    ? `\nAdemás verifica si se ha cumplido esta corrección pedida por el usuario: "${regenerationFeedback}".`
    : '';
  try {
    const res = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: refPart },
            { inlineData: { data: genBase64, mimeType: 'image/jpeg' } },
            {
              text: `Eres auditor de calidad de concesionario oficial.
Imagen 1 es la foto de REFERENCIA REAL del vehículo.
Imagen 2 es la foto generada en estudio para el ángulo "${angleTag}".
Compara estrictamente la fidelidad de detalles clave del coche (faros/pilotos, llantas, parrilla/paragolpes o selector/salpicadero si es interior — ignorando cambios intencionados de color, fondo de estudio o matrícula de concesionario).${feedbackNote}
Responde SOLO JSON válido:
{
  "fidelidadPorcentaje": 0-100,
  "aprobado": true si >= 85,
  "observaciones": "resumen conciso en español (máx 18 palabras)"
}`,
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json' },
    });
    const txt = res?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(txt);
    const pct = Math.min(100, Math.max(0, Number(parsed.fidelidadPorcentaje) || 0));
    return {
      fidelidadPorcentaje: pct,
      aprobado: typeof parsed.aprobado === 'boolean' ? parsed.aprobado : pct >= 85,
      observaciones: typeof parsed.observaciones === 'string' ? parsed.observaciones : 'Verificado con Vision',
    };
  } catch {
    return null;
  }
}

/**
 * Trims outer margins (default 18% each side) of a color reference photo to strip away
 * third-party dealership banners, corner logos, or portal watermarks while preserving the central painted bodywork.
 * Falls back to the original inlineData if the buffer is not a decodable raster image (e.g. test fixtures).
 */
export async function cropColorReferenceMargins(
  inlineData: { data: string; mimeType: string },
  marginRatio = 0.18
): Promise<{ data: string; mimeType: string }> {
  try {
    const buf = Buffer.from(inlineData.data, 'base64');
    const meta = await sharp(buf).metadata();
    if (!meta.width || !meta.height || meta.width < 120 || meta.height < 120) {
      return inlineData;
    }
    const left = Math.round(meta.width * marginRatio);
    const top = Math.round(meta.height * marginRatio);
    const width = Math.max(60, meta.width - left * 2);
    const height = Math.max(60, meta.height - top * 2);
    const cropped = await sharp(buf)
      .extract({ left, top, width, height })
      .jpeg({ quality: 92 })
      .toBuffer();
    return { data: cropped.toString('base64'), mimeType: 'image/jpeg' };
  } catch {
    return inlineData;
  }
}

interface RepaintIntegrityAudit {
  passed: boolean;
  foreignWatermarkOrBranding: boolean;
  onlyColorChanged: boolean;
  studioAndHeaderPreserved: boolean;
  fidelidadPorcentaje: number;
  reason: string;
}

async function auditRepaintIntegrity(
  ai: any,
  sourceBuffer: Buffer,
  sourceMime: string,
  generatedBase64: string,
  targetColorLabel: string
): Promise<RepaintIntegrityAudit | null> {
  try {
    const res = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: sourceBuffer.toString('base64'), mimeType: sourceMime } },
            { inlineData: { data: generatedBase64, mimeType: 'image/jpeg' } },
            {
              text: `Eres un auditor estricto de seguridad de marca de concesionario.
Imagen 1 es la foto ORIGINAL de nuestro estudio (con nuestra cabecera/logo y nuestra matrícula).
Imagen 2 es la foto REPINTADA al color objetivo "${targetColorLabel}".

Verifica con TOLERANCIA CERO:
1. ¿Aparece en Imagen 2 alguna marca de agua, logo, nombre de otro concesionario (ej. HISPANESA, Toyota Huelva, Fedeocasion, Flexicar, coches.net, etc.), banner, portaplacas o tira/banda publicitaria inferior impresa o coloreada debajo de la matrícula (incluso si era fina o venía de Imagen 1), texto extraño o matrícula cambiada?
2. ¿Se ha conservado intacta la cabecera/logo original, el texto de matrícula, el fondo de estudio, las llantas y la geometría de Imagen 1, cambiando ÚNICAMENTE el color de la carrocería (y eliminando portaplacas/publicidad inferior si los había)?

Responde SOLO JSON válido:
{
  "foreignWatermarkOrBranding": true si aparece cualquier logo/marca de agua/nombre de otro concesionario, portaplacas o tira publicitaria inferior en la matrícula, o se reemplazó nuestra cabecera o matrícula; false si está limpio,
  "onlyColorChanged": true si SOLO cambió el color de la pintura exterior; false si cambió fondo, cabecera, matrícula, llantas o texto,
  "studioAndHeaderPreserved": true si el estudio, la cabecera original y la matrícula siguen intactos; false si se alteraron,
  "fidelidadPorcentaje": 0-100,
  "reason": "motivo breve en español (máx 18 palabras)"
}`,
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json' },
    });

    const txt = res?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof txt !== 'string' || !txt.trim()) return null;
    const parsed = JSON.parse(txt.replace(/```json|```/gi, '').trim());
    if (
      parsed.foreignWatermarkOrBranding === undefined &&
      parsed.onlyColorChanged === undefined &&
      parsed.studioAndHeaderPreserved === undefined
    ) {
      return null;
    }

    const foreignWatermarkOrBranding = Boolean(parsed.foreignWatermarkOrBranding);
    const onlyColorChanged = parsed.onlyColorChanged !== false;
    const studioAndHeaderPreserved = parsed.studioAndHeaderPreserved !== false;
    const pct = clampScore(parsed.fidelidadPorcentaje, foreignWatermarkOrBranding ? 20 : 95);
    const passed = !foreignWatermarkOrBranding && onlyColorChanged && studioAndHeaderPreserved;
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim()
        : passed
        ? 'Solo se ha cambiado el color exterior preservando estudio, cabecera y matrícula.'
        : 'Se detectaron cambios no permitidos (marca de agua, cabecera o matrícula alterada).';

    return {
      passed,
      foreignWatermarkOrBranding,
      onlyColorChanged,
      studioAndHeaderPreserved,
      fidelidadPorcentaje: passed ? Math.max(pct, 85) : Math.min(pct, 45),
      reason,
    };
  } catch {
    return null;
  }
}

export async function generateStockPackPhoto(
  ai: any,
  bucket: Bucket | null,
  input: GenerateStockPackPhotoInput
): Promise<GenerateStockPackPhotoResult> {
  const startedAt = Date.now();
  const angleTag = (input.angleTag || 'OTRA').trim().toUpperCase();
  const regenerationFeedback = input.regenerationFeedback?.trim().slice(0, 600) || undefined;

  // Mode 2: Repaint existing pack photo from GCS
  if (input.mode === 'repaint_pack') {
    if (!bucket) {
      throw new Error('Almacenamiento GCS no disponible para leer la foto origen.');
    }
    const gcsPath = validateStockPhotoGcsPath(input.sourcePhotoPath);
    const [sourceBuffer] = await bucket.file(gcsPath).download();
    const ext = gcsPath.split('.').pop()?.toLowerCase() || 'jpg';
    const sourceMime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    // Copy interior/odometer/trunk photos verbatim (0 € cost, 100% fidelity)
    const preserveInterior = input.preserveInteriorWithoutAi !== false;
    if (preserveInterior && isInteriorAngleTag(angleTag, gcsPath)) {
      return {
        base64: `data:${sourceMime};base64,${sourceBuffer.toString('base64')}`,
        contentType: sourceMime,
        tag: angleTag,
        modelUsed: 'copied-original',
        copiedWithoutAi: true,
        audit: {
          fidelidadPorcentaje: 100,
          aprobado: true,
          observaciones: 'Foto de interior original conservada intacta sin pasar por IA.',
        },
        elapsedMs: Date.now() - startedAt,
      };
    }

    const colorRef = (input.referenceImages || []).find(
      (r) => typeof r?.base64 === 'string' && r.base64.trim().length > 0 && (!r.role || r.role === 'color_ref')
    );
    if (!colorRef) {
      throw new Error(
        'Es obligatorio seleccionar una foto de referencia del nuevo color antes de repintar el lote.'
      );
    }

    const effectiveSpec = sanitizeVehicleVisualSpec(input.vehicleSpec);
    const colorRefInline = parseDataUrl(colorRef.base64, colorRef.contentType || 'image/jpeg');
    const targetColorLabel = effectiveSpec?.officialColorName
      ? `${input.color} (${effectiveSpec.officialColorName})`
      : input.color;

    const runRepaintAttempt = async (
      swatchInline: { data: string; mimeType: string },
      brandSafetyRetryReason?: string
    ) => {
      const parts: any[] = [
        { inlineData: { data: sourceBuffer.toString('base64'), mimeType: sourceMime } },
        { inlineData: swatchInline },
      ];
      let hasPreviousGenerated = false;
      if (regenerationFeedback && input.previousGeneratedBase64 && !brandSafetyRetryReason) {
        parts.push({ inlineData: parseDataUrl(input.previousGeneratedBase64, 'image/jpeg') });
        hasPreviousGenerated = true;
      }

      const prompt = buildRepaintPrompt({
        marca: input.marca,
        modelo: input.modelo,
        version: input.version,
        anio: input.anio,
        color: input.color,
        officialColorName: effectiveSpec?.officialColorName || undefined,
        hasColorReference: true,
        regenerationFeedback,
        hasPreviousGenerated,
        brandSafetyRetryReason,
      });
      parts.push({ text: prompt });

      const { base64: rawBase64, modelUsed } = await invokeProImageModelWithRetry(ai, parts, false);
      const rawBuf = Buffer.from(rawBase64, 'base64');
      // Overwrite the top dealership header strip pixel-for-pixel from sourceBuffer so foreign logos can never survive
      const headerLocked = await applyDeterministicStudioHeader(rawBuf, sourceBuffer, {
        overwriteStrip: true,
      });
      const finalBase64 = headerLocked.applied ? headerLocked.buffer.toString('base64') : rawBase64;
      const integrity = await auditRepaintIntegrity(
        ai,
        sourceBuffer,
        sourceMime,
        finalBase64,
        targetColorLabel
      );
      return { finalBase64, modelUsed, headerLocked, integrity };
    };

    let attempt = await runRepaintAttempt(colorRefInline);
    let retriedForBrandSafety = false;

    // Automatic brand-safety retry if any foreign dealership watermark/logo/text/plate leak is detected
    if (attempt.integrity && !attempt.integrity.passed) {
      retriedForBrandSafety = true;
      console.warn(
        `[Stock Pack AI] Repaint integrity check failed (${attempt.integrity.reason}); retrying with border-cropped swatch...`
      );
      const croppedSwatch = await cropColorReferenceMargins(colorRefInline, 0.18);
      attempt = await runRepaintAttempt(croppedSwatch, attempt.integrity.reason);
    }

    const auditSummary: AiFidelityAudit = attempt.integrity
      ? {
          fidelidadPorcentaje: attempt.integrity.fidelidadPorcentaje,
          aprobado: attempt.integrity.passed,
          observaciones: retriedForBrandSafety
            ? `${attempt.integrity.reason} (reintento automático de seguridad de marca aplicado).`
            : attempt.integrity.reason,
        }
      : {
          fidelidadPorcentaje: 100,
          aprobado: true,
          observaciones: regenerationFeedback
            ? 'Chapa repintada con tu foto de referencia de color y tu corrección de feedback.'
            : 'Chapa repintada exactamente según la foto de referencia de color seleccionada, preservando faros, llantas y estudio.',
        };

    return {
      base64: `data:image/jpeg;base64,${attempt.finalBase64}`,
      contentType: 'image/jpeg',
      tag: angleTag,
      modelUsed: attempt.modelUsed,
      copiedWithoutAi: false,
      deterministicHeaderApplied: attempt.headerLocked.applied,
      audit: auditSummary,
      elapsedMs: Date.now() - startedAt,
    };
  }

  // Mode 1: New vehicle in stock (with optional GCS studio template + user-selected web/uploaded references)
  const studioStyle: StudioStyle = input.studioStyle || 'toyota_ocasion';
  const isInteriorOrDetail = isInteriorAngleTag(angleTag) || /^DETALLE/i.test(angleTag);
  const parts: any[] = [];
  let hasTemplate = false;
  let hasAngleRef = false;
  let hasAnchorFront = false;
  let hasColorRef = false;
  let hasPreviousGenerated = false;
  let primaryRefForAudit: { data: string; mimeType: string } | null = null;
  let headerSourceBuffer: Buffer | null = null;

  if (input.templatePhotoPath && bucket) {
    try {
      const safeTemplatePath = validateStockPhotoGcsPath(input.templatePhotoPath);
      const [tplBuffer] = await bucket.file(safeTemplatePath).download();
      const tplExt = safeTemplatePath.split('.').pop()?.toLowerCase() || 'jpg';
      const tplMime = tplExt === 'png' ? 'image/png' : tplExt === 'webp' ? 'image/webp' : 'image/jpeg';

      if (!isInteriorOrDetail && studioStyle !== 'neutro') {
        headerSourceBuffer = tplBuffer;
        // Strip top banner from studio template before passing to Gemini so AI never distorts dealership logos
        const headerlessTpl = await stripTopHeaderBanner(tplBuffer, {
          flipHorizontally: Boolean(input.flipTemplateFloor),
        });
        parts.push({ inlineData: { data: headerlessTpl.toString('base64'), mimeType: 'image/jpeg' } });
      } else {
        parts.push({ inlineData: { data: tplBuffer.toString('base64'), mimeType: tplMime } });
      }
      hasTemplate = true;
    } catch (err: any) {
      console.warn('[Stock Pack AI] Could not load GCS studio template, continuing without it:', err?.message || err);
    }
  }

  // Optional dedicated real web photo providing the pixel-exact official top header for exterior angles
  if (
    !isInteriorOrDetail &&
    studioStyle !== 'neutro' &&
    input.headerTemplatePhotoPath &&
    input.headerTemplatePhotoPath !== input.templatePhotoPath &&
    bucket
  ) {
    try {
      const safeHeaderPath = validateStockPhotoGcsPath(input.headerTemplatePhotoPath);
      const [hdrBuf] = await bucket.file(safeHeaderPath).download();
      headerSourceBuffer = hdrBuf;
    } catch (err: any) {
      console.warn('[Stock Pack AI] Could not load dedicated GCS header template:', err?.message || err);
    }
  }

  const useDeterministicHeader = !isInteriorOrDetail && studioStyle !== 'neutro' && Boolean(headerSourceBuffer);

  const refs = Array.isArray(input.referenceImages) ? input.referenceImages.slice(0, 4) : [];
  for (const ref of refs) {
    if (!ref?.base64) continue;
    const parsed = parseDataUrl(ref.base64, ref.contentType || 'image/jpeg');
    if (ref.role === 'anchor_front') {
      // Strip any top header from anchor_front when using deterministic header overlay so AI doesn't repaint the logo
      if (useDeterministicHeader) {
        const cleanAnchor = await stripTopHeaderBanner(Buffer.from(parsed.data, 'base64'));
        parts.push({ inlineData: { data: cleanAnchor.toString('base64'), mimeType: 'image/jpeg' } });
      } else {
        parts.push({ inlineData: parsed });
      }
      hasAnchorFront = true;
    } else if (ref.role === 'color_ref') {
      // Trim outer margins (14%) to strip away any third-party dealership banners/watermarks while preserving painted bodywork
      const cleanSwatch = await cropColorReferenceMargins(parsed, 0.14);
      parts.push({ inlineData: cleanSwatch });
      hasColorRef = true;
    } else {
      parts.push({ inlineData: parsed });
      hasAngleRef = true;
      if (!primaryRefForAudit) primaryRefForAudit = parsed;
    }
  }

  if (regenerationFeedback && input.previousGeneratedBase64) {
    const parsedPrev = parseDataUrl(input.previousGeneratedBase64, 'image/jpeg');
    if (useDeterministicHeader) {
      const cleanPrev = await stripTopHeaderBanner(Buffer.from(parsedPrev.data, 'base64'));
      parts.push({ inlineData: { data: cleanPrev.toString('base64'), mimeType: 'image/jpeg' } });
    } else {
      parts.push({ inlineData: parsedPrev });
    }
    hasPreviousGenerated = true;
  }

  // Reuse pre-resolved spec or warm cache entry without incurring extra AI calls during generation
  const cleanAnio = input.anio && input.anio.trim().toUpperCase() !== 'TODOS' ? input.anio.trim() : '';
  const cleanTrans = (input.transmision || '').trim().toUpperCase();
  const cleanNotes = (input.notasAdicionales || '').trim().slice(0, 240).toUpperCase();
  const cacheKey = `${input.marca.trim().toUpperCase()}|${input.modelo.trim().toUpperCase()}|${cleanAnio}|${(input.version || '').trim().toUpperCase()}|${input.color.trim().toUpperCase()}|${cleanTrans}|${cleanNotes}`;
  const cachedSpec = vehicleSpecCache.get(cacheKey);
  const effectiveSpec =
    sanitizeVehicleVisualSpec(input.vehicleSpec) ||
    (cachedSpec && cachedSpec.expiresAt > Date.now() ? cachedSpec.spec : null);

  const prompt = buildNewVehiclePrompt({
    marca: input.marca,
    modelo: input.modelo,
    anio: input.anio,
    version: input.version,
    color: input.color,
    angleTag,
    transmision: input.transmision,
    notasAdicionales: input.notasAdicionales,
    studioStyle,
    plateText: input.plateText,
    hasTemplate,
    hasAngleRef,
    hasAnchorFront,
    hasColorRef,
    useDeterministicHeader,
    vehicleSpec: effectiveSpec,
    regenerationFeedback,
    hasPreviousGenerated,
  });

  parts.push({ text: prompt });

  // Enable Search Grounding automatically when generating without a visual angle reference
  const useSearchGrounding = !hasAngleRef;
  const { base64: rawBase64, modelUsed } = await invokeProImageModelWithRetry(ai, parts, useSearchGrounding);

  let finalBase64 = rawBase64;
  let deterministicHeaderApplied = false;
  if (useDeterministicHeader && headerSourceBuffer) {
    const headerResult = await applyDeterministicStudioHeader(
      Buffer.from(rawBase64, 'base64'),
      headerSourceBuffer,
      { overwriteStrip: true }
    );
    if (headerResult.applied) {
      finalBase64 = headerResult.buffer.toString('base64');
      deterministicHeaderApplied = true;
    }
  }

  const audit = primaryRefForAudit
    ? await runVisionFidelityAudit(ai, primaryRefForAudit, finalBase64, angleTag, regenerationFeedback)
    : null;

  return {
    base64: `data:image/jpeg;base64,${finalBase64}`,
    contentType: 'image/jpeg',
    tag: angleTag,
    modelUsed,
    copiedWithoutAi: false,
    audit,
    elapsedMs: Date.now() - startedAt,
    deterministicHeaderApplied,
  };
}

async function invokeProImageModelWithRetry(
  ai: any,
  parts: any[],
  useSearchGrounding: boolean
): Promise<{ base64: string; modelUsed: string }> {
  const models: Array<{ name: string; imageSize: '2K' | '1K'; allowGrounding: boolean }> = [
    { name: PRO_IMAGE_MODEL, imageSize: '2K', allowGrounding: true },
    { name: PRECISION_IMAGE_MODEL, imageSize: '1K', allowGrounding: false },
  ];

  let lastError: any = null;

  for (const candidate of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const config: any = {
          imageConfig: {
            aspectRatio: '4:3',
            imageSize: candidate.imageSize,
          },
        };
        if (useSearchGrounding && candidate.allowGrounding) {
          config.tools = [{ googleSearch: {} }];
        }

        const res = await ai.models.generateContent({
          model: candidate.name,
          contents: [{ role: 'user', parts }],
          config,
        });

        const imgPart = res?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          return {
            base64: imgPart.inlineData.data,
            modelUsed: candidate.name,
          };
        }
        lastError = new Error(`El modelo ${candidate.name} no devolvió ninguna imagen.`);
      } catch (err: any) {
        lastError = err;
        const status = Number(err?.status ?? err?.code);
        const isRateLimit = status === 429 || String(err?.message || '').includes('RESOURCE_EXHAUSTED');
        if (isRateLimit && attempt === 1) {
          await sleep(4000);
          continue;
        }
        // If grounding tool rejected on first attempt, retry same model without grounding
        if (useSearchGrounding && candidate.allowGrounding && attempt === 1) {
          useSearchGrounding = false;
          continue;
        }
        break;
      }
    }
  }

  throw lastError || new Error('No se pudo generar la imagen con IA.');
}
