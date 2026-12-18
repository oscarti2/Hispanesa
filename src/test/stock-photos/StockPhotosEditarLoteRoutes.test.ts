// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import admin from 'firebase-admin';

let mockUserRole = 'admin';

const DIR = 'stock-photos/GENERICAS/TOYOTA/COROLLA TS/TODOS/180H FEEL/BLANCO PERLADO';
const FOTO_USADA = '05_DIAGONAL_TRASERA_DERECHA.jpg';
const FOTO_LIBRE = '09_OTRA.jpg';

// Un coche que usa la foto 05 tal cual (la dirección guardada en su ficha lleva la ruta codificada)
const mockCoches = [
  {
    id: 'coche-1',
    plate: '1234ABC',
    photos: [{ id: 'f1', url: `/api/gemini/view-image?path=${encodeURIComponent(`${DIR}/${FOTO_USADA}`)}` }],
  },
  { id: 'coche-2', plate: '5678DEF', photos: [{ id: 'f2', url: '/api/gemini/view-image?path=stock-photos%2Fmaquetadas%2Fotra.jpg' }] },
];

const mockDbInstance = {
  collection: (colName: string): any => {
    if (colName === 'users') {
      return {
        doc: (id: string) => ({
          get: async () => ({ exists: id === 'mock-user-id', id, data: () => ({ role: mockUserRole }) }),
        }),
      };
    }
    if (colName === 'appraisals') {
      return {
        get: async () => ({ docs: mockCoches.map((c) => ({ id: c.id, data: () => c })) }),
        where: () => ({ get: async () => ({ docs: [] }) }),
        doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async () => ({}) }),
      };
    }
    return {
      doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async () => ({}) }),
    };
  },
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockDbInstance,
  FieldValue: { serverTimestamp: () => 'mock-timestamp' },
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
}));

const fotosDevueltas = [{ fileName: '01_X.jpg', path: `${DIR}/01_X.jpg`, url: '/u', index: 1, tag: 'OTRA' }];

vi.mock('../../server/stockPhotosService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/stockPhotosService')>();
  return {
    ...actual,
    addPackPhotos: vi.fn(async (_b: any, dirPath: string, files: any[]) => ({
      dirPath,
      addedCount: files.length,
      added: files.map((_f, i) => `${10 + i}_OTRA.jpg`),
      photos: fotosDevueltas,
    })),
    deletePackPhoto: vi.fn(async (_b: any, dirPath: string) => ({ dirPath, photos: fotosDevueltas })),
    updateStockPackMetadata: vi.fn(async (_b: any, dirPath: string, params: any) => ({
      oldDirPath: dirPath,
      dirPath: `stock-photos/GENERICAS/${params.marca}/${params.modelo}/${params.anio || 'TODOS'}/${params.version}/${params.color}`,
      movedCount: 1,
      pack: {
        id: 'updated',
        dirPath: `stock-photos/GENERICAS/${params.marca}/${params.modelo}/${params.anio || 'TODOS'}/${params.version}/${params.color}`,
        marca: params.marca,
        modelo: params.modelo,
        anio: params.anio || 'TODOS',
        version: params.version,
        color: params.color,
        photoCount: 1,
        samplePhotoUrl: '/u',
      },
      photos: fotosDevueltas,
    })),
    duplicateStockPack: vi.fn(async (_b: any, sourceDirPath: string, params: any) => ({
      sourceDirPath,
      dirPath: `stock-photos/GENERICAS/${params.marca}/${params.modelo}/${params.anio || 'TODOS'}/${params.version}/${params.color}`,
      copiedCount: 1,
      pack: {
        id: 'dup',
        dirPath: `stock-photos/GENERICAS/${params.marca}/${params.modelo}/${params.anio || 'TODOS'}/${params.version}/${params.color}`,
        marca: params.marca,
        modelo: params.modelo,
        anio: params.anio || 'TODOS',
        version: params.version,
        color: params.color,
        photoCount: 1,
        samplePhotoUrl: '/u',
      },
      photos: fotosDevueltas,
    })),
    editPackPhoto: vi.fn(async (_b: any, dirPath: string, fileName: string) => ({
      dirPath,
      fileName,
      photos: fotosDevueltas,
    })),
    deleteStockPack: vi.fn(async (_b: any, dirPath: string) => ({
      dirPath,
      deletedCount: 3,
    })),
  };
});

const service = await import('../../server/stockPhotosService');
const { app } = await import('../../../server');

const conSesion = (r: request.Test) => r.set('Authorization', 'Bearer mock-token');

