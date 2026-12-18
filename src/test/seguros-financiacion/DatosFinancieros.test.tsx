import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../services/catalogService', () => ({ getCatalogItems: vi.fn(async () => []) }));
vi.mock('../../services/warrantyService', () => ({
  calculateWarrantyMonths: () => ({ months: 12, label: '12 Meses', isSpecialBrand: false }),
  getWarrantyConfig: vi.fn(async () => ({})),
  DEFAULT_WARRANTY_CONFIG: {},
}));

import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';
import { puedeVerDatosFinancieros, CAMPOS_FINANCIEROS } from '../../lib/permissions';
import { esCochePropioComprado } from '../../lib/precios';

const catalogs = { sociedades: [], origenes: [], estados_coche: [], ubicaciones: [], estados_venta: [] };
const coche: any = { precio_compra_entrada: 12345, pvp_contado: 19990, tipo_iva: 'IVA', reacond: 400, peritacion_danos: 321, franquicias: 654, valor_tasacion: 11111, impuesto_matriculacion: 222 };
const vendedor: any = { id: 'v', username: 'v', role: 'vendedor' };
const conCasilla: any = { ...vendedor, ver_datos_financieros: true };
const admin: any = { id: 'a', username: 'a', role: 'admin' };
const ficha = (user: any, extra: any = {}) => render(
  <PurchaseLogisticsForm formData={coche} catalogs={catalogs} user={user} isEditing={false} {...extra} />
);

describe('Acceso a datos financieros', () => {
  it('Súper-Admin siempre; el resto solo con la casilla', () => {
    expect(puedeVerDatosFinancieros(admin)).toBe(true);
    expect(puedeVerDatosFinancieros(conCasilla)).toBe(true);
    expect(puedeVerDatosFinancieros(vendedor)).toBe(false);
    expect(puedeVerDatosFinancieros(null)).toBe(false);
  });

  it('sin acceso no aparecen Datos de Compra ni Datos Estimativos, y sí la venta y el estado', () => {
    ficha(vendedor);
    expect(screen.getByText('Datos de Venta y Estado')).toBeInTheDocument();
    expect(screen.getByText('Datos de Venta')).toBeInTheDocument();
    expect(screen.getByText('Clasificación y Estado')).toBeInTheDocument();
    expect(screen.queryByText('Datos Estimativos')).not.toBeInTheDocument();
    for (const importe of [/12\.345/, /11\.111/, /654/, /321/, /222/]) expect(screen.queryByText(importe)).not.toBeInTheDocument();
    expect(screen.queryByText('IVA (€)')).not.toBeInTheDocument();
    expect(screen.queryByText('Margen (€)')).not.toBeInTheDocument();
    expect(screen.queryByText('Tipo VO')).not.toBeInTheDocument();
    expect(screen.getAllByText('19.990 €').length).toBeGreaterThan(0);
  });

  it('con la casilla se ven todas las subsecciones', () => {
    ficha(conCasilla);
    expect(screen.getByText('Datos Financieros y Venta')).toBeInTheDocument();
    expect(screen.getByText('Datos Estimativos')).toBeInTheDocument();
    expect(screen.getByText('12.345 €')).toBeInTheDocument();
    expect(screen.getByText('11.111 €')).toBeInTheDocument();
    expect(screen.getByText('Tipo VO')).toBeInTheDocument();
  });

  it('en el alta, sin acceso, solo se pide el precio de compra', () => {
    render(<PurchaseLogisticsForm formData={{}} catalogs={catalogs} user={vendedor} isEditing esAlta />);
    expect(screen.getByText(/Precio Compra Sin IVA/)).toBeInTheDocument();
    expect(screen.queryByText('Reacondicionamiento (€)')).not.toBeInTheDocument();
    expect(screen.queryByText('Margen (€)')).not.toBeInTheDocument();
    expect(screen.queryByText('Franquicias (€)')).not.toBeInTheDocument();
  });

  it('al editar un coche existente, sin acceso, no se pide ni se ve el precio de compra', () => {
    render(<PurchaseLogisticsForm formData={coche} catalogs={catalogs} user={vendedor} isEditing />);
    expect(screen.queryByText(/Precio Compra Sin IVA/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('12345')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('11111')).not.toBeInTheDocument();
  });

  it('los campos nuevos también se ocultan en Informes e Histórico', () => {
    for (const campo of ['impuesto_matriculacion', 'peritacion_danos', 'franquicias', 'valor_tasacion', 'margen']) {
      expect(CAMPOS_FINANCIEROS).toContain(campo);
    }
  });
});

describe('La oferta solo se oculta en coches comprados por nosotros', () => {
  it('compras y tasaciones ya compradas sí; tasaciones, Ayvens y renting no', () => {
    expect(esCochePropioComprado({ car_type: 'COMPRA' })).toBe(true);
    expect(esCochePropioComprado({ car_type: 'TASACION', bought: true })).toBe(true);
    expect(esCochePropioComprado({ car_type: 'TASACION', status: 'tasado' })).toBe(false);
    expect(esCochePropioComprado({ car_type: 'ALD', bought: true })).toBe(false);
    expect(esCochePropioComprado({ car_type: 'RENTING', status: 'comprado' })).toBe(false);
  });
});
