import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchCarfaxReport, checkCarfaxTokenStatus } from '../../services/carfaxService';

describe('CARFAX Integration & Free Test Vehicles', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should fetch CARFAX report for free test VIN (ZAR94000007053778)', async () => {
    const mockReport = {
      num_events: '4 eventos registrados',
      incidencias: 'Sin incidencias mecánicas ni fallos graves reportados',
      grandes_reparaciones: 'No constan reparaciones estructurales',
      taras: 'Sin taras ni defectos de homologación',
      siniestralidad: 'Sin registros de siniestralidad total ni accidentes graves',
      dos_titulares: false,
      summary: 'Informe CARFAX limpio.',
      pdf_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf'
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockReport
    } as Response);

    const result = await fetchCarfaxReport({ vin: 'ZAR94000007053778' });

    expect(result.num_events).toBe('4 eventos registrados');
    expect(result.dos_titulares).toBe(false);
    expect(result.pdf_url).toBeDefined();
    expect(result.grandes_reparaciones).toBe('No constan reparaciones estructurales');
    expect(result.taras).toBe('Sin taras ni defectos de homologación');
    expect(result.siniestralidad).toBe('Sin registros de siniestralidad total ni accidentes graves');
  });

  it('should fetch CARFAX report for free test Plate (5257GMN)', async () => {
    const mockReport = {
      num_events: '3 eventos registrados',
      incidencias: 'Sin incidencias',
      grandes_reparaciones: 'Ninguna',
      taras: 'Ninguna',
      siniestralidad: 'Sin siniestros',
      dos_titulares: true,
      summary: 'Informe con 2 titulares anteriores.',
      pdf_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf'
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockReport
    } as Response);

    const result = await fetchCarfaxReport({ plate: '5257GMN' });

    expect(result.dos_titulares).toBe(true);
    expect(result.num_events).toBe('3 eventos registrados');
  });

  it('should send appraisalId when fetching CARFAX report to allow Firestore caching', async () => {
    const mockReport = {
      num_events: '4 eventos registrados',
      incidencias: 'Sin incidencias',
      grandes_reparaciones: 'Ninguna',
      taras: 'Ninguna',
      siniestralidad: 'Sin siniestros',
      dos_titulares: false,
      summary: 'Informe de test',
      pdf_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf'
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockReport
    } as Response);

    const result = await fetchCarfaxReport({ plate: '5257GMN', appraisalId: 'appraisal-456' });

    expect(result.num_events).toBe('4 eventos registrados');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/carfax/fetch-report',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('appraisal-456')
      })
    );
  });

  it('should verify CARFAX OAuth token status via token-status endpoint', async () => {
    const mockTokenStatus = {
      active: true,
      message: 'Token OAuth de CARFAX generado y verificado correctamente',
      expiresAt: '2026-07-23T07:25:00.000Z'
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockTokenStatus
    } as Response);

    const status = await checkCarfaxTokenStatus();

    expect(status.active).toBe(true);
    expect(status.message).toContain('CARFAX');
    expect(status.expiresAt).toBeDefined();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/carfax/token-status',
      expect.objectContaining({
        method: 'GET'
      })
    );
  });
});
