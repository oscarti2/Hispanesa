import { describe, it, expect } from 'vitest';
import { OfertaRentingGuardada } from '../../lib/rentingOfertas';
import { idRegistroRenting, opcionesRentingFeed, slugOpcionRenting, urlsFotosRenting, xmlOpcionesRenting, xmlRegistroRenting } from '../../lib/rentingFeed';

const escapeXml = (v: unknown) =>
  v === null || v === undefined ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const oferta = (extra: Partial<OfertaRentingGuardada> = {}): OfertaRentingGuardada => ({
  id: '7544LLW', matricula: '7544LLW', bastidor: 'WAUZZZGA6LA066922', marca: 'AUDI', modelo: 'Q2', version: 'Advanced 30 TDI 85kW (116CV) S tronic', color: 'BLANCO',
  fecha_matriculacion: '2020-12-23', anio: '2020', km: 77840, combustible: 'Diesel', potencia_cv: 116, potencia_kw: 85, cilindrada_cc: 1598,
  caja_cambios: 'automática con modo manual', segmento: 'JG TODOTERRENO', codigo_jato: '792322420200801', pvp: 20390, precio_final: 18900,
  enlace: 'https://online.ald-automotive.es/x', proveedor: 'Ayvens', estado: 'activo', fotos: [],
  cuotas: [{ meses: 24, km_anio: 10000, cuota: 382 }, { meses: 12, km_anio: 10000, cuota: 423 }],
  ...extra,
});

