import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { StockPhotosSelectorModal } from '../../components/StockPhotosSelectorModal';
import { StockPhotosManager } from '../../components/StockPhotosManager';
import * as stockPhotosApi from '../../services/stockPhotosApi';

// Mock stockPhotosApi
vi.mock('../../services/stockPhotosApi', () => ({
  fetchStockPhotosCatalog: vi.fn(),
  fetchStockPackPhotos: vi.fn(),
  suggestStockPack: vi.fn(),
  uploadStockPhotosPack: vi.fn(),
  replaceStockPhotoPlate: vi.fn(),
  fetchMaquetacionStats: vi.fn(),
  recordStockPhotosExecution: vi.fn(),
  saveStockPackOrder: vi.fn().mockResolvedValue({ success: true }),
  addStockPackPhotos: vi.fn(),
  deleteStockPackPhoto: vi.fn(),
  updateStockPackMetadata: vi.fn(),
  duplicateStockPack: vi.fn(),
  editStockPackPhoto: vi.fn(),
  deleteStockPack: vi.fn(),
  isOdometerPhoto: vi.fn((fileName?: string, tag?: string) => tag === 'CUENTAKILÓMETROS' || (fileName ? /cuenta|odometer/i.test(fileName) : false)),
}));

describe('Stock Photos Components', () => {
  const mockPacks = [
    {
      id: 'pack-1',
      dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE/NEGRO AZABACHE',
      marca: 'TOYOTA',
      modelo: 'AYGO X',
      anio: '2022-2025',
      version: 'LIKE',
      color: 'NEGRO AZABACHE',
      photoCount: 3,
      samplePhotoUrl: '/api/gemini/view-image?path=sample.jpg',
    },
    {
      id: 'pack-2',
      dirPath: 'stock-photos/GENERICAS/TOYOTA/COROLLA/2023/GR SPORT/ROJO EMOCION',
      marca: 'TOYOTA',
      modelo: 'COROLLA',
      anio: '2023',
      version: 'GR SPORT',
      color: 'ROJO EMOCION',
      photoCount: 2,
      samplePhotoUrl: '/api/gemini/view-image?path=sample2.jpg',
    },
  ];

  const mockPhotos = [
    { fileName: '01_diagonal_delantera_derecha.jpg', path: 'path/01.jpg', url: '/url_01.jpg', index: 1, tag: 'DIAGONAL DELANTERA DERECHA' },
    { fileName: '02_frontal.jpg', path: 'path/02.jpg', url: '/url_02.jpg', index: 2, tag: 'FRONTAL' },
    { fileName: '03_trasera.jpg', path: 'path/03.jpg', url: '/url_03.jpg', index: 3, tag: 'TRASERA' },
  ];

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    (stockPhotosApi.fetchStockPhotosCatalog as any).mockImplementation(async () => ({
      packs: mockPacks,
      marcas: ['TOYOTA'],
      totalPhotos: 5,
      totalPacks: 2,
    }));
    (stockPhotosApi.fetchStockPackPhotos as any).mockImplementation(async () => mockPhotos);
    (stockPhotosApi.suggestStockPack as any).mockImplementation(async () => ({
      bestMatch: mockPacks[0],
      suggestions: [mockPacks[0]],
      isExactMatch: true,
      matchEvaluation: {
        isExactMatch: true,
        brandMatch: true,
        modelMatch: true,
        yearMatch: true,
        versionMatch: true,
        colorMatch: true,
        missingReasons: [],
      },
    }));
    (stockPhotosApi.replaceStockPhotoPlate as any).mockImplementation(async () => ({
      success: true,
      url: '/modified_url.jpg',
      plateText: 'Toyota Ocasión',
      isDealerPlate: true,
      plateVerified: true,
      attempts: 1,
    }));
    (stockPhotosApi.saveStockPackOrder as any).mockResolvedValue({ success: true });
    (stockPhotosApi.fetchMaquetacionStats as any).mockImplementation(async () => ({
      totalExecutions: 30,
      filteredCount: 26,
      totalPhotosCount: 350,
      selectedYear: 'all',
      selectedMonth: 'all',
      availableYears: [2026, 2025],
      availableMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      byYear: { 2026: 28, 2025: 2 },
      byMonth: { '2026-11': 26, '2026-09': 2 },
      byType: { stock_photos: 28, plate_replacement: 2 },
      executions: [
        {
          id: 'exec-1',
          plate: '1234 ABC',
          brand_model: 'TOYOTA COROLLA',
          photos_count: 14,
          execution_type: 'stock_photos',
          user_name: 'Carlos Asesor',
          created_at: '2026-11-10T09:00:00Z',
          year: 2026,
          month: 11,
        },
      ],
    }));
  });

  describe('StockPhotosSelectorModal', () => {
    it('renders modal with vehicle, plate, and prominent COLOR badge, auto-selects 100% exact match and applies photos', async () => {
      const onApplyMock = vi.fn().mockResolvedValue(undefined);
      const onCloseMock = vi.fn();

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={onCloseMock}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'NEGRO AZABACHE',
            plate: '1234ABC',
          }}
          onApplyStockPhotos={onApplyMock}
        />
      );

      // Verify header and vehicle banner
      expect(await screen.findByText(/Catálogo de Fotos de Stock Oficiales/i)).toBeInTheDocument();
      expect(screen.getAllByText('1234ABC').length).toBeGreaterThanOrEqual(1);

      // Verify COLOR is rendered prominently beside vehicle and plate
      expect(screen.getAllByText('NEGRO AZABACHE').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Color:/i).length).toBeGreaterThanOrEqual(1);

      // Verify AI plate substitution top banner is NOT rendered and radio clarifications ARE shown
      expect(screen.queryByText(/Sustitución Automática de Matrículas con IA/i)).not.toBeInTheDocument();
      expect(screen.getByText(/Reemplazar maquetadas/i).closest('label')).toHaveTextContent(/borra las fotos actuales/i);
      expect(screen.getByText(/Añadir al final/i).closest('label')).toHaveTextContent(/mantiene las actuales/i);

      // Verify 100% exact match banner is displayed
      expect(await screen.findByText(/Coincidencia 100% Exacta Detectada/i)).toBeInTheDocument();

      // Verify photos are loaded and displayed with numeric order indicators #01, #02, #03
      expect(await screen.findByText('#01')).toBeInTheDocument();
      expect(screen.getByText('#02')).toBeInTheDocument();
      expect(screen.getByText('#03')).toBeInTheDocument();

      // Click "Aplicar fotos como Maquetadas"
      const applyBtn = screen.getByRole('button', { name: /Aplicar 3 fotos como Maquetadas/i });
      fireEvent.click(applyBtn);

      await waitFor(() => {
        expect(onApplyMock).toHaveBeenCalledTimes(1);
      });

      const appliedPhotos = onApplyMock.mock.calls[0][0];
      const mode = onApplyMock.mock.calls[0][1];

      expect(mode).toBe('replace');
      expect(appliedPhotos).toHaveLength(3);
      expect(appliedPhotos[0].label).toContain('DIAGONAL DELANTERA DERECHA');
      expect(appliedPhotos[0].isStockPhoto).toBe(true);
      expect(appliedPhotos[0].isPortada).toBe(true);
    });

    it('warns and does NOT select anything automatically when match is NOT 100% exact (missing color or version)', async () => {
      (stockPhotosApi.suggestStockPack as any).mockResolvedValueOnce({
        bestMatch: mockPacks[0],
        suggestions: [mockPacks[0]],
        isExactMatch: false,
        matchEvaluation: {
          isExactMatch: false,
          brandMatch: true,
          modelMatch: true,
          yearMatch: true,
          versionMatch: true,
          colorMatch: false,
          missingReasons: ['Color no coincide (BLANCO vs lote NEGRO AZABACHE)'],
        },
      });

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={vi.fn()}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'BLANCO',
            plate: '9999XYZ',
          }}
          onApplyStockPhotos={vi.fn()}
        />
      );

      // Verify partial match warning banner is shown
      expect(await screen.findByTestId('partial-match-warning-banner')).toBeInTheDocument();
      expect(screen.getByText(/Coincidencia no exacta — Selección automática deshabilitada/i)).toBeInTheDocument();
      expect(screen.getByText(/Color no coincide/i)).toBeInTheDocument();

      // Verify NO pack photos are selected/displayed automatically
      expect(screen.queryByText('#01')).not.toBeInTheDocument();
      expect(screen.getByText(/Selecciona una marca y modelo en los desplegables/i)).toBeInTheDocument();
    });

    it('displays visible error banner and photo badge when plate replacement fails after 3 retries', async () => {
      (stockPhotosApi.replaceStockPhotoPlate as any).mockResolvedValueOnce({
        success: true,
        url: '/original_url.jpg',
        plateVerified: false,
        attempts: 3,
        error: 'No se pudo sustituir la matrícula tras 3 intentos.',
        omitted: false,
      });

      const onApplyMock = vi.fn().mockResolvedValue(undefined);
      const onCloseMock = vi.fn();

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={onCloseMock}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'NEGRO AZABACHE',
            plate: '1234ABC',
          }}
          onApplyStockPhotos={onApplyMock}
        />
      );

      await screen.findByText('#01');

      // Enable AI manually on Photo #1 before applying
      fireEvent.click(screen.getByLabelText('Foto #1: Incluir y pasar por IA'));

      const applyBtn = screen.getByRole('button', { name: /Aplicar 3 fotos como Maquetadas/i });
      fireEvent.click(applyBtn);

      // Verify error banner is visible to user
      expect(await screen.findByTestId('plate-replacement-error-banner')).toBeInTheDocument();
      expect(screen.getByText(/Advertencia: Matrícula no sustituida tras 3 intentos/i)).toBeInTheDocument();
      expect(screen.getByText(/3 reintentos IA fallidos/i)).toBeInTheDocument();

      // Verify photo thumbnails show the failed badge
      expect(screen.getAllByText('FALLO MATRÍCULA').length).toBeGreaterThanOrEqual(1);

      // Modal stays open with warning and NEVER saves failed photos to exposition
      expect(onApplyMock).not.toHaveBeenCalled();
      expect(onCloseMock).not.toHaveBeenCalled();
    });

    it('allows changing selection mode to append', async () => {
      (stockPhotosApi.replaceStockPhotoPlate as any).mockImplementation(async () => ({
        success: true,
        url: '/modified_url.jpg',
        plateText: 'Toyota Ocasión',
        isDealerPlate: true,
        plateVerified: true,
        attempts: 1,
      }));

      const onApplyMock = vi.fn().mockResolvedValue(undefined);

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={vi.fn()}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'NEGRO AZABACHE',
            plate: '1234ABC',
          }}
          onApplyStockPhotos={onApplyMock}
        />
      );

      await screen.findByText('#01');

      const appendRadio = screen.getByLabelText(/Añadir al final/i);
      fireEvent.click(appendRadio);
      expect(appendRadio).toBeChecked();

      const applyBtn = screen.getByRole('button', { name: /Aplicar 3 fotos como Maquetadas/i });
      fireEvent.click(applyBtn);

      await waitFor(() => {
        expect(onApplyMock).toHaveBeenCalledTimes(1);
      });

      expect(onApplyMock).toHaveBeenCalledWith(expect.any(Array), 'append');
    });

    it('defaults all photos to "Incluir tal y como está" (no AI) and allows manual AI opt-in per photo to save tokens', async () => {
      const onApplyMock = vi.fn().mockResolvedValue(undefined);
      const onCloseMock = vi.fn();

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={onCloseMock}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'NEGRO AZABACHE',
            plate: '1234ABC',
          }}
          onApplyStockPhotos={onApplyMock}
        />
      );

      await screen.findByText('#01');

      // By default, all 3 photos should start as "Incluir tal y como está" (NOT passed to AI)
      const photo1Ai = screen.getByLabelText('Foto #1: Incluir y pasar por IA') as HTMLInputElement;
      const photo1AsIs = screen.getByLabelText('Foto #1: Incluir tal y como está') as HTMLInputElement;
      const photo1Exclude = screen.getByLabelText('Foto #1: No incluir') as HTMLInputElement;

      const photo2Ai = screen.getByLabelText('Foto #2: Incluir y pasar por IA') as HTMLInputElement;
      const photo2AsIs = screen.getByLabelText('Foto #2: Incluir tal y como está') as HTMLInputElement;
      const photo2Exclude = screen.getByLabelText('Foto #2: No incluir') as HTMLInputElement;

      const photo3Ai = screen.getByLabelText('Foto #3: Incluir y pasar por IA') as HTMLInputElement;
      const photo3AsIs = screen.getByLabelText('Foto #3: Incluir tal y como está') as HTMLInputElement;
      const photo3Exclude = screen.getByLabelText('Foto #3: No incluir') as HTMLInputElement;

      expect(photo1Ai.checked).toBe(false);
      expect(photo1AsIs.checked).toBe(true);
      expect(photo1Exclude.checked).toBe(false);
      expect(photo2AsIs.checked).toBe(true);
      expect(photo3AsIs.checked).toBe(true);
      expect(screen.getAllByText(/0 con IA/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/3 tal y como están/i).length).toBeGreaterThanOrEqual(1);

      // Manually opt Photo #1 into AI plate replacement ("Incluir y pasar por IA")
      fireEvent.click(photo1Ai);
      expect(photo1Ai.checked).toBe(true);
      expect(photo1AsIs.checked).toBe(false);
      // Photo #2 must remain untouched ("Incluir tal y como está")
      expect(photo2Ai.checked).toBe(false);
      expect(photo2AsIs.checked).toBe(true);

      // Select "No incluir" on Photo #3
      fireEvent.click(photo3Exclude);
      expect(photo3Exclude.checked).toBe(true);
      expect(photo3Ai.checked).toBe(false);
      expect(photo3AsIs.checked).toBe(false);

      // Summary and Apply button should reflect 2 included photos (1 with IA, 1 as-is, 1 excluded)
      expect(screen.getAllByText(/1 con IA/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/1 tal y como están/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/1 no incluidas/i)).toBeInTheDocument();

      const applyBtn = screen.getByRole('button', { name: /Aplicar 2 fotos como Maquetadas/i });
      fireEvent.click(applyBtn);

      await waitFor(() => {
        expect(onApplyMock).toHaveBeenCalledTimes(1);
      });

      // AI plate replacement called ONLY ONCE (for photo #1, saving tokens on #2 and #3)
      expect(stockPhotosApi.replaceStockPhotoPlate).toHaveBeenCalledTimes(1);
      expect(stockPhotosApi.replaceStockPhotoPlate).toHaveBeenCalledWith(
        expect.objectContaining({ imageUrl: '/url_01.jpg' })
      );

      const appliedPhotos = onApplyMock.mock.calls[0][0];
      expect(appliedPhotos).toHaveLength(2);
      expect(appliedPhotos[0].url).toBe('/modified_url.jpg'); // Photo #1 processed by AI
      expect(appliedPhotos[1].url).toBe('/url_02.jpg'); // Photo #2 kept original URL as-is
    });

    it('supports bulk quick-selection buttons and disables Apply when all photos are excluded', async () => {
      const onApplyMock = vi.fn().mockResolvedValue(undefined);

      render(
        <StockPhotosSelectorModal
          isOpen={true}
          onClose={vi.fn()}
          vehicle={{
            brand: 'TOYOTA',
            model: 'AYGO X',
            year: 2023,
            trim_level: 'LIKE',
            color: 'NEGRO AZABACHE',
            plate: '1234ABC',
          }}
          onApplyStockPhotos={onApplyMock}
        />
      );

      await screen.findByText('#01');

      // Exclude all photos
      fireEvent.click(screen.getByRole('button', { name: /No incluir ninguna/i }));
      const disabledApplyBtn = screen.getByRole('button', { name: /Aplicar Lote como Maquetadas/i });
      expect(disabledApplyBtn).toBeDisabled();

      // Switch all to "Todas tal cual (Sin IA)"
      fireEvent.click(screen.getByRole('button', { name: /Todas tal cual \(Sin IA\)/i }));
      const enabledApplyBtn = screen.getByRole('button', { name: /Aplicar 3 fotos como Maquetadas/i });
      expect(enabledApplyBtn).toBeEnabled();

      fireEvent.click(enabledApplyBtn);

      await waitFor(() => {
        expect(onApplyMock).toHaveBeenCalledTimes(1);
      });

      // 0 AI calls! All 3 original URLs applied cleanly
      expect(stockPhotosApi.replaceStockPhotoPlate).not.toHaveBeenCalled();
      const appliedPhotos = onApplyMock.mock.calls[0][0];
      expect(appliedPhotos.map((p: any) => p.url)).toEqual(['/url_01.jpg', '/url_02.jpg', '/url_03.jpg']);
    });
  });

  describe('StockPhotosManager (Configuration View)', () => {
    it('renders catalog tab with packs and search filter', async () => {
      render(<StockPhotosManager />);

      expect(await screen.findByText(/Catálogo y Subida de Fotos de Stock/i)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /AYGO X/i })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /COROLLA/i })).toBeInTheDocument();
    });

    it('forces all input fields in upload form to UPPERCASE', async () => {
      render(<StockPhotosManager />);

      // Switch to upload tab
      const uploadTabBtn = screen.getByRole('button', { name: /Subir Nuevo Lote/i });
      fireEvent.click(uploadTabBtn);

      expect(await screen.findByText(/Nuevo Lote de Fotos Oficiales/i)).toBeInTheDocument();

      const marcaInput = screen.getByPlaceholderText(/EJ: TOYOTA/i);
      const modeloInput = screen.getByPlaceholderText(/EJ: AYGO X/i);
      const anioInput = screen.getByPlaceholderText(/EJ: 2022-2025/i);
      const versionInput = screen.getByPlaceholderText(/EJ: LIKE/i);
      const colorInput = screen.getByPlaceholderText(/EJ: NEGRO AZABACHE/i);

      fireEvent.change(marcaInput, { target: { value: 'toyota' } });
      fireEvent.change(modeloInput, { target: { value: 'yaris cross' } });
      fireEvent.change(anioInput, { target: { value: '2023-2025' } });
      fireEvent.change(versionInput, { target: { value: 'active plus' } });
      fireEvent.change(colorInput, { target: { value: 'blanco perlado' } });

      expect(marcaInput).toHaveValue('TOYOTA');
      expect(modeloInput).toHaveValue('YARIS CROSS');
      expect(anioInput).toHaveValue('2023-2025');
      expect(versionInput).toHaveValue('ACTIVE PLUS');
      expect(colorInput).toHaveValue('BLANCO PERLADO');
    });

    it('renders maquetacion counter card with count and month/year filters', async () => {
      render(<StockPhotosManager />);

      expect(await screen.findByText(/Contador de Ejecuciones de Maquetación/i)).toBeInTheDocument();
      expect(screen.getByTestId('maquetacion-counter-value')).toHaveTextContent('26');
      expect(screen.getByText(/30/)).toBeInTheDocument(); // total histórico

      // Selectores de año y mes
      const yearSelect = screen.getByLabelText(/Filtrar por año/i);
      const monthSelect = screen.getByLabelText(/Filtrar por mes/i);
      expect(yearSelect).toBeInTheDocument();
      expect(monthSelect).toBeInTheDocument();

      // Cambiar filtro de año
      fireEvent.change(yearSelect, { target: { value: '2026' } });
      await waitFor(() => {
        expect(stockPhotosApi.fetchMaquetacionStats).toHaveBeenCalledWith(2026, 'all');
      });

      // Cambiar filtro de mes
      fireEvent.change(monthSelect, { target: { value: '11' } });
      await waitFor(() => {
        expect(stockPhotosApi.fetchMaquetacionStats).toHaveBeenCalledWith(2026, 11);
      });
    });

    it('switches to history tab and displays execution details', async () => {
      render(<StockPhotosManager />);

      expect(await screen.findByText(/Contador de Ejecuciones de Maquetación/i)).toBeInTheDocument();

      const historyTabBtn = screen.getByRole('button', { name: /Historial/i });
      fireEvent.click(historyTabBtn);

      expect(await screen.findByTestId('maquetacion-history-section')).toBeInTheDocument();
      expect(screen.getByText('1234 ABC')).toBeInTheDocument();
      expect(screen.getByText('TOYOTA COROLLA')).toBeInTheDocument();
      expect(screen.getByText('Carlos Asesor')).toBeInTheDocument();
    });

    it('updates pack cover image in catalog grid immediately when custom order is saved and inspector closes', async () => {
      const updatedPacks = [
        {
          ...mockPacks[0],
          samplePhotoUrl: '/url_02.jpg',
        },
        mockPacks[1],
      ];

      (stockPhotosApi.fetchStockPhotosCatalog as any)
        .mockResolvedValueOnce({
          packs: mockPacks,
          marcas: ['TOYOTA'],
          totalPhotos: 5,
          totalPacks: 2,
        })
        .mockResolvedValueOnce({
          packs: updatedPacks,
          marcas: ['TOYOTA'],
          totalPhotos: 5,
          totalPacks: 2,
        });

      render(<StockPhotosManager />);

      // Open AYGO X pack inspector
      const aygoTitle = await screen.findByRole('heading', { name: /AYGO X/i });
      fireEvent.click(aygoTitle);

      // Move photo #2 left to become position #1 (new cover)
      const moveLeftButtons = await screen.findAllByTitle(/Mover foto a la izquierda/i);
      fireEvent.click(moveLeftButtons[0]);

      // Save order
      const saveBtn = screen.getByRole('button', { name: /^Guardar Orden$/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(stockPhotosApi.saveStockPackOrder).toHaveBeenCalledWith(
          mockPacks[0].dirPath,
          [
            '02_frontal.jpg',
            '01_diagonal_delantera_derecha.jpg',
            '03_trasera.jpg',
          ]
        );
      });

      // Close inspector modal
      const closeBtn = screen.getByRole('button', { name: /^Cerrar$/i });
      fireEvent.click(closeBtn);

      // Catalog card for AYGO X should display new portada URL (/url_02.jpg)
      const aygoImg = screen.getByAltText('AYGO X') as HTMLImageElement;
      expect(aygoImg).toHaveAttribute('src', '/url_02.jpg');
    });

    describe('editar un lote ya cargado: añadir y eliminar fotos', () => {
      const abrirLote = async () => {
        render(<StockPhotosManager />);
        fireEvent.click(await screen.findByRole('heading', { name: /AYGO X/i }));
        await screen.findByAltText('01_diagonal_delantera_derecha.jpg');
      };

      it('añade fotos al lote abierto y las muestra', async () => {
        const nueva = { fileName: '06_MALETERO.jpg', path: 'path/06.jpg', url: '/url_06.jpg', index: 4, tag: 'MALETERO' };
        (stockPhotosApi.addStockPackPhotos as any).mockResolvedValue({
          dirPath: mockPacks[0].dirPath,
          addedCount: 1,
          added: ['06_MALETERO.jpg'],
          photos: [...mockPhotos, nueva],
        });
        await abrirLote();

        const file = new File(['contenido'], 'foto_maletero.jpg', { type: 'image/jpeg' });
        fireEvent.change(screen.getByTestId('input-anadir-fotos'), { target: { files: [file] } });

        await waitFor(() => {
          expect(stockPhotosApi.addStockPackPhotos).toHaveBeenCalledWith(mockPacks[0].dirPath, [
            expect.objectContaining({ base64: expect.stringContaining('data:image/jpeg;base64,'), contentType: 'image/jpeg', fileName: 'foto_maletero.jpg', tag: 'MALETERO' }),
          ]);
        });
        expect(await screen.findByAltText('06_MALETERO.jpg')).toBeInTheDocument();
        // el aviso sale en la cabecera y en el pie del visor
        expect(screen.getAllByText(/1 foto\(s\) añadida\(s\)/).length).toBeGreaterThan(0);
      });

      it('elimina una foto del lote pidiendo confirmación antes', async () => {
        (stockPhotosApi.deleteStockPackPhoto as any).mockResolvedValue({
          dirPath: mockPacks[0].dirPath,
          photos: [mockPhotos[0], mockPhotos[2]],
        });
        await abrirLote();

        fireEvent.click(screen.getByRole('button', { name: 'Eliminar foto 02_frontal.jpg' }));
        const dialogo = await screen.findByRole('dialog', { name: /Confirmar eliminación de foto/i });
        expect(stockPhotosApi.deleteStockPackPhoto).not.toHaveBeenCalled();

        fireEvent.click(within(dialogo).getByRole('button', { name: /^Eliminar$/ }));

        await waitFor(() => {
          expect(stockPhotosApi.deleteStockPackPhoto).toHaveBeenCalledWith(mockPacks[0].dirPath, '02_frontal.jpg', false);
        });
        await waitFor(() => expect(screen.queryByAltText('02_frontal.jpg')).not.toBeInTheDocument());
        expect(screen.getByAltText('01_diagonal_delantera_derecha.jpg')).toBeInTheDocument();
        expect(screen.getByAltText('03_trasera.jpg')).toBeInTheDocument();
      });

      it('cancelar la confirmación no borra nada', async () => {
        await abrirLote();
        fireEvent.click(screen.getByRole('button', { name: 'Eliminar foto 03_trasera.jpg' }));
        const dialogo = await screen.findByRole('dialog', { name: /Confirmar eliminación de foto/i });
        fireEvent.click(within(dialogo).getByRole('button', { name: /^Cancelar$/ }));
        expect(screen.queryByRole('dialog', { name: /Confirmar eliminación de foto/i })).not.toBeInTheDocument();
        expect(stockPhotosApi.deleteStockPackPhoto).not.toHaveBeenCalled();
      });

      it('si un coche usa la foto, avisa con sus matrículas y solo la borra tras confirmarlo de nuevo', async () => {
        const enUso = Object.assign(new Error('La usan 1 coche(s)'), { name: 'FotoEnUsoError', usedBy: [{ id: 'c1', plate: '1234ABC' }], count: 1 });
        (stockPhotosApi.deleteStockPackPhoto as any)
          .mockRejectedValueOnce(enUso)
          .mockResolvedValueOnce({ dirPath: mockPacks[0].dirPath, photos: [mockPhotos[0], mockPhotos[1]] });
        await abrirLote();

        fireEvent.click(screen.getByRole('button', { name: 'Eliminar foto 03_trasera.jpg' }));
        const dialogo = await screen.findByRole('dialog', { name: /Confirmar eliminación de foto/i });
        fireEvent.click(within(dialogo).getByRole('button', { name: /^Eliminar$/ }));

        const aviso = await screen.findByTestId('aviso-foto-en-uso');
        expect(aviso).toHaveTextContent('1234ABC');
        expect(stockPhotosApi.deleteStockPackPhoto).toHaveBeenCalledTimes(1);

        fireEvent.click(within(screen.getByRole('dialog', { name: /Confirmar eliminación de foto/i })).getByRole('button', { name: /Eliminar igualmente/ }));
        await waitFor(() => {
          expect(stockPhotosApi.deleteStockPackPhoto).toHaveBeenLastCalledWith(mockPacks[0].dirPath, '03_trasera.jpg', true);
        });
        await waitFor(() => expect(screen.queryByAltText('03_trasera.jpg')).not.toBeInTheDocument());
      });
    });

    describe('editar lote, duplicar lote, editar fotos del set y ocultar Cloud Storage', () => {
      it('no muestra el texto "Cloud Storage" en la vista de catálogo ni en la de subida', async () => {
        render(<StockPhotosManager />);
        expect(await screen.findByRole('heading', { name: /AYGO X/i })).toBeInTheDocument();
        expect(screen.queryByText(/Cloud Storage/i)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Subir Nuevo Lote/i }));
        expect(await screen.findByText(/Nuevo Lote de Fotos Oficiales/i)).toBeInTheDocument();
        expect(screen.queryByText(/Cloud Storage/i)).not.toBeInTheDocument();
      });

      it('permite editar marca, modelo, año, versión y color de un lote existente', async () => {
        const updatedPack = {
          ...mockPacks[0],
          dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2024/CROSS/BLANCO',
          anio: '2024',
          version: 'CROSS',
          color: 'BLANCO',
        };
        (stockPhotosApi.updateStockPackMetadata as any).mockResolvedValueOnce({
          oldDirPath: mockPacks[0].dirPath,
          dirPath: updatedPack.dirPath,
          movedCount: 3,
          pack: updatedPack,
          photos: mockPhotos,
        });

        render(<StockPhotosManager />);
        const editBtn = await screen.findByRole('button', { name: /Editar lote TOYOTA AYGO X/i });
        fireEvent.click(editBtn);

        const anioInput = await screen.findByLabelText('Editar Año');
        const versionInput = screen.getByLabelText('Editar Versión');
        const colorInput = screen.getByLabelText('Editar Color');

        fireEvent.change(anioInput, { target: { value: '2024' } });
        fireEvent.change(versionInput, { target: { value: 'cross' } });
        fireEvent.change(colorInput, { target: { value: 'blanco' } });

        expect(versionInput).toHaveValue('CROSS');
        expect(colorInput).toHaveValue('BLANCO');

        fireEvent.click(screen.getByRole('button', { name: /Guardar datos del lote/i }));

        await waitFor(() => {
          expect(stockPhotosApi.updateStockPackMetadata).toHaveBeenCalledWith({
            dirPath: mockPacks[0].dirPath,
            marca: 'TOYOTA',
            modelo: 'AYGO X',
            anio: '2024',
            version: 'CROSS',
            color: 'BLANCO',
          });
        });
      });

      it('permite duplicar un lote de fotos y lo abre inmediatamente para editarlo', async () => {
        const duplicatedPack = {
          ...mockPacks[0],
          id: 'pack-dup',
          dirPath: 'stock-photos/GENERICAS/TOYOTA/AYGO X/2022-2025/LIKE INTERIOR CUERO/NEGRO AZABACHE',
          version: 'LIKE INTERIOR CUERO',
        };
        (stockPhotosApi.duplicateStockPack as any).mockResolvedValueOnce({
          sourceDirPath: mockPacks[0].dirPath,
          dirPath: duplicatedPack.dirPath,
          copiedCount: 3,
          pack: duplicatedPack,
          photos: mockPhotos,
        });

        render(<StockPhotosManager />);
        const dupBtn = await screen.findByRole('button', { name: /Duplicar lote TOYOTA AYGO X/i });
        fireEvent.click(dupBtn);

        const dialog = await screen.findByRole('dialog', { name: /Duplicar lote de fotos/i });
        const versionInput = within(dialog).getByLabelText('Duplicar Versión');
        fireEvent.change(versionInput, { target: { value: 'like interior cuero' } });
        expect(versionInput).toHaveValue('LIKE INTERIOR CUERO');

        fireEvent.click(within(dialog).getByRole('button', { name: /Crear Lote Duplicado/i }));

        await waitFor(() => {
          expect(stockPhotosApi.duplicateStockPack).toHaveBeenCalledWith({
            sourceDirPath: mockPacks[0].dirPath,
            marca: 'TOYOTA',
            modelo: 'AYGO X',
            anio: '2022-2025',
            version: 'LIKE INTERIOR CUERO',
            color: 'NEGRO AZABACHE',
          });
        });

        // Se abre el inspector del lote recién duplicado
        expect(await screen.findByText(/LIKE INTERIOR CUERO.*Arrastra o edita cada foto del set/i)).toBeInTheDocument();
      });

      it('permite editar la etiqueta y sustituir la imagen de una foto dentro del set', async () => {
        const updatedPhotosTag = mockPhotos.map((p, i) =>
          i === 1 ? { ...p, tag: 'INTERIOR / SALPICADERO' } : p
        );
        (stockPhotosApi.editStockPackPhoto as any)
          .mockResolvedValueOnce({
            dirPath: mockPacks[0].dirPath,
            fileName: '02_frontal.jpg',
            photos: updatedPhotosTag,
          })
          .mockResolvedValueOnce({
            dirPath: mockPacks[0].dirPath,
            fileName: '02_frontal.jpg',
            photos: updatedPhotosTag,
          });

        render(<StockPhotosManager />);
        fireEvent.click(await screen.findByRole('heading', { name: /AYGO X/i }));
        await screen.findByAltText('02_frontal.jpg');

        // 1. Cambiar etiqueta de la foto #2
        const tagSelect = screen.getByLabelText('Etiqueta foto 02_frontal.jpg') as HTMLSelectElement;
        fireEvent.change(tagSelect, { target: { value: 'INTERIOR / SALPICADERO' } });

        await waitFor(() => {
          expect(stockPhotosApi.editStockPackPhoto).toHaveBeenCalledWith({
            dirPath: mockPacks[0].dirPath,
            fileName: '02_frontal.jpg',
            newTag: 'INTERIOR / SALPICADERO',
          });
        });

        // 2. Sustituir imagen de la foto #2
        fireEvent.click(screen.getByRole('button', { name: 'Sustituir foto 02_frontal.jpg' }));
        const newFile = new File(['nuevo_interior'], 'nuevo_interior.jpg', { type: 'image/jpeg' });
        fireEvent.change(screen.getByTestId('input-sustituir-foto'), { target: { files: [newFile] } });

        await waitFor(() => {
          expect(stockPhotosApi.editStockPackPhoto).toHaveBeenCalledWith({
            dirPath: mockPacks[0].dirPath,
            fileName: '02_frontal.jpg',
            base64: expect.stringContaining('data:image/jpeg;base64,'),
            contentType: 'image/jpeg',
          });
        });
      });

      it('permite eliminar un lote completo pidiendo confirmación y avisa si algún vehículo lo usa', async () => {
        const loteEnUso = Object.assign(new Error('Hay 1 coche(s) usando fotos de este lote'), {
          name: 'LoteEnUsoError',
          usedBy: [{ id: 'v1', plate: '9876XYZ' }],
          count: 1,
        });
        (stockPhotosApi.deleteStockPack as any)
          .mockRejectedValueOnce(loteEnUso)
          .mockResolvedValueOnce({ success: true, dirPath: mockPacks[0].dirPath, deletedCount: 3 });

        render(<StockPhotosManager />);
        const delBtn = await screen.findByRole('button', { name: /Eliminar lote TOYOTA AYGO X/i });

        // Cancelar no llama a deleteStockPack
        fireEvent.click(delBtn);
        const dialog = await screen.findByRole('dialog', { name: /Confirmar eliminación de lote/i });
        fireEvent.click(within(dialog).getByRole('button', { name: /^Cancelar$/i }));
        expect(screen.queryByRole('dialog', { name: /Confirmar eliminación de lote/i })).not.toBeInTheDocument();
        expect(stockPhotosApi.deleteStockPack).not.toHaveBeenCalled();

        // Confirmar dispara intento normal (force=false), recibe aviso con matrículas y solo borra tras confirmar de nuevo
        fireEvent.click(delBtn);
        const confirmDialog = await screen.findByRole('dialog', { name: /Confirmar eliminación de lote/i });
        fireEvent.click(within(confirmDialog).getByRole('button', { name: /^Eliminar lote$/i }));

        const aviso = await screen.findByTestId('aviso-lote-en-uso');
        expect(aviso).toHaveTextContent('9876XYZ');
        expect(stockPhotosApi.deleteStockPack).toHaveBeenCalledWith(mockPacks[0].dirPath, false);

        fireEvent.click(
          within(screen.getByRole('dialog', { name: /Confirmar eliminación de lote/i })).getByRole('button', {
            name: /^Eliminar igualmente$/i,
          })
        );

        await waitFor(() => {
          expect(stockPhotosApi.deleteStockPack).toHaveBeenLastCalledWith(mockPacks[0].dirPath, true);
        });
        expect(await screen.findByText(/Lote eliminado correctamente \(3 fotos\)/i)).toBeInTheDocument();
      });

      it('permite eliminar el lote desde dentro del modal Inspector y muestra errores visibles si falla', async () => {
        (stockPhotosApi.deleteStockPack as any)
          .mockRejectedValueOnce(new Error('Permiso denegado al consultar Firestore'))
          .mockResolvedValueOnce({ success: true, dirPath: mockPacks[0].dirPath, deletedCount: 3 });

        render(<StockPhotosManager />);
        fireEvent.click(await screen.findByRole('heading', { name: /AYGO X/i }));
        await screen.findByAltText('01_diagonal_delantera_derecha.jpg');

        // 1. Disparar eliminación desde el botón del Inspector
        fireEvent.click(screen.getByRole('button', { name: /Eliminar lote actual/i }));
        const confirmDialog = await screen.findByRole('dialog', { name: /Confirmar eliminación de lote/i });
        fireEvent.click(within(confirmDialog).getByRole('button', { name: /^Eliminar lote$/i }));

        // Si falla, el error debe ser visible DENTRO del Inspector (data-testid="inspector-error-banner")
        const inspectorError = await screen.findByTestId('inspector-error-banner');
        expect(inspectorError).toHaveAttribute('role', 'alert');
        expect(inspectorError).toHaveTextContent(/Permiso denegado al consultar Firestore/i);

        // El usuario puede descartar la alerta del inspector
        fireEvent.click(within(inspectorError).getByRole('button', { name: /Cerrar error del inspector/i }));
        expect(screen.queryByTestId('inspector-error-banner')).not.toBeInTheDocument();

        // 2. Reintentar eliminación desde el Inspector y confirmar éxito -> cierra el Inspector
        fireEvent.click(screen.getByRole('button', { name: /Eliminar lote actual/i }));
        const confirmDialog2 = await screen.findByRole('dialog', { name: /Confirmar eliminación de lote/i });
        fireEvent.click(within(confirmDialog2).getByRole('button', { name: /^Eliminar lote$/i }));

        await waitFor(() => {
          expect(stockPhotosApi.deleteStockPack).toHaveBeenLastCalledWith(mockPacks[0].dirPath, false);
        });
        expect(await screen.findByText(/Lote eliminado correctamente \(3 fotos\)/i)).toBeInTheDocument();
        expect(screen.queryByAltText('01_diagonal_delantera_derecha.jpg')).not.toBeInTheDocument();
      });
    });
  });
});


