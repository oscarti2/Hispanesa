import type express from 'express';
import { calcularPrecioFinanciado, precioFinanciadoALD, pvpVentaDe } from '../../lib/precios.js';
import { ordenarFotos, fotosExposicionDeVehiculo } from '../../lib/ordenFotos.js';
import { mencionaAyvens } from '../../lib/ayvens.js';
import { esCocheAyvens } from '../../utils/vehicleFilters.js';
import { garantiaParaFeed, normalizarConfigGarantia } from '../../lib/garantia.js';
import { ofertasActivas, COLECCION_RENTING, type AlmacenRenting } from '../rentingOfertasService.js';
import { xmlRegistroRenting } from '../../lib/rentingFeed.js';
import { normalizarTextosVehiculo } from '../../lib/textoVehiculo.js';

export interface XmlExportRoutesDeps {
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  almacenRenting: AlmacenRenting;
}

// Helper to parse diverse date inputs into standard YYYY-MM-DD and 4-digit YYYY
export function normalizeDateAndYear(rawDate: any, fallbackYear?: any): { formattedDate: string; year: string } {
  if (!rawDate && !fallbackYear) {
    return { formattedDate: '', year: '' };
  }

  let yearStr = '';
  let formattedDate = '';

  if (rawDate) {
    if (typeof rawDate === 'string') {
      const trimmed = rawDate.trim();
      // Handle standard ISO / YYYY-MM-DD (e.g. 2024-09-18 or 2024/09/18)
      const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
      if (isoMatch) {
        const y = isoMatch[1];
        const m = isoMatch[2].padStart(2, '0');
        const d = isoMatch[3].padStart(2, '0');
        formattedDate = `${y}-${m}-${d}`;
        yearStr = y;
      } else {
        // Handle Spanish format DD/MM/YYYY or DD-MM-YYYY
        const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
        if (dmyMatch) {
          const d = dmyMatch[1].padStart(2, '0');
          const m = dmyMatch[2].padStart(2, '0');
          const y = dmyMatch[3];
          formattedDate = `${y}-${m}-${d}`;
          yearStr = y;
        } else {
          // Handle MM/YYYY or MM-YYYY format
          const myMatch = trimmed.match(/^(\d{1,2})[-/.](\d{4})/);
          if (myMatch) {
            const m = myMatch[1].padStart(2, '0');
            const y = myMatch[2];
            formattedDate = `${y}-${m}-01`;
            yearStr = y;
          } else {
            // Try standard Date parsing (e.g. "Wed Sep 18 2024 00:00:00 GMT+0000" or ISO timestamps)
            const parsed = new Date(trimmed);
            if (!isNaN(parsed.getTime())) {
              const y = parsed.getFullYear().toString();
              const m = (parsed.getMonth() + 1).toString().padStart(2, '0');
              const d = parsed.getDate().toString().padStart(2, '0');
              formattedDate = `${y}-${m}-${d}`;
              yearStr = y;
            } else {
              // Check if string contains any 4 digit year between 1900 and 2099
              const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
              if (yearMatch) {
                yearStr = yearMatch[1];
              }
            }
          }
        }
      }
    } else if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
      const y = rawDate.getFullYear().toString();
      const m = (rawDate.getMonth() + 1).toString().padStart(2, '0');
      const d = rawDate.getDate().toString().padStart(2, '0');
      formattedDate = `${y}-${m}-${d}`;
      yearStr = y;
    } else if (typeof rawDate === 'number') {
      // Could be Excel serial date
      if (rawDate > 10000 && rawDate < 60000) {
        const utcDays = Math.floor(rawDate - 25569);
        const utcValue = utcDays * 86400;
        const dateInfo = new Date(utcValue * 1000);
        if (!isNaN(dateInfo.getTime())) {
          const y = dateInfo.getFullYear().toString();
          const m = (dateInfo.getMonth() + 1).toString().padStart(2, '0');
          const d = dateInfo.getDate().toString().padStart(2, '0');
          formattedDate = `${y}-${m}-${d}`;
          yearStr = y;
        }
      } else if (rawDate >= 1900 && rawDate <= 2100) {
        yearStr = String(rawDate);
      }
    }
  }

  // Check fallbackYear if yearStr is not found
  if (!yearStr && fallbackYear) {
    const fbTrimmed = String(fallbackYear).trim();
    const fbMatch = fbTrimmed.match(/\b(19\d{2}|20\d{2})\b/);
    if (fbMatch) {
      yearStr = fbMatch[1];
    }
  }

  // Ensure year is strictly 4 digits (e.g. 2024), never text or day names like "Wed"
  if (yearStr) {
    const yCleanMatch = yearStr.match(/\b(19\d{2}|20\d{2})\b/);
    yearStr = yCleanMatch ? yCleanMatch[1] : '';
  }

  if (!yearStr && formattedDate && /^\d{4}-\d{2}-\d{2}$/.test(formattedDate)) {
    yearStr = formattedDate.substring(0, 4);
  }

  // Ensure formattedDate is strictly YYYY-MM-DD
  if (formattedDate && !/^\d{4}-\d{2}-\d{2}$/.test(formattedDate)) {
    const parsed = new Date(formattedDate);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear().toString();
      const m = (parsed.getMonth() + 1).toString().padStart(2, '0');
      const d = parsed.getDate().toString().padStart(2, '0');
      formattedDate = `${y}-${m}-${d}`;
    } else {
      formattedDate = yearStr ? `${yearStr}-01-01` : '';
    }
  }

  return { formattedDate, year: yearStr };
}

