import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(() => ({})), updateDoc: vi.fn(async () => undefined) }));
vi.mock('../../services/polizaAviso', () => ({ comprobarPolizaTrasCambio: vi.fn() }));
vi.mock('../../services/catalogService', async () => {
  const real: any = await vi.importActual('../../services/catalogService');
  const listas: Record<string, string[]> = {
    sociedades: ['AUTOBAFER', 'MOTORBAFER'],
    tipos_venta: real.DEFAULT_TIPOS_VENTA,
    productos_adicionales_venta: real.DEFAULT_PRODUCTOS_ADICIONALES_VENTA,
    entidades_financieras: real.DEFAULT_ENTIDADES_FINANCIERAS,
  };
  return { ...real, getCatalogItems: vi.fn(async (k: string) => (listas[k] || []).map(name => ({ id: name, name }))) };
});

import SalesDetailsModal from '../../components/SalesDetailsModal';
import { DEFAULT_TIPOS_VENTA, DEFAULT_PRODUCTOS_ADICIONALES_VENTA, DEFAULT_ENTIDADES_FINANCIERAS } from '../../services/catalogService';

const usuarios = { u1: 'Ana', u2: 'Luis' };
const abrir = (appraisal: any, onSave = vi.fn()) => {
  render(<SalesDetailsModal isOpen onClose={vi.fn()} appraisal={appraisal} usersMap={usuarios} user={{ id: 'u1', username: 'Ana' } as any} onSave={onSave} />);
  return onSave;
};

describe('Catálogos de la venta', () => {
  it('trae las opciones pedidas por defecto', () => {
    expect(DEFAULT_TIPOS_VENTA).toEqual(['Contado', 'Financiación lineal', 'Easy', 'Privilege']);
    expect(DEFAULT_PRODUCTOS_ADICIONALES_VENTA).toEqual(['CARE', 'SEGURO TOYOTA/LEXUS', 'SEGURO EXTERNO', 'GASTOS', 'TAKUMA']);
    expect(DEFAULT_ENTIDADES_FINANCIERAS).toEqual(['TFS', 'LFS', 'Santander', 'Sabadell', 'Caixa', 'BBVA']);
  });
});

