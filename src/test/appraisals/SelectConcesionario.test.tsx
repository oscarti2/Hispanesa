import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async () => [
    { id: 'toyota_rivas', name: 'Toyota_Rivas' },
    { id: 'toyota_burgos', name: 'Toyota_Burgos' },
    { id: 'lexus_leon', name: 'Lexus_Leon' },
    { id: 'toyota_aranda', name: 'Toyota_Aranda de Duero' },
  ]),
}));

import SelectConcesionario from '../../components/SelectConcesionario';

const opciones = (sel: HTMLSelectElement) => Array.from(sel.options).map(o => o.value);

describe('Concesionario: desplegable de Configuración > Concesionarios', () => {
  it('las opciones salen solo del catálogo, en mayúsculas y sin guiones bajos', async () => {
    render(<SelectConcesionario value="" onChange={vi.fn()} />);
    const sel = (await screen.findByTestId('select-concesionario')) as HTMLSelectElement;
    await waitFor(() => expect(opciones(sel)).toContain('TOYOTA RIVAS'));
    expect(opciones(sel)).toEqual(['', 'TOYOTA RIVAS', 'TOYOTA BURGOS', 'LEXUS LEON', 'TOYOTA ARANDA']);
  });

  it('muestra el concesionario guardado y permite elegir otro, sin texto libre', async () => {
    const onChange = vi.fn();
    render(<SelectConcesionario value="Toyota Burgos" onChange={onChange} />);
    const sel = (await screen.findByTestId('select-concesionario')) as HTMLSelectElement;
    await waitFor(() => expect(sel.value).toBe('TOYOTA BURGOS'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.change(sel, { target: { value: 'LEXUS LEON' } });
    expect(onChange).toHaveBeenCalled();
  });

  it('un valor que no está en el catálogo (p. ej. una ubicación) sale marcado para corregirlo', async () => {
    render(<SelectConcesionario value="EXPO VO HISPANESA" onChange={vi.fn()} />);
    const sel = (await screen.findByTestId('select-concesionario')) as HTMLSelectElement;
    await waitFor(() => expect(screen.getByText('EXPO VO HISPANESA (no está en Concesionarios)')).toBeInTheDocument());
    expect(sel.value).toBe('EXPO VO HISPANESA');
  });

  it('un coche sin concesionario guardado queda en "Selecciona..." y no coge el de la ubicación', async () => {
    render(<SelectConcesionario value={undefined} onChange={vi.fn()} />);
    const sel = (await screen.findByTestId('select-concesionario')) as HTMLSelectElement;
    await waitFor(() => expect(opciones(sel)).toContain('LEXUS LEON'));
    expect(sel.value).toBe('');
  });
});
