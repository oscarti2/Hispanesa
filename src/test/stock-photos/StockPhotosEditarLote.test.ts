import { describe, it, expect, beforeEach } from 'vitest';
import {
  validarDirLote,
  validarNombreFoto,
  parsePackDir,
  addPackPhotos,
  deletePackPhoto,
  updateStockPackMetadata,
  duplicateStockPack,
  editPackPhoto,
  deleteStockPack,
  uploadStockPackPhotos,
  getPackPhotos,
  cochesQueUsanFoto,
  cochesQueUsanLote,
  clearCustomPackOrderCache,
  clearCustomPackTagsCache,
  invalidateCatalogCache,
} from '../../server/stockPhotosService';

const DIR = 'stock-photos/GENERICAS/TOYOTA/COROLLA TS/TODOS/180H FEEL/BLANCO PERLADO';

// Un bucket de mentira: guarda los ficheros en memoria
function bucketFalso(inicial: Record<string, string> = {}) {
  const ficheros = new Map<string, Buffer>(Object.entries(inicial).map(([k, v]) => [k, Buffer.from(v)]));
  return {
    ficheros,
    async getFiles({ prefix }: { prefix: string }) {
      return [[...ficheros.keys()].filter((n) => n.startsWith(prefix)).map((name) => ({ name }))];
    },
    file(name: string) {
      return {
        name,
        exists: async () => [ficheros.has(name)],
        save: async (data: any) => { ficheros.set(name, Buffer.from(data)); },
        delete: async () => { ficheros.delete(name); },
        download: async () => [ficheros.get(name)],
      };
    },
  } as any;
}

