import React, { useState, useEffect, useMemo } from 'react';
import { BarChart3, TrendingUp, ShoppingBag, Filter, Search, Download, LayoutList, Check, Settings2, X, Plus, Share2, Users, Globe, Lock, FolderHeart } from 'lucide-react';
import { DEFAULT_OWNER_EMAIL, DEFAULT_LOCAL_ADMIN_EMAIL } from '../config/appConfig';
import { Appraisal } from '../types';
import { ReportIndicatorsList, defaultIndicators } from './ReportIndicators';
import { ReportIndicator } from '../types';
import MultiSelectFilter from './MultiSelectFilter';
import {
  DEFAULT_FIELDS,
  ReportFieldSetting,
  mergeFieldsConfig,
  LEGACY_FIELD_MAP,
  camposTasacion,
  camposCompraStock,
  camposRenting,
  seccionFichaTasacion,
  seccionFichaCompraStock,
  seccionFichaRenting,
  UI_CONTROL_ONLY_KEYS,
  buildDynamicFieldsFromRecords,
  perteneceAEntidad,
  esCampoProductoAdicional,
  nombreProductoDeEtiqueta,
  type ConcreteReportEntity,
} from './ReportCustomizer';
import { rentingOfferToReportRecord } from '../lib/entityModel';
import { stripUndefinedForFirestore } from '../lib/reportEntityFields';
import type { OfertaRentingGuardada } from '../lib/rentingOfertas';
import { isFieldVisible } from './PrintAppraisal';
import { 
  createUniqueNormalizedOptions, 
  includesNormalized, 
  matchesPlate, 
  valueMatchesSelected, 
  multiValueMatchesSelected,
  getVehicleConcesionarios,
  esCocheAyvens,
  getEffectiveConcesionario,
  concesionarioEnMayusculas
} from '../utils/vehicleFilters';
import { getDerivedVersion } from '../utils/versionUtils';
import { calculateWarrantyMonths } from '../services/warrantyService';
import { getCatalogItems, CatalogItem } from '../services/catalogService';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { collection, getDocs, orderBy, query, addDoc, serverTimestamp, doc, deleteDoc, getDoc, updateDoc } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { calcularDiasVencimiento } from '../utils/vencimiento';
import { getReportNumericValue, parseReportNumber, redondearEuros, REPORT_EURO_KEYS, REPORT_COUNT_KEYS } from '../utils/reportNumbers';
import { precioFinanciadoDe, precioCosteFinalDe, esCochePropioComprado, margenDe, ivaDe } from '../lib/precios';
import { esVendido } from '../utils/reportNumbers';
import { isTasacionRecord, isCompraRecord, isStockRecord, isRentingRecord } from '../lib/vehicleTabs';
import { formatoMiles } from '../lib/formato';
import { esCampoFecha, fechaDeCampo, fechaEnRango } from './reports/reportDates';
import { puedeVerDatosFinancieros, CAMPOS_FINANCIEROS } from '../lib/permissions';
import {
  AMBITOS,
  entidadDeAmbito,
  ambitoDeEntidad,
  ambitoDeInformeGuardado,
  filtrarNoVendidosPorAmbitoAntiguo,
  SIN_VALOR,
  OPCION_SIN_VALOR,
  coincideSeleccion,
  DEFAULT_FILTER_STATE,
  DESPLEGABLES_INFORME,
  type Ambito,
} from './reports/reportConfig';
import {
  exportReportRowsToExcel,
  formatReportFieldValue,
  getReportFieldNumericValue,
  isReportFieldHidden,
} from './reports/reportValueFormatter';

export { SIN_VALOR, coincideSeleccion };

const NOMBRE_ENTIDAD: Record<ConcreteReportEntity, string> = {
  tasacion: 'Tasaciones',
  compra_stock: 'Vehículos',
  renting: 'Renting',
};

