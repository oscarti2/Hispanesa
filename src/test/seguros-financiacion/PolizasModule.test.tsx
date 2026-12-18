import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../components/InsuranceModule', () => ({ default: () => <div>Pantalla de seguros</div> }));
vi.mock('../../components/SelectCatalogo', () => ({ default: () => <select aria-label="Nombre de póliza (catálogo)" /> }));
vi.mock('../../services/financiacionApi', () => ({
  financiacionApi: {
    listarPolizas: vi.fn(async () => [{
      id: 'p1', numero: 7, nombre_poliza: 'DEMO TFS', contrato: 'TF2603818373', factura: 'N260035906',
      financiado: 32150.23, fecha_inicio: '2026-03-18', fecha_fin: '2099-11-13', estado: 'activa',
      vehiculo_id: 'c1', matricula: 'X8955NLL', bastidor: 'JTMBBBBD80J003558', modelo: 'Toyota C-HR+',
    }]),
    cochesFinanciables: vi.fn(async () => []),
  },
}));

import PolizasModule from '../../components/PolizasModule';

describe('Sección Pólizas', () => {
  it('con los dos permisos muestra las pestañas Seguros y Financiación', async () => {
    render(<PolizasModule verSeguros gestionarSeguros={false} verFinanciacion gestionarFinanciacion={false} />);
    expect(screen.getByText('Pantalla de seguros')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Financiación/ }));
    expect(await screen.findByText('TF2603818373')).toBeInTheDocument();
    expect(screen.getByText('X8955NLL')).toBeInTheDocument();
    expect(screen.getAllByText('32.150,23 €').length).toBeGreaterThan(0);
    // Sin permiso de gestionar no se pueden dar de alta pólizas
    expect(screen.queryByRole('button', { name: /Nueva póliza/ })).not.toBeInTheDocument();
  });

  it('solo con Financiación abre directamente esa pestaña, sin selector', async () => {
    render(<PolizasModule verSeguros={false} gestionarSeguros={false} verFinanciacion gestionarFinanciacion />);
    expect(screen.queryByText('Pantalla de seguros')).not.toBeInTheDocument();
    expect((await screen.findAllByText('DEMO TFS')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Nueva póliza/ })).toBeInTheDocument();
  });
});