const lote = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${DIR}/${String(i + 1).padStart(2, '0')}_OTRA.jpg`, 'x']));
const nombres = (b: any) => [...b.ficheros.keys()].map((k: string) => k.substring(DIR.length + 1)).sort();

describe('Editar un lote: validaciones', () => {
  it('solo admite carpetas de lotes dentro de stock-photos/GENERICAS', () => {
    expect(validarDirLote(DIR)).toBe(DIR);
    expect(validarDirLote(`${DIR}/`)).toBe(DIR);
    for (const mala of ['', 'stock-photos/GENERICAS', 'stock-photos/GENERICAS/TOYOTA', 'stock-photos/maquetadas/x/y/z', 'informes_carfax/a/b/c',
      'stock-photos/GENERICAS/../../x', 'stock-photos/GENERICAS//TOYOTA/AYGO', '/stock-photos/GENERICAS/TOYOTA/AYGO']) {
      expect(() => validarDirLote(mala)).toThrow();
    }
  });

  it('parsePackDir interpreta correctamente rutas de 5 segmentos con AÑO = TODOS sin desplazar versión ni color', () => {
    expect(parsePackDir(['MAZDA', 'CX 30', 'TODOS', '2.0 E-SKYACTIV-G 110KW', 'GRIS ANTRACITA'])).toEqual({
      marca: 'MAZDA',
      modelo: 'CX 30',
      anio: 'TODOS',
      version: '2.0 E-SKYACTIV-G 110KW',
      color: 'GRIS ANTRACITA',
    });
    expect(parsePackDir(['TOYOTA', 'RAV4', '2019-2022', '220H ADVANCE', 'BLANCO CLASSIC'])).toEqual({
      marca: 'TOYOTA',
      modelo: 'RAV4',
      anio: '2019-2022',
      version: '220H ADVANCE',
      color: 'BLANCO CLASSIC',
    });
  });

  it('solo admite nombres de foto sin carpetas, sin ficheros internos y con extensión de imagen', () => {
    expect(validarNombreFoto('01_DIAGONAL_DELANTERA_DERECHA.JPG')).toBe('01_DIAGONAL_DELANTERA_DERECHA.JPG');
    for (const malo of ['', '../../a.jpg', 'a/b.jpg', 'a\\b.jpg', '_order.json', '_x.jpg', 'datos.json', 'foto', 'a..b.jpg']) {
      expect(() => validarNombreFoto(malo)).toThrow();
    }
  });
});

describe('Añadir fotos a un lote', () => {
  beforeEach(() => { clearCustomPackOrderCache(); invalidateCatalogCache(); });

  it('guarda cada foto como NN_ETIQUETA.ext con un número nuevo y sin pisar las existentes', async () => {
    const b = bucketFalso(lote(16));
    const res = await addPackPhotos(b, DIR, [
      { buffer: Buffer.from('a'), contentType: 'image/jpeg', fileName: 'maletero.jpg', tag: 'MALETERO' },
      { buffer: Buffer.from('b'), contentType: 'image/png', fileName: 'x.png', tag: 'INTERIOR / SALPICADERO' },
    ]);
    expect(res.addedCount).toBe(2);
    expect(res.added).toEqual(['17_MALETERO.jpg', '18_INTERIOR_SALPICADERO.png']);
    expect(nombres(b)).toContain('17_MALETERO.jpg');
    expect(nombres(b)).toHaveLength(18);
    expect(res.photos).toHaveLength(18);
    // las que ya había siguen intactas
    expect(b.ficheros.get(`${DIR}/01_OTRA.jpg`)!.toString()).toBe('x');
  });

  it('numera a partir del mayor número del lote aunque falten huecos', async () => {
    const b = bucketFalso({ [`${DIR}/03_OTRA.jpg`]: 'x', [`${DIR}/20_OTRA.jpg`]: 'x' });
    const res = await addPackPhotos(b, DIR, [{ buffer: Buffer.from('a'), contentType: 'image/jpeg', tag: 'OTRA' }]);
    expect(res.added).toEqual(['21_OTRA.jpg']);
  });

  it('en un lote pequeño empieza en el 06, para que el nombre no se confunda con portada, frontal o trasera', async () => {
    const b = bucketFalso(lote(3));
    const res = await addPackPhotos(b, DIR, [
      { buffer: Buffer.from('a'), contentType: 'image/jpeg', tag: 'OTRA' },
      { buffer: Buffer.from('b'), contentType: 'image/jpeg', tag: 'OTRA' },
    ]);
    expect(res.added).toEqual(['06_OTRA.jpg', '07_OTRA.jpg']);
    // y se siguen viendo como "OTRA", no como frontal ni trasera
    expect(res.photos.filter((p) => p.fileName.startsWith('06') || p.fileName.startsWith('07')).map((p) => p.tag)).toEqual(['OTRA', 'OTRA']);
  });

  it('si el lote tiene un orden guardado, las fotos nuevas van al final de ese orden', async () => {
    const b = bucketFalso({
      ...lote(3),
      [`${DIR}/_order.json`]: JSON.stringify({ dirPath: DIR, orderedFileNames: ['03_OTRA.jpg', '01_OTRA.jpg', '02_OTRA.jpg'] }),
    });
    const res = await addPackPhotos(b, DIR, [{ buffer: Buffer.from('a'), contentType: 'image/jpeg', tag: 'MALETERO' }]);
    expect(res.photos.map((p) => p.fileName)).toEqual(['03_OTRA.jpg', '01_OTRA.jpg', '02_OTRA.jpg', '06_MALETERO.jpg']);
  });

  it('usa el nombre del fichero para la etiqueta si no llega ninguna y la extensión del tipo de imagen', async () => {
    const b = bucketFalso(lote(6));
    const res = await addPackPhotos(b, DIR, [{ buffer: Buffer.from('a'), contentType: 'image/webp', fileName: 'foto_trasera.jpeg' }]);
    expect(res.added).toEqual(['07_TRASERA.webp']);
  });

  it('no escribe nada si la ruta no es de un lote', async () => {
    const b = bucketFalso();
    await expect(addPackPhotos(b, 'stock-photos/maquetadas/x/y/z', [{ buffer: Buffer.from('a'), contentType: 'image/jpeg' }])).rejects.toThrow();
    expect(b.ficheros.size).toBe(0);
  });
});

describe('Eliminar una foto de un lote', () => {
  beforeEach(() => { clearCustomPackOrderCache(); invalidateCatalogCache(); });

  it('borra la foto y devuelve el lote sin ella', async () => {
    const b = bucketFalso(lote(4));
    const res = await deletePackPhoto(b, DIR, '02_OTRA.jpg');
    expect(nombres(b)).toEqual(['01_OTRA.jpg', '03_OTRA.jpg', '04_OTRA.jpg']);
    expect(res.photos.map((p) => p.fileName)).toEqual(['01_OTRA.jpg', '03_OTRA.jpg', '04_OTRA.jpg']);
  });

  it('la quita también del orden guardado y respeta el resto', async () => {
    const b = bucketFalso({
      ...lote(3),
      [`${DIR}/_order.json`]: JSON.stringify({ dirPath: DIR, orderedFileNames: ['03_OTRA.jpg', '01_OTRA.jpg', '02_OTRA.jpg'] }),
    });
    const res = await deletePackPhoto(b, DIR, '01_OTRA.jpg');
    expect(res.photos.map((p) => p.fileName)).toEqual(['03_OTRA.jpg', '02_OTRA.jpg']);
    const orden = JSON.parse(b.ficheros.get(`${DIR}/_order.json`)!.toString());
    expect(orden.orderedFileNames).toEqual(['03_OTRA.jpg', '02_OTRA.jpg']);
  });

  it('falla si la foto no existe y no toca nada si el nombre o la ruta no son válidos', async () => {
    const b = bucketFalso(lote(2));
    await expect(deletePackPhoto(b, DIR, '09_OTRA.jpg')).rejects.toThrow(/no existe/);
    await expect(deletePackPhoto(b, DIR, '../../x.jpg')).rejects.toThrow();
    await expect(deletePackPhoto(b, 'stock-photos/GENERICAS/../x/y/z', '01_OTRA.jpg')).rejects.toThrow();
    expect(b.ficheros.size).toBe(2);
  });
});

describe('Qué coches usan una foto del lote', () => {
  const ruta = `${DIR}/05_TRASERA.jpg`;
  const coche = (id: string, plate: string, urls: string[]) => ({ id, data: () => ({ plate, photos: urls.map((url) => ({ url })) }) });

  it('encuentra los coches cuya ficha guarda la dirección de esa foto, codificada o no', () => {
    const coches = [
      coche('a', '1111AAA', [`/api/gemini/view-image?path=${encodeURIComponent(ruta)}`]),
      coche('b', '2222BBB', [`/api/gemini/view-image?path=${ruta}`]),
      coche('c', '3333CCC', ['/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fotra.jpg']),
      { id: 'd', data: () => ({ plate: '4444DDD' }) },
    ];
    expect(cochesQueUsanFoto(coches, ruta)).toEqual([{ id: 'a', plate: '1111AAA' }, { id: 'b', plate: '2222BBB' }]);
  });

  it('no confunde fotos con nombres parecidos', () => {
    const coches = [coche('a', '1111AAA', [`/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/105_TRASERA.jpg`)}`])];
    expect(cochesQueUsanFoto(coches, ruta)).toEqual([]);
  });
});