export default function ReportsModule({ 
  appraisals: registrosBase, 
  rentingOffers = [],
  usersMap = {}, 
  usersRolesMap = {},
  onSelectAppraisal,
  hasReportPermission = true,
  currentUser = null
}: { 
  appraisals: Appraisal[], 
  rentingOffers?: OfertaRentingGuardada[],
  usersMap?: Record<string, string>, 
  usersRolesMap?: Record<string, string>,
  onSelectAppraisal?: (appraisal: Appraisal, context?: string) => void,
  hasReportPermission?: boolean,
  currentUser?: { id?: string; role?: string; email?: string; ver_datos_financieros?: boolean } | null
}) {
  const currentUserId = currentUser?.id || auth.currentUser?.uid || '';
  const currentUserEmail = currentUser?.email || auth.currentUser?.email || '';
  const isAdmin = currentUser?.role === 'admin' || 
                  (Boolean(currentUserId) && usersRolesMap[currentUserId] === 'admin') ||
                  currentUserEmail === DEFAULT_LOCAL_ADMIN_EMAIL || 
                  currentUserEmail === DEFAULT_OWNER_EMAIL;
  const effectiveHasReportPermission = hasReportPermission || isAdmin;

  const rentingReportRows = useMemo(
    () => (rentingOffers || []).map((o) => rentingOfferToReportRecord(o) as unknown as Appraisal),
    [rentingOffers]
  );

  // Combina `appraisals` + `vehicles` con las ofertas reales de `renting_ofertas`
  // (evitando duplicados si aún existen registros legacy de renting en `registrosBase`).
  const todosLosRegistros = useMemo(() => {
    if (rentingReportRows.length === 0) return registrosBase;
    const sinRentingLegacy = registrosBase.filter((r) => !isRentingRecord(r));
    return [...sinRentingLegacy, ...rentingReportRows];
  }, [registrosBase, rentingReportRows]);

  const [filter, setFilter] = useState(DEFAULT_FILTER_STATE);
  // Un informe es de una sola entidad: sus registros y sus campos son solo de esa entidad
  const ambito = AMBITOS.find(x => x.id === filter.ambito) || AMBITOS[0];
  const entidadInforme: ConcreteReportEntity = entidadDeAmbito(ambito.id);
  const registrosAmbito = useMemo(
    () => todosLosRegistros.filter(ambito.incluye),
    [todosLosRegistros, ambito]
  );
  const appraisals = useMemo(
    () => (filter.incluirAyvens || filter.ambito === 'renting') ? registrosAmbito : registrosAmbito.filter(a => !esCocheAyvens(a)),
    [registrosAmbito, filter.incluirAyvens, filter.ambito]
  );
  const [sharingSearchTerm, setSharingSearchTerm] = useState('');

  const [delegaciones, setDelegaciones] = useState<{ id: string; name: string }[]>([]);
  const [usersDelegationMap, setUsersDelegationMap] = useState<Record<string, string>>({});
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'desc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'desc') {
      direction = 'asc';
    } else if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      setSortConfig(null);
      return;
    }
    setSortConfig({ key, direction });
  };
  const itemsPerPage = 10;

  const [excludeCarType, setExcludeCarType] = useState(false);
  const [excludeStatus, setExcludeStatus] = useState(false);
  const [excludeDelegacion, setExcludeDelegacion] = useState(false);
  const [excludeVendedor, setExcludeVendedor] = useState(false);
  const [excludeTasador, setExcludeTasador] = useState(false);
  const [excludeIva, setExcludeIva] = useState(false);
  const [excludeTested, setExcludeTested] = useState(false);
  const [excludeVehicleCondition, setExcludeVehicleCondition] = useState(false);
  const [excludeFuel, setExcludeFuel] = useState(false);
  const [excludeTransmission, setExcludeTransmission] = useState(false);
  const [excludeBrand, setExcludeBrand] = useState(false);
  const [excludeModel, setExcludeModel] = useState(false);
  const [excludeRegion, setExcludeRegion] = useState(false);
  const [excludeStore, setExcludeStore] = useState(false);
  
  const [reportFieldsConfigCompleto, setReportFieldsConfig] = useState<ReportFieldSetting[]>(DEFAULT_FIELDS);
  // Sin acceso a datos financieros esas columnas y filtros no existen, tampoco en informes compartidos
  const verFinanciero = !currentUser || puedeVerDatosFinancieros(currentUser);
  const reportFieldsConfig = useMemo(
    () => reportFieldsConfigCompleto.filter(f =>
      (verFinanciero || !CAMPOS_FINANCIEROS.includes(f.key)) && perteneceAEntidad(f, entidadInforme)
    ),
    [reportFieldsConfigCompleto, verFinanciero, entidadInforme]
  );
  const [customFilters, setCustomFilters] = useState<Record<string, any>>({});

  const [presets, setPresets] = useState<any[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetIsPublic, setNewPresetIsPublic] = useState(false);
  const [sharedWithUsers, setSharedWithUsers] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [presetToDelete, setPresetToDelete] = useState<string | null>(null);
  const [indicators, setIndicators] = useState<ReportIndicator[]>(defaultIndicators);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configSearchTerm, setConfigSearchTerm] = useState('');
  const selectedEntityFilter = entidadInforme;
  const [productosCatalogo, setProductosCatalogo] = useState<string[]>([]);

  // Cambiar de ámbito dentro de la misma entidad (Compras <-> Stock) conserva el informe; cambiar de
  // entidad empieza uno nuevo: no se arrastran columnas ni filtros de otra entidad.
  const [cambioEntidadPendiente, setCambioEntidadPendiente] = useState<Ambito | null>(null);
  const [avisoEntidad, setAvisoEntidad] = useState<string | null>(null);
  // Columnas y filtros que el usuario ha elegido en este informe (sin contar búsqueda y fechas)
  const camposElegidos = reportFieldsConfig.filter(f => !UI_CONTROL_ONLY_KEYS.has(f.key) && (f.visible || f.filterable));

  const cambiarAmbito = (nuevo: Ambito) => {
    if (entidadDeAmbito(nuevo) === entidadInforme) {
      setFilter({ ...filter, ambito: nuevo });
      return;
    }
    // Un informe no puede tener campos de dos entidades: antes de quitar los elegidos, se pregunta
    if (camposElegidos.length > 0) {
      setCambioEntidadPendiente(nuevo);
      return;
    }
    aplicarCambioEntidad(nuevo);
  };

  const aplicarCambioEntidad = (nuevo: Ambito) => {
    setCambioEntidadPendiente(null);
    setAvisoEntidad(null);
    setFilter({
      ...DEFAULT_FILTER_STATE,
      ambito: nuevo,
      startDate: filter.startDate,
      endDate: filter.endDate,
      search: filter.search,
      incluirAyvens: filter.incluirAyvens,
    });
    setCustomFilters({});
    // La otra entidad empieza sin columnas ni filtros: cada entidad es un informe distinto
    setReportFieldsConfig(prev => prev.map(f =>
      UI_CONTROL_ONLY_KEYS.has(f.key) ? f : { ...f, visible: false, filterable: false }
    ));
  };
  const [reglasVencimiento, setReglasVencimiento] = useState<CatalogItem[]>([]);

  // Sharing and Presets Management State
  const [presetToShare, setPresetToShare] = useState<any | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareModalIsPublic, setShareModalIsPublic] = useState(false);
  const [shareModalUsers, setShareModalUsers] = useState<string[]>([]);
  const [shareModalSearch, setShareModalSearch] = useState('');
  const [isSavingShare, setIsSavingShare] = useState(false);
  const [showManagePresetsModal, setShowManagePresetsModal] = useState(false);
  const [registeredUsers, setRegisteredUsers] = useState<Array<{ id: string; name: string; email?: string; role?: string; delegacion?: string }>>([]);

  useEffect(() => {
    getCatalogItems('reglas_vencimiento').then(setReglasVencimiento).catch(console.error);
    getCatalogItems('productos_adicionales_venta')
      .then(items => setProductosCatalogo(items.map(i => i.name).filter(Boolean)))
      .catch(console.error);
  }, []);

  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const handleDragStart = (e: React.DragEvent, key: string) => {
    setDraggedColumn(key);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, key: string) => {
    e.preventDefault(); // Necessary to allow dropping
    e.dataTransfer.dropEffect = 'move';
    if (key !== dragOverColumn) {
       setDragOverColumn(key);
    }
  };

  const handleDragLeave = () => {
     setDragOverColumn(null);
  }

  const handleDrop = (e: React.DragEvent, targetKey: string) => {
    e.preventDefault();
    setDragOverColumn(null);
    if (!draggedColumn || draggedColumn === targetKey) return;

    setReportFieldsConfig(prev => {
      const newConfig = [...prev];
      const draggedIdx = newConfig.findIndex(f => f.key === draggedColumn);
      const targetIdx = newConfig.findIndex(f => f.key === targetKey);

      if (draggedIdx !== -1 && targetIdx !== -1) {
        const [draggedItem] = newConfig.splice(draggedIdx, 1);
        newConfig.splice(targetIdx, 0, draggedItem);
      }
      return newConfig;
    });
    setDraggedColumn(null);
  };

  // Descubre dinámicamente qué campos pertenecen a cada colección real (`appraisals`, `vehicles`, `renting_ofertas`)
  const dynamicFieldsConfig = useMemo(
    () => buildDynamicFieldsFromRecords(todosLosRegistros, productosCatalogo),
    [todosLosRegistros, productosCatalogo]
  );

  // Keep reportFieldsConfig in sync with dynamic fields & live entity ownership without clobbering order or visibility
  useEffect(() => {
    setReportFieldsConfig(prev => {
      const dynamicByKey = new Map<string, ReportFieldSetting>(dynamicFieldsConfig.map(df => [df.key, df]));
      let changed = false;

      const updatedPrev = prev.map(existing => {
        const dyn = dynamicByKey.get(existing.key);
        if (!dyn) return existing;
        const prevEnts = (existing.entities || []).join(',');
        const nextEnts = (dyn.entities || []).join(',');
        const nextEntity = existing.section === 'extra' ? dyn.entity : existing.entity ?? dyn.entity;
        // Los productos adicionales toman el nombre del catálogo cuando llega (p. ej. «Care» en vez de «CARE»)
        const nextLabel = esCampoProductoAdicional(existing.key) ? dyn.label : existing.label;
        if (prevEnts !== nextEnts || existing.entity !== nextEntity || existing.label !== nextLabel) {
          changed = true;
          const updatedField: ReportFieldSetting = {
            ...existing,
            label: nextLabel,
          };
          if (nextEntity !== undefined) {
            updatedField.entity = nextEntity;
          } else {
            delete updatedField.entity;
          }
          if (Array.isArray(dyn.entities) && dyn.entities.length > 0) {
            updatedField.entities = dyn.entities;
          } else {
            delete updatedField.entities;
          }
          return updatedField;
        }
        return existing;
      });

      const existingKeys = new Set(updatedPrev.map(p => p.key));
      const newFieldsToAdd: ReportFieldSetting[] = [];
      dynamicFieldsConfig.forEach(df => {
        if (!existingKeys.has(df.key)) {
          newFieldsToAdd.push(df);
          existingKeys.add(df.key);
          changed = true;
        }
      });

      if (!changed) {
        return prev;
      }
      return [...updatedPrev, ...newFieldsToAdd];
    });
  }, [dynamicFieldsConfig]);

  const fetchPresets = async () => {
    try {
      const q = query(collection(db, 'report_presets'), orderBy('created_at', 'desc'));
      const snap = await getDocs(q);
      const uid = currentUserId;
      
      const fetchedPresets = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })).filter((p: any) => 
        isAdmin || 
        p.isPublic || 
        p.userId === uid || 
        (p.sharedWith && p.sharedWith.includes(uid))
      );
      
      setPresets(fetchedPresets);
    } catch (err) {
      console.error("Error fetching presets:", err);
    }
  };

  const handleSavePreset = async () => {
    if (!newPresetName.trim()) {
      alert('Por favor, introduce un nombre para el filtro.');
      return;
    }
    setIsSaving(true);
    try {
      const currentUser = auth.currentUser;
      const userId = currentUser?.uid || 'anon';
      const createdBy = currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Usuario';

      const excludeFilters = {
        carType: excludeCarType,
        status: excludeStatus,
        delegacion: excludeDelegacion,
        vendedor: excludeVendedor,
        tasador: excludeTasador,
        iva: excludeIva,
        tested: excludeTested,
        vehicleCondition: excludeVehicleCondition,
        fuel: excludeFuel,
        transmission: excludeTransmission,
        brand: excludeBrand,
        model: excludeModel,
        region: excludeRegion,
        store: excludeStore,
      };

      const presetData = stripUndefinedForFirestore({
        name: newPresetName.trim(),
        filters: filter,
        excludeFilters: excludeFilters,
        customFilters: customFilters,
        visibleColumns: reportFieldsConfig.filter(f => f.visible).map(f => f.key),
        activeFilters: reportFieldsConfig.filter(f => f.filterable).map(f => f.key),
        fieldsConfig: reportFieldsConfig,
        indicators: indicators,
        isPublic: newPresetIsPublic,
        sharedWith: sharedWithUsers,
        userId: userId,
        createdBy: createdBy,
        created_at: serverTimestamp()
      });

      let createdPresetId = '';
      try {
        const docRef = await addDoc(collection(db, 'report_presets'), presetData);
        if (docRef && docRef.id) {
          createdPresetId = docRef.id;
        }
      } catch (writeErr) {
        handleFirestoreError(writeErr, OperationType.WRITE, 'report_presets');
      }

      setNewPresetName('');
      setNewPresetIsPublic(false);
      setSharedWithUsers([]);
      setIsSaveModalOpen(false);
      await fetchPresets();
      if (createdPresetId) {
        setSelectedPresetId(createdPresetId);
      }
    } catch (err) {
      console.error('Error saving preset:', err);
      alert('Error al guardar el informe.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateCurrentPreset = async () => {
    if (!selectedPresetId) return;
    setIsSaving(true);
    try {
      const excludeFilters = {
        carType: excludeCarType,
        status: excludeStatus,
        delegacion: excludeDelegacion,
        vendedor: excludeVendedor,
        tasador: excludeTasador,
        iva: excludeIva,
        tested: excludeTested,
        vehicleCondition: excludeVehicleCondition,
        fuel: excludeFuel,
        transmission: excludeTransmission,
        brand: excludeBrand,
        model: excludeModel,
        region: excludeRegion,
        store: excludeStore,
      };

      const updatedData = stripUndefinedForFirestore({
        filters: filter,
        excludeFilters: excludeFilters,
        customFilters: customFilters,
        visibleColumns: reportFieldsConfig.filter(f => f.visible).map(f => f.key),
        activeFilters: reportFieldsConfig.filter(f => f.filterable).map(f => f.key),
        fieldsConfig: reportFieldsConfig,
        indicators: indicators,
        sharedWith: sharedWithUsers,
        updated_at: serverTimestamp()
      });

      await updateDoc(doc(db, 'report_presets', selectedPresetId), updatedData);
      setPresets(prev => prev.map(p => p.id === selectedPresetId ? { ...p, ...updatedData } : p));
      alert('Informe actualizado correctamente.');
    } catch (err) {
      console.error('Error updating preset:', err);
      alert('Error al actualizar el informe.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateIndicators = async (newIndicators: ReportIndicator[]) => {
    setIndicators(newIndicators);
    if (selectedPresetId) {
      try {
        await updateDoc(doc(db, 'report_presets', selectedPresetId), stripUndefinedForFirestore({
          indicators: newIndicators,
          updated_at: serverTimestamp()
        }));
        setPresets(prev => prev.map(p => p.id === selectedPresetId ? { ...p, indicators: newIndicators } : p));
      } catch (err) {
        console.error("Error updating preset indicators:", err);
      }
    }
  };

  const handleLoadPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (!presetId) {
      handleClearPreset();
      return;
    }
    const preset = presets.find(p => p.id === presetId);
    if (preset) {
      const clavesPreset: string[] = [...new Set<string>([
        ...(preset.visibleColumns || []),
        ...(preset.activeFilters || []),
        ...((preset.fieldsConfig || []) as any[]).filter((f: any) => f?.visible || f?.filterable).map((f: any) => f.key),
      ].map((k: string) => LEGACY_FIELD_MAP[k] || k))];
      const ambitoPreset = ambitoDeInformeGuardado(preset.filters?.ambito, clavesPreset);
      const entidadPreset = entidadDeAmbito(ambitoPreset);
      setFilter({
        ...DEFAULT_FILTER_STATE,
        ...(preset.filters || {}),
        ambito: ambitoPreset,
      });
      setCambioEntidadPendiente(null);
      const deOtraEntidad = clavesPreset.filter(k => !UI_CONTROL_ONLY_KEYS.has(k) && !perteneceAEntidad({ key: k }, entidadPreset));
      const nombresQuitados = deOtraEntidad.map(k => reportFieldsConfigCompleto.find(f => f.key === k)?.label || k).join(', ');
      setAvisoEntidad(deOtraEntidad.length > 0
        ? `Este informe es de ${NOMBRE_ENTIDAD[entidadPreset]} y tenía ${deOtraEntidad.length === 1 ? '1 campo' : deOtraEntidad.length + ' campos'} de otra entidad que se ${deOtraEntidad.length === 1 ? 'ha' : 'han'} quitado (${nombresQuitados}). Un informe no puede mezclar campos de distintas entidades: guárdalo para que quede así.`
        : null);

      if (preset.customFilters) {
        setCustomFilters({
          ...preset.customFilters
        });
      } else {
        setCustomFilters({});
      }

      if (preset.indicators && Array.isArray(preset.indicators) && preset.indicators.length > 0) {
        setIndicators(preset.indicators);
      } else {
        setIndicators(defaultIndicators);
      }

      if (preset.fieldsConfig && Array.isArray(preset.fieldsConfig) && preset.fieldsConfig.length > 0) {
        setReportFieldsConfig(mergeFieldsConfig(preset.fieldsConfig, dynamicFieldsConfig));
      } else if (preset.visibleColumns) {
        const checkKeyInList = (k: string, list: string[]) => {
          if (list.includes(k)) return true;
          for (const [legacy, canonical] of Object.entries(LEGACY_FIELD_MAP)) {
            if (canonical === k && list.includes(legacy)) return true;
            if (legacy === k && list.includes(canonical)) return true;
          }
          return false;
        };

        setReportFieldsConfig(prev => {
          const newConfig = [...prev];
          
          // Reorder based on preset.visibleColumns
          newConfig.sort((a, b) => {
            const idxA = preset.visibleColumns!.findIndex(vk => vk === a.key || LEGACY_FIELD_MAP[vk] === a.key);
            const idxB = preset.visibleColumns!.findIndex(vk => vk === b.key || LEGACY_FIELD_MAP[vk] === b.key);
            
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
            if (idxA !== -1) return -1;
            if (idxB !== -1) return 1;
            return 0;
          });
          
          return newConfig.map(f => ({
            ...f,
            visible: checkKeyInList(f.key, preset.visibleColumns!),
            filterable: preset.activeFilters ? checkKeyInList(f.key, preset.activeFilters) : f.filterable
          }));
        });
      }

      // Quedan marcados solo los campos de la entidad del informe
      const soloNoVendidos = filtrarNoVendidosPorAmbitoAntiguo(preset.filters?.ambito);
      setReportFieldsConfig(prev => prev.map(f =>
        soloNoVendidos && f.key === 'vendido' ? { ...f, filterable: true }
          : UI_CONTROL_ONLY_KEYS.has(f.key) || perteneceAEntidad(f, entidadPreset) ? f : { ...f, visible: false, filterable: false }
      ));
      if (soloNoVendidos) {
        setCustomFilters(prev => ({ ...prev, vendido: ['No'] }));
      }

      setSharedWithUsers(preset.sharedWith || []);

      // Restore exclusion filters (support preset.excludeFilters, preset.filters.excludeFilters, or individual legacy keys)
      const ef = preset.excludeFilters || preset.filters?.excludeFilters || {};
      setExcludeCarType(Boolean(ef.carType ?? preset.filters?.excludeCarType ?? false));
      setExcludeStatus(Boolean(ef.status ?? preset.filters?.excludeStatus ?? false));
      setExcludeDelegacion(Boolean(ef.delegacion ?? preset.filters?.excludeDelegacion ?? false));
      setExcludeVendedor(Boolean(ef.vendedor ?? preset.filters?.excludeVendedor ?? false));
      setExcludeTasador(Boolean(ef.tasador ?? preset.filters?.excludeTasador ?? false));
      setExcludeIva(Boolean(ef.iva ?? preset.filters?.excludeIva ?? false));
      setExcludeTested(Boolean(ef.tested ?? preset.filters?.excludeTested ?? false));
      setExcludeVehicleCondition(Boolean(ef.vehicleCondition ?? preset.filters?.excludeVehicleCondition ?? false));
      setExcludeFuel(Boolean(ef.fuel ?? preset.filters?.excludeFuel ?? false));
      setExcludeTransmission(Boolean(ef.transmission ?? preset.filters?.excludeTransmission ?? false));
      setExcludeBrand(Boolean(ef.brand ?? preset.filters?.excludeBrand ?? false));
      setExcludeModel(Boolean(ef.model ?? preset.filters?.excludeModel ?? false));
      setExcludeRegion(Boolean(ef.region ?? preset.filters?.excludeRegion ?? false));
      setExcludeStore(Boolean(ef.store ?? preset.filters?.excludeStore ?? false));
    }
  };

  const handleClearPreset = () => {
    setSelectedPresetId('');
    setFilter({ ...DEFAULT_FILTER_STATE });
    setAvisoEntidad(null);
    setCambioEntidadPendiente(null);
    setCustomFilters({});
    setIndicators(defaultIndicators);
    setReportFieldsConfig(prev => prev.map(f => ({ ...f, visible: false, filterable: false })));
    setExcludeCarType(false);
    setExcludeStatus(false);
    setExcludeDelegacion(false);
    setExcludeVendedor(false);
    setExcludeTasador(false);
    setExcludeIva(false);
    setExcludeTested(false);
    setExcludeVehicleCondition(false);
    setExcludeFuel(false);
    setExcludeTransmission(false);
    setExcludeBrand(false);
    setExcludeModel(false);
    setExcludeRegion(false);
    setExcludeStore(false);
  };

  const executeDeletePreset = async () => {
    if (!presetToDelete) return;
    try {
      try {
        const docRef = doc(db, 'report_presets', presetToDelete);
        await deleteDoc(docRef);
      } catch (deleteErr) {
        handleFirestoreError(deleteErr, OperationType.DELETE, `report_presets/${presetToDelete}`);
      }
      
      setSelectedPresetId('');
      handleClearPreset();
      setPresetToDelete(null);
      await fetchPresets();
    } catch (err) {
      console.error('Error deleting preset:', err);
      alert('No tienes permisos para eliminar este informe.');
      setPresetToDelete(null);
    }
  };

  const isFieldFilterable = (key: string): boolean => {
    const canonicalKey = LEGACY_FIELD_MAP[key] || key;
    const possibleKeys = [key, canonicalKey];
    Object.entries(LEGACY_FIELD_MAP).forEach(([legacyKey, mapped]) => {
      if (mapped === canonicalKey && !possibleKeys.includes(legacyKey)) {
        possibleKeys.push(legacyKey);
      }
    });
    const f = reportFieldsConfig.find(field => possibleKeys.includes(field.key)) || 
              DEFAULT_FIELDS.find(field => possibleKeys.includes(field.key));
    return f ? Boolean(f.filterable) : false;
  };
  
  useEffect(() => {
    setCurrentPage(1);
  }, [filter, customFilters]);

  useEffect(() => {
    const fetchDelegationAndUsers = async () => {
      try {
        // Fetch delegations
        const qD = query(collection(db, 'delegaciones'), orderBy('name'));
        const snapD = await getDocs(qD);
        setDelegaciones(snapD.docs.map(d => ({ id: d.id, ...d.data() } as any)));
        
        // Fetch users delegation mapping & full profiles
        const qU = query(collection(db, 'users'));
        const snapU = await getDocs(qU);
        const map: Record<string, string> = {};
        const fullUsers: Array<{ id: string; name: string; email?: string; role?: string; delegacion?: string }> = [];
        snapU.docs.forEach(doc => {
          const data = doc.data();
          map[doc.id] = data.delegacion || '';
          fullUsers.push({
            id: doc.id,
            name: data.username || data.name || data.displayName || data.email?.split('@')[0] || doc.id,
            email: data.email || '',
            role: data.role || '',
            delegacion: data.delegacion || ''
          });
        });
        setUsersDelegationMap(map);
        if (fullUsers.length > 0) {
          setRegisteredUsers(fullUsers);
        }
      } catch (err) {
        console.error("Error fetching delegation/users data in reports:", err);
      }
    };
    fetchDelegationAndUsers();
    fetchPresets();
  }, []);

  const availableSharingUsers = useMemo(() => {
    const list: Array<{ id: string; name: string; email?: string; role?: string; delegacion?: string }> = [];
    const seen = new Set<string>();

    // Include registered users from Firestore
    registeredUsers.forEach(u => {
      // Ignore report preset docs if mocked generically in tests
      if (!u.id || (u as any).fieldsConfig || (u as any).activeFilters) return;
      if (u.role === 'invitado') return;
      seen.add(u.id);
      list.push(u);
    });

    // Merge in users from usersMap & usersRolesMap
    Object.entries(usersMap).forEach(([uid, name]) => {
      if (usersRolesMap[uid] === 'invitado') return;
      if (!seen.has(uid)) {
        seen.add(uid);
        list.push({
          id: uid,
          name,
          email: '',
          role: usersRolesMap[uid] || '',
          delegacion: usersDelegationMap[uid] || ''
        });
      }
    });

    return list;
  }, [registeredUsers, usersMap, usersRolesMap, usersDelegationMap]);

  const filteredSharingUsers = useMemo(() => {
    if (!shareModalSearch.trim()) return availableSharingUsers;
    const term = shareModalSearch.toLowerCase();
    return availableSharingUsers.filter(u => 
      u.name.toLowerCase().includes(term) ||
      (u.email && u.email.toLowerCase().includes(term)) ||
      (u.role && u.role.toLowerCase().includes(term)) ||
      (u.delegacion && u.delegacion.toLowerCase().includes(term))
    );
  }, [availableSharingUsers, shareModalSearch]);

  const handleOpenShareModal = (preset: any) => {
    setPresetToShare(preset);
    setShareModalIsPublic(Boolean(preset.isPublic));
    setShareModalUsers(Array.isArray(preset.sharedWith) ? [...preset.sharedWith] : []);
    setShareModalSearch('');
    setIsShareModalOpen(true);
  };

  const handleSaveShare = async () => {
    if (!presetToShare) return;
    setIsSavingShare(true);
    try {
      const docRef = doc(db, 'report_presets', presetToShare.id);
      const updatePayload = stripUndefinedForFirestore({
        isPublic: shareModalIsPublic,
        sharedWith: shareModalUsers,
        updated_at: serverTimestamp()
      });
      
      try {
        await updateDoc(docRef, updatePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `report_presets/${presetToShare.id}`);
      }

      // Update in local presets state
      setPresets(prev => prev.map(p => p.id === presetToShare.id ? { ...p, ...updatePayload } : p));
      
      // If currently loaded preset is the one being shared, sync sharedWithUsers state
      if (selectedPresetId === presetToShare.id) {
        setSharedWithUsers(shareModalUsers);
      }

      setIsShareModalOpen(false);
      setPresetToShare(null);
    } catch (err) {
      console.error("Error saving share configuration:", err);
      alert("Error al compartir el informe.");
    } finally {
      setIsSavingShare(false);
    }
  };

  const vendedorOptions = useMemo(() => {
    const rawIds = Array.from(new Set(appraisals.map(a => a.userId || a.user_id).filter(Boolean)));
    return rawIds.map(id => {
      const fallbackName = appraisals.find(a => (a.userId === id || a.user_id === id) && a.user_name)?.user_name || appraisals.find(a => (a.userId === id || a.user_id === id))?.username;
      return { value: id, label: usersMap[id || ''] || fallbackName || id };
    }).sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [appraisals, usersMap]);

  const appraiserOptions = useMemo(() => {
    const rawIds = Array.from(new Set(appraisals.map(a => a.appraiser_id).filter(Boolean)));
    return rawIds.map(id => {
      const fallbackName = appraisals.find(a => a.appraiser_id === id && a.appraiser_name)?.appraiser_name;
      return { value: id, label: usersMap[id || ''] || fallbackName || id };
    }).sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [appraisals, usersMap]);

  const statusOptions = useMemo(() => {
    const raw = appraisals.map(a => a.status).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals]);

  const fuelOptions = useMemo(() => {
    const raw = appraisals.map(a => a.fuel).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals]);

  const transmissionOptions = useMemo(() => {
    const raw = appraisals.map(a => a.transmission).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals]);

  const brandOptions = useMemo(() => {
    const raw = appraisals.map(a => getFieldValue('brand', a)).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals, reportFieldsConfig]);

  const modelOptions = useMemo(() => {
    const raw = appraisals.map(a => getFieldValue('model', a)).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals, reportFieldsConfig]);

  const regionOptions = useMemo(() => {
    const raw = appraisals.map(a => getFieldValue('region', a)).filter(Boolean);
    return createUniqueNormalizedOptions(raw);
  }, [appraisals, reportFieldsConfig]);

  const storeOptions = useMemo(() => {
    const raw = appraisals.flatMap(a => getVehicleConcesionarios(a)).filter(Boolean);
    const hayVacios = appraisals.some(a => getVehicleConcesionarios(a).length === 0);
    return [...createUniqueNormalizedOptions(raw, concesionarioEnMayusculas), ...(hayVacios ? [OPCION_SIN_VALOR] : [])];
  }, [appraisals, reportFieldsConfig]);

  const delegacionOptions = useMemo(() => {
    const raw: string[] = [];
    appraisals.forEach(a => {
      const del = a.delegacion || a.location || usersDelegationMap[a.user_id || a.userId || ''] || usersDelegationMap[a.appraiser_id || ''];
      if (del) raw.push(del);
    });
    return createUniqueNormalizedOptions(raw);
  }, [appraisals, usersDelegationMap]);

  const carTypeOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (appraisals.some(a => a.car_type === 'TASACION' || a.from_tasacion || a.origin_tab === 'tasaciones' || (a.tipo_tasacion && a.tipo_tasacion !== 'Compra') || (!a.car_type && a.car_type !== 'COMPRA' && a.car_type !== 'ALD' && a.car_type !== 'RENTING' && a.source !== 'renting_gmail'))) {
      opts.push({ value: 'TASACION', label: 'Tasaciones' });
    }
    if (appraisals.some(a => (a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought || a.status === 'comprado') && a.car_type !== 'ALD' && a.car_type !== 'RENTING')) {
      opts.push({ value: 'COMPRA', label: 'Compras' });
    }
    if (appraisals.some(a => a.car_type === 'ALD' || a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought || a.status === 'comprado')) {
      opts.push({ value: 'ALD', label: 'Stock' });
    }
    if (appraisals.some(a => a.car_type === 'RENTING' || a.source === 'renting_gmail')) {
      opts.push({ value: 'RENTING', label: 'Renting' });
    }
    return opts;
  }, [appraisals]);

  const hasIvaOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (appraisals.some(a => a.has_iva === true)) {
      opts.push({ value: 'SÍ', label: 'SÍ (Régimen G.)' });
    }
    if (appraisals.some(a => a.has_iva === false || a.has_iva === undefined || a.has_iva === null)) {
      opts.push({ value: 'NO', label: 'NO (Particular)' });
    }
    return opts;
  }, [appraisals]);

  const testedOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (appraisals.some(a => a.tested === true)) {
      opts.push({ value: 'SÍ', label: 'Realizada' });
    }
    if (appraisals.some(a => a.tested === false || a.tested === undefined || a.tested === null)) {
      opts.push({ value: 'NO', label: 'No Realizada' });
    }
    return opts;
  }, [appraisals]);

  const vehicleConditionOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (appraisals.some(a => a.vehicle_condition === 'Vehiculo Nuevo')) {
      opts.push({ value: 'Vehiculo Nuevo', label: 'Vehículo Nuevo' });
    }
    if (appraisals.some(a => a.vehicle_condition === 'Vehiculo Ocasion' || (!a.vehicle_condition && a.vehicle_condition !== 'Vehiculo Nuevo'))) {
      opts.push({ value: 'Vehiculo Ocasion', label: 'Vehículo Ocasión' });
    }
    return opts;
  }, [appraisals]);

  const dotacionOptions = useMemo(() => {
    const allDotacion = [
      { value: 'keys', label: 'Duplicado de Llaves' },
      { value: 'manuals', label: 'Manuales' },
      { value: 'maintenance_book', label: 'Libro de Mantenimiento' },
      { value: 'insurance_comprehensive', label: 'Seguro a todo riesgo' },
      { value: 'insurance_third_party', label: 'Seguro a Terceros' },
      { value: 'itv_valid', label: 'ITV en Vigor' }
    ];
    return allDotacion.filter(opt => appraisals.some(a => (a.dotacion as any)?.[opt.value]));
  }, [appraisals]);

  const checklistMechanicalOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    const hasOk = appraisals.some(a => {
      const obj = a.checklist?.mechanical;
      return obj ? !Object.values(obj).some(v => v === true) : true;
    });
    const hasDanos = appraisals.some(a => {
      const obj = a.checklist?.mechanical;
      return obj ? Object.values(obj).some(v => v === true) : false;
    });
    if (hasOk) opts.push({ value: 'OK', label: 'Todo Correcto (OK)' });
    if (hasDanos) opts.push({ value: 'CON_DANOS', label: 'Con Daños / Averías' });
    return opts;
  }, [appraisals]);

  const checklistBodyworkOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    const hasOk = appraisals.some(a => {
      const obj = a.checklist?.bodywork;
      return obj ? !Object.values(obj).some(v => v === true) : true;
    });
    const hasDanos = appraisals.some(a => {
      const obj = a.checklist?.bodywork;
      return obj ? Object.values(obj).some(v => v === true) : false;
    });
    if (hasOk) opts.push({ value: 'OK', label: 'Todo Correcto (OK)' });
    if (hasDanos) opts.push({ value: 'CON_DANOS', label: 'Con Daños / Averías' });
    return opts;
  }, [appraisals]);

  const customDropdownOptions = useMemo(() => {
    const optionsMap: Record<string, {value: string, label: string}[]> = {};
    DESPLEGABLES_INFORME.forEach(key => {
      const valores = appraisals.map(a => getFieldValue(key, a));
      const raw = valores.filter(Boolean);
      optionsMap[key] = [...createUniqueNormalizedOptions(raw), ...(raw.length < valores.length ? [OPCION_SIN_VALOR] : [])];
    });
    // Productos adicionales: se filtra por cada producto de la venta (Care, Gastos...), no por la lista entera
    const productos = reportFieldsConfig.filter(f => esCampoProductoAdicional(f.key)).map(f => nombreProductoDeEtiqueta(f.label));
    optionsMap['additional_products'] = [...productos.map(p => ({ value: p, label: p })), OPCION_SIN_VALOR];
    reportFieldsConfig.filter(f => esCampoProductoAdicional(f.key)).forEach(f => {
      optionsMap[f.key] = [{ value: 'Sí', label: 'Sí' }, { value: 'No', label: 'No' }];
    });
    return optionsMap;
  }, [appraisals, usersDelegationMap, usersMap, reportFieldsConfig]);

  const filteredData = appraisals.filter(a => {
    const matchesSearch = !filter.search || 
      includesNormalized(a.brand_model, filter.search) || 
      matchesPlate(a.plate, filter.search);
    if (!matchesSearch) return false;
    
    const date = a.created_at ? new Date(a.created_at) : new Date();
    const matchesStart = filter.startDate ? date >= new Date(filter.startDate) : true;
    const matchesEnd = filter.endDate ? date <= new Date(filter.endDate) : true;
    if (!matchesStart || !matchesEnd) return false;
    
    let matchesStatus = true;
    if (filter.statuses && filter.statuses.length > 0) {
      const isStatusMatch = valueMatchesSelected(a.status, filter.statuses);
      matchesStatus = excludeStatus ? !isStatusMatch : isStatusMatch;
      if (!matchesStatus) return false;
    }

    let matchesAppraiser = true;
    if (filter.appraiserIds && filter.appraiserIds.length > 0) {
      const isAppraiserMatch = filter.appraiserIds.includes(a.appraiser_id || '');
      matchesAppraiser = excludeTasador ? !isAppraiserMatch : isAppraiserMatch;
      if (!matchesAppraiser) return false;
    }

    let matchesVendedor = true;
    if (filter.vendedorIds && filter.vendedorIds.length > 0) {
      const isVendedorMatch = filter.vendedorIds.includes(a.userId || a.user_id || '');
      matchesVendedor = excludeVendedor ? !isVendedorMatch : isVendedorMatch;
      if (!matchesVendedor) return false;
    }

    const matchesClient = filter.client ? includesNormalized(a.client_name, filter.client) : true;
    if (!matchesClient) return false;

    const matchesVin = filter.vin ? includesNormalized(a.vin, filter.vin) : true;
    if (!matchesVin) return false;
    
    const price = campoOculto('final_offer', a) ? 0 : (a.valuation_data?.finalOffer || 0);
    const matchesMinPrice = filter.minPrice ? price >= Number(filter.minPrice) : true;
    const matchesMaxPrice = filter.maxPrice ? price <= Number(filter.maxPrice) : true;
    if (!matchesMinPrice || !matchesMaxPrice) return false;

    // Filter by car_type
    let matchesCarType = true;
    if (filter.carTypes && filter.carTypes.length > 0) {
      const isCarTypeMatch = filter.carTypes.some(typeKey => {
        if (typeKey === 'RENTING') return a.car_type === 'RENTING' || a.source === 'renting_gmail';
        if (typeKey === 'COMPRA') return (a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought === true || a.status === 'comprado') && a.car_type !== 'ALD' && a.car_type !== 'RENTING' && a.source !== 'renting_gmail';
        if (typeKey === 'ALD') return (a.car_type === 'ALD' || a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought === true || a.status === 'comprado') && a.status !== 'vendido' && a.source !== 'renting_gmail' && a.car_type !== 'RENTING';
        if (typeKey === 'TASACION') {
          return (a.car_type === 'TASACION' || a.from_tasacion === true || a.origin_tab === 'tasaciones' || (a.tipo_tasacion && a.tipo_tasacion !== 'Compra') || (!a.car_type && a.car_type !== 'COMPRA')) && a.car_type !== 'ALD' && a.car_type !== 'RENTING' && a.source !== 'renting_gmail';
        }
        return false;
      });
      matchesCarType = excludeCarType ? !isCarTypeMatch : isCarTypeMatch;
      if (!matchesCarType) return false;
    }

    // Filter by delegation
    let matchesDelegacion = true;
    if (filter.delegaciones && filter.delegaciones.length > 0) {
      const isDelegacionMatch = valueMatchesSelected(a.delegacion, filter.delegaciones) ||
                               valueMatchesSelected(a.location, filter.delegaciones) ||
                               valueMatchesSelected(usersDelegationMap[a.user_id || a.userId || ''], filter.delegaciones) ||
                               valueMatchesSelected(usersDelegationMap[a.appraiser_id || ''], filter.delegaciones);
      matchesDelegacion = excludeDelegacion ? !isDelegacionMatch : isDelegacionMatch;
      if (!matchesDelegacion) return false;
    }

    const matchesVerifiedBy = filter.verifiedBy
      ? includesNormalized(a.verified_by, filter.verifiedBy)
      : true;
    if (!matchesVerifiedBy) return false;

    let matchesIva = true;
    if (isFieldFilterable('has_iva') && filter.hasIva && filter.hasIva.length > 0) {
      const isIvaMatch = filter.hasIva.some(val => {
        if (val === 'SÍ') return a.has_iva === true;
        if (val === 'NO') return a.has_iva === false || a.has_iva === undefined || a.has_iva === null;
        return false;
      });
      matchesIva = excludeIva ? !isIvaMatch : isIvaMatch;
      if (!matchesIva) return false;
    }

    let matchesTested = true;
    if (isFieldFilterable('tested') && filter.tested && filter.tested.length > 0) {
      const isTestedMatch = filter.tested.some(val => {
        if (val === 'SÍ') return a.tested === true;
        if (val === 'NO') return a.tested === false || a.tested === undefined || a.tested === null;
        return false;
      });
      matchesTested = excludeTested ? !isTestedMatch : isTestedMatch;
      if (!matchesTested) return false;
    }

    let matchesVehicleCondition = true;
    if (isFieldFilterable('vehicle_condition') && filter.vehicleConditions && filter.vehicleConditions.length > 0) {
      const isMatch = valueMatchesSelected(a.vehicle_condition, filter.vehicleConditions);
      matchesVehicleCondition = excludeVehicleCondition ? !isMatch : isMatch;
      if (!matchesVehicleCondition) return false;
    }

    let matchesFuel = true;
    if (isFieldFilterable('fuel') && filter.fuels && filter.fuels.length > 0) {
      const isMatch = valueMatchesSelected(a.fuel, filter.fuels);
      matchesFuel = excludeFuel ? !isMatch : isMatch;
      if (!matchesFuel) return false;
    }

    let matchesTransmission = true;
    if (isFieldFilterable('transmission') && filter.transmissions && filter.transmissions.length > 0) {
      const isMatch = valueMatchesSelected(a.transmission, filter.transmissions);
      matchesTransmission = excludeTransmission ? !isMatch : isMatch;
      if (!matchesTransmission) return false;
    }

    const matchesInterestedIn = isFieldFilterable('interested_in') && filter.interestedIn
      ? includesNormalized(a.interested_in, filter.interestedIn)
      : true;
    if (!matchesInterestedIn) return false;

    const matchesClientDni = isFieldFilterable('client_dni') && filter.clientDni
      ? includesNormalized(a.client_dni, filter.clientDni)
      : true;
    if (!matchesClientDni) return false;

    let matchesBrand = true;
    if (isFieldFilterable('brand') && filter.brands && filter.brands.length > 0) {
      const isMatch = valueMatchesSelected(getFieldValue('brand', a), filter.brands);
      matchesBrand = excludeBrand ? !isMatch : isMatch;
      if (!matchesBrand) return false;
    }

    let matchesModel = true;
    if (isFieldFilterable('model') && filter.models && filter.models.length > 0) {
      const isMatch = valueMatchesSelected(getFieldValue('model', a), filter.models);
      matchesModel = excludeModel ? !isMatch : isMatch;
      if (!matchesModel) return false;
    }

    let matchesRegion = true;
    if (isFieldFilterable('region') && filter.regions && filter.regions.length > 0) {
      const isMatch = valueMatchesSelected(getFieldValue('region', a), filter.regions);
      matchesRegion = excludeRegion ? !isMatch : isMatch;
      if (!matchesRegion) return false;
    }

    let matchesStore = true;
    if (isFieldFilterable('store') && filter.stores && filter.stores.length > 0) {
      const isMatch = coincideSeleccion(getVehicleConcesionarios(a), filter.stores);
      matchesStore = excludeStore ? !isMatch : isMatch;
      if (!matchesStore) return false;
    }

    // Dynamic filtering for other user-selected fields
    let matchesCustom = true;
    reportFieldsConfig.forEach(f => {
      if (!f.filterable) return;
      const key = f.key;
      // Skip the ones already statically handled above
      if ([
        'filter_search', 'filter_date_range',
        'filter_car_type', 'car_type',
        'filter_status', 'status',
        'delegacion',
        'filter_vendedor', 'entry_user_name',
        'filter_tasador', 'appraiser_user_name',
        'filter_verified_by', 'verified_by',
        'client_name', 'client_dni', 'interested_in',
        'brand', 'model', 'vin', 'region', 'store', 'has_iva',
        'vehicle_condition', 'fuel', 'transmission', 'tested', 'final_offer'
      ].includes(key)) {
        return;
      }

      // 1. Numeric / Range fields
      if ([
        'km', 'gears', 'cv', 'engine_cc', 'doors', 'seats', 'reconditioning', 'other_expenses',
        'margen', 'dias_stock', 'dias_vencimiento', 'pvp_contado', 'pvp_financiado', 'precio_coste_final',
        'precio_compra_entrada', 'precio_contado_minimo', 'precio_financiado_minimo',
        'descuento_financiacion', 'gastos_cuotas', 'reacond', 'imp_vales', 'peritacion_danos', 'impuesto_matriculacion', 'franquicias', 'valor_tasacion',
        'iva', 'sale_price', 'cantidad_financiada', 'tarifa_aplicada', 'meses_financiacion'
      ].includes(key)) {
        const valStr = getFieldValue(key, a);
        // Valor numerico real (con signo): un vencido es negativo y "1.234 €" vale 1234
        const realVal = valorNumerico(key, a);
        const numericVal = realVal !== undefined ? (realVal ?? NaN) : parseFloat(valStr.replace(/[^\d.-]/g, ''));
        const hasNumericVal = !isNaN(numericVal);
        
        const minVal = customFilters[`${key}_min`];
        const maxVal = customFilters[`${key}_max`];
        
        if (minVal && minVal.trim() !== '' && (!hasNumericVal || numericVal < parseFloat(minVal))) {
          matchesCustom = false;
        }
        if (maxVal && maxVal.trim() !== '' && (!hasNumericVal || numericVal > parseFloat(maxVal))) {
          matchesCustom = false;
        }
      }
      // 2. Date fields
      else if (esCampoFecha(key)) {
        // Rango «Desde / Hasta» (los dos días incluidos)
        if (!fechaEnRango(fechaDeCampo(key, a as any), customFilters[`${key}_start`], customFilters[`${key}_end`])) {
          matchesCustom = false;
        }
      }
      // 3. Dotacion
      else if (key === 'dotacion') {
        const selectedDotacion = customFilters['dotacion'] || [];
        if (selectedDotacion.length > 0) {
          const isExclude = !!customFilters['dotacion_exclude'];
          const hasSelected = selectedDotacion.some((itemKey: string) => a.dotacion?.[itemKey as keyof typeof a.dotacion]);
          if (isExclude ? hasSelected : !hasSelected) {
            matchesCustom = false;
          }
        }
      }
      // 4. Checklists
      else if (['checklist_mechanical', 'checklist_bodywork'].includes(key)) {
        const selectedState = customFilters[key] || [];
        if (selectedState.length > 0) {
          const isExclude = !!customFilters[`${key}_exclude`];
          const checklistObj = key === 'checklist_mechanical' ? a.checklist?.mechanical : a.checklist?.bodywork;
          const hasIssues = checklistObj ? Object.values(checklistObj).some(v => v === true) : false;
          
          const valToCheck = hasIssues ? 'CON_DANOS' : 'OK';
          const isMatch = selectedState.includes(valToCheck);
          if (isExclude ? isMatch : !isMatch) {
            matchesCustom = false;
          }
        }
      }
      // 5. Standard Text / Dropdown fields
      else {
        const filterVal = customFilters[key];
        if (Array.isArray(filterVal) && filterVal.length > 0) {
          const isExclude = !!customFilters[`${key}_exclude`];
          const valores = key === 'additional_products'
            ? (Array.isArray(a.additional_products) ? a.additional_products.map(String) : [])
            : [getFieldValue(key, a)];
          const isMatch = coincideSeleccion(valores, filterVal);
          if (isExclude ? isMatch : !isMatch) {
            matchesCustom = false;
          }
        } else if (typeof filterVal === 'string' && filterVal.trim() !== '') {
          const fieldVal = getFieldValue(key, a);
          if (!includesNormalized(fieldVal, filterVal)) {
            matchesCustom = false;
          }
        }
      }
    });

    return matchesSearch && matchesStart && matchesEnd && matchesStatus && 
           matchesAppraiser && matchesVendedor && matchesClient && matchesVin && matchesMinPrice && matchesMaxPrice && matchesCarType && matchesDelegacion && matchesVerifiedBy &&
           matchesIva && matchesTested && matchesVehicleCondition && matchesFuel && matchesTransmission && matchesInterestedIn && matchesClientDni &&
           matchesBrand && matchesModel && matchesRegion && matchesStore && matchesCustom;
  });

  const boughtCars = filteredData.filter(a => a.bought || a.status === 'comprado' || a.status === 'vendido');
  const offeredCars = filteredData.filter(a => a.status === 'tasado' || a.status === 'comprado' || a.status === 'vendido' || a.bought);

  
  function getReportFormatCtx() {
    return {
      verFinanciero,
      usersMap,
      usersDelegationMap,
      reglasVencimiento,
    };
  }

  function campoOculto(key: string, a: Appraisal): boolean {
    return isReportFieldHidden(key, a, verFinanciero);
  }

  function valorNumerico(key: string, a: Appraisal) {
    return getReportFieldNumericValue(key, a, getReportFormatCtx());
  }

  function getFieldValue(key: string, a: Appraisal): string {
    return formatReportFieldValue(key, a, getReportFormatCtx());
  }
  const sortedData = useMemo(() => {
    let sortableData = [...filteredData];
    if (sortConfig) {
      sortableData.sort((a, b) => {
        // Date sorting
        if (sortConfig.key === 'created_at' || sortConfig.key.includes('fecha_') || sortConfig.key === 'reg_date') {
          const rawA = (a as any)[sortConfig.key] || (a.car_features as any)?.[sortConfig.key];
          const rawB = (b as any)[sortConfig.key] || (b.car_features as any)?.[sortConfig.key];
          const timeA = rawA ? new Date(rawA).getTime() : 0;
          const timeB = rawB ? new Date(rawB).getTime() : 0;
          if (timeA !== timeB) {
            return sortConfig.direction === 'asc' ? timeA - timeB : timeB - timeA;
          }
        }

        // Campos numericos (importes y contadores): se ordena por el valor real, con signo
        // (un "Vencido (317d)" vale -317) y los coches sin valor siempre al final.
        const numRealA = valorNumerico(sortConfig.key, a);
        if (numRealA !== undefined) {
          const numRealB = valorNumerico(sortConfig.key, b) ?? null;
          if (numRealA === null && numRealB === null) return 0;
          if (numRealA === null) return 1;
          if (numRealB === null) return -1;
          if (numRealA !== numRealB) return sortConfig.direction === 'asc' ? numRealA - numRealB : numRealB - numRealA;
          return 0;
        }

        const rawValA = getFieldValue(sortConfig.key, a);
        const rawValB = getFieldValue(sortConfig.key, b);

        // Numeric sorting check
        const cleanA = rawValA.replace(/[^\d.-]/g, '');
        const cleanB = rawValB.replace(/[^\d.-]/g, '');
        const numA = parseFloat(cleanA);
        const numB = parseFloat(cleanB);
        if (!isNaN(numA) && !isNaN(numB) && cleanA !== '' && cleanB !== '') {
          return sortConfig.direction === 'asc' ? numA - numB : numB - numA;
        }

        // String natural sort
        const comp = rawValA.localeCompare(rawValB, 'es', { numeric: true, sensitivity: 'base' });
        return sortConfig.direction === 'asc' ? comp : -comp;
      });
    }
    return sortableData;
  }, [filteredData, sortConfig, reglasVencimiento]);

  const exportToExcel = () => {
    exportReportRowsToExcel(sortedData, reportFieldsConfig, getReportFormatCtx());
  };

  if (!effectiveHasReportPermission && !selectedPresetId) {
    return (
      <div className="space-y-6">
        <div className="card p-8 flex flex-col items-center justify-center text-center space-y-4 max-w-lg mx-auto">
          <div className="p-3.5 bg-red-50 text-toyota-red rounded-full">
            <BarChart3 size={28} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800 mb-1">Informes Compartidos</h3>
            <p className="text-xs text-gray-500 max-w-sm">
              Selecciona uno de los informes que se han compartido contigo desde el desplegable a continuación para visualizar sus datos.
            </p>
          </div>
          
          <select
            value={selectedPresetId}
            onChange={(e) => handleLoadPreset(e.target.value)}
            className="input-field py-1.5 px-3 text-xs font-semibold w-[260px] border-gray-300 focus:border-toyota-red focus:ring-toyota-red"
            data-testid="preset-select"
          >
            <option value="">-- Seleccionar Informe --</option>
            {presets.map(p => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ReportIndicatorsList 
        indicators={verFinanciero ? indicators : indicators.filter(i => !CAMPOS_FINANCIEROS.includes(i.field))} 
        data={filteredData} 
        allData={appraisals}
        onUpdate={lista => handleUpdateIndicators(verFinanciero ? lista : [...lista, ...indicators.filter(i => CAMPOS_FINANCIEROS.includes(i.field))])} 
        getFieldValue={getFieldValue} 
        availableFields={dynamicFieldsConfig}
        allowEdit={effectiveHasReportPermission}
      />
      
      {/* Filters */}
      <div className="card space-y-4">
        {/* Presets Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-gray-400" />
            <span className="text-xs font-bold text-gray-700">Gestión de Informes</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            
            {/* Configurar Informe Button */}
            {effectiveHasReportPermission && (
              <div>
                <button
                  onClick={() => setShowConfigModal(true)}
                  className="px-3 py-1 bg-white border border-gray-200 text-gray-700 text-xs font-bold rounded-lg hover:bg-gray-50 transition-all shadow-sm flex items-center gap-1 active:scale-95 cursor-pointer"
                >
                  <Settings2 size={14} />
                  Configurar Informe
                </button>
              </div>
            )}

            {/* Presets select dropdown */}
            <select
              value={selectedPresetId}
              onChange={(e) => handleLoadPreset(e.target.value)}
              className="input-field py-1 px-2 text-xs font-medium w-[220px]"
              data-testid="preset-select"
            >
              <option value="">-- Cargar Informe --</option>
              {presets.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} {effectiveHasReportPermission && `${p.isPublic ? '(Público)' : '(Privado)'} ${p.createdBy ? `por ${p.createdBy}` : ''}`}
                </option>
              ))}
            </select>

            {/* Share active preset once loaded/generated */}
            {selectedPresetId && presets.find(p => p.id === selectedPresetId) && (
              <button
                type="button"
                onClick={() => handleOpenShareModal(presets.find(p => p.id === selectedPresetId))}
                className="px-3 py-1 bg-white border border-gray-200 text-gray-700 text-xs font-bold rounded-lg hover:bg-gray-50 transition-all shadow-sm flex items-center gap-1.5 active:scale-95 cursor-pointer"
                data-testid="share-preset-btn"
                title="Compartir este informe guardado con más usuarios"
              >
                <Share2 size={14} className="text-toyota-red" />
                Compartir
              </button>
            )}

            {/* Mis Informes button to manage/share all saved presets */}
            {presets.length > 0 && (
              <button
                type="button"
                onClick={() => setShowManagePresetsModal(true)}
                className="px-3 py-1 bg-white border border-gray-200 text-gray-600 text-xs font-bold rounded-lg hover:bg-gray-50 transition-all shadow-sm flex items-center gap-1.5 active:scale-95 cursor-pointer"
                data-testid="manage-presets-btn"
                title="Ver y gestionar todos los informes guardados"
              >
                <FolderHeart size={14} className="text-toyota-red" />
                Mis Informes ({presets.length})
              </button>
            )}

            {/* Update active preset if selected */}
            {effectiveHasReportPermission && selectedPresetId && (
              <button
                onClick={handleUpdateCurrentPreset}
                disabled={isSaving}
                className="px-3 py-1 bg-gray-800 text-white text-xs font-bold rounded-lg hover:bg-gray-900 transition-all shadow-sm flex items-center gap-1 active:scale-95 cursor-pointer disabled:opacity-50"
                data-testid="update-preset-btn"
                title="Actualizar este informe con la configuración actual (filtros, columnas e indicadores)"
              >
                Actualizar Informe
              </button>
            )}

            {/* Save current filters button */}
            {effectiveHasReportPermission && (
              <button
                onClick={() => setIsSaveModalOpen(true)}
                className="px-3 py-1 bg-toyota-red text-white text-xs font-bold rounded-lg hover:bg-red-700 transition-all shadow-sm flex items-center gap-1 active:scale-95 cursor-pointer"
                data-testid="open-save-preset-btn"
              >
                {selectedPresetId ? 'Guardar como Nuevo' : 'Guardar Filtro Actual'}
              </button>
            )}

            {/* Clear active preset if any loaded */}
            {effectiveHasReportPermission && selectedPresetId && (
              <button
                onClick={handleClearPreset}
                className="text-xs font-bold text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                data-testid="clear-preset-btn"
              >
                Restablecer ✕
              </button>
            )}

            {/* Delete active preset if selected */}
            {effectiveHasReportPermission && selectedPresetId && (
              <button
                onClick={() => setPresetToDelete(selectedPresetId)}
                className="text-xs font-bold text-red-500 hover:text-red-700 transition-colors ml-2 cursor-pointer"
                data-testid="delete-preset-btn"
              >
                Eliminar Informe
              </button>
            )}
          </div>
        </div>

        {/* Delete Preset Confirmation Modal */}
        {presetToDelete && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 shadow-xl border">
              <h3 className="text-sm font-bold text-gray-800">Eliminar Informe</h3>
              <p className="text-xs text-gray-600">
                ¿Seguro que quieres eliminar este informe? No se puede deshacer.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPresetToDelete(null)}
                  className="px-4 py-1.5 border rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={executeDeletePreset}
                  className="px-4 py-1.5 bg-toyota-red text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors cursor-pointer"
                >
                  Sí, eliminar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Save Preset Modal */}
        {isSaveModalOpen && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl border">
              <h3 className="text-sm font-bold text-gray-800">Guardar como Informe</h3>
              
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Nombre del Informe</label>
                <input
                  type="text"
                  placeholder="Ej. Ventas Madrid, Mis Alertas..."
                  value={newPresetName}
                  onChange={e => setNewPresetName(e.target.value)}
                  className="input-field py-1.5 w-full"
                  data-testid="new-preset-name-input"
                />
              </div>

              <div className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  id="preset-public-check"
                  checked={newPresetIsPublic}
                  onChange={e => setNewPresetIsPublic(e.target.checked)}
                  className="rounded text-toyota-red focus:ring-toyota-red"
                  data-testid="new-preset-public-checkbox"
                />
                <label htmlFor="preset-public-check" className="text-xs font-bold text-gray-600 cursor-pointer">
                  Hacer público (Visible para todos los usuarios con acceso a Informes)
                </label>
              </div>

              {!newPresetIsPublic && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] text-gray-400 uppercase font-bold block">Compartir con usuarios específicos</label>
                  </div>
                  
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                      <Search size={12} className="text-gray-400" />
                    </div>
                    <input
                      type="text"
                      placeholder="Buscar usuario..."
                      value={sharingSearchTerm}
                      onChange={e => setSharingSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-xl focus:ring-1 focus:ring-toyota-red focus:border-toyota-red bg-gray-50/50"
                    />
                  </div>

                  <div className="max-h-[150px] overflow-y-auto border rounded-xl p-2.5 space-y-1.5 bg-gray-50">
                    {Object.entries(usersMap)
                      .filter(([uid, name]) => {
                        if (uid === auth.currentUser?.uid) return false;
                        // Exclude clients (invitado role)
                        if (usersRolesMap[uid] === 'invitado') return false;
                        // Filter by search term
                        if (sharingSearchTerm && !name.toLowerCase().includes(sharingSearchTerm.toLowerCase())) return false;
                        return true;
                      })
                      .map(([uid, name]) => {
                      const isChecked = sharedWithUsers.includes(uid);
                      const role = usersRolesMap[uid];
                      return (
                        <label key={uid} className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer hover:bg-gray-100 p-1 rounded group">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSharedWithUsers(prev => [...prev, uid]);
                              } else {
                                setSharedWithUsers(prev => prev.filter(id => id !== uid));
                              }
                            }}
                            className="rounded text-toyota-red focus:ring-toyota-red"
                          />
                          <div className="flex flex-col">
                            <span>{name}</span>
                            {role && <span className="text-[9px] text-gray-400 uppercase font-bold leading-none">{role}</span>}
                          </div>
                        </label>
                      );
                    })}
                    {Object.entries(usersMap).filter(([uid, name]) => {
                      if (uid === auth.currentUser?.uid) return false;
                      if (usersRolesMap[uid] === 'invitado') return false;
                      if (sharingSearchTerm && !name.toLowerCase().includes(sharingSearchTerm.toLowerCase())) return false;
                      return true;
                    }).length === 0 && (
                      <p className="text-[11px] text-gray-400 py-2 text-center">
                        {sharingSearchTerm ? 'No se encontraron usuarios.' : 'No hay otros usuarios registrados.'}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSaveModalOpen(false)}
                  className="px-4 py-1.5 border rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 transition-colors cursor-pointer"
                  data-testid="cancel-save-preset-btn"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSavePreset}
                  disabled={isSaving}
                  className="px-4 py-1.5 bg-toyota-red text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  data-testid="confirm-save-preset-btn"
                >
                  {isSaving ? 'Guardando...' : 'Guardar Informe'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Share Preset Modal */}
        {isShareModalOpen && presetToShare && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl p-6 max-w-lg w-full space-y-4 shadow-xl border">
              <div className="flex items-start justify-between border-b pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-red-50 text-toyota-red rounded-xl">
                    <Share2 size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-gray-900 leading-tight">
                      Compartir Informe Guardado
                    </h3>
                    <p className="text-xs font-semibold text-toyota-red truncate max-w-[280px] sm:max-w-md">
                      {presetToShare.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setIsShareModalOpen(false); setPresetToShare(null); }}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                  data-testid="close-share-preset-modal-btn"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Public Toggle Card */}
              <div className={`p-3 rounded-xl border transition-all ${shareModalIsPublic ? 'bg-blue-50/60 border-blue-200' : 'bg-gray-50/70 border-gray-200'}`}>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareModalIsPublic}
                    onChange={e => setShareModalIsPublic(e.target.checked)}
                    className="mt-0.5 rounded text-toyota-red focus:ring-toyota-red h-4 w-4"
                    data-testid="share-preset-public-toggle"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-black text-gray-800 flex items-center gap-1.5">
                      <Globe size={13} className={shareModalIsPublic ? 'text-blue-600' : 'text-gray-400'} />
                      Hacer público para toda la organización
                    </span>
                    <p className="text-[11px] text-gray-500">
                      Cualquier usuario con permisos de informes podrá ver y cargar este informe en su módulo.
                    </p>
                  </div>
                </label>
              </div>

              {/* Specific users selection */}
              {!shareModalIsPublic && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] text-gray-500 uppercase font-black tracking-wider flex items-center gap-1.5">
                      <Users size={12} className="text-gray-400" />
                      Compartir con usuarios específicos ({shareModalUsers.length} seleccionados)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const allSelectableUids = availableSharingUsers.map(u => u.id);
                          setShareModalUsers(allSelectableUids);
                        }}
                        className="text-[10px] font-bold text-toyota-red hover:underline cursor-pointer"
                        data-testid="share-select-all-btn"
                      >
                        Seleccionar todos
                      </button>
                      <span className="text-gray-300">|</span>
                      <button
                        type="button"
                        onClick={() => setShareModalUsers([])}
                        className="text-[10px] font-bold text-gray-500 hover:underline cursor-pointer"
                        data-testid="share-deselect-all-btn"
                      >
                        Deseleccionar
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                      <Search size={13} className="text-gray-400" />
                    </div>
                    <input
                      type="text"
                      placeholder="Buscar por nombre, email o rol..."
                      value={shareModalSearch}
                      onChange={e => setShareModalSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-xl focus:ring-1 focus:ring-toyota-red focus:border-toyota-red bg-gray-50/50 font-medium"
                      data-testid="share-search-input"
                    />
                  </div>

                  <div className="max-h-[190px] overflow-y-auto border border-gray-100 rounded-xl p-2 space-y-1 bg-gray-50/50 divide-y divide-gray-100">
                    {filteredSharingUsers.map(u => {
                      const isChecked = shareModalUsers.includes(u.id);
                      const isCurrentUser = u.id === currentUserId;
                      return (
                        <label
                          key={u.id}
                          className={`flex items-center justify-between gap-2 text-xs p-1.5 rounded-lg cursor-pointer transition-colors ${isChecked ? 'bg-red-50/40' : 'hover:bg-gray-100/60'}`}
                          data-testid={`share-user-item-${u.id}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={e => {
                                if (e.target.checked) {
                                  setShareModalUsers(prev => [...prev, u.id]);
                                } else {
                                  setShareModalUsers(prev => prev.filter(id => id !== u.id));
                                }
                              }}
                              className="rounded text-toyota-red focus:ring-toyota-red h-4 w-4"
                              data-testid={`share-user-checkbox-${u.id}`}
                            />
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-gray-900 truncate">{u.name}</span>
                                {isCurrentUser && (
                                  <span className="text-[9px] bg-gray-100 text-gray-600 px-1 rounded font-bold">Tú</span>
                                )}
                                {u.role && (
                                  <span className="text-[9px] bg-slate-100 text-slate-700 uppercase font-black px-1.5 py-0.5 rounded border border-slate-200">
                                    {u.role}
                                  </span>
                                )}
                              </div>
                              {u.email && (
                                <span className="text-[10px] text-gray-400 truncate">{u.email}</span>
                              )}
                            </div>
                          </div>
                          {u.delegacion && (
                            <span className="text-[9.5px] font-semibold text-gray-400 bg-white px-2 py-0.5 rounded border shadow-2xs flex-shrink-0">
                              {u.delegacion}
                            </span>
                          )}
                        </label>
                      );
                    })}

                    {filteredSharingUsers.length === 0 && (
                      <p className="text-xs text-gray-400 py-4 text-center font-medium">
                        {shareModalSearch ? 'No se encontraron usuarios coincidentes.' : 'No hay otros usuarios disponibles.'}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Informational Details */}
              <div className="pt-2 border-t flex items-center justify-between text-[11px] text-gray-400">
                <span>
                  Creado por: <strong className="text-gray-600 font-semibold">{presetToShare.createdBy || 'Usuario'}</strong>
                </span>
                <span className="flex items-center gap-1">
                  {shareModalIsPublic ? (
                    <span className="inline-flex items-center gap-1 text-blue-600 font-bold">
                      <Globe size={11} /> Público
                    </span>
                  ) : shareModalUsers.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-green-700 font-bold">
                      <Users size={11} /> Compartido ({shareModalUsers.length})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                      <Lock size={11} /> Solo tú (Privado)
                    </span>
                  )}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => { setIsShareModalOpen(false); setPresetToShare(null); }}
                  className="px-4 py-1.5 border rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 transition-colors cursor-pointer"
                  data-testid="cancel-share-preset-btn"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveShare}
                  disabled={isSavingShare}
                  className="px-4 py-1.5 bg-toyota-red text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                  data-testid="confirm-share-preset-btn"
                >
                  <Share2 size={13} />
                  {isSavingShare ? 'Guardando...' : 'Guardar y Compartir'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Manage Presets Modal */}
        {showManagePresetsModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl p-6 max-w-2xl w-full space-y-4 shadow-xl border max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-red-50 text-toyota-red rounded-xl">
                    <FolderHeart size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-gray-900">Informes Guardados</h3>
                    <p className="text-xs text-gray-500">Consulta, carga o comparte los informes guardados en el sistema.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManagePresetsModal(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                  data-testid="close-manage-presets-modal-btn"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-gray-100 max-h-[400px]">
                {presets.length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs">
                    No tienes ningún informe guardado todavía.
                  </div>
                ) : (
                  presets.map(p => {
                    const isSelected = p.id === selectedPresetId;
                    const canShareThis = Boolean(isAdmin || p.userId === currentUserId || effectiveHasReportPermission);
                    return (
                      <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-gray-900 truncate">{p.name}</span>
                            {isSelected && (
                              <span className="text-[9px] bg-red-100 text-toyota-red px-1.5 py-0.5 rounded font-black uppercase">
                                Activo
                              </span>
                            )}
                            {p.isPublic ? (
                              <span className="text-[9px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-bold border border-blue-200 flex items-center gap-0.5">
                                <Globe size={9} /> Público
                              </span>
                            ) : p.sharedWith && p.sharedWith.length > 0 ? (
                              <span className="text-[9px] bg-green-50 text-green-700 px-1.5 py-0.5 rounded font-bold border border-green-200 flex items-center gap-0.5">
                                <Users size={9} /> Compartido ({p.sharedWith.length})
                              </span>
                            ) : (
                              <span className="text-[9px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded font-bold flex items-center gap-0.5">
                                <Lock size={9} /> Privado
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-gray-400">
                            Creado por {p.createdBy || 'Usuario'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              handleLoadPreset(p.id);
                              setShowManagePresetsModal(false);
                            }}
                            className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors cursor-pointer"
                            data-testid={`load-preset-row-btn-${p.id}`}
                          >
                            Cargar
                          </button>
                          {canShareThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowManagePresetsModal(false);
                                handleOpenShareModal(p);
                              }}
                              className="px-2.5 py-1 text-xs font-bold text-toyota-red bg-red-50 hover:bg-red-100 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                              data-testid={`share-preset-row-btn-${p.id}`}
                            >
                              <Share2 size={12} />
                              Compartir
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="pt-3 border-t flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowManagePresetsModal(false)}
                  className="px-4 py-1.5 bg-gray-100 text-gray-700 text-xs font-bold rounded-xl hover:bg-gray-200 transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-4 items-end">
          {isFieldFilterable('filter_search') && (
            <div className="flex-1 min-w-[200px]">
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Buscar</label>
              <input 
                type="text" 
                placeholder="Matrícula, modelo..." 
                className="input-field py-1.5"
                value={filter.search}
                onChange={e => setFilter({...filter, search: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('filter_date_range') && (
            <>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Desde</label>
                <input 
                  type="date" 
                  className="input-field py-1.5"
                  value={filter.startDate}
                  onChange={e => setFilter({...filter, startDate: e.target.value})}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Hasta</label>
                <input 
                  type="date" 
                  className="input-field py-1.5"
                  value={filter.endDate}
                  onChange={e => setFilter({...filter, endDate: e.target.value})}
                />
              </div>
            </>
          )}
          <button 
            onClick={exportToExcel}
            className="btn-excel ml-auto"
          >
            <Download size={14} /> Exportar
          </button>
        </div>

        {avisoEntidad && (
          <div role="status" className="flex items-start gap-3 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs">
            <span className="flex-1">{avisoEntidad}</span>
            <button type="button" onClick={() => setAvisoEntidad(null)} aria-label="Cerrar aviso" className="text-amber-700 hover:text-amber-900"><X size={14} /></button>
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 border-t pt-4">
          <div>
            <span className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Entidad</span>
            <p data-testid="entidad-informe" className="py-2 text-sm font-bold text-gray-800" title="Se elige en Configurar Informe">
              {NOMBRE_ENTIDAD[entidadInforme]}
            </p>
          </div>
          {entidadInforme === 'compra_stock' && (
          <div className="relative" data-testid="reports-filter-incluir-ayvens">
            <label
              htmlFor="informe-incluir-ayvens"
              className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1"
            >
              Incluir Ayvens
            </label>
            <select
              id="informe-incluir-ayvens"
              aria-label="Incluir Ayvens"
              value={filter.incluirAyvens ? 'si' : 'no'}
              onChange={e => setFilter({ ...filter, incluirAyvens: e.target.value === 'si' })}
              className={`w-full px-3 py-2 bg-white border rounded-lg shadow-sm text-xs transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer ${
                filter.incluirAyvens
                  ? 'border-indigo-300 text-indigo-700 font-bold bg-indigo-50/10'
                  : 'border-gray-200 text-gray-700'
              }`}
            >
              <option value="no">No Incluir</option>
              <option value="si">Incluir</option>
            </select>
          </div>
          )}
          {isFieldFilterable('filter_car_type') && (
            <div className="relative">
              <MultiSelectFilter
                label="Tipo Vehículo"
                options={carTypeOptions}
                selected={filter.carTypes}
                onChange={selected => setFilter({ ...filter, carTypes: selected })}
                exclude={excludeCarType}
                onExcludeChange={setExcludeCarType}
              />
            </div>
          )}
          {isFieldFilterable('filter_status') && (
            <div className="relative">
              <MultiSelectFilter
                label="Estado"
                options={statusOptions}
                selected={filter.statuses}
                onChange={selected => setFilter({ ...filter, statuses: selected })}
                exclude={excludeStatus}
                onExcludeChange={setExcludeStatus}
              />
            </div>
          )}
          {isFieldFilterable('delegacion') && (
            <div className="relative">
              <MultiSelectFilter
                label="Delegación"
                options={delegacionOptions}
                selected={filter.delegaciones}
                onChange={selected => setFilter({ ...filter, delegaciones: selected })}
                exclude={excludeDelegacion}
                onExcludeChange={setExcludeDelegacion}
              />
            </div>
          )}
          {isFieldFilterable('filter_vendedor') && (
            <div className="relative">
              <MultiSelectFilter
                label="Vendedor"
                options={vendedorOptions}
                selected={filter.vendedorIds}
                onChange={selected => setFilter({ ...filter, vendedorIds: selected })}
                exclude={excludeVendedor}
                onExcludeChange={setExcludeVendedor}
              />
            </div>
          )}
          {isFieldFilterable('filter_tasador') && (
            <div className="relative">
              <MultiSelectFilter
                label="Tasador"
                options={appraiserOptions}
                selected={filter.appraiserIds}
                onChange={selected => setFilter({ ...filter, appraiserIds: selected })}
                exclude={excludeTasador}
                onExcludeChange={setExcludeTasador}
              />
            </div>
          )}
          {isFieldFilterable('filter_verified_by') && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Verificado Por</label>
              <input 
                type="text" 
                placeholder="Nombre..." 
                className="input-field py-1.5"
                value={filter.verifiedBy}
                onChange={e => setFilter({...filter, verifiedBy: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('client_name') && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Cliente</label>
              <input 
                type="text" 
                placeholder="Nombre..." 
                className="input-field py-1.5"
                value={filter.client}
                onChange={e => setFilter({...filter, client: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('client_dni') && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">DNI Cliente</label>
              <input 
                type="text" 
                placeholder="DNI / CIF..." 
                className="input-field py-1.5"
                value={filter.clientDni}
                onChange={e => setFilter({...filter, clientDni: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('interested_in') && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Modelo Interés</label>
              <input 
                type="text" 
                placeholder="Modelo..." 
                className="input-field py-1.5"
                value={filter.interestedIn}
                onChange={e => setFilter({...filter, interestedIn: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('vin') && (
            <div>
              <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Bastidor (VIN)</label>
              <input 
                type="text" 
                placeholder="Bastidor..." 
                className="input-field py-1.5"
                value={filter.vin}
                onChange={e => setFilter({...filter, vin: e.target.value})}
              />
            </div>
          )}
          {isFieldFilterable('final_offer') && (
            <>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Precio ({'>'})</label>
                <input 
                  type="number" 
                  placeholder="Mín..." 
                  className="input-field py-1.5"
                  value={filter.minPrice}
                  onChange={e => setFilter({...filter, minPrice: e.target.value})}
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Precio ({'<'})</label>
                <input 
                  type="number" 
                  placeholder="Máx..." 
                  className="input-field py-1.5"
                  value={filter.maxPrice}
                  onChange={e => setFilter({...filter, maxPrice: e.target.value})}
                />
              </div>
            </>
          )}
          {isFieldFilterable('has_iva') && (
            <div className="relative">
              <MultiSelectFilter
                label="Sujeto a IVA"
                options={hasIvaOptions}
                selected={filter.hasIva}
                onChange={selected => setFilter({ ...filter, hasIva: selected })}
                exclude={excludeIva}
                onExcludeChange={setExcludeIva}
              />
            </div>
          )}
          {isFieldFilterable('tested') && (
            <div className="relative">
              <MultiSelectFilter
                label="Prueba Dinámica"
                options={testedOptions}
                selected={filter.tested}
                onChange={selected => setFilter({ ...filter, tested: selected })}
                exclude={excludeTested}
                onExcludeChange={setExcludeTested}
              />
            </div>
          )}
          {isFieldFilterable('vehicle_condition') && (
            <div className="relative">
              <MultiSelectFilter
                label="Condición"
                options={vehicleConditionOptions}
                selected={filter.vehicleConditions}
                onChange={selected => setFilter({ ...filter, vehicleConditions: selected })}
                exclude={excludeVehicleCondition}
                onExcludeChange={setExcludeVehicleCondition}
              />
            </div>
          )}
          {isFieldFilterable('fuel') && (
            <div className="relative">
              <MultiSelectFilter
                label="Combustible"
                options={fuelOptions}
                selected={filter.fuels}
                onChange={selected => setFilter({ ...filter, fuels: selected })}
                exclude={excludeFuel}
                onExcludeChange={setExcludeFuel}
              />
            </div>
          )}
          {isFieldFilterable('transmission') && (
            <div className="relative">
              <MultiSelectFilter
                label="Transmisión"
                options={transmissionOptions}
                selected={filter.transmissions}
                onChange={selected => setFilter({ ...filter, transmissions: selected })}
                exclude={excludeTransmission}
                onExcludeChange={setExcludeTransmission}
              />
            </div>
          )}
          {isFieldFilterable('brand') && (
            <div className="relative">
              <MultiSelectFilter
                label="Marca"
                options={brandOptions}
                selected={filter.brands}
                onChange={selected => setFilter({ ...filter, brands: selected })}
                exclude={excludeBrand}
                onExcludeChange={setExcludeBrand}
              />
            </div>
          )}
          {isFieldFilterable('model') && (
            <div className="relative">
              <MultiSelectFilter
                label="Modelo"
                options={modelOptions}
                selected={filter.models}
                onChange={selected => setFilter({ ...filter, models: selected })}
                exclude={excludeModel}
                onExcludeChange={setExcludeModel}
              />
            </div>
          )}
          {isFieldFilterable('region') && (
            <div className="relative">
              <MultiSelectFilter
                label="Región"
                options={regionOptions}
                selected={filter.regions}
                onChange={selected => setFilter({ ...filter, regions: selected })}
                exclude={excludeRegion}
                onExcludeChange={setExcludeRegion}
              />
            </div>
          )}
          {isFieldFilterable('store') && (
            <div className="relative">
              <MultiSelectFilter
                label="Concesionario"
                options={storeOptions}
                selected={filter.stores}
                onChange={selected => setFilter({ ...filter, stores: selected })}
                exclude={excludeStore}
                onExcludeChange={setExcludeStore}
              />
            </div>
          )}

          {/* Dynamically render customizer-activated filters */}
          {reportFieldsConfig.map(f => {
            if (!f.filterable) return null;
            const key = f.key;
            
            // Skip the ones already statically handled above
            if ([
              'filter_search', 'filter_date_range',
              'filter_car_type', 'car_type',
              'filter_status', 'status',
              'delegacion',
              'filter_vendedor', 'entry_user_name',
              'filter_tasador', 'appraiser_user_name',
              'filter_verified_by', 'verified_by',
              'client_name', 'client_dni', 'interested_in',
              'brand', 'model', 'vin', 'region', 'store', 'has_iva',
              'vehicle_condition', 'fuel', 'transmission', 'tested', 'final_offer'
            ].includes(key)) {
              return null;
            }

            // 1. Numeric / Range fields
            if ([
              'km', 'gears', 'cv', 'engine_cc', 'doors', 'seats', 'reconditioning', 'other_expenses',
              'margen', 'dias_stock', 'dias_vencimiento', 'pvp_contado', 'pvp_financiado', 'precio_coste_final',
              'precio_compra_entrada', 'precio_contado_minimo', 'precio_financiado_minimo',
              'descuento_financiacion', 'gastos_cuotas', 'reacond', 'imp_vales', 'peritacion_danos', 'impuesto_matriculacion', 'franquicias', 'valor_tasacion',
        'iva', 'sale_price', 'cantidad_financiada', 'tarifa_aplicada', 'meses_financiacion'
            ].includes(key)) {
              return (
                <React.Fragment key={`filter-${key}`}>
                  <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">{f.label} ({'>'})</label>
                    <input 
                      type="number" 
                      placeholder="Mín..." 
                      className="input-field py-1.5 w-full"
                      value={customFilters[`${key}_min`] || ''}
                      onChange={e => setCustomFilters({...customFilters, [`${key}_min`]: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">{f.label} ({'<'})</label>
                    <input 
                      type="number" 
                      placeholder="Máx..." 
                      className="input-field py-1.5 w-full"
                      value={customFilters[`${key}_max`] || ''}
                      onChange={e => setCustomFilters({...customFilters, [`${key}_max`]: e.target.value})}
                    />
                  </div>
                </React.Fragment>
              );
            }
            // 2. Date fields
            if (esCampoFecha(key)) {
              return (
                <React.Fragment key={`filter-${key}`}>
                  <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">{f.label} (Desde)</label>
                    <input 
                      type="date" 
                      className="input-field py-1.5 w-full"
                      value={customFilters[`${key}_start`] || ''}
                      onChange={e => setCustomFilters({...customFilters, [`${key}_start`]: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">{f.label} (Hasta)</label>
                    <input 
                      type="date" 
                      className="input-field py-1.5 w-full"
                      value={customFilters[`${key}_end`] || ''}
                      onChange={e => setCustomFilters({...customFilters, [`${key}_end`]: e.target.value})}
                    />
                  </div>
                </React.Fragment>
              );
            }
            // 3. Dotacion field
            if (key === 'dotacion') {
              return (
                <div key={`filter-${key}`} className="relative">
                  <MultiSelectFilter
                    label={f.label}
                    options={dotacionOptions}
                    selected={customFilters['dotacion'] || []}
                    onChange={selected => setCustomFilters({ ...customFilters, dotacion: selected })}
                    exclude={!!customFilters['dotacion_exclude']}
                    onExcludeChange={val => setCustomFilters({ ...customFilters, dotacion_exclude: val })}
                  />
                </div>
              );
            }
            // 4. Checklists
            if (['checklist_mechanical', 'checklist_bodywork'].includes(key)) {
              return (
                <div key={`filter-${key}`} className="relative">
                  <MultiSelectFilter
                    label={f.label}
                    options={key === 'checklist_mechanical' ? checklistMechanicalOptions : checklistBodyworkOptions}
                    selected={customFilters[key] || []}
                    onChange={selected => setCustomFilters({ ...customFilters, [key]: selected })}
                    exclude={!!customFilters[`${key}_exclude`]}
                    onExcludeChange={val => setCustomFilters({ ...customFilters, [`${key}_exclude`]: val })}
                  />
                </div>
              );
            }
            // 5. Text fields
            if (DESPLEGABLES_INFORME.includes(key) || key === 'additional_products' || esCampoProductoAdicional(key)) {
              return (
                <div key={`filter-${key}`} className="relative">
                  <MultiSelectFilter
                    label={f.label}
                    options={customDropdownOptions[key] || []}
                    selected={Array.isArray(customFilters[key]) ? customFilters[key] : []}
                    onChange={selected => setCustomFilters({ ...customFilters, [key]: selected })}
                    exclude={!!customFilters[`${key}_exclude`]}
                    onExcludeChange={val => setCustomFilters({ ...customFilters, [`${key}_exclude`]: val })}
                  />
                </div>
              );
            }

            return (
              <div key={`filter-${key}`}>
                <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">{f.label}</label>
                <input 
                  type="text" 
                  placeholder={`${f.label}...`} 
                  className="input-field py-1.5 w-full"
                  value={typeof customFilters[key] === 'string' ? customFilters[key] : ''}
                  onChange={e => setCustomFilters({...customFilters, [key]: e.target.value})}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* List */}
      <div className="card !p-0 overflow-x-auto">
        <table className="w-full text-sm text-left whitespace-nowrap min-w-[600px] md:min-w-0">
          <thead className="bg-gray-50 text-[10px] text-gray-400 uppercase font-bold">
            <tr>
              {(() => {
                const visibleFields = reportFieldsConfig.filter(f => f.visible);
                return visibleFields.map(f => (
                  <th 
                    key={`header-${f.key}`} 
                    className={`px-4 py-3 cursor-pointer transition-colors ${dragOverColumn === f.key ? 'bg-toyota-red/10 border-l-2 border-toyota-red' : 'hover:bg-gray-100'} ${draggedColumn === f.key ? 'opacity-50' : ''}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, f.key)}
                    onDragOver={(e) => handleDragOver(e, f.key)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, f.key)}
                    onClick={() => handleSort(f.key)}
                  >
                     <div className="flex items-center gap-1">
                       {f.label}
                       {sortConfig?.key === f.key && (
                         <span className="text-toyota-red">
                           {sortConfig.direction === 'asc' ? '↑' : '↓'}
                         </span>
                       )}
                     </div>
                   </th>
                ));
              })()}
            </tr>
          </thead>
          <tbody className="divide-y">
            {(() => {
              const visibleFields = reportFieldsConfig.filter(f => f.visible);
              if (visibleFields.length === 0) {
                return (
                  <tr>
                    <td colSpan={100} className="px-6 py-12 text-center text-gray-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <LayoutList size={28} className="text-gray-300" />
                        <p className="font-semibold text-sm text-gray-500">No hay campos seleccionados para mostrar</p>
                        <p className="text-xs text-gray-400">Selecciona un informe guardado o haz clic en "Configurar Informe" para activar las columnas y filtros deseados.</p>
                      </div>
                    </td>
                  </tr>
                );
              }
              
              const totalItems = sortedData.length;
              const totalPages = Math.ceil(totalItems / itemsPerPage);
              const startIndex = (currentPage - 1) * itemsPerPage;
              const paginatedData = sortedData.slice(startIndex, startIndex + itemsPerPage);
              
              if (paginatedData.length === 0) {
                return (
                  <tr>
                    <td colSpan={visibleFields.length || 1} className="px-6 py-12 text-center text-gray-400">
                      No se encontraron registros con los filtros seleccionados
                    </td>
                  </tr>
                );
              }
              
              return paginatedData.map((a, index) => {
                const entryUser = a.entry_user_name || (a.userId && usersMap[a.userId]) || (a.user_id && usersMap[a.user_id]) || a.user_name || a.username || 'Sistema';
                const appraiserUser = a.appraiser_user_name || usersMap[a.appraiser_id || ''] || a.appraiser_name || 'Sin asignar';
                
                return (
                  <tr 
                    key={`report-row-${a.id}-${index}`} 
                    className="hover:bg-gray-50 cursor-pointer transition-colors"
                    onClick={() => {
                      const isBought = a.bought || a.status === 'comprado' || a.status === 'vendido';
                      onSelectAppraisal?.(a, isBought ? 'COMPRA' : undefined);
                    }}
                  >
                    {visibleFields.map(f => {
                      const val = getFieldValue(f.key, a);
                      if (f.key === 'status') {
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3">
                            {a.bought || a.status === 'comprado' || a.status === 'vendido' ? (
                              <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">
                                {a.car_type === 'ALD' || a.status === 'vendido' ? 'Vendido' : 'Comprado'}
                              </span>
                            ) : a.status === 'tasado' ? (
                              <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">Tasado</span>
                            ) : (
                              <span className="bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">Pendiente</span>
                            )}
                          </td>
                        );
                      }
                      if (f.key === 'entry_user_name') {
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3">
                            <span className="text-xs font-bold text-gray-500">{val}</span>
                          </td>
                        );
                      }
                      if (f.key === 'appraiser_user_name') {
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3 text-right">
                            <span className="text-xs font-bold text-gray-500">{val}</span>
                          </td>
                        );
                      }
                      if (f.key === 'final_offer') {
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3 font-bold text-toyota-red">
                            {val === '' ? '—' : `${formatoMiles(Number(val || 0))} €`}
                          </td>
                        );
                      }
                      if (f.key === 'plate') {
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3 font-mono text-xs">
                            {val}
                          </td>
                        );
                      }
                      if (f.key === 'margen') {
                        const isPositive = val.startsWith('+');
                        const isNegative = val.startsWith('-');
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className={`px-4 py-3 font-bold text-xs ${isPositive ? 'text-emerald-600' : isNegative ? 'text-red-600' : 'text-gray-700'}`}>
                            {val}
                          </td>
                        );
                      }
                      if (f.key === 'dias_vencimiento') {
                        const isVencido = val.includes('Vencido');
                        return (
                          <td key={`cell-${a.id}-${f.key}`} className={`px-4 py-3 font-semibold text-xs ${isVencido ? 'text-red-600 font-bold' : 'text-gray-700'}`}>
                            {val}
                          </td>
                        );
                      }
                      return (
                        <td key={`cell-${a.id}-${f.key}`} className="px-4 py-3 text-xs text-gray-500 max-w-[200px] truncate">
                          {val || '-'}
                        </td>
                      );
                    })}
                  </tr>
                );
              });
            })()}
          </tbody>
        </table>
        
        {/* Pagination controls */}
        {(() => {
          const totalItems = sortedData.length;
          const totalPages = Math.ceil(totalItems / itemsPerPage);
          if (totalPages <= 1) return null;
          
          return (
            <div className="flex items-center justify-between border-t border-gray-100 p-4 bg-gray-50/50 rounded-b-2xl">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setCurrentPage(prev => Math.max(prev - 1, 1));
                }}
                disabled={currentPage === 1}
                className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                Anterior
              </button>
              <span className="text-xs font-bold text-gray-500">
                Página {currentPage} de {totalPages} ({totalItems} registros)
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setCurrentPage(prev => Math.min(prev + 1, totalPages));
                }}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                Siguiente
              </button>
            </div>
          );
        })()}
      </div>

      {cambioEntidadPendiente && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div role="alertdialog" aria-labelledby="cambio-entidad-titulo" className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 id="cambio-entidad-titulo" className="text-lg font-black text-gray-900">
              ¿Cambiar el informe a {NOMBRE_ENTIDAD[entidadDeAmbito(cambioEntidadPendiente)]}?
            </h3>
            <p className="text-sm text-gray-600">
              Un informe no puede mezclar campos de distintas entidades. Este informe es de <strong>{NOMBRE_ENTIDAD[entidadInforme]}</strong> y
              tiene {camposElegidos.length === 1 ? '1 columna o filtro elegido' : `${camposElegidos.length} columnas o filtros elegidos`}
              {' '}({camposElegidos.slice(0, 5).map(f => f.label).join(', ')}{camposElegidos.length > 5 ? '…' : ''}).
              Si lo cambias a {NOMBRE_ENTIDAD[entidadDeAmbito(cambioEntidadPendiente)]}, se quitarán.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCambioEntidadPendiente(null)} className="btn-secondary">Cancelar</button>
              <button type="button" onClick={() => aplicarCambioEntidad(cambioEntidadPendiente)} className="px-4 py-2 bg-toyota-red text-white font-bold rounded-xl hover:bg-red-700">
                Cambiar a {NOMBRE_ENTIDAD[entidadDeAmbito(cambioEntidadPendiente)]}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Config Modal */}
      {showConfigModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <div>
                <h3 className="text-xl font-black text-gray-900">Configurar Informe</h3>
                <p className="text-sm text-gray-500 mt-1">Selecciona qué columnas quieres ver en la tabla y qué filtros quieres habilitar. Estos ajustes se guardarán en el informe.</p>
              </div>
              <button 
                onClick={() => setShowConfigModal(false)}
                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={24} />
              </button>
            </div>
            
            <div className="px-6 py-3 border-b border-gray-100 bg-white flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar campos (por nombre o clave)..."
                  value={configSearchTerm}
                  onChange={(e) => setConfigSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-toyota-red/20 outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0" role="radiogroup" aria-label="Entidad del informe">
                {([
                  { id: 'tasacion', titulo: 'Tasaciones', activo: 'bg-blue-600 text-white shadow-sm', inactivo: 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/50', punto: 'bg-blue-400' },
                  { id: 'compra_stock', titulo: 'Vehículos (Stock/Compras)', activo: 'bg-emerald-600 text-white shadow-sm', inactivo: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/50', punto: 'bg-emerald-400' },
                  { id: 'renting', titulo: 'Renting', activo: 'bg-purple-600 text-white shadow-sm', inactivo: 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200/50', punto: 'bg-purple-400' },
                ] as const).map(e => (
                  <button
                    key={e.id}
                    type="button"
                    role="radio"
                    aria-checked={selectedEntityFilter === e.id}
                    onClick={() => cambiarAmbito(ambitoDeEntidad(e.id, filter.ambito))}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 ${selectedEntityFilter === e.id ? e.activo : e.inactivo}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${e.punto}`}></span>
                    {e.titulo}
                  </button>
                ))}
              </div>
            </div>
            <p className="px-6 py-2 text-[11px] text-gray-500 bg-white border-b border-gray-100">
              Informe de <strong>{NOMBRE_ENTIDAD[entidadInforme]}</strong>: solo se pueden añadir campos de {NOMBRE_ENTIDAD[entidadInforme]}. Un informe no puede mezclar campos de distintas entidades; para usar otra, cambia la entidad (se quitarán los campos elegidos) o crea otro informe.
            </p>

            <div className="p-6 overflow-y-auto flex-1 bg-gray-50">
              {(() => {
                const orderedByEntity = (): ReportFieldSetting[] => {
                  if (selectedEntityFilter === 'tasacion') return camposTasacion(reportFieldsConfig);
                  if (selectedEntityFilter === 'renting') return camposRenting(reportFieldsConfig);
                  return camposCompraStock(reportFieldsConfig);
                };

                const searchLower = configSearchTerm.toLowerCase();
                const filteredFields = orderedByEntity().filter(f =>
                  f.label.toLowerCase().includes(searchLower) || f.key.toLowerCase().includes(searchLower)
                );
                const columnFields = filteredFields.filter(f => !UI_CONTROL_ONLY_KEYS.has(f.key));

                const seccionDe = (f: ReportFieldSetting): string => {
                  if (selectedEntityFilter === 'tasacion') return seccionFichaTasacion(f.key);
                  if (selectedEntityFilter === 'renting') return seccionFichaRenting(f.key);
                  return seccionFichaCompraStock(f.key);
                };

                const tituloSeccion = (list: ReportFieldSetting[], f: ReportFieldSetting, i: number) => {
                  const seccion = seccionDe(f);
                  if (!seccion) return null;
                  if (i > 0 && seccionDe(list[i - 1]) === seccion) return null;
                  return <p className="px-2 pt-3 pb-1 text-[10px] font-black uppercase tracking-wider text-toyota-red">{seccion}</p>;
                };

                const toggleAllVisible = (val: boolean) => {
                  setReportFieldsConfig(prev => prev.map(f => 
                    columnFields.some(ff => ff.key === f.key) ? { ...f, visible: val } : f
                  ));
                };

                const toggleAllFilterable = (val: boolean) => {
                  setReportFieldsConfig(prev => prev.map(f => 
                    filteredFields.some(ff => ff.key === f.key) ? { ...f, filterable: val } : f
                  ));
                };

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {/* Columns Selection */}
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
                      <div className="bg-gray-50 border-b border-gray-200 p-3 flex justify-between items-center">
                        <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                          <LayoutList size={16} className="text-toyota-red" />
                          Columnas Visibles
                        </h4>
                        <div className="flex items-center gap-2">
                          <button onClick={() => toggleAllVisible(true)} className="text-xs text-indigo-600 hover:underline font-medium">Todas</button>
                          <span className="text-gray-300">|</span>
                          <button onClick={() => toggleAllVisible(false)} className="text-xs text-gray-500 hover:underline font-medium">Ninguna</button>
                        </div>
                      </div>
                      <div className="p-2 overflow-y-auto max-h-[50vh] space-y-1">
                        {columnFields.map((f, i) => (
                          <React.Fragment key={`col-sec-${f.key}`}>{tituloSeccion(columnFields, f, i)}
                          <label key={`col-cfg-${f.key}`} className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer transition-colors group">
                            <div className={`w-5 h-5 rounded border flex flex-shrink-0 items-center justify-center transition-colors ${f.visible ? 'bg-toyota-red border-toyota-red text-white' : 'border-gray-300 bg-white group-hover:border-gray-400'}`}>
                              {f.visible && <Check size={14} strokeWidth={3} />}
                            </div>
                            <input 
                              type="checkbox"
                              className="hidden"
                              checked={f.visible}
                              onChange={() => {
                                setReportFieldsConfig(prev => prev.map(field => 
                                  field.key === f.key ? { ...field, visible: !field.visible } : field
                                ));
                              }}
                            />
                            <div className="flex flex-col overflow-hidden flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-gray-700 truncate">{f.label}</span>
                              </div>
                              <span className="text-[10px] text-gray-400 font-mono truncate">{f.key}</span>
                            </div>
                          </label></React.Fragment>
                        ))}
                      </div>
                    </div>

                    {/* Filters Selection */}
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
                      <div className="bg-gray-50 border-b border-gray-200 p-3 flex justify-between items-center">
                        <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                          <Filter size={16} className="text-toyota-red" />
                          Filtros Habilitados
                        </h4>
                        <div className="flex items-center gap-2">
                          <button onClick={() => toggleAllFilterable(true)} className="text-xs text-indigo-600 hover:underline font-medium">Todos</button>
                          <span className="text-gray-300">|</span>
                          <button onClick={() => toggleAllFilterable(false)} className="text-xs text-gray-500 hover:underline font-medium">Ninguno</button>
                        </div>
                      </div>
                      <div className="p-2 overflow-y-auto max-h-[50vh] space-y-1">
                        {filteredFields.map((f, i) => (
                          <React.Fragment key={`fil-sec-${f.key}`}>{tituloSeccion(filteredFields, f, i)}
                          <label key={`fil-cfg-${f.key}`} className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer transition-colors group">
                            <div className={`w-5 h-5 rounded border flex flex-shrink-0 items-center justify-center transition-colors ${f.filterable ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 bg-white group-hover:border-gray-400'}`}>
                              {f.filterable && <Check size={14} strokeWidth={3} />}
                            </div>
                            <input 
                              type="checkbox"
                              className="hidden"
                              checked={f.filterable}
                              onChange={() => {
                                setReportFieldsConfig(prev => prev.map(field => 
                                  field.key === f.key ? { ...field, filterable: !field.filterable } : field
                                ));
                              }}
                            />
                            <div className="flex flex-col overflow-hidden flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-gray-700 truncate">{f.label}</span>
                              </div>
                              <span className="text-[10px] text-gray-400 font-mono truncate">{f.key}</span>
                            </div>
                          </label></React.Fragment>
                        ))}
                      </div>
                    </div>

                  </div>
                );
              })()}
            </div>
            <div className="p-4 border-t border-gray-100 flex justify-end">
              <button
                onClick={() => setShowConfigModal(false)}
                className="px-6 py-2 bg-toyota-red text-white font-bold rounded-xl hover:bg-red-700 transition-colors shadow-sm active:scale-95"
              >
                Cerrar y Aplicar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
