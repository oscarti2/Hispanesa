import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', getIdToken: vi.fn(() => Promise.resolve('t')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' },
}));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), getDocs: vi.fn(() => Promise.resolve({ docs: [] })), setDoc: vi.fn(), addDoc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })), doc: vi.fn(), query: vi.fn(),
  orderBy: vi.fn(), where: vi.fn(), limit: vi.fn(), deleteDoc: vi.fn(), updateDoc: vi.fn(), serverTimestamp: vi.fn(),
}));

import ReportsModule from '../../components/ReportsModule';
import { esCampoFecha, parseFechaInforme, fechaDeCampo, fechaEnRango } from '../../components/reports/reportDates';

describe('Campos de fecha en Informes', () => {
  it('reconoce las fechas, incluida la Fecha de Venta', () => {
    for (const k of ['sold_date', 'fecha_factura', 'fecha_creacion', 'created_at', 'recepcion_fecha', 'reservation_date', 'renting_ultima_carga', 'fecha_cualquiera', 'otra_date']) {
      expect(esCampoFecha(k)).toBe(true);
    }
    expect(esCampoFecha('sale_price')).toBe(false);
    expect(esCampoFecha('plate')).toBe(false);
  });

  it('entiende los formatos guardados', () => {
    expect(parseFechaInforme('2026-12-01')).toEqual(new Date(2026, 11, 1));
    expect(parseFechaInforme('01/12/2026')).toEqual(new Date(2026, 11, 1));
    expect(parseFechaInforme('4/2025')).toEqual(new Date(2025, 3, 1));
    expect(parseFechaInforme('2025')).toEqual(new Date(2025, 0, 1));
    expect(parseFechaInforme({ seconds: 0 })).toEqual(new Date(0));
    expect(parseFechaInforme('')).toBeNull();
    expect(parseFechaInforme('no es fecha')).toBeNull();
  });

  it('el rango incluye los dos días y deja fuera los coches sin fecha', () => {
    const d = new Date(2026, 11, 1, 18, 30);
    expect(fechaEnRango(d, '2026-12-01', '2026-12-01')).toBe(true);
    expect(fechaEnRango(d, '2026-11-01', '2026-11-30')).toBe(false);
    expect(fechaEnRango(d, '2026-11-01', '')).toBe(true);
    expect(fechaEnRango(d, '', '2026-11-30')).toBe(false);
    expect(fechaEnRango(null, '2026-11-01', '')).toBe(false);
    expect(fechaEnRango(null, '', '')).toBe(true);
  });

  it('la Fecha de Venta usa también la fecha de venta antigua y la recepción su objeto', () => {
    expect(fechaDeCampo('sold_date', { fecha_venta: '2026-10-23' })).toEqual(new Date(2026, 9, 23));
    expect(fechaDeCampo('recepcion_fecha', { recepcion: { completada_en: '2026-10-05' } })).toEqual(new Date(2026, 9, 5));
  });
});

const coche = (plate: string, sold_date: string) => ({
  id: plate, _collection: 'vehicles', entity_type: 'vehiculo', car_type: 'COMPRA', status: 'vendido', vendido: true,
  estado_venta: 'Vendido', plate, brand_model: 'Toyota Yaris', sold_date, created_at: '2026-01-01',
});

describe('Filtro «Fecha de Venta» en un informe de Vehículos', () => {
  it('pide Desde / Hasta y filtra por el rango, no por texto', () => {
    render(<ReportsModule appraisals={[coche('1111AAA', '2026-10-23'), coche('2222BBB', '2026-12-01')] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Vehículos/ }));
    fireEvent.click(screen.getAllByText('Matrícula')[0]);
    // Habilitar el filtro Fecha de Venta (segunda aparición: lista de Filtros Habilitados)
    fireEvent.click(screen.getAllByText('Fecha de Venta')[1]);
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    const desde = screen.getByText('Fecha de Venta (Desde)').parentElement!.querySelector('input')!;
    const hasta = screen.getByText('Fecha de Venta (Hasta)').parentElement!.querySelector('input')!;
    expect(desde).toHaveAttribute('type', 'date');
    expect(hasta).toHaveAttribute('type', 'date');

    fireEvent.change(desde, { target: { value: '2026-12-01' } });
    fireEvent.change(hasta, { target: { value: '2026-12-31' } });
    expect(screen.getByText('2222BBB')).toBeInTheDocument();
    expect(screen.queryByText('1111AAA')).not.toBeInTheDocument();
  });
});
