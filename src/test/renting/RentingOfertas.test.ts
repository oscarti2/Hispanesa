import { describe, it, expect } from 'vitest';
import {
  claveColumna,
  columnasDeCuota,
  fechaISO,
  filasConCuota,
  huellaOfertas,
  idOferta,
  ofertaDesdeFila,
  ofertasDesdeFilas,
  parseImporte,
  planificarCarga,
  OfertaRentingGuardada,
} from '../../lib/rentingOfertas';
import { aplicarCargaRenting, ofertasActivas, AlmacenRenting } from '../../server/rentingOfertasService';

// Una fila real del fichero de Ayvens (cabeceras tal cual llegan, con tildes, espacios sobrantes y mayúsculas mezcladas)
const filaAyvens = (extra: Record<string, any> = {}): Record<string, any> => ({
  'MATRICULA': '7544LLW', 'BASTIDOR': 'WAUZZZGA6LA066922', 'MARCA': 'AUDI', 'MODELO': 'Q2',
  'VERSION': 'Advanced 30 TDI 85kW (116CV) S tronic', 'COLOR': 'BLANCO', 'FECHA MATRICULACION': '23/12/2020', 'KM': 77840,
  'COMBUSTIBLE': 'Diesel', 'POTENCIA': 116, 'CC': 1598, 'KW': 85, 'SEGMENTO': 'JG TODOTERRENO', 'DAÑOS (SIN IVA)': 819,
  'CAJA CAMBIOS': 'automática con modo manual', 'DSC_Internacionla': 85, 'PVP_VTA ': '20.390', 'CAMPAÑA': '',
  'PRECIO FINAL CON DESCUENTO': '20.390', 'DES ESTADO STOCK': 'SECOND DRIVE', 'LUGAR ACTUAL': 'PARK LOGISTIC CORDOBA',
  'ENLACE': 'https://online.ald-automotive.es/sigweb/2d/fichaperitacion.aspx?matr=7544LLW', 'codigo jato': '792322420200801',
  'cuota redrive con iva 12 MESES /10000 KMS AÑO': 423, 'cuota redrive con iva 24 MESES /10000 KMS AÑO': 382,
  'matricula nueva': '', 'matricula con bajada de precio': '', 'PVP SEPTIEMBRE': '', 'PVP OCTUBRE': '', 'FECHA ULTIMO CAMBIO PRECIO': '', 'B2B2C': '17.900',
  ...extra,
});