describe('Ventana de registro de venta', () => {
  it('muestra las cuatro secciones y propone la sociedad del coche y el PVP', async () => {
    abrir({ id: 'c1', sociedad: 'AUTOBAFER', pvp_contado: 24990, sale_price: 0 });
    for (const t of ['Datos Venta', 'Fechas', 'Productos Adicionales']) expect(screen.getByText(t)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Sociedad que vende')).toHaveValue('AUTOBAFER'));
    expect(screen.getByLabelText(/Precio de Venta/)).toHaveValue(24990);
    expect(screen.getByLabelText('Nombre y apellidos comprador')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'SEGURO TOYOTA/LEXUS' })).toBeInTheDocument();
    expect(screen.queryByText('Forma de Pago')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tipo de pago')).not.toBeInTheDocument();
  });

  it('los datos de financiación solo aparecen con Tipo de Venta Financiación lineal', async () => {
    abrir({ id: 'c1' });
    await screen.findByRole('option', { name: 'Financiación lineal' });
    expect(screen.queryByLabelText('Entidad Financiera')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tipo de Venta/), { target: { value: 'Easy' } });
    expect(screen.queryByLabelText('Entidad Financiera')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tipo de Venta/), { target: { value: 'Financiación lineal' } });
    for (const c of ['Entidad Financiera', 'Cantidad Financiada (€)', 'Tarifa aplicada', 'Meses financiación', 'Seguros aplicados']) {
      expect(screen.getByLabelText(c)).toBeInTheDocument();
    }
  });

  it('guarda todos los datos de la venta', async () => {
    const onSave = abrir({ id: 'c1' });
    await screen.findByRole('option', { name: 'Easy' });
    fireEvent.change(screen.getByLabelText(/Tipo de Venta/), { target: { value: 'Financiación lineal' } });
    fireEvent.change(screen.getByLabelText('Nombre y apellidos comprador'), { target: { value: ' Juan Pérez ' } });
    fireEvent.change(screen.getByLabelText(/Precio de Venta/), { target: { value: '21000' } });
    await screen.findByRole('option', { name: 'TFS' });
    fireEvent.change(screen.getByLabelText('Entidad Financiera'), { target: { value: 'TFS' } });
    fireEvent.change(screen.getByLabelText('Cantidad Financiada (€)'), { target: { value: '15000' } });
    fireEvent.change(screen.getByLabelText('Tarifa aplicada'), { target: { value: '7.99' } });
    fireEvent.change(screen.getByLabelText('Meses financiación'), { target: { value: '48' } });
    fireEvent.click(screen.getByRole('button', { name: 'CARE' }));
    fireEvent.click(screen.getByRole('button', { name: 'TAKUMA' }));
    fireEvent.click(screen.getByRole('button', { name: /Registrar Venta/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      status: 'vendido', seller_user_id: 'u1', sale_type: 'Financiación lineal', comprador_nombre: 'Juan Pérez', sale_price: 21000,
      entidad_financiera: 'TFS', cantidad_financiada: 15000, tarifa_aplicada: 7.99,
      meses_financiacion: 48, additional_products: ['CARE', 'TAKUMA'],
    })));
  });

  it('si deja de ser Financiación lineal, se borran los datos de financiación', async () => {
    const onSave = abrir({ id: 'c1', sale_type: 'Financiación lineal', sale_price: 20000, entidad_financiera: 'BBVA', cantidad_financiada: 9000 });
    await screen.findByRole('option', { name: 'Contado' });
    expect(screen.getByLabelText('Entidad Financiera')).toHaveValue('BBVA');
    fireEvent.change(screen.getByLabelText(/Tipo de Venta/), { target: { value: 'Contado' } });
    fireEvent.click(screen.getByRole('button', { name: /Registrar Venta/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      sale_type: 'Contado', entidad_financiera: null, cantidad_financiada: null, meses_financiacion: null,
    })));
  });

  it('un valor guardado que ya no está en el catálogo se sigue viendo', async () => {
    abrir({ id: 'c1', sale_type: 'Financiación Marca' });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Tipo de Venta/)).toHaveValue('Financiación Marca');
  });
});

describe('Precio de Venta: el mismo campo en la ficha y en el registro', () => {
  it('un coche vendido abre con el Precio de Venta guardado, no con el PVP', async () => {
    abrir({ id: 'c1', status: 'vendido', sale_price: 19990, pvp_contado: 21500 });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Precio de Venta/)).toHaveValue(19990);
  });

  it('un coche vendido sin precio guardado abre vacío, como la ficha, y ofrece usar el PVP', async () => {
    const onSave = abrir({ id: 'c1', userId: 'u1', status: 'vendido', sale_type: 'Contado', pvp_contado: 21500 });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Precio de Venta/)).toHaveValue(null);
    fireEvent.click(screen.getByRole('button', { name: /Usar PVP contado/ }));
    expect(screen.getByLabelText(/Precio de Venta/)).toHaveValue(21500);
    fireEvent.click(screen.getByRole('button', { name: /Registrar Venta/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ sale_price: 21500 })));
  });
});

describe('Vendedor de la venta a partir de la reserva', () => {
  it('con reserva, el vendedor se inicializa con el de la reserva', async () => {
    abrir({ id: 'c1', is_reserved: true, reservation_seller_id: 'u2' });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Vendedor/)).toHaveValue('u2');
  });

  it('sin reserva activa, se propone el usuario que registra la venta', async () => {
    abrir({ id: 'c1', is_reserved: false, reservation_seller_id: 'u2' });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Vendedor/)).toHaveValue('u1');
  });

  it('un vendedor ya guardado en la venta se respeta', async () => {
    abrir({ id: 'c1', status: 'vendido', seller_user_id: 'u1', is_reserved: true, reservation_seller_id: 'u2' });
    await screen.findByRole('option', { name: 'Easy' });
    expect(screen.getByLabelText(/Vendedor/)).toHaveValue('u1');
  });
});
