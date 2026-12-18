import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as XLSX from 'xlsx';

vi.mock('../../components/SelectCatalogo', () => ({ default: () => <select aria-label="catalogo" /> }));
const poliza = (id: string, numero: number, nombre: string, financiado: number) => ({
  id, numero, nombre_poliza: nombre, contrato: `C-${numero}`, factura: '', financiado,
  fecha_inicio: '2026-03-18', fecha_fin: '2099-11-13', estado: 'activa',
  vehiculo_id: id, matricula: `${numero}AAA`, bastidor: 'VIN', modelo: 'Toyota',
});
vi.mock('../../services/financiacionApi', () => ({
  financiacionApi: {
    listarPolizas: vi.fn(async () => [poliza('p1', 1, 'DEMO TFS', 10000), poliza('p2', 2, 'SABADELL', 25000)]),
    cochesFinanciables: vi.fn(async () => []),
  },
}));

import FinanciacionModule from '../../components/FinanciacionModule';
import { hojaExcel } from '../../lib/exportarExcel';

describe('Excel de pólizas', () => {
  it('importes y contadores como números y fechas como fechas', () => {
    const hoja = hojaExcel([
      { titulo: 'Nº', valor: (p: any) => p.n, formato: 'entero' },
      { titulo: 'Financiado (€)', valor: (p: any) => p.importe, formato: 'euros' },
      { titulo: 'Inicio', valor: (p: any) => p.inicio, formato: 'fecha' },
      { titulo: 'Contrato', valor: (p: any) => p.contrato },
    ], [{ n: 87, importe: 31188.19, inicio: '2026-10-23', contrato: 'TF2603912588' }, { n: 88, importe: null, inicio: '', contrato: '' }]);
    const celda = (ref: string) => hoja[ref];
    expect(celda('A2')).toMatchObject({ t: 'n', v: 87, z: '0' });
    expect(celda('B2')).toMatchObject({ t: 'n', v: 31188.19, z: '#,##0.00' });
    expect(celda('C2').t).toBe('d');
    expect(celda('C2').z).toBe('dd/mm/yyyy');
    expect((celda('C2').v as Date).toISOString().slice(0, 10)).toBe('2026-10-23');
    expect(celda('D2')).toMatchObject({ t: 's', v: 'TF2603912588' });
    // Sin valor: celda vacía, no un 0
    expect(celda('B3')).toBeUndefined();
    expect(XLSX.utils.sheet_to_json(hoja, { header: 1 })[0]).toEqual(['Nº', 'Financiado (€)', 'Inicio', 'Contrato']);
  });
});

describe('Tarjetas de Financiación según los filtros', () => {
  it('al filtrar por nombre de póliza, las tarjetas cuentan solo esas pólizas', async () => {
    render(<FinanciacionModule canManage={false} />);
    const tarjeta = (titulo: string) => screen.getAllByText(titulo).map(e => e.closest('button')).find(Boolean)!;
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('2'));
    expect(tarjeta('Financiado activo')).toHaveTextContent('35.000 €');
    fireEvent.change(screen.getByLabelText('Nombre de póliza'), { target: { value: 'SABADELL' } });
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('1'));
    expect(tarjeta('Financiado activo')).toHaveTextContent('25.000 €');
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeEnabled();
  });
});
