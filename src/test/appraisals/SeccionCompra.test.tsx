import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../services/catalogService', () => ({ getCatalogItems: vi.fn(async () => []) }));
vi.mock('../../services/warrantyService', () => ({
  calculateWarrantyMonths: () => ({ months: 12, label: '12 Meses', isSpecialBrand: false }),
  getWarrantyConfig: vi.fn(async () => ({})),
  DEFAULT_WARRANTY_CONFIG: {},
}));

import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';
import { esCompraEfectiva, destinoPermiteAsignar } from '../../lib/compra';

const catalogs = { sociedades: [], origenes: [], estados_coche: [], ubicaciones: [], estados_venta: [] };
const fechaContable = () => screen.getByLabelText('Fecha Entrada Contable') as HTMLInputElement;

describe('Sección de compra', () => {
  it('sin tipo indicado la compra es Efectiva; da igual mayúsculas o minúsculas', () => {
    expect(esCompraEfectiva(undefined)).toBe(true);
    expect(esCompraEfectiva('EFECTIVA')).toBe(true);
    expect(esCompraEfectiva('Virtual')).toBe(false);
  });

  it('muestra los nombres nuevos', () => {
    render(<PurchaseLogisticsForm formData={{}} catalogs={catalogs} isEditing />);
    expect(screen.getByText('Sociedad')).toBeInTheDocument();
    expect(screen.getByText('Fecha Registro *')).toBeInTheDocument();
    expect(screen.getByText('Fecha Entrada Contable')).toBeInTheDocument();
    expect(screen.queryByText(/Sociedad Compradora/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fecha de Creación/)).not.toBeInTheDocument();
  });

  it('la fecha contable solo se habilita en compras Efectivas', () => {
    const { rerender } = render(<PurchaseLogisticsForm formData={{ tipo_compra: 'Efectiva' }} catalogs={catalogs} isEditing />);
    expect(fechaContable().disabled).toBe(false);
    rerender(<PurchaseLogisticsForm formData={{ tipo_compra: 'Virtual' }} catalogs={catalogs} isEditing />);
    expect(fechaContable().disabled).toBe(true);
  });

  it('al pasar a Virtual se vacía la fecha contable', () => {
    const setFormData = vi.fn();
    render(<PurchaseLogisticsForm formData={{ tipo_compra: 'Efectiva', fecha_entrada: '2026-10-01' }} setFormData={setFormData} catalogs={catalogs} isEditing />);
    const tipo = screen.getByDisplayValue('Efectiva');
    fireEvent.change(tipo, { target: { value: 'Virtual' } });
    expect(setFormData).toHaveBeenLastCalledWith(expect.objectContaining({ tipo_compra: 'Virtual', fecha_entrada: '' }));
  });

  it('Destino sigue disponible, ahora en Estado y Ubicación', () => {
    render(<PurchaseLogisticsForm formData={{ destino: 'DEMO' }} catalogs={catalogs} isEditing={false} />);
    expect(screen.getByText('Destino')).toBeInTheDocument();
    expect(screen.getByText('DEMO')).toBeInTheDocument();
  });
});

describe('Ubicación', () => {
  const asignado = () => screen.getByLabelText('Asignado A') as HTMLInputElement;

  it('Asignado A solo aplica a Demo, Sponsor y Sustitución', () => {
    for (const d of ['DEMO', 'Sponsor', 'SUSTITUCIÓN', 'Sustitucion']) expect(destinoPermiteAsignar(d)).toBe(true);
    for (const d of ['VENTA', 'COMPRAVENTA', '', undefined]) expect(destinoPermiteAsignar(d)).toBe(false);
  });

  it('se habilita según el destino', () => {
    const { rerender } = render(<PurchaseLogisticsForm formData={{ destino: 'DEMO' }} catalogs={catalogs} isEditing />);
    expect(asignado().disabled).toBe(false);
    rerender(<PurchaseLogisticsForm formData={{ destino: 'VENTA' }} catalogs={catalogs} isEditing />);
    expect(asignado().disabled).toBe(true);
  });

  it('al elegir un destino que no aplica se vacía Asignado A', () => {
    const setFormData = vi.fn();
    render(<PurchaseLogisticsForm formData={{ destino: 'DEMO', coche_asignado_a: 'Ana' }} setFormData={setFormData} catalogs={catalogs} isEditing />);
    fireEvent.change(screen.getByDisplayValue('DEMO'), { target: { value: 'VENTA' } });
    expect(setFormData).toHaveBeenLastCalledWith(expect.objectContaining({ destino: 'VENTA', coche_asignado_a: '' }));
  });

  it('el orden es Estado, Destino, Concesionario, Ubicación y Asignado A', () => {
    render(<PurchaseLogisticsForm formData={{}} catalogs={catalogs} isEditing={false} />);
    const textos = screen.getAllByText(/^(Estado del Coche|Destino|Concesionario|Ubicación|Asignado A)$/, { selector: 'p' }).map(e => e.textContent);
    expect(textos).toEqual(['Estado del Coche', 'Destino', 'Concesionario', 'Ubicación', 'Asignado A']);
  });
});
