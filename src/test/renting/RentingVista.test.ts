import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { hojaExcel } from '../../lib/exportarExcel';
import { OfertaRentingGuardada } from '../../lib/rentingOfertas';
import {
  FILTROS_RENTING_VACIOS,
  claveCombo,
  columnasExcelRenting,
  combinacionesDe,
  comboDeClave,
  cuotaDe,
  cuotaMinima,
  etiquetaCombo,
  filtrarOfertas,
  fotoPortada,
  hayFiltrosRenting,
  opcionesDe,
  ordenarOfertas,
  precioOferta,
  tablaCuotas,
} from '../../lib/rentingVista';

const oferta = (id: string, extra: Partial<OfertaRentingGuardada> = {}): OfertaRentingGuardada => ({
  id, matricula: id, bastidor: `VIN${id}`, marca: 'AUDI', modelo: 'Q2', version: 'Advanced 30 TDI', color: 'BLANCO',
  fecha_matriculacion: '2020-12-23', anio: '2020', km: 50000, combustible: 'Diesel', potencia_cv: 116, potencia_kw: 85, cilindrada_cc: 1598,
  caja_cambios: 'automática', segmento: 'JG TODOTERRENO', codigo_jato: '1', pvp: 20390, precio_final: 20390, enlace: 'https://ayvens/x', proveedor: 'Ayvens',
  cuotas: [{ meses: 12, km_anio: 10000, cuota: 423 }, { meses: 24, km_anio: 10000, cuota: 382 }],
  estado: 'activo', fotos: [], ...extra,
});

const A = oferta('1111AAA', { km: 77840 });
const B = oferta('2222BBB', { marca: 'SEAT', modelo: 'Ibiza', version: 'FR 1.0 TSI', combustible: 'Gasolina', km: 12000, fecha_matriculacion: '2023-05-10', anio: '2023', pvp: 15000, precio_final: 13990,
  cuotas: [{ meses: 12, km_anio: 10000, cuota: 250 }, { meses: 12, km_anio: 15000, cuota: 270.5 }] });
const C = oferta('3333CCC', { marca: 'KIA', modelo: 'Ceed', version: 'Drive', combustible: 'Gasolina', km: null, cuotas: [], pvp: null, precio_final: null });
const TODAS = [A, B, C];
const COMBO_12_10 = { meses: 12, km_anio: 10000 };

describe('Combinaciones de cuota', () => {
  it('reúne todas las combinaciones que aparecen, con cuántos coches las tienen, ordenadas', () => {
    expect(combinacionesDe(TODAS)).toEqual([
      { meses: 12, km_anio: 10000, coches: 2 },
      { meses: 12, km_anio: 15000, coches: 1 },
      { meses: 24, km_anio: 10000, coches: 1 },
    ]);
  });

  it('la cuota es la de la combinación pedida y, sin combinación, la más baja del coche', () => {
    expect(cuotaDe(A, COMBO_12_10)).toBe(423);
    expect(cuotaDe(A, { meses: 24, km_anio: 10000 })).toBe(382);
    expect(cuotaDe(A, { meses: 36, km_anio: 10000 })).toBeUndefined();
    expect(cuotaDe(B)).toBe(250);
    expect(cuotaDe(C)).toBeUndefined();
    expect(cuotaMinima(A)).toEqual({ meses: 24, km_anio: 10000, cuota: 382 });
  });

  it('etiqueta y clave de una combinación', () => {
    expect(etiquetaCombo({ meses: 12, km_anio: 10000 })).toBe('12 meses · 10.000 km/año');
    expect(claveCombo(COMBO_12_10)).toBe('12-10000');
    expect(comboDeClave('24-15000')).toEqual({ meses: 24, km_anio: 15000 });
    expect(comboDeClave('xx')).toBeUndefined();
  });

  it('el precio es el final con descuento y, si falta, el PVP', () => {
    expect(precioOferta(B)).toBe(13990);
    expect(precioOferta(oferta('9', { precio_final: null, pvp: 18000 }))).toBe(18000);
    expect(precioOferta(C)).toBeNull();
  });

  it('la tabla de cuotas pone una fila por duración y una columna por km al año, con huecos', () => {
    expect(tablaCuotas(B)).toEqual({ kms: [10000, 15000], filas: [{ meses: 12, cuotas: { 10000: 250, 15000: 270.5 } }] });
    const t = tablaCuotas(oferta('9', { cuotas: [{ meses: 12, km_anio: 10000, cuota: 400 }, { meses: 24, km_anio: 15000, cuota: 380 }] }));
    expect(t.kms).toEqual([10000, 15000]);
    expect(t.filas).toEqual([
      { meses: 12, cuotas: { 10000: 400, 15000: undefined } },
      { meses: 24, cuotas: { 10000: undefined, 15000: 380 } },
    ]);
    expect(tablaCuotas(C)).toEqual({ kms: [], filas: [] });
  });
});

