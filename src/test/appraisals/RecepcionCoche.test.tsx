import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../lib/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'token' } } }));
vi.mock('../../services/geminiService', () => ({ uploadPhotoToGCS: vi.fn() }));

import RecepcionCoche from '../../components/RecepcionCoche';
import { prepararRecepcion, faltanRecepcion, RECEPCION_VACIA } from '../../lib/recepcion';

const completa = {
  km: 45000, km_foto: 'f1', llaves: '2 Llaves', llaves_foto: 'f2', libros: 'ok', libros_foto: 'f3', ubicacion: 'Toyota_Burgos',
};
const vendedor = { id: 'u1', nombre: 'Ana', role: 'vendedor' };
const AHORA = '2026-11-01T10:00:00.000Z';

describe('Reglas de la recepción', () => {
  it('sin nada faltan los 7 datos, fotos incluidas', () => {
    expect(faltanRecepcion(RECEPCION_VACIA)).toHaveLength(7);
    expect(faltanRecepcion(completa as any)).toEqual([]);
  });

  it('a medias se guarda sin tocar la ficha del coche', () => {
    const c = prepararRecepcion({ km: 1000, ubicacion: 'Otros' }, { km: 45000, completar: false }, vendedor, AHORA);
    expect(Object.keys(c)).toEqual(['recepcion']);
    expect(c.recepcion.estado).toBe('borrador');
  });

  it('no se puede completar si falta una foto', () => {
    expect(() => prepararRecepcion({}, { ...completa, km_foto: '', completar: true }, vendedor, AHORA)).toThrow(/Foto del cuentakilómetros/);
  });

  it('al completar registra a quien recibe y actualiza kms y ubicación, con histórico', () => {
    const c = prepararRecepcion({ km: 1000, ubicacion: 'Otros', vehicle_history: [{ date: 'x' }] }, { ...completa, completar: true }, vendedor, AHORA);
    expect(c.recepcion.estado).toBe('completada');
    expect(c.recepcion.usuario_nombre).toBe('Ana');
    expect(c).toMatchObject({ recepcionado: true, recepcionado_por: 'Ana', persona_receptora: 'Ana', fecha_recepcion: '2026-11-01', km: 45000, ubicacion: 'Toyota_Burgos', location: 'Toyota_Burgos' });
    expect(c.manually_modified_fields).toEqual(expect.arrayContaining(['km', 'ubicacion']));
    expect(c.vehicle_history).toHaveLength(2);
    expect(c.vehicle_history[1].changes.km).toEqual({ old: 1000, new: 45000 });
  });

  it('una recepción completada solo la corrige un Súper-Admin; un invitado no registra', () => {
    const coche = { recepcion: { estado: 'completada' } };
    expect(() => prepararRecepcion(coche, completa, vendedor, AHORA)).toThrow(/ya está completada/);
    expect(() => prepararRecepcion(coche, { ...completa, completar: true }, { ...vendedor, role: 'admin' }, AHORA)).not.toThrow();
    expect(() => prepararRecepcion({}, completa, { ...vendedor, role: 'invitado' }, AHORA)).toThrow(/permiso/);
  });
});

describe('Pantalla de recepción', () => {
  const ubicaciones = [{ id: 'a', name: 'Toyota_Burgos' }];

  it('sin recepción ofrece registrarla y abre la pantalla con todos los campos', () => {
    render(<RecepcionCoche coche={{ id: 'c1', plate: '1234ABC' }} ubicaciones={ubicaciones} user={{ role: 'vendedor' }} onGuardado={vi.fn()} />);
    expect(screen.getByText(/Pendiente de recepción/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Registrar recepción/ }));
    expect(screen.getByLabelText('Kilómetros')).toBeInTheDocument();
    expect(screen.getByLabelText('Juegos de llaves')).toBeInTheDocument();
    expect(screen.getByLabelText('Foto de los libros')).toBeInTheDocument();
    expect(screen.getByLabelText('Ubicación actual')).toBeInTheDocument();
  });

  it('avisa de lo que falta y no envía nada', () => {
    const onGuardado = vi.fn();
    render(<RecepcionCoche coche={{ id: 'c1' }} ubicaciones={ubicaciones} user={{ role: 'vendedor' }} onGuardado={onGuardado} />);
    fireEvent.click(screen.getByRole('button', { name: /Registrar recepción/ }));
    fireEvent.click(screen.getByRole('button', { name: /Completar recepción/ }));
    expect(screen.getByText(/Falta: Kilómetros/)).toBeInTheDocument();
    expect(onGuardado).not.toHaveBeenCalled();
  });

  it('completada: muestra quién la recibió y solo el Súper-Admin puede corregirla', () => {
    const coche = { id: 'c1', recepcion: { ...completa, estado: 'completada', usuario_nombre: 'Ana', completada_en: AHORA } };
    const { rerender } = render(<RecepcionCoche coche={coche} ubicaciones={ubicaciones} user={{ role: 'vendedor' }} onGuardado={vi.fn()} />);
    expect(screen.getByText(/Recibido por Ana el 01\/11\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Corregir/ })).not.toBeInTheDocument();
    rerender(<RecepcionCoche coche={coche} ubicaciones={ubicaciones} user={{ role: 'admin' }} onGuardado={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Corregir recepción/ })).toBeInTheDocument();
  });
});

describe('Recepción al dar de alta el coche', () => {
  it('no llama al servidor: los datos pasan al coche que se está creando', () => {
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    const guardarEnAlta = vi.fn(() => ({ recepcion: { estado: 'borrador' } }));
    const onGuardado = vi.fn();
    render(<RecepcionCoche coche={{ plate: '1234ABC' }} ubicaciones={[]} user={{ role: 'vendedor' }} guardarEnAlta={guardarEnAlta} onGuardado={onGuardado} />);
    expect(screen.getByText(/Se guardará al crearlo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Registrar recepción/ }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar y seguir después/ }));
    return vi.waitFor(() => {
      expect(guardarEnAlta).toHaveBeenCalled();
      expect(onGuardado).toHaveBeenCalledWith({ recepcion: { estado: 'borrador' } });
      expect(fetchMock).not.toHaveBeenCalled();
      vi.unstubAllGlobals();
    });
  });

  it('una recepción ya completada se puede corregir mientras el coche no se ha creado', () => {
    const coche = { recepcion: { ...completa, estado: 'completada', usuario_nombre: 'Ana', completada_en: AHORA } };
    render(<RecepcionCoche coche={coche} ubicaciones={[]} user={{ role: 'vendedor' }} guardarEnAlta={vi.fn()} onGuardado={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Corregir recepción/ })).toBeInTheDocument();
  });
});
