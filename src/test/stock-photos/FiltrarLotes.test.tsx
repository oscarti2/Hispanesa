import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { FILTROS_VACIOS, aplicarCambio, filtrarLotes, opcionesCampo } from '../../utils/filtrarLotes';

const lote = (marca: string, modelo: string, anio: string, version: string, color: string, i: number) => ({
  id: `p${i}`, dirPath: `stock-photos/GENERICAS/${marca}/${modelo}/${anio}/${version}/${color}`, marca, modelo, anio, version, color,
  photoCount: 3, samplePhotoUrl: '/x.jpg',
});
const LOTES = [
  lote('TOYOTA', 'YARIS CROSS', '2024-2026', 'ACTIVE', 'BLANCO CLASSIC', 1),
  lote('TOYOTA', 'YARIS CROSS', '2024-2026', 'ACTIVE', 'ROJO EMOCIÓN', 2),
  lote('TOYOTA', 'YARIS CROSS', '2021-2023', 'STYLE', 'BLANCO CLASSIC', 3),
  lote('TOYOTA', 'COROLLA', 'TODOS', 'GR SPORT', 'ROJO EMOCIÓN', 4),
  lote('LEXUS', 'LBX', '2024', 'ELEGANT', 'BLANCO SANTORINI', 5),
];

describe('Filtros del catálogo de fotos: marca, modelo, año, versión y color', () => {
  it('cada campo filtra por su valor y los filtros se combinan', () => {
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, marca: 'LEXUS' }).map(l => l.id)).toEqual(['p5']);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, modelo: 'YARIS CROSS' })).toHaveLength(3);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, anio: '2024-2026' })).toHaveLength(2);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, version: 'ACTIVE' })).toHaveLength(2);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, color: 'BLANCO CLASSIC' })).toHaveLength(2);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, modelo: 'YARIS CROSS', anio: '2024-2026', color: 'BLANCO CLASSIC' }).map(l => l.id)).toEqual(['p1']);
  });

  it('el texto libre busca en todos los campos, por palabras y sin tildes', () => {
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, texto: 'yaris active' })).toHaveLength(2);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, texto: 'rojo emocion' })).toHaveLength(2);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, texto: 'toyota 2021' }).map(l => l.id)).toEqual(['p3']);
    expect(filtrarLotes(LOTES, { ...FILTROS_VACIOS, texto: 'no existe' })).toHaveLength(0);
  });

  it('las opciones de cada desplegable dependen de los demás filtros', () => {
    const f = { ...FILTROS_VACIOS, modelo: 'YARIS CROSS' };
    expect(opcionesCampo(LOTES, f, 'marca')).toEqual([{ valor: 'TOYOTA', lotes: 3 }]);          // la marca no se limita a sí misma
    expect(opcionesCampo(LOTES, f, 'version').map(o => o.valor)).toEqual(['ACTIVE', 'STYLE']);
    expect(opcionesCampo(LOTES, f, 'color').map(o => o.valor)).toEqual(['BLANCO CLASSIC', 'ROJO EMOCIÓN']);
    expect(opcionesCampo(LOTES, FILTROS_VACIOS, 'anio').map(o => o.valor)).toEqual(['TODOS', '2021-2023', '2024', '2024-2026']);
  });

  it('al cambiar un filtro se quitan los otros que ya no existen con esa combinación', () => {
    let f = aplicarCambio(LOTES, FILTROS_VACIOS, 'modelo', 'COROLLA');
    f = aplicarCambio(LOTES, f, 'color', 'ROJO EMOCIÓN');
    expect(f).toMatchObject({ modelo: 'COROLLA', color: 'ROJO EMOCIÓN' });
    // pasar a LEXUS: el modelo COROLLA y el color ROJO EMOCIÓN ya no existen
    f = aplicarCambio(LOTES, f, 'marca', 'LEXUS');
    expect(f).toMatchObject({ marca: 'LEXUS', modelo: '', color: '' });
    expect(filtrarLotes(LOTES, f)).toHaveLength(1);
  });
});

vi.mock('../../services/stockPhotosApi', () => ({
  fetchStockPhotosCatalog: vi.fn(async () => ({ packs: LOTES, marcas: ['LEXUS', 'TOYOTA'], totalPhotos: 15, totalPacks: 5 })),
  fetchStockPackPhotos: vi.fn(async () => []),
  suggestStockPack: vi.fn(),
  uploadStockPhotosPack: vi.fn(),
  replaceStockPhotoPlate: vi.fn(),
  fetchMaquetacionStats: vi.fn(async () => ({ total: 0, totalHistorico: 0, fotos: 0, executions: [] })),
  recordStockPhotosExecution: vi.fn(),
  saveStockPackOrder: vi.fn(),
  isOdometerPhoto: vi.fn(() => false),
}));
import { StockPhotosManager } from '../../components/StockPhotosManager';

describe('Explorador del catálogo: desplegables de todos los campos', () => {
  afterEach(() => cleanup());

  it('filtra por modelo, año, versión y color, encadenados, con contador y botón de limpiar', async () => {
    render(<StockPhotosManager />);
    const contador = await screen.findByTestId('contador-lotes');
    await waitFor(() => expect(contador).toHaveTextContent('5 de 5 lotes'));

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'YARIS CROSS' } });
    expect(contador).toHaveTextContent('3 de 5 lotes');
    // las versiones disponibles ya son solo las de ese modelo
    const versiones = within(screen.getByLabelText('Versión')).getAllByRole('option').map(o => (o as HTMLOptionElement).value);
    expect(versiones).toEqual(['', 'ACTIVE', 'STYLE']);

    fireEvent.change(screen.getByLabelText('Año'), { target: { value: '2024-2026' } });
    fireEvent.change(screen.getByLabelText('Color'), { target: { value: 'ROJO EMOCIÓN' } });
    expect(contador).toHaveTextContent('1 de 5 lotes');

    fireEvent.click(screen.getByRole('button', { name: /Limpiar filtros/i }));
    expect(contador).toHaveTextContent('5 de 5 lotes');
    expect(screen.queryByRole('button', { name: /Limpiar filtros/i })).not.toBeInTheDocument();
  });
});
