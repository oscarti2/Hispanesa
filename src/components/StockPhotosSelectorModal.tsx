import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Sparkles,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronRight,
  Eye,
  Check,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Star,
  Ban,
  Image as ImageIcon,
} from 'lucide-react';
import {
  fetchStockPhotosCatalog,
  fetchStockPackPhotos,
  suggestStockPack,
  replaceStockPhotoPlate,
  isOdometerPhoto,
  StockPhotoPack,
  StockPhotoItem,
  StockPackMatchEvaluation,
} from '../services/stockPhotosApi';
import { MaquetadaPhoto } from '../types';

interface StockPhotosSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicle: {
    brand?: string;
    model?: string;
    year?: string | number;
    reg_date?: string;
    trim_level?: string;
    color?: string;
    plate?: string;
  };
  onApplyStockPhotos: (
    photos: MaquetadaPhoto[],
    mode: 'replace' | 'append'
  ) => Promise<void>;
}

export const StockPhotosSelectorModal: React.FC<StockPhotosSelectorModalProps> = ({
  isOpen,
  onClose,
  vehicle,
  onApplyStockPhotos,
}) => {
  const [loading, setLoading] = useState(false);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [allPacks, setAllPacks] = useState<StockPhotoPack[]>([]);
  const [suggestedPack, setSuggestedPack] = useState<StockPhotoPack | null>(null);
  const [isExactMatch, setIsExactMatch] = useState<boolean>(false);
  const [matchEvaluation, setMatchEvaluation] = useState<StockPackMatchEvaluation | null>(null);
  const [selectedPack, setSelectedPack] = useState<StockPhotoPack | null>(null);
  const [packPhotos, setPackPhotos] = useState<StockPhotoItem[]>([]);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [applyMode, setApplyMode] = useState<'replace' | 'append'>('replace');

  const [plateProgress, setPlateProgress] = useState<{ current: number; total: number } | null>(null);
  const [failedPlatePhotos, setFailedPlatePhotos] = useState<Array<{ photoId: string; fileName: string; reason: string }>>([]);
  const [plateErrorMessage, setPlateErrorMessage] = useState<string | null>(null);

  // Cascade selection state
  const [selectedMarca, setSelectedMarca] = useState<string>('');
  const [selectedModelo, setSelectedModelo] = useState<string>('');
  const [selectedAnio, setSelectedAnio] = useState<string>('');
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');

  useEffect(() => {
    if (!isOpen) {
      setPackPhotos([]);
      setSelectedPack(null);
      setSuggestedPack(null);
      setIsExactMatch(false);
      setMatchEvaluation(null);
      setPreviewPhoto(null);
      setError(null);
      setPlateProgress(null);
      setFailedPlatePhotos([]);
      setPlateErrorMessage(null);
      return;
    }

    const loadData = async () => {
      setLoading(true);
      setError(null);
      setPlateErrorMessage(null);
      setFailedPlatePhotos([]);
      try {
        const [catalog, suggestion] = await Promise.all([
          fetchStockPhotosCatalog(),
          suggestStockPack(vehicle),
        ]);

        setAllPacks(catalog.packs);
        setIsExactMatch(Boolean(suggestion.isExactMatch));
        setMatchEvaluation(suggestion.matchEvaluation || null);

        if (suggestion.bestMatch) {
          setSuggestedPack(suggestion.bestMatch);
          // Solo auto-selecciona si el match es 100% exacto
          if (suggestion.isExactMatch) {
            handleSelectPack(suggestion.bestMatch);
          } else {
            // Si la sugerencia no es exacta (falta color, versión o año), NO seleccionar nada
            setSelectedPack(null);
            setPackPhotos([]);
            const evalResult = suggestion.matchEvaluation;
            if (evalResult?.brandMatch || suggestion.bestMatch.marca) {
              setSelectedMarca(suggestion.bestMatch.marca);
            }
            if (evalResult?.modelMatch) {
              setSelectedModelo(suggestion.bestMatch.modelo);
            }
            if (evalResult?.yearMatch) {
              setSelectedAnio(suggestion.bestMatch.anio);
            }
            if (evalResult?.versionMatch) {
              setSelectedVersion(suggestion.bestMatch.version);
            }
          }
        } else if (catalog.packs.length > 0) {
          setSelectedPack(null);
          setPackPhotos([]);
          const vBrandUpper = (vehicle.brand || '').trim().toUpperCase();
          const matchBrand = catalog.marcas.find((m) => m === vBrandUpper);
          if (matchBrand) {
            setSelectedMarca(matchBrand);
          }
        }
      } catch (err: any) {
        console.error('Error loading stock catalog:', err);
        setError(err.message || 'Error al conectar con el catálogo de fotos de stock');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [isOpen]);

  const handleSelectPack = async (pack: StockPhotoPack) => {
    setSelectedPack(pack);
    setSelectedMarca(pack.marca);
    setSelectedModelo(pack.modelo);
    setSelectedAnio(pack.anio);
    setSelectedVersion(pack.version);
    setSelectedColor(pack.color);

    setLoadingPhotos(true);
    try {
      // Excluir fotos de cuentakilómetros por defecto y dejar todas inicialmente en "Incluir tal y como está"
      const photos = await fetchStockPackPhotos(pack.dirPath, true);
      const mapped = photos.map((p) => ({
        ...p,
        includeInMaquetacion: true,
        applyAi: false,
      }));
      setPackPhotos(mapped);
    } catch (err: any) {
      console.error('Error loading pack photos:', err);
      setError(`No se pudieron cargar las fotos del lote: ${err.message || ''}`);
    } finally {
      setLoadingPhotos(false);
    }
  };

  // Reordenar fotos en la lista
  const handleMovePhoto = (index: number, direction: 'prev' | 'next') => {
    const targetIdx = direction === 'prev' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= packPhotos.length) return;

    setPackPhotos((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy.map((p, i) => ({ ...p, index: i + 1 }));
    });
  };

  const handleSetPortada = (index: number) => {
    if (index === 0) return;
    setPackPhotos((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.unshift(item);
      return copy.map((p, i) => ({ ...p, index: i + 1 }));
    });
  };

  type PhotoSelectionMode = 'ai' | 'as_is' | 'exclude';

  const getPhotoMode = (photo: StockPhotoItem): PhotoSelectionMode => {
    if (photo.includeInMaquetacion === false) return 'exclude';
    if (photo.applyAi === true) return 'ai';
    return 'as_is';
  };

  const handleSetPhotoMode = (index: number, mode: PhotoSelectionMode) => {
    setPackPhotos((prev) => {
      const copy = [...prev];
      if (!copy[index]) return prev;
      if (mode === 'ai') {
        copy[index] = { ...copy[index], includeInMaquetacion: true, applyAi: true };
      } else if (mode === 'as_is') {
        copy[index] = { ...copy[index], includeInMaquetacion: true, applyAi: false };
      } else {
        copy[index] = { ...copy[index], includeInMaquetacion: false, applyAi: false };
      }
      return copy;
    });
  };

  const handleSetAllPhotosMode = (mode: PhotoSelectionMode) => {
    setPackPhotos((prev) =>
      prev.map((p) => {
        if (mode === 'ai') {
          return { ...p, includeInMaquetacion: true, applyAi: true };
        }
        if (mode === 'as_is') {
          return { ...p, includeInMaquetacion: true, applyAi: false };
        }
        return { ...p, includeInMaquetacion: false, applyAi: false };
      })
    );
  };

  const includedPhotos = useMemo(
    () =>
      packPhotos.filter(
        (photo) =>
          photo.includeInMaquetacion !== false &&
          !photo.isOdometer &&
          photo.tag !== 'CUENTAKILÓMETROS' &&
          !isOdometerPhoto(photo.fileName, photo.tag)
      ),
    [packPhotos]
  );

  const aiPhotosCount = useMemo(
    () => includedPhotos.filter((p) => p.applyAi === true).length,
    [includedPhotos]
  );

  const asIsPhotosCount = includedPhotos.length - aiPhotosCount;
  const excludedPhotosCount = packPhotos.length - includedPhotos.length;

  // Listas para desplegables en cascada
  const marcasDisponibles = useMemo(() => {
    const set = new Set<string>();
    allPacks.forEach((p) => set.add(p.marca));
    return Array.from(set).sort();
  }, [allPacks]);

  const modelosDisponibles = useMemo(() => {
    if (!selectedMarca) return [];
    const set = new Set<string>();
    allPacks.filter((p) => p.marca === selectedMarca).forEach((p) => set.add(p.modelo));
    return Array.from(set).sort();
  }, [allPacks, selectedMarca]);

  const aniosDisponibles = useMemo(() => {
    if (!selectedMarca || !selectedModelo) return [];
    const set = new Set<string>();
    allPacks
      .filter((p) => p.marca === selectedMarca && p.modelo === selectedModelo)
      .forEach((p) => set.add(p.anio));
    return Array.from(set).sort();
  }, [allPacks, selectedMarca, selectedModelo]);

  const versionesDisponibles = useMemo(() => {
    if (!selectedMarca || !selectedModelo) return [];
    const set = new Set<string>();
    allPacks
      .filter(
        (p) =>
          p.marca === selectedMarca &&
          p.modelo === selectedModelo &&
          (!selectedAnio || p.anio === selectedAnio)
      )
      .forEach((p) => set.add(p.version));
    return Array.from(set).sort();
  }, [allPacks, selectedMarca, selectedModelo, selectedAnio]);

  const coloresDisponibles = useMemo(() => {
    if (!selectedMarca || !selectedModelo) return [];
    const set = new Set<string>();
    allPacks
      .filter(
        (p) =>
          p.marca === selectedMarca &&
          p.modelo === selectedModelo &&
          (!selectedAnio || p.anio === selectedAnio) &&
          (!selectedVersion || p.version === selectedVersion)
      )
      .forEach((p) => set.add(p.color));
    return Array.from(set).sort();
  }, [allPacks, selectedMarca, selectedModelo, selectedAnio, selectedVersion]);

  const handleManualCascadeChange = (
    field: 'marca' | 'modelo' | 'anio' | 'version' | 'color',
    value: string
  ) => {
    let newMarca = selectedMarca;
    let newModelo = selectedModelo;
    let newAnio = selectedAnio;
    let newVersion = selectedVersion;
    let newColor = selectedColor;

    if (field === 'marca') {
      newMarca = value;
      newModelo = '';
      newAnio = '';
      newVersion = '';
      newColor = '';
    } else if (field === 'modelo') {
      newModelo = value;
      newAnio = '';
      newVersion = '';
      newColor = '';
    } else if (field === 'anio') {
      newAnio = value;
      newVersion = '';
      newColor = '';
    } else if (field === 'version') {
      newVersion = value;
      newColor = '';
    } else if (field === 'color') {
      newColor = value;
    }

    setSelectedMarca(newMarca);
    setSelectedModelo(newModelo);
    setSelectedAnio(newAnio);
    setSelectedVersion(newVersion);
    setSelectedColor(newColor);

    const matchingPack = allPacks.find(
      (p) =>
        p.marca === newMarca &&
        p.modelo === newModelo &&
        (!newAnio || p.anio === newAnio) &&
        (!newVersion || p.version === newVersion) &&
        (!newColor || p.color === newColor)
    );

    if (matchingPack) {
      handleSelectPack(matchingPack);
    } else {
      setSelectedPack(null);
      setPackPhotos([]);
    }
  };

  const handleApply = async () => {
    if (!selectedPack || packPhotos.length === 0) return;

    setApplying(true);
    setPlateProgress(null);
    setPlateErrorMessage(null);
    setFailedPlatePhotos([]);

    try {
      const photosToApply: MaquetadaPhoto[] = [];
      const failedList: Array<{ photoId: string; fileName: string; reason: string }> = [];
      const totalAiPhotos = packPhotos.filter(
        (p) =>
          p.includeInMaquetacion !== false &&
          !p.isOdometer &&
          p.tag !== 'CUENTAKILÓMETROS' &&
          !isOdometerPhoto(p.fileName, p.tag) &&
          p.applyAi === true
      ).length;
      let aiProcessedCount = 0;

      for (let idx = 0; idx < packPhotos.length; idx++) {
        const photo = packPhotos[idx];

        // 1. Omitir si el usuario seleccionó "No incluir"
        if (photo.includeInMaquetacion === false) {
          continue;
        }

        // Excluir fotos de cuentakilómetros del flujo de maquetación por defecto
        if (photo.isOdometer || photo.tag === 'CUENTAKILÓMETROS' || isOdometerPhoto(photo.fileName, photo.tag)) {
          continue;
        }

        let finalUrl = photo.url;

        // 2. Si applyAi es true, pasar por la IA para matricular. Si es false ("Incluir tal y como están"), se omite la IA para ahorrar tokens.
        const shouldRunAi = photo.applyAi === true;

        if (shouldRunAi) {
          aiProcessedCount++;
          setPlateProgress({ current: aiProcessedCount, total: totalAiPhotos });
          try {
            const res = await replaceStockPhotoPlate({
              imageUrl: photo.url,
              brand: vehicle.brand || selectedPack.marca,
              plate: vehicle.plate || '',
              photoTag: photo.tag || (idx === 0 ? 'DIAGONAL DELANTERA DERECHA' : undefined),
            });
            if (res.success && res.url) {
              finalUrl = res.url;
            }

            // Comprobar si falló la sustitución tras 3 reintentos (solo en fotos con matrícula, no omitidas)
            if (!res.omitted && res.plateVerified === false) {
              failedList.push({
                photoId: photo.path,
                fileName: photo.fileName,
                reason: res.error || 'No se pudo sustituir la matrícula tras 3 intentos.',
              });
            }
          } catch (aiErr: any) {
            console.warn('[AI Plate Replacement] Proceeding with stock photo URL:', aiErr);
            failedList.push({
              photoId: photo.path,
              fileName: photo.fileName,
              reason: aiErr?.message || 'Error en sustitución de matrícula tras 3 intentos.',
            });
          }
        }

        const isCoverPhoto = photosToApply.length === 0;
        const cleanTag = (photo.tag || `Foto ${String(idx + 1).padStart(2, '0')}`).replace(/\s*\(PORTADA\)\s*$/i, '').trim();
        photosToApply.push({
          id: `stock-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          url: finalUrl,
          label: isCoverPhoto
            ? `${cleanTag || 'PORTADA'} (PORTADA)`
            : cleanTag,
          isStockPhoto: true,
          stockPackPath: selectedPack.dirPath,
          isPortada: isCoverPhoto,
          originalPhotoId: `stock-idx-${idx + 1}`,
        });
      }

      if (failedList.length > 0) {
        setFailedPlatePhotos(failedList);
        setPlateErrorMessage(
          `Atención: En ${failedList.length} fotografía(s) no se ha podido sustituir la matrícula tras 3 intentos. No se han guardado para evitar publicar matrículas incorrectas o portaplacas. Revisa, reintenta o excluye las fotos marcadas con advertencia antes de aplicar.`
        );
        return;
      }

      await onApplyStockPhotos(photosToApply, applyMode);
      onClose();
    } catch (err: any) {
      console.error('Error applying stock photos:', err);
      setError(`Error al aplicar las fotos: ${err.message || ''}`);
    } finally {
      setApplying(false);
      setPlateProgress(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-gray-900 via-gray-800 to-gray-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
              <Layers size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black tracking-tight uppercase">Catálogo de Fotos de Stock Oficiales</h2>
                <span className="px-2 py-0.5 text-[9px] font-black uppercase rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  GCS
                </span>
              </div>
              <p className="text-xs text-gray-400">
                Fotos de estudio organizadas por marca, modelo, año, versión y color. La Diagonal Delantera Derecha se sitúa como portada número 1.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Vehicle Reference Banner con Vehículo, Matrícula y COLOR prominente */}
        <div className="px-6 py-3 bg-gray-50 border-b border-gray-200 text-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Vehículo actual:</span>
            
            {/* Vehículo */}
            <span className="font-black text-gray-900 text-xs sm:text-sm uppercase tracking-tight">
              {vehicle.brand || '—'} {vehicle.model || '—'}
            </span>

            {/* Matrícula */}
            <div className="flex items-center gap-1 px-2.5 py-1 bg-amber-100 border border-amber-300 text-amber-950 font-black rounded-lg text-xs font-mono shadow-xs">
              <span className="text-[9px] text-amber-700 uppercase font-sans">Matrícula:</span>
              <span>{vehicle.plate || 'SIN MATRÍCULA'}</span>
            </div>

            {/* Color - Prominente y visible al lado del vehículo y matrícula */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 text-blue-900 font-black rounded-lg text-xs uppercase shadow-xs">
              <span className="text-[9px] text-blue-600 uppercase font-sans">Color:</span>
              <span className="underline decoration-blue-400 decoration-2 underline-offset-2 font-mono">
                {vehicle.color || 'NO ESPECIFICADO'}
              </span>
            </div>

            {vehicle.trim_level && (
              <span className="px-2 py-0.5 bg-gray-100 border border-gray-200 text-gray-700 font-bold rounded-lg text-[11px] uppercase">
                {vehicle.trim_level}
              </span>
            )}
            {vehicle.year && (
              <span className="px-2 py-0.5 bg-gray-100 border border-gray-200 text-gray-700 font-bold rounded-lg text-[11px]">
                {vehicle.year}
              </span>
            )}
          </div>

          {suggestedPack && isExactMatch && (
            <button
              type="button"
              onClick={() => handleSelectPack(suggestedPack)}
              className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition shadow-xs cursor-pointer"
            >
              <Sparkles size={13} className="text-emerald-200" />
              <span>Coincidencia 100% Exacta</span>
            </button>
          )}
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-red-800 text-xs">
              <AlertCircle size={18} className="shrink-0 text-red-600 mt-0.5" />
              <div>
                <p className="font-bold">Error en el catálogo</p>
                <p className="mt-0.5 text-red-700">{error}</p>
              </div>
            </div>
          )}

          {/* Mensaje de error visible si la sustitución de matrícula falló tras 3 intentos */}
          {plateErrorMessage && (
            <div
              data-testid="plate-replacement-error-banner"
              className="p-4 bg-red-50 border-2 border-red-300 rounded-2xl flex items-start gap-3 text-red-900 text-xs shadow-xs"
            >
              <AlertCircle size={20} className="shrink-0 text-red-600 mt-0.5" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs uppercase tracking-wide text-red-900">
                    Advertencia: Matrícula no sustituida tras 3 intentos
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-red-200 text-red-900">
                    3 reintentos IA fallidos
                  </span>
                </div>
                <p className="text-red-800 leading-relaxed">{plateErrorMessage}</p>
                {failedPlatePhotos.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-red-200/80 text-[11px] text-red-700">
                    <span className="font-bold">Fotos afectadas:</span>{' '}
                    {failedPlatePhotos.map((f) => f.fileName).join(', ')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Banner de Aviso si la Coincidencia NO es 100% exacta (Sin Auto-Selección) */}
          {suggestedPack && !isExactMatch && (
            <div
              data-testid="partial-match-warning-banner"
              className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl flex items-start gap-3 text-amber-900 text-xs shadow-xs"
            >
              <AlertCircle size={20} className="shrink-0 text-amber-600 mt-0.5" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs uppercase tracking-wide text-amber-900">
                    Coincidencia no exacta — Selección automática deshabilitada
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-200 text-amber-900">
                    No seleccionada
                  </span>
                </div>
                <p className="text-amber-800 leading-relaxed">
                  No se ha encontrado un lote oficial 100% exacto para este vehículo
                  {matchEvaluation?.missingReasons && matchEvaluation.missingReasons.length > 0 && (
                    <> (<strong>{matchEvaluation.missingReasons.join(' • ')}</strong>)</>
                  )}. Solo se auto-selecciona cuando el match es al 100%. Por favor, revisa el color y versión y selecciona manualmente el lote en los filtros inferiores.
                </p>
                <div className="pt-2 flex items-center gap-2">
                  <span className="text-[11px] font-bold text-amber-950">Lote más próximo encontrado:</span>
                  <button
                    type="button"
                    onClick={() => handleSelectPack(suggestedPack)}
                    className="px-2.5 py-1 bg-amber-200/80 hover:bg-amber-300 text-amber-950 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  >
                    <span>{suggestedPack.marca} {suggestedPack.modelo} ({suggestedPack.version} • {suggestedPack.color})</span>
                    <ChevronRight size={12} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Sugerencia destacada si el match ES 100% exacto */}
          {suggestedPack && isExactMatch && (
            <div
              data-testid="exact-match-banner"
              className={`p-4 rounded-2xl border transition-all ${
                selectedPack?.id === suggestedPack.id
                  ? 'bg-emerald-50/60 border-emerald-300 ring-2 ring-emerald-200'
                  : 'bg-emerald-50/20 border-emerald-100 hover:border-emerald-300 cursor-pointer'
              }`}
              onClick={() => handleSelectPack(suggestedPack)}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase text-emerald-700 tracking-wider bg-emerald-100 px-2 py-0.5 rounded-full">
                        Coincidencia 100% Exacta Detectada
                      </span>
                      {selectedPack?.id === suggestedPack.id && (
                        <span className="text-[10px] font-bold text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 size={13} /> Auto-seleccionado
                        </span>
                      )}
                    </div>
                    <h3 className="font-black text-sm text-gray-900 uppercase mt-1">
                      {suggestedPack.marca} {suggestedPack.modelo}
                    </h3>
                    <p className="text-xs text-gray-600 uppercase font-medium mt-0.5">
                      Año: <strong className="text-gray-900">{suggestedPack.anio}</strong> • Versión:{' '}
                      <strong className="text-gray-900">{suggestedPack.version}</strong> • Color:{' '}
                      <strong className="text-gray-900">{suggestedPack.color}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:flex-center">
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
                    {suggestedPack.photoCount} fotos en lote
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Desplegables de Selección Manual / Cascada */}
          <div className="bg-gray-50/80 rounded-2xl border border-gray-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <Layers size={14} className="text-gray-500" />
                Explorador manual del catálogo ({allPacks.length} lotes disponibles)
              </span>
              {(selectedMarca || selectedModelo) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMarca('');
                    setSelectedModelo('');
                    setSelectedAnio('');
                    setSelectedVersion('');
                    setSelectedColor('');
                    setSelectedPack(null);
                    setPackPhotos([]);
                  }}
                  className="text-[10px] font-bold text-gray-500 hover:text-gray-800 uppercase flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={10} /> Limpiar filtros
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {/* Marca */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 mb-1 block">1. Marca</label>
                <select
                  value={selectedMarca}
                  onChange={(e) => handleManualCascadeChange('marca', e.target.value)}
                  className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                >
                  <option value="">-- MARCA --</option>
                  {marcasDisponibles.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Modelo */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 mb-1 block">2. Modelo</label>
                <select
                  value={selectedModelo}
                  disabled={!selectedMarca}
                  onChange={(e) => handleManualCascadeChange('modelo', e.target.value)}
                  className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none disabled:opacity-50 disabled:bg-gray-100"
                >
                  <option value="">-- MODELO --</option>
                  {modelosDisponibles.map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </select>
              </div>

              {/* Año */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 mb-1 block">3. Año</label>
                <select
                  value={selectedAnio}
                  disabled={!selectedModelo}
                  onChange={(e) => handleManualCascadeChange('anio', e.target.value)}
                  className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none disabled:opacity-50 disabled:bg-gray-100"
                >
                  <option value="">-- CUALQUIER AÑO --</option>
                  {aniosDisponibles.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              {/* Versión */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 mb-1 block">4. Versión</label>
                <select
                  value={selectedVersion}
                  disabled={!selectedModelo}
                  onChange={(e) => handleManualCascadeChange('version', e.target.value)}
                  className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none disabled:opacity-50 disabled:bg-gray-100"
                >
                  <option value="">-- CUALQUIER VERSIÓN --</option>
                  {versionesDisponibles.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              {/* Color */}
              <div>
                <label className="text-[10px] font-bold uppercase text-gray-500 mb-1 block">5. Color</label>
                <select
                  value={selectedColor}
                  disabled={!selectedModelo}
                  onChange={(e) => handleManualCascadeChange('color', e.target.value)}
                  className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl p-2.5 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none disabled:opacity-50 disabled:bg-gray-100"
                >
                  <option value="">-- CUALQUIER COLOR --</option>
                  {coloresDisponibles.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Previsualización del Lote Seleccionado y sus Fotos */}
          {loadingPhotos ? (
            <div className="py-16 text-center text-gray-500">
              <Loader2 size={32} className="animate-spin mx-auto text-emerald-600 mb-3" />
              <p className="text-xs font-bold uppercase tracking-wider">Cargando fotos del lote desde Cloud Storage...</p>
            </div>
          ) : selectedPack ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div>
                  <h4 className="font-black text-sm uppercase text-gray-900 flex items-center gap-2">
                    <span>{selectedPack.marca} {selectedPack.modelo}</span>
                    <span className="text-xs font-bold text-gray-500 font-mono">({packPhotos.length} fotos organizadas)</span>
                  </h4>
                  <p className="text-[11px] text-gray-500 uppercase mt-0.5">
                    {selectedPack.version} • {selectedPack.color} {selectedPack.anio !== 'TODOS' ? `• ${selectedPack.anio}` : ''}
                    <span className="ml-2 text-emerald-700 font-bold">• Foto #01: Diagonal Delantera Derecha (Portada)</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-gray-700">
                    <input
                      type="radio"
                      name="apply_mode"
                      checked={applyMode === 'replace'}
                      onChange={() => setApplyMode('replace')}
                      className="accent-emerald-600 shrink-0"
                    />
                    <span>
                      Reemplazar maquetadas{' '}
                      <span className="font-normal text-gray-500">(borra las fotos actuales y deja solo estas)</span>
                    </span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-gray-700">
                    <input
                      type="radio"
                      name="apply_mode"
                      checked={applyMode === 'append'}
                      onChange={() => setApplyMode('append')}
                      className="accent-emerald-600 shrink-0"
                    />
                    <span>
                      Añadir al final{' '}
                      <span className="font-normal text-gray-500">(mantiene las actuales y suma estas detrás)</span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Barra de acciones rápidas y resumen para ahorro de tokens */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                    <span className="text-slate-600 uppercase tracking-wide">Selección por foto:</span>
                    <span className="text-emerald-700 flex items-center gap-1">
                      <Sparkles size={12} /> {aiPhotosCount} con IA
                    </span>
                    <span className="text-blue-700 flex items-center gap-1">
                      <ImageIcon size={12} /> {asIsPhotosCount} tal y como están
                    </span>
                    <span className="text-slate-500 flex items-center gap-1">
                      <Ban size={12} /> {excludedPhotosCount} no incluidas
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSetAllPhotosMode('ai')}
                      className="px-2.5 py-1 text-[10px] font-black uppercase rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition cursor-pointer"
                    >
                      Todas con IA
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllPhotosMode('as_is')}
                      className="px-2.5 py-1 text-[10px] font-black uppercase rounded-lg bg-blue-100 text-blue-800 hover:bg-blue-200 transition cursor-pointer"
                    >
                      Todas tal cual (Sin IA)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllPhotosMode('exclude')}
                      className="px-2.5 py-1 text-[10px] font-black uppercase rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 transition cursor-pointer"
                    >
                      No incluir ninguna
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 font-medium">
                  Activa <strong className="text-emerald-700">«Incluir y pasar por IA»</strong> en las fotos con matrícula (delantera → Toyota/Lexus Ocasión sin números; trasera → matrícula del coche sin portaplacas).
                </p>
              </div>

              {/* Grid de Fotos Ordenadas con Controles de Reordenación y 3 Checks de Maquetación */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {packPhotos.map((photo, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === packPhotos.length - 1;
                  const isFailedPlate = failedPlatePhotos.some((f) => f.photoId === photo.path);
                  const mode = getPhotoMode(photo);
                  const isExcluded = mode === 'exclude';
                  const isAsIs = mode === 'as_is';
                  const tagUpper = `${photo.tag || ''} ${photo.fileName || ''}`.toUpperCase();
                  const isLikelyPlateAngle =
                    tagUpper.includes('DIAGONAL DELANTERA') ||
                    tagUpper.includes('FRONTAL') ||
                    tagUpper.includes('TRASERA') ||
                    tagUpper.includes('DIAGONAL TRASERA');

                  return (
                    <div
                      key={photo.path}
                      data-testid={`stock-photo-card-${idx}`}
                      className={`rounded-2xl overflow-hidden border bg-white flex flex-col transition-all ${
                        isFailedPlate
                          ? 'border-red-500 ring-2 ring-red-300 shadow-sm'
                          : isExcluded
                          ? 'border-slate-200 bg-slate-50/70 opacity-75'
                          : isAsIs
                          ? 'border-blue-300 ring-1 ring-blue-100 shadow-xs'
                          : isFirst
                          ? 'border-amber-400 ring-2 ring-amber-200 shadow-xs'
                          : 'border-emerald-200 hover:border-emerald-400 shadow-xs'
                      }`}
                    >
                      {/* Thumbnail + Reorder Overlay */}
                      <div
                        onClick={() => setPreviewPhoto(photo.url)}
                        className="group relative aspect-[4/3] bg-gray-100 cursor-pointer overflow-hidden"
                      >
                        <img
                          src={photo.url}
                          alt={photo.fileName}
                          className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-200 ${
                            isExcluded ? 'grayscale opacity-50' : ''
                          }`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />

                        {/* Badge de Posición / Portada */}
                        <div className="absolute top-1.5 left-1.5 bg-black/75 text-white font-mono text-[10px] font-black px-1.5 py-0.5 rounded backdrop-blur-xs flex items-center gap-1 z-10">
                          <span>#{String(idx + 1).padStart(2, '0')}</span>
                          {isFirst && <Star size={10} className="text-amber-400 fill-amber-400" />}
                        </div>

                        {/* Estado visual de selección */}
                        <div
                          className={`absolute bottom-6 right-1.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase shadow-xs z-10 ${
                            mode === 'ai'
                              ? 'bg-emerald-600/90 text-white'
                              : mode === 'as_is'
                              ? 'bg-blue-600/90 text-white'
                              : 'bg-slate-800/90 text-slate-200'
                          }`}
                        >
                          {mode === 'ai' ? 'Con IA' : mode === 'as_is' ? 'Sin IA' : 'Excluida'}
                        </div>

                        {/* Aviso sutil si una foto frontal/trasera sigue en Sin IA */}
                        {!isFailedPlate && isAsIs && isLikelyPlateAngle && (
                          <div className="absolute bottom-6 left-1.5 bg-amber-500/95 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded shadow-xs z-10">
                            ¿Matrícula? Activar IA
                          </div>
                        )}

                        {/* Badge de Error en sustitución de matrícula tras 3 intentos */}
                        {isFailedPlate && (
                          <div className="absolute top-7 left-1.5 bg-red-600 text-white font-mono text-[8px] font-black px-1.5 py-0.5 rounded shadow-sm z-10 flex items-center gap-0.5">
                            <AlertCircle size={9} />
                            <span>FALLO MATRÍCULA</span>
                          </div>
                        )}

                        {/* Botones de Reordenación */}
                        <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          {!isFirst && (
                            <button
                              type="button"
                              title="Hacer Portada (Diagonal Delantera Derecha)"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSetPortada(idx);
                              }}
                              className="p-1 rounded-md bg-amber-500 text-white hover:bg-amber-600 transition shadow-sm cursor-pointer"
                            >
                              <Star size={10} className="fill-white" />
                            </button>
                          )}
                          {!isFirst && (
                            <button
                              type="button"
                              title="Mover foto a la izquierda"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMovePhoto(idx, 'prev');
                              }}
                              className="p-1 rounded-md bg-black/70 text-white hover:bg-black transition shadow-sm cursor-pointer"
                            >
                              <ArrowLeft size={10} />
                            </button>
                          )}
                          {!isLast && (
                            <button
                              type="button"
                              title="Mover foto a la derecha"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMovePhoto(idx, 'next');
                              }}
                              className="p-1 rounded-md bg-black/70 text-white hover:bg-black transition shadow-sm cursor-pointer"
                            >
                              <ArrowRight size={10} />
                            </button>
                          )}
                        </div>

                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white pointer-events-none">
                          <Eye size={16} />
                        </div>

                        <div className="absolute bottom-0 left-0 w-full bg-black/65 px-1.5 py-0.5 truncate text-center">
                          <span className="text-[9px] text-white font-bold truncate block uppercase">
                            {isFirst ? '⭐ PORTADA' : (photo.tag || photo.fileName)}
                          </span>
                        </div>
                      </div>

                      {/* 3 Checks de maquetación por foto */}
                      <div className="p-2.5 space-y-1.5 bg-white border-t border-gray-100 text-[11px]">
                        <label
                          className={`flex items-center gap-2 px-2 py-1 rounded-lg cursor-pointer transition select-none ${
                            mode === 'ai'
                              ? 'bg-emerald-50 text-emerald-900 font-bold border border-emerald-200'
                              : 'text-gray-600 hover:bg-gray-50 border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={mode === 'ai'}
                            onChange={() => handleSetPhotoMode(idx, 'ai')}
                            aria-label={`Foto #${idx + 1}: Incluir y pasar por IA`}
                            className="accent-emerald-600 w-3.5 h-3.5 shrink-0 cursor-pointer"
                          />
                          <span className="leading-tight">Incluir y pasar por IA</span>
                        </label>

                        <label
                          className={`flex items-center gap-2 px-2 py-1 rounded-lg cursor-pointer transition select-none ${
                            mode === 'as_is'
                              ? 'bg-blue-50 text-blue-900 font-bold border border-blue-200'
                              : 'text-gray-600 hover:bg-gray-50 border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={mode === 'as_is'}
                            onChange={() => handleSetPhotoMode(idx, 'as_is')}
                            aria-label={`Foto #${idx + 1}: Incluir tal y como está`}
                            className="accent-blue-600 w-3.5 h-3.5 shrink-0 cursor-pointer"
                          />
                          <span className="leading-tight">Incluir tal y como está</span>
                        </label>

                        <label
                          className={`flex items-center gap-2 px-2 py-1 rounded-lg cursor-pointer transition select-none ${
                            mode === 'exclude'
                              ? 'bg-slate-100 text-slate-900 font-bold border border-slate-300'
                              : 'text-gray-500 hover:bg-gray-50 border border-transparent'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={mode === 'exclude'}
                            onChange={() => handleSetPhotoMode(idx, 'exclude')}
                            aria-label={`Foto #${idx + 1}: No incluir`}
                            className="accent-slate-700 w-3.5 h-3.5 shrink-0 cursor-pointer"
                          />
                          <span className="leading-tight">No incluir</span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-gray-400 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
              <Layers size={36} className="mx-auto text-gray-300 mb-2" />
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Selecciona una marca y modelo en los desplegables superiores para explorar el lote
              </p>
            </div>
          )}
        </div>

        {/* Modal de Previsualización en Grande */}
        {previewPhoto && (
          <div
            className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
            onClick={() => setPreviewPhoto(null)}
          >
            <div className="relative max-w-4xl max-h-[85vh] w-full flex items-center justify-center">
              <img
                src={previewPhoto}
                alt="Vista previa stock"
                className="max-h-[85vh] max-w-full object-contain rounded-2xl shadow-2xl"
                referrerPolicy="no-referrer"
              />
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="absolute top-3 right-3 p-2 bg-black/60 hover:bg-black/90 text-white rounded-full transition"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-gray-500 font-medium">
            {plateProgress ? (
              <span className="text-emerald-700 font-bold flex items-center gap-2">
                <Loader2 size={13} className="animate-spin" />
                Sustituyendo matrículas con IA ({plateProgress.current} de {plateProgress.total})...
              </span>
            ) : selectedPack && packPhotos.length > 0 ? (
              <span>
                Se incluirán <strong className="text-gray-900 font-black">{includedPhotos.length} fotos</strong> ({aiPhotosCount} con IA, {asIsPhotosCount} tal y como están
                {excludedPhotosCount > 0 ? `, ${excludedPhotosCount} excluidas` : ''}).
              </span>
            ) : (
              <span>Selecciona un lote de fotos para continuar.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={applying}
              className="px-4 py-2.5 text-xs font-bold uppercase text-gray-600 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!selectedPack || includedPhotos.length === 0 || applying}
              className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white font-black text-xs uppercase tracking-wider rounded-xl hover:bg-emerald-700 transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {applying ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>{plateProgress ? `Reemplazando matrícula ${plateProgress.current}/${plateProgress.total}...` : 'Aplicando fotos...'}</span>
                </>
              ) : (
                <>
                  <Check size={16} />
                  <span>Aplicar {includedPhotos.length > 0 ? `${includedPhotos.length} fotos` : 'Lote'} como Maquetadas</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
