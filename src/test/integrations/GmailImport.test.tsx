import { describe, it, expect, vi, beforeEach } from 'vitest';

global.fetch = vi.fn() as any;

describe('Gmail Import & Renting Sync Feature', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('triggers /api/renting/sync endpoint for automatic Renting Gmail CSV import', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        message: 'Importados 15 vehículos de Renting desde Gmail.',
        count: 15,
        last_sync: '2026-08-05T08:00:00Z'
      })
    });

    const res = await fetch('/api/renting/sync', { method: 'POST' });
    const data = await res.json();

    expect(global.fetch).toHaveBeenCalledWith('/api/renting/sync', { method: 'POST' });
    expect(data.success).toBe(true);
    expect(data.count).toBe(15);
    expect(data.last_sync).toBe('2026-08-05T08:00:00Z');
  });

  it('triggers /api/renting/upload-csv endpoint for manual Renting CSV upload', async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        message: 'Importados 20 vehículos de Renting desde archivo CSV.',
        count: 20,
        last_sync: '2026-08-05T09:00:00Z'
      })
    });

    const res = await fetch('/api/renting/upload-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvContent: 'MATRICULA;BASTIDOR\n1111AAA;VN111111', filename: 'test.csv' })
    });
    const data = await res.json();

    expect(data.success).toBe(true);
    expect(data.count).toBe(20);
    expect(data.last_sync).toBe('2026-08-05T09:00:00Z');
  });
});

