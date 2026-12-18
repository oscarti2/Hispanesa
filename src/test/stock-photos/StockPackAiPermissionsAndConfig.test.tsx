import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_METADATA,
  hasPermission,
} from '../../lib/permissions';
import { StockPhotosManager } from '../../components/StockPhotosManager';
import * as stockPhotosApi from '../../services/stockPhotosApi';

const mockSetDoc = vi.fn();
const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-1', email: 'admin@bafer.com', getIdToken: vi.fn(async () => 'tok') } },
  handleFirestoreError: vi.fn(),
  OperationType: { GET: 'get', LIST: 'list', WRITE: 'write', DELETE: 'delete' },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'col'),
  doc: vi.fn((_db, col, id) => ({ col, id })),
  query: vi.fn(() => 'q'),
  orderBy: vi.fn(() => 'ob'),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  deleteDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: 'Secondary' })),
  getApps: vi.fn(() => [{ name: 'Secondary' }]),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({})),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async () => []),
}));

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn(async () => ({
    specialBrands: ['toyota', 'lexus'],
    specialBaseMonths: 24,
    thresholdYears: 3,
    thresholdMonths: 36,
    defaultMonths: 12,
  })),
  saveWarrantyConfig: vi.fn(async () => undefined),
  DEFAULT_WARRANTY_CONFIG: {
    specialBrands: ['toyota', 'lexus'],
    specialBaseMonths: 24,
    thresholdYears: 3,
    thresholdMonths: 36,
    defaultMonths: 12,
  },
}));

vi.mock('../../services/stockPhotosApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/stockPhotosApi')>();
  return {
    ...actual,
    fetchStockPhotosCatalog: vi.fn(async () => ({
      packs: [
        {
          id: 'p-1',
          dirPath: 'stock-photos/GENERICAS/TOYOTA/YARIS/2024/ACTIVE/ROJO',
          marca: 'TOYOTA',
          modelo: 'YARIS',
          anio: '2024',
          version: 'ACTIVE',
          color: 'ROJO',
          photoCount: 4,
          samplePhotoUrl: '/api/gemini/view-image?path=sample',
        },
      ],
      totalPacks: 1,
      totalPhotos: 4,
      lastUpdated: new Date().toISOString(),
    })),
    fetchMaquetacionStats: vi.fn(async () => ({
      totalCount: 0,
      filteredCount: 0,
      executions: [],
      availableYears: [],
    })),
    fetchStockPackPhotos: vi.fn(async () => []),
  };
});

vi.mock('../../components/CatalogManager', () => ({ default: () => <div>CatalogManagerMock</div> }));
vi.mock('../../components/LeadsHistoryTab', () => ({ default: () => <div>LeadsHistoryMock</div> }));
vi.mock('../../components/ErrorMonitoringTab', () => ({ default: () => <div>ErrorMonitoringMock</div> }));
vi.mock('../../components/PromptManagement', () => ({ default: () => <div>PromptManagementMock</div> }));

import UserManagement from '../../components/UserManagement';

