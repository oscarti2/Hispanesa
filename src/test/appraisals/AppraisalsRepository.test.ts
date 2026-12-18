import { describe, it, expect, vi } from 'vitest';
import { listAppraisalsForUser, serializeFirestoreValue, AppraisalsSource, StoredDoc } from '../../server/appraisalsRepository';

const fakeTimestamp = (iso: string) => ({ toDate: () => new Date(iso) });
const stored = (id: string, data: any): StoredDoc => ({ id, data: () => data });

const makeSource = (docs: StoredDoc[]): AppraisalsSource => ({
  getAll: vi.fn(async () => docs),
  getByField: vi.fn(async (field: string, value: string) => docs.filter(d => d.data()[field] === value)),
});

describe('serializeFirestoreValue', () => {
  it('convierte Timestamps y fechas en texto ISO a cualquier nivel', () => {
    const result = serializeFirestoreValue({
      created_at: fakeTimestamp('2026-09-14T08:00:00.000Z'),
      updated_at: new Date('2026-09-15T10:30:00.000Z'),
      vehicle_history: [{ date: fakeTimestamp('2026-09-16T12:00:00.000Z'), note: 'x' }],
      valuation_data: { finalOffer: 12000 },
      plate: '1234ABC',
      bought: false,
      sale_price: null,
    });

    expect(result).toEqual({
      created_at: '2026-09-14T08:00:00.000Z',
      updated_at: '2026-09-15T10:30:00.000Z',
      vehicle_history: [{ date: '2026-09-16T12:00:00.000Z', note: 'x' }],
      valuation_data: { finalOffer: 12000 },
      plate: '1234ABC',
      bought: false,
      sale_price: null,
    });
  });
});

describe('listAppraisalsForUser', () => {
  const docs = [
    stored('a1', { userId: 'u1', created_at: fakeTimestamp('2026-09-10T00:00:00.000Z') }),
    stored('a2', { user_id: 'u1', created_at: fakeTimestamp('2026-09-12T00:00:00.000Z') }),
    stored('a3', { userId: 'u2', created_at: fakeTimestamp('2026-09-11T00:00:00.000Z') }),
    stored('a4', { userId: 'u1', user_id: 'u1', created_at: '2026-09-13T00:00:00.000Z' }),
  ];

  it('un admin ve todos los registros, del más reciente al más antiguo', async () => {
    const source = makeSource(docs);
    const result = await listAppraisalsForUser({ uid: 'u9', role: 'admin' }, null, source);

    expect(result.map(a => a.id)).toEqual(['a4', 'a2', 'a3', 'a1']);
    expect(source.getByField).not.toHaveBeenCalled();
    expect(result[0].created_at).toBe('2026-09-13T00:00:00.000Z');
  });

  it('sin view_all_appraisals ni pestañas de stock, compras o renting solo ve lo suyo, sin duplicados', async () => {
    const source = makeSource(docs);
    const perms = { usuario: { view_all_appraisals: false, view_ald: false, view_compras: false, view_renting: false } };
    const result = await listAppraisalsForUser({ uid: 'u1', role: 'usuario' }, perms, source);

    expect(result.map(a => a.id)).toEqual(['a4', 'a2', 'a1']);
    expect(source.getAll).not.toHaveBeenCalled();
  });

  it('respeta los permisos guardados en settings/role_permissions', async () => {
    const source = makeSource(docs);
    const perms = { usuario: { view_all_appraisals: true } };
    const result = await listAppraisalsForUser({ uid: 'u1', role: 'usuario' }, perms, source);

    expect(result).toHaveLength(4);
  });

  describe('vendedor que solo ve sus tasaciones pero tiene la pestaña Stock', () => {
    const vendedorPerms = { vendedor: { view_all_appraisals: false, view_ald: true, view_compras: false, view_renting: false } };
    const mixed = [
      stored('propia', { userId: 'v1', car_type: 'TASACION', created_at: '2026-09-01T00:00:00.000Z' }),
      stored('tasacion-otro', { userId: 'otro', car_type: 'TASACION', created_at: '2026-09-02T00:00:00.000Z' }),
      stored('ald', { car_type: 'ALD', created_at: '2026-09-03T00:00:00.000Z' }),
      stored('compra-otro', { userId: 'otro', car_type: 'COMPRA', created_at: '2026-09-04T00:00:00.000Z' }),
      stored('tasacion-comprada', { userId: 'otro', car_type: 'TASACION', bought: true, status: 'comprado', created_at: '2026-09-05T00:00:00.000Z' }),
      stored('vendido', { userId: 'otro', car_type: 'COMPRA', status: 'vendido', created_at: '2026-09-06T00:00:00.000Z' }),
      stored('renting', { car_type: 'RENTING', source: 'renting_gmail', created_at: '2026-09-07T00:00:00.000Z' }),
    ];

    it('recibe sus tasaciones y todo el stock, pero no las tasaciones de otros, los vendidos ni el renting', async () => {
      const result = await listAppraisalsForUser({ uid: 'v1', role: 'vendedor' }, vendedorPerms, makeSource(mixed));

      expect(result.map(a => a.id).sort()).toEqual(['ald', 'compra-otro', 'propia', 'tasacion-comprada']);
    });

    it('con la pestaña Compras recibe también los vendidos, y con Renting el renting', async () => {
      const perms = { vendedor: { ...vendedorPerms.vendedor, view_compras: true, view_renting: true } };
      const result = await listAppraisalsForUser({ uid: 'v1', role: 'vendedor' }, perms, makeSource(mixed));

      expect(result.map(a => a.id)).toContain('vendido');
      expect(result.map(a => a.id)).toContain('renting');
      expect(result.map(a => a.id)).not.toContain('tasacion-otro');
    });
  });

  it('un usuario sin rol no ve registros de otros', async () => {
    const source = makeSource(docs);
    const result = await listAppraisalsForUser({ uid: 'u2', role: undefined }, null, source);

    expect(result.map(a => a.id)).toEqual(['a3']);
  });
});
