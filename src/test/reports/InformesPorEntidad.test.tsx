import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', getIdToken: vi.fn(() => Promise.resolve('mock-token')) } },
  handleFirestoreError: vi.fn(),
  OperationType: { WRITE: 'WRITE', LIST: 'LIST', DELETE: 'DELETE', UPDATE: 'UPDATE' },
}));
let mockDocs: any[] = [];
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(() => Promise.resolve({ docs: mockDocs.map((d) => ({ id: d.id, data: () => d })) })),
  setDoc: vi.fn(() => Promise.resolve()),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => ({}) })),
  addDoc: vi.fn(() => Promise.resolve({ id: 'nuevo' })),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: vi.fn(),
}));
vi.mock('../../services/catalogService', async () => {
  const real: any = await vi.importActual('../../services/catalogService');
  return {
    ...real,
    getCatalogItems: vi.fn(async (k: string) =>
      k === 'productos_adicionales_venta' ? ['Care', 'Gastos', 'Seguros', 'Takuma'].map((name) => ({ id: name, name })) : []),
  };
});

import ReportsModule from '../../components/ReportsModule';
import {
  DEFAULT_FIELDS,
  perteneceAEntidad,
  camposCompraStock,
  camposTasacion,
  camposRenting,
  camposProductosAdicionales,
  campoDeProducto,
  mergeFieldsConfig,
} from '../../components/ReportCustomizer';
import { AMBITOS, ambitoDeInformeGuardado, ambitoDeEntidad, entidadDeAmbito, filtrarNoVendidosPorAmbitoAntiguo } from '../../components/reports/reportConfig';
import { formatReportFieldValue } from '../../components/reports/reportValueFormatter';

describe('Cada campo es de su entidad', () => {
  it('Tasaciones, Vehículos y Renting tienen cada uno sus campos, aunque se llamen igual', () => {
    expect(perteneceAEntidad({ key: 'client_name' }, 'tasacion')).toBe(true);
    expect(perteneceAEntidad({ key: 'client_name' }, 'compra_stock')).toBe(false);
    expect(perteneceAEntidad({ key: 'checklist_mechanical' }, 'compra_stock')).toBe(false);
    expect(perteneceAEntidad({ key: 'motor' }, 'tasacion')).toBe(false);
    expect(perteneceAEntidad({ key: 'margen' }, 'tasacion')).toBe(false);
    expect(perteneceAEntidad({ key: 'renting_cuota_36' }, 'compra_stock')).toBe(false);
    // Matrícula existe en las tres, como un campo propio de cada entidad
    for (const e of ['tasacion', 'compra_stock', 'renting'] as const) {
      expect(perteneceAEntidad({ key: 'plate' }, e)).toBe(true);
      expect(perteneceAEntidad({ key: 'created_at' }, e)).toBe(true);
    }
  });

  it('un campo descubierto en los datos es de la colección donde aparece', () => {
    expect(perteneceAEntidad({ key: 'codigo_subasta', entities: ['compra_stock'] }, 'compra_stock')).toBe(true);
    expect(perteneceAEntidad({ key: 'codigo_subasta', entities: ['compra_stock'] }, 'tasacion')).toBe(false);
  });

  it('no queda ningún campo «General» ni «Común»: todo campo es de alguna entidad', () => {
    const base = mergeFieldsConfig(null);
    const sinEntidad = base.filter((f) =>
      !perteneceAEntidad(f, 'tasacion') && !perteneceAEntidad(f, 'compra_stock') && !perteneceAEntidad(f, 'renting'));
    expect(sinEntidad.map((f) => f.key)).toEqual([]);
    expect(camposTasacion(base).length).toBeGreaterThan(0);
    expect(camposCompraStock(base).some((f) => f.key === 'client_name')).toBe(false);
    expect(camposRenting(base).some((f) => f.key === 'pvp_contado')).toBe(false);
  });
});

describe('Productos adicionales de la venta', () => {
  it('hay un campo por producto: los del catálogo y los guardados en las ventas, sin repetir', () => {
    const campos = camposProductosAdicionales(
      [{ additional_products: ['Gastos', 'CARE'] }, { additional_products: ['Financiación Plus'] }],
      ['Care', 'Gastos', 'Seguros', 'Takuma']
    );
    expect(campos.map((f) => f.label)).toEqual([
      'PA Care',
      'PA Financiación Plus',
      'PA Gastos',
      'PA Seguros',
      'PA Takuma',
    ]);
    expect(campos.every((f) => perteneceAEntidad(f, 'compra_stock') && !perteneceAEntidad(f, 'tasacion'))).toBe(true);
  });

  it('«Care» y «CARE» son el mismo campo, llegue antes el catálogo o las ventas', () => {
    const soloVentas = camposProductosAdicionales([{ additional_products: ['CARE'] }], []);
    const conCatalogo = camposProductosAdicionales([{ additional_products: ['CARE'] }], ['Care']);
    expect(soloVentas.map((f) => f.key)).toEqual([campoDeProducto('Care')]);
    expect(conCatalogo.map((f) => f.key)).toEqual([campoDeProducto('Care')]);
    expect(conCatalogo[0].label).toBe('PA Care');
  });

  it('cada campo dice si la venta incluye ese producto', () => {
    const ctx = { verFinanciero: true, usersMap: {}, usersDelegationMap: {}, reglasVencimiento: [] } as any;
    const venta = { id: 'v1', status: 'vendido', additional_products: ['Gastos', 'Takuma'] } as any;
    expect(formatReportFieldValue(campoDeProducto('Gastos'), venta, ctx)).toBe('Sí');
    expect(formatReportFieldValue(campoDeProducto('gastos'), venta, ctx)).toBe('Sí');
    expect(formatReportFieldValue(campoDeProducto('Care'), venta, ctx)).toBe('No');
    expect(formatReportFieldValue('additional_products', venta, ctx)).toBe('Gastos, Takuma');
  });

  it('aparecen en Vehículos, en la sección Registro de Venta junto a Productos Adicionales', () => {
    const campos = camposCompraStock([...mergeFieldsConfig(null), ...camposProductosAdicionales([], ['Gastos'])]);
    const claves = campos.map((f) => f.key);
    expect(claves.indexOf(campoDeProducto('Gastos'))).toBe(claves.indexOf('additional_products') + 1);
  });
});