describe('Oferta de renting desde una fila del fichero de Ayvens', () => {
  it('lee los datos del coche, los dos precios y las cuotas', () => {
    const o = ofertaDesdeFila(filaAyvens())!;
    expect(o).toMatchObject({
      id: '7544LLW', matricula: '7544LLW', bastidor: 'WAUZZZGA6LA066922', marca: 'AUDI', modelo: 'Q2',
      version: 'Advanced 30 TDI 85kW (116CV) S tronic', color: 'BLANCO', fecha_matriculacion: '2020-12-23', anio: '2020',
      km: 77840, combustible: 'Diesel', potencia_cv: 116, potencia_kw: 85, cilindrada_cc: 1598,
      caja_cambios: 'automática con modo manual', segmento: 'JG TODOTERRENO', codigo_jato: '792322420200801',
      pvp: 20390, precio_final: 20390, proveedor: 'Ayvens',
    });
    expect(o.enlace).toContain('online.ald-automotive.es');
    expect(o.cuotas).toEqual([
      { meses: 12, km_anio: 10000, cuota: 423 },
      { meses: 24, km_anio: 10000, cuota: 382 },
    ]);
  });

  it('no guarda lo que no interesa: matrícula nueva, bajada de precio, PVP septiembre y octubre, último cambio de precio, B2B2C', () => {
    const o = ofertaDesdeFila(filaAyvens({ 'matricula nueva': 'XXXX', 'matricula con bajada de precio': 'YYYY', 'PVP SEPTIEMBRE': '19.123', 'PVP OCTUBRE': '18.456', 'FECHA ULTIMO CAMBIO PRECIO': '01/10/2026', 'B2B2C': '17.777' }))!;
    // Exactamente estos campos y ningún otro
    expect(Object.keys(o).sort()).toEqual([
      'anio', 'bastidor', 'caja_cambios', 'cilindrada_cc', 'codigo_jato', 'color', 'combustible', 'cuotas', 'enlace', 'fecha_matriculacion', 'id',
      'km', 'marca', 'matricula', 'modelo', 'potencia_cv', 'potencia_kw', 'precio_final', 'proveedor', 'pvp', 'segmento', 'version',
    ]);
    // y los valores de las columnas descartadas no se cuelan en ninguno
    const todo = JSON.stringify(o);
    for (const valor of ['XXXX', 'YYYY', '19123', '19.123', '18456', '18.456', '17777', '17.777', '2026-10-01']) expect(todo).not.toContain(valor);
  });

  it('guarda PVP y precio final por separado, estén en el orden que estén las columnas', () => {
    const fila = { 'MATRICULA': '1111AAA', 'PRECIO FINAL CON DESCUENTO': '20.390', 'PVP_VTA ': '22.500' };
    expect(ofertaDesdeFila(fila)).toMatchObject({ pvp: 22500, precio_final: 20390 });
    // sin descuento: solo el PVP
    expect(ofertaDesdeFila({ 'MATRICULA': '1111AAA', 'PVP_VTA ': '22.500', 'PRECIO FINAL CON DESCUENTO': '' })).toMatchObject({ pvp: 22500, precio_final: null });
  });

  it('admite cualquier número de combinaciones de meses y kilómetros al año', () => {
    const fila = filaAyvens({
      'cuota redrive con iva 12 MESES /15000 KMS AÑO': '455,50',
      'cuota redrive con iva 24 MESES /15.000 KMS AÑO': 410,
      'cuota redrive con iva 36 MESES /10000 KMS AÑO': 350,
      'cuota 2 años 20000 kms': 430,
    });
    expect(ofertaDesdeFila(fila)!.cuotas).toEqual([
      { meses: 12, km_anio: 10000, cuota: 423 },
      { meses: 12, km_anio: 15000, cuota: 455.5 },
      { meses: 24, km_anio: 10000, cuota: 382 },
      { meses: 24, km_anio: 15000, cuota: 410 },
      { meses: 24, km_anio: 20000, cuota: 430 },
      { meses: 36, km_anio: 10000, cuota: 350 },
    ]);
  });

  it('omite las cuotas vacías o a 0 y las columnas de cuota que no indican meses y kilómetros', () => {
    const fila = filaAyvens({ 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '', 'cuota redrive con iva 36 MESES /10000 KMS AÑO': 0, 'cuota sin datos': 300 });
    expect(ofertaDesdeFila(fila)!.cuotas).toEqual([{ meses: 12, km_anio: 10000, cuota: 423 }]);
  });

  it('descarta las filas sin matrícula y se queda con la primera de las repetidas', () => {
    const r = ofertasDesdeFilas([filaAyvens(), filaAyvens({ 'MATRICULA': '' }), filaAyvens({ 'MATRICULA': '7544-LLW', 'KM': 1 }), filaAyvens({ 'MATRICULA': '1234 abc' })]);
    expect(r.ofertas.map((o) => o.id)).toEqual(['7544LLW', '1234ABC']);
    expect(r.sinMatricula).toBe(1);
    expect(r.repetidas).toEqual(['7544LLW']);
    expect(r.ofertas[0].km).toBe(77840);
  });

  it('con la fila tal como la entregan los lectores de CSV y Excel de la aplicación (cada columna con su cabecera original y con la normalizada) no duplica las cuotas', () => {
    const comoLaApp = (fila: Record<string, any>) => {
      const salida: Record<string, any> = {};
      for (const [h, v] of Object.entries(fila)) {
        salida[h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()] = v; // normalizada
        salida[h] = v; // original
      }
      return salida;
    };
    const { ofertas } = ofertasDesdeFilas([comoLaApp(filaAyvens()), comoLaApp(filaAyvens({ 'MATRICULA': '1234ABC' }))]);
    expect(ofertas).toHaveLength(2);
    expect(ofertas[0].cuotas).toEqual([
      { meses: 12, km_anio: 10000, cuota: 423 },
      { meses: 24, km_anio: 10000, cuota: 382 },
    ]);
    expect(ofertas[0]).toEqual(ofertaDesdeFila(filaAyvens()));
    // y solo las normalizadas (como en un CSV cuyas cabeceras ya vienen en minúsculas) tampoco
    const soloNormalizadas = Object.fromEntries(Object.entries(filaAyvens()).map(([h, v]) => [h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(), v]));
    expect(ofertasDesdeFilas([soloNormalizadas]).ofertas[0].cuotas).toHaveLength(2);
  });

  const SIN_CUOTAS = { 'cuota redrive con iva 12 MESES /10000 KMS AÑO': '', 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '' };

  it('una fila sin ninguna cuota no es de renting y no se carga', () => {
    const r = ofertasDesdeFilas([filaAyvens(), filaAyvens({ 'MATRICULA': '2222BBB', ...SIN_CUOTAS }), filaAyvens({ 'MATRICULA': '3333CCC', 'cuota redrive con iva 12 MESES /10000 KMS AÑO': 0, 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '   ' })]);
    expect(r.ofertas.map((o) => o.id)).toEqual(['7544LLW']);
    expect(r.sinCuotas).toBe(2);
    expect(r.sinMatricula).toBe(0);
  });

  it('un coche con solo una de las dos cuotas sí es de renting', () => {
    const r = ofertasDesdeFilas([
      filaAyvens({ 'MATRICULA': '2222BBB', 'cuota redrive con iva 12 MESES /10000 KMS AÑO': '' }),
      filaAyvens({ 'MATRICULA': '3333CCC', 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '' }),
    ]);
    expect(r.ofertas.map((o) => [o.id, o.cuotas.length])).toEqual([['2222BBB', 1], ['3333CCC', 1]]);
    expect(r.ofertas[0].cuotas[0]).toMatchObject({ meses: 24, cuota: 382 });
    expect(r.sinCuotas).toBe(0);
  });

  it('una fila repetida sin cuotas no esconde a la buena ni cuenta como repetida', () => {
    const r = ofertasDesdeFilas([filaAyvens({ 'MATRICULA': '2222BBB', ...SIN_CUOTAS }), filaAyvens({ 'MATRICULA': '2222BBB' })]);
    expect(r.ofertas.map((o) => o.id)).toEqual(['2222BBB']);
    expect(r.repetidas).toEqual([]);
    expect(r.sinCuotas).toBe(1);
  });

  it('si el fichero no trae columnas de cuota (por ejemplo, las renombran), ninguna fila es de renting', () => {
    const sinColumnas = (extra: Record<string, any> = {}) => {
      const { 'cuota redrive con iva 12 MESES /10000 KMS AÑO': _a, 'cuota redrive con iva 24 MESES /10000 KMS AÑO': _b, ...resto } = filaAyvens(extra);
      return resto;
    };
    const r = ofertasDesdeFilas([sinColumnas(), sinColumnas({ 'MATRICULA': '2222BBB' })]);
    expect(r.ofertas).toEqual([]);
    expect(r.sinCuotas).toBe(2);
  });

  it('filasConCuota deja las filas de renting tal cual venían y cuenta las que se quedan fuera', () => {
    const buena = filaAyvens();
    const sinCuota = filaAyvens({ 'MATRICULA': '2222BBB', ...SIN_CUOTAS });
    const sinMatricula = filaAyvens({ 'MATRICULA': '' });
    const r = filasConCuota([buena, sinCuota, sinMatricula]);
    expect(r.filas).toEqual([buena, sinMatricula]); // sin matrícula lo decide cada carga
    expect(r.filas[0]).toBe(buena);
    expect(r.sinCuotas).toBe(1);
  });
});

