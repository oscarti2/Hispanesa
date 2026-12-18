import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

vi.mock('../../services/geminiService', () => ({
  uploadPhotoToGCS: vi.fn(async () => ({ success: true, url: 'https://fotos.test/comprobante.jpg' })),
}));
vi.mock('../../lib/imageUtils', () => ({ compressImage: vi.fn(async (b: string) => b) }));

import RecepcionModal from '../../components/logistica/RecepcionModal';

// Km, llaves y libros con sus fotos (obligatorios)
async function rellenarCoche() {
  fireEvent.change(screen.getByLabelText('Kilómetros'), { target: { value: '12500' } });
  fireEvent.change(screen.getByLabelText('Juegos de llaves'), { target: { value: '2 Llaves' } });
  fireEvent.click(screen.getByRole('button', { name: 'ok' }));
  for (const foto of ['Foto del cuentakilómetros', 'Foto de las llaves', 'Foto de los libros']) {
    fireEvent.change(screen.getByLabelText(foto), { target: { files: [new File(['x'], 'f.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByAltText(foto)).toBeTruthy());
  }
}

const orden: any = {
  id: 'o1', vehiculo_id: 'v1', matricula: '1234ABC', marca: 'TOYOTA', modelo: 'C-HR', color: 'BLANCO',
  ubicacion_origen: 'CAMPA BURGOS', ubicacion_destino: 'M45', motivo: 'venta', fecha_limite: '2026-12-20T12:00:00.000Z',
  estado: 'asignado', solicitante_uid: 'u1', solicitante_nombre: 'Vendedor', fecha_solicitud: '2026-12-10T10:00:00.000Z',
  transportista_id: 't1', transportista_nombre: 'Trans Uno', dia_transporte: '2026-12-11T12:00:00.000Z',
};

describe('Confirmar recepción', () => {
  let llamadas: { url: string; body: any }[];
  beforeEach(() => {
    llamadas = [];
    globalThis.fetch = vi.fn(async (url: any, init: any) => {
      llamadas.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined });
      if (String(url).endsWith('/usuarios')) return { ok: true, status: 200, json: async () => [{ id: 'u1', nombre: 'Yo mismo' }, { id: 'u2', nombre: 'Laura' }, { id: 'u3', nombre: 'Pedro' }] } as any;
      return { ok: true, status: 200, json: async () => ({ orden: { ...orden, estado: 'recibido' }, historial: [], comentarios: [] }) } as any;
    }) as any;
  });

  it('por defecto recibe quien cierra; «Otra persona» muestra la lista de usuarios para elegir buscando', async () => {
    const onHecho = vi.fn();
    render(<RecepcionModal orden={orden} usuario={{ id: 'u1', username: 'Yo mismo' }} onClose={() => {}} onHecho={onHecho} />);
    expect((screen.getByLabelText('Yo (Yo mismo)') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText('Otra persona'));
    // La lista sale entera nada más abrirla, sin uno mismo
    await screen.findByText('Laura');
    expect(screen.getByText('Pedro')).toBeTruthy();
    expect(screen.queryAllByLabelText('Yo mismo')).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Buscar o escribir quién recibe'), { target: { value: 'lau' } });
    expect(screen.queryByText('Pedro')).toBeNull();
    fireEvent.click(screen.getByLabelText('Laura'));
    fireEvent.change(screen.getByLabelText('Observaciones'), { target: { value: 'Todo bien' } });
    // Sin km, llaves ni libros no deja confirmar
    fireEvent.click(screen.getByRole('button', { name: /Confirmar recepción/ }));
    expect(await screen.findByText('Falta: Kilómetros, Juegos de llaves, Libros de documentación (OK / KO).')).toBeTruthy();
    expect(screen.getByText('Añadir foto del cuentakilómetros (opcional)')).toBeTruthy();
    expect(llamadas.some((l) => l.url.endsWith('/recibir'))).toBe(false);
    await rellenarCoche();
    fireEvent.click(screen.getByRole('button', { name: /Confirmar recepción/ }));
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    const body = llamadas.find((l) => l.url.endsWith('/recibir'))!.body;
    expect(body).toMatchObject({
      otra_persona: false, receptor_uid: 'u2', observaciones: 'Todo bien',
      km: 12500, llaves: '2 Llaves', libros: 'ok', km_foto: 'https://fotos.test/comprobante.jpg',
    });
    expect(Math.abs(new Date(body.fecha_recepcion).getTime() - Date.now())).toBeLessThan(5 * 60_000);
  });

  it('se puede escribir alguien que no es usuario; sin elegir nada pide quién recibe; no acepta fecha futura', async () => {
    const onHecho = vi.fn();
    render(<RecepcionModal orden={orden} usuario={{ id: 'u1', username: 'Yo' }} onClose={() => {}} onHecho={onHecho} />);
    await rellenarCoche();
    fireEvent.click(screen.getByLabelText('Otra persona'));
    await screen.findByText('Laura');
    fireEvent.click(screen.getByRole('button', { name: /Confirmar recepción/ }));
    expect(await screen.findByText('Elige quién recibe el coche o escribe su nombre.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar o escribir quién recibe'), { target: { value: 'Juan del taller' } });
    fireEvent.click(screen.getByLabelText('Usar «Juan del taller»'));
    fireEvent.change(screen.getByLabelText('Fecha y hora de recepción'), { target: { value: '2099-01-01T10:00' } });
    // El navegador ya lo frena por el máximo del campo; se envía el formulario para comprobar la validación propia
    fireEvent.submit(screen.getByRole('button', { name: /Confirmar recepción/ }).closest('form')!);
    expect(await screen.findByText('La fecha de recepción no puede ser futura.')).toBeTruthy();
    expect(llamadas.some((l) => l.url.endsWith('/recibir'))).toBe(false);
    fireEvent.change(screen.getByLabelText('Fecha y hora de recepción'), { target: { value: '2026-12-11T10:00' } });
    fireEvent.submit(screen.getByRole('button', { name: /Confirmar recepción/ }).closest('form')!);
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(llamadas.find((l) => l.url.endsWith('/recibir'))!.body).toMatchObject({ otra_persona: true, receptor_nombre: 'Juan del taller' });
  });
});
