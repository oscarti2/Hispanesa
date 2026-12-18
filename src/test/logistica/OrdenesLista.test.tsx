import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import OrdenesLista from '../../components/logistica/OrdenesLista';

const orden = (id: string, matricula: string, motivo: string, destino: string, transportista?: string) => ({
  id, vehiculo_id: id, matricula, marca: 'TOYOTA', modelo: 'C-HR', color: 'GRIS', ubicacion_origen: 'CAMPA BURGOS',
  ubicacion_destino: destino, motivo, fecha_limite: '2099-01-10T12:00:00.000Z', estado: transportista ? 'asignado' : 'solicitado',
  solicitante_uid: 'u1', solicitante_nombre: 'Oscar', fecha_solicitud: '2026-12-12T10:00:00.000Z',
  transportista_nombre: transportista,
});

describe('Lista de órdenes: filtros como en Stock', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => [
        orden('a', '1111AAA', 'venta', 'M45', 'Ejemplo1'),
        orden('b', '2222BBB', 'preparar', 'TOYOTA RIVAS'),
        orden('c', '3333CCC', 'venta', 'TOYOTA RIVAS'),
      ],
    })) as any;
  });

  const matriculasVisibles = () =>
    screen.getAllByTestId('orden-transporte').map((t) => within(t).getByText(/^\d{4}[A-Z]{3}$/).textContent);

  it('filtra por motivo, transportista «Sin asignar» y matrícula, y limpia los filtros', async () => {
    render(<OrdenesLista vista="pendientes" recarga={0} />);
    await screen.findAllByText('1111AAA');
    expect(matriculasVisibles()).toEqual(['1111AAA', '2222BBB', '3333CCC']);

    fireEvent.click(screen.getByTestId('filter-btn-motivo'));
    fireEvent.click(within(screen.getByTestId('multi-select-motivo')).getByText('Venta'));
    expect(matriculasVisibles()).toEqual(['1111AAA', '3333CCC']);

    fireEvent.click(screen.getByTestId('filter-btn-transportista'));
    fireEvent.click(within(screen.getByTestId('multi-select-transportista')).getByText('Sin asignar'));
    expect(matriculasVisibles()).toEqual(['3333CCC']);

    fireEvent.click(screen.getByText('Limpiar filtros'));
    fireEvent.change(screen.getByLabelText('Buscar matrícula'), { target: { value: '2222 bbb' } });
    expect(matriculasVisibles()).toEqual(['2222BBB']);
  });
});