describe('Lectura de importes, fechas y columnas', () => {
  it('parseImporte entiende los formatos habituales', () => {
    expect(parseImporte('20.390')).toBe(20390);
    expect(parseImporte('20.390,50')).toBe(20390.5);
    expect(parseImporte('1,234.56')).toBe(1234.56);
    expect(parseImporte('423')).toBe(423);
    expect(parseImporte('423,5')).toBe(423.5);
    expect(parseImporte('423.5')).toBe(423.5);
    expect(parseImporte(' 423 € ')).toBe(423);
    expect(parseImporte(382)).toBe(382);
    expect(parseImporte('')).toBeNull();
    expect(parseImporte(undefined)).toBeNull();
    expect(parseImporte('n/d')).toBeNull();
  });

  it('fechaISO entiende texto, fechas y números de Excel', () => {
    expect(fechaISO('23/12/2020')).toBe('2020-12-23');
    expect(fechaISO('3-1-2021')).toBe('2021-01-03');
    expect(fechaISO('2020-12-23T10:00:00Z')).toBe('2020-12-23');
    expect(fechaISO('12/2020')).toBe('2020-12-01');
    expect(fechaISO(new Date(2020, 11, 23))).toBe('2020-12-23');
    expect(fechaISO(44188)).toBe('2020-12-23');
    expect(fechaISO('')).toBe('');
    expect(fechaISO('no es fecha')).toBe('');
  });

  it('claveColumna e idOferta normalizan', () => {
    expect(claveColumna('  DAÑOS (SIN  IVA) ')).toBe('danos (sin iva)');
    expect(idOferta('7544-llw')).toBe('7544LLW');
    expect(idOferta(' 12 34 ab ')).toBe('1234AB');
  });

  it('columnasDeCuota reconoce cada columna por su nombre', () => {
    expect(columnasDeCuota([
      'MATRICULA', 'cuota redrive con iva 12 MESES /10000 KMS AÑO', 'cuota 24 meses 15.000 km', 'Cuota 2 años 20000 kilómetros', 'cuota sin datos', 'PVP_VTA',
    ])).toEqual([
      { cabecera: 'cuota redrive con iva 12 MESES /10000 KMS AÑO', meses: 12, km_anio: 10000 },
      { cabecera: 'cuota 24 meses 15.000 km', meses: 24, km_anio: 15000 },
      { cabecera: 'Cuota 2 años 20000 kilómetros', meses: 24, km_anio: 20000 },
    ]);
  });
});