const valor = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}>(.*?)</${tag}>`))?.[1];

describe('Opciones de renting de un coche (renting_options)', () => {
  it('una opción por combinación, ordenada por duración y kilómetros y numerada desde 1', () => {
    const o = opcionesRentingFeed(oferta());
    expect(o.map((x) => [x.duration, x.kilometres, x.price, x.order])).toEqual([[12, 10000, 423, 1], [24, 10000, 382, 2]]);
    expect(o[0]).toEqual({
      id: '7544LLW-12-10000', kilometres: 10000, kilometres_period: 'yearly', duration: 12, price: 423, price_km_extra: null, price_km_defect: null,
      tire_changes: null, default: 0, slug: '10000-anual-12-meses', order: 1,
    });
  });

  it('admite todas las combinaciones que lleguen, no solo dos', () => {
    const cuotas = [12, 24, 36, 48].flatMap((meses) => [10000, 15000, 20000].map((km_anio) => ({ meses, km_anio, cuota: 300 + meses + km_anio / 1000 })));
    const o = opcionesRentingFeed(oferta({ cuotas: [...cuotas].reverse() }));
    expect(o).toHaveLength(12);
    expect(o.map((x) => x.order)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(o[0].slug).toBe('10000-anual-12-meses');
    expect(o[11].slug).toBe('20000-anual-48-meses');
    expect(new Set(o.map((x) => x.id)).size).toBe(12); // ids distintos
  });

  it('publica los datos extra de cada combinación cuando existan y los marca por defecto', () => {
    const o = opcionesRentingFeed(oferta({ cuotas: [{ meses: 12, km_anio: 20000, cuota: 392.11, precio_km_extra: 0.0611, precio_km_defecto: 0, cambios_neumaticos: 2, por_defecto: true }] }));
    expect(o[0]).toMatchObject({ price: 392.11, price_km_extra: 0.0611, price_km_defect: 0, tire_changes: 2, default: 1, slug: '20000-anual-12-meses' });
  });

  it('el slug y el id del registro siguen el formato de otras empresas', () => {
    expect(slugOpcionRenting(24, 20000)).toBe('20000-anual-24-meses');
    expect(idRegistroRenting({ id: '7544LLW' })).toBe('renting_7544LLW');
  });

  it('el XML lleva un <renting_option> por combinación con los campos en el orden del ejemplo', () => {
    const xml = xmlOpcionesRenting(opcionesRentingFeed(oferta()), escapeXml);
    expect(xml.startsWith('    <renting_options>\n')).toBe(true);
    expect(xml.match(/<renting_option>/g)).toHaveLength(2);
    const campos = [...xml.split('<renting_option>')[1].matchAll(/<(\w+)>/g)].map((m) => m[1]);
    expect(campos).toEqual(['id', 'kilometres', 'kilometres_period', 'duration', 'price', 'price_km_extra', 'price_km_defect', 'tire_changes', 'default', 'slug', 'order']);
    expect(xml).toContain('<price_km_extra></price_km_extra>');
    expect(xmlOpcionesRenting([], escapeXml)).toBe('    <renting_options/>\n');
  });
});

describe('Fotos de un coche de renting', () => {
  it('pone la diagonal delantera derecha primero, sin repetidas ni vacías', () => {
    const o = oferta({ fotos: [{ label: 'Frontal', url: 'a.jpg' }, { label: 'x', url: '' }, { label: 'Diagonal Delantera Derecha', url: 'b.jpg' }, { label: 'Trasera', url: 'a.jpg' }, { label: 'Lateral', url: 'c.jpg' }] });
    expect(urlsFotosRenting(o)).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);
    expect(urlsFotosRenting(oferta({ fotos: [{ label: 'Frontal', url: 'a.jpg' }, { label: 'Trasera', url: 'z.jpg' }] }))).toEqual(['a.jpg', 'z.jpg']);
    expect(urlsFotosRenting(oferta())).toEqual([]);
  });
});

describe('Registro de renting', () => {
  const conFotos = oferta({ fotos: [{ label: 'Frontal', url: 'https://x/a.jpg?x=1&y=2' }, { label: 'Diagonal Delantera Derecha', url: 'https://x/b.jpg' }] });

  it('lleva los datos del coche, los dos precios, las cuotas y es de tipo renting', () => {
    const xml = xmlRegistroRenting(conFotos, { escapeXml, fotos: 'lista' });
    expect(xml.startsWith('  <vehicle>\n')).toBe(true);
    expect(xml.endsWith('  </vehicle>\n')).toBe(true);
    const esperado: Record<string, string> = {
      id: 'renting_7544LLW', tipo_gestion: 'renting', reference: '7544LLW', vin: 'WAUZZZGA6LA066922', plate: '7544LLW', brand: 'AUDI', model: 'Q2',
      version: 'Advanced 30 TDI 85kW (116CV) S tronic', jato_id: '792322420200801', car_type: 'RENTING', year: '2020', registration_date: '2020-12-23', kilometers: '77840',
      fuel: 'Diesel', transmission: 'automática con modo manual', power_cv: '116', power_kw: '85', engine_cc: '1598', color: 'BLANCO',
      pvp: '20390', precio_final: '18900', price: '18900',
    };
    for (const [tag, v] of Object.entries(esperado)) expect(valor(xml, tag), tag).toBe(v);
    expect(xml).toContain('<renting_options>');
  });

  it('sin precio final, el precio es el PVP; sin ninguno, queda vacío', () => {
    expect(valor(xmlRegistroRenting(oferta({ precio_final: null }), { escapeXml, fotos: 'lista' }), 'price')).toBe('20390');
    expect(valor(xmlRegistroRenting(oferta({ precio_final: null, pvp: null }), { escapeXml, fotos: 'lista' }), 'price')).toBe('');
  });

  it('no lleva datos de coche propio: nada de compra, concesionario, sociedad, ubicación ni movimientos', () => {
    const xml = xmlRegistroRenting(conFotos, { escapeXml, fotos: 'lista' });
    for (const ajeno of ['purchase_price', 'sociedad', 'ubicacion', 'delegacion', 'concesionario', 'movimiento_destino', 'persona_receptora', 'recepcionado', 'fecha_entrada', 'origen',
      'estado_coche', 'estado_venta', 'pvp_contado', 'precio_contado', 'precio_financiado', 'iva', 'comments']) {
      expect(xml, ajeno).not.toContain(`<${ajeno}>`);
    }
  });

  it('las fotos van como lista <pictures> en el feed completo y numeradas en renting.xml', () => {
    const lista = xmlRegistroRenting(conFotos, { escapeXml, fotos: 'lista' });
    expect(lista).toContain('<pictures>');
    expect(lista).toContain('<url>https://x/b.jpg</url>');
    expect(lista.indexOf('b.jpg')).toBeLessThan(lista.indexOf('a.jpg'));
    expect(lista).not.toContain('<foto1>');

    const numeradas = xmlRegistroRenting(conFotos, { escapeXml, fotos: 'numeradas' });
    expect(numeradas).toContain('<foto1>https://x/b.jpg</foto1>');
    expect(numeradas).toContain('<foto2>https://x/a.jpg?x=1&amp;y=2</foto2>');
    expect(numeradas).not.toContain('<pictures');

    expect(xmlRegistroRenting(oferta(), { escapeXml, fotos: 'lista' })).toContain('<pictures/>');
    expect(xmlRegistroRenting(oferta(), { escapeXml, fotos: 'numeradas' })).not.toContain('<foto1>');
  });

  it('escapa los caracteres especiales', () => {
    const xml = xmlRegistroRenting(oferta({ version: 'S & "Line" <TDI>' }), { escapeXml, fotos: 'lista' });
    expect(valor(xml, 'version')).toBe('S &amp; &quot;Line&quot; &lt;TDI&gt;');
  });

  it('un coche sin cuotas sale con <renting_options/> vacío (no debería llegar a publicarse: no es de renting)', () => {
    expect(xmlRegistroRenting(oferta({ cuotas: [] }), { escapeXml, fotos: 'lista' })).toContain('<renting_options/>');
  });
});
