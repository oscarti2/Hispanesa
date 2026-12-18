import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { onAuthStateChanged } from 'firebase/auth';
import fs from 'fs';
import path from 'path';
import App from '../../App';
import { fetchAppraisalsFromApi } from '../../services/appraisalsApi';

vi.mock('../../services/appraisalsApi', () => ({
  fetchAppraisalsFromApi: vi.fn(),
}));

const tasacion1 = {
  id: 'tas-1',
  plate: '9999ZZZ',
  brand_model: 'Toyota Yaris',
  car_type: 'TASACION',
  status: 'tasado',
  client_name: 'Ana',
  created_at: { toMillis: () => Date.now(), toDate: () => new Date() },
};

const stockBafer = {
  id: 'bafer-1',
  plate: '1111AAA',
  brand_model: 'Toyota Corolla',
  car_type: 'COMPRA',
  status: 'comprado',
  concesionario: 'TOYOTA BURGOS',
  sociedad: 'BAFER',
  estado_venta: 'En venta',
  portal_status: 'Visible',
  created_at: { toMillis: () => Date.now(), toDate: () => new Date() },
};

const stockAyvens1 = {
  id: 'ayvens-1',
  plate: '2222BBB',
  brand_model: 'SEAT Leon',
  car_type: 'ALD',
  status: 'comprado',
  ubicacion: 'CAT SOTO',
  concesionario: 'Ayvens',
  estado_venta: 'En venta',
  portal_status: 'Visible',
  created_at: { toMillis: () => Date.now(), toDate: () => new Date() },
};

const stockAyvens2 = {
  id: 'ayvens-2',
  plate: '3333CCC',
  brand_model: 'VW Golf',
  car_type: 'COMPRA',
  status: 'comprado',
  concesionario: 'Ayvens - Leganés - Madrid',
  estado_venta: 'En venta',
  portal_status: 'Visible',
  created_at: { toMillis: () => Date.now(), toDate: () => new Date() },
};

describe('Vista de Stock y botones Exportar homogéneos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(onAuthStateChanged).mockImplementation((_auth, cb: any) => {
      cb({
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      });
      return () => {};
    });
    vi.mocked(fetchAppraisalsFromApi).mockResolvedValue([tasacion1, stockBafer, stockAyvens1, stockAyvens2] as any);
  });

  afterEach(() => {
    cleanup();
  });

  it('muestra Exportar en rojo al lado del título en Tasaciones, Compras y Stock sin numerito en filtros, y en Stock incluye Ayvens arriba y filtro select', async () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('.btn-excel');
    expect(css).not.toMatch(/\.btn-excel\s*\{[^}]*emerald/);
    expect(css).toMatch(/\.btn-excel\s*\{[^}]*bg-toyota-red/);

    render(<App />);

    // 1. Tasaciones: botón Exportar junto a "Historial de Tasaciones" y sin contador en filtros
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial de Tasaciones' })).toBeInTheDocument();
    });
    const tasTitle = screen.getByRole('heading', { name: 'Historial de Tasaciones' });
    expect(within(tasTitle.parentElement as HTMLElement).getByRole('button', { name: /^Exportar$/ })).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ vehículos$/i)).not.toBeInTheDocument();

    // 2. Compras: botón Exportar junto a "Historial y Gestión de Compras" y sin contador en filtros
    const comprasBtns = screen.getAllByRole('button', { name: /^Compras$/i });
    fireEvent.click(comprasBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Historial y Gestión de Compras' })).toBeInTheDocument();
    });
    const comprasTitle = screen.getByRole('heading', { name: 'Historial y Gestión de Compras' });
    expect(within(comprasTitle.parentElement as HTMLElement).getByRole('button', { name: /^Exportar$/ })).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ vehículos$/i)).not.toBeInTheDocument();

    // 3. Stock: KPIs arriba (Total Vehículos y Ayvens), Exportar junto al título, sin check ni contador en filtros
    const stockBtns = screen.getAllByRole('button', { name: /^Stock$/i });
    fireEvent.click(stockBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Stock de Vehículos' })).toBeInTheDocument();
    });

    const stockTitle = screen.getByRole('heading', { name: 'Stock de Vehículos' });
    expect(within(stockTitle.parentElement as HTMLElement).getByRole('button', { name: /^Exportar$/ })).toBeInTheDocument();

    expect(screen.getByText('Total Vehículos')).toBeInTheDocument();
    const ayvensCard = screen.getByTestId('stock-kpi-ayvens');
    expect(within(ayvensCard).getByText('Ayvens')).toBeInTheDocument();
    expect(within(ayvensCard).getByText('2')).toBeInTheDocument();

    const totalCard = screen.getByText('Total Vehículos').closest('.card') as HTMLElement;
    expect(within(totalCard).getByText('1')).toBeInTheDocument();

    expect(screen.queryByRole('checkbox', { name: /Incluir Ayvens/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+ vehículos$/i)).not.toBeInTheDocument();

    const filtroAyvens = screen.getByLabelText('Incluir Ayvens') as HTMLSelectElement;
    expect(filtroAyvens.tagName).toBe('SELECT');
    expect(filtroAyvens.value).toBe('no');
    expect(within(filtroAyvens).getByRole('option', { name: 'No Incluir' })).toBeInTheDocument();
    expect(within(filtroAyvens).getByRole('option', { name: 'Incluir' })).toBeInTheDocument();

    expect(screen.getByText('1111AAA')).toBeInTheDocument();
    expect(screen.queryByText('2222BBB')).not.toBeInTheDocument();

    fireEvent.change(filtroAyvens, { target: { value: 'si' } });
    await waitFor(() => {
      expect(within(totalCard).getByText('3')).toBeInTheDocument();
    });
    expect(screen.getByText('2222BBB')).toBeInTheDocument();
    expect(screen.getByText('3333CCC')).toBeInTheDocument();
  });
});
