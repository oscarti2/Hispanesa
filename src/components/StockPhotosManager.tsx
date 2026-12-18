import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  UploadCloud,
  Layers,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  FolderArchive,
  RefreshCw,
  Eye,
  X,
  FileCheck,
  Plus,
  ArrowLeft,
  ArrowRight,
  Star,
  Tag,
  BarChart3,
  Calendar,
  Sparkles,
  Filter,
  History,
  Hash,
  Car,
  GripVertical,
  User,
  Trash2,
  ImagePlus,
  Pencil,
  Copy,
  Save,
  Camera,
  Palette,
} from 'lucide-react';
import {
  fetchStockPhotosCatalog,
  fetchStockPackPhotos,
  uploadStockPhotosPack,
  fetchMaquetacionStats,
  saveStockPackOrder,
  addStockPackPhotos,
  deleteStockPackPhoto,
  updateStockPackMetadata,
  duplicateStockPack,
  editStockPackPhoto,
  deleteStockPack,
  isOdometerPhoto,
  StockPhotoPack,
  StockPhotoItem,
  MaquetacionStats,
  MaquetacionExecution,
} from '../services/stockPhotosApi';
import { StockPackAiGenerator } from './StockPackAiGenerator';
import { CAMPOS_LOTE, CampoLote, FILTROS_VACIOS, FiltrosLotes, aplicarCambio, filtrarLotes, hayFiltros, opcionesCampo } from '../utils/filtrarLotes';

const MESES = [
  { num: 1, nombre: 'Enero' },
  { num: 2, nombre: 'Febrero' },
  { num: 3, nombre: 'Marzo' },
  { num: 4, nombre: 'Abril' },
  { num: 5, nombre: 'Mayo' },
  { num: 6, nombre: 'Junio' },
  { num: 7, nombre: 'Julio' },
  { num: 8, nombre: 'Agosto' },
  { num: 9, nombre: 'Septiembre' },
  { num: 10, nombre: 'Octubre' },
  { num: 11, nombre: 'Noviembre' },
  { num: 12, nombre: 'Diciembre' },
];

const PHOTO_TAG_OPTIONS = [
  'DIAGONAL DELANTERA DERECHA',
  'FRONTAL',
  'DIAGONAL DELANTERA IZQUIERDA',
  'LATERAL DERECHO',
  'LATERAL IZQUIERDO',
  'TRASERA',
  'DIAGONAL TRASERA DERECHA',
  'DIAGONAL TRASERA IZQUIERDA',
  'INTERIOR / SALPICADERO',
  'ASIENTOS DELANTEROS',
  'ASIENTOS TRASEROS',
  'MALETERO',
  'DETALLE LLANTA',
  'DETALLE',
  'CUENTAKILÓMETROS',
  'OTRA',
];

export interface StockPhotosManagerProps {
  canGenerateAi?: boolean;
  isAdmin?: boolean;
  initialSubTab?: 'catalog' | 'upload' | 'ai-generator' | 'history';
}