describe('Ámbito: un informe es de una sola entidad', () => {
  it('el ámbito es la entidad: Tasaciones, Vehículos o Renting', () => {
    expect(AMBITOS.map((a) => a.id)).toEqual(['tasaciones', 'vehiculos', 'renting']);
    expect(entidadDeAmbito('vehiculos')).toBe('compra_stock');
    expect(ambitoDeEntidad('compra_stock', 'stock')).toBe('vehiculos');
    expect(ambitoDeEntidad('tasacion')).toBe('tasaciones');
  });

  it('los informes antiguos de Compras o Stock pasan a Vehículos; los de Stock, solo con los no vendidos', () => {
    expect(ambitoDeInformeGuardado('compras', [])).toBe('vehiculos');
    expect(ambitoDeInformeGuardado('stock', [])).toBe('vehiculos');
    expect(filtrarNoVendidosPorAmbitoAntiguo('stock')).toBe(true);
    expect(filtrarNoVendidosPorAmbitoAntiguo('compras')).toBe(false);
  });

  it('los informes guardados antiguos pasan a la entidad de sus columnas', () => {
    // Como los informes reales de producción: sin ámbito o con «todos» y columnas de vehículos
    expect(ambitoDeInformeGuardado(undefined, ['sociedad', 'fecha_entrada', 'margen', 'plate', 'brand'])).toBe('vehiculos');
    expect(ambitoDeInformeGuardado('todos', ['brand_model', 'plate', 'estado_coche', 'ubicacion'])).toBe('vehiculos');
    expect(ambitoDeInformeGuardado(undefined, ['client_name', 'final_offer', 'plate'])).toBe('tasaciones');
    expect(ambitoDeInformeGuardado(undefined, ['renting_cuota_36', 'plate'])).toBe('renting');
    expect(ambitoDeInformeGuardado(undefined, ['store'])).toBe('vehiculos');
    expect(ambitoDeInformeGuardado('renting', ['client_name'])).toBe('renting');
  });
});

const tasacion = { id: 't1', _collection: 'appraisals', entity_type: 'tasacion', car_type: 'TASACION', status: 'tasado', plate: '1111AAA', client_name: 'Cliente Tasación', brand_model: 'Toyota Yaris', created_at: '2026-11-01' };
const vehiculo = { id: 'v1', _collection: 'vehicles', entity_type: 'vehiculo', car_type: 'COMPRA', status: 'vendido', vendido: true, plate: '2222BBB', brand_model: 'Toyota C-HR', sale_price: 19990, additional_products: ['Gastos'], created_at: '2026-11-02' };

beforeEach(() => { mockDocs = []; });

describe('Configurar Informe', () => {
  it('solo ofrece Tasaciones, Vehículos y Renting, sin «Todas las entidades», «General» ni «Común»', async () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    const grupo = screen.getByRole('radiogroup', { name: 'Entidad del informe' });
    expect(within(grupo).getAllByRole('radio').map((b) => b.textContent)).toEqual(['Tasaciones', 'Vehículos (Stock/Compras)', 'Renting']);
    expect(screen.queryByText('Todas las entidades')).not.toBeInTheDocument();
    expect(screen.queryByText('Común')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^General$/ })).not.toBeInTheDocument();
  });

  it('al pasar a Vehículos solo hay campos de vehículos (con los productos adicionales) y no se arrastran columnas de tasación', async () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    // Informe de Tasaciones con la columna Nombre del Cliente
    fireEvent.click(screen.getAllByText('Nombre del Cliente')[0]);
    fireEvent.click(screen.getByRole('radio', { name: /Vehículos/ }));
    // Hay una columna elegida: se pide confirmación antes de quitarla
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a Vehículos' }));

    expect(screen.queryByText('Nombre del Cliente')).not.toBeInTheDocument();
    expect(screen.queryByText('Checklist Mecánica')).not.toBeInTheDocument();
    expect((await screen.findAllByText('PA Gastos')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Margen (€)').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('radio', { name: /Tasaciones/ }));
    // Al volver, la columna de tasación ya no está marcada: cada entidad es un informe distinto
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));
    expect(screen.queryByRole('columnheader', { name: /Nombre del Cliente/i })).not.toBeInTheDocument();
  });

  it('un informe de Vehículos solo lista coches de vehicles y saca el producto Gastos', async () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Vehículos/ }));
    fireEvent.click(screen.getAllByText('Matrícula')[0]);
    fireEvent.click((await screen.findAllByText('PA Gastos'))[0]);
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));

    expect(screen.getByText('2222BBB')).toBeInTheDocument();
    expect(screen.queryByText('1111AAA')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /PA Gastos/ })).toBeInTheDocument();
    expect(screen.getByText('Sí')).toBeInTheDocument();
  });

  it('ninguna opción del catálogo por defecto queda fuera de las tres entidades', () => {
    const fuera = DEFAULT_FIELDS.filter((f) =>
      !(['tasacion', 'compra_stock', 'renting'] as const).some((e) => perteneceAEntidad(f, e)));
    expect(fuera).toEqual([]);
  });
});

