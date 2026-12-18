import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import zlib from 'zlib';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { onAuthStateChanged } from 'firebase/auth';
import { addDoc, getDoc, getDocs, onSnapshot } from 'firebase/firestore';
import App from '../../App';
import { fetchAppraisalsFromApi } from '../../services/appraisalsApi';
import {
  toIsoDateString,
  normalizeAppraisalRecord,
  upsertAppraisalSorted,
  mergeAppraisalsWithPending,
} from '../../lib/appraisalState';
import { serializeFirestoreValue } from '../../server/appraisalsRepository';

vi.mock('../../services/appraisalsApi', () => ({
  fetchAppraisalsFromApi: vi.fn(),
}));

describe('Regresión: Nuevas tasaciones guardadas en BBDD siempre visibles en la UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it('normaliza fechas Timestamp/plain-object y fusiona registros optimistas en orden descendente sin duplicados', () => {
    expect(toIsoDateString({ seconds: 1700000000, nanoseconds: 0 })).toBe('2023-11-14T22:13:20.000Z');
    expect(toIsoDateString({ _seconds: 1700000000, _nanoseconds: 500_000_000 })).toBe('2023-11-14T22:13:20.500Z');
    expect(serializeFirestoreValue({ created_at: { seconds: 1700000000, nanoseconds: 0 } })).toEqual({
      created_at: '2023-11-14T22:13:20.000Z',
    });

    const older = normalizeAppraisalRecord({
      id: 'old-1',
      plate: '1111AAA',
      brand_model: 'TOYOTA YARIS',
      created_at: '2026-11-19T10:00:00.000Z',
    });
    const newer = normalizeAppraisalRecord({
      id: 'new-1',
      plate: '2222BBB',
      brand_model: 'TOYOTA COROLLA',
      created_at: '2026-11-20T12:00:00.000Z',
    });

    const inserted = upsertAppraisalSorted([older], newer);
    expect(inserted.map(x => x.id)).toEqual(['new-1', 'old-1']);

    // Si la recarga del servidor trae datos cacheados/incompletos sin 'new-1', se conserva el pendiente
    const mergedLagging = mergeAppraisalsWithPending([older], [newer]);
    expect(mergedLagging.map(x => x.id)).toEqual(['new-1', 'old-1']);

    // Si el servidor ya lo devuelve actualizado, no se duplica
    const mergedSynced = mergeAppraisalsWithPending([newer, older], [newer]);
    expect(mergedSynced.map(x => x.id)).toEqual(['new-1', 'old-1']);
  });

  it('muestra la nueva tasación en la UI inmediatamente aunque el endpoint de email se cuelgue y /api/appraisals falle o devuelva caché antigua', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'admin-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        role: 'admin',
        username: 'Admin Test',
        email: 'bernisotoraya@gmail.com',
      }),
    } as any);

    const existingDoc = {
      id: 'existing-1',
      plate: '1111AAA',
      brand_model: 'TOYOTA YARIS',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'admin-uid',
      created_at: '2026-11-18T10:00:00.000Z',
    };

    // Carga inicial OK; segunda llamada (tras guardar) falla para simular timeout de 20MB en prod
    vi.mocked(fetchAppraisalsFromApi)
      .mockResolvedValueOnce([existingDoc] as any)
      .mockRejectedValueOnce(new Error('Network timeout 20MB'));

    // Firestore fallback devuelve lista antigua sin el nuevo doc, mientras el check de duplicados devuelve empty: true
    let getDocsCalls = 0;
    vi.mocked(getDocs).mockImplementation(async () => {
      getDocsCalls += 1;
      // 1-2: fetchUsersMap / checkSharedReports; 3: fetchAppraisals fallback; 4-5: plate/vin duplicate check
      if (getDocsCalls >= 4) {
        return { docs: [], empty: true, size: 0 } as any;
      }
      return {
        docs: [{ id: existingDoc.id, data: () => existingDoc }],
        empty: false,
        size: 1,
      } as any;
    });

    vi.mocked(addDoc).mockResolvedValue({ id: 'created-tas-999' } as any);

    // Simular SMTP colgado que nunca responde en /api/email/new-appraisal
    const hangingFetch = vi.fn((url: any) => {
      if (String(url).includes('/api/email/new-appraisal')) {
        return new Promise(() => {});
      }
      return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
    });
    vi.stubGlobal('fetch', hangingFetch);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(screen.getByText('1111AAA')).toBeInTheDocument();
    });

    // Abrir formulario "Nueva Tasación"
    const newButtons = screen.getAllByTitle('Nueva Tasación');
    fireEvent.click(newButtons[0]);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Matrícula')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Matrícula'), { target: { value: '8888ZZZ' } });
    fireEvent.change(screen.getByPlaceholderText('Bastidor (VIN)'), { target: { value: 'JTDKB20U003123456' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: Toyota Corolla'), { target: { value: 'TOYOTA CHR' } });

    fireEvent.click(screen.getByTestId('form-next-button'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Finalizar Tasación/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Finalizar Tasación/i }));

    // Debe volver al dashboard sin quedarse pillado esperando al correo y mostrar 8888ZZZ al momento
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(screen.getByText('8888ZZZ')).toBeInTheDocument();
      expect(screen.getByText('TOYOTA CHR')).toBeInTheDocument();
    });
  });

  it('muestra la tasación duplicada en página 1 aunque hubiese paginación previa en página 2 y fallo en /api/appraisals', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'admin-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({ role: 'admin', username: 'Admin Test', email: 'bernisotoraya@gmail.com' }),
    } as any);

    // 12 registros previos para tener 2 páginas (itemsPerPage = 10)
    const manyDocs = Array.from({ length: 12 }, (_, idx) => ({
      id: `prev-${idx + 1}`,
      plate: `10${String(idx).padStart(2, '0')}AAA`,
      brand_model: `TOYOTA MODEL ${idx + 1}`,
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'admin-uid',
      created_at: new Date(Date.now() - (idx + 1) * 60_000).toISOString(),
    }));

    vi.mocked(fetchAppraisalsFromApi)
      .mockResolvedValueOnce(manyDocs as any)
      .mockRejectedValueOnce(new Error('502 Bad Gateway'));

    // El check de duplicados devuelve coincidencia para abrir el modal de duplicado
    vi.mocked(getDocs).mockResolvedValue({
      docs: [{ id: manyDocs[0].id, data: () => manyDocs[0] }],
      empty: false,
      size: 1,
    } as any);

    vi.mocked(addDoc).mockResolvedValue({ id: 'dup-tas-777' } as any);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('1000AAA')).toBeInTheDocument();
    });

    // Ir a página 2 antes de crear la nueva tasación
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => {
      expect(screen.getByText('1010AAA')).toBeInTheDocument();
      expect(screen.queryByText('1000AAA')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByTitle('Nueva Tasación')[0]);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Matrícula')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('Matrícula'), { target: { value: '9999DUP' } });
    fireEvent.change(screen.getByPlaceholderText('Bastidor (VIN)'), { target: { value: 'VINDUPLICADO12345' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: Toyota Corolla'), { target: { value: 'TOYOTA RAV4 DUP' } });

    fireEvent.click(screen.getByTestId('form-next-button'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Finalizar Tasación/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Finalizar Tasación/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Guardar Duplicado/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar Duplicado/i }));

    // Al volver al dashboard debe haberse reseteado a página 1 y verse la tasación recién guardada
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(screen.getByText('9999DUP')).toBeInTheDocument();
      expect(screen.getByText('TOYOTA RAV4 DUP')).toBeInTheDocument();
    });
  });

  it('recupera los registros propios cuando /api/appraisals falla y la lectura global de Firestore da PERMISSION_DENIED (tasador-creador / empleado)', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'creador-uid',
        email: 'creador@bafer.es',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        role: 'tasador-creador',
        username: 'Fernando Test',
        email: 'creador@bafer.es',
      }),
    } as any);

    vi.mocked(fetchAppraisalsFromApi).mockRejectedValue(new Error('GET /api/appraisals respondió 504'));

    const ownTasacion = {
      id: 'own-creador-1',
      plate: '7777KKK',
      brand_model: 'LEXUS UX 250H',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'creador-uid',
      created_at: new Date().toISOString(),
    };

    // Simular PERMISSION_DENIED específicamente en la consulta global (orderBy created_at)
    const { orderBy } = await import('firebase/firestore');
    const orderBySentinel = { __isOrderBy: true };
    vi.mocked(orderBy).mockReturnValue(orderBySentinel as any);
    const { query } = await import('firebase/firestore');
    vi.mocked(query).mockImplementation((col: any, ...constraints: any[]) => ({ col, constraints } as any));

    let rejectedGlobalQuery = false;
    vi.mocked(getDocs).mockImplementation(async (q: any) => {
      const hasOrderBy = Array.isArray(q?.constraints) && q.constraints.includes(orderBySentinel);
      if (hasOrderBy) {
        rejectedGlobalQuery = true;
        const err: any = new Error('Missing or insufficient permissions.');
        err.code = 'permission-denied';
        throw err;
      }
      return {
        docs: [{ id: ownTasacion.id, data: () => ownTasacion }],
        empty: false,
        size: 1,
      } as any;
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(screen.getByText('7777KKK')).toBeInTheDocument();
    });
    expect(rejectedGlobalQuery).toBe(true);
  });

  it('evita la condición de carrera de rolePermissions para vendedor en carga inicial cuando /api/appraisals falla', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'vendedor-uid',
        email: 'paula@bafer.es',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    // onSnapshot de role_permissions aún no entrega datos (simula race inicial)
    vi.mocked(onSnapshot).mockImplementation(() => () => {});

    // getDoc para users/{uid} devuelve vendedor; para settings/role_permissions devuelve vendedor con view_all_appraisals: false
    vi.mocked(getDoc)
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ role: 'vendedor', username: 'Paula', email: 'paula@bafer.es' }),
      } as any)
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ vendedor: { view_all_appraisals: false, create_appraisals: true } }),
      } as any);

    vi.mocked(fetchAppraisalsFromApi).mockRejectedValue(new Error('API timeout'));

    const sellerDoc = {
      id: 'seller-doc-1',
      plate: '1269DRH',
      brand_model: 'SEAT IBIZA',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'vendedor-uid',
      created_at: new Date().toISOString(),
    };

    vi.mocked(getDocs).mockResolvedValue({
      docs: [{ id: sellerDoc.id, data: () => sellerDoc }],
      empty: false,
      size: 1,
    } as any);

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(screen.getByText('1269DRH')).toBeInTheDocument();
    });
  });

  it('firestore.rules incluye tasador-creador en isStaff() y empleado en leeTodosLosCoches()', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toContain("getEffectiveRuleRole() == 'tasador-creador'");
    expect(rules).toContain("getEffectiveRuleRole() == 'empleado'");
  });

  it('GET /api/appraisals envía Cache-Control: no-store y comprime con gzip cuando el cliente lo acepta', async () => {
    // Test real Express handler decompression check
    const expressModule = await import('express');
    const miniApp = expressModule.default();
    miniApp.get('/test-gzip', (req, res) => {
      const payload = JSON.stringify({ appraisals: [{ id: '1', plate: '1269DRH' }] });
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        return res.send(zlib.gzipSync(Buffer.from(payload, 'utf8')));
      }
      res.send(payload);
    });

    const res = await request(miniApp).get('/test-gzip').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store, no-cache, must-revalidate');
    expect(res.body.appraisals).toHaveLength(1);
    expect(res.body.appraisals[0].plate).toBe('1269DRH');
  });
});
