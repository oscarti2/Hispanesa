import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import NuevaOrdenModal from '../../components/logistica/NuevaOrdenModal';

const coches = [
  { id: 'v1', matricula: '1234ABC', marca: 'TOYOTA', modelo: 'C-HR', color: 'BLANCO', sociedad: 'AUTOBAFER', ubicacion: 'CAMPA BURGOS', orden_pendiente_id: null, repetida: false },
  { id: 'v2', matricula: '5555KLM', marca: 'LEXUS', modelo: 'UX', color: 'GRIS', sociedad: 'MOTORBAFER', ubicacion: 'M45', orden_pendiente_id: 'o9', repetida: false },
  { id: 'v3', matricula: '4444DDD', marca: 'TOYOTA', modelo: 'YARIS', color: '', sociedad: 'AUTOBAFER', ubicacion: '', orden_pendiente_id: null, repetida: true },
];

describe('Nueva orden: selector de coche', () => {
  let posts: any[];
  beforeEach(() => {
    posts = [];
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body);
        posts.push(body);
        return { ok: true, status: 200, json: async () => ({ id: 'o1', ...body, ubicacion_origen: 'CAMPA BURGOS', estado: 'solicitado' }) } as any;
      }
      return { ok: true, status: 200, json: async () => ({ vehiculos: coches, ubicaciones: ['CAMPA BURGOS', 'M45', 'TOYOTA RIVAS'] }) } as any;
    }) as any;
  });

  it('busca, bloquea coches con orden pendiente o matrícula repetida y crea la orden', async () => {
    const onCreada = vi.fn();
    const onVerPendiente = vi.fn();
    render(<NuevaOrdenModal nombreUsuario="Oscar" onClose={() => {}} onCreada={onCreada} onVerPendiente={onVerPendiente} />);
    await screen.findByText('1234ABC');
    expect((screen.getByLabelText('5555KLM') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('4444DDD') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('Matrícula repetida en Stock')).toBeTruthy();
    fireEvent.click(screen.getByText('Ya tiene una orden pendiente'));
    expect(onVerPendiente).toHaveBeenCalledWith('5555KLM');

    fireEvent.change(screen.getByLabelText('Buscar coche'), { target: { value: 'c-hr' } });
    expect(screen.queryByText('5555KLM')).toBeNull();
    fireEvent.click(screen.getByLabelText('1234ABC'));
    // El destino no ofrece la ubicación actual del coche
    const destino = screen.getByLabelText('Ubicación destino') as HTMLSelectElement;
    expect(Array.from(destino.options).map((o) => o.value)).toEqual(['', 'M45', 'TOYOTA RIVAS']);
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'preparar' } });
    fireEvent.change(destino, { target: { value: 'M45' } });
    fireEvent.change(screen.getByLabelText('Fecha límite'), { target: { value: '2099-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear orden/ }));
    await waitFor(() => expect(onCreada).toHaveBeenCalled());
    expect(posts).toEqual([{ vehiculo_id: 'v1', matricula: '1234ABC', motivo: 'preparar', ubicacion_destino: 'M45', fecha_limite: '2099-01-31' }]);
  });
});