describe('AI Stock Pack Permissions, Global Toggle & Reworked Configuration Window', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocs.mockResolvedValue({ docs: [] });
    mockGetDoc.mockImplementation(async (ref: any) => {
      if (ref?.id === 'ai_prompts') {
        return {
          exists: () => true,
          data: () => ({ maquetacionEnabled: true, stockPackAiEnabled: true }),
        };
      }
      return { exists: () => false, data: () => ({}) };
    });
    mockSetDoc.mockResolvedValue(undefined);
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, config: {} }),
    }));
  });

  it('enforces generate_ai_stock_photos defaults, custom role overrides, and invitado hard block', () => {
    expect(PERMISSION_METADATA.generate_ai_stock_photos.label).toBe('Generar Fotos de Stock con IA');
    expect(DEFAULT_ROLE_PERMISSIONS.admin.generate_ai_stock_photos).toBe(true);
    expect(DEFAULT_ROLE_PERMISSIONS.tasador.generate_ai_stock_photos).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.mantenimiento.generate_ai_stock_photos).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.invitado.generate_ai_stock_photos).toBe(false);

    expect(hasPermission(null, 'admin', 'generate_ai_stock_photos')).toBe(true);
    expect(hasPermission(null, 'tasador', 'generate_ai_stock_photos')).toBe(false);

    const customPerms = {
      tasador: { generate_ai_stock_photos: true },
      invitado: { generate_ai_stock_photos: true },
    };
    expect(hasPermission(customPerms, 'tasador', 'generate_ai_stock_photos')).toBe(true);
    // Hard constraint: invitado can never generate AI stock photos even if toggled in Firestore
    expect(hasPermission(customPerms, 'invitado', 'generate_ai_stock_photos')).toBe(false);
  });

  it('renders reworked grouped Configuration layout (mobile/tablet toggle + 4 groups) and persists stockPackAiEnabled toggle', async () => {
    render(<UserManagement currentUser={{ id: 'admin-1', username: 'admin', role: 'admin' }} />);

    expect(screen.getByTestId('config-shell')).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: /Secciones de configuración/i });
    expect(within(nav).getByText('Acceso y Seguridad')).toBeTruthy();
    expect(within(nav).getByText('Plataforma y Reglas')).toBeTruthy();
    expect(within(nav).getByText('Conectividad y Datos')).toBeTruthy();
    expect(within(nav).getByText('Supervisión')).toBeTruthy();

    // Mobile/tablet drawer button toggles aria-expanded
    const mobileToggle = screen.getByRole('button', { name: /Secciones/i });
    expect(mobileToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(mobileToggle);
    expect(mobileToggle.getAttribute('aria-expanded')).toBe('true');

    // Switch to Ajustes Globales and verify both global AI switches exist
    fireEvent.click(screen.getByRole('button', { name: /Ajustes Globales/i }));
    await waitFor(() => {
      expect(screen.getByText('Generador IA de Fotos de Stock')).toBeTruthy();
    });

    const aiStockSwitch = screen.getByRole('switch', {
      name: /Activar o desactivar Generador IA de Fotos de Stock/i,
    });
    expect(aiStockSwitch.getAttribute('aria-checked')).toBe('true');

    // Toggle OFF and save
    fireEvent.click(aiStockSwitch);
    expect(aiStockSwitch.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: /Guardar Ajustes Globales/i }));
    await waitFor(() => {
      expect(mockSetDoc).toHaveBeenCalledWith(
        expect.objectContaining({ col: 'settings', id: 'ai_prompts' }),
        expect.objectContaining({
          maquetacionEnabled: true,
          stockPackAiEnabled: false,
        })
      );
    });
  });

  it('hides AI Generator in StockPhotosManager when canGenerateAi is false, and scopes UI for non-admin permitted users', async () => {
    const { rerender } = render(<StockPhotosManager isAdmin={true} canGenerateAi={false} />);
    await waitFor(() => {
      expect(stockPhotosApi.fetchStockPhotosCatalog).toHaveBeenCalled();
    });
    expect(screen.queryByRole('button', { name: /Generar con IA/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Subir Nuevo Lote/i })).toBeTruthy();

    // Non-admin user with generate_ai_stock_photos permission + global toggle ON
    rerender(
      <StockPhotosManager isAdmin={false} canGenerateAi={true} initialSubTab="ai-generator" />
    );
    expect(screen.getByRole('button', { name: /Generar con IA/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Subir Nuevo Lote/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Historial/i })).toBeNull();
  });

  it('renders StockPhotosManager header actions inside a wrapped toolbar so buttons do not overflow horizontally', async () => {
    render(<StockPhotosManager isAdmin={true} canGenerateAi={true} />);

    await waitFor(() => {
      expect(stockPhotosApi.fetchStockPhotosCatalog).toHaveBeenCalled();
    });

    const headerCard = screen.getByTestId('stock-photos-header-card');
    const actionsBar = within(headerCard).getByTestId('stock-photos-header-actions');

    expect(actionsBar.className).toContain('flex-wrap');
    expect(within(actionsBar).getByRole('button', { name: /Explorador/i })).toBeTruthy();
    expect(within(actionsBar).getByRole('button', { name: /Historial/i })).toBeTruthy();
    expect(within(actionsBar).getByRole('button', { name: /Subir Nuevo Lote/i })).toBeTruthy();
    expect(within(actionsBar).getByRole('button', { name: /Generar con IA/i })).toBeTruthy();
    expect(
      within(actionsBar).getByRole('button', { name: /Refrescar catálogo y métricas/i })
    ).toBeTruthy();
  });

  it('does not render desktop contextual AI status header or disabled AI banner in Fotos de Stock when stockPackAiEnabled is false', async () => {
    mockGetDoc.mockImplementation(async (ref: any) => {
      if (ref?.id === 'ai_prompts') {
        return {
          exists: () => true,
          data: () => ({ maquetacionEnabled: true, stockPackAiEnabled: false }),
        };
      }
      return { exists: () => false, data: () => ({}) };
    });

    render(<UserManagement currentUser={{ id: 'admin-1', username: 'admin', role: 'admin' }} />);

    await waitFor(() => {
      expect(mockGetDoc).toHaveBeenCalled();
    });

    expect(screen.queryByText(/Generador IA Stock:/i)).toBeNull();

    // Open Fotos de Stock tab and verify no global-disabled banner or CTA is shown
    fireEvent.click(screen.getByRole('button', { name: /Fotos de Stock/i }));
    await waitFor(() => {
      expect(stockPhotosApi.fetchStockPhotosCatalog).toHaveBeenCalled();
    });

    expect(screen.queryByText(/está desactivado globalmente para toda la aplicación/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Activar en Ajustes Globales/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Generar con IA/i })).toBeNull();
  });
});
