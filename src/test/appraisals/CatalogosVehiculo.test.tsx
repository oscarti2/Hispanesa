import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const catalogo: Record<string, { id: string; name: string }[]> = {
  sociedades: [{ id: 'motorbafer', name: 'MotorBafer' }],
  combustibles: [{ id: 'gasolina', name: 'GASOLINA' }, { id: 'hibrido', name: 'Híbrido' }],
};
const updateCatalogItem = vi.fn(async (_c: string, id: string, name: string) => ({ id, name }));

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async (c: string) => catalogo[c] || []),
  fetchCatalog: vi.fn(),
  addCatalogItem: vi.fn(),
  deleteCatalogItem: vi.fn(),
  updateCatalogItem: (...a: any[]) => (updateCatalogItem as any)(...a),
}));

import SelectCatalogo, { invalidarCatalogo } from '../../components/SelectCatalogo';
import CatalogManager from '../../components/CatalogManager';

describe('Desplegable de catálogo para datos del vehículo', () => {
  beforeEach(() => invalidarCatalogo('combustibles'));

  it('muestra las opciones del catálogo en mayúsculas y conserva un valor que no está en la lista', async () => {
    const onChange = vi.fn();
    render(<SelectCatalogo catalogo="combustibles" value="Híbrido (Gasolina)" onChange={onChange} />);
    await screen.findByRole('option', { name: 'HÍBRIDO' });
    const valores = screen.getAllByRole('option').map(o => (o as HTMLOptionElement).value);
    expect(valores).toEqual(['', 'GASOLINA', 'HÍBRIDO', 'HÍBRIDO (GASOLINA)']);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('HÍBRIDO (GASOLINA)');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'GASOLINA' } });
    expect(onChange).toHaveBeenCalled();
  });
});

describe('Configuración: modificar una opción de catálogo', () => {
  it('permite corregir el texto sin borrar y volver a crear', async () => {
    render(<CatalogManager />);
    await screen.findByText('MotorBafer');
    fireEvent.click(screen.getByTitle('Modificar opción'));
    const input = screen.getByDisplayValue('MotorBafer');
    fireEvent.change(input, { target: { value: 'MOTOR BAFER' } });
    fireEvent.click(screen.getByTitle('Guardar'));
    await waitFor(() => expect(updateCatalogItem).toHaveBeenCalledWith('sociedades', 'motorbafer', 'MOTOR BAFER', undefined, undefined));
    expect(await screen.findByText('MOTOR BAFER')).toBeInTheDocument();
    expect(screen.getByText(/lo conservan hasta que se editen/)).toBeInTheDocument();
  });
});
