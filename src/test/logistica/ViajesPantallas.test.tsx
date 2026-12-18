// Pantallas de Viajes: hoja de carga, elegir viaje y confirmar la anulación del viaje vacío.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'r1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import { htmlHojaCarga } from '../../components/logistica/hojaCarga';
import DetalleOrdenModal from '../../components/logistica/DetalleOrdenModal';

const viaje: any = {
  id: 'v1', numero: 'V-2026-0001', origen: 'CAMPA BURGOS', destino: 'M45', fecha: '2026-12-14T12:00:00.000Z',
  transportista_id: 't1', transportista_nombre: 'Trans Uno', capacidad: 7, anulado: false, estado: 'pendiente', total: 1, recibidas: 0,
};
const orden: any = {
  id: 'o1', vehiculo_id: 'c1', matricula: '1111AAA', marca: 'TOYOTA', modelo: 'C-HR', color: 'BLANCO',
  ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45', motivo: 'venta', fecha_limite: '2026-12-20T12:00:00.000Z',
  estado: 'asignado', solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: '2026-12-10T10:00:00.000Z',
  transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2026-12-14T12:00:00.000Z', viaje_id: 'v1', viaje_numero: 'V-2026-0001',
};

describe('Hoja de carga', () => {
  it('lleva los datos del viaje y matrícula, modelo, color, bastidor y origen de cada coche (sin los cancelados)', () => {
    const html = htmlHojaCarga({ viaje, ordenes: [
      { ...orden, bastidor: 'VIN1' },
      { ...orden, id: 'o2', matricula: '2222BBB', estado: 'cancelado', bastidor: 'VIN2' },
      { ...orden, id: 'o3', matricula: '<b>3</b>', ubicacion_origen: 'TOYOTA RIVAS', bastidor: '' },
    ] });
    expect(html).toContain('Hoja de carga · V-2026-0001');
    expect(html).toContain('14/12/2026');
    expect(html).toContain('Trans Uno');
    expect(html).toContain('VIN1');
    expect(html).toContain('TOYOTA C-HR');
    expect(html).toContain('TOYOTA RIVAS');
    expect(html).not.toContain('2222BBB');
    expect(html).toContain('&lt;b&gt;3&lt;/b&gt;');
    expect(html).toContain('2 de 7');
  });
});

describe('Detalle de la orden: viajes', () => {
  let llamadas: { url: string; body: any }[];
  beforeEach(() => {
    llamadas = [];
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      const u = String(url);
      const body = init?.body ? JSON.parse(init.body) : undefined;
      llamadas.push({ url: u, body });
      if (u.includes('/viajes?vista=abiertos')) return { ok: true, status: 200, json: async () => [viaje, { ...viaje, id: 'v2', numero: 'V-2026-0002', origen: 'TOYOTA RIVAS', total: 7, ordenes: [] }].map((v) => ({ ...v, ordenes: [] })) } as any;
      if (u.endsWith('/transportistas')) return { ok: true, status: 200, json: async () => [{ id: 't1', nombre: 'Trans Uno', activo: true }] } as any;
      if (u.endsWith('/ubicaciones')) return { ok: true, status: 200, json: async () => ['CAMPA BURGOS', 'M45'] } as any;
      if (u.endsWith('/cancelar') && !body.anular_viaje) return { ok: false, status: 409, json: async () => ({ error: 'Es la única orden del viaje V-2026-0001: si la cancelas, el viaje se anulará.', codigo: 'ULTIMA_ORDEN_VIAJE' }) } as any;
      if (u.endsWith('/cancelar')) return { ok: true, status: 200, json: async () => ({ orden: { ...orden, estado: 'cancelado' }, historial: [], comentarios: [] }) } as any;
      return { ok: true, status: 200, json: async () => ({ orden, historial: [], comentarios: [] }) } as any;
    }) as any;
  });

  const responsable = { id: 'r1', role: 'vendedor', responsable_logistico: true, username: 'Resp' };

  it('muestra el viaje con enlace; cambiar de viaje lista los abiertos (sin el suyo) y avisa si no cuadra', async () => {
    const abrirViaje = vi.fn();
    render(<DetalleOrdenModal ordenId="o1" usuario={responsable} onClose={() => {}} onCambio={() => {}} onAbrirViaje={abrirViaje} />);
    fireEvent.click(await screen.findByRole('button', { name: 'V-2026-0001' }));
    expect(abrirViaje).toHaveBeenCalledWith('v1');
    fireEvent.click(screen.getByRole('button', { name: /Cambiar de viaje/ }));
    fireEvent.click(await screen.findByLabelText('V-2026-0002'));
    expect(screen.queryByLabelText('V-2026-0001')).toBeNull();
    const avisos = screen.getByTestId('avisos-viaje').textContent!;
    expect(avisos).toContain('el viaje sale de TOYOTA RIVAS');
    expect(avisos).toContain('llevaría 8');
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));
    await waitFor(() => expect(llamadas.some((l) => l.url.endsWith('/asignar'))).toBe(true));
    expect(llamadas.find((l) => l.url.endsWith('/asignar'))!.body).toEqual({ viaje_id: 'v2', anular_viaje: false });
  });

  it('cancelar la última orden pide confirmar que se anula el viaje y la repite con anular_viaje', async () => {
    const onCambio = vi.fn();
    render(<DetalleOrdenModal ordenId="o1" usuario={responsable} onClose={() => {}} onCambio={onCambio} />);
    fireEvent.click(await screen.findByRole('button', { name: /Cancelar orden/ }));
    fireEvent.change(screen.getByLabelText('Motivo de la cancelación'), { target: { value: 'vendido' } });
    fireEvent.submit(screen.getByLabelText('Motivo de la cancelación').closest('form')!);
    expect((await screen.findByTestId('confirmar-anular-viaje')).textContent).toContain('el viaje se anulará');
    expect(onCambio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar y anular el viaje' }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith('Orden de 1111AAA cancelada y su viaje, anulado.'));
    expect(llamadas.filter((l) => l.url.endsWith('/cancelar')).map((l) => l.body.anular_viaje)).toEqual([false, true]);
  });
});
