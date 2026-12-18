import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import App from '../../App';
import {
  fetchAppraisalsFromApi,
  fetchAppraisalsPageFromApi,
} from '../../services/appraisalsApi';

vi.mock('../../services/appraisalsApi', () => ({
  fetchAppraisalsFromApi: vi.fn(),
  fetchAppraisalsPageFromApi: vi.fn(),
}));

vi.mock('../../components/ReportsModule', () => ({
  default: ({ appraisals }: { appraisals: any[] }) => (
    <div data-testid="reports-module-mock">
      Informes listos ({appraisals.length} registros): {appraisals.map(a => a.plate).join(',')}
    </div>
  ),
}));

const makePageResponse = (items: any[]) => ({
  appraisals: items,
  total: 25,
  page: 1,
  pageSize: 10,
  totalPages: 3,
  paginated: true as const,
  counts: {
    filteredTotal: 25,
    monthFilteredTotal: 25,
    cochesAyvensEnStock: 0,
    tabs: {
      appraisals: 25,
      compras: 0,
      ald: 0,
      renting: 0,
      totalVisible: 25,
    },
  },
  filterOptions: {
    brands: [],
    models: [],
    concesionarios: [],
    sociedades: [],
    origenes: [],
    estadosCoche: [],
    portalStatuses: [],
    estadosVenta: [],
    vendedores: [],
    appraisers: [],
    statuses: [],
  },
});