const oferta = (matricula: string, extra: Record<string, any> = {}) => ofertaDesdeFila(filaAyvens({ 'MATRICULA': matricula, ...extra }))!;
const guardada = (matricula: string, estado: 'activo' | 'retirado' = 'activo', extra: Record<string, any> = {}): OfertaRentingGuardada =>
  ({ ...oferta(matricula, extra), estado, fotos: [] } as OfertaRentingGuardada);
const muchas = (n: number, desde = 1000) => Array.from({ length: n }, (_, i) => `${desde + i}AAA`);

describe('Comparar un fichero con lo que ya hay', () => {
  it('distingue nuevos, actualizados, reactivados, retirados y sin cambios', () => {
    const plan = planificarCarga(
      [guardada('1111AAA'), guardada('2222BBB'), guardada('3333CCC'), guardada('4444DDD', 'retirado')],
      [oferta('1111AAA'), oferta('2222BBB', { 'KM': 100 }), oferta('4444DDD'), oferta('5555EEE')]
    );
    expect(plan.nuevos.map((o) => o.id)).toEqual(['5555EEE']);
    expect(plan.actualizados.map((o) => o.id)).toEqual(['2222BBB']);
    expect(plan.reactivados.map((o) => o.id)).toEqual(['4444DDD']);
    expect(plan.retirados).toEqual(['3333CCC']);
    expect(plan.sinCambios).toBe(1);
    expect(plan.bloqueo).toBeNull();
  });

  it('un cambio en una cuota cuenta como actualización', () => {
    const plan = planificarCarga([guardada('1111AAA')], [oferta('1111AAA', { 'cuota redrive con iva 12 MESES /10000 KMS AÑO': 430 })]);
    expect(plan.actualizados).toHaveLength(1);
  });

  it('bloquea un fichero vacío', () => {
    const plan = planificarCarga([guardada('1111AAA')], []);
    expect(plan.bloqueo).toMatch(/ningún coche/);
    expect(plan.retirados).toEqual([]);
  });

  it('bloquea un fichero recortado (menos de la mitad de los activos) salvo que se fuerce', () => {
    const activas = muchas(40).map((m) => guardada(m));
    const recortado = muchas(10).map((m) => oferta(m));
    const bloqueado = planificarCarga(activas, recortado);
    expect(bloqueado.bloqueo).toMatch(/parece incompleto/);
    expect(bloqueado.retirados).toEqual([]);
    const forzado = planificarCarga(activas, recortado, { forzar: true });
    expect(forzado.bloqueo).toBeNull();
    expect(forzado.retirados).toHaveLength(30);
  });

  it('no vigila el tamaño cuando hay pocos coches activos y acepta una bajada normal', () => {
    expect(planificarCarga(muchas(10).map((m) => guardada(m)), muchas(2).map((m) => oferta(m))).bloqueo).toBeNull();
    // 40 activos y llegan 30: un 25 % menos es normal (otros concesionarios han alquilado coches)
    const plan = planificarCarga(muchas(40).map((m) => guardada(m)), muchas(30).map((m) => oferta(m)));
    expect(plan.bloqueo).toBeNull();
    expect(plan.retirados).toHaveLength(10);
  });

  it('la huella no depende del orden y cambia si cambia algo', () => {
    const a = [oferta('1111AAA'), oferta('2222BBB')];
    expect(huellaOfertas(a)).toBe(huellaOfertas([...a].reverse()));
    expect(huellaOfertas(a)).not.toBe(huellaOfertas([oferta('1111AAA'), oferta('2222BBB', { 'KM': 5 })]));
    expect(huellaOfertas(a)).not.toBe(huellaOfertas([oferta('1111AAA'), oferta('2222BBB', { 'cuota redrive con iva 24 MESES /10000 KMS AÑO': 1 })]));
  });
});

