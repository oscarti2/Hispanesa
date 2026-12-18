import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import TransportistasPanel from '../../components/logistica/TransportistasPanel';

describe('Panel de transportistas', () => {
  let llamadas: { method: string; url: string; body?: any }[];
  beforeEach(() => {
    llamadas = [];
    const lista: any[] = [];
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const method = init?.method || 'GET';
      const body = init?.body ? JSON.parse(init.body) : undefined;
      llamadas.push({ method, url: String(url), body });
      if (method === 'POST') {
        const t = { id: `t${lista.length + 1}`, nombre: body.nombre.trim(), activo: true, creado_en: null };
        lista.push(t);
        return { ok: true, status: 200, json: async () => t } as any;
      }
      return { ok: true, status: 200, json: async () => [...lista] } as any;
    }) as any;
  });

  it('añade un transportista al escribir el nombre y pulsar Añadir', async () => {
    render(<TransportistasPanel puedeGestionar />);
    await screen.findByText('Todavía no hay transportistas.');
    fireEvent.change(screen.getByLabelText('Nombre del nuevo transportista'), { target: { value: 'Grúas Norte' } });
    fireEvent.click(screen.getByRole('button', { name: /Añadir/ }));
    await screen.findByText('Grúas Norte');
    expect(llamadas.some((l) => l.method === 'POST' && l.body?.nombre === 'Grúas Norte')).toBe(true);
  });

  it('sin permiso de gestión no muestra el formulario', async () => {
    render(<TransportistasPanel puedeGestionar={false} />);
    await waitFor(() => expect(llamadas.length).toBe(1));
    expect(screen.queryByLabelText('Nombre del nuevo transportista')).toBeNull();
  });
});