describe('Regresión: Pestaña Informes con paginación de servidor activa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    }));
    vi.mocked(doc).mockImplementation(((_db: any, ...segments: string[]) => ({
      path: segments.join('/'),
    })) as any);
    vi.mocked(where).mockImplementation(((field: string, op: string, value: any) => ({
      field,
      op,
      value,
    })) as any);
    vi.mocked(query).mockImplementation(((col: any, ...constraints: any[]) => ({
      col,
      _filters: constraints,
    })) as any);
    vi.mocked(onSnapshot).mockImplementation((_ref: any, cb: any) => {
      if (typeof cb === 'function') {
        cb({ exists: () => false, data: () => ({}), docs: [] });
      }
      return () => {};
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it('completa la carga de datos para Informes sin quedarse bloqueado en "Cargando datos completos para informes..."', async () => {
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

    vi.mocked(getDocs).mockResolvedValue({ docs: [], empty: true, size: 0 } as any);

    const pageItem = {
      id: 'pag-1',
      plate: '1111AAA',
      brand_model: 'TOYOTA YARIS',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'admin-uid',
      created_at: '2026-11-25T10:00:00.000Z',
    };
    const fullItems = [
      pageItem,
      {
        id: 'pag-2',
        plate: '2222BBB',
        brand_model: 'LEXUS UX',
        car_type: 'COMPRA',
        status: 'comprado',
        bought: true,
        userId: 'other-uid',
        created_at: '2026-11-24T10:00:00.000Z',
      },
    ];

    vi.mocked(fetchAppraisalsPageFromApi).mockResolvedValue(makePageResponse([pageItem]));
    vi.mocked(fetchAppraisalsFromApi).mockResolvedValue(fullItems as any);

    render(<App />);

    const reportsButtons = await screen.findAllByRole('button', { name: /Informes/i });
    fireEvent.click(reportsButtons[0]);

    await waitFor(() => {
      expect(screen.getByTestId('reports-module-mock')).toHaveTextContent(
        'Informes listos (2 registros): 1111AAA,2222BBB'
      );
    });
    expect(screen.queryByText(/Cargando datos completos para informes/i)).not.toBeInTheDocument();
    expect(fetchAppraisalsFromApi).toHaveBeenCalledTimes(1);
  });

  it('si /api/appraisals falla al abrir Informes, el fallback Firestore respeta permisos y solo carga registros propios para roles sin view_all_appraisals', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'vendedor-uid',
        email: 'vendedor@bafer.local',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(onSnapshot).mockImplementation((ref: any, cb: any) => {
      if (typeof cb === 'function') {
        if (String(ref?.path || '').includes('role_permissions')) {
          cb({
            exists: () => true,
            data: () => ({
              vendedor: {
                view_reports: true,
                view_all_appraisals: false,
              },
            }),
          });
        } else {
          cb({ exists: () => false, data: () => ({}), docs: [] });
        }
      }
      return () => {};
    });

    vi.mocked(getDoc).mockImplementation(async (ref: any) => {
      const path = String(ref?.path || '');
      if (path.includes('role_permissions')) {
        return {
          exists: () => true,
          data: () => ({
            vendedor: {
              view_reports: true,
              view_all_appraisals: false,
            },
          }),
        } as any;
      }
      return {
        exists: () => true,
        data: () => ({
          role: 'vendedor',
          username: 'Vendedor Test',
          email: 'vendedor@bafer.local',
        }),
      } as any;
    });

    const ownDoc = {
      id: 'own-1',
      plate: '3333CCC',
      brand_model: 'TOYOTA COROLLA',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'vendedor-uid',
      created_at: '2026-11-25T10:00:00.000Z',
    };

    vi.mocked(getDocs).mockImplementation(async (qRef: any) => {
      if (qRef?._filters?.some((f: any) => f.field === 'userId' && f.value === 'vendedor-uid')) {
        return { docs: [{ id: ownDoc.id, data: () => ownDoc }], empty: false, size: 1 } as any;
      }
      return { docs: [], empty: true, size: 0 } as any;
    });

    vi.mocked(fetchAppraisalsPageFromApi).mockResolvedValue(makePageResponse([ownDoc]));
    vi.mocked(fetchAppraisalsFromApi).mockRejectedValue(new Error('504 Gateway Timeout'));

    render(<App />);

    const reportsButtons = await screen.findAllByRole('button', { name: /Informes/i });
    fireEvent.click(reportsButtons[0]);

    await waitFor(() => {
      expect(screen.getByTestId('reports-module-mock')).toHaveTextContent(
        'Informes listos (1 registros): 3333CCC'
      );
    });
    expect(where).toHaveBeenCalledWith('userId', '==', 'vendedor-uid');
    expect(where).toHaveBeenCalledWith('user_id', '==', 'vendedor-uid');
    expect(screen.queryByText(/Cargando datos completos para informes/i)).not.toBeInTheDocument();
  });

  it('si fallan API y fallback en Informes, muestra error con botón Reintentar y recupera al reintentar', async () => {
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

    let rejectAppraisalsFallback = true;
    vi.mocked(getDocs).mockImplementation(async (ref: any) => {
      const refStr = String(ref?.path || ref?._path || '');
      if (rejectAppraisalsFallback && (!refStr || refStr.includes('appraisals'))) {
        throw new Error('Firestore temporalmente no disponible');
      }
      return { docs: [], empty: true, size: 0 } as any;
    });

    const pageItem = {
      id: 'pag-1',
      plate: '1111AAA',
      brand_model: 'TOYOTA YARIS',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      userId: 'admin-uid',
      created_at: '2026-11-25T10:00:00.000Z',
    };

    vi.mocked(fetchAppraisalsPageFromApi).mockResolvedValue(makePageResponse([pageItem]));
    vi.mocked(fetchAppraisalsFromApi)
      .mockRejectedValueOnce(new Error('Error 500 cargando informes'))
      .mockResolvedValueOnce([
        pageItem,
        {
          id: 'rec-2',
          plate: '9999ZZZ',
          brand_model: 'TOYOTA RAV4',
          car_type: 'COMPRA',
          status: 'comprado',
          bought: true,
          userId: 'admin-uid',
          created_at: '2026-11-24T10:00:00.000Z',
        },
      ] as any);

    render(<App />);

    const reportsButtons = await screen.findAllByRole('button', { name: /Informes/i });
    fireEvent.click(reportsButtons[0]);

    const retryBtn = await screen.findByRole('button', { name: /Reintentar/i });
    expect(screen.queryByText(/Cargando datos completos para informes/i)).not.toBeInTheDocument();

    rejectAppraisalsFallback = false;
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId('reports-module-mock')).toHaveTextContent(
        'Informes listos (2 registros): 1111AAA,9999ZZZ'
      );
    });
  });
});
