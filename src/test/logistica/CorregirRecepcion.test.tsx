// Una recepción confirmada se puede corregir (quien la confirmó, el responsable o un Súper-Admin), con los datos ya puestos.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u2', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));
vi.mock('../../services/geminiService', () => ({ uploadPhotoToGCS: vi.fn() }));
vi.mock('../../lib/imageUtils', () => ({ compressImage: vi.fn(async (b: string) => b) }));

import DetalleOrdenModal from '../../components/logistica/DetalleOrdenModal';

const recibida: any = {
  id: 'o1', vehiculo_id: 'v1', matricula: '0117MHB', marca: 'LEXUS', modelo: 'NX', color: 'GRIS',
  ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'Lexus_Leon', motivo: 'venta', fecha_limite: '2026-12-20T12:00:00.000Z',
  estado: 'recibido', solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: '2026-12-10T10:00:00.000Z',
  transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2026-12-17T12:00:00.000Z',
  fecha_recepcion: '2026-12-17T16:30:00.000Z', cerrado_por_uid: 'u2', receptor_uid: 'u2', receptor_nombre: 'Otro',
  observaciones_recepcion: 'Sin golpes',
  recepcion_coche: { km: 126718, km_foto: '', llaves: '2 Llaves', llaves_foto: '', libros: 'ok', libros_foto: '' },
};

function api() {
  const llamadas: { url: string; body: any }[] = [];
  globalThis.fetch = vi.fn(async (url: string, init?: any) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    llamadas.push({ url, body });
    const orden = url.includes('corregir-recepcion') ? { ...recibida, recepcion_coche: { ...recibida.recepcion_coche, km: body.km } } : recibida;
    return { ok: true, status: 200, json: async () => (url.includes('/usuarios') ? [] : { orden, historial: [], comentarios: [] }) };
  }) as any;
  return llamadas;
}

describe('Detalle de la orden: corregir la recepción', () => {
  it('quien la confirmó ve «Corregir recepción»; la ventana trae los datos y pide motivo', async () => {
    const llamadas = api();
    const onCambio = vi.fn();
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u2', role: 'empleado', username: 'Otro' }} onClose={() => {}} onCambio={onCambio} />);
    fireEvent.click(await screen.findByRole('button', { name: /Corregir recepción/ }));
    const km = screen.getByLabelText('Kilómetros') as HTMLInputElement;
    expect(km.value).toBe('126718');
    expect((screen.getByLabelText('Juegos de llaves') as HTMLSelectElement).value).toBe('2 Llaves');
    expect((screen.getByLabelText('Observaciones') as HTMLTextAreaElement).value).toBe('Sin golpes');

    fireEvent.change(km, { target: { value: '126178' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }));
    expect(await screen.findByText('Indica el motivo de la corrección.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Motivo de la corrección'), { target: { value: 'Km mal tecleados' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar corrección' }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith('Recepción de 0117MHB corregida.'));
    const envio = llamadas.find((l) => l.url.includes('corregir-recepcion'))!;
    expect(envio.body).toMatchObject({ km: 126178, llaves: '2 Llaves', libros: 'ok', motivo: 'Km mal tecleados', observaciones: 'Sin golpes' });
  });

  it('otro usuario que no la confirmó ni es responsable no ve el botón', async () => {
    api();
    render(<DetalleOrdenModal ordenId="o1" usuario={{ id: 'u5', role: 'empleado', username: 'Ajeno' }} onClose={() => {}} onCambio={() => {}} />);
    await screen.findAllByText('0117MHB', { exact: false });
    expect(screen.queryByRole('button', { name: /Corregir recepción/ })).toBeNull();
  });
});
