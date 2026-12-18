import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  filtros: [] as any[],
  onNext: null as null | ((snap: any) => void),
  actualizados: [] as any[],
  parar: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({ db: {}, auth: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db: any, nombre: string) => ({ nombre }),
  where: (campo: string, op: string, valor: any) => ({ campo, op, valor }),
  query: (col: any, ...filtros: any[]) => { h.filtros = filtros; return { col, filtros }; },
  onSnapshot: (_q: any, next: any) => { h.onNext = next; return h.parar; },
  doc: (_db: any, col: string, id: string) => ({ col, id }),
  updateDoc: vi.fn(async (ref: any, datos: any) => { h.actualizados.push({ ref, datos }); }),
  writeBatch: () => ({ update: (ref: any, datos: any) => h.actualizados.push({ ref, datos }), commit: async () => {} }),
}));

import { useNotificacionesApp } from '../../hooks/useNotificacionesApp';

const snap = (docs: any[]) => ({ docs: docs.map((d) => ({ id: d.id, data: () => d })) });

describe('Campana: notificaciones en tiempo real', () => {
  beforeEach(() => { h.actualizados = []; h.onNext = null; h.parar.mockClear(); });

  it('escucha solo las del usuario sin leer, las ordena por fecha y las marca como leídas', async () => {
    const { result, unmount } = renderHook(() => useNotificacionesApp('u1'));
    expect(h.filtros).toEqual([
      { campo: 'destinatario_uid', op: '==', valor: 'u1' },
      { campo: 'leida', op: '==', valor: false },
    ]);
    act(() => h.onNext!(snap([
      { id: 'a', titulo: 'Vieja', fecha: { toMillis: () => 1000 } },
      { id: 'b', titulo: 'Nueva', fecha: { toMillis: () => 2000 } },
    ])));
    expect(result.current.notificaciones.map((n) => n.id)).toEqual(['b', 'a']);
    await act(() => result.current.marcarLeida('b'));
    expect(result.current.notificaciones.map((n) => n.id)).toEqual(['a']);
    expect(h.actualizados[0]).toMatchObject({ ref: { col: 'notificaciones', id: 'b' }, datos: { leida: true } });
    await act(() => result.current.marcarTodasLeidas());
    expect(result.current.notificaciones).toEqual([]);
    expect(h.actualizados.map((a) => a.ref.id)).toEqual(['b', 'a']);
    unmount();
    expect(h.parar).toHaveBeenCalled();
  });

  it('sin usuario no escucha nada', () => {
    const { result } = renderHook(() => useNotificacionesApp(null));
    expect(h.onNext).toBeNull();
    expect(result.current.notificaciones).toEqual([]);
  });
});