describe('Avisos: un informe no puede mezclar entidades', () => {
  it('Configurar Informe indica de qué entidad es el informe y qué campos admite', () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    expect(screen.getByText(/solo se pueden añadir campos de Tasaciones/)).toBeInTheDocument();
  });

  it('al cambiar de entidad con campos elegidos se pide confirmación, y Cancelar no cambia nada', () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getAllByText('Nombre del Cliente')[0]);
    fireEvent.click(screen.getByRole('radio', { name: /Renting/ }));

    const dialogo = screen.getByRole('alertdialog');
    expect(dialogo).toHaveTextContent('¿Cambiar el informe a Renting?');
    expect(dialogo).toHaveTextContent('Este informe es de Tasaciones');
    expect(dialogo).toHaveTextContent('Nombre del Cliente');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Tasaciones/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Tasaciones');
  });

  it('ya no hay selector de Ámbito: la página muestra la entidad del informe', () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    expect(screen.queryByLabelText('Ámbito')).not.toBeInTheDocument();
    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Tasaciones');
    // «Incluir Ayvens» solo tiene sentido en Vehículos
    expect(screen.queryByLabelText('Incluir Ayvens')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Vehículos/ }));
    fireEvent.click(screen.getByRole('button', { name: /cerrar y aplicar/i }));
    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Vehículos');
    expect(screen.getByLabelText('Incluir Ayvens')).toBeInTheDocument();
  });

  it('sin campos elegidos se cambia de entidad sin preguntar', () => {
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} />);
    fireEvent.click(screen.getByRole('button', { name: /configurar informe/i }));
    fireEvent.click(screen.getByRole('radio', { name: /Renting/ }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Renting');
  });

  it('un informe antiguo de Stock se abre en Vehículos con el filtro Vehículo Vendido = No', async () => {
    mockDocs = [{
      id: 'entradas', name: 'Entradas', isPublic: true, userId: 'admin-uid',
      filters: { ambito: 'stock' }, visibleColumns: ['plate', 'sociedad'], activeFilters: [],
    }];
    const enStock = { ...vehiculo, id: 'v2', status: 'comprado', vendido: false, plate: '3333CCC' };
    render(<ReportsModule appraisals={[tasacion, vehiculo, enStock] as any} usersMap={{}} currentUser={{ id: 'admin-uid', role: 'admin' }} />);
    await waitFor(() => expect((screen.getByTestId('preset-select') as HTMLSelectElement).options.length).toBeGreaterThan(1));
    fireEvent.change(screen.getByTestId('preset-select'), { target: { value: 'entradas' } });

    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Vehículos');
    expect(screen.getByText('3333CCC')).toBeInTheDocument();
    expect(screen.queryByText('2222BBB')).not.toBeInTheDocument();
  });

  it('un informe guardado con campos de dos entidades se abre en una y avisa de los que se quitan', async () => {
    mockDocs = [{
      id: 'mixto',
      name: 'Informe mixto',
      isPublic: true,
      userId: 'admin-uid',
      filters: { ambito: 'todos' },
      visibleColumns: ['plate', 'margen', 'sociedad', 'client_name'],
      activeFilters: [],
    }];
    render(<ReportsModule appraisals={[tasacion, vehiculo] as any} usersMap={{}} currentUser={{ id: 'admin-uid', role: 'admin' }} />);
    await waitFor(() => expect((screen.getByTestId('preset-select') as HTMLSelectElement).options.length).toBeGreaterThan(1));
    fireEvent.change(screen.getByTestId('preset-select'), { target: { value: 'mixto' } });

    expect(screen.getByTestId('entidad-informe')).toHaveTextContent('Vehículos');
    expect(screen.getByRole('status')).toHaveTextContent('Este informe es de Vehículos y tenía 1 campo de otra entidad que se ha quitado (Nombre del Cliente)');
    expect(screen.queryByRole('columnheader', { name: /Nombre del Cliente/i })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Margen/i })).toBeInTheDocument();
  });
});