// Un almacén en memoria que cuenta las escrituras
function almacenEnMemoria(inicial: OfertaRentingGuardada[] = []) {
  const docs = new Map<string, any>(inicial.map((g) => [g.id, { ...g }]));
  const escrituras: Array<{ id: string; datos: Record<string, any> }> = [];
  const almacen: AlmacenRenting = {
    listar: async () => [...docs.values()].map((d) => ({ ...d })),
    guardar: async (id, datos) => { escrituras.push({ id, datos }); docs.set(id, { ...(docs.get(id) || { id }), ...datos }); },
  };
  return { almacen, docs, escrituras };
}
const filas = (matriculas: string[], extra: Record<string, any> = {}) => matriculas.map((m) => filaAyvens({ 'MATRICULA': m, ...extra }));

describe('Aplicar una carga de renting', () => {
  it('la primera carga crea cada coche con su identificador, su estado y sus fotos', async () => {
    const { almacen, docs } = almacenEnMemoria();
    const fotos = new Map([['1111AAA', [{ label: 'Frontal', url: 'https://online.ayvens.es/1.jpg' }]]]);
    const r = await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']), { fichero: 'Stock.csv' }, { fotos, ahora: new Date('2026-11-16T10:00:00Z') });
    expect(r).toMatchObject({ aplicada: true, total: 2, nuevos: 2, actualizados: 0, retirados: 0 });
    expect(docs.get('1111AAA')).toMatchObject({ estado: 'activo', fichero: 'Stock.csv', primera_carga: '2026-11-16T10:00:00.000Z', retirado_en: null });
    expect(docs.get('1111AAA').fotos).toEqual([{ label: 'Frontal', url: 'https://online.ayvens.es/1.jpg' }]);
    expect(docs.get('2222BBB').fotos).toEqual([]);
    expect(docs.get('1111AAA').cuotas).toHaveLength(2);
  });

  it('repetir el mismo fichero no escribe nada', async () => {
    const { almacen, escrituras } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']));
    const antes = escrituras.length;
    const r = await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']));
    expect(r).toMatchObject({ aplicada: true, nuevos: 0, actualizados: 0, retirados: 0, sinCambios: 2 });
    expect(escrituras.length).toBe(antes);
  });

  it('un coche que deja de venir se retira (y no sale en las activas); si vuelve, se reactiva conservando su alta', async () => {
    const { almacen, docs } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']), {}, { ahora: new Date('2026-11-10T08:00:00Z') });
    const retirada = await aplicarCargaRenting(almacen, filas(['1111AAA']), {}, { ahora: new Date('2026-11-11T08:00:00Z') });
    expect(retirada).toMatchObject({ aplicada: true, retirados: 1 });
    expect(docs.get('2222BBB')).toMatchObject({ estado: 'retirado', retirado_en: '2026-11-11T08:00:00.000Z' });
    expect(ofertasActivas([...docs.values()]).map((o) => o.id)).toEqual(['1111AAA']);

    const vuelve = await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']), {}, { ahora: new Date('2026-11-12T08:00:00Z') });
    expect(vuelve.reactivados).toBe(1);
    expect(docs.get('2222BBB')).toMatchObject({ estado: 'activo', retirado_en: null, primera_carga: '2026-11-10T08:00:00.000Z' });
  });

  it('solo escribe los coches que han cambiado y conserva sus fotos', async () => {
    const { almacen, escrituras, docs } = almacenEnMemoria();
    const fotos = new Map([['1111AAA', [{ label: 'Frontal', url: 'a.jpg' }]]]);
    await aplicarCargaRenting(almacen, [...filas(['1111AAA']), ...filas(['2222BBB'])], {}, { fotos });
    escrituras.length = 0;
    const r = await aplicarCargaRenting(almacen, [...filas(['1111AAA'], { 'KM': 99999 }), ...filas(['2222BBB'])]);
    expect(r).toMatchObject({ actualizados: 1, sinCambios: 1 });
    expect(escrituras.map((e) => e.id)).toEqual(['1111AAA']);
    expect(docs.get('1111AAA').km).toBe(99999);
    expect(docs.get('1111AAA').fotos).toEqual([{ label: 'Frontal', url: 'a.jpg' }]);
  });

  it('actualiza las fotos de un coche sin cambios cuando se encuentran otras', async () => {
    const { almacen, docs, escrituras } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(['1111AAA']));
    escrituras.length = 0;
    const r = await aplicarCargaRenting(almacen, filas(['1111AAA']), {}, { fotos: new Map([['1111AAA', [{ label: 'Frontal', url: 'nueva.jpg' }]]]) });
    expect(r.fotosActualizadas).toBe(1);
    expect(escrituras).toEqual([{ id: '1111AAA', datos: { fotos: [{ label: 'Frontal', url: 'nueva.jpg' }] } }]);
    expect(docs.get('1111AAA').fotos[0].url).toBe('nueva.jpg');
  });

  it('un fichero recortado no se aplica: no escribe ni retira nada', async () => {
    const { almacen, escrituras, docs } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(muchas(40)));
    escrituras.length = 0;
    const r = await aplicarCargaRenting(almacen, filas(muchas(5)));
    expect(r.aplicada).toBe(false);
    expect(r.motivo).toMatch(/parece incompleto/);
    expect(r.retirados).toBe(0);
    expect(escrituras).toHaveLength(0);
    expect(ofertasActivas([...docs.values()])).toHaveLength(40);

    const forzada = await aplicarCargaRenting(almacen, filas(muchas(5)), {}, { forzar: true });
    expect(forzada).toMatchObject({ aplicada: true, retirados: 35 });
  });

  it('un fichero vacío o sin matrículas no se aplica', async () => {
    const { almacen, escrituras } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(['1111AAA']));
    escrituras.length = 0;
    expect((await aplicarCargaRenting(almacen, [])).aplicada).toBe(false);
    expect((await aplicarCargaRenting(almacen, [filaAyvens({ 'MATRICULA': '' })])).aplicada).toBe(false);
    expect(escrituras).toHaveLength(0);
  });

  it('las filas sin ninguna cuota no se crean, y un coche activo que deja de traer cuotas se retira', async () => {
    const { almacen, docs } = almacenEnMemoria();
    const SIN = { 'cuota redrive con iva 12 MESES /10000 KMS AÑO': '', 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '' };
    const r1 = await aplicarCargaRenting(almacen, [...filas(['1111AAA', '2222BBB']), filaAyvens({ 'MATRICULA': '3333CCC', ...SIN })]);
    expect(r1).toMatchObject({ aplicada: true, total: 2, nuevos: 2, sinCuotas: 1 });
    expect(docs.has('3333CCC')).toBe(false);

    // 2222BBB deja de traer cuotas: ya no es de renting y se retira
    const r2 = await aplicarCargaRenting(almacen, [...filas(['1111AAA']), filaAyvens({ 'MATRICULA': '2222BBB', ...SIN })]);
    expect(r2).toMatchObject({ aplicada: true, total: 1, retirados: 1, sinCuotas: 1 });
    expect(docs.get('2222BBB').estado).toBe('retirado');
  });

  it('un fichero donde ninguna fila tiene cuotas no se aplica y no retira nada', async () => {
    const { almacen, escrituras, docs } = almacenEnMemoria();
    await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB']));
    escrituras.length = 0;
    const SIN = { 'cuota redrive con iva 12 MESES /10000 KMS AÑO': '', 'cuota redrive con iva 24 MESES /10000 KMS AÑO': '' };
    const r = await aplicarCargaRenting(almacen, filas(['1111AAA', '2222BBB'], SIN));
    expect(r.aplicada).toBe(false);
    expect(r.motivo).toMatch(/ningún coche de renting/);
    expect(r.sinCuotas).toBe(2);
    expect(escrituras).toHaveLength(0);
    expect(ofertasActivas([...docs.values()])).toHaveLength(2);
  });

  it('las activas salen ordenadas por marca, modelo, versión y kilómetros', () => {
    const lista = [
      guardada('1111AAA', 'activo', { 'MARCA': 'SEAT', 'MODELO': 'Ibiza', 'KM': 50 }),
      guardada('2222BBB', 'activo', { 'MARCA': 'AUDI', 'MODELO': 'Q2', 'KM': 90 }),
      guardada('3333CCC', 'activo', { 'MARCA': 'AUDI', 'MODELO': 'Q2', 'KM': 10 }),
      guardada('4444DDD', 'retirado'),
    ];
    expect(ofertasActivas(lista).map((o) => o.id)).toEqual(['3333CCC', '2222BBB', '1111AAA']);
  });
});