describe('Foto de portada', () => {
  it('prefiere la diagonal delantera derecha y, si no, la primera con dirección', () => {
    const fotos = [{ label: 'Frontal', url: 'a.jpg' }, { label: 'Diagonal Delantera Derecha', url: 'b.jpg' }];
    expect(fotoPortada(oferta('1', { fotos }))).toBe('b.jpg');
    expect(fotoPortada(oferta('1', { fotos: [{ label: 'Frontal', url: '' }, { label: 'Lateral', url: 'c.jpg' }] }))).toBe('c.jpg');
    expect(fotoPortada(oferta('1', { fotos: [] }))).toBeUndefined();
  });
});

describe('Filtros', () => {
  it('sin filtros salen todas', () => {
    expect(filtrarOfertas(TODAS, FILTROS_RENTING_VACIOS)).toHaveLength(3);
    expect(hayFiltrosRenting(FILTROS_RENTING_VACIOS)).toBe(false);
    expect(hayFiltrosRenting({ ...FILTROS_RENTING_VACIOS, marca: 'AUDI' })).toBe(true);
  });

  it('el texto busca por palabras en matrícula, bastidor, marca, modelo, versión y color, sin tildes ni mayúsculas', () => {
    const f = (texto: string) => filtrarOfertas(TODAS, { ...FILTROS_RENTING_VACIOS, texto }).map((o) => o.id);
    expect(f('ibiza')).toEqual(['2222BBB']);
    expect(f('seat fr')).toEqual(['2222BBB']);
    expect(f('1111aaa')).toEqual(['1111AAA']);
    expect(f('vin3333')).toEqual(['3333CCC']);
    expect(f('BLANCO q2')).toEqual(['1111AAA']);
    expect(f('blanco')).toEqual(['1111AAA', '2222BBB', '3333CCC']);
    expect(f('audi ceed')).toEqual([]);
  });

  it('filtra por marca, combustible y kilómetros máximos (sin km no pasa un límite)', () => {
    const f = (extra: Partial<typeof FILTROS_RENTING_VACIOS>) => filtrarOfertas(TODAS, { ...FILTROS_RENTING_VACIOS, ...extra }).map((o) => o.id);
    expect(f({ marca: 'SEAT' })).toEqual(['2222BBB']);
    expect(f({ combustible: 'Gasolina' })).toEqual(['2222BBB', '3333CCC']);
    expect(f({ kmMax: '20000' })).toEqual(['2222BBB']);
    expect(f({ kmMax: '100000' })).toEqual(['1111AAA', '2222BBB']);
  });

  it('la cuota máxima se aplica a la combinación elegida y deja fuera a los coches sin cuota', () => {
    const f = (cuotaMax: string, combo?: { meses: number; km_anio: number }) =>
      filtrarOfertas(TODAS, { ...FILTROS_RENTING_VACIOS, cuotaMax }, combo).map((o) => o.id);
    expect(f('300', COMBO_12_10)).toEqual(['2222BBB']);
    expect(f('450', COMBO_12_10)).toEqual(['1111AAA', '2222BBB']);
    expect(f('400', { meses: 24, km_anio: 10000 })).toEqual(['1111AAA']);
    // sin combinación, cuenta la cuota más baja de cada coche (A: 382)
    expect(f('390')).toEqual(['1111AAA', '2222BBB']);
    expect(f('300')).toEqual(['2222BBB']);
  });

  it('opcionesDe da las marcas o los combustibles sin repetir, ordenados', () => {
    expect(opcionesDe(TODAS, 'marca')).toEqual(['AUDI', 'KIA', 'SEAT']);
    expect(opcionesDe(TODAS, 'combustible')).toEqual(['Diesel', 'Gasolina']);
  });
});

