// La recepción no se puede confirmar antes del día de transporte: el botón se ve desactivado y con el porqué.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import DetalleOrdenModal from '../../components/logistica/DetalleOrdenModal';

const orden = (dia: string): any => ({
  id: 'o1', vehiculo_id: 'v1', matricula: '1667MKZ', marca: 'TOYOTA', modelo: 'C-HR', color: 'BLANCO',
  ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45', motivo: 'venta', fecha_limite: '2027-01-20T12:00:00.000Z',
  estado: 'asignado', solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: '2026-12-10T10:00:00.000Z',
  transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: dia,
});

function conOrden(o: any) {
  globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ orden: o, historial: [], comentarios: [] }) })) as any;
}

describe('Detalle de la orden: recepción antes de tiempo', () => {
  beforeEach(() => vi.useRealTimers());

  it('con el transporte en el futuro, «Confirmar recepción» está desactivado y explica desde cuándo', async () => {
    conOrden(orden('2099-12-29T12:00:00.000Z'));
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u2', role: 'empleado', username: 'Otro' }} onClose={() => {}} onCambio={() => {}} />);
    const boton = await screen.findByRole('button', { name: /Confirmar recepción/ });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    const aviso = screen.getByTestId('aviso-recepcion').textContent!;
    expect(aviso).toContain('Todavía no se puede confirmar la recepción');
    expect(aviso).toContain('el transporte está previsto para el 29/12/2099 y hoy es');
    expect(aviso).toContain('pide a un responsable logístico que adelante la fecha del viaje');
  });

  it('al responsable le explica que puede adelantar la fecha desde el viaje', async () => {
    conOrden(orden('2099-12-29T12:00:00.000Z'));
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'r1', role: 'vendedor', responsable_logistico: true, username: 'Resp' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findByRole('button', { name: /Confirmar recepción/ });
    expect(screen.getByTestId('aviso-recepcion').textContent).toContain('abre su viaje y adelanta la fecha con «Cambiar viaje»');
  });

  it('el día de transporte ya llegado, el botón está activo y sin aviso', async () => {
    conOrden(orden('2026-01-05T12:00:00.000Z'));
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u2', role: 'empleado', username: 'Otro' }} onClose={() => {}} onCambio={() => {}} />);
    const boton = await screen.findByRole('button', { name: /Confirmar recepción/ });
    expect((boton as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId('aviso-recepcion')).toBeNull();
  });
});
