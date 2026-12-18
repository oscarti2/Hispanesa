import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StockPackAiGenerator } from '../../components/StockPackAiGenerator';
import * as stockPhotosApi from '../../services/stockPhotosApi';

vi.mock('../../services/stockPhotosApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/stockPhotosApi')>();
  return {
    ...actual,
    fetchStockPackPhotos: vi.fn(),
    searchAiReferencePhotos: vi.fn(),
    generateAiStockPackPhoto: vi.fn(),
    uploadStockPhotosPack: vi.fn(),
  };
});

const SAMPLE_PACKS: stockPhotosApi.StockPhotoPack[] = [
  {
    id: 'pack-1',
    dirPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR',
    marca: 'TOYOTA',
    modelo: 'YARIS CROSS',
    anio: '2024',
    version: 'ACTIVE TECH',
    color: 'AMBAR',
    photoCount: 4,
    samplePhotoUrl: '/api/gemini/view-image?path=sample',
  },
];

describe('StockPackAiGenerator UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stockPhotosApi.fetchStockPackPhotos).mockResolvedValue([
      {
        fileName: '01.jpg',
        path: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/01.jpg',
        url: '/api/gemini/view-image?path=01',
        index: 1,
        tag: 'DIAGONAL DELANTERA DERECHA',
      },
      {
        fileName: '08.jpg',
        path: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/08.jpg',
        url: '/api/gemini/view-image?path=08',
        index: 2,
        tag: 'INTERIOR / SALPICADERO',
      },
    ]);
  });

  it('renders all 16 canonical slots, searches references per position + per single slot, allows 1:1 assignment, and generates/saves pack', async () => {
    vi.mocked(stockPhotosApi.searchAiReferencePhotos).mockImplementation(async (params) => {
      if (params.targetAngle === 'DIAGONAL DELANTERA DERECHA') {
        return {
          candidates: [
            {
              id: 'ref-1',
              sourceUrl: 'https://motor.es/208-front.jpg',
              sourceDomain: 'motor.es',
              dataUrl: 'data:image/jpeg;base64,cmVmLWZyb250',
              contentType: 'image/jpeg',
              suggestedAngle: 'DIAGONAL DELANTERA DERECHA',
              description: 'Frontal Peugeot 208 GT 2024',
              matchesVehicle: true,
            },
          ],
          searchedSources: ['motor.es'],
        };
      }
      if (params.targetAngle === 'TRASERA') {
        return {
          candidates: [
            {
              id: 'ref-2',
              sourceUrl: 'https://motor.es/208-rear.jpg',
              sourceDomain: 'motor.es',
              dataUrl: 'data:image/jpeg;base64,cmVmLXJlYXI=',
              contentType: 'image/jpeg',
              suggestedAngle: 'TRASERA',
              description: 'Trasera Peugeot 208 GT 2024',
              matchesVehicle: true,
            },
          ],
          searchedSources: ['motor.es'],
        };
      }
      if (params.targetAngle === 'MALETERO') {
        return {
          candidates: [
            {
              id: 'ref-trunk',
              sourceUrl: 'https://km77.com/208-trunk.jpg',
              sourceDomain: 'km77.com',
              dataUrl: 'data:image/jpeg;base64,cmVmLXRydW5r',
              contentType: 'image/jpeg',
              suggestedAngle: 'MALETERO',
              description: 'Maletero Peugeot 208 GT',
              matchesVehicle: true,
            },
          ],
          searchedSources: ['km77.com'],
        };
      }
      return {
        candidates: [
          {
            id: `ref-${params.targetAngle}`,
            sourceUrl: `https://motor.es/${params.targetAngle}.jpg`,
            sourceDomain: 'motor.es',
            dataUrl: 'data:image/jpeg;base64,cmVmLW90aGVy',
            contentType: 'image/jpeg',
            suggestedAngle: params.targetAngle || 'OTRA',
            description: `Foto ${params.targetAngle}`,
            matchesVehicle: true,
          },
        ],
        searchedSources: ['motor.es'],
      };
    });

    vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mockImplementation(async (params) => ({
      success: true,
      base64: `data:image/jpeg;base64,Z2VuL${params.angleTag}`,
      contentType: 'image/jpeg',
      tag: params.angleTag,
      modelUsed: 'gemini-3-pro-image',
      copiedWithoutAi: false,
      audit: { fidelidadPorcentaje: 98, aprobado: true, observaciones: 'Fiel al modelo real' },
      elapsedMs: 1200,
    }));

    vi.mocked(stockPhotosApi.uploadStockPhotosPack).mockResolvedValue({
      dirPath: 'stock-photos/GENERICAS/PEUGEOT/208/2024/GT/AMARILLO AGUEDA',
      uploadedCount: 2,
      files: [],
    });

    const onPackSaved = vi.fn();
    render(<StockPackAiGenerator packs={SAMPLE_PACKS} onPackSaved={onPackSaved} />);

    // Verify all 16 canonical slots are rendered
    const slotsGrid = screen.getByTestId('ai-16-slots-grid');
    expect(slotsGrid.querySelectorAll('[data-testid^="ai-slot-"]')).toHaveLength(16);

    // Clicking "Todas (16 fotos)" selects all 16 angles
    fireEvent.click(screen.getByRole('button', { name: /Todas \(16 fotos\)/i }));
    expect(screen.getByRole('button', { name: /Generar 16 Fotos con IA/i })).toBeTruthy();

    // Switch back to quick 4 preset
    fireEvent.click(screen.getByRole('button', { name: /Rápido \(4\)/i }));
    expect(screen.getByRole('button', { name: /Generar 4 Fotos con IA/i })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('EJ: PEUGEOT'), { target: { value: 'peugeot' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 208'), { target: { value: '208' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 2024'), { target: { value: '2024' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: GT'), { target: { value: 'gt' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: AMARILLO ÁGUEDA'), {
      target: { value: 'amarillo agueda' },
    });

    // Narrow selected angles to 2 (front + rear) via slot checkboxes
    fireEvent.click(screen.getByRole('checkbox', { name: /LATERAL IZQUIERDO/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /INTERIOR \/ SALPICADERO/i }));

    // Search references per position for the 2 active angles
    fireEvent.click(screen.getByRole('button', { name: /Buscar por posición \(2\)/i }));
    await waitFor(() => {
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'PEUGEOT',
          modelo: '208',
          color: 'AMARILLO AGUEDA',
          targetAngle: 'DIAGONAL DELANTERA DERECHA',
        })
      );
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'PEUGEOT',
          modelo: '208',
          color: 'AMARILLO AGUEDA',
          targetAngle: 'TRASERA',
        })
      );
      expect(screen.getByText(/Frontal Peugeot 208 GT 2024/i)).toBeTruthy();
    });

    // Individual per-slot search button (e.g. MALETERO) searches specifically for MALETERO and activates that slot
    fireEvent.click(screen.getByRole('button', { name: 'Buscar referencia para MALETERO' }));
    await waitFor(() => {
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          targetAngle: 'MALETERO',
          excludeUrls: expect.arrayContaining(['https://motor.es/208-front.jpg']),
        })
      );
      const trunkSelect = screen.getByLabelText('Referencia para MALETERO') as HTMLSelectElement;
      expect(trunkSelect.value).toBe('ref-trunk');
    });

    // Uncheck MALETERO so generation runs on 2 angles (front + rear)
    fireEvent.click(screen.getByRole('checkbox', { name: /MALETERO/i }));

    // Verify TRASERA got ref-2 assigned 1:1
    const rearSelect = screen.getByLabelText('Referencia para TRASERA') as HTMLSelectElement;
    expect(rearSelect.value).toBe('ref-2');

    // Generate 2 photos
    fireEvent.click(screen.getByRole('button', { name: /Generar 2 Fotos con IA/i }));

    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledTimes(2);
    });

    // First call (DIAGONAL DELANTERA DERECHA) receives ref-1 as angle_ref
    const firstCallArgs = vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mock.calls[0][0];
    expect(firstCallArgs.angleTag).toBe('DIAGONAL DELANTERA DERECHA');
    expect(firstCallArgs.referenceImages).toEqual([
      expect.objectContaining({ base64: 'data:image/jpeg;base64,cmVmLWZyb250', role: 'angle_ref' }),
    ]);

    // Second call (TRASERA) receives its dedicated 1:1 angle_ref (ref-2) + generated front as anchor_front
    const secondCallArgs = vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mock.calls[1][0];
    expect(secondCallArgs.angleTag).toBe('TRASERA');
    expect(secondCallArgs.referenceImages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ base64: 'data:image/jpeg;base64,cmVmLXJlYXI=', role: 'angle_ref' }),
        expect.objectContaining({ role: 'anchor_front' }),
      ])
    );

    // User enters correction feedback for the generated front photo and clicks "Corregir con IA"
    const feedbackInput = screen.getByLabelText('Feedback de corrección para DIAGONAL DELANTERA DERECHA');
    fireEvent.change(feedbackInput, {
      target: { value: 'Las llantas no son así, deben ser negras de 5 radios' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Corregir con IA/i }));

    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledTimes(3);
    });
    const thirdCallArgs = vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mock.calls[2][0];
    expect(thirdCallArgs.angleTag).toBe('DIAGONAL DELANTERA DERECHA');
    expect(thirdCallArgs.regenerationFeedback).toBe('Las llantas no son así, deben ser negras de 5 radios');
    expect(thirdCallArgs.previousGeneratedBase64).toContain('data:image/jpeg;base64,Z2VuL');

    // Save generated pack
    fireEvent.click(screen.getByRole('button', { name: /Guardar Lote en Catálogo/i }));
    await waitFor(() => {
      expect(stockPhotosApi.uploadStockPhotosPack).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'PEUGEOT',
          modelo: '208',
          anio: '2024',
          version: 'GT',
          color: 'AMARILLO AGUEDA',
        })
      );
      expect(onPackSaved).toHaveBeenCalledWith(
        'stock-photos/GENERICAS/PEUGEOT/208/2024/GT/AMARILLO AGUEDA'
      );
    });
  });

  it('pre-fills repaint mode when initialRepaintPack is passed and preserves interiors without AI', async () => {
    vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mockImplementation(async (params) => ({
      success: true,
      base64: 'data:image/jpeg;base64,Ymx1ZQ==',
      contentType: 'image/jpeg',
      tag: params.angleTag,
      modelUsed: params.angleTag.includes('INTERIOR') ? 'copied-original' : 'gemini-3-pro-image',
      copiedWithoutAi: params.angleTag.includes('INTERIOR'),
      audit: { fidelidadPorcentaje: 100, aprobado: true, observaciones: 'OK' },
      elapsedMs: 500,
    }));

    render(
      <StockPackAiGenerator
        packs={SAMPLE_PACKS}
        initialRepaintPack={SAMPLE_PACKS[0]}
        onPackSaved={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/1 exteriores/i)).toBeTruthy();
      expect(screen.getByText(/1 interiores/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText('EJ: AZUL NÉBULA'), {
      target: { value: 'AZUL NEBULA' },
    });

    // Mandatory color reference selection step
    fireEvent.click(screen.getByTestId('repaint-search-color-btn'));
    const colorCandidates = await screen.findAllByTestId('repaint-color-candidate');
    fireEvent.click(colorCandidates[0]);

    fireEvent.click(screen.getByRole('button', { name: /Generar Lote en Nuevo Color/i }));

    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Original sin IA')).toBeTruthy();
    });
  });

  it('enforces exterior/interior domain gate, upgrades collateral exact matches globally, displays resolved spec, and passes flipTemplateFloor + headerTemplatePhotoPath', async () => {
    vi.mocked(stockPhotosApi.searchAiReferencePhotos).mockImplementation(async (params) => ({
      candidates: [
        {
          id: `ref-collateral-${params.targetAngle}`,
          sourceUrl: 'https://cdn.example.com/tesla-rear-right.jpg',
          sourceDomain: 'cdn.example.com',
          dataUrl: 'data:image/jpeg;base64,cmVmLXJlYXItcmlnaHQ=',
          contentType: 'image/jpeg',
          suggestedAngle: 'DIAGONAL TRASERA DERECHA',
          description: 'Tesla Model 3 Highland Ultra Red trasera derecha',
          matchesVehicle: true,
          matchScore: 96,
          colorMatches: true,
        },
      ],
      searchedSources: ['cdn.example.com'],
      vehicleSpec: {
        faceliftName: 'Highland (2024-2025)',
        officialColorName: 'Ultra Red',
        exteriorCues: 'Faros finos LED',
        wheelCues: 'Llantas Photon 18"',
        rearCues: 'Pilotos en C y letras TESLA',
        interiorCues: 'Volante sin palancas',
        avoidCues: 'Evitar pre-2024',
        searchAliasEn: '2025 Tesla Model 3 Highland Ultra Red',
      },
    }));

    vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mockResolvedValue({
      success: true,
      base64: 'data:image/jpeg;base64,Z2VuLWZsaXA=',
      contentType: 'image/jpeg',
      tag: 'DIAGONAL DELANTERA IZQUIERDA',
      modelUsed: 'gemini-3-pro-image',
      copiedWithoutAi: false,
      deterministicHeaderApplied: true,
      audit: { fidelidadPorcentaje: 98, aprobado: true, observaciones: 'OK' },
      elapsedMs: 1100,
    });

    render(<StockPackAiGenerator packs={SAMPLE_PACKS} onPackSaved={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('EJ: PEUGEOT'), { target: { value: 'TESLA' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 208'), { target: { value: 'MODEL 3' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 2024'), { target: { value: '2025' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: GT'), { target: { value: 'STANDARD RANGE' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: AMARILLO ÁGUEDA'), { target: { value: 'ROJO' } });
    fireEvent.change(screen.getByPlaceholderText(/techo negro bitono/i), {
      target: { value: 'Techo panorámico cristal, interior negro' },
    });

    // Search MALETERO -> backend returns an exterior DIAGONAL TRASERA DERECHA collateral hit
    fireEvent.click(screen.getByRole('button', { name: 'Buscar referencia para MALETERO' }));

    await waitFor(() => {
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'TESLA',
          modelo: 'MODEL 3',
          transmision: 'AUTOMÁTICO',
          notasAdicionales: 'Techo panorámico cristal, interior negro',
          targetAngle: 'MALETERO',
        })
      );
      const banner = screen.getByTestId('ai-resolved-spec-banner');
      expect(banner.textContent).toContain('Highland (2024-2025)');
      expect(banner.textContent).toContain('Ultra Red');
    });

    // Domain gate: MALETERO must NOT receive the exterior photo; DIAGONAL TRASERA DERECHA receives it via global reassignment
    const trunkSelect = screen.getByLabelText('Referencia para MALETERO') as HTMLSelectElement;
    expect(trunkSelect.value).toBe('');
    const rearRightSelect = screen.getByLabelText('Referencia para DIAGONAL TRASERA DERECHA') as HTMLSelectElement;
    expect(rearRightSelect.value).toBe('ref-collateral-MALETERO');

    // Select only DIAGONAL DELANTERA IZQUIERDA (symmetric opposite of SAMPLE_PACKS[0]'s DIAGONAL DELANTERA DERECHA template)
    fireEvent.click(screen.getByRole('button', { name: /Limpiar/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /DIAGONAL DELANTERA IZQUIERDA/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generar 1 Foto con IA/i }));

    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledWith(
        expect.objectContaining({
          angleTag: 'DIAGONAL DELANTERA IZQUIERDA',
          templatePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/01.jpg',
          headerTemplatePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/01.jpg',
          flipTemplateFloor: true,
          vehicleSpec: expect.objectContaining({ faceliftName: 'Highland (2024-2025)' }),
        })
      );
    });
  });

  it('requires searching and selecting a real color reference photo before repainting an existing pack, and resets selection if color changes', async () => {
    vi.mocked(stockPhotosApi.fetchStockPackPhotos).mockResolvedValue([
      {
        index: 0,
        fileName: '01_diagonal.jpg',
        path: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/01.jpg',
        url: 'data:image/jpeg;base64,c3JjLWV4dA==',
        tag: 'DIAGONAL DELANTERA DERECHA',
      },
      {
        index: 1,
        fileName: '08_interior.jpg',
        path: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/08.jpg',
        url: 'data:image/jpeg;base64,c3JjLWludA==',
        tag: 'INTERIOR / SALPICADERO',
      },
    ]);

    vi.mocked(stockPhotosApi.searchAiReferencePhotos).mockResolvedValue({
      candidates: [
        {
          id: 'color-ext-1',
          sourceUrl: 'https://km77.example.com/yaris-cross-azul.jpg',
          sourceDomain: 'km77.example.com',
          dataUrl: 'data:image/jpeg;base64,YXp1bC1yZWYtMQ==',
          contentType: 'image/jpeg',
          suggestedAngle: 'DIAGONAL DELANTERA DERECHA',
          description: 'Toyota Yaris Cross Azul Nébula exterior oficial',
          matchesVehicle: true,
          matchesColor: 95,
          matchScore: 94,
          colorMatches: true,
        },
        {
          id: 'color-int-ignored',
          sourceUrl: 'https://km77.example.com/yaris-cross-interior.jpg',
          sourceDomain: 'km77.example.com',
          dataUrl: 'data:image/jpeg;base64,aW50ZXJpb3ItaWdub3Jl',
          contentType: 'image/jpeg',
          suggestedAngle: 'INTERIOR / SALPICADERO',
          description: 'Interior que debe filtrarse',
          matchesVehicle: true,
          matchesColor: 100,
          matchScore: 90,
          colorMatches: true,
        },
      ],
      searchedSources: ['km77.example.com'],
      vehicleSpec: {
        faceliftName: 'Yaris Cross (2024)',
        officialColorName: 'Azul Nébula (8X8)',
        exteriorCues: '',
        wheelCues: '',
        rearCues: '',
        interiorCues: '',
        avoidCues: '',
        searchAliasEn: '2024 Toyota Yaris Cross Juniper Blue',
      },
    });

    vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mockResolvedValue({
      success: true,
      base64: 'data:image/jpeg;base64,cmVwYWludC1ibHVl',
      contentType: 'image/jpeg',
      tag: 'DIAGONAL DELANTERA DERECHA',
      modelUsed: 'gemini-3-pro-image',
      copiedWithoutAi: false,
      deterministicHeaderApplied: true,
      audit: { fidelidadPorcentaje: 100, aprobado: true, observaciones: 'OK' },
      elapsedMs: 900,
    });

    render(
      <StockPackAiGenerator
        packs={SAMPLE_PACKS}
        initialRepaintPack={SAMPLE_PACKS[0]}
        onPackSaved={vi.fn()}
      />
    );

    // Wait for source pack photos to load
    await waitFor(() => {
      expect(stockPhotosApi.fetchStockPackPhotos).toHaveBeenCalled();
    });

    const generateBtn = screen.getByRole('button', { name: /Generar Lote en Nuevo Color/i });
    const searchColorBtn = screen.getByTestId('repaint-search-color-btn');

    // Without color & reference, both search and generate buttons are disabled
    expect(searchColorBtn).toBeDisabled();
    expect(generateBtn).toBeDisabled();
    expect(screen.getByTestId('repaint-color-required-badge')).toBeInTheDocument();

    // Enter target color -> search button enables, generate button still disabled until photo selected
    const colorInput = screen.getByPlaceholderText('EJ: AZUL NÉBULA');
    fireEvent.change(colorInput, { target: { value: 'AZUL NÉBULA' } });
    expect(searchColorBtn).not.toBeDisabled();
    expect(generateBtn).toBeDisabled();

    // Search web for vehicle in target color
    fireEvent.click(searchColorBtn);
    await waitFor(() => {
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'TOYOTA',
          modelo: 'YARIS CROSS',
          anio: '2024',
          version: 'ACTIVE TECH',
          color: 'AZUL NÉBULA',
          colorFocus: true,
        })
      );
    });

    // Interior candidate is filtered out; only exterior candidate is shown; generate STILL disabled until user clicks to select
    const candidates = await screen.findAllByTestId('repaint-color-candidate');
    expect(candidates).toHaveLength(1);
    expect(screen.getByTestId('repaint-resolved-spec-banner').textContent).toContain('Azul Nébula (8X8)');
    expect(generateBtn).toBeDisabled();

    // User clicks candidate to lock exact color reference -> Generate unlocks!
    fireEvent.click(candidates[0]);
    expect(screen.getByTestId('repaint-color-selected-badge')).toBeInTheDocument();
    expect(generateBtn).not.toBeDisabled();

    // Generate sends color_ref + vehicleSpec
    fireEvent.click(generateBtn);
    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'repaint_pack',
          color: 'AZUL NÉBULA',
          sourcePhotoPath: 'stock-photos/GENERICAS/TOYOTA/YARIS CROSS/2024/ACTIVE TECH/AMBAR/01.jpg',
          vehicleSpec: expect.objectContaining({ officialColorName: 'Azul Nébula (8X8)' }),
          referenceImages: [
            expect.objectContaining({
              base64: 'data:image/jpeg;base64,YXp1bC1yZWYtMQ==',
              role: 'color_ref',
            }),
          ],
        })
      );
    });

    // Changing the color clears the previous color reference and re-locks Generate
    fireEvent.change(colorInput, { target: { value: 'ROJO EMOCIÓN' } });
    await waitFor(() => {
      expect(screen.queryByTestId('repaint-color-selected-badge')).not.toBeInTheDocument();
      expect(screen.getByTestId('repaint-color-required-badge')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Generar Lote en Nuevo Color/i })).toBeDisabled();
    });
  });

  it('seeds new_vehicle with colorFocus, labels wrong-color slots honestly instead of Ref 1:1, and passes color_ref during generation', async () => {
    vi.mocked(stockPhotosApi.searchAiReferencePhotos).mockImplementation(async (params) => {
      if (params.colorFocus) {
        return {
          candidates: [
            {
              id: 'subaru-blue-front-left',
              sourceUrl: 'https://zigwheels.ph/subaru-xv-dark-blue.jpg',
              sourceDomain: 'zigwheels.ph',
              dataUrl: 'data:image/jpeg;base64,ZGFyay1ibHVlLXN3YXRjaA==',
              contentType: 'image/jpeg',
              suggestedAngle: 'DIAGONAL DELANTERA IZQUIERDA',
              description: 'Subaru XV 2018 Dark Blue Pearl diagonal delantera izquierda',
              matchesVehicle: true,
              matchScore: 96,
              matchesColor: 95,
              colorMatches: true,
              maquetacionQuality: 95,
            },
          ],
          searchedSources: ['zigwheels.ph'],
        };
      }
      if (params.targetAngle === 'DIAGONAL DELANTERA DERECHA') {
        return {
          candidates: [
            {
              id: 'subaru-khaki-front-right',
              sourceUrl: 'https://press.example.com/subaru-xv-khaki.jpg',
              sourceDomain: 'press.example.com',
              dataUrl: 'data:image/jpeg;base64,a2hha2ktc2hhcGUtcmVm',
              contentType: 'image/jpeg',
              suggestedAngle: 'DIAGONAL DELANTERA DERECHA',
              description: 'Subaru XV 2018 gris claro (Cool Grey Khaki)',
              matchesVehicle: true,
              matchScore: 55,
              matchesColor: 20,
              colorMatches: false,
              maquetacionQuality: 60,
            },
          ],
          searchedSources: ['press.example.com'],
        };
      }
      return { candidates: [], searchedSources: [] };
    });

    vi.mocked(stockPhotosApi.generateAiStockPackPhoto).mockResolvedValue({
      success: true,
      base64: 'data:image/jpeg;base64,Z2VuLWRhcmstYmx1ZQ==',
      contentType: 'image/jpeg',
      tag: 'DIAGONAL DELANTERA DERECHA',
      modelUsed: 'gemini-3-pro-image',
      copiedWithoutAi: false,
      audit: { fidelidadPorcentaje: 96, aprobado: true, observaciones: 'Color Dark Blue Pearl exacto' },
      elapsedMs: 1100,
    });

    render(<StockPackAiGenerator packs={SAMPLE_PACKS} onPackSaved={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('EJ: PEUGEOT'), { target: { value: 'subaru' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 208'), { target: { value: 'xv' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: 2024'), { target: { value: '2018' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: GT'), { target: { value: 'executive plus' } });
    fireEvent.change(screen.getByPlaceholderText('EJ: AMARILLO ÁGUEDA'), {
      target: { value: 'dark blue pearl' },
    });

    // Keep only DIAGONAL DELANTERA DERECHA active for a focused check
    fireEvent.click(screen.getByRole('button', { name: /Limpiar/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /DIAGONAL DELANTERA DERECHA/i }));

    fireEvent.click(screen.getByRole('button', { name: /Buscar por posición \(1\)/i }));

    await waitFor(() => {
      expect(stockPhotosApi.searchAiReferencePhotos).toHaveBeenCalledWith(
        expect.objectContaining({
          marca: 'SUBARU',
          modelo: 'XV',
          color: 'DARK BLUE PEARL',
          colorFocus: true,
        })
      );
      expect(screen.getByTestId('ai-active-color-swatch-banner')).toBeInTheDocument();
      // Exact-color slot gets green Color + Ángulo OK; wrong-color slot gets amber Otro color · solo forma (NEVER Ref 1:1)
      expect(screen.getByText('Color + Ángulo OK')).toBeInTheDocument();
      expect(screen.getByText('Otro color · solo forma')).toBeInTheDocument();
      expect(screen.queryByText('Ref 1:1')).not.toBeInTheDocument();
    });

    // Generating DIAGONAL DELANTERA DERECHA sends BOTH the shape angle_ref AND the verified Dark Blue Pearl color_ref
    fireEvent.click(screen.getByRole('button', { name: /Generar 1 Foto con IA/i }));
    await waitFor(() => {
      expect(stockPhotosApi.generateAiStockPackPhoto).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'new_vehicle',
          color: 'DARK BLUE PEARL',
          angleTag: 'DIAGONAL DELANTERA DERECHA',
          referenceImages: expect.arrayContaining([
            expect.objectContaining({ base64: 'data:image/jpeg;base64,a2hha2ktc2hhcGUtcmVm', role: 'angle_ref' }),
            expect.objectContaining({ base64: 'data:image/jpeg;base64,ZGFyay1ibHVlLXN3YXRjaA==', role: 'color_ref' }),
          ]),
        })
      );
    });
  });
});