export function registerXmlExportRoutes(app: express.Express, deps: XmlExportRoutesDeps): void {
  const { safeGetDoc, safeGetDocs, almacenRenting } = deps;

// Helper to map renting status to integrators expected values: 'Vendido', 'Reservado', 'En venta', 'Pendiente'
function mapRentingStatus(rawStatus: any): 'Vendido' | 'Reservado' | 'En venta' | 'Pendiente' {
  if (!rawStatus) return 'En venta';
  const s = String(rawStatus).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  
  if (s === 'vendido' || s === 'sold') {
    return 'Vendido';
  }
  if (s === 'reservado' || s === 'reserved') {
    return 'Reservado';
  }
  if (s === 'pendiente' || s === 'pending') {
    return 'Pendiente';
  }
  // All other states including 'disponible', 'en preparacion', 'en stock', 'tasado', 'comprado'
  return 'En venta';
}

// Helper to map inventory vehicle status to standard portal values: 'Vendido', 'Reservado', 'En venta', 'Pendiente'
function mapInventoryStatus(rawStatus: any, estadoVenta?: any): 'Vendido' | 'Reservado' | 'En venta' | 'Pendiente' {
  const ev = String(estadoVenta || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const s = String(rawStatus || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  
  if (ev === 'vendido' || s === 'vendido' || s === 'sold') return 'Vendido';
  if (ev === 'reservado' || s === 'reservado' || s === 'reserved') return 'Reservado';
  if (ev === 'pendiente' || s === 'pendiente' || s === 'pendiente_tasar' || s === 'pending') return 'Pendiente';
  if (ev === 'visible' || ev === 'en venta' || ev === 'en_venta' || s === 'comprado' || s === 'disponible' || s === 'en venta' || s === 'en_venta') return 'En venta';
  return 'En venta';
}

function isVehiclePortalVisible(data: any): boolean {
  if (!data) return false;
  const status = String(data.status || '').trim().toLowerCase();
  const estadoVenta = String(data.estado_venta || '').trim().toLowerCase();
  if (status === 'vendido' || estadoVenta === 'vendido' || data.vendido === true) {
    return false;
  }
  const portalStatus = String(data.portal_status || data.estado_portales || (data.publish_in_portals ? 'Visible' : '') || '').trim().toLowerCase();
  return portalStatus === 'visible';
}

function normalizeFeedConcesionario(name: string | null | undefined): string {
  if (!name || typeof name !== 'string') return '';
  const clean = name.replace(/_/g, ' ').trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  const normalized = clean
    .split(' ')
    .map(word => {
      const lower = word.toLowerCase();
      if (lower === 'ald') return 'ALD';
      if (lower === 'sl' || lower === 's.l.' || lower === 's.l') return 'S.L.';
      if (lower === 'sa' || lower === 's.a.' || lower === 's.a') return 'S.A.';
      if (lower === 'bmw') return 'BMW';
      if (lower === 'm300') return 'M300';
      if (lower === 'c-hr' || lower === 'chr') return 'C-HR';
      if (lower === 'de' || lower === 'del' || lower === 'la' || lower === 'las' || lower === 'los' || lower === 'en' || lower === 'y') {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');

  if (normalized.toLowerCase() === 'toyota aranda de duero') return 'Toyota Aranda';
  return normalized;
}

function isCampaName(val: string | null | undefined): boolean {
  if (!val || typeof val !== 'string') return false;
  const clean = val.trim().toLowerCase();
  return clean.startsWith('campa') || clean.includes('campa ') || clean.includes('campa_');
}

function resolveFeedConcesionario(data: any): string {
  if (!data) return '';

  // 1. Direct concesionario (if not a campa)
  if (data.concesionario && typeof data.concesionario === 'string' && data.concesionario.trim() && !isCampaName(data.concesionario)) {
    return normalizeFeedConcesionario(data.concesionario);
  }

  // 2. car_features (concesionario / store)
  if (data.car_features?.concesionario && typeof data.car_features.concesionario === 'string' && !isCampaName(data.car_features.concesionario)) {
    return normalizeFeedConcesionario(data.car_features.concesionario);
  }
  if (data.car_features?.store && typeof data.car_features.store === 'string' && !isCampaName(data.car_features.store)) {
    return normalizeFeedConcesionario(data.car_features.store);
  }

  // 3. Location if not a campa
  if (data.location && typeof data.location === 'string' && !isCampaName(data.location)) {
    const locPart = data.location.split('-')[0].trim();
    if (locPart && !isCampaName(locPart)) {
      return normalizeFeedConcesionario(locPart);
    }
  }

  // 4. Ubicacion if not a campa
  if (data.ubicacion && typeof data.ubicacion === 'string' && !isCampaName(data.ubicacion)) {
    return normalizeFeedConcesionario(data.ubicacion);
  }

  // 5. Delegacion
  if (data.delegacion && typeof data.delegacion === 'string' && !isCampaName(data.delegacion)) {
    return normalizeFeedConcesionario(data.delegacion);
  }

  // 6. Observations match
  const obs = data.valuation_data?.observations || data.observations || '';
  if (typeof obs === 'string') {
    const match = obs.match(/Concesionario:\s*([^|\n]+)/i);
    if (match && match[1] && match[1].trim() && !isCampaName(match[1])) {
      return normalizeFeedConcesionario(match[1]);
    }
  }

  // 7. Fallback when concessionaire was saved as a Campa (e.g. CAMPA BURGOS)
  const campaCandidate = (data.concesionario && isCampaName(data.concesionario) ? data.concesionario : '') ||
    (data.ubicacion && isCampaName(data.ubicacion) ? data.ubicacion : '') ||
    (data.location && isCampaName(data.location) ? data.location : '') ||
    (data.coche_asignado_a && isCampaName(data.coche_asignado_a) ? data.coche_asignado_a : '');

  if (campaCandidate) {
    const brand = (data.car_features?.brand || data.brand || data.brand_model?.split(' ')[0] || '').toLowerCase();
    const soc = (data.sociedad || '').toLowerCase();
    const candLower = campaCandidate.toLowerCase();

    if (soc.includes('hispanesa')) {
      return 'Bafer Hispanesa';
    }
    if (candLower.includes('burgos')) {
      if (brand.includes('lexus')) return 'Lexus Burgos';
      return 'Toyota Burgos';
    }
    if (candLower.includes('linares')) {
      if (brand.includes('lexus')) return 'Lexus Burgos';
      return 'Toyota Burgos';
    }
    if (candLower.includes('leon') || candLower.includes('león')) {
      return 'Lexus Leon';
    }
    if (candLower.includes('valladolid')) {
      return 'Lexus Valladolid';
    }
    if (candLower.includes('miranda')) {
      return 'Toyota Miranda';
    }
    if (candLower.includes('aranda')) {
      return 'Toyota Aranda';
    }
  }

  // 8. ALD / Ayvens detection
  if (data.car_type === 'ALD' || data.username === 'Sistema ALD' || data.user_name === 'Sistema ALD') {
    return 'Ayvens';
  }

  return '';
}


function resolveFeedUbicacion(data: any): string {
  if (!data) return '';
  if (data.ubicacion && typeof data.ubicacion === 'string' && data.ubicacion.trim()) {
    return data.ubicacion.trim();
  }
  if (data.location && typeof data.location === 'string' && data.location.trim()) {
    return data.location.trim();
  }
  // If concesionario was actually a campa (e.g. CAMPA BURGOS), return it as ubicacion
  if (data.concesionario && isCampaName(data.concesionario)) {
    return normalizeFeedConcesionario(data.concesionario);
  }
  if (data.coche_asignado_a && isCampaName(data.coche_asignado_a)) {
    return normalizeFeedConcesionario(data.coche_asignado_a);
  }
  return '';
}

// Las fotos subidas desde la app se guardan con URL relativa (/api/gemini/view-image?path=... o /assets/uploads/...).
// Los portales necesitan URLs absolutas, así que se completan con el dominio público de la app.
const FEED_PUBLIC_BASE_URL = (process.env.PUBLIC_APP_URL || 'https://apraivia.grupobafer.com').replace(/\/+$/, '');

function extractFeedPhotoUrls(rawPhotos: any): string[] {
  const photoUrls: string[] = [];
  if (!Array.isArray(rawPhotos)) return photoUrls;
  // Mismo orden que en la ficha, empezando por Diagonal Delantera Izquierda
  ordenarFotos(rawPhotos).forEach((p: any) => {
    const url = typeof p === 'string' ? p : (p && typeof p === 'object' && typeof p.url === 'string' ? p.url : '');
    if (url.startsWith('http')) {
      photoUrls.push(url);
    } else if (url.startsWith('/') && !url.startsWith('//')) {
      photoUrls.push(`${FEED_PUBLIC_BASE_URL}${url}`);
    }
  });
  return photoUrls;
}

// --- XML Inventory Export Feed ---
// Configuración de garantía vigente (Configuración > Garantía): los feeds publican la misma garantía que ve el usuario
async function warrantyConfigVigente() {
  try {
    const snap = await safeGetDoc('settings', 'warranty_config');
    return normalizarConfigGarantia(snap.exists ? snap.data() : undefined);
  } catch {
    return normalizarConfigGarantia();
  }
}

async function getExportVehiclesSnapshot() {
  const vehiclesSnap = await safeGetDocs("vehicles").catch(() => ({ docs: [] as any[] }));
  if (vehiclesSnap.docs.length > 0) return vehiclesSnap;
  return safeGetDocs("appraisals");
}

async function generateInventoryXmlFeed(options?: { onlyVisible?: boolean }) {
  const snapshot = await getExportVehiclesSnapshot();
  const warrantyConfig = await warrantyConfigVigente();
  
  function escapeXml(str: any) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function cdata(str: any) {
    if (str === null || str === undefined) return '';
    const cleanStr = String(str).replace(/\]\]>/g, ']]&gt;');
    return `<![CDATA[${cleanStr}]]>`;
  }

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<vehicles>\n';

  snapshot.docs.forEach(doc => {
    const data = normalizarTextosVehiculo(doc.data() || {});
    if (data.purchase_option === 'compra_venta' || data.car_type === 'RENTING') {
      return; // Skip Compra Venta and Renting
    }

    // Exclude Ayvens / ALD from inventory feed (inventory is strictly our own stock)
    if (esCocheAyvens(data)) {
      return;
    }

    // Only export our own stock (COMPRA, DEMO, COMPRA_EXTERNA, or bought appraisals)
    const isOurStock = data.car_type === 'COMPRA' || data.car_type === 'DEMO' || data.car_type === 'COMPRA_EXTERNA' || data.bought === true || data.status === 'comprado';
    if (!isOurStock) {
      return;
    }

    // Filter by Estado de Portales = "Visible" if onlyVisible is set (default true)
    if (options?.onlyVisible !== false) {
      if (!isVehiclePortalVisible(data)) {
        return; // Exclude vehicle if portal_status is not 'Visible'
      }
    }

    const id = doc.id;
    const plate = data.plate || '';
    const vin = data.vin || data.car_features?.vin || '';
    const brand_model = data.brand_model || '';
    
    let brand = data.car_features?.brand || data.car_features?.make || '';
    let model = data.car_features?.model || '';
    if (!brand && brand_model) {
      const parts = brand_model.trim().split(' ');
      brand = parts[0] || '';
      model = parts.slice(1).join(' ') || brand;
    }

    let version = data.trim_level || data.version || data.car_features?.version || data.car_features?.variant || '';
    if (!version && brand_model && brand && model) {
      const prefix = `${brand} ${model}`.trim();
      if (brand_model.startsWith(prefix)) {
        version = brand_model.substring(prefix.length).trim();
      }
    }
    const jato_id = data.jato_id || data.car_features?.jato_id || data.jato_data?.vehicle_id || '';
    const km = data.km || data.car_features?.km || data.car_features?.kilometers || 0;
    const rawRegDate = data.reg_date || data.car_features?.reg_date || data.car_features?.registration_date || '';
    const { formattedDate: reg_date, year: cleanYear } = normalizeDateAndYear(rawRegDate, data.year);
    const finalRegDate = reg_date || (cleanYear ? `${cleanYear}-01-01` : '');
    const fuel = data.fuel || data.car_features?.fuel || data.combustible || '';
    const transmission = data.transmission || data.gears || data.car_features?.transmission || data.gearbox || data.car_features?.gearbox || '';
    const cv = data.cv || data.car_features?.cv || data.car_features?.power || '';
    const color = data.color || data.car_features?.color || '';
    // Etiqueta DGT del coche (la de su ficha: car_features.environmental_badge / etiqueta / JATO)
    const etiqueta_dgt = data.car_features?.environmental_badge || data.etiqueta || data.environmental_badge || data.jato_data?.eco_sticker || '';
    const price = data.valuation_data?.finalOffer || data.car_features?.price || data.price || 0;
    const car_type = data.car_type || 'TASACION';
    const status = mapInventoryStatus(data.status, data.estado_venta);
    // Concesionario del coche, el mismo que <ubicacion>. El campo delegacion del coche es la del
    // usuario que lo dio de alta, no donde está el coche.
    const delegacion = resolveFeedConcesionario(data) || data.car_features?.store || data.car_features?.city || 'Bafer';
    
    const gearbox = data.gearbox || data.car_features?.gearbox || '';
    const power = data.power || data.car_features?.power || '';
    const cc = data.cc || data.car_features?.cc || data.engine_cc || data.car_features?.engine_size || '';
    const motor = data.motor || data.car_features?.motor || '';
    const doors = data.doors || data.car_features?.doors || '';
    const seats = data.seats || data.car_features?.seats || '';
    
    const sale_price = data.sale_price || '';
    const carroceria = data.carroceria || data.car_features?.bodytype || data.bodytype || '';
    // La garantía de la ficha (calculada por marca y matriculación, o la fijada a mano), no un valor fijo
    const garantia = garantiaParaFeed(data, warrantyConfig);
    // El precio de venta nunca sale de la compra ni de la oferta; sin precio, el coche no se publica
    const precio_contado = pvpVentaDe(data);
    if (precio_contado === undefined) return;
    // Precio financiado = PVP contado - Dto. financiacion; en coches ALD, el de su feed (src/lib/precios.ts)
    const precio_financiado = precioFinanciadoALD(data) ?? calcularPrecioFinanciado(precio_contado, data.descuento_financiacion) ?? 0;
    const descuento_financiacion = data.descuento_financiacion || data.promociones_desc_financiar || 0;

    // Logistics fields
    const sociedad = data.sociedad || '';
    const fecha_entrada = data.fecha_entrada || '';
    const origen = data.origen || '';
    const estado_coche = data.estado_coche || '';
    const ubicacion = resolveFeedConcesionario(data);
    const movimiento_destino = data.movimiento_destino || '';
    const persona_receptora = data.persona_receptora || '';
    const coche_asignado_a = data.coche_asignado_a || '';
    const recepcionado = data.recepcionado ? 'true' : 'false';
    const recepcionado_por = data.recepcionado_por || '';
    const recepcionado_fecha = data.recepcionado_fecha || '';
    
    // Photos: prioriza la portada marcada en exposición/maquetadas antes de caer en fotos originales
    const expoPhotos = fotosExposicionDeVehiculo(data);
    const rawPhotos = expoPhotos.length > 0
      ? expoPhotos
      : (data.photos || data.car_features?.pictures || []);
    const photoUrls = extractFeedPhotoUrls(rawPhotos);

    // Comments / Remarks
    // Argumento comercial de la ficha (Publicación y Portales). Las observaciones son internas y no se publican
    const comments = data.argumento || '';

    xml += '  <vehicle>\n';
    xml += `    <id>${escapeXml(id)}</id>\n`;
    xml += `    <reference>${escapeXml(plate || vin || id)}</reference>\n`;
    xml += `    <vin>${escapeXml(vin)}</vin>\n`;
    xml += `    <plate>${escapeXml(plate)}</plate>\n`;
    xml += `    <brand>${escapeXml(brand)}</brand>\n`;
    xml += `    <model>${escapeXml(model)}</model>\n`;
    xml += `    <version>${escapeXml(version)}</version>\n`;
    xml += `    <jato_id>${escapeXml(jato_id)}</jato_id>\n`;
    xml += `    <vehicle_id>${escapeXml(data.jato_data?.vehicle_id || jato_id)}</vehicle_id>\n`;
    xml += `    <car_type>${escapeXml(car_type)}</car_type>\n`;
    xml += `    <status>${escapeXml(status)}</status>\n`;
    xml += `    <ubicacion>${escapeXml(ubicacion)}</ubicacion>\n`;
    xml += `    <sociedad>${escapeXml(sociedad)}</sociedad>\n`;
    xml += `    <fecha_entrada>${escapeXml(fecha_entrada)}</fecha_entrada>\n`;
    xml += `    <origen>${escapeXml(origen)}</origen>\n`;
    xml += `    <estado_coche>${escapeXml(estado_coche)}</estado_coche>\n`;
    xml += `    <movimiento_destino>${escapeXml(movimiento_destino)}</movimiento_destino>\n`;
    xml += `    <persona_receptora>${escapeXml(persona_receptora)}</persona_receptora>\n`;
    xml += `    <coche_asignado_a>${escapeXml(coche_asignado_a)}</coche_asignado_a>\n`;
    xml += `    <recepcionado>${escapeXml(recepcionado)}</recepcionado>\n`;
    xml += `    <recepcionado_por>${escapeXml(recepcionado_por)}</recepcionado_por>\n`;
    xml += `    <recepcionado_fecha>${escapeXml(recepcionado_fecha)}</recepcionado_fecha>\n`;
    xml += `    <estado_venta>${escapeXml(status)}</estado_venta>\n`;
    xml += `    <year>${escapeXml(cleanYear)}</year>\n`;
    xml += `    <registration_date>${escapeXml(finalRegDate)}</registration_date>\n`;
    xml += `    <kilometers>${escapeXml(km)}</kilometers>\n`;
    xml += `    <fuel>${escapeXml(fuel)}</fuel>\n`;
    xml += `    <transmission>${escapeXml(transmission || gearbox)}</transmission>\n`;
    xml += `    <power_cv>${escapeXml(cv || power)}</power_cv>\n`;
    xml += `    <engine_cc>${escapeXml(cc)}</engine_cc>\n`;
    xml += `    <motor>${escapeXml(motor)}</motor>\n`;
    xml += `    <doors>${escapeXml(doors)}</doors>\n`;
    xml += `    <seats>${escapeXml(seats)}</seats>\n`;
    xml += `    <color>${escapeXml(color)}</color>\n`;
    xml += `    <etiqueta_dgt>${escapeXml(etiqueta_dgt)}</etiqueta_dgt>\n`;
    xml += `    <carroceria>${escapeXml(carroceria)}</carroceria>\n`;
    xml += `    <bodytype>${escapeXml(carroceria)}</bodytype>\n`;
    xml += `    <garantia>${escapeXml(garantia)}</garantia>\n`;
    xml += `    <guarantee>${escapeXml(garantia)}</guarantee>\n`;
    xml += `    <precio_contado>${escapeXml(precio_contado)}</precio_contado>\n`;
    xml += `    <pvp_contado>${escapeXml(precio_contado)}</pvp_contado>\n`;
    xml += `    <precio_financiado>${escapeXml(precio_financiado)}</precio_financiado>\n`;
    xml += `    <financed_price>${escapeXml(precio_financiado)}</financed_price>\n`;
    xml += `    <descuento_financiacion>${escapeXml(descuento_financiacion)}</descuento_financiacion>\n`;
    // El importe de IVA permitiría deducir el precio de compra: no se publica
    xml += `    <iva>0</iva>\n`;
    xml += `    <price>${escapeXml(precio_contado || price)}</price>\n`;
    // El precio de compra es interno: estos feeds son públicos y no deben publicarlo
    xml += `    <purchase_price>0</purchase_price>\n`;
    xml += `    <sale_price>${escapeXml(precio_contado || sale_price)}</sale_price>\n`;
    xml += `    <delegacion>${escapeXml(delegacion)}</delegacion>\n`;
    xml += `    <comments>${cdata(comments)}</comments>\n`;
    
    if (photoUrls.length > 0) {
      xml += '    <pictures>\n';
      photoUrls.forEach(url => {
        xml += `      <picture>\n        <url>${escapeXml(url)}</url>\n      </picture>\n`;
      });
      xml += '    </pictures>\n';
    } else {
      xml += '    <pictures/>\n';
    }
    
    xml += '  </vehicle>\n';
  });

  xml += '</vehicles>';
  return xml;
}


async function generateFullExportXmlFeed() {
  const snapshot = await getExportVehiclesSnapshot();
  const warrantyConfig = await warrantyConfigVigente();
  
  function escapeXml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function cdata(str) {
    if (str === null || str === undefined) return '';
    const cleanStr = String(str).replace(/\]\]>/g, ']]&gt;');
    return `<![CDATA[${cleanStr}]]>`;
  }

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<vehicles>\n';

  const carsByIdentifier = new Map();

  snapshot.docs.forEach(doc => {
    const data = normalizarTextosVehiculo(doc.data() || {});
    
    let isStock = false;

    if (data.car_type === 'RENTING') {
      // Los coches de renting ya no salen de aquí: son registros propios (renting_ofertas), al final del feed
      return;
    } else {
      const isOurStockOrAld = data.car_type === 'COMPRA' || data.car_type === 'ALD' || data.car_type === 'DEMO' || data.car_type === 'COMPRA_EXTERNA' || data.bought === true || data.status === 'comprado';
      if (data.purchase_option !== 'compra_venta' && isOurStockOrAld && isVehiclePortalVisible(data)) {
        isStock = true;
      }
    }
    
    if (!isStock) return;

    const vin = data.vin || (data.car_features && data.car_features.vin) || '';
    const plate = data.plate || '';
    const identifier = String(vin || plate || doc.id).trim().toUpperCase();

    if (!carsByIdentifier.has(identifier)) {
      carsByIdentifier.set(identifier, {});
    }
    
    const entry = carsByIdentifier.get(identifier);
    if (isStock) {
      entry.stockDoc = { id: doc.id, data };
    }
  });
  
  for (const [identifier, entry] of carsByIdentifier.entries()) {
    let tipo_gestion = '';
    let mainData = null;
    let mainId = '';
    
    // Registro de venta. Si el coche también está en renting, el renting es otro registro (ya no se unen)
    if (entry.stockDoc) {
      tipo_gestion = 'venta';
      mainData = entry.stockDoc.data;
      mainId = entry.stockDoc.id;
    }
    
    if (!mainData) continue;
    
    const data = normalizarTextosVehiculo(mainData);
    const id = mainId;
    
    const plate = data.plate || '';
    const vin = data.vin || (data.car_features && data.car_features.vin) || '';
    const brand_model = data.brand_model || '';
    
    let brand = (data.car_features && (data.car_features.brand || data.car_features.make)) || '';
    let model = (data.car_features && data.car_features.model) || '';
    if (!brand && brand_model) {
      const parts = brand_model.trim().split(' ');
      brand = parts[0] || '';
      model = parts.slice(1).join(' ') || brand;
    }

    let version = data.trim_level || data.version || (data.car_features && (data.car_features.version || data.car_features.variant)) || '';
    if (!version && brand_model && brand && model) {
      const prefix = `${brand} ${model}`.trim();
      if (brand_model.startsWith(prefix)) {
        version = brand_model.substring(prefix.length).trim();
      }
    }
    const jato_id = data.jato_id || (data.car_features && data.car_features.jato_id) || data.jato_data?.vehicle_id || '';
    const km = data.km || (data.car_features && (data.car_features.km || data.car_features.kilometers)) || 0;
    const rawRegDate = data.reg_date || (data.car_features && (data.car_features.reg_date || data.car_features.registration_date)) || '';
    const { formattedDate: reg_date, year: cleanYear } = normalizeDateAndYear(rawRegDate, data.year);
    const finalRegDate = reg_date || (cleanYear ? `${cleanYear}-01-01` : '');
    const fuel = data.fuel || (data.car_features && data.car_features.fuel) || data.combustible || '';
    const transmission = data.transmission || data.gears || (data.car_features && data.car_features.transmission) || data.gearbox || (data.car_features && data.car_features.gearbox) || '';
    const cv = data.cv || (data.car_features && (data.car_features.cv || data.car_features.power)) || '';
    const color = data.color || (data.car_features && data.car_features.color) || '';
    // Etiqueta DGT del coche (la de su ficha: car_features.environmental_badge / etiqueta / JATO)
    const etiqueta_dgt = data.car_features?.environmental_badge || data.etiqueta || data.environmental_badge || data.jato_data?.eco_sticker || '';
    const price = (data.valuation_data && data.valuation_data.finalOffer) || (data.car_features && data.car_features.price) || data.price || 0;
    const car_type = data.car_type || 'TASACION';
    const status = mapInventoryStatus(data.status, data.estado_venta);
    // Concesionario del coche, el mismo que <ubicacion>. El campo delegacion del coche es la del
    // usuario que lo dio de alta, no donde está el coche.
    const delegacion = resolveFeedConcesionario(data) || data.car_features?.store || data.car_features?.city || 'Bafer';
    
    const gearbox = data.gearbox || (data.car_features && data.car_features.gearbox) || '';
    const power = data.power || (data.car_features && data.car_features.power) || '';
    const cc = data.cc || (data.car_features && data.car_features.cc) || data.engine_cc || (data.car_features && data.car_features.engine_size) || '';
    const motor = data.motor || (data.car_features && data.car_features.motor) || '';
    const doors = data.doors || (data.car_features && data.car_features.doors) || '';
    const seats = data.seats || (data.car_features && data.car_features.seats) || '';
    
    const sale_price = data.sale_price || '';
    const carroceria = data.carroceria || (data.car_features && data.car_features.bodytype) || data.bodytype || '';
    // La garantía de la ficha (calculada por marca y matriculación, o la fijada a mano), no un valor fijo
    const garantia = garantiaParaFeed(data, warrantyConfig);
    // El precio de venta nunca sale de la compra ni de la oferta; sin precio, el coche no se publica
    const precio_contado = pvpVentaDe(data);
    if (precio_contado === undefined) continue;
    // Precio financiado = PVP contado - Dto. financiacion; en coches ALD, el de su feed (src/lib/precios.ts)
    const precio_financiado = precioFinanciadoALD(data) ?? calcularPrecioFinanciado(precio_contado, data.descuento_financiacion) ?? 0;
    const descuento_financiacion = data.descuento_financiacion || data.promociones_desc_financiar || 0;

    // Logistics fields
    const sociedad = data.sociedad || '';
    const fecha_entrada = data.fecha_entrada || '';
    const origen = data.origen || '';
    const estado_coche = data.estado_coche || '';
    const ubicacion = resolveFeedConcesionario(data);
    const movimiento_destino = data.movimiento_destino || '';
    const persona_receptora = data.persona_receptora || '';
    const coche_asignado_a = data.coche_asignado_a || '';
    const recepcionado = data.recepcionado ? 'true' : 'false';
    const recepcionado_por = data.recepcionado_por || '';
    const recepcionado_fecha = data.recepcionado_fecha || '';
    
    // Photos: prioriza la portada marcada en exposición/maquetadas antes de caer en fotos originales
    const expoPhotos = fotosExposicionDeVehiculo(data);
    const rawPhotos = expoPhotos.length > 0
      ? expoPhotos
      : (data.photos || (data.car_features && data.car_features.pictures) || []);

    const photoUrls = extractFeedPhotoUrls(rawPhotos);

    // Comments / Remarks
    // Argumento comercial de la ficha (Publicación y Portales). Las observaciones son internas y no se publican
    const comments = data.argumento || '';

    xml += '  <vehicle>\n';
    xml += `    <id>${escapeXml(id)}</id>\n`;
    xml += `    <tipo_gestion>${escapeXml(tipo_gestion)}</tipo_gestion>\n`;
    xml += `    <reference>${escapeXml(plate || vin || id)}</reference>\n`;
    xml += `    <vin>${escapeXml(vin)}</vin>\n`;
    xml += `    <plate>${escapeXml(plate)}</plate>\n`;
    xml += `    <brand>${escapeXml(brand)}</brand>\n`;
    xml += `    <model>${escapeXml(model)}</model>\n`;
    xml += `    <version>${escapeXml(version)}</version>\n`;
    xml += `    <jato_id>${escapeXml(jato_id)}</jato_id>\n`;
    xml += `    <vehicle_id>${escapeXml(data.jato_data?.vehicle_id || jato_id)}</vehicle_id>\n`;
    xml += `    <car_type>${escapeXml(car_type)}</car_type>\n`;
    xml += `    <status>${escapeXml(status)}</status>\n`;
    xml += `    <ubicacion>${escapeXml(ubicacion)}</ubicacion>\n`;
    xml += `    <sociedad>${escapeXml(sociedad)}</sociedad>\n`;
    xml += `    <fecha_entrada>${escapeXml(fecha_entrada)}</fecha_entrada>\n`;
    xml += `    <origen>${escapeXml(origen)}</origen>\n`;
    xml += `    <estado_coche>${escapeXml(estado_coche)}</estado_coche>\n`;
    xml += `    <movimiento_destino>${escapeXml(movimiento_destino)}</movimiento_destino>\n`;
    xml += `    <persona_receptora>${escapeXml(persona_receptora)}</persona_receptora>\n`;
    xml += `    <coche_asignado_a>${escapeXml(coche_asignado_a)}</coche_asignado_a>\n`;
    xml += `    <recepcionado>${escapeXml(recepcionado)}</recepcionado>\n`;
    xml += `    <recepcionado_por>${escapeXml(recepcionado_por)}</recepcionado_por>\n`;
    xml += `    <recepcionado_fecha>${escapeXml(recepcionado_fecha)}</recepcionado_fecha>\n`;
    xml += `    <estado_venta>${escapeXml(status)}</estado_venta>\n`;
    xml += `    <year>${escapeXml(cleanYear)}</year>\n`;
    xml += `    <registration_date>${escapeXml(finalRegDate)}</registration_date>\n`;
    xml += `    <kilometers>${escapeXml(km)}</kilometers>\n`;
    xml += `    <fuel>${escapeXml(fuel)}</fuel>\n`;
    xml += `    <transmission>${escapeXml(transmission || gearbox)}</transmission>\n`;
    xml += `    <power_cv>${escapeXml(cv || power)}</power_cv>\n`;
    xml += `    <engine_cc>${escapeXml(cc)}</engine_cc>\n`;
    xml += `    <motor>${escapeXml(motor)}</motor>\n`;
    xml += `    <doors>${escapeXml(doors)}</doors>\n`;
    xml += `    <seats>${escapeXml(seats)}</seats>\n`;
    xml += `    <color>${escapeXml(color)}</color>\n`;
    xml += `    <etiqueta_dgt>${escapeXml(etiqueta_dgt)}</etiqueta_dgt>\n`;
    xml += `    <carroceria>${escapeXml(carroceria)}</carroceria>\n`;
    xml += `    <bodytype>${escapeXml(carroceria)}</bodytype>\n`;
    xml += `    <garantia>${escapeXml(garantia)}</garantia>\n`;
    xml += `    <guarantee>${escapeXml(garantia)}</guarantee>\n`;
    xml += `    <precio_contado>${escapeXml(precio_contado)}</precio_contado>\n`;
    xml += `    <pvp_contado>${escapeXml(precio_contado)}</pvp_contado>\n`;
    xml += `    <precio_financiado>${escapeXml(precio_financiado)}</precio_financiado>\n`;
    xml += `    <financed_price>${escapeXml(precio_financiado)}</financed_price>\n`;
    xml += `    <descuento_financiacion>${escapeXml(descuento_financiacion)}</descuento_financiacion>\n`;
    // El importe de IVA permitiría deducir el precio de compra: no se publica
    xml += `    <iva>0</iva>\n`;
    xml += `    <price>${escapeXml(precio_contado || price)}</price>\n`;
    // El precio de compra es interno: estos feeds son públicos y no deben publicarlo
    xml += `    <purchase_price>0</purchase_price>\n`;
    xml += `    <sale_price>${escapeXml(precio_contado || sale_price)}</sale_price>\n`;
    xml += `    <delegacion>${escapeXml(delegacion)}</delegacion>\n`;
    xml += `    <comments>${cdata(comments)}</comments>\n`;
    
    if (photoUrls.length > 0) {
      xml += '    <pictures>\n';
      photoUrls.forEach(url => {
        xml += `      <picture>\n        <url>${escapeXml(url)}</url>\n      </picture>\n`;
      });
      xml += '    </pictures>\n';
    } else {
      xml += '    <pictures/>\n';
    }
    
    xml += '  </vehicle>\n';
  }
  // Coches de renting: un registro propio por coche, aunque también esté en venta, con sus cuotas en renting_options
  const ofertasRenting = ofertasActivas(await almacenRenting.listar());
  for (const oferta of ofertasRenting) xml += xmlRegistroRenting(oferta, { escapeXml, fotos: 'lista' });

  xml += '</vehicles>';
  return xml;
}

const handleFullExportXmlExport = async (req, res) => {
  try {
    const xmlContent = await generateFullExportXmlFeed();
    res.set('Content-Type', 'text/xml; charset=utf-8');
    res.send(xmlContent);
  } catch (err) {
    console.error("Error generating Full XML inventory feed:", err);
    res.status(500).set('Content-Type', 'text/xml').send(`<error>${err.message}</error>`);
  }
};

const handleXmlExport = async (req: express.Request, res: express.Response) => {
  try {
    const onlyVisible = req.query.all !== 'true';
    const xmlContent = await generateInventoryXmlFeed({ onlyVisible });
    res.set('Content-Type', 'text/xml; charset=utf-8');
    res.send(xmlContent);
  } catch (err: any) {
    console.error("Error generating XML inventory feed:", err);
    res.status(500).set('Content-Type', 'text/xml').send(`<error>${err.message}</error>`);
  }
};

// Sin ninguna oferta cargada el feed no se publica vacío: un portal podría retirar todos los anuncios de renting
class SinOfertasRentingError extends Error {}

// Feed de renting: una oferta por registro, leída de la colección propia renting_ofertas (no de appraisals)
async function generateRentingXmlFeed() {
  const ofertas = ofertasActivas(await almacenRenting.listar());
  if (ofertas.length === 0) throw new SinOfertasRentingError('No hay ofertas de renting cargadas.');

  function escapeXml(str: any) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<renting_vehicles>\n';
  for (const oferta of ofertas) xml += xmlRegistroRenting(oferta, { escapeXml, fotos: 'numeradas' });
  xml += '</renting_vehicles>';
  return xml;
}

const handleRentingXmlExport = async (req: express.Request, res: express.Response) => {
  try {
    const xmlContent = await generateRentingXmlFeed();
    res.set('Content-Type', 'text/xml; charset=utf-8');
    res.send(xmlContent);
  } catch (err: any) {
    if (err instanceof SinOfertasRentingError) {
      return res.status(503).set('Content-Type', 'text/xml').send(`<error>${err.message}</error>`);
    }
    console.error("Error generating Renting XML feed:", err);
    res.status(500).set('Content-Type', 'text/xml').send(`<error>${err.message}</error>`);
  }
};

app.get("/export/renting.xml", handleRentingXmlExport);
app.get("/api/export/renting.xml", handleRentingXmlExport);

app.get("/export/fullexport.xml", handleFullExportXmlExport);
app.get("/api/export/fullexport.xml", handleFullExportXmlExport);
app.get("/export/inventory.xml", handleXmlExport);
app.get("/api/export/inventory.xml", handleXmlExport);
}