export const StockPhotosManager: React.FC<StockPhotosManagerProps> = ({
  canGenerateAi = true,
  isAdmin = true,
  initialSubTab,
}) => {
  const defaultSubTab =
    initialSubTab && (initialSubTab !== 'ai-generator' || canGenerateAi)
      ? initialSubTab
      : !isAdmin && canGenerateAi
      ? 'ai-generator'
      : 'catalog';
  const [activeSubTab, setActiveSubTab] = useState<'catalog' | 'upload' | 'ai-generator' | 'history'>(defaultSubTab);
  const [aiRepaintSourcePack, setAiRepaintSourcePack] = useState<StockPhotoPack | null>(null);

  useEffect(() => {
    if (!canGenerateAi && activeSubTab === 'ai-generator') {
      setActiveSubTab('catalog');
      setAiRepaintSourcePack(null);
    }
  }, [canGenerateAi, activeSubTab]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Stats & Counter state
  const [stats, setStats] = useState<MaquetacionStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');

  // Catalog state
  const [packs, setPacks] = useState<StockPhotoPack[]>([]);
  // Filtros del explorador: marca, modelo, año, versión y color (encadenados) + búsqueda de texto
  const [filtros, setFiltros] = useState<FiltrosLotes>(FILTROS_VACIOS);
  const [selectedPack, setSelectedPack] = useState<StockPhotoPack | null>(null);
  const [packPhotos, setPackPhotos] = useState<StockPhotoItem[]>([]);
  const [loadingPackPhotos, setLoadingPackPhotos] = useState(false);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Upload state
  const [uploadMarca, setUploadMarca] = useState('');
  const [uploadModelo, setUploadModelo] = useState('');
  const [uploadAnio, setUploadAnio] = useState('');
  const [uploadVersion, setUploadVersion] = useState('');
  const [uploadColor, setUploadColor] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<
    Array<{ name: string; base64: string; contentType: string; tag: string }>
  >([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);

  // Inspector drag & drop + persistence state
  const [draggedPackPhotoIdx, setDraggedPackPhotoIdx] = useState<number | null>(null);
  const [dragOverPackPhotoIdx, setDragOverPackPhotoIdx] = useState<number | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState<boolean>(false);
  const [orderSavedMsg, setOrderSavedMsg] = useState<string | null>(null);

  // Editar el lote abierto: añadir fotos, eliminar foto, editar datos del lote y editar fotos del set
  const [addingPhotos, setAddingPhotos] = useState(false);
  const [photoToDelete, setPhotoToDelete] = useState<{
    photo: StockPhotoItem;
    usedBy?: Array<{ id: string; plate: string }>;
    count?: number;
  } | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const addPhotosInputRef = useRef<HTMLInputElement>(null);

  // Editar metadatos de un lote existente
  const [isEditingPackMeta, setIsEditingPackMeta] = useState(false);
  const [editMarca, setEditMarca] = useState('');
  const [editModelo, setEditModelo] = useState('');
  const [editAnio, setEditAnio] = useState('');
  const [editVersion, setEditVersion] = useState('');
  const [editColor, setEditColor] = useState('');
  const [savingPackMeta, setSavingPackMeta] = useState(false);
  const [editMetaError, setEditMetaError] = useState<string | null>(null);

  // Duplicar un lote completo
  const [packToDuplicate, setPackToDuplicate] = useState<StockPhotoPack | null>(null);
  const [dupMarca, setDupMarca] = useState('');
  const [dupModelo, setDupModelo] = useState('');
  const [dupAnio, setDupAnio] = useState('');
  const [dupVersion, setDupVersion] = useState('');
  const [dupColor, setDupColor] = useState('');
  const [duplicatingPack, setDuplicatingPack] = useState(false);
  const [dupError, setDupError] = useState<string | null>(null);

  // Eliminar un lote completo
  const [packToDelete, setPackToDelete] = useState<{
    pack: StockPhotoPack;
    usedBy?: Array<{ id: string; plate: string }>;
    count?: number;
  } | null>(null);
  const [deletingPack, setDeletingPack] = useState(false);

  // Editar fotos individuales dentro del set (sustituir imagen / cambiar etiqueta)
  const [editingPhotoFileName, setEditingPhotoFileName] = useState<string | null>(null);
  const [replacePhotoTarget, setReplacePhotoTarget] = useState<string | null>(null);
  const [photoVersion, setPhotoVersion] = useState<number>(0);
  const replacePhotoInputRef = useRef<HTMLInputElement>(null);

  // Upload drag & drop state
  const [draggedUploadFileIdx, setDraggedUploadFileIdx] = useState<number | null>(null);
  const [dragOverUploadFileIdx, setDragOverUploadFileIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadCatalog = async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const cat = await fetchStockPhotosCatalog(force);
      setPacks(cat.packs);
    } catch (err: any) {
      console.error('Error loading stock catalog:', err);
      setError(err.message || 'Error al cargar el catálogo de fotos de stock');
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async (year: number | 'all' = selectedYear, month: number | 'all' = selectedMonth) => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const data = await fetchMaquetacionStats(year, month);
      setStats(data);
    } catch (err: any) {
      console.warn('Error loading maquetacion stats:', err);
      setStatsError(err?.message || 'No se pudieron cargar las métricas de maquetación');
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  useEffect(() => {
    loadStats(selectedYear, selectedMonth);
  }, [selectedYear, selectedMonth]);

  const populateEditMetaFields = (pack: StockPhotoPack) => {
    setEditMarca(pack.marca || '');
    setEditModelo(pack.modelo || '');
    setEditAnio(pack.anio || 'TODOS');
    setEditVersion(pack.version || '');
    setEditColor(pack.color || '');
    setEditMetaError(null);
  };

  const handleInspectPack = async (pack: StockPhotoPack, openMetaEditor = false) => {
    setSelectedPack(pack);
    setPhotoToDelete(null);
    setError(null);
    setOrderSavedMsg(null);
    populateEditMetaFields(pack);
    setIsEditingPackMeta(openMetaEditor);
    setLoadingPackPhotos(true);
    try {
      const photos = await fetchStockPackPhotos(pack.dirPath, false); // en el gestor permitimos ver todas las fotos
      setPackPhotos(photos);
    } catch (err: any) {
      console.error('Error loading pack photos:', err);
      setError(`Error al cargar fotos del lote: ${err.message || ''}`);
    } finally {
      setLoadingPackPhotos(false);
    }
  };

  const openDuplicateModal = (pack: StockPhotoPack) => {
    setPackToDuplicate(pack);
    setDupMarca(pack.marca || '');
    setDupModelo(pack.modelo || '');
    setDupAnio(pack.anio || 'TODOS');
    setDupVersion(pack.version || '');
    setDupColor(pack.color || '');
    setDupError(null);
  };

  const handleSavePackMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPack) return;
    const marca = editMarca.trim().toUpperCase();
    const modelo = editModelo.trim().toUpperCase();
    const anio = editAnio.trim().toUpperCase() || 'TODOS';
    const version = editVersion.trim().toUpperCase();
    const color = editColor.trim().toUpperCase();

    if (!marca || !modelo || !version || !color) {
      setEditMetaError('Marca, Modelo, Versión y Color son obligatorios.');
      return;
    }

    setSavingPackMeta(true);
    setEditMetaError(null);
    setOrderSavedMsg(null);
    try {
      const res = await updateStockPackMetadata({
        dirPath: selectedPack.dirPath,
        marca,
        modelo,
        anio,
        version,
        color,
      });
      setSelectedPack(res.pack);
      setPackPhotos(res.photos);
      setPacks((prev) =>
        prev.map((p) => (p.dirPath === selectedPack.dirPath ? res.pack : p))
      );
      setIsEditingPackMeta(false);
      setOrderSavedMsg('✓ Datos del lote actualizados correctamente.');
      setSuccessMsg(`Lote actualizado: ${res.pack.marca} ${res.pack.modelo} (${res.pack.version} • ${res.pack.color}).`);
      if (res.syncWarning) {
        setError(res.syncWarning);
      }
      await loadCatalog(true);
    } catch (err: any) {
      console.error('Error al editar metadatos del lote:', err);
      setEditMetaError(err.message || 'No se pudieron actualizar los datos del lote.');
    } finally {
      setSavingPackMeta(false);
    }
  };

  const handleDuplicatePackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packToDuplicate) return;
    const marca = dupMarca.trim().toUpperCase();
    const modelo = dupModelo.trim().toUpperCase();
    const anio = dupAnio.trim().toUpperCase() || 'TODOS';
    const version = dupVersion.trim().toUpperCase();
    const color = dupColor.trim().toUpperCase();

    if (!marca || !modelo || !version || !color) {
      setDupError('Marca, Modelo, Versión y Color son obligatorios.');
      return;
    }

    setDuplicatingPack(true);
    setDupError(null);
    setError(null);
    try {
      const res = await duplicateStockPack({
        sourceDirPath: packToDuplicate.dirPath,
        marca,
        modelo,
        anio,
        version,
        color,
      });
      setPackToDuplicate(null);
      setSuccessMsg(
        `Lote duplicado correctamente (${res.copiedCount} fotos): ${res.pack.marca} ${res.pack.modelo} • ${res.pack.version} • ${res.pack.color}.`
      );
      await loadCatalog(true);
      setSelectedPack(res.pack);
      setPackPhotos(res.photos);
      populateEditMetaFields(res.pack);
      setIsEditingPackMeta(false);
      setOrderSavedMsg('✓ Lote duplicado. Ya puedes editar sus fotos o sustituir alguna imagen.');
    } catch (err: any) {
      console.error('Error al duplicar lote:', err);
      setDupError(err.message || 'No se pudo duplicar el lote.');
    } finally {
      setDuplicatingPack(false);
    }
  };

  const handleChangePackPhotoTag = async (fileName: string, newTag: string) => {
    if (!selectedPack) return;
    setEditingPhotoFileName(fileName);
    setError(null);
    setOrderSavedMsg(null);
    try {
      const res = await editStockPackPhoto({
        dirPath: selectedPack.dirPath,
        fileName,
        newTag,
      });
      setPackPhotos(res.photos);
      setOrderSavedMsg(`✓ Etiqueta de ${fileName} actualizada a ${newTag}.`);
    } catch (err: any) {
      console.error('Error al cambiar etiqueta de la foto:', err);
      setError(`Error al cambiar la etiqueta de la foto: ${err.message || ''}`);
    } finally {
      setEditingPhotoFileName(null);
    }
  };

  const handleTriggerReplacePhoto = (fileName: string) => {
    setReplacePhotoTarget(fileName);
    replacePhotoInputRef.current?.click();
  };

  const handleReplacePackPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetFileName = replacePhotoTarget;
    if (!selectedPack || !file || !targetFileName) {
      setReplacePhotoTarget(null);
      return;
    }

    setEditingPhotoFileName(targetFileName);
    setError(null);
    setOrderSavedMsg(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
        reader.readAsDataURL(file);
      });
      const res = await editStockPackPhoto({
        dirPath: selectedPack.dirPath,
        fileName: targetFileName,
        base64,
        contentType: file.type || 'image/jpeg',
      });
      setPackPhotos(res.photos);
      setPhotoVersion((v) => v + 1);
      setOrderSavedMsg(`✓ Imagen sustituida en ${targetFileName}.`);
      await loadCatalog(true);
    } catch (err: any) {
      console.error('Error al sustituir la foto del lote:', err);
      setError(`Error al sustituir la foto: ${err.message || ''}`);
    } finally {
      setEditingPhotoFileName(null);
      setReplacePhotoTarget(null);
      if (replacePhotoInputRef.current) replacePhotoInputRef.current.value = '';
    }
  };

  const handleSetPackPortada = (index: number) => {
    if (index <= 0 || index >= packPhotos.length) return;
    setPackPhotos((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.unshift(item);
      return copy.map((p, i) => ({ ...p, index: i + 1 }));
    });
    setOrderSavedMsg('Portada movida al #01 (pulsa Guardar Orden para fijarlo).');
  };

  const filteredPacks = useMemo(() => filtrarLotes(packs, filtros), [packs, filtros]);

  // Opciones de cada desplegable según los demás filtros (encadenados)
  const opcionesFiltros = useMemo(
    () => Object.fromEntries(CAMPOS_LOTE.map((c) => [c, opcionesCampo(packs, filtros, c)])) as Record<CampoLote, ReturnType<typeof opcionesCampo>>,
    [packs, filtros]
  );

  const cambiarFiltro = (campo: CampoLote | 'texto', valor: string) =>
    setFiltros((prev) => aplicarCambio(packs, prev, campo, valor));

  const ETIQUETAS_FILTRO: Record<CampoLote, string> = { marca: 'Marca', modelo: 'Modelo', anio: 'Año', version: 'Versión', color: 'Color' };

  const inferDefaultTag = (fileName: string, index: number): string => {
    const lower = fileName.toLowerCase();
    if (
      lower.includes('cuentakilometro') ||
      lower.includes('odomet') ||
      lower.includes('cuadro') ||
      lower.includes('instrument')
    ) {
      return 'CUENTAKILÓMETROS';
    }
    if (
      lower.includes('diagonal_delantera_derecha') ||
      lower.includes('delantera_derecha') ||
      lower.includes('front_right') ||
      index === 0
    ) {
      return 'DIAGONAL DELANTERA DERECHA';
    }
    if (lower.includes('frontal') || lower.includes('delantera')) return 'FRONTAL';
    if (lower.includes('diagonal_delantera_izq') || lower.includes('delantera_izquierda'))
      return 'DIAGONAL DELANTERA IZQUIERDA';
    if (lower.includes('trasera') || lower.includes('posterior') || lower.includes('rear'))
      return 'TRASERA';
    if (lower.includes('diagonal_trasera_der')) return 'DIAGONAL TRASERA DERECHA';
    if (lower.includes('diagonal_trasera_izq')) return 'DIAGONAL TRASERA IZQUIERDA';
    if (lower.includes('lateral_der')) return 'LATERAL DERECHO';
    if (lower.includes('lateral_izq')) return 'LATERAL IZQUIERDO';
    if (lower.includes('interior') || lower.includes('salpicadero')) return 'INTERIOR / SALPICADERO';
    if (lower.includes('maletero')) return 'MALETERO';
    if (lower.includes('asiento')) return 'ASIENTOS DELANTEROS';
    if (lower.includes('llanta')) return 'DETALLE LLANTA';
    return 'OTRA';
  };

  // Manejador de subida de archivos locales
  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileList = Array.from(files);
    // Ordenar naturalmente por nombre antes de leer
    fileList.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

    const promises = fileList.map((file, idx) => {
      return new Promise<{ name: string; base64: string; contentType: string; tag: string }>(
        (resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            resolve({
              name: file.name,
              base64: reader.result as string,
              contentType: file.type || 'image/jpeg',
              tag: inferDefaultTag(file.name, idx),
            });
          };
          reader.readAsDataURL(file);
        }
      );
    });

    Promise.all(promises).then((results) => {
      setSelectedFiles((prev) => {
        const combined = [...prev, ...results];
        // Garantizar que la primera foto quede con tag DIAGONAL DELANTERA DERECHA si no hay otra definida
        if (combined.length > 0 && !combined.some((f) => f.tag === 'DIAGONAL DELANTERA DERECHA')) {
          combined[0].tag = 'DIAGONAL DELANTERA DERECHA';
        }
        return combined;
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
    });
  };

  const handleRemoveSelectedFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMoveUploadFile = (index: number, direction: 'prev' | 'next') => {
    const target = direction === 'prev' ? index - 1 : index + 1;
    if (target < 0 || target >= selectedFiles.length) return;

    setSelectedFiles((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleSetUploadPortada = (index: number) => {
    setSelectedFiles((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      if (!item.tag || item.tag === 'OTRA') {
        item.tag = 'DIAGONAL DELANTERA DERECHA';
      }
      copy.unshift(item);
      return copy;
    });
  };

  const handleTagChange = (index: number, newTag: string) => {
    setSelectedFiles((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], tag: newTag };
      return copy;
    });
  };

  // Reordenar fotos en inspector de lote
  const handleMovePackPhoto = (index: number, direction: 'prev' | 'next') => {
    const target = direction === 'prev' ? index - 1 : index + 1;
    if (target < 0 || target >= packPhotos.length) return;

    setPackPhotos((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy.map((p, i) => ({ ...p, index: i + 1 }));
    });
  };

  // Drag & drop handlers for pack photos in Inspector
  const handlePackPhotoDragStart = (e: React.DragEvent, index: number) => {
    setDraggedPackPhotoIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handlePackPhotoDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverPackPhotoIdx !== index) {
      setDragOverPackPhotoIdx(index);
    }
  };

  const handlePackPhotoDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedPackPhotoIdx === null || draggedPackPhotoIdx === dropIndex) return;

    setPackPhotos((prev) => {
      const copy = [...prev];
      const [removed] = copy.splice(draggedPackPhotoIdx, 1);
      copy.splice(dropIndex, 0, removed);
      return copy.map((p, i) => ({ ...p, index: i + 1 }));
    });
    setDraggedPackPhotoIdx(null);
    setDragOverPackPhotoIdx(null);
  };

  const handlePackPhotoDragEnd = () => {
    setDraggedPackPhotoIdx(null);
    setDragOverPackPhotoIdx(null);
  };

  const handleSavePackOrder = async () => {
    if (!selectedPack || packPhotos.length === 0) return;
    setIsSavingOrder(true);
    setOrderSavedMsg(null);
    setError(null);
    try {
      const fileNames = packPhotos.map((p) => p.fileName);
      await saveStockPackOrder(selectedPack.dirPath, fileNames);
      setOrderSavedMsg('✓ Orden guardado correctamente.');
      if (packPhotos[0]) {
        const newCoverUrl = packPhotos[0].url;
        setPacks((prev) =>
          prev.map((p) =>
            p.dirPath === selectedPack.dirPath ? { ...p, samplePhotoUrl: newCoverUrl } : p
          )
        );
      }
      await loadCatalog(true);
    } catch (err: any) {
      console.error('Error al guardar el orden de las fotos:', err);
      setError(`Error al guardar el orden del lote: ${err.message || ''}`);
    } finally {
      setIsSavingOrder(false);
    }
  };

  // Añadir fotos al lote abierto: se suben al final y el lote se recarga con su orden
  const handleAddPhotosToPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!selectedPack || !files || files.length === 0) return;
    const lista = Array.from(files).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    setAddingPhotos(true);
    setError(null);
    setOrderSavedMsg(null);
    try {
      const leidas = await Promise.all(
        lista.map(
          (file) =>
            new Promise<{ base64: string; contentType: string; fileName: string; tag: string }>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({ base64: reader.result as string, contentType: file.type || 'image/jpeg', fileName: file.name, tag: inferDefaultTag(file.name, 1) });
              reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}`));
              reader.readAsDataURL(file);
            })
        )
      );
      if (leidas.reduce((n, f) => n + f.base64.length, 0) > 60_000_000) {
        throw new Error('Son demasiadas fotos de golpe: añádelas en tandas más pequeñas.');
      }
      const res = await addStockPackPhotos(selectedPack.dirPath, leidas);
      setPackPhotos(res.photos);
      setOrderSavedMsg(`✓ ${res.addedCount} foto(s) añadida(s) al final del lote.`);
      await loadCatalog(true);
    } catch (err: any) {
      console.error('Error al añadir fotos al lote:', err);
      setError(`Error al añadir fotos al lote: ${err.message || ''}`);
    } finally {
      setAddingPhotos(false);
      if (addPhotosInputRef.current) addPhotosInputRef.current.value = '';
    }
  };

  // Eliminar una foto del lote. Si algún coche la usa, el servidor avisa y se pide confirmarlo.
  const handleConfirmDeletePhoto = async (force: boolean) => {
    if (!selectedPack || !photoToDelete) return;
    setDeletingPhoto(true);
    setError(null);
    try {
      const res = await deleteStockPackPhoto(selectedPack.dirPath, photoToDelete.photo.fileName, force);
      setPackPhotos(res.photos);
      setPhotoToDelete(null);
      setOrderSavedMsg('✓ Foto eliminada del lote.');
      await loadCatalog(true);
      if (res.photos.length === 0) setSelectedPack(null); // lote vacío: ya no existe
    } catch (err: any) {
      if (err?.name === 'FotoEnUsoError') {
        setPhotoToDelete({ photo: photoToDelete.photo, usedBy: err.usedBy, count: err.count });
      } else {
        console.error('Error al eliminar la foto del lote:', err);
        setError(`Error al eliminar la foto: ${err.message || ''}`);
        setPhotoToDelete(null);
      }
    } finally {
      setDeletingPhoto(false);
    }
  };

  // Eliminar un lote completo de fotos de stock. Si algún coche lo usa, el servidor avisa y pide confirmarlo.
  const handleConfirmDeletePack = async (force: boolean) => {
    if (!packToDelete) return;
    const targetPack = packToDelete.pack;
    setDeletingPack(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await deleteStockPack(targetPack.dirPath, force);
      setPackToDelete(null);
      setPacks((prev) => prev.filter((p) => p.dirPath !== targetPack.dirPath));
      if (selectedPack?.dirPath === targetPack.dirPath) {
        setSelectedPack(null);
        setPackPhotos([]);
        setIsEditingPackMeta(false);
        setOrderSavedMsg(null);
      }
      setSuccessMsg(
        `Lote eliminado correctamente (${res.deletedCount} fotos): ${targetPack.marca} ${targetPack.modelo} • ${targetPack.version} • ${targetPack.color}.`
      );
      await loadCatalog(true);
    } catch (err: any) {
      if (err?.name === 'LoteEnUsoError') {
        setPackToDelete({ pack: targetPack, usedBy: err.usedBy, count: err.count });
      } else {
        console.error('Error al eliminar el lote de stock:', err);
        setError(`Error al eliminar el lote: ${err.message || ''}`);
        setPackToDelete(null);
      }
    } finally {
      setDeletingPack(false);
    }
  };

  // Drag & drop handlers for uploaded files in Subir Lote
  const handleUploadFileDragStart = (e: React.DragEvent, index: number) => {
    setDraggedUploadFileIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleUploadFileDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverUploadFileIdx !== index) {
      setDragOverUploadFileIdx(index);
    }
  };

  const handleUploadFileDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedUploadFileIdx === null || draggedUploadFileIdx === dropIndex) return;

    setSelectedFiles((prev) => {
      const copy = [...prev];
      const [removed] = copy.splice(draggedUploadFileIdx, 1);
      copy.splice(dropIndex, 0, removed);
      return copy;
    });
    setDraggedUploadFileIdx(null);
    setDragOverUploadFileIdx(null);
  };

  const handleUploadFileDragEnd = () => {
    setDraggedUploadFileIdx(null);
    setDragOverUploadFileIdx(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const marca = uploadMarca.trim().toUpperCase();
    const modelo = uploadModelo.trim().toUpperCase();
    const anio = uploadAnio.trim().toUpperCase() || 'TODOS';
    const version = uploadVersion.trim().toUpperCase();
    const color = uploadColor.trim().toUpperCase();

    if (!marca || !modelo || !version || !color) {
      setError('Por favor, completa los campos Marca, Modelo, Versión y Color.');
      return;
    }

    if (selectedFiles.length === 0) {
      setError('Por favor, selecciona al menos una foto para subir.');
      return;
    }

    setUploading(true);
    setUploadProgress(`Preparando ${selectedFiles.length} imágenes...`);

    try {
      const res = await uploadStockPhotosPack({
        marca,
        modelo,
        anio,
        version,
        color,
        files: selectedFiles.map((f, i) => {
          const ext = f.name.split('.').pop() || 'jpg';
          const cleanTag = f.tag.replace(/[\s\/]+/g, '_');
          const finalName = `${String(i + 1).padStart(2, '0')}_${cleanTag}.${ext}`;
          return {
            fileName: finalName,
            base64: f.base64,
            contentType: f.contentType,
            tag: f.tag,
          };
        }),
      });

      setSuccessMsg(
        `✓ ¡Lote subido correctamente! Se guardaron ${res.uploadedCount} fotos ordenadas con la foto marcada con estrella como portada en ${res.dirPath}.`
      );

      // Limpiar formulario
      setUploadMarca('');
      setUploadModelo('');
      setUploadAnio('');
      setUploadVersion('');
      setUploadColor('');
      setSelectedFiles([]);

      // Recargar catálogo
      await loadCatalog(true);
      setActiveSubTab('catalog');
    } catch (err: any) {
      console.error('Error during stock upload:', err);
      setError(err.message || 'Error al subir el lote');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div
        className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 shadow-sm"
        data-testid="stock-photos-header-card"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start sm:items-center gap-3 text-toyota-red min-w-0">
            <div className="w-12 h-12 bg-red-50 rounded-2xl flex items-center justify-center shrink-0">
              <FolderArchive size={26} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-gray-900 leading-tight uppercase">
                  Catálogo y Subida de Fotos de Stock
                </h2>
              </div>
              <p className="text-xs text-gray-500 font-medium mt-0.5 leading-relaxed">
                Gestión de lotes de estudio. La <strong>Diagonal Delantera Derecha</strong> siempre se sitúa en la posición #01 como portada comercial. Todos los textos en <strong>MAYÚSCULAS</strong>.
              </p>
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100"
            data-testid="stock-photos-header-actions"
          >
            <button
              type="button"
              onClick={() => setActiveSubTab('catalog')}
              className={`px-3.5 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeSubTab === 'catalog'
                  ? 'bg-toyota-red text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <Layers size={14} className="shrink-0" />
              <span>Explorador ({packs.length} lotes)</span>
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('history')}
                  className={`px-3.5 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeSubTab === 'history'
                      ? 'bg-toyota-red text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <History size={14} className="shrink-0" />
                  <span>Historial ({stats?.filteredCount ?? 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('upload')}
                  className={`px-3.5 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeSubTab === 'upload'
                      ? 'bg-toyota-red text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Plus size={14} className="shrink-0" />
                  <span>Subir Nuevo Lote</span>
                </button>
              </>
            )}
            {canGenerateAi && (
              <button
                type="button"
                onClick={() => {
                  setAiRepaintSourcePack(null);
                  setActiveSubTab('ai-generator');
                }}
                className={`px-3.5 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeSubTab === 'ai-generator'
                    ? 'bg-toyota-red text-white shadow-sm'
                    : 'bg-red-50 text-toyota-red hover:bg-red-100 border border-red-200'
                }`}
              >
                <Sparkles size={14} className="shrink-0" />
                <span>Generar con IA</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                loadCatalog(true);
                loadStats(selectedYear, selectedMonth);
              }}
              disabled={loading || loadingStats}
              title="Refrescar catálogo y métricas"
              aria-label="Refrescar catálogo y métricas"
              className="p-2 text-gray-500 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer shrink-0 sm:ml-auto"
            >
              <RefreshCw size={16} className={loading || loadingStats ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* Tarjeta del Contador de Ejecuciones de Maquetación */}
      <div className="bg-gradient-to-br from-white via-red-50/20 to-white rounded-2xl border border-red-100 p-5 shadow-sm" data-testid="maquetacion-counter-card">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-toyota-red to-red-500 text-white flex items-center justify-center shadow-sm shrink-0">
              <Sparkles size={24} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-toyota-red bg-red-100/60 px-2 py-0.5 rounded-full">
                  Métricas de Producción
                </span>
                <span className="text-xs text-gray-400 font-medium">•</span>
                <span className="text-xs text-gray-500 font-medium">
                  {selectedMonth === 'all' && selectedYear === 'all'
                    ? 'Histórico total acumulado'
                    : `Filtrado por ${selectedMonth !== 'all' ? (MESES.find((m) => m.num === selectedMonth)?.nombre || `Mes ${selectedMonth}`) : 'Todos los meses'} ${selectedYear !== 'all' ? selectedYear : ''}`}
                </span>
              </div>
              <h3 className="text-base font-black text-gray-900 uppercase tracking-tight mt-0.5">
                Contador de Ejecuciones de Maquetación
              </h3>
            </div>
          </div>

          {/* Filtros de Año y Mes */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-1.5 shadow-xs">
              <Calendar size={14} className="text-gray-400 shrink-0" />
              <label htmlFor="filter-year" className="text-[10px] font-black uppercase text-gray-500">
                Año:
              </label>
              <select
                id="filter-year"
                aria-label="Filtrar por año"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="text-xs font-bold text-gray-800 bg-transparent border-none focus:outline-none cursor-pointer"
              >
                <option value="all">Todos los años</option>
                {(stats?.availableYears || [new Date().getFullYear()]).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-3 py-1.5 shadow-xs">
              <Filter size={14} className="text-gray-400 shrink-0" />
              <label htmlFor="filter-month" className="text-[10px] font-black uppercase text-gray-500">
                Mes:
              </label>
              <select
                id="filter-month"
                aria-label="Filtrar por mes"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="text-xs font-bold text-gray-800 bg-transparent border-none focus:outline-none cursor-pointer"
              >
                <option value="all">Todos los meses</option>
                {MESES.map((m) => (
                  <option key={m.num} value={m.num}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </div>

            {/* Accesos rápidos */}
            <button
              type="button"
              onClick={() => {
                setSelectedYear(new Date().getFullYear());
                setSelectedMonth(new Date().getMonth() + 1);
              }}
              className="px-2.5 py-1.5 text-[11px] font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
            >
              Este mes
            </button>

            {(selectedYear !== 'all' || selectedMonth !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className="px-2.5 py-1.5 text-[11px] font-bold text-toyota-red bg-red-50 hover:bg-red-100 rounded-xl transition cursor-pointer"
              >
                Restablecer
              </button>
            )}

            <button
              type="button"
              onClick={() => loadStats(selectedYear, selectedMonth)}
              disabled={loadingStats}
              title="Actualizar contador"
              className="p-1.5 text-gray-500 hover:text-gray-800 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl transition cursor-pointer"
            >
              <RefreshCw size={14} className={loadingStats ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Cifras destacadas del Contador */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-red-100/60">
          <div className="bg-white rounded-xl p-3 border border-red-100/80 shadow-xs">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Ejecuciones ({selectedMonth === 'all' && selectedYear === 'all' ? 'Total' : 'Filtro'})
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-black text-gray-900" data-testid="maquetacion-counter-value">
                {loadingStats ? '...' : (stats?.filteredCount ?? 0)}
              </span>
              <span className="text-xs text-gray-500 font-bold">ejecuciones</span>
            </div>
          </div>

          <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-xs">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Total Histórico
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-black text-gray-700">
                {loadingStats ? '...' : (stats?.totalExecutions ?? 0)}
              </span>
              <span className="text-xs text-gray-400 font-medium">acumuladas</span>
            </div>
          </div>

          <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-xs">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Fotos Maquetadas
            </span>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-black text-emerald-600">
                {loadingStats ? '...' : (stats?.totalPhotosCount ?? 0)}
              </span>
              <span className="text-xs text-gray-400 font-medium">fotos</span>
            </div>
          </div>

          <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-xs flex flex-col justify-between">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Detalle
            </span>
            <button
              type="button"
              onClick={() => setActiveSubTab(activeSubTab === 'history' ? 'catalog' : 'history')}
              className="mt-1 w-full py-1.5 px-2 text-xs font-bold rounded-lg transition cursor-pointer text-center bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center gap-1.5"
            >
              <History size={13} />
              <span>{activeSubTab === 'history' ? 'Ver catálogo' : 'Ver ejecuciones'}</span>
            </button>
          </div>
        </div>

        {statsError && (
          <div
            role="alert"
            className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-800 text-xs font-medium"
          >
            <AlertCircle size={15} className="shrink-0 text-red-600" />
            <span>Error cargando métricas de maquetación: {statsError}</span>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-red-800 text-xs">
          <AlertCircle size={18} className="shrink-0 text-red-600 mt-0.5" />
          <div>
            <p className="font-bold">Error</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-3 text-emerald-800 text-xs">
          <CheckCircle2 size={18} className="shrink-0 text-emerald-600 mt-0.5" />
          <div>
            <p className="font-bold">Operación completada</p>
            <p className="mt-0.5">{successMsg}</p>
          </div>
        </div>
      )}

      {/* Subtab 1: Explorador del Catálogo */}
      {activeSubTab === 'catalog' && (
        <div className="space-y-6">
          {/* Filtros de búsqueda: todos los campos con los que se clasifica un lote */}
          <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-3">
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={filtros.texto}
                onChange={(e) => cambiarFiltro('texto', e.target.value.toUpperCase())}
                placeholder="BUSCAR POR MODELO, VERSIÓN O COLOR..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold uppercase placeholder:normal-case focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
              />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {CAMPOS_LOTE.map((campo) => (
                <label key={campo} className="block">
                  <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">{ETIQUETAS_FILTRO[campo]}</span>
                  <select
                    aria-label={ETIQUETAS_FILTRO[campo]}
                    value={filtros[campo]}
                    onChange={(e) => cambiarFiltro(campo, e.target.value)}
                    className="mt-1 w-full py-2.5 px-3 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold uppercase focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                  >
                    <option value="">
                      {campo === 'marca' ? 'TODAS' : 'TODOS'} ({opcionesFiltros[campo].length})
                    </option>
                    {opcionesFiltros[campo].map((o) => (
                      <option key={o.valor} value={o.valor}>
                        {o.valor} ({o.lotes})
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase text-gray-500" data-testid="contador-lotes">
                {filteredPacks.length} de {packs.length} lotes
              </span>
              {hayFiltros(filtros) && (
                <button
                  type="button"
                  onClick={() => setFiltros(FILTROS_VACIOS)}
                  className="font-bold uppercase text-toyota-red hover:underline cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="py-20 text-center text-gray-500 bg-white rounded-2xl border border-gray-100">
              <Loader2 size={32} className="animate-spin mx-auto text-toyota-red mb-3" />
              <p className="text-xs font-bold uppercase tracking-wider">Cargando catálogo...</p>
            </div>
          ) : filteredPacks.length === 0 ? (
            <div className="py-16 text-center text-gray-400 bg-white rounded-2xl border border-dashed border-gray-200">
              <ImageIcon size={40} className="mx-auto text-gray-300 mb-2" />
              <p className="text-xs font-bold uppercase text-gray-600">No se encontraron lotes con los filtros aplicados</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPacks.map((pack) => (
                <div
                  key={pack.id}
                  onClick={() => handleInspectPack(pack, false)}
                  className="bg-white rounded-2xl border border-gray-200 overflow-hidden hover:border-toyota-red hover:shadow-md transition cursor-pointer group flex flex-col"
                >
                  <div className="relative aspect-[16/10] bg-gray-100 overflow-hidden">
                    <img
                      src={pack.samplePhotoUrl}
                      alt={pack.modelo}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                    <div className="absolute top-2 left-2 bg-black/75 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-md backdrop-blur-xs">
                      {pack.marca}
                    </div>
                    <div className="absolute top-2 right-2 bg-emerald-600 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-md shadow-xs">
                      {pack.photoCount} fotos
                    </div>
                    <div className="absolute bottom-2 left-2 bg-amber-400/90 text-gray-900 text-[8px] font-black uppercase px-2 py-0.5 rounded shadow-xs flex items-center gap-1">
                      <Star size={9} className="fill-gray-900" />
                      <span>PORTADA #01</span>
                    </div>
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-black text-xs uppercase text-gray-900 group-hover:text-toyota-red transition-colors line-clamp-1">
                        {pack.modelo}
                      </h3>
                      <p className="text-[10px] font-bold text-gray-500 uppercase mt-0.5 line-clamp-1">
                        {pack.version}
                      </p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between text-[10px]">
                      <span className="text-gray-400 font-bold uppercase">Año: {pack.anio}</span>
                      <span className="font-extrabold text-gray-700 uppercase bg-gray-100 px-1.5 py-0.5 rounded truncate max-w-[120px]">
                        {pack.color}
                      </span>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Editar lote ${pack.marca} ${pack.modelo}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleInspectPack(pack, true);
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-[10px] font-black uppercase bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition cursor-pointer"
                      >
                        <Pencil size={11} />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicar lote ${pack.marca} ${pack.modelo}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openDuplicateModal(pack);
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 text-[10px] font-black uppercase bg-red-50 hover:bg-red-100 text-toyota-red rounded-lg transition cursor-pointer"
                      >
                        <Copy size={11} />
                        <span>Duplicar</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar lote ${pack.marca} ${pack.modelo}`}
                        title="Eliminar lote completo"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPackToDelete({ pack });
                        }}
                        className="flex items-center justify-center p-1.5 text-[10px] font-black uppercase bg-gray-100 hover:bg-red-100 text-gray-500 hover:text-red-600 rounded-lg transition cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subtab 2: Subir Nuevo Lote */}
      {activeSubTab === 'upload' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm space-y-6">
          <div className="border-b border-gray-100 pb-4">
            <h3 className="text-sm font-black text-gray-900 uppercase">Nuevo Lote de Fotos Oficiales</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Introduce los datos del lote y etiqueta las fotos. La foto etiquetada como <strong>DIAGONAL DELANTERA DERECHA</strong> se situará automáticamente en el puesto #01 como portada comercial. Todos los campos de texto se formatean automáticamente a <strong>MAYÚSCULAS</strong>.
            </p>
          </div>

          <form onSubmit={handleUploadSubmit} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
              <div>
                <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
                  1. Marca <span className="text-toyota-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={uploadMarca}
                  onChange={(e) => setUploadMarca(e.target.value.toUpperCase())}
                  placeholder="EJ: TOYOTA"
                  className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
                  2. Modelo <span className="text-toyota-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={uploadModelo}
                  onChange={(e) => setUploadModelo(e.target.value.toUpperCase())}
                  placeholder="EJ: AYGO X"
                  className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
                  3. Año / Rango
                </label>
                <input
                  type="text"
                  value={uploadAnio}
                  onChange={(e) => setUploadAnio(e.target.value.toUpperCase())}
                  placeholder="EJ: 2022-2025 O TODOS"
                  className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
                  4. Versión <span className="text-toyota-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={uploadVersion}
                  onChange={(e) => setUploadVersion(e.target.value.toUpperCase())}
                  placeholder="EJ: LIKE"
                  className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
                  5. Color <span className="text-toyota-red">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={uploadColor}
                  onChange={(e) => setUploadColor(e.target.value.toUpperCase())}
                  placeholder="EJ: NEGRO AZABACHE"
                  className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
                />
              </div>
            </div>

            {/* Dropzone de Archivos */}
            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-2 block">
                Selección de Fotos de Stock ({selectedFiles.length} seleccionadas)
              </label>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-gray-300 hover:border-toyota-red bg-gray-50/70 hover:bg-red-50/20 rounded-2xl p-8 text-center cursor-pointer transition"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <UploadCloud size={40} className="mx-auto text-gray-400 mb-2" />
                <p className="text-xs font-bold uppercase text-gray-700">
                  Haz clic o arrastra las fotos de este lote aquí
                </p>
                <p className="text-[11px] text-gray-400 mt-1">
                  Formatos admitidos: JPG, PNG, WEBP. Podrás etiquetar cada foto y ordenarlas a tu gusto antes de guardar.
                </p>
              </div>
            </div>

            {/* Preview de archivos seleccionados con orden y etiquetas */}
            {selectedFiles.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold uppercase text-gray-700">
                      Previsualización y Orden del Lote ({selectedFiles.length} fotos)
                    </span>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      Usa las flechas para ordenar. La primera foto (#01) será la <strong>Diagonal Delantera Derecha (Portada)</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFiles([])}
                    className="text-[10px] font-bold text-red-600 hover:underline uppercase cursor-pointer"
                  >
                    Borrar todas
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                  {selectedFiles.map((file, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === selectedFiles.length - 1;
                    const isOdo = file.tag === 'CUENTAKILÓMETROS';
                    const isDragging = draggedUploadFileIdx === idx;
                    const isDragOver = dragOverUploadFileIdx === idx;

                    return (
                      <div
                        key={`${file.name}-${idx}`}
                        draggable
                        onDragStart={(e) => handleUploadFileDragStart(e, idx)}
                        onDragOver={(e) => handleUploadFileDragOver(e, idx)}
                        onDrop={(e) => handleUploadFileDrop(e, idx)}
                        onDragEnd={handleUploadFileDragEnd}
                        className={`relative rounded-2xl overflow-hidden border bg-white p-2 flex flex-col justify-between shadow-xs transition-all ${
                          isDragging
                            ? 'opacity-40 scale-95 border-dashed border-gray-400'
                            : isDragOver
                            ? 'ring-2 ring-toyota-red border-toyota-red scale-102'
                            : isFirst
                            ? 'border-amber-400 ring-2 ring-amber-200'
                            : isOdo
                            ? 'border-amber-200 bg-amber-50/30'
                            : 'border-gray-200'
                        }`}
                      >
                        <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-gray-100 mb-2 group">
                          <img src={file.base64} alt={file.name} className="w-full h-full object-cover" />
                          <div className="absolute top-1 left-1 bg-black/75 text-white font-mono text-[9px] font-black px-1.5 py-0.5 rounded backdrop-blur-xs flex items-center gap-1">
                            <GripVertical size={11} className="cursor-grab text-gray-300" />
                            <span>#{String(idx + 1).padStart(2, '0')}</span>
                            {isFirst && <Star size={10} className="text-amber-400 fill-amber-400" />}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSelectedFile(idx);
                            }}
                            className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-md hover:bg-red-700 transition cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>

                        {/* Controles de Orden y Portada */}
                        <div className="flex items-center justify-between gap-1 mb-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isFirst}
                              title="Mover arriba"
                              onClick={() => handleMoveUploadFile(idx, 'prev')}
                              className="p-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowLeft size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={isLast}
                              title="Mover abajo"
                              onClick={() => handleMoveUploadFile(idx, 'next')}
                              className="p-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowRight size={12} />
                            </button>
                          </div>
                          {!isFirst && (
                            <button
                              type="button"
                              onClick={() => handleSetUploadPortada(idx)}
                              className="text-[9px] font-bold text-amber-700 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded cursor-pointer"
                            >
                              ⭐ Portada
                            </button>
                          )}
                        </div>

                        {/* Selector de Etiqueta / Ángulo */}
                        <div>
                          <label className="text-[8px] font-bold uppercase text-gray-400 mb-0.5 flex items-center gap-1">
                            <Tag size={9} />
                            <span>Etiqueta</span>
                          </label>
                          <select
                            value={file.tag}
                            onChange={(e) => handleTagChange(idx, e.target.value)}
                            className="w-full text-[10px] font-bold uppercase bg-gray-50 border border-gray-200 rounded-lg p-1.5 focus:bg-white outline-none"
                          >
                            {PHOTO_TAG_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                          {isOdo && (
                            <span className="text-[8px] text-amber-600 block mt-0.5 font-semibold">
                              (Se excluirá de tasación)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Botón de envío */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
              <button
                type="submit"
                disabled={uploading || selectedFiles.length === 0}
                className="flex items-center gap-2 px-6 py-3 bg-toyota-red text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-red-700 transition shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>{uploadProgress || 'Subiendo fotos...'}</span>
                  </>
                ) : (
                  <>
                    <FileCheck size={16} />
                    <span>Guardar y Subir Lote</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Subtab 2B: Generador IA de Lotes (2K + Referencias) */}
      {activeSubTab === 'ai-generator' && canGenerateAi && (
        <StockPackAiGenerator
          packs={packs}
          initialRepaintPack={aiRepaintSourcePack}
          onPreviewPhoto={(url) => setPreviewPhotoUrl(url)}
          onPackSaved={async (savedDirPath) => {
            setSuccessMsg(`Lote generado con IA y guardado correctamente en ${savedDirPath}`);
            setAiRepaintSourcePack(null);
            await loadCatalog(true);
            setActiveSubTab('catalog');
          }}
        />
      )}

      {/* Subtab 3: Historial de Ejecuciones de Maquetación */}
      {activeSubTab === 'history' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm space-y-6" data-testid="maquetacion-history-section">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-gray-900 uppercase">
                  Historial de Ejecuciones de Maquetación
                </h3>
                <span className="px-2 py-0.5 text-[9px] font-black uppercase rounded-full bg-red-100 text-toyota-red">
                  {stats?.filteredCount ?? 0} registradas
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Mostrando ejecuciones correspondientes a:{' '}
                <strong className="text-gray-800">
                  {selectedMonth === 'all' && selectedYear === 'all'
                    ? 'Todo el histórico'
                    : `${selectedMonth !== 'all' ? (MESES.find((m) => m.num === selectedMonth)?.nombre || `Mes ${selectedMonth}`) : 'Todos los meses'} ${selectedYear !== 'all' ? selectedYear : ''}`}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className="px-3 py-1.5 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Ver todos
              </button>
            </div>
          </div>

          {loadingStats ? (
            <div className="py-12 flex flex-col items-center justify-center text-gray-400">
              <Loader2 size={32} className="animate-spin text-toyota-red mb-2" />
              <p className="text-xs font-bold uppercase tracking-wider">Cargando ejecuciones...</p>
            </div>
          ) : !stats || stats.executions.length === 0 ? (
            <div className="py-12 text-center bg-gray-50/60 rounded-2xl border border-dashed border-gray-200 p-6">
              <History size={36} className="mx-auto text-gray-300 mb-2" />
              <p className="text-sm font-bold text-gray-700">No hay ejecuciones registradas para el periodo seleccionado</p>
              <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                No se encontraron ejecuciones en {selectedMonth !== 'all' ? (MESES.find((m) => m.num === selectedMonth)?.nombre || `Mes ${selectedMonth}`) : 'este periodo'}{' '}
                {selectedYear !== 'all' ? selectedYear : ''}. Puedes cambiar el filtro de mes o año arriba para consultar otros periodos.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className="mt-4 px-4 py-2 bg-toyota-red text-white text-xs font-black uppercase tracking-wider rounded-xl hover:bg-red-700 transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <RefreshCw size={12} />
                <span>Mostrar todas las ejecuciones</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-400 bg-gray-50/50">
                    <th className="py-3 px-3">Fecha y Hora</th>
                    <th className="py-3 px-3">Matrícula</th>
                    <th className="py-3 px-3">Vehículo</th>
                    <th className="py-3 px-3">Tipo</th>
                    <th className="py-3 px-3 text-center">Fotos</th>
                    <th className="py-3 px-3">Usuario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {stats.executions.map((exec) => {
                    const d = new Date(exec.created_at);
                    const formattedDate = !isNaN(d.getTime())
                      ? `${d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
                      : exec.created_at;

                    return (
                      <tr key={exec.id} className="hover:bg-gray-50/80 transition">
                        <td className="py-3 px-3 whitespace-nowrap text-gray-500 font-medium">
                          {formattedDate}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-black text-gray-900 tracking-wider">
                          <span className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200">
                            {exec.plate || 'S/M'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-bold text-gray-800 uppercase">
                          {exec.brand_model || 'Vehículo de Exposición'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-full ${
                              exec.execution_type === 'stock_photos'
                                ? 'bg-emerald-100 text-emerald-800'
                                : exec.execution_type === 'plate_replacement'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-purple-100 text-purple-800'
                            }`}
                          >
                            {exec.execution_type === 'stock_photos'
                              ? 'Fotos de Stock'
                              : exec.execution_type === 'plate_replacement'
                              ? 'Matrícula IA'
                              : 'Maquetado IA'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-center">
                          <span className="font-black text-gray-900">{exec.photos_count || 1}</span>
                          <span className="text-gray-400 text-[10px] ml-1">fotos</span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-gray-600 font-medium">
                          <span className="flex items-center gap-1.5">
                            <User size={12} className="text-gray-400" />
                            <span>{exec.user_name || 'Personal Bafer'}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Inspector y Editor de Lote Seleccionado */}
      {selectedPack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="relative bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-gray-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-sm uppercase">
                    {selectedPack.marca} {selectedPack.modelo}
                  </h3>
                  <span className="px-2 py-0.5 text-[9px] font-black uppercase rounded-full bg-amber-400 text-gray-900">
                    PORTADA: FOTO #01
                  </span>
                </div>
                <p className="text-xs text-gray-400 uppercase mt-0.5">
                  {selectedPack.version} • {selectedPack.color} • {selectedPack.anio} ({packPhotos.length} fotos) — Arrastra o edita cada foto del set
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {orderSavedMsg && (
                  <span className="text-xs font-bold text-emerald-400 bg-emerald-950/60 px-3 py-1.5 rounded-xl border border-emerald-800 animate-fade-in">
                    {orderSavedMsg}
                  </span>
                )}
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditingPackMeta) populateEditMetaFields(selectedPack);
                        setIsEditingPackMeta((prev) => !prev);
                      }}
                      className={`px-3 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                        isEditingPackMeta
                          ? 'bg-amber-400 text-gray-900'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <Pencil size={13} />
                      <span>Editar datos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openDuplicateModal(selectedPack)}
                      className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Copy size={13} />
                      <span>Duplicar lote</span>
                    </button>
                  </>
                )}
                {canGenerateAi && (
                  <button
                    type="button"
                    onClick={() => {
                      const pack = selectedPack;
                      setSelectedPack(null);
                      setAiRepaintSourcePack(pack);
                      setActiveSubTab('ai-generator');
                    }}
                    className="px-3 py-2 bg-white/10 hover:bg-toyota-red text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Palette size={13} />
                    <span>Cambiar color (IA)</span>
                  </button>
                )}
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      aria-label="Eliminar lote actual"
                      onClick={() => setPackToDelete({ pack: selectedPack })}
                      className="px-3 py-2 bg-white/10 hover:bg-red-600 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Trash2 size={13} />
                      <span>Eliminar lote</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePackOrder}
                      disabled={isSavingOrder || packPhotos.length === 0}
                      className="px-4 py-2 bg-toyota-red hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isSavingOrder ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Guardando...</span>
                        </>
                      ) : (
                        <>
                          <GripVertical size={14} />
                          <span>Guardar Orden</span>
                        </>
                      )}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label="Cerrar inspector"
                  onClick={() => {
                    setSelectedPack(null);
                    setError(null);
                    setOrderSavedMsg(null);
                    setIsEditingPackMeta(false);
                  }}
                  className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                data-testid="inspector-error-banner"
                className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-2xl flex items-start justify-between gap-3 text-red-800 text-xs shrink-0"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={16} className="shrink-0 text-red-600 mt-0.5" />
                  <div>
                    <p className="font-bold">Error</p>
                    <p className="mt-0.5">{error}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar error del inspector"
                  onClick={() => setError(null)}
                  className="p-1 rounded-lg text-red-500 hover:bg-red-100 transition cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Formulario inline para editar Marca, Modelo, Año, Versión y Color del lote */}
            {isEditingPackMeta && (
              <form
                onSubmit={handleSavePackMetadata}
                aria-label="Editar datos del lote"
                className="px-6 py-4 bg-amber-50/70 border-b border-amber-200 space-y-3 shrink-0"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-gray-900 flex items-center gap-1.5">
                    <Pencil size={13} className="text-toyota-red" />
                    <span>Editar datos del lote</span>
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Si cambias marca, modelo, año, versión o color, las fotos del lote se moverán automáticamente al nuevo grupo.
                  </span>
                </div>

                {editMetaError && (
                  <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold">
                    {editMetaError}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Marca</label>
                    <input
                      type="text"
                      aria-label="Editar Marca"
                      required
                      value={editMarca}
                      onChange={(e) => setEditMarca(e.target.value.toUpperCase())}
                      className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl px-2.5 py-2 outline-none focus:border-toyota-red"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Modelo</label>
                    <input
                      type="text"
                      aria-label="Editar Modelo"
                      required
                      value={editModelo}
                      onChange={(e) => setEditModelo(e.target.value.toUpperCase())}
                      className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl px-2.5 py-2 outline-none focus:border-toyota-red"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Año</label>
                    <input
                      type="text"
                      aria-label="Editar Año"
                      value={editAnio}
                      onChange={(e) => setEditAnio(e.target.value.toUpperCase())}
                      placeholder="TODOS"
                      className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl px-2.5 py-2 outline-none focus:border-toyota-red"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Versión</label>
                    <input
                      type="text"
                      aria-label="Editar Versión"
                      required
                      value={editVersion}
                      onChange={(e) => setEditVersion(e.target.value.toUpperCase())}
                      className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl px-2.5 py-2 outline-none focus:border-toyota-red"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Color</label>
                    <input
                      type="text"
                      aria-label="Editar Color"
                      required
                      value={editColor}
                      onChange={(e) => setEditColor(e.target.value.toUpperCase())}
                      className="w-full text-xs font-bold uppercase bg-white border border-gray-300 rounded-xl px-2.5 py-2 outline-none focus:border-toyota-red"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingPackMeta(false)}
                    disabled={savingPackMeta}
                    className="px-3 py-1.5 text-xs font-bold uppercase text-gray-600 hover:bg-gray-200 rounded-xl transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingPackMeta}
                    className="px-4 py-1.5 bg-toyota-red hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {savingPackMeta ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    <span>Guardar datos del lote</span>
                  </button>
                </div>
              </form>
            )}

            <div className="p-6 overflow-y-auto flex-1">
              <input
                ref={replacePhotoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                data-testid="input-sustituir-foto"
                onChange={handleReplacePackPhotoFile}
              />

              {loadingPackPhotos ? (
                <div className="py-20 text-center text-gray-500">
                  <Loader2 size={32} className="animate-spin mx-auto text-toyota-red mb-3" />
                  <p className="text-xs font-bold uppercase tracking-wider">Cargando fotos del lote...</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {packPhotos.map((photo, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === packPhotos.length - 1;
                    const isDragging = draggedPackPhotoIdx === idx;
                    const isDragOver = dragOverPackPhotoIdx === idx;
                    const isEditingThis = editingPhotoFileName === photo.fileName;
                    const imgSrc = photoVersion > 0
                      ? `${photo.url}${photo.url.includes('?') ? '&' : '?'}v=${photoVersion}`
                      : photo.url;

                    return (
                      <div
                        key={photo.path}
                        draggable
                        onDragStart={(e) => handlePackPhotoDragStart(e, idx)}
                        onDragOver={(e) => handlePackPhotoDragOver(e, idx)}
                        onDrop={(e) => handlePackPhotoDrop(e, idx)}
                        onDragEnd={handlePackPhotoDragEnd}
                        className={`group rounded-2xl overflow-hidden border bg-white p-2 flex flex-col justify-between transition-all ${
                          isDragging
                            ? 'opacity-40 scale-95 border-dashed border-gray-500'
                            : isDragOver
                            ? 'ring-2 ring-toyota-red border-toyota-red scale-102'
                            : isFirst
                            ? 'border-amber-400 ring-2 ring-amber-200'
                            : 'border-gray-200 hover:border-toyota-red'
                        }`}
                      >
                        <div
                          onClick={() => setPreviewPhotoUrl(imgSrc)}
                          className="relative aspect-video rounded-xl overflow-hidden bg-gray-100 cursor-pointer mb-2"
                        >
                          <img
                            src={imgSrc}
                            alt={photo.fileName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute top-1 left-1 bg-black/75 text-white font-mono text-[9px] font-black px-1.5 py-0.5 rounded flex items-center gap-1 z-10">
                            <GripVertical size={11} className="cursor-grab text-gray-300" />
                            <span>#{String(idx + 1).padStart(2, '0')}</span>
                            {isFirst && <Star size={9} className="text-amber-400 fill-amber-400" />}
                          </div>

                          {/* Controles rápidos para reordenar o eliminar */}
                          <div className="absolute top-1 right-1 z-20 flex items-center gap-0.5">
                            {!isFirst && (
                              <button
                                type="button"
                                title="Mover foto a la izquierda"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMovePackPhoto(idx, 'prev');
                                }}
                                className="p-1 rounded bg-black/75 text-white hover:bg-black transition cursor-pointer"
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
                                  handleMovePackPhoto(idx, 'next');
                                }}
                                className="p-1 rounded bg-black/75 text-white hover:bg-black transition cursor-pointer"
                              >
                                <ArrowRight size={10} />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Eliminar foto del lote"
                              aria-label={`Eliminar foto ${photo.fileName}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPhotoToDelete({ photo });
                              }}
                              className="p-1 rounded bg-red-600/90 text-white hover:bg-red-700 transition cursor-pointer"
                            >
                              <Trash2 size={10} />
                            </button>
                          </div>

                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white pointer-events-none">
                            <Eye size={16} />
                          </div>

                          {isEditingThis && (
                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-30">
                              <Loader2 size={20} className="animate-spin text-white" />
                            </div>
                          )}
                        </div>

                        {/* Controles de edición por foto dentro del set */}
                        <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                          <select
                            aria-label={`Etiqueta foto ${photo.fileName}`}
                            value={photo.tag || 'OTRA'}
                            disabled={isEditingThis}
                            onChange={(e) => handleChangePackPhotoTag(photo.fileName, e.target.value)}
                            className="w-full text-[10px] font-bold uppercase bg-gray-50 border border-gray-200 rounded-lg p-1.5 focus:bg-white focus:border-toyota-red outline-none disabled:opacity-50"
                          >
                            {!PHOTO_TAG_OPTIONS.includes(photo.tag || '') && photo.tag && (
                              <option value={photo.tag}>{photo.tag}</option>
                            )}
                            {PHOTO_TAG_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              aria-label={`Sustituir foto ${photo.fileName}`}
                              title="Sustituir imagen de esta foto"
                              disabled={isEditingThis}
                              onClick={() => handleTriggerReplacePhoto(photo.fileName)}
                              className="flex-1 flex items-center justify-center gap-1 px-2 py-1 text-[10px] font-bold uppercase bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition cursor-pointer disabled:opacity-50"
                            >
                              <Camera size={11} />
                              <span>Sustituir</span>
                            </button>
                            {!isFirst && (
                              <button
                                type="button"
                                title="Marcar como portada (#01)"
                                onClick={() => handleSetPackPortada(idx)}
                                className="px-2 py-1 text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg transition cursor-pointer"
                              >
                                ⭐ Portada
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-gray-500 font-medium">
                {orderSavedMsg || 'Tip: Puedes arrastrar las fotos, cambiar su etiqueta, sustituir una imagen o duplicar el lote.'}
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={addPhotosInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  data-testid="input-anadir-fotos"
                  onChange={handleAddPhotosToPack}
                />
                <button
                  type="button"
                  onClick={() => addPhotosInputRef.current?.click()}
                  disabled={addingPhotos || loadingPackPhotos}
                  className="px-4 py-2 bg-white border border-gray-300 hover:border-toyota-red hover:text-toyota-red text-gray-700 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {addingPhotos ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Subiendo...</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus size={14} />
                      <span>Añadir fotos</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSavePackOrder}
                  disabled={isSavingOrder || packPhotos.length === 0}
                  className="px-4 py-2 bg-toyota-red hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSavingOrder ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <GripVertical size={14} />
                      <span>Guardar Orden Permanente</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPack(null);
                    setOrderSavedMsg(null);
                    setIsEditingPackMeta(false);
                  }}
                  className="px-4 py-2 text-xs font-bold uppercase text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>

            {/* Confirmar la eliminación de una foto del lote */}
            {photoToDelete && (
              <div
                role="dialog"
                aria-label="Confirmar eliminación de foto"
                className="absolute inset-0 z-30 bg-black/50 flex items-center justify-center p-4"
              >
                <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={photoToDelete.photo.url}
                      alt={photoToDelete.photo.fileName}
                      className="w-24 h-16 object-cover rounded-lg border border-gray-200 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h4 className="font-black text-sm uppercase text-gray-900">¿Eliminar esta foto del lote?</h4>
                      <p className="text-xs text-gray-500 truncate">{photoToDelete.photo.fileName}</p>
                    </div>
                  </div>
                  {photoToDelete.usedBy ? (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3" data-testid="aviso-foto-en-uso">
                      La usan <b>{photoToDelete.count ?? photoToDelete.usedBy.length} coche(s)</b> tal cual
                      {photoToDelete.usedBy.length > 0 && <> ({photoToDelete.usedBy.map((c) => c.plate || c.id).join(', ')})</>}.
                      Si la eliminas, dejarán de verse en su ficha y en los feeds.
                    </p>
                  ) : (
                    <p className="text-xs text-gray-500">
                      Se borra del lote. Si algún coche la usa tal cual, te lo avisaremos antes de borrarla.
                    </p>
                  )}
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPhotoToDelete(null)}
                      disabled={deletingPhoto}
                      className="px-4 py-2 text-xs font-bold uppercase text-gray-700 hover:bg-gray-100 rounded-xl transition cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeletePhoto(Boolean(photoToDelete.usedBy))}
                      disabled={deletingPhoto}
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {deletingPhoto ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      <span>{photoToDelete.usedBy ? 'Eliminar igualmente' : 'Eliminar'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Duplicar Lote de Fotos de Stock */}
      {packToDuplicate && (
        <div
          role="dialog"
          aria-label="Duplicar lote de fotos"
          className="fixed inset-0 z-55 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <form
            onSubmit={handleDuplicatePackSubmit}
            className="bg-white rounded-3xl shadow-2xl border border-gray-100 w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 bg-gray-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Copy size={18} className="text-toyota-red" />
                <h3 className="font-black text-sm uppercase">Duplicar Lote de Fotos</h3>
              </div>
              <button
                type="button"
                onClick={() => setPackToDuplicate(null)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-600">
                Origen:{' '}
                <strong className="text-gray-900 uppercase">
                  {packToDuplicate.marca} {packToDuplicate.modelo} • {packToDuplicate.anio} • {packToDuplicate.version} • {packToDuplicate.color}
                </strong>
                <p className="text-[11px] text-gray-500 mt-1">
                  Se copiarán todas sus fotos y su orden. Al crearlo se abrirá directamente para que puedas sustituir por ejemplo el interior o añadir/quitar fotos.
                </p>
              </div>

              {dupError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-700">
                  {dupError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Marca *</label>
                  <input
                    type="text"
                    aria-label="Duplicar Marca"
                    required
                    value={dupMarca}
                    onChange={(e) => setDupMarca(e.target.value.toUpperCase())}
                    className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:bg-white focus:border-toyota-red outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Modelo *</label>
                  <input
                    type="text"
                    aria-label="Duplicar Modelo"
                    required
                    value={dupModelo}
                    onChange={(e) => setDupModelo(e.target.value.toUpperCase())}
                    className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:bg-white focus:border-toyota-red outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Año</label>
                  <input
                    type="text"
                    aria-label="Duplicar Año"
                    value={dupAnio}
                    onChange={(e) => setDupAnio(e.target.value.toUpperCase())}
                    className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:bg-white focus:border-toyota-red outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Versión *</label>
                  <input
                    type="text"
                    aria-label="Duplicar Versión"
                    required
                    value={dupVersion}
                    onChange={(e) => setDupVersion(e.target.value.toUpperCase())}
                    className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:bg-white focus:border-toyota-red outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase text-gray-600 block mb-1">Color *</label>
                  <input
                    type="text"
                    aria-label="Duplicar Color"
                    required
                    value={dupColor}
                    onChange={(e) => setDupColor(e.target.value.toUpperCase())}
                    className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 focus:bg-white focus:border-toyota-red outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPackToDuplicate(null)}
                disabled={duplicatingPack}
                className="px-4 py-2 text-xs font-bold uppercase text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={duplicatingPack}
                className="px-4 py-2 bg-toyota-red hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {duplicatingPack ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
                <span>Crear Lote Duplicado</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmar eliminación de un lote completo */}
      {packToDelete && (
        <div
          role="dialog"
          aria-label="Confirmar eliminación de lote"
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="min-w-0">
                <h4 className="font-black text-sm uppercase text-gray-900">¿Eliminar este lote completo?</h4>
                <p className="text-xs font-bold uppercase text-gray-600 mt-0.5">
                  {packToDelete.pack.marca} {packToDelete.pack.modelo} • {packToDelete.pack.anio} • {packToDelete.pack.version} • {packToDelete.pack.color}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Se borrarán sus {packToDelete.pack.photoCount} foto(s) y su configuración de orden y etiquetas.
                </p>
              </div>
            </div>

            {packToDelete.usedBy ? (
              <p
                className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3"
                data-testid="aviso-lote-en-uso"
              >
                Hay <b>{packToDelete.count ?? packToDelete.usedBy.length} coche(s)</b> usando fotos de este lote
                {packToDelete.usedBy.length > 0 && <> ({packToDelete.usedBy.map((c) => c.plate || c.id).join(', ')})</>}.
                Si eliminas el lote completo, dejarán de tener las imágenes asociadas.
              </p>
            ) : (
              <p className="text-xs text-gray-500">
                Esta acción eliminará todas las fotos del lote. Si algún vehículo las está usando, te avisaremos antes de borrarlo.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPackToDelete(null)}
                disabled={deletingPack}
                className="px-4 py-2 text-xs font-bold uppercase text-gray-700 hover:bg-gray-100 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDeletePack(Boolean(packToDelete.usedBy))}
                disabled={deletingPack}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {deletingPack ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>{packToDelete.usedBy ? 'Eliminar igualmente' : 'Eliminar lote'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal visor de foto individual */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-60 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div className="relative max-w-4xl max-h-[85vh] w-full flex items-center justify-center">
            <img
              src={previewPhotoUrl}
              alt="Vista previa"
              className="max-h-[85vh] max-w-full object-contain rounded-2xl shadow-2xl"
              referrerPolicy="no-referrer"
            />
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute top-3 right-3 p-2 bg-black/60 hover:bg-black/90 text-white rounded-full transition"
            >
              <X size={20} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