describe('Editar metadatos, duplicar lote y editar fotos del set', () => {
  beforeEach(() => {
    clearCustomPackOrderCache();
    clearCustomPackTagsCache();
    invalidateCatalogCache();
  });

  it('updateStockPackMetadata mueve todas las fotos, _order.json y _tags.json al nuevo lote', async () => {
    const b = bucketFalso({
      ...lote(2),
      [`${DIR}/_order.json`]: JSON.stringify({ dirPath: DIR, orderedFileNames: ['02_OTRA.jpg', '01_OTRA.jpg'] }),
      [`${DIR}/_tags.json`]: JSON.stringify({ dirPath: DIR, tags: { '01_OTRA.jpg': 'INTERIOR / SALPICADERO' } }),
    });

    const res = await updateStockPackMetadata(b, DIR, {
      marca: 'toyota',
      modelo: 'corolla ts',
      anio: '2024',
      version: '180h style',
      color: 'gris grafito',
    });

    const NEW_DIR = 'stock-photos/GENERICAS/TOYOTA/COROLLA TS/2024/180H STYLE/GRIS GRAFITO';
    expect(res.dirPath).toBe(NEW_DIR);
    expect(res.movedCount).toBe(2);
    expect(b.ficheros.has(`${DIR}/01_OTRA.jpg`)).toBe(false);
    expect(b.ficheros.has(`${NEW_DIR}/01_OTRA.jpg`)).toBe(true);
    expect(b.ficheros.has(`${NEW_DIR}/02_OTRA.jpg`)).toBe(true);
    expect(res.photos.map((p) => p.fileName)).toEqual(['02_OTRA.jpg', '01_OTRA.jpg']);
    expect(res.photos.find((p) => p.fileName === '01_OTRA.jpg')?.tag).toBe('INTERIOR / SALPICADERO');
  });

  it('updateStockPackMetadata falla con LOTE_YA_EXISTE si el lote destino ya tiene fotos', async () => {
    const DEST = 'stock-photos/GENERICAS/TOYOTA/COROLLA TS/2024/180H STYLE/ROJO';
    const b = bucketFalso({
      ...lote(2),
      [`${DEST}/01_OTRA.jpg`]: 'y',
    });

    await expect(
      updateStockPackMetadata(b, DIR, {
        marca: 'TOYOTA',
        modelo: 'COROLLA TS',
        anio: '2024',
        version: '180H STYLE',
        color: 'ROJO',
      })
    ).rejects.toMatchObject({ code: 'LOTE_YA_EXISTE' });
  });

  it('duplicateStockPack clona fotos, orden y etiquetas dejando intacto el lote original', async () => {
    const b = bucketFalso({
      ...lote(2),
      [`${DIR}/_order.json`]: JSON.stringify({ dirPath: DIR, orderedFileNames: ['02_OTRA.jpg', '01_OTRA.jpg'] }),
      [`${DIR}/_tags.json`]: JSON.stringify({ dirPath: DIR, tags: { '01_OTRA.jpg': 'MALETERO' } }),
    });

    const res = await duplicateStockPack(b, DIR, {
      marca: 'TOYOTA',
      modelo: 'COROLLA TS',
      anio: 'TODOS',
      version: '180H FEEL INTERIOR CUERO',
      color: 'BLANCO PERLADO',
    });

    const DUP_DIR = 'stock-photos/GENERICAS/TOYOTA/COROLLA TS/TODOS/180H FEEL INTERIOR CUERO/BLANCO PERLADO';
    expect(res.dirPath).toBe(DUP_DIR);
    expect(res.copiedCount).toBe(2);
    // Origen sigue intacto
    expect(b.ficheros.has(`${DIR}/01_OTRA.jpg`)).toBe(true);
    // Destino tiene las copias y preserva orden y etiquetas
    expect(b.ficheros.has(`${DUP_DIR}/01_OTRA.jpg`)).toBe(true);
    expect(res.photos.map((p) => p.fileName)).toEqual(['02_OTRA.jpg', '01_OTRA.jpg']);
    expect(res.photos.find((p) => p.fileName === '01_OTRA.jpg')?.tag).toBe('MALETERO');
  });

  it('editPackPhoto sustituye la imagen y/o persiste la etiqueta personalizada incluso en fotos 01_', async () => {
    const b = bucketFalso({ [`${DIR}/01_FRONTAL.jpg`]: 'old-bytes', [`${DIR}/02_TRASERA.jpg`]: 'rear' });

    const res = await editPackPhoto(b, DIR, '01_FRONTAL.jpg', {
      buffer: Buffer.from('new-bytes'),
      contentType: 'image/jpeg',
      newTag: 'INTERIOR / SALPICADERO',
    });

    expect(b.ficheros.get(`${DIR}/01_FRONTAL.jpg`)!.toString()).toBe('new-bytes');
    expect(res.photos[0].tag).toBe('INTERIOR / SALPICADERO');
  });

  it('uploadStockPackPhotos guarda el orden inicial empezando por la foto #1 marcada con estrella', async () => {
    const b = bucketFalso();
    await uploadStockPackPhotos(b, {
      marca: 'TOYOTA',
      modelo: 'YARIS',
      anio: '2024',
      version: 'STYLE',
      color: 'ROJO',
      files: [
        { fileName: '01_FRONTAL.jpg', buffer: Buffer.from('star'), contentType: 'image/jpeg', tag: 'FRONTAL' },
        { fileName: '02_DIAGONAL_DELANTERA_DERECHA.jpg', buffer: Buffer.from('ddd'), contentType: 'image/jpeg', tag: 'DIAGONAL DELANTERA DERECHA' },
      ],
    });

    const photos = await getPackPhotos(b, 'stock-photos/GENERICAS/TOYOTA/YARIS/2024/STYLE/ROJO', false);
    expect(photos[0].fileName).toBe('01_FRONTAL.jpg');
    expect(photos[0].tag).toBe('FRONTAL');
  });

  it('deleteStockPack elimina todas las imágenes, _order.json y _tags.json del lote y rechaza lotes inexistentes o rutas inválidas', async () => {
    const b = bucketFalso({
      ...lote(3),
      [`${DIR}/_order.json`]: JSON.stringify({ dirPath: DIR, orderedFileNames: ['01_OTRA.jpg'] }),
      [`${DIR}/_tags.json`]: JSON.stringify({ dirPath: DIR, tags: { '01_OTRA.jpg': 'FRONTAL' } }),
      'stock-photos/GENERICAS/TOYOTA/YARIS/TODOS/BASE/ROJO/01_OTRA.jpg': 'keep-other-pack',
    });

    const res = await deleteStockPack(b, DIR);
    expect(res.dirPath).toBe(DIR);
    expect(res.deletedCount).toBe(3);
    expect([...b.ficheros.keys()]).toEqual(['stock-photos/GENERICAS/TOYOTA/YARIS/TODOS/BASE/ROJO/01_OTRA.jpg']);

    await expect(deleteStockPack(b, DIR)).rejects.toThrow(/no existe/);
    await expect(deleteStockPack(b, 'stock-photos/GENERICAS/../bad/a/b/c')).rejects.toThrow();
  });

  it('cochesQueUsanLote detecta vehículos que referencian fotos del lote en photos, maquetadas o exposition_photos', () => {
    const coches = [
      { id: 'c1', data: () => ({ plate: '1111AAA', maquetadas: [{ stockPackPath: DIR, url: '/other' }] }) },
      { id: 'c2', data: () => ({ plate: '2222BBB', exposition_photos: [{ url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/02_OTRA.jpg`)}` }] }) },
      { id: 'c3', data: () => ({ plate: '3333CCC', exposition_photos: [{ url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fabc.jpg' }] }) },
    ];
    expect(cochesQueUsanLote(coches, DIR)).toEqual([
      { id: 'c1', plate: '1111AAA' },
      { id: 'c2', plate: '2222BBB' },
    ]);
  });
});
