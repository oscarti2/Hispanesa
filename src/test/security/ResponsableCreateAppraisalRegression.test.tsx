import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../../App';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, getDocs, onSnapshot } from 'firebase/firestore';
import { fetchAppraisalsFromApi, fetchAppraisalsPageFromApi } from '../../services/appraisalsApi';
import { DEFAULT_ROLE_PERMISSIONS, getRoleLabel } from '../../lib/permissions';

vi.mock('../../services/appraisalsApi', () => ({
  fetchAppraisalsFromApi: vi.fn().mockResolvedValue([]),
  fetchAppraisalsPageFromApi: vi.fn().mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    counts: { total: 0, filteredTotal: 0, ayvens: 0 },
    filterOptions: {},
  }),
  fetchAppraisalByIdFromApi: vi.fn().mockResolvedValue(null),
  checkAppraisalDuplicateFromApi: vi.fn().mockResolvedValue({ duplicate: false }),
}));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../services/rentingApi', () => ({
  rentingApi: {
    getStatus: vi.fn().mockResolvedValue({}),
    getOffers: vi.fn().mockResolvedValue([]),
  },
}));

describe('Responsable (tasador-creador) — creación de tasaciones y sincronización de rol en vivo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAppraisalsFromApi).mockResolvedValue([]);
    vi.mocked(fetchAppraisalsPageFromApi).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      counts: { total: 0, filteredTotal: 0, ayvens: 0 },
      filterOptions: {},
    } as any);
    vi.mocked(getDocs).mockResolvedValue({ docs: [], empty: true, size: 0 } as any);
    vi.mocked(doc).mockImplementation((_db: any, col: string, id: string) => ({
      path: `${col}/${id}`,
      col,
      id,
    }) as any);
  });

  it('mapea las etiquetas visibles de rol correctamente (tasador-creador -> Responsable)', () => {
    expect(getRoleLabel('tasador-creador')).toBe('Responsable');
    expect(getRoleLabel('empleado')).toBe('Administración');
    expect(getRoleLabel('admin')).toBe('Súper-Admin');
    expect(getRoleLabel('financiero')).toBe('Financiero');
    expect(getRoleLabel('mantenimiento')).toBe('Mantenimiento');
  });

  it('muestra la etiqueta Responsable y los botones + / Nueva Tasación en Tasaciones y Compras (y los oculta en Stock)', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'resp-uid-1',
        email: 'responsable@grupobafer.com',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        role: 'tasador-creador',
        username: 'Jorge Pines',
        email: 'jorge.pines@grupobafer.com',
      }),
    } as any);

    vi.mocked(onSnapshot).mockImplementation((ref: any, cb: any) => {
      if (ref?.path === 'settings/role_permissions') {
        cb({
          exists: () => true,
          data: () => DEFAULT_ROLE_PERMISSIONS,
        });
      } else if (ref?.path === 'users/resp-uid-1') {
        cb({
          exists: () => true,
          data: () => ({
            role: 'tasador-creador',
            username: 'Jorge Pines',
            email: 'jorge.pines@grupobafer.com',
          }),
        });
      } else {
        cb({ exists: () => false, data: () => ({}) });
      }
      return () => {};
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
    });

    // Muestra etiqueta amigable "Responsable" en cabecera en vez de "tasador-creador"
    expect(screen.getByText('Responsable')).toBeInTheDocument();

    // Existen los botones flotantes (+) de móvil y escritorio, sin botón duplicado junto a Exportar
    const createButtons = screen.getAllByTitle('Nueva Tasación');
    expect(createButtons).toHaveLength(2);
    expect(screen.queryByTestId('toolbar-create-appraisal-btn')).not.toBeInTheDocument();

    // En Compras también aparece el botón flotante (+) para crear compra
    fireEvent.click(screen.getByRole('button', { name: 'Compras' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial y Gestión de Compras' })).toBeInTheDocument();
    });
    expect(screen.getAllByTitle('Nueva Compra / Entrada')).toHaveLength(2);

    // En Stock no se muestra el botón de crear tasación
    fireEvent.click(screen.getByRole('button', { name: 'Stock' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Stock de Vehículos' })).toBeInTheDocument();
    });
    expect(screen.queryAllByTitle('Nueva Tasación')).toHaveLength(0);
    expect(screen.queryAllByTitle('Nueva Compra / Entrada')).toHaveLength(0);

    // Al volver a Tasaciones y pulsar el botón flotante (+), abre el formulario
    fireEvent.click(screen.getByRole('button', { name: 'Tasaciones' }));
    await waitFor(() => {
      expect(screen.getAllByTitle('Nueva Tasación')).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByTitle('Nueva Tasación')[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Nueva Tasación' })).toBeInTheDocument();
    });
  });

  it('actualiza el rol en tiempo real: al ascender un usuario de financiero a Responsable aparece + sin recargar', async () => {
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'user-promoted-1',
        email: 'usuario.promovido@grupobafer.com',
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
      });
      return () => {};
    });

    vi.mocked(getDoc).mockResolvedValue({
      exists: () => true,
      data: () => ({
        role: 'financiero',
        username: 'Usuario Promovido',
        email: 'usuario.promovido@grupobafer.com',
      }),
    } as any);

    let emitUserDoc: ((snap: any) => void) | null = null;
    vi.mocked(onSnapshot).mockImplementation((ref: any, cb: any) => {
      if (ref?.path === 'settings/role_permissions') {
        cb({
          exists: () => true,
          data: () => DEFAULT_ROLE_PERMISSIONS,
        });
      } else if (ref?.path === 'users/user-promoted-1') {
        emitUserDoc = cb;
        cb({
          exists: () => true,
          data: () => ({
            role: 'financiero',
            username: 'Usuario Promovido',
            email: 'usuario.promovido@grupobafer.com',
          }),
        });
      } else {
        cb({ exists: () => false, data: () => ({}) });
      }
      return () => {};
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
      expect(emitUserDoc).not.toBeNull();
    });

    // Con rol financiero (create_appraisals: false), no aparece ningún botón +
    expect(screen.queryAllByTitle('Nueva Tasación')).toHaveLength(0);
    expect(screen.queryByTestId('toolbar-create-appraisal-btn')).not.toBeInTheDocument();
    expect(screen.getByText('Financiero')).toBeInTheDocument();

    // Un admin cambia su rol a tasador-creador (Responsable) en Firestore
    act(() => {
      emitUserDoc!({
        exists: () => true,
        data: () => ({
          role: 'tasador-creador',
          username: 'Usuario Promovido',
          email: 'usuario.promovido@grupobafer.com',
        }),
      });
    });

    // Sin recargar la página, aparecen la etiqueta Responsable y los botones flotantes (+)
    await waitFor(() => {
      expect(screen.getByText('Responsable')).toBeInTheDocument();
      expect(screen.getAllByTitle('Nueva Tasación')).toHaveLength(2);
    });
  });
});
