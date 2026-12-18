import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JatoSelector } from '../../components/JatoSelector';
import { JatoTechSheet } from '../../components/JatoTechSheet';
import * as jatoApi from '../../services/jatoApi';
import type { JatoEnrichmentData, JatoSpecsData } from '../../lib/jato';

vi.mock('../../services/jatoApi', () => ({
  fetchJatoStatus: vi.fn(),
  fetchJatoMakes: vi.fn(),
  fetchJatoModels: vi.fn(),
  fetchJatoYears: vi.fn(),
  fetchJatoEngines: vi.fn(),
  fetchJatoGearBoxes: vi.fn(),
  fetchJatoBodyTypes: vi.fn(),
  fetchJatoVersions: vi.fn(),
  fetchJatoVehicleEnrichment: vi.fn(),
  autoMatchJatoVehicle: vi.fn(),
}));

const MOCK_DATA: JatoEnrichmentData = {
  vehicle_id: 'yMzA5MTQ4Mzg1MDcyMjA',
  catalog: 'discover1',
  enriched_at: '2026-12-10T10:00:00.000Z',
  make: 'TOYOTA',
  brand_local: 'Toyota',
  model: 'C-HR',
  model_local: 'C-HR',
  version_name: '2.0 HEV GR SPORT CVT',
  version_name_local: '2.0 200H GR Sport',
  model_year: 2024,
  model_from_date: '2023-11-01',
  model_to_date: '2025-06-30',
  body_type: 'todoterreno',
  fuel: 'hybrid',
  gearbox_type: 'automático',
  gear_count: 'variable',
  max_power_hp: 196,
  max_power_kw: 144,
  fiscal_hp: 13.26,
  cc: 1987,
  litres: 2,
  number_of_doors: 5,
  seating_capacity: 5,
  retail_price: 47150,
  consumption_combi: '5.1',
  emissions: 116,
  emissions_standard: 'EU6 E',
  eco_sticker: 'ECO',
  volume: 358,
  max_batery: '13.6',
  comb_km: '66',
};

const MOCK_SPECS: JatoSpecsData = {
  standard: [
    { category: 'Seguridad', items: ['Airbag frontal del conductor', 'Cámara de visión trasera'] },
    { category: 'Audio y Multimedia', items: ['Apple CarPlay y Android Auto inalámbrico'] },
  ],
  options: [
    {
      category: 'Pintura',
      items: [
        { option: 'Pintura metalizada bitono', option_id: 'OPT_1', retail_price: 850, base_price: 702.48, currency: 'EUR' },
      ],
    },
  ],
};

describe('JatoSelector UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(jatoApi.fetchJatoMakes).mockResolvedValue([{ make: 'TOYOTA', name: 'TOYOTA' }]);
  });

  it('does not fetch makes while collapsed and runs auto-match + apply on 1 click', async () => {
    vi.mocked(jatoApi.autoMatchJatoVehicle).mockResolvedValue({
      catalog: 'discover1',
      resolved: { make: 'TOYOTA', model: 'C-HR', year: 2024 },
      candidates: [
        {
          catalog: 'discover1',
          vehicle_id: 'yMzA5MTQ4Mzg1MDcyMjA',
          make: 'TOYOTA',
          model: 'C-HR',
          year: 2024,
          fuel: 'hybrid',
          gear_box_value: 'A',
          gear_box_name: 'automática',
          body_type_value: 'OD',
          body_type_name: 'todoterreno',
          version_name: '2.0 HEV GR SPORT CVT',
          version_name_local: '2.0 200H GR Sport',
          from_date: '2023-11-01',
          to_date: '2025-06-30',
          number_of_doors: 5,
          suggested_retail_price: 47150,
          currency_value: 'EUR',
          score: 94,
          reasons: ['Fecha matriculación dentro de comercialización'],
        },
      ],
      bestMatch: null,
    });
    vi.mocked(jatoApi.fetchJatoVehicleEnrichment).mockResolvedValue({
      data: MOCK_DATA,
      specs: MOCK_SPECS,
    });

    const onApply = vi.fn();
    render(
      <JatoSelector
        vehicle={{ brand_model: 'TOYOTA C-HR', trim_level: 'GR SPORT', reg_date: '2024-05-01' }}
        mode="create"
        onApply={onApply}
      />
    );

    expect(jatoApi.fetchJatoMakes).not.toHaveBeenCalled();
    expect(screen.getByText(/Pendiente de identificar/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Autoidentificar/i }));

    await waitFor(() => {
      expect(screen.getByText('2.0 200H GR Sport')).toBeInTheDocument();
      expect(screen.getByText('94%')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('2.0 200H GR Sport'));

    await waitFor(() => {
      expect(onApply).toHaveBeenCalledTimes(1);
    });
    const [patch] = onApply.mock.calls[0];
    expect(patch.jato_id).toBe('yMzA5MTQ4Mzg1MDcyMjA');
    expect(patch.cv).toBe('196');
    expect(patch.fuel).toBe('HÍBRIDO');
    expect(patch.jato_specs).toEqual(MOCK_SPECS);
  });
});

describe('JatoTechSheet UI', () => {
  it('renders KPI strip, expands full specs + EV block, filters standard specs, toggles options and inserts argument', () => {
    const onToggleOption = vi.fn();
    const onInsertIntoArgument = vi.fn();

    render(
      <JatoTechSheet
        jatoId={MOCK_DATA.vehicle_id}
        jatoData={MOCK_DATA}
        jatoSpecs={MOCK_SPECS}
        selectedOptionIds={[]}
        isEditing={true}
        onToggleOption={onToggleOption}
        onInsertIntoArgument={onInsertIntoArgument}
      />
    );

    // Strip compacta visible sin expandir
    expect(screen.getByText(/47\.?150 €/)).toBeInTheDocument();
    expect(screen.getByText(/DGT ECO/)).toBeInTheDocument();
    expect(screen.getByText(/Maletero 358 L/)).toBeInTheDocument();
    expect(screen.getByText(/3 equip\. serie/)).toBeInTheDocument();

    // Añadir al argumento comercial
    fireEvent.click(screen.getByRole('button', { name: /Añadir al argumento/i }));
    expect(onInsertIntoArgument).toHaveBeenCalledTimes(1);
    expect(onInsertIntoArgument.mock.calls[0][0]).toContain('FICHA TÉCNICA OFICIAL (JATO)');

    // Expandir ficha completa
    fireEvent.click(screen.getByRole('button', { name: /Ver ficha completa/i }));
    expect(screen.getByText(/Datos Eléctricos \/ Híbrido Enchufable/i)).toBeInTheDocument();
    expect(screen.getByText(/13\.6 kWh/)).toBeInTheDocument();

    // Tab Equipamiento de Serie + búsqueda
    fireEvent.click(screen.getByRole('button', { name: /Equipamiento de Serie/i }));
    const searchInput = screen.getByPlaceholderText(/Buscar en equipamiento/i);
    fireEvent.change(searchInput, { target: { value: 'CarPlay' } });
    expect(screen.getByText('Apple CarPlay y Android Auto inalámbrico')).toBeInTheDocument();
    expect(screen.queryByText('Airbag frontal del conductor')).not.toBeInTheDocument();

    // Tab Extras Opcionales + toggle checkbox
    fireEvent.click(screen.getByRole('button', { name: /Extras Opcionales/i }));
    fireEvent.click(screen.getByText('Pintura metalizada bitono'));
    expect(onToggleOption).toHaveBeenCalledWith('OPT_1');
  });
});
