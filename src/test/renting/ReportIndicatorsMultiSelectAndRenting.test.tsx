import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReportIndicatorsList } from '../../components/ReportIndicators';
import { Appraisal, ReportIndicator } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

const mockAppraisals: Appraisal[] = [
  {
    id: 'app-1',
    car_type: 'RENTING',
    source: 'renting_gmail',
    client_name: 'Cliente Renting 1',
    plate: '1111AAA',
    brand_model: 'Toyota Yaris Hybrid',
    status: 'pendiente_tasar',
    valuation_data: { finalOffer: 15000, reconditioning: 0, otherExpenses: 0, observations: '' },
    precio_compra_entrada: 14000,
    km: 25000,
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal,
  {
    id: 'app-2',
    car_type: 'RENTING',
    source: '',
    client_name: 'Cliente Renting 2',
    plate: '2222BBB',
    brand_model: 'Toyota Corolla Active',
    status: 'tasado',
    valuation_data: { finalOffer: 18000, reconditioning: 0, otherExpenses: 0, observations: '' },
    precio_compra_entrada: 17000,
    km: 40000,
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal,
  {
    id: 'app-3',
    car_type: 'ALD',
    source: '',
    client_name: 'Cliente Stock',
    plate: '3333CCC',
    brand_model: 'Toyota C-HR',
    status: 'tasado',
    valuation_data: { finalOffer: 21000, reconditioning: 0, otherExpenses: 0, observations: '' },
    precio_compra_entrada: 20000,
    km: 30000,
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal,
  {
    id: 'app-4',
    car_type: 'COMPRA',
    source: '',
    bought: true,
    client_name: 'Cliente Compra',
    plate: '4444DDD',
    brand_model: 'Toyota RAV4',
    status: 'comprado',
    valuation_data: { finalOffer: 25000, reconditioning: 0, otherExpenses: 0, observations: '' },
    precio_compra_entrada: 24000,
    km: 50000,
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal,
  {
    id: 'app-5',
    car_type: 'TASACION',
    source: '',
    client_name: 'Cliente Tasación',
    plate: '5555EEE',
    brand_model: 'Toyota Yaris Cross',
    status: 'pendiente_tasar',
    valuation_data: { finalOffer: 19000, reconditioning: 0, otherExpenses: 0, observations: '' },
    precio_compra_entrada: 18000,
    km: 15000,
    checklist: {} as any,
    photos: [],
    signatures: { client: null, appraiser: null }
  } as unknown as Appraisal
];

function getFieldValueMock(key: string, a: Appraisal): any {
  switch (key) {
    case 'car_type':
    case 'filter_car_type': {
      if (a.car_type === 'RENTING' || a.source === 'renting_gmail') return 'Renting';
      if (a.car_type === 'ALD') return 'Stock';
      if (a.car_type === 'COMPRA' || a.bought === true || a.status === 'comprado') return 'Compra';
      return 'Tasación';
    }
    case 'filter_status':
    case 'status':
      return a.car_type === 'RENTING' ? 'Renting' : a.status === 'comprado' ? 'Comprado' : a.status === 'tasado' ? 'Tasado' : 'Pendiente';
    case 'brand_model':
      return a.brand_model;
    case 'brand':
      return (a.brand_model || '').split(' ')[0];
    case 'precio_compra_entrada':
      return a.precio_compra_entrada;
    case 'final_offer':
      return a.valuation_data?.finalOffer;
    case 'km':
      return a.km;
    default:
      return (a as any)[key] || '';
  }
}

describe('ReportIndicators - Renting & Multi-Select / Dropdown Enhancements', () => {
  it('correctly calculates static Renting count indicator for Renting cars', () => {
    const rentingIndicator: ReportIndicator = {
      id: 'ind-renting',
      label: 'Coches Renting',
      field: 'filter_car_type',
      aggregation: 'count',
      color: 'blue',
      isStatic: true,
      staticFilters: [
        {
          id: 'rule-1',
          field: 'filter_car_type',
          operator: 'equals',
          value: 'Renting'
        }
      ]
    };

    render(
      <ReportIndicatorsList
        indicators={[rentingIndicator]}
        data={[]} // even if active filtered view is empty
        allData={mockAppraisals}
        onUpdate={vi.fn()}
        getFieldValue={getFieldValueMock}
      />
    );

    // Expect label and count of 2 Renting cars to be visible
    expect(screen.getByText('Coches Renting')).toBeDefined();
    expect(screen.getByText('2')).toBeDefined();
  });

  it('correctly calculates indicator with in list operator for Renting and Stock', () => {
    const multiListIndicator: ReportIndicator = {
      id: 'ind-renting-stock',
      label: 'Renting y Stock',
      field: '_all',
      aggregation: 'count',
      color: 'green',
      isStatic: true,
      staticFilters: [
        {
          id: 'rule-multi',
          field: 'filter_car_type',
          operator: 'in',
          value: 'Renting, Stock'
        }
      ]
    };

    render(
      <ReportIndicatorsList
        indicators={[multiListIndicator]}
        data={[]}
        allData={mockAppraisals}
        onUpdate={vi.fn()}
        getFieldValue={getFieldValueMock}
      />
    );

    // 2 Renting + 1 Stock = 3 cars
    expect(screen.getByText('Renting y Stock')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
  });

  it('correctly calculates indicator with exclusion mode (exclude: true)', () => {
    const excludedIndicator: ReportIndicator = {
      id: 'ind-no-renting',
      label: 'Excluyendo Renting',
      field: '_all',
      aggregation: 'count',
      color: 'red',
      isStatic: true,
      staticFilters: [
        {
          id: 'rule-exclude-renting',
          field: 'filter_car_type',
          operator: 'equals',
          value: 'Renting',
          exclude: true
        }
      ]
    };

    render(
      <ReportIndicatorsList
        indicators={[excludedIndicator]}
        data={[]}
        allData={mockAppraisals}
        onUpdate={vi.fn()}
        getFieldValue={getFieldValueMock}
      />
    );

    // 5 total - 2 Renting = 3 cars (Stock, Compra, Tasación)
    expect(screen.getByText('Excluyendo Renting')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
  });

  it('opens indicator configuration modal and shows dropdown for equals and multiselect for in list', () => {
    const initialIndicators: ReportIndicator[] = [
      {
        id: 'ind-test',
        label: 'Test Renting',
        field: 'filter_car_type',
        aggregation: 'count',
        color: 'indigo',
        isStatic: true,
        staticFilters: [
          {
            id: 'rule-1',
            field: 'filter_car_type',
            operator: 'equals',
            value: 'Renting'
          }
        ]
      }
    ];

    render(
      <ReportIndicatorsList
        indicators={initialIndicators}
        data={mockAppraisals}
        allData={mockAppraisals}
        onUpdate={vi.fn()}
        getFieldValue={getFieldValueMock}
      />
    );

    // Click "Configurar Indicadores"
    const configBtn = screen.getByRole('button', { name: /configurar indicadores/i });
    fireEvent.click(configBtn);

    // Modal title should appear
    expect(screen.getByText('Configuración de Indicadores')).toBeDefined();
    expect(screen.getByText('Reglas del Indicador Estático')).toBeDefined();

    // The single select dropdown for equals should contain Renting
    const selectElements = screen.getAllByRole('combobox');
    expect(selectElements.length).toBeGreaterThan(2);

    // The exclusion toggle button should be rendered
    const excludeBtn = screen.getByRole('button', { name: /excluir/i });
    expect(excludeBtn).toBeDefined();

    // Change operator of rule-1 to "in"
    const opSelect = selectElements.find(el => (el as HTMLSelectElement).value === 'equals');
    expect(opSelect).toBeDefined();
    fireEvent.change(opSelect!, { target: { value: 'in' } });

    // Now a multi-select button with "1 seleccionados" or "Renting" should appear
    expect(screen.getAllByText('Renting').length).toBeGreaterThanOrEqual(1);
  });

  it('verifies permissions for viewing and managing indicators and reports', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_reports')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_reports')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'view_reports')).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'view_renting')).toBe(false);
  });
});
