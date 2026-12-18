// Cómo se publica un coche de renting en los feeds XML.
//
// Un coche de renting es un registro propio (tipo_gestion "renting"), distinto del registro de venta del mismo
// coche si también está en stock: ya no se unen en uno solo ("venta_renting" desaparece). Sus cuotas van en
// <renting_options>, una lista de combinaciones de duración y kilómetros al año, con los mismos campos que usan
// otras empresas (id, kilometres, kilometres_period, duration, price, price_km_extra, price_km_defect,
// tire_changes, default, slug, order). No hay un número fijo de combinaciones.
import { OfertaRentingGuardada } from './rentingOfertas';

export interface OpcionRentingFeed {
  id: string;
  kilometres: number;
  kilometres_period: 'yearly';
  duration: number; // meses
  price: number; // cuota al mes, IVA incluido
  price_km_extra: number | null;
  price_km_defect: number | null;
  tire_changes: number | null;
  default: 0 | 1;
  slug: string;
  order: number;
}

export const slugOpcionRenting = (meses: number, kmAnio: number): string => `${kmAnio}-anual-${meses}-meses`;

/** Id del registro de renting en los feeds: distinto del de venta, aunque sea el mismo coche. */
export const idRegistroRenting = (oferta: Pick<OfertaRentingGuardada, 'id'>): string => `renting_${oferta.id}`;

/** Las combinaciones de un coche, ordenadas por duración y kilómetros, numeradas desde 1. */
export function opcionesRentingFeed(oferta: Pick<OfertaRentingGuardada, 'id' | 'cuotas'>): OpcionRentingFeed[] {
  return [...(oferta.cuotas || [])]
    .sort((a, b) => a.meses - b.meses || a.km_anio - b.km_anio)
    .map((c, i) => ({
      id: `${oferta.id}-${c.meses}-${c.km_anio}`,
      kilometres: c.km_anio,
      kilometres_period: 'yearly',
      duration: c.meses,
      price: c.cuota,
      price_km_extra: c.precio_km_extra ?? null,
      price_km_defect: c.precio_km_defecto ?? null,
      tire_changes: c.cambios_neumaticos ?? null,
      default: c.por_defecto ? 1 : 0,
      slug: slugOpcionRenting(c.meses, c.km_anio),
      order: i + 1,
    }));
}

type Escapar = (v: unknown) => string;

export function xmlOpcionesRenting(opciones: OpcionRentingFeed[], escapeXml: Escapar, sangria = '    '): string {
  if (opciones.length === 0) return `${sangria}<renting_options/>\n`;
  let xml = `${sangria}<renting_options>\n`;
  for (const op of opciones) {
    xml += `${sangria}  <renting_option>\n`;
    for (const [clave, valor] of Object.entries(op)) xml += `${sangria}    <${clave}>${escapeXml(valor)}</${clave}>\n`;
    xml += `${sangria}  </renting_option>\n`;
  }
  return `${xml}${sangria}</renting_options>\n`;
}

/** Direcciones de las fotos: la portada marcada o diagonal delantera derecha primero, y las demás en su orden. Sin vacías ni repetidas. */
export function urlsFotosRenting(oferta: Pick<OfertaRentingGuardada, 'fotos'>): string[] {
  const fotos = (oferta.fotos || []).filter((f) => f && f.url);
  const portada =
    fotos.find((f) => Boolean((f as any).isPortada) || /\(\s*portada\s*\)/i.test(f.label || '')) ||
    fotos.find((f) => /diagonal delantera derecha/i.test(f.label || ''));
  const ordenadas = portada ? [portada, ...fotos.filter((f) => f !== portada)] : fotos;
  return [...new Set(ordenadas.map((f) => f.url))];
}

/**
 * Registro <vehicle> de un coche de renting. Solo lleva datos del coche, sus fotos, los dos precios del coche y
 * sus cuotas: nada de compra, concesionario, sociedad ni movimientos (no son coches propios).
 *  - fotos "lista": <pictures><picture><url> (feed completo); "numeradas": <foto1>, <foto2>… (renting.xml).
 */
export function xmlRegistroRenting(
  o: OfertaRentingGuardada,
  { escapeXml, fotos }: { escapeXml: Escapar; fotos: 'lista' | 'numeradas' }
): string {
  const e = escapeXml;
  const precio = o.precio_final ?? o.pvp;
  const urls = urlsFotosRenting(o);
  let xml = '  <vehicle>\n';
  xml += `    <id>${e(idRegistroRenting(o))}</id>\n`;
  xml += `    <tipo_gestion>renting</tipo_gestion>\n`;
  xml += `    <reference>${e(o.matricula || o.bastidor || o.id)}</reference>\n`;
  xml += `    <vin>${e(o.bastidor)}</vin>\n`;
  xml += `    <plate>${e(o.matricula)}</plate>\n`;
  xml += `    <brand>${e(o.marca)}</brand>\n`;
  xml += `    <model>${e(o.modelo)}</model>\n`;
  xml += `    <version>${e(o.version)}</version>\n`;
  xml += `    <jato_id>${e(o.codigo_jato)}</jato_id>\n`;
  xml += `    <car_type>RENTING</car_type>\n`;
  xml += `    <year>${e(o.anio)}</year>\n`;
  xml += `    <registration_date>${e(o.fecha_matriculacion)}</registration_date>\n`;
  xml += `    <kilometers>${e(o.km)}</kilometers>\n`;
  xml += `    <fuel>${e(o.combustible)}</fuel>\n`;
  xml += `    <transmission>${e(o.caja_cambios)}</transmission>\n`;
  xml += `    <power_cv>${e(o.potencia_cv)}</power_cv>\n`;
  xml += `    <power_kw>${e(o.potencia_kw)}</power_kw>\n`;
  xml += `    <engine_cc>${e(o.cilindrada_cc)}</engine_cc>\n`;
  xml += `    <color>${e(o.color)}</color>\n`;
  xml += `    <pvp>${e(o.pvp)}</pvp>\n`;
  xml += `    <precio_final>${e(o.precio_final)}</precio_final>\n`;
  xml += `    <price>${e(precio)}</price>\n`;
  xml += xmlOpcionesRenting(opcionesRentingFeed(o), e);
  if (fotos === 'numeradas') {
    urls.forEach((url, i) => { xml += `    <foto${i + 1}>${e(url)}</foto${i + 1}>\n`; });
  } else if (urls.length) {
    xml += '    <pictures>\n';
    for (const url of urls) xml += `      <picture>\n        <url>${e(url)}</url>\n      </picture>\n`;
    xml += '    </pictures>\n';
  } else {
    xml += '    <pictures/>\n';
  }
  return `${xml}  </vehicle>\n`;
}