describe('Orden', () => {
  const ids = (l: OfertaRentingGuardada[]) => l.map((o) => o.id);

  it('por marca y modelo por defecto, sin tocar la lista original', () => {
    const entrada = [B, C, A];
    expect(ids(ordenarOfertas(entrada, 'marca'))).toEqual(['1111AAA', '3333CCC', '2222BBB']);
    expect(ids(entrada)).toEqual(['2222BBB', '3333CCC', '1111AAA']);
  });

  it('por cuota de la combinación elegida, con los que no la tienen al final', () => {
    expect(ids(ordenarOfertas(TODAS, 'cuota_asc', COMBO_12_10))).toEqual(['2222BBB', '1111AAA', '3333CCC']);
    expect(ids(ordenarOfertas(TODAS, 'cuota_desc', COMBO_12_10))).toEqual(['1111AAA', '2222BBB', '3333CCC']);
  });

  it('por kilómetros (los que no tienen, al final), más nuevos y precio', () => {
    expect(ids(ordenarOfertas(TODAS, 'km_asc'))).toEqual(['2222BBB', '1111AAA', '3333CCC']);
    expect(ids(ordenarOfertas(TODAS, 'anio_desc'))).toEqual(['2222BBB', '1111AAA', '3333CCC']);
    expect(ids(ordenarOfertas(TODAS, 'precio_asc'))).toEqual(['2222BBB', '1111AAA', '3333CCC']);
  });
});

describe('Excel de Renting', () => {
  it('lleva los datos del coche, los dos precios y una columna por cada combinación de cuota', () => {
    const combos = combinacionesDe(TODAS);
    const hoja = hojaExcel(columnasExcelRenting(combos), [B, A]);
    const [cabecera, fila1] = XLSX.utils.sheet_to_json<any[]>(hoja, { header: 1 });
    expect(cabecera).toEqual([
      'Matrícula', 'Bastidor', 'Marca', 'Modelo', 'Versión', 'Color', 'Fecha matriculación', 'Km', 'Combustible', 'Cambio', 'Potencia (CV)', 'Cilindrada (cc)',
      'Segmento', 'Código JATO', 'PVP (€)', 'Precio final (€)',
      'Cuota 12 meses · 10.000 km/año (€)', 'Cuota 12 meses · 15.000 km/año (€)', 'Cuota 24 meses · 10.000 km/año (€)', 'Enlace a Ayvens',
    ]);
    expect(fila1[0]).toBe('2222BBB');
    expect(hoja['H2']).toMatchObject({ t: 'n', v: 12000 });
    expect(hoja['O2']).toMatchObject({ t: 'n', v: 15000 });
    expect(hoja['P2']).toMatchObject({ t: 'n', v: 13990 });
    expect(hoja['Q2']).toMatchObject({ t: 'n', v: 250 });
    expect(hoja['R2']).toMatchObject({ t: 'n', v: 270.5 });
    expect(hoja['S2']).toBeUndefined(); // ese coche no tiene cuota a 24 meses
    expect(hoja['S3']).toMatchObject({ t: 'n', v: 382 });
  });

  it('no incluye datos de coche propio (compra, movimientos, concesionario, sociedad)', () => {
    const titulos = columnasExcelRenting(combinacionesDe(TODAS)).map((c) => c.titulo.toLowerCase()).join(' ');
    for (const ajeno of ['compra', 'concesionario', 'sociedad', 'destino', 'ubicaci', 'estado venta']) expect(titulos).not.toContain(ajeno);
  });
});