describe('Editar un lote de fotos de stock: añadir y eliminar fotos', () => {
  beforeEach(() => {
    mockUserRole = 'admin';
    vi.clearAllMocks();
    vi.spyOn(admin.auth(), 'verifyIdToken').mockResolvedValue({ uid: 'mock-user-id', email: 'user@bafer.local' } as any);
  });

  it('rechaza sin sesión (401) y a quien no es administrador (403)', async () => {
    for (const ruta of ['/api/stock-photos/add-photos', '/api/stock-photos/delete-photo']) {
      expect((await request(app).post(ruta).send({})).status).toBe(401);
      for (const role of ['tasador', 'vendedor', 'financiero']) {
        mockUserRole = role;
        const res = await conSesion(request(app).post(ruta)).send({ dirPath: DIR, fileName: FOTO_LIBRE, files: [{ base64: 'data:image/jpeg;base64,abc' }] });
        expect(res.status).toBe(403);
      }
    }
    expect(service.addPackPhotos).not.toHaveBeenCalled();
    expect(service.deletePackPhoto).not.toHaveBeenCalled();
  });

  it('rechaza rutas fuera de stock-photos/GENERICAS o con ".."', async () => {
    for (const dirPath of ['stock-photos/maquetadas/x', 'stock-photos/GENERICAS/../../otro', 'informes_carfax/abc', '']) {
      const add = await conSesion(request(app).post('/api/stock-photos/add-photos')).send({ dirPath, files: [{ base64: 'data:image/jpeg;base64,abc' }] });
      expect(add.status).toBe(400);
      const del = await conSesion(request(app).post('/api/stock-photos/delete-photo')).send({ dirPath, fileName: FOTO_LIBRE });
      expect(del.status).toBe(400);
    }
    expect(service.addPackPhotos).not.toHaveBeenCalled();
    expect(service.deletePackPhoto).not.toHaveBeenCalled();
  });

  it('delete-photo: rechaza nombres con carpetas, ficheros internos o sin extensión de imagen', async () => {
    for (const fileName of ['../../01.jpg', 'sub/01.jpg', '_order.json', 'datos.json', '']) {
      const res = await conSesion(request(app).post('/api/stock-photos/delete-photo')).send({ dirPath: DIR, fileName });
      expect(res.status).toBe(400);
    }
    expect(service.deletePackPhoto).not.toHaveBeenCalled();
  });

  it('delete-photo: si un coche usa la foto, avisa (409) con sus matrículas y no la borra', async () => {
    const res = await conSesion(request(app).post('/api/stock-photos/delete-photo')).send({ dirPath: DIR, fileName: FOTO_USADA });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('FOTO_EN_USO');
    expect(res.body.count).toBe(1);
    expect(res.body.usedBy).toEqual([{ id: 'coche-1', plate: '1234ABC' }]);
    expect(service.deletePackPhoto).not.toHaveBeenCalled();
  });

  it('delete-photo: con force la borra aunque la usen, y una foto que nadie usa se borra sin avisar', async () => {
    const forzada = await conSesion(request(app).post('/api/stock-photos/delete-photo')).send({ dirPath: DIR, fileName: FOTO_USADA, force: true });
    expect(forzada.status).toBe(200);
    expect(forzada.body.success).toBe(true);
    expect(service.deletePackPhoto).toHaveBeenCalledWith(expect.anything(), DIR, FOTO_USADA);

    vi.clearAllMocks();
    const libre = await conSesion(request(app).post('/api/stock-photos/delete-photo')).send({ dirPath: DIR, fileName: FOTO_LIBRE });
    expect(libre.status).toBe(200);
    expect(service.deletePackPhoto).toHaveBeenCalledWith(expect.anything(), DIR, FOTO_LIBRE);
  });

  it('add-photos: añade las imágenes válidas y descarta lo que no es imagen', async () => {
    const res = await conSesion(request(app).post('/api/stock-photos/add-photos')).send({
      dirPath: DIR,
      files: [
        { base64: 'data:image/jpeg;base64,/9j/4AAQ', fileName: 'a.jpg', tag: 'MALETERO' },
        { base64: 'data:application/pdf;base64,JVBERi0=', fileName: 'b.pdf' },
        { base64: 'data:image/png;base64,iVBORw0K', fileName: 'c.png' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.addedCount).toBe(2);
    const [, dir, archivos] = (service.addPackPhotos as any).mock.calls[0];
    expect(dir).toBe(DIR);
    expect(archivos.map((f: any) => f.contentType)).toEqual(['image/jpeg', 'image/png']);
    expect(archivos[0].tag).toBe('MALETERO');
    expect(Buffer.isBuffer(archivos[0].buffer)).toBe(true);
  });

  it('add-photos: pide al menos una imagen', async () => {
    const sin = await conSesion(request(app).post('/api/stock-photos/add-photos')).send({ dirPath: DIR, files: [] });
    expect(sin.status).toBe(400);
    const soloPdf = await conSesion(request(app).post('/api/stock-photos/add-photos')).send({ dirPath: DIR, files: [{ base64: 'data:application/pdf;base64,JVBERi0=' }] });
    expect(soloPdf.status).toBe(400);
    expect(service.addPackPhotos).not.toHaveBeenCalled();
  });

  it('update-pack, duplicate-pack y edit-photo exigen sesión admin (401/403) y validan rutas', async () => {
    for (const ruta of ['/api/stock-photos/update-pack', '/api/stock-photos/duplicate-pack', '/api/stock-photos/edit-photo']) {
      expect((await request(app).post(ruta).send({})).status).toBe(401);
      mockUserRole = 'vendedor';
      expect((await conSesion(request(app).post(ruta)).send({ dirPath: DIR, sourceDirPath: DIR })).status).toBe(403);
      mockUserRole = 'admin';
    }

    const badUpd = await conSesion(request(app).post('/api/stock-photos/update-pack')).send({
      dirPath: 'stock-photos/GENERICAS/../bad',
      marca: 'TOYOTA',
      modelo: 'AYGO',
      version: 'LIKE',
      color: 'ROJO',
    });
    expect(badUpd.status).toBe(400);

    const badEdit = await conSesion(request(app).post('/api/stock-photos/edit-photo')).send({
      dirPath: DIR,
      fileName: '../../evil.jpg',
      newTag: 'FRONTAL',
    });
    expect(badEdit.status).toBe(400);
  });

  it('update-pack, duplicate-pack y edit-photo funcionan correctamente para admin', async () => {
    const upd = await conSesion(request(app).post('/api/stock-photos/update-pack')).send({
      dirPath: DIR,
      marca: 'TOYOTA',
      modelo: 'COROLLA TS',
      anio: '2024',
      version: '180H STYLE',
      color: 'ROJO',
    });
    expect(upd.status).toBe(200);
    expect(upd.body.success).toBe(true);
    expect(service.updateStockPackMetadata).toHaveBeenCalledTimes(1);

    const dup = await conSesion(request(app).post('/api/stock-photos/duplicate-pack')).send({
      sourceDirPath: DIR,
      marca: 'TOYOTA',
      modelo: 'COROLLA TS',
      anio: 'TODOS',
      version: '180H FEEL INTERIOR',
      color: 'BLANCO PERLADO',
    });
    expect(dup.status).toBe(200);
    expect(dup.body.copiedCount).toBe(1);
    expect(service.duplicateStockPack).toHaveBeenCalledTimes(1);

    const edit = await conSesion(request(app).post('/api/stock-photos/edit-photo')).send({
      dirPath: DIR,
      fileName: FOTO_LIBRE,
      base64: 'data:image/jpeg;base64,/9j/4AAQ',
      newTag: 'INTERIOR / SALPICADERO',
    });
    expect(edit.status).toBe(200);
    expect(service.editPackPhoto).toHaveBeenCalledWith(
      expect.anything(),
      DIR,
      FOTO_LIBRE,
      expect.objectContaining({
        newTag: 'INTERIOR / SALPICADERO',
        contentType: 'image/jpeg',
      })
    );
  });

  it('delete-pack exige rol admin (401/403), valida dirPath (400), avisa si está en uso (409) y borra con force', async () => {
    // Sin sesión -> 401
    expect((await request(app).post('/api/stock-photos/delete-pack').send({ dirPath: DIR })).status).toBe(401);

    // Roles sin permisos -> 403
    for (const role of ['tasador', 'vendedor', 'financiero']) {
      mockUserRole = role;
      expect((await conSesion(request(app).post('/api/stock-photos/delete-pack')).send({ dirPath: DIR })).status).toBe(403);
    }
    expect(service.deleteStockPack).not.toHaveBeenCalled();

    // Admin con ruta inválida -> 400
    mockUserRole = 'admin';
    expect(
      (await conSesion(request(app).post('/api/stock-photos/delete-pack')).send({ dirPath: 'stock-photos/GENERICAS/../evil/x/y' })).status
    ).toBe(400);

    // Lote en uso por mockCoches (coche-1 usa FOTO_USADA dentro de DIR) -> 409 LOTE_EN_USO sin force
    const inUseRes = await conSesion(request(app).post('/api/stock-photos/delete-pack')).send({ dirPath: DIR });
    expect(inUseRes.status).toBe(409);
    expect(inUseRes.body.code).toBe('LOTE_EN_USO');
    expect(inUseRes.body.usedBy).toEqual([{ id: 'coche-1', plate: '1234ABC' }]);
    expect(service.deleteStockPack).not.toHaveBeenCalled();

    // Con force: true -> 200 y elimina
    const forceRes = await conSesion(request(app).post('/api/stock-photos/delete-pack')).send({ dirPath: DIR, force: true });
    expect(forceRes.status).toBe(200);
    expect(forceRes.body.deletedCount).toBe(3);
    expect(service.deleteStockPack).toHaveBeenCalledWith(expect.anything(), DIR);
  });
});
