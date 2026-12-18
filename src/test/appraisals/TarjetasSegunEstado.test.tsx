import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../components/SelectCatalogo', () => ({ default: () => <select aria-label="catalogo" /> }));
vi.mock('../../services/catalogService', () => ({
  fetchCatalog: vi.fn(async () => [{ id: 'm', name: 'MOTORBAFER' }]),
  DEFAULT_SOCIEDADES: ['MOTORBAFER'],
}));

const seguro = (id: string, numero: string, fin: string, estado: string, prima: number, coche: boolean) => ({
  id, compania: 'CASER', numero_poliza: numero, prima, franquicia: 450, fecha_inicio: '2025-01-01', fecha_fin: fin, estado,
  sociedad: 'MOTORBAFER', vehiculo_actual: coche ? { asignacion_id: `a-${id}`, vehiculo_id: id, matricula: `${numero}XYZ`, marca_modelo: 'Toyota', desde: '2025-01-01', prima } : null,
});
const financ = (id: string, numero: number, fin: string, estado: string, financiado: number) => ({
  id, numero, nombre_poliza: 'DEMO TFS', contrato: `C-${numero}`, factura: '', financiado, fecha_inicio: '2025-01-01', fecha_fin: fin, estado,
  vehiculo_id: id, matricula: `${numero}AAA`, bastidor: 'VIN', modelo: 'Toyota',
});

vi.mock('../../services/segurosApi', () => ({
  segurosApi: {
    listarPolizas: vi.fn(async () => [
      seguro('s1', '1001', '2099-01-01', 'activa', 100, true),      // activa con coche
      seguro('s2', '1002', '2099-01-01', 'activa', 200, false),     // activa sin coche
      seguro('s3', '1003', '2020-01-01', 'activa', 300, true),      // vencida (fecha fin pasada)
      seguro('s4', '1004', '2099-01-01', 'cancelada', 400, false),  // cancelada
    ]),
    listarAsignaciones: vi.fn(async () => []),
    cochesEnUso: vi.fn(async () => []),
  },
}));
vi.mock('../../services/financiacionApi', () => ({
  financiacionApi: {
    listarPolizas: vi.fn(async () => [
      financ('f1', 1, '2099-01-01', 'activa', 10000),
      financ('f2', 2, '2020-01-01', 'activa', 25000),      // vencida (sigue activa hasta cerrarse)
      financ('f3', 3, '2099-01-01', 'cancelada', 5000),
    ]),
    cochesFinanciables: vi.fn(async () => []),
  },
}));

import InsuranceModule from '../../components/InsuranceModule';
import FinanciacionModule from '../../components/FinanciacionModule';

const tarjeta = (titulo: string | RegExp) => screen.getAllByText(titulo).map(e => e.closest('button')).find(Boolean)!;

describe('Seguros: el filtro de Estado también filtra las tarjetas', () => {
  it('las tarjetas siguen el estado elegido igual que la sociedad y la compañía', async () => {
    render(<InsuranceModule canManage={false} />);
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('2'));
    expect(tarjeta('Asignadas')).toHaveTextContent('1');
    expect(tarjeta('Sin asignar')).toHaveTextContent('1');
    expect(tarjeta(/Vencidas sin decidir/)).toHaveTextContent('1');

    fireEvent.change(screen.getByDisplayValue('Todos los estados'), { target: { value: 'sin_asignar' } });
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('1'));
    expect(tarjeta('Asignadas')).toHaveTextContent('0');
    expect(tarjeta('Sin asignar')).toHaveTextContent('1');
    expect(tarjeta(/Vencidas sin decidir/)).toHaveTextContent('0');
    expect(tarjeta('Prima activa')).toHaveTextContent('200');

    fireEvent.change(screen.getByDisplayValue('Activas sin asignar'), { target: { value: 'vencida' } });
    await waitFor(() => expect(tarjeta(/Vencidas sin decidir/)).toHaveTextContent('1'));
    expect(tarjeta('Activas')).toHaveTextContent('0');

    fireEvent.change(screen.getByDisplayValue('Vencida'), { target: { value: 'cancelada' } });
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('0'));
    expect(tarjeta(/Vencidas sin decidir/)).toHaveTextContent('0');
  });
});

describe('Financiación: el filtro de Estado también filtra las tarjetas', () => {
  it('las tarjetas siguen el estado elegido', async () => {
    render(<FinanciacionModule canManage={false} />);
    // por defecto el filtro es "Activas": las dos pólizas vigentes (una ya vencida), sin la cancelada
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('2'));
    expect(tarjeta('Financiado activo')).toHaveTextContent('35.000 €');
    expect(tarjeta(/Vencidas sin cerrar/)).toHaveTextContent('1');

    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'cancelada' } });
    await waitFor(() => expect(tarjeta('Activas')).toHaveTextContent('0'));
    expect(tarjeta('Financiado activo')).toHaveTextContent('0 €');
    expect(tarjeta(/Vencidas sin cerrar/)).toHaveTextContent('0');

    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'vencida' } });
    await waitFor(() => expect(tarjeta(/Vencidas sin cerrar/)).toHaveTextContent('1'));
    expect(tarjeta('Financiado activo')).toHaveTextContent('25.000 €');
  });
});
