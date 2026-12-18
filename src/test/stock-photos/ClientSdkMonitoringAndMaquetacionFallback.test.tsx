import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as firestore from 'firebase/firestore';

const mockCurrentUser = {
  uid: 'admin-fallback-1',
  email: 'bernisotoraya@gmail.com',
  getIdToken: vi.fn().mockResolvedValue('mock-id-token'),
};

vi.mock('../../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: { _mockDb: true },
  databaseId: 'baffer-test',
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  handleFirestoreError: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ _col: name })),
  doc: vi.fn((_db, col, id) => ({ _col: col, _id: id })),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => undefined }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  addDoc: vi.fn().mockResolvedValue({ id: 'created-fb-id-1' }),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
}));

describe('Client SDK Fallbacks para Logs de Errores y Contador de Maquetaciones', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser.uid = 'admin-fallback-1';
    mockCurrentUser.email = 'bernisotoraya@gmail.com';
    mockCurrentUser.getIdToken = vi.fn().mockResolvedValue('mock-id-token');
  });

  it('fetchMaquetacionStats hace fallback a Client SDK y backfill desde appraisals cuando el servidor falla o devuelve 0', async () => {
    const { fetchMaquetacionStats } = await import('../../services/stockPhotosApi');

    // Caso 1: servidor devuelve HTTP 500, Client SDK tiene maquetacion_executions
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Error interno' }),
    }) as any;

    (firestore.getDocs as any).mockImplementation(async (colRef: any) => {
      if (colRef._col === 'maquetacion_executions') {
        return {
          docs: [
            {
              id: 'exec-client-1',
              data: () => ({
                plate: '1234ABC',
                brand_model: 'TOYOTA YARIS',
                photos_count: 6,
                execution_type: 'stock_photos',
                year: 2026,
                month: 11,
                created_at: '2026-11-20T10:00:00.000Z',
              }),
            },
          ],
        };
      }
      return { docs: [] };
    });

    const statsFromExecs = await fetchMaquetacionStats('all', 'all');
    expect(statsFromExecs.totalExecutions).toBe(1);
    expect(statsFromExecs.totalPhotosCount).toBe(6);
    expect(statsFromExecs.executions[0].plate).toBe('1234ABC');

    // Caso 2: servidor devuelve 200 con totalExecutions: 0 y maquetacion_executions está vacío -> backfill desde appraisals
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        stats: {
          totalExecutions: 0,
          filteredCount: 0,
          totalPhotosCount: 0,
          selectedYear: 'all',
          selectedMonth: 'all',
          availableYears: [2026],
          availableMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          byYear: {},
          byMonth: {},
          byType: {},
          executions: [],
        },
      }),
    }) as any;

    (firestore.getDocs as any).mockImplementation(async (colRef: any) => {
      if (colRef._col === 'maquetacion_executions') {
        return { docs: [] };
      }
      if (colRef._col === 'appraisals') {
        return {
          docs: [
            {
              id: 'app-1',
              data: () => ({
                plate: '7777XYZ',
                brand_model: 'TOYOTA C-HR',
                maquetadas: ['img1.jpg', 'img2.jpg', 'img3.jpg', 'img4.jpg'],
                updated_at: '2026-11-22T14:00:00.000Z',
              }),
            },
          ],
        };
      }
      return { docs: [] };
    });

    const statsBackfilled = await fetchMaquetacionStats('all', 'all');
    expect(statsBackfilled.totalExecutions).toBe(1);
    expect(statsBackfilled.totalPhotosCount).toBe(4);
    expect(statsBackfilled.executions[0].id).toBe('appraisal-app-1');
    expect(firestore.setDoc).toHaveBeenCalledWith(
      { _col: 'maquetacion_executions', _id: 'appraisal-app-1' },
      expect.objectContaining({ appraisal_id: 'app-1', photos_count: 4 }),
      { merge: true }
    );
  });

  it('recordStockPhotosExecution hace fallback a Client SDK setDoc cuando el servidor responde 500', async () => {
    const { recordStockPhotosExecution } = await import('../../services/stockPhotosApi');

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Error interno al verificar permisos' }),
    }) as any;

    const res = await recordStockPhotosExecution({
      appraisal_id: 'app-9',
      plate: '9090BBB',
      brand_model: 'TOYOTA COROLLA',
      photos_count: 5,
      user_id: 'u-1',
      user_name: 'Tasador',
    });

    expect(res.success).toBe(true);
    expect(res.id).toMatch(/^exec-/);
    expect(firestore.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ _col: 'maquetacion_executions' }),
      expect.objectContaining({
        appraisal_id: 'app-9',
        plate: '9090BBB',
        photos_count: 5,
      })
    );
  });

  it('StockPhotosManager muestra alerta de error cuando fetchMaquetacionStats y su fallback fallan', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.startsWith('/api/stock-photos/catalog')) {
        return {
          ok: true,
          json: async () => ({ catalog: { packs: [], marcas: [], totalPhotos: 0, totalPacks: 0 } }),
        };
      }
      return {
        ok: false,
        status: 500,
        json: async () => ({ error: 'Fallo cargando contador' }),
      };
    }) as any;

    (firestore.getDocs as any).mockRejectedValue(new Error('PERMISSION_DENIED'));

    const { StockPhotosManager } = await import('../../components/StockPhotosManager');
    render(<StockPhotosManager />);

    await waitFor(() => {
      expect(screen.getByText(/Error cargando métricas de maquetación/i)).toBeDefined();
    });
  });

  it('reportClientError cae al Client SDK cuando /api/monitoring/client-error devuelve ok: false y redacta secretos', async () => {
    const { reportClientError, resetClientErrorReportingForTests } = await import('../../services/errorReportingService');
    resetClientErrorReportingForTests();

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: false, error: 'Error interno al guardar reporte' }),
    }) as any;

    await reportClientError({
      severity: 'error',
      source: 'client',
      category: 'appraisal_save',
      message: 'Fallo con Bearer secrettoken123 y password=miclave',
      context: { token: 'abc-secret', plate: '1234ABC' },
    });

    expect(firestore.addDoc).toHaveBeenCalledTimes(1);
    const [, docPayload] = (firestore.addDoc as any).mock.calls[0];
    expect(docPayload.user_id).toBe('admin-fallback-1');
    expect(docPayload.occurrences).toBe(1);
    expect(docPayload.status).toBe('open');
    expect(docPayload.message).not.toContain('secrettoken123');
    expect(docPayload.message).not.toContain('miclave');
    expect(docPayload.context.token).toBe('[REDACTED]');
    expect(docPayload.context.plate).toBe('1234ABC');
  });

  it('ErrorMonitoringTab opera completamente mediante Client SDK cuando /api/monitoring/* falla con 500', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Error interno al verificar permisos' }),
    }) as any;

    const sampleDocs = [
      {
        id: 'sys-err-1',
        data: () => ({
          fingerprint: 'fp-1',
          severity: 'critical',
          source: 'client',
          category: 'window_error',
          message: 'Error capturado en navegador',
          user_id: 'u-1',
          user_email: 'user@bafer.es',
          environment: 'baffer-test',
          occurrences: 2,
          first_seen_at: '2026-11-24T10:00:00.000Z',
          last_seen_at: '2026-11-24T11:00:00.000Z',
          status: 'open',
        }),
      },
      {
        id: 'sys-err-2',
        data: () => ({
          fingerprint: 'fp-2',
          severity: 'warning',
          source: 'server',
          category: 'slow_endpoint',
          message: 'Endpoint lento ya resuelto',
          environment: 'baffer-test',
          occurrences: 1,
          first_seen_at: '2026-11-23T10:00:00.000Z',
          last_seen_at: '2026-11-23T10:00:00.000Z',
          status: 'resolved',
        }),
      },
    ];

    (firestore.getDocs as any).mockResolvedValue({ docs: sampleDocs });
    (firestore.getDoc as any).mockResolvedValue({
      exists: () => true,
      data: () => ({
        enabled: true,
        email_alerts_enabled: true,
        alert_emails: ['ops@bafer.es'],
        min_severity: 'error',
        cooldown_minutes: 15,
        slow_endpoint_threshold_ms: 4000,
      }),
    });

    const ErrorMonitoringTab = (await import('../../components/ErrorMonitoringTab')).default;
    render(<ErrorMonitoringTab />);

    // Carga errores y config vía Client SDK fallback
    await waitFor(() => {
      expect(screen.getByText('Error capturado en navegador')).toBeDefined();
      expect((screen.getByDisplayValue('ops@bafer.es') as HTMLInputElement).value).toBe('ops@bafer.es');
    });

    // Enviar alerta de prueba vía Client SDK addDoc fallback
    fireEvent.click(screen.getByRole('button', { name: /Enviar Alerta de Prueba/i }));
    await waitFor(() => {
      expect(firestore.addDoc).toHaveBeenCalledWith(
        { _col: 'system_errors' },
        expect.objectContaining({
          category: 'test_alert',
          status: 'open',
          occurrences: 1,
        })
      );
    });

    // Guardar configuración vía Client SDK setDoc fallback
    fireEvent.click(screen.getByRole('button', { name: /Guardar Configuración de Alertas/i }));
    await waitFor(() => {
      expect(firestore.setDoc).toHaveBeenCalledWith(
        { _col: 'monitoring_config', _id: 'error_alerting' },
        expect.objectContaining({
          alert_emails: ['ops@bafer.es'],
          cooldown_minutes: 15,
        }),
        { merge: true }
      );
    });

    // Marcar incidencia como resuelta vía Client SDK updateDoc fallback
    fireEvent.click(screen.getByTitle('Marcar como resuelto'));
    await waitFor(() => {
      expect(firestore.updateDoc).toHaveBeenCalledWith(
        { _col: 'system_errors', _id: 'sys-err-1' },
        expect.objectContaining({ status: 'resolved' })
      );
    });

    // Limpiar resueltos vía Client SDK deleteDoc fallback
    fireEvent.click(screen.getByRole('button', { name: /Limpiar Resueltos/i }));
    await waitFor(() => {
      expect(firestore.deleteDoc).toHaveBeenCalledWith({
        _col: 'system_errors',
        _id: 'sys-err-2',
      });
    });
  });
});
