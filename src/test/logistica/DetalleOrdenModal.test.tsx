import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import DetalleOrdenModal from '../../components/logistica/DetalleOrdenModal';

const orden = {
  id: 'o1', vehiculo_id: 'v1', matricula: '1234ABC', marca: 'TOYOTA', modelo: 'C-HR', color: 'BLANCO',
  ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45', motivo: 'venta', fecha_limite: '2099-01-10T12:00:00.000Z',
  estado: 'solicitado', solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: '2026-12-12T10:00:00.000Z',
};
const historial = [{ id: 'h1', orden_id: 'o1', uid: 'u1', nombre: 'Vendedor', fecha: '2026-12-12T10:00:00.000Z', accion: 'creada', cambios: [] }];

const asignada = { ...orden, id: 'o2', estado: 'asignado', transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2099-01-05T12:00:00.000Z' };

describe('Detalle de una orden', () => {
  let llamadas: { url: string; method: string; body: any }[];
  beforeEach(() => {
    llamadas = [];
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      llamadas.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(init.body) : undefined });
      if (String(url).includes('/viajes?vista=abiertos')) return { ok: true, status: 200, json: async () => [] } as any;
      if (String(url).endsWith('/ubicaciones')) return { ok: true, status: 200, json: async () => ['CAMPA BURGOS', 'M45'] } as any;
      if (String(url).endsWith('/transportistas')) {
        return { ok: true, status: 200, json: async () => [{ id: 't1', nombre: 'Trans Uno', activo: true }, { id: 't2', nombre: 'Baja', activo: false }] } as any;
      }
      if (String(url).endsWith('/asignar')) {
        return { ok: true, status: 200, json: async () => ({ orden: { ...orden, estado: 'asignado', transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2099-01-05T12:00:00.000Z', viaje_id: 'v1', viaje_numero: 'V-2026-0001' }, historial }) } as any;
      }
      if (String(url).endsWith('/comentarios')) {
        const c = JSON.parse(init.body);
        return { ok: true, status: 200, json: async () => ({ orden: asignada, historial, comentarios: [{ id: 'c1', orden_id: 'o1', uid: 'u1', nombre: 'Vendedor', fecha: '2026-12-13T09:00:00.000Z', ...c }] }) } as any;
      }
      if (String(url).endsWith('/o2')) return { ok: true, status: 200, json: async () => ({ orden: asignada, historial, comentarios: [] }) } as any;
      return { ok: true, status: 200, json: async () => ({ orden, historial, comentarios: [] }) } as any;
    }) as any;
  });

  it('un usuario que no es el solicitante ni responsable no ve acciones', async () => {
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'otro', role: 'vendedor' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findByText('Orden creada');
    expect(screen.queryByText('Editar')).toBeNull();
    expect(screen.queryByText('Asignar transporte')).toBeNull();
    expect(screen.queryByText('Cancelar orden')).toBeNull();
  });

  it('el solicitante puede editar y cancelar, pero no asignar', async () => {
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u1', role: 'vendedor' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findByText('Orden creada');
    expect(screen.getByText('Editar')).toBeTruthy();
    expect(screen.getByText('Cancelar orden')).toBeTruthy();
    expect(screen.queryByText('Asignar transporte')).toBeNull();
  });

  it('el responsable la asigna a un viaje nuevo (con transportista activo), con el trayecto de la orden', async () => {
    const onCambio = vi.fn();
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'r1', role: 'vendedor', responsable_logistico: true }} onClose={() => {}} onCambio={onCambio} />);
    fireEvent.click(await screen.findByText('Asignar a viaje'));
    // Sin viajes abiertos, empieza en «Nuevo viaje» con el origen y destino de la orden
    await screen.findByText('Trans Uno');
    expect(screen.queryByText(/Baja/)).toBeNull();
    expect((screen.getByLabelText('Origen del viaje') as HTMLSelectElement).value).toBe('CAMPA BURGOS');
    expect((screen.getByLabelText('Destino del viaje') as HTMLSelectElement).value).toBe('M45');
    fireEvent.click(screen.getByRole('button', { name: /^Asignar$/ }));
    expect(await screen.findByText('Indica la fecha del viaje.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Transportista'), { target: { value: 't1' } });
    fireEvent.change(screen.getByLabelText('Fecha del viaje'), { target: { value: '2099-01-05' } });
    fireEvent.change(screen.getByLabelText('Capacidad'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: /^Asignar$/ }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith('1234ABC asignada a un viaje.'));
    expect(llamadas.find((l) => l.url.endsWith('/asignar'))!.body).toEqual({
      nuevo_viaje: { origen: 'CAMPA BURGOS', destino: 'M45', fecha: '2099-01-05', transportista_id: 't1', capacidad: 7 }, anular_viaje: false,
    });
    expect(await screen.findByText('Cambiar de viaje')).toBeTruthy();
    expect(screen.getByText('V-2026-0001')).toBeTruthy();
    // Con la orden asignada, el responsable sigue pudiendo editarla
    expect(screen.getByText('Editar')).toBeTruthy();
  });

  it('con la orden asignada se añade un comentario de entrega con llaves y documentación', async () => {
    render(<DetalleOrdenModal ordenId="o2" usuario={{ id: 'u1', role: 'vendedor' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findByText('Todavía no hay comentarios de entrega.');
    fireEvent.click(screen.getByLabelText('Documentación'));
    fireEvent.click(screen.getByLabelText('Llaves'));
    fireEvent.change(screen.getByLabelText('Número de llaves'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Comentario de entrega'), { target: { value: '  Sin rueda de repuesto ' } });
    fireEvent.click(screen.getByRole('button', { name: /Añadir comentario/ }));
    await screen.findByText('Llaves: 2');
    expect(llamadas.find((l) => l.url.endsWith('/comentarios'))!.body).toEqual({
      texto: 'Sin rueda de repuesto', documentacion: true, llaves: true, llaves_num: 2, ficha_tecnica: false, otros: false,
    });
    expect(screen.getByText('Sin rueda de repuesto')).toBeTruthy();
  });

  it('con la orden solicitada no hay formulario de comentarios', async () => {
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u1', role: 'vendedor' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findByText(/Se podrán añadir comentarios/);
    expect(screen.queryByRole('button', { name: /Añadir comentario/ })).toBeNull();
  });
});
