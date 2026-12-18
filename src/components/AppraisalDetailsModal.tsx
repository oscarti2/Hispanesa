import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { X, User, Car, ClipboardList, CheckCircle2, AlertCircle, Calendar, Hash, Fuel, Gauge, Save, Loader2, CheckSquare, Square, ShoppingCart, Printer, Download, FileText, Trash2, BarChart3, Sparkles, Pencil, Plus, ExternalLink, TrendingUp, History, Database, ThumbsUp, ThumbsDown, Camera, Image, ShoppingBag, ChevronLeft, ChevronRight, Layers, Star } from 'lucide-react';
import { getDerivedVersion } from '../utils/versionUtils';

// Silence "Encountered two children with the same key" and related React key warnings
if (typeof console !== 'undefined') {
  const originalError = console.error;
  console.error = function (message, ...args) {
    if (
      typeof message === 'string' &&
      (message.includes('Encountered two children with the same key') ||
       message.includes('Keys should be unique') ||
       message.includes('same key'))
    ) {
      return;
    }
    originalError.apply(console, [message, ...args]);
  };

  const originalWarn = console.warn;
  console.warn = function (message, ...args) {
    if (
      typeof message === 'string' &&
      (message.includes('Encountered two children with the same key') ||
       message.includes('Keys should be unique') ||
       message.includes('same key'))
    ) {
      return;
    }
    originalWarn.apply(console, [message, ...args]);
  };
}

import CRMPopup from './CRMPopup';
import SalesDetailsModal from './SalesDetailsModal';
import { CarfaxModule } from './CarfaxModule';
import JatoSelector from './JatoSelector';
import JatoTechSheet from './JatoTechSheet';
import { isVehicleEligibleForJato } from '../lib/jato';
import PurchaseLogisticsForm from './PurchaseLogisticsForm';
import { Appraisal, User as UserType, PhotoEntry, DamagePhoto, MaquetadaPhoto, ZONE_LABELS, Dotacion, Checklist } from '../types';
import { validateAppraisalMandatoryFields } from '../lib/validation';
import { normalizeConcesionario, getEffectiveConcesionario, concesionarioEnMayusculas } from '../utils/vehicleFilters';
import SelectConcesionario from './SelectConcesionario';
import { StockPhotosSelectorModal } from './StockPhotosSelectorModal';
import { recordStockPhotosExecution } from '../services/stockPhotosApi';
import {
  ensureChecklist,
  INITIAL_DOTACION,
  DOTACION_FIELDS,
  CHECKLIST_LABELS,
  PHOTO_LABELS,
  removeUndefinedDeep,
  normalizePhotos,
} from '../lib/appraisalDefaults';

export { ensureChecklist };
import PrintAppraisal, { generateAppraisalHtml } from './PrintAppraisal';
import { downloadPlanchaPDF } from './PrintPlancha';
import PhotoModule from './PhotoModule';
import { compareVehiclePhotos, getMarketValuation, MarketValuationRecommendation, deletePhotoFromGCS, uploadPhotoToGCS, analyzeImageForDamages, validateVehiclePhoto, classifyPhotos, extractToshikoData } from '../services/geminiService';
import { compressImage } from '../lib/imageUtils';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  hasPermission,
  RolePermissions,
  canReadAllAppraisalsDirectlyInFirestore,
  sanitizeAppraisalPayloadForRole,
} from '../lib/permissions';
import { 
  doc, 
  getDoc,
  setDoc,
  updateDoc, 
  getDocs, 
  collection, 
  query, 
  where, 
  orderBy, 
  limit,
  deleteDoc,
  addDoc,
  arrayUnion
} from 'firebase/firestore';
// @ts-ignore
import html2pdf from 'html2pdf.js';
import DamageDiagram from './DamageDiagram';
import DamagePhotosModule from './DamagePhotosModule';
import RecepcionCoche, { FotoComprobante } from './RecepcionCoche';
import { normalizarTextosVehiculo } from '../lib/textoVehiculo';
import { ordenarFotos, fotosExposicionDeVehiculo, esPortada, tieneFotosExposicion } from '../lib/ordenFotos';
import { checkAppraisalDuplicateFromApi, convertAppraisalToVehicleApi, updateStockCommercialFromApi } from '../services/appraisalsApi';
import {
  buildVehicleDocFromAppraisal,
  COLLECTION_APPRAISALS,
  COLLECTION_VEHICLES,
  getEntityCollection,
  hasValidPhotoEntries,
} from '../lib/entityModel';
import { calcularCambios, entradaHistorico, creacionDe, ETIQUETAS_HISTORICO } from '../lib/historico';
import { DEFAULT_FIELDS } from './ReportCustomizer';
import { comprobarPolizaTrasCambio } from '../services/polizaAviso';
import { errorMatriculaStock, useAvisoMatriculaStock } from '../services/matriculaStock';
import { esFichaDeStock, normalizarMatricula } from '../lib/matriculaUnica';
import SelectCatalogo from './SelectCatalogo';
import { formatoMiles } from '../lib/formato';
import { precioVentaDesdeInput } from '../lib/registroVenta';
import { puedeVerDatosFinancieros, CAMPOS_FINANCIEROS, isFirestoreStaffRole } from '../lib/permissions';
import { evaluateAppraisalAlertsApi } from '../services/alertsApi';
import { pvpVentaDe, esCochePropioComprado } from '../lib/precios';
import { marcarReserva, ajustarReservaPorEstado, estadoAlDesmarcarVendido, mensajeReservaIncoherente, avisoAlQuitarReserva } from '../lib/reserva';
import { MARCAS_ARGUMENTO, PLANTILLAS_ARGUMENTO, plantillasDesdeAjustes } from '../lib/argumentosVenta';

interface Props {
  appraisal: Appraisal | null;
  onClose: () => void;
  user: UserType | null;
  onUpdate: () => void;
  rolePermissions?: Record<string, Record<string, boolean>> | null;
  usersMap?: Record<string, string>;
  usersRolesMap?: Record<string, string>;
  catalogs?: {
    sociedades: {id: string; name: string}[];
    origenes: {id: string; name: string}[];
    estados_coche: {id: string; name: string}[];
    ubicaciones: {id: string; name: string}[];
    estados_venta: {id: string; name: string}[];
    estados_portales?: {id: string; name: string}[];
  };
  context?: string;
}

export default function AppraisalDetailsModal({ appraisal, onClose, user, onUpdate, rolePermissions, usersMap = {}, usersRolesMap = {}, catalogs = {
    sociedades: [], origenes: [], estados_coche: [], ubicaciones: [], estados_venta: [], estados_portales: []
  }, context }: Props) {
  const recordCol = getEntityCollection(appraisal) === COLLECTION_VEHICLES
    ? COLLECTION_VEHICLES
    : COLLECTION_APPRAISALS;
  const [loading, setLoading] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [editedData, setEditedData] = useState<Appraisal | null>(() => {
    if (!appraisal) return null;
    const derived = getDerivedVersion(appraisal);
    const initialPvp = pvpVentaDe(appraisal);
    const initial = { 
      ...appraisal,
      checklist: ensureChecklist(appraisal.checklist)
    };
    if (!initial.trim_level && derived) {
      initial.trim_level = derived;
    }
    if ((initial.pvp_contado === undefined || initial.pvp_contado === null) && initialPvp !== undefined) {
      initial.pvp_contado = initialPvp;
      initial.sale_price = initial.sale_price ?? initialPvp;
    }
    return initial;
  });

  useEffect(() => {
    if (appraisal) {
      const derived = getDerivedVersion(appraisal);
      const initialPvp = pvpVentaDe(appraisal);
      setEditedData(prev => {
        if (!prev || ((prev as any)._isSummary && !(appraisal as any)._isSummary)) {
          return {
            ...appraisal,
            checklist: ensureChecklist(appraisal.checklist),
            trim_level: appraisal.trim_level || derived,
            ...((appraisal.pvp_contado === undefined || appraisal.pvp_contado === null) && initialPvp !== undefined ? { pvp_contado: initialPvp, sale_price: appraisal.sale_price ?? initialPvp } : {})
          };
        }
        let updated = false;
        const next = { ...prev };
        if (!next.checklist) {
          next.checklist = ensureChecklist(appraisal.checklist);
          updated = true;
        }
        if (!next.trim_level && derived) {
          next.trim_level = derived;
          updated = true;
        }
        if ((next.pvp_contado === undefined || next.pvp_contado === null) && initialPvp !== undefined) {
          next.pvp_contado = initialPvp;
          next.sale_price = next.sale_price ?? initialPvp;
          updated = true;
        }
        return updated ? next : prev;
      });
    }
  }, [appraisal]);

  const handleClose = () => {
    if (isEditing) {
      setShowCloseConfirm(true);
    } else {
      onClose();
    }
  };
  const [allTasadores, setAllTasadores] = useState<UserType[]>([]);
  const [previousAppraisal, setPreviousAppraisal] = useState<any>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const pdfTemplateRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [newInspectionPhotos, setNewInspectionPhotos] = useState<PhotoEntry[]>([]);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonResult, setComparisonResult] = useState<string | null>(null);

  
  // AI Valuation Recommendation State
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [marketRecommendation, setMarketRecommendation] = useState<MarketValuationRecommendation | null>(appraisal?.market_recommendation || null);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [showCRMPopup, setShowCRMPopup] = useState(false);
  const [showSalesPopup, setShowSalesPopup] = useState(false);
  const [showVehicleHistory, setShowVehicleHistory] = useState(false);
  
  // AI Valuation Feedback State
  const [feedbackStatus, setFeedbackStatus] = useState<'like' | 'dislike' | null>(null);
  const [feedbackPopupOpen, setFeedbackPopupOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const [expandedPhoto, setExpandedPhoto] = useState<string | null>(null);
  const [showOnlyMaquetadas, setShowOnlyMaquetadas] = useState(false);
  const [maquetacionEnabled, setMaquetacionEnabled] = useState<boolean>(true);

  
  const initialIsStockOrPurchased = Boolean(
    context === 'TASACION' ? false : (
      context === 'COMPRA' ||
      appraisal?.bought || 
      appraisal?.status === 'comprado' || 
      appraisal?.status === 'vendido' || 
      appraisal?.car_type === 'COMPRA' || 
      appraisal?.car_type === 'DEMO' || 
      appraisal?.car_type === 'COMPRA_EXTERNA' || 
      appraisal?.car_type === 'ALD'
    )
  );
  const [activePhotoTab, setActivePhotoTab] = useState<'originals' | 'exposition' | 'maquetadas' | 'damages'>(initialIsStockOrPurchased ? 'exposition' : 'originals');
  const [isStockPhotosModalOpen, setIsStockPhotosModalOpen] = useState<boolean>(false);
  const [photoUploadingId, setPhotoUploadingId] = useState<number | null>(null);
  const [isClassifying, setIsClassifying] = useState<boolean>(false);
  const [damageUploading, setDamageUploading] = useState<boolean>(false);

  const esEstadoVisible = (estado?: string) => String(estado || '').trim().toLowerCase() === 'visible';
  const puedeSerVisible = tieneFotosExposicion(editedData || appraisal);

  // Las de exposición se ven en el mismo orden con el que salen en los feeds (portada primero)
  const displayPhotos = activePhotoTab === 'exposition' 
    ? fotosExposicionDeVehiculo(editedData || appraisal) 
    : normalizePhotos(editedData?.photos || appraisal?.photos);

  // Plantillas del argumento comercial (Configuración); hasta cargarlas, las de fábrica
  const [plantillasArgumento, setPlantillasArgumento] = useState<Record<string, string>>(PLANTILLAS_ARGUMENTO);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const docRef = doc(db, 'settings', 'ai_prompts');
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.maquetacionEnabled !== undefined) {
            setMaquetacionEnabled(data.maquetacionEnabled);
          }
          setPlantillasArgumento(plantillasDesdeAjustes(data));
        }
      } catch (err) {
        console.error("Error fetching settings:", err);
      }
    };
    fetchSettings();
  }, []);

  // Respaldo: si un vehículo comprado desde tasación llegó por lectura directa de Firestore con `photos` vacías,
  // hidratar las fotos originales desde `appraisals/{source_appraisal_id}` sin tocar `exposition_photos`.
  useEffect(() => {
    if (
      recordCol !== COLLECTION_VEHICLES ||
      !appraisal?.id ||
      (appraisal as any)?._isSummary ||
      hasValidPhotoEntries(editedData?.photos) ||
      !(
        editedData?.source_appraisal_id ||
        editedData?.from_tasacion ||
        appraisal?.source_appraisal_id ||
        appraisal?.from_tasacion
      )
    ) {
      return;
    }

    const sourceAppraisalId = String(
      editedData?.source_appraisal_id || appraisal?.source_appraisal_id || appraisal.id
    ).trim();
    if (!sourceAppraisalId) return;

    let cancelled = false;
    getDoc(doc(db, COLLECTION_APPRAISALS, sourceAppraisalId))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        const sourceData = snap.data() as Record<string, any> | undefined;
        if (sourceData && hasValidPhotoEntries(sourceData.photos)) {
          setEditedData((prev) =>
            prev && !hasValidPhotoEntries(prev.photos)
              ? { ...prev, photos: sourceData.photos }
              : prev
          );
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    recordCol,
    appraisal?.id,
    (appraisal as any)?._isSummary,
    editedData?.photos,
    editedData?.source_appraisal_id,
    editedData?.from_tasacion,
    appraisal?.source_appraisal_id,
    appraisal?.from_tasacion,
  ]);

  const [alertState, setAlertState] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning' | 'info' | 'confirm';
    title: string;
    message: string;
    onConfirm?: () => void;
    // Confirmaciones que no son de borrar: icono de aviso y texto propio en el botón
    confirmLabel?: string;
    aviso?: boolean;
  } | null>(null);

  const showCustomAlert = (
    type: 'success' | 'error' | 'warning' | 'info' | 'confirm',
    title: string,
    message: string,
    onConfirm?: () => void,
    opciones?: { confirmLabel?: string; aviso?: boolean }
  ) => {
    setAlertState({
      isOpen: true,
      type,
      title,
      message,
      onConfirm,
      ...opciones
    });
  };



  const cleanIntegerSpec = (val: any): string => {
    if (val === undefined || val === null) return '';
    const str = String(val).trim();
    if (!str || str === '-') return '';
    const numMatch = str.match(/^(\d+(?:\.\d+)?)(?:\s*(.*))?$/);
    if (numMatch) {
      const num = parseFloat(numMatch[1]);
      if (!isNaN(num)) {
        const rounded = Math.round(num);
        const unit = numMatch[2] ? ` ${numMatch[2].trim()}` : '';
        return `${rounded}${unit}`;
      }
    }
    return str.replace(/(\d+)\.0+(?!\d)/g, '$1');
  };

  const formatIntegerSpec = (val: any): string => {
    const cleaned = cleanIntegerSpec(val);
    return cleaned || '-';
  };

  const parseAldExtraDetails = (observations?: string, carFeatures?: any) => {
    const result: Record<string, string> = {};

    if (carFeatures && typeof carFeatures === 'object') {
      if (carFeatures.color) result.color = String(carFeatures.color);
      if (carFeatures.doors) result.doors = cleanIntegerSpec(carFeatures.doors);
      if (carFeatures.transmission) result.transmission = String(carFeatures.transmission);
      if (carFeatures.power) {
        const cleanPower = cleanIntegerSpec(carFeatures.power);
        result.cv = cleanPower.includes('CV') ? cleanPower : `${cleanPower} CV`;
      }
      if (carFeatures.bodytype) result.bodytype = String(carFeatures.bodytype);
      if (carFeatures.store) result.store = normalizeConcesionario(String(carFeatures.store));
      if (carFeatures.city) result.city = String(carFeatures.city);
      if (carFeatures.region) result.region = String(carFeatures.region);
      if (carFeatures.interior_material) result.interior = String(carFeatures.interior_material);
      if (carFeatures.engine_size) result.engine_cc = cleanIntegerSpec(carFeatures.engine_size);
      if (carFeatures.motor) result.motor = String(carFeatures.motor);
      if (carFeatures.environmental_badge) result.environmental_badge = String(carFeatures.environmental_badge);
      if (carFeatures.gears) result.gears = cleanIntegerSpec(carFeatures.gears);
      if (carFeatures.seats) result.seats = cleanIntegerSpec(carFeatures.seats);
    }

    if (observations && typeof observations === 'string') {
      const colorMatch = observations.match(/Color:\s*([^|\n]+)/i);
      if (colorMatch && colorMatch[1] && !result.color) result.color = colorMatch[1].trim();

      const doorsMatch = observations.match(/Puertas:\s*([^|\n]+)/i);
      if (doorsMatch && doorsMatch[1] && !result.doors) result.doors = cleanIntegerSpec(doorsMatch[1].trim());

      const transMatch = observations.match(/(?:Transmisión|Cambio):\s*([^|\n]+)/i);
      if (transMatch && transMatch[1] && !result.transmission) result.transmission = transMatch[1].trim();

      const cvMatch = observations.match(/(?:Potencia|CV):\s*([^|\n]+)/i);
      if (cvMatch && cvMatch[1] && !result.cv) result.cv = cleanIntegerSpec(cvMatch[1].trim());

      const bodyMatch = observations.match(/Carrocería:\s*([^|\n]+)/i);
      if (bodyMatch && bodyMatch[1] && !result.bodytype) result.bodytype = bodyMatch[1].trim();

      const storeMatch = observations.match(/Concesionario:\s*([^|\n]+)/i);
      if (storeMatch && storeMatch[1] && !result.store) result.store = normalizeConcesionario(storeMatch[1].trim());

      const cityMatch = observations.match(/Ciudad:\s*([^|\n]+)/i);
      if (cityMatch && cityMatch[1] && !result.city) result.city = cityMatch[1].trim();

      const regionMatch = observations.match(/Región:\s*([^|\n]+)/i);
      if (regionMatch && regionMatch[1] && !result.region) result.region = regionMatch[1].trim();

      const regMatch = observations.match(/Matriculación:\s*([^|\n]+)/i);
      if (regMatch && regMatch[1] && !result.reg_date) result.reg_date = regMatch[1].trim();

      const ccMatch = observations.match(/Cilindrada:\s*([^|\n]+)/i);
      if (ccMatch && ccMatch[1] && !result.engine_cc) result.engine_cc = cleanIntegerSpec(ccMatch[1].trim());

      const motorMatch = observations.match(/Motor:\s*([^|\n]+)/i);
      if (motorMatch && motorMatch[1] && !result.motor) result.motor = motorMatch[1].trim();

      const intMatch = observations.match(/Tapicería:\s*([^|\n]+)/i);
      if (intMatch && intMatch[1] && !result.interior) result.interior = intMatch[1].trim();
    }

    return result;
  };

  const isStockVehicle = Boolean(
    editedData?.car_type === 'ALD' ||
    appraisal?.car_type === 'ALD' ||
    appraisal?.car_features?.supplier === 'ALD Automotive' ||
    appraisal?.car_features?.supplier === 'Ayvens' ||
    appraisal?.username === 'Sistema ALD' ||
    appraisal?.user_name === 'Sistema ALD'
  );

  const isStockOrPurchased = Boolean(
    context === 'TASACION' ? false : (
      context === 'COMPRA' ||
      isStockVehicle ||
      (!appraisal?.from_tasacion && appraisal?.origin_tab !== 'tasaciones' && (appraisal?.car_type as string) !== 'TASACION' && (editedData?.car_type as string) !== 'TASACION' && ((editedData?.car_type && (editedData.car_type as string) !== 'TASACION') || (appraisal?.car_type && (appraisal.car_type as string) !== 'TASACION')))
    )
  );

  // Aviso mientras se edita si la nueva matrícula ya está en otra ficha de Stock
  const avisoMatricula = useAvisoMatriculaStock(
    editedData?.plate || '',
    appraisal?.id,
    isEditing && !!editedData && esFichaDeStock(editedData) && normalizarMatricula(editedData.plate) !== normalizarMatricula(appraisal?.plate),
  );

  const treatAsBought = Boolean(
    context !== 'TASACION' && (
      editedData?.bought ||
      editedData?.status === 'comprado' ||
      editedData?.status === 'vendido'
    )
  );

  const downloadPDF = async () => {
    if (!appraisal) return;
    setIsGeneratingPdf(true);
    
    try {
      const htmlString = generateAppraisalHtml(appraisal, window.location.origin, maquetacionEnabled, undefined);
      
      const element = document.createElement('div');
      element.innerHTML = htmlString;
      const opt = {
        margin: 0,
        filename: `tasacion_${appraisal.plate || appraisal.id}.pdf`,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false, windowWidth: 794, width: 794 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const },
        pagebreak: {
          mode: ['css', 'legacy'],
          before: '.page-break',
          avoid: [
            'tr', 'table', '.pdf-block', '.pricing-banner', '.obs-box', '.meta-card',
            '.signature-box', '.signatures-table', '.photo-row-card',
            '.section-lbl', '.checklist-table', '.badge-row-table', '.dotacion-block',
            '.pricing-block', '.signatures-block', '.checklist-block'
          ]
        }
      };
      
      await html2pdf().from(element).set(opt).save();
      
      showCustomAlert("success", "PDF Descargado", "¡El informe PDF personalizado ha sido generado y descargado correctamente!");
    } catch (err: any) {
      console.error("Error generating PDF:", err);
      showCustomAlert("error", "Error del PDF", `Error al generar el PDF: ${err.message}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  useEffect(() => {
    if (appraisal) {
      const parsedExt = parseAldExtraDetails(
        appraisal.valuation_data?.observations,
        appraisal.car_features
      );

      const derived = getDerivedVersion(appraisal);
      const initialPvp = pvpVentaDe(appraisal);

      const normalizedPhotos = normalizePhotos(appraisal.photos);
      const normalizedAppraisal: Appraisal = {
        ...appraisal,
        checklist: ensureChecklist(appraisal.checklist),
        dotacion: appraisal.dotacion || INITIAL_DOTACION,
        photos: normalizedPhotos,
        trim_level: appraisal.trim_level || derived || '',
        color: appraisal.color || parsedExt.color || '',
        doors: cleanIntegerSpec(appraisal.doors || parsedExt.doors || ''),
        transmission: appraisal.transmission || parsedExt.transmission || '',
        cv: cleanIntegerSpec(appraisal.cv || parsedExt.cv || ''),
        carroceria: appraisal.carroceria || parsedExt.bodytype || '',
        location: appraisal.location || (parsedExt.store ? [parsedExt.store, parsedExt.city, parsedExt.region].filter(Boolean).join(' - ') : parsedExt.city || parsedExt.region || ''),
        interior: appraisal.interior || parsedExt.interior || '',
        engine_cc: cleanIntegerSpec(appraisal.engine_cc || parsedExt.engine_cc || ''),
        motor: appraisal.motor || parsedExt.motor || (appraisal.car_features as any)?.motor || '',
        gears: cleanIntegerSpec(appraisal.gears || parsedExt.gears || ''),
        seats: cleanIntegerSpec(appraisal.seats || parsedExt.seats || ''),
        reg_date: appraisal.reg_date || parsedExt.reg_date || '',
        ...((appraisal.pvp_contado === undefined || appraisal.pvp_contado === null) && initialPvp !== undefined ? { pvp_contado: initialPvp, sale_price: appraisal.sale_price ?? initialPvp } : {})
      };
      setEditedData(normalizedAppraisal);
      setMarketRecommendation(appraisal.market_recommendation || null);
      setNewInspectionPhotos(normalizedPhotos.map(p => ({ ...p, url: null, isValid: false })));
      setIsEditing(false);
      setShowPrint(false);
      checkPrevious();
    }
    fetchTasadores();
  }, [appraisal]);

  // Lazy loading of renting photos on demand to avoid performance bottlenecks in bulk syncs
  useEffect(() => {
    const fetchRentingPhotos = async () => {
      if (
        appraisal &&
        appraisal.car_type === 'RENTING' &&
        appraisal.car_features?.enlace &&
        (!appraisal.photos || appraisal.photos.every((p: any) => !p.url))
      ) {
        try {
          console.log(`[Renting Lazy Load] Loading photos on-demand for renting vehicle ID: ${appraisal.id}`);
          const token = auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => '') : '';
          const res = await fetch('/api/renting/scrape-photos', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ appraisalId: appraisal.id })
          });
          const result = await res.json();
          if (result.success && result.photos) {
            setEditedData(prev => {
              if (!prev || prev.id !== appraisal.id) return prev;
              return {
                ...prev,
                photos: normalizePhotos(result.photos),
                damage_photos: result.damage_photos || []
              };
            });
          }
        } catch (err) {
          console.error("[Renting Lazy Load Error] Failed to load renting photos on-demand:", err);
        }
      }
    };

    fetchRentingPhotos();
  }, [appraisal]);

  const checkPrevious = async () => {
    if (!appraisal?.plate && !appraisal?.vin) return;
    try {
      if (auth.currentUser && typeof checkAppraisalDuplicateFromApi === 'function') {
        try {
          const dupRes = await checkAppraisalDuplicateFromApi({
            plate: appraisal.plate || undefined,
            vin: appraisal.vin || undefined,
            excludeId: appraisal.id,
          });
          if (dupRes.duplicate && dupRes.match) {
            setPreviousAppraisal(dupRes.match);
          }
          return;
        } catch (apiErr) {
          console.warn('[checkPrevious] API no disponible, usando fallback seguro:', apiErr);
        }
      }

      // Solo consultamos Firestore directamente si tanto permisos como firestore.rules permiten lectura global
      // (para vendedor/usuario/invitado evita PERMISSION_DENIED).
      if (
        !hasPermission(rolePermissions, user?.role, 'view_all_appraisals') ||
        !canReadAllAppraisalsDirectlyInFirestore(user?.role)
      ) {
        return;
      }

      const identifier = appraisal.plate || appraisal.vin;
      const appraisalsRef = collection(db, 'appraisals');
      const qp = query(appraisalsRef, where('plate', '==', identifier), orderBy('created_at', 'desc'), limit(5));
      const qv = query(appraisalsRef, where('vin', '==', identifier), orderBy('created_at', 'desc'), limit(5));
      
      const [snapP, snapV] = await Promise.all([getDocs(qp), getDocs(qv)]);
      const allPrev = [...snapP.docs, ...snapV.docs].filter(d => d.id !== appraisal.id);
      
      if (allPrev.length > 0) {
        setPreviousAppraisal({ ...allPrev[0].data(), id: allPrev[0].id });
      }
    } catch (err) {
      // Consulta informativa: nunca lanzar excepción ni contaminar logs con errores críticos
      console.warn("Error checking previous appraisal:", err);
    }
  };

  const fetchTasadores = async () => {
    try {
      const q = query(collection(db, 'users'), where('role', 'in', ['admin', 'tasador', 'tasador-creador']));
      const snapshot = await getDocs(q);
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as UserType));
      setAllTasadores(data);
    } catch (err) {
      console.error("Error fetching tasadores", err);
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  };

  useEffect(() => {
    if (showPrint) {
      // Small delay to ensure the component is rendered in the DOM
      const timer = setTimeout(() => {
        window.print();
        setShowPrint(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [showPrint]);

  const handleCompare = async () => {
    const validPhotos = newInspectionPhotos.filter(p => p.url);
    if (validPhotos.length === 0) {
      showCustomAlert("warning", "Fotos necesarias", "Por favor, sube al menos una foto para comparar");
      return;
    }
    setComparisonLoading(true);
    try {
      const result = await compareVehiclePhotos(displayPhotos, validPhotos);
      setComparisonResult(result.summary);
      
      // Save permanently to Firestore
      if (appraisal.id) {
        const appraisalRef = doc(db, recordCol, appraisal.id);
        const updateData = {
          delivery_comparison: result.summary,
          updated_at: new Date()
        };
        await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep(updateData)));
        
        // Update local edited state to reflect changes immediately
        if (editedData) {
          setEditedData({ ...editedData, delivery_comparison: result.summary });
        }
        
        // Notify parent to refresh list
        onUpdate();
      }
    } catch (err) {
      console.error(err);
      showCustomAlert("error", "Error del Comparador", "No pudimos realizar la comparación de fotos con Inteligencia Artificial. Por favor, vuelve a intentarlo.");
    } finally {
      setComparisonLoading(false);
    }
  };



  const handleClearPhoto = (photoId: number) => {
    if (!editedData) return;

    const targetPhoto =
      activePhotoTab === 'exposition'
        ? (editedData.exposition_photos || []).find(p => p.id === photoId)
        : (editedData.photos || []).find(p => p.id === photoId);
    const photoLabel = targetPhoto?.label ? ` "${targetPhoto.label}"` : '';
    const isLastExpositionPhoto =
      activePhotoTab === 'exposition' &&
      !tieneFotosExposicion({
        exposition_photos: (editedData.exposition_photos || []).filter(p => p.id !== photoId),
      });
    const confirmMsg = isLastExpositionPhoto
      ? `¿Estás seguro de que deseas eliminar la foto${photoLabel}? Es la última foto de exposición y el vehículo pasará a "No Visible" en portales. Esta acción no se puede deshacer.`
      : `¿Estás seguro de que deseas eliminar la foto${photoLabel}? Esta acción no se puede deshacer.`;

    showCustomAlert('confirm', '¿Eliminar foto?', confirmMsg, () => {
      if (activePhotoTab === 'maquetadas') {
        const currentMaquetadas = editedData.maquetadas || [];
        const newMaqList = currentMaquetadas.filter(m => m.originalPhotoId !== photoId);
        setEditedData(prev => (prev ? { ...prev, maquetadas: newMaqList } : null));
        if (appraisal?.id) {
          updateDoc(
            doc(db, recordCol, appraisal.id),
            conHistorico({
              maquetadas: newMaqList,
              updated_at: new Date(),
            })
          )
            .then(() => onUpdate())
            .catch(console.error);
        }
      } else if (activePhotoTab === 'exposition') {
        const newExpList = (editedData.exposition_photos || []).filter(p => p.id !== photoId);
        // Sin fotos de exposición no puede seguir visible en portales
        const ocultar =
          !tieneFotosExposicion({ exposition_photos: newExpList }) &&
          esEstadoVisible(editedData.portal_status)
            ? { portal_status: 'No Visible' }
            : {};
        setEditedData(prev => (prev ? { ...prev, exposition_photos: newExpList, ...ocultar } : null));
        if (appraisal?.id) {
          updateDoc(
            doc(db, recordCol, appraisal.id),
            conHistorico({
              exposition_photos: newExpList,
              ...ocultar,
              updated_at: new Date(),
            })
          )
            .then(() => onUpdate())
            .catch(console.error);
        }
      } else {
        setEditedData(prev => {
          if (!prev) return null;
          const updatedPhotos = prev.photos.map(p => {
            if (p.id === photoId) {
              return { ...p, url: null, isValid: false, error: undefined };
            }
            return p;
          });
          return { ...prev, photos: updatedPhotos };
        });
      }
    });
  };

  const handleUploadMultiple = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !editedData) return;

    setIsClassifying(true);
    const fileArray = Array.from(files).slice(0, 20); // max 20 photos
    const base64Images: string[] = [];
    
    for (const file of fileArray) {
      const b64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
      const compressed = await compressImage(b64, 800, 800, 0.55);
      base64Images.push(compressed || b64);
    }

    try {
      showCustomAlert("info", "Procesando", `Subiendo y clasificando con IA ${base64Images.length} fotos...`);
      const uploadedUrls: string[] = [];
      for (const b64 of base64Images) {
        const res = await uploadPhotoToGCS(b64);
        if (res.success) uploadedUrls.push(res.url);
        else uploadedUrls.push('');
      }

      const mapping = await classifyPhotos(base64Images, PHOTO_LABELS);
      
      if (activePhotoTab === 'maquetadas') {
         const newMaqList = [...(editedData.maquetadas || [])];
         const assignedSlotIds = new Set<number>();

         for (let i = 0; i < uploadedUrls.length; i++) {
           const url = uploadedUrls[i];
           if (!url) continue;
           
           const detectedLabel = mapping[i];
           // Find matching slot in displayPhotos by AI recognized angle
           const matchedPhoto = displayPhotos.find(p => p.label === detectedLabel && !assignedSlotIds.has(p.id));
           const fallbackPhoto = displayPhotos.find(p => !assignedSlotIds.has(p.id)) || displayPhotos[i];
           
           const slotId = matchedPhoto?.id || fallbackPhoto?.id || (i + 1);
           const slotLabel = matchedPhoto?.label || fallbackPhoto?.label || detectedLabel || `Foto Exposición ${slotId}`;
           assignedSlotIds.add(slotId);
           
           const existingIdx = newMaqList.findIndex(m => m.originalPhotoId === slotId);
           
           if (existingIdx >= 0) {
             newMaqList[existingIdx] = {
               ...newMaqList[existingIdx],
               url,
               label: slotLabel
             };
           } else {
             newMaqList.push({
               id: `maq_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
               originalPhotoId: slotId,
               url,
               label: slotLabel
             });
           }
         }
         setEditedData({ ...editedData, maquetadas: newMaqList });
         if (appraisal?.id) {
           await updateDoc(doc(db, recordCol, appraisal.id), conHistorico({
             maquetadas: newMaqList,
             updated_at: new Date()
           }));
           onUpdate();
         }
      } else if (activePhotoTab === 'exposition') {
         const newExpList = [...(editedData.exposition_photos || [])];
         for (let i = 0; i < uploadedUrls.length; i++) {
           const url = uploadedUrls[i];
           if (!url) continue;
           newExpList.push({
             id: newExpList.length > 0 ? Math.max(...newExpList.map(p => p.id)) + 1 : (i + 1),
             url,
             label: mapping[i] || `Foto Exposición ${newExpList.length + 1}`,
             isValid: true
           });
         }
         setEditedData({ ...editedData, exposition_photos: newExpList });
         if (appraisal?.id) {
           await updateDoc(doc(db, recordCol, appraisal.id), conHistorico({
             exposition_photos: newExpList,
             updated_at: new Date()
           }));
           onUpdate();
         }
      } else {
         const updatedPhotos = [...editedData.photos];
         for (let i = 0; i < uploadedUrls.length; i++) {
           const url = uploadedUrls[i];
           if (!url) continue;
           const label = mapping[i];
           if (label) {
             const targetIdx = updatedPhotos.findIndex(p => p.label === label);
             if (targetIdx >= 0) {
               updatedPhotos[targetIdx] = { ...updatedPhotos[targetIdx], url, isValid: true };
             }
           }
         }
         setEditedData({ ...editedData, photos: updatedPhotos });
      }
      showCustomAlert("success", "Clasificación Completada", `Se han procesado y ordenado ${uploadedUrls.filter(Boolean).length} fotos con IA.`);
    } catch (err) {
      console.error(err);
      showCustomAlert("error", "Error", "Fallo al clasificar y subir las fotos con IA.");
    } finally {
      setIsClassifying(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleReplacePhoto = async (photoId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editedData) return;
    
    setPhotoUploadingId(photoId);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        let base64 = reader.result as string;
        
        const compressed = await compressImage(base64, 800, 800, 0.55);
        if (compressed) base64 = compressed;
        
        const uploadRes = await uploadPhotoToGCS(base64);
        if (!uploadRes.success) {
          showCustomAlert("error", "Error", "No se pudo subir la imagen a Cloud Storage.");
          setPhotoUploadingId(null);
          return;
        }
        
        const photo = activePhotoTab === 'exposition' ? editedData.exposition_photos?.find(p => p.id === photoId) : editedData.photos.find(p => p.id === photoId);
        const label = photo ? photo.label : "Foto de Vehículo";
        
        if (activePhotoTab === 'maquetadas') {
          const newMaqList = [...(editedData.maquetadas || [])];
          const existingMaqIndex = newMaqList.findIndex(m => m.originalPhotoId === photoId);
          if (existingMaqIndex >= 0) {
            newMaqList[existingMaqIndex] = {
              ...newMaqList[existingMaqIndex],
              url: uploadRes.url
            };
          } else {
            newMaqList.push({
              id: `maq_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
              originalPhotoId: photoId,
              url: uploadRes.url,
              label: label
            });
          }
          setEditedData({ ...editedData, maquetadas: newMaqList });
          if (appraisal?.id) {
            await updateDoc(doc(db, recordCol, appraisal.id), conHistorico({
              maquetadas: newMaqList,
              updated_at: new Date()
            }));
            onUpdate();
          }
          showCustomAlert("success", "Foto Sustituida", `La foto de exposición '${label}' ha sido guardada correctamente.`);
        } else if (activePhotoTab === 'exposition') {
          const newExpList = [...(editedData.exposition_photos || [])];
          const idx = newExpList.findIndex(p => p.id === photoId);
          if (idx >= 0) {
            newExpList[idx] = { ...newExpList[idx], url: uploadRes.url };
            setEditedData({ ...editedData, exposition_photos: newExpList });
            if (appraisal?.id) {
              await updateDoc(doc(db, recordCol, appraisal.id), conHistorico({
                exposition_photos: newExpList,
                updated_at: new Date()
              })).catch(err => console.error(err));
            }
          }
          showCustomAlert("success", "Foto Sustituida", `La foto de exposición ha sido guardada.`);
        } else {
          const validation = await validateVehiclePhoto(base64, label);
          
          let toshikoData: any = null;
          if (label === "Foto Toshiko") {
            try {
              toshikoData = await extractToshikoData(base64);
            } catch (err) {
              console.error("Error extracting Toshiko data in handleReplacePhoto:", err);
            }
          }
          
          const updatedPhotos = editedData.photos.map(p => {
            if (p.id === photoId) {
              return {
                ...p,
                url: uploadRes.url,
                isValid: validation.isValid,
                error: validation.isValid ? undefined : validation.reason
              };
            }
            return p;
          });
          
          const nextData = { ...editedData, photos: updatedPhotos };
          if (toshikoData) {
            if (toshikoData.version) nextData.trim_level = toshikoData.version;
            if (toshikoData.brand || toshikoData.model) {
              nextData.brand_model = (toshikoData.brand && toshikoData.model)
                ? `${toshikoData.brand} ${toshikoData.model}`
                : (toshikoData.brand || toshikoData.model || editedData.brand_model);
            }
            if (toshikoData.plate) nextData.plate = toshikoData.plate;
            if (toshikoData.regDate) nextData.reg_date = toshikoData.regDate;
            if (toshikoData.fuel) nextData.fuel = toshikoData.fuel;
          }
          
          setEditedData(nextData);
          showCustomAlert(
            validation.isValid ? "success" : "warning", 
            validation.isValid ? "Foto Validada" : "Aviso de Validación", 
            validation.isValid 
              ? `La foto ha sido validada correctamente por la IA como '${label}'.`
              : `La IA advierte: ${validation.reason || 'La foto podría no corresponderse con la descripción.'}`
          );
        }
        setPhotoUploadingId(null);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error("Error replacing photo:", err);
      showCustomAlert("error", "Error", "Hubo un problema al procesar la imagen.");
      setPhotoUploadingId(null);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleDamagePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !editedData) return;
    
    setDamageUploading(true);
    try {
      let anyDamageDetected = false;
      const detectedZones: string[] = [];
      const currentDamages = editedData.checklist?.bodywork_damages || [];
      let updatedDamages = [...currentDamages];
      let currentObservations = editedData.checklist?.observations || "";
      let newObservationsText = "";

      const updatedDamagePhotos = [...(editedData.damage_photos || [])];

      for (const file of files) {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
        
        const compressed = await compressImage(base64, 800, 800, 0.55);
        const finalBase64 = compressed || base64;
        
        const uploadRes = await uploadPhotoToGCS(finalBase64);
        if (!uploadRes.success) {
          showCustomAlert("error", "Error de Subida", "No se pudo subir la foto de daño a GCS.");
          continue;
        }
        
        const imageUrl = uploadRes.url;
        
        const mimeType = file.type || "image/jpeg";
        const result = await analyzeImageForDamages(finalBase64, mimeType);
        
        if (result.damages && result.damages.length > 0) {
          anyDamageDetected = true;
          result.damages.forEach(d => {
            if (!updatedDamages.includes(d)) {
              updatedDamages.push(d);
              detectedZones.push(ZONE_LABELS[d] || d);
            }
          });
        }
        
        if (result.observations) {
          if (newObservationsText) {
            newObservationsText += `\n- ${result.observations}`;
          } else {
            newObservationsText = `- ${result.observations}`;
          }
        }
        
        const newDamagePhoto: DamagePhoto = {
          id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
          url: imageUrl,
          uploadedAt: new Date().toISOString(),
          damagesDetected: result.damages || [],
          observations: result.observations || ""
        };
        
        updatedDamagePhotos.push(newDamagePhoto);
      }

      if (newObservationsText) {
        currentObservations = currentObservations 
          ? `${currentObservations}\n${newObservationsText}` 
          : newObservationsText;
      }

      const baseChk = ensureChecklist(editedData?.checklist);
      const updatedChecklist = {
        ...baseChk,
        bodywork_damages: updatedDamages,
        observations: currentObservations
      };

      const updatedEditedData = {
        ...editedData,
        damage_photos: updatedDamagePhotos,
        checklist: updatedChecklist
      };

      setEditedData(updatedEditedData);

      const appraisalRef = doc(db, recordCol, appraisal.id);
      await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
        damage_photos: updatedDamagePhotos,
        checklist: updatedChecklist,
        updated_at: new Date()
      })));
      
      onUpdate();

      if (anyDamageDetected) {
        showCustomAlert(
          "success", 
          "Fotos de Daños Guardadas e Identificadas", 
          `Se han guardado las fotos y la IA ha detectado daños en: ${detectedZones.join(', ')}. Se han marcado automáticamente en el diagrama del coche.`
        );
      } else {
        showCustomAlert(
          "success", 
          "Fotos de Daños Guardadas", 
          "Se han subido y guardado las fotos de daños correctamente."
        );
      }

    } catch (err: any) {
      console.error("Error procesando foto de daño:", err);
      showCustomAlert("error", "Error", `No se pudieron procesar las fotos de daños: ${err.message || ''}`);
    } finally {
      setDamageUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteDamagePhoto = async (photoId: string, url: string) => {
    if (!editedData || !appraisal.id) return;
    
    setAlertState({
      isOpen: true,
      type: 'confirm',
      title: '¿Eliminar Foto de Daño?',
      message: '¿Estás seguro de que quieres eliminar esta foto de daño? Esta acción se guardará automáticamente.',
      onConfirm: async () => {
        try {
          await deletePhotoFromGCS(url, appraisal.id);
          
          const updatedDamagePhotos = (editedData.damage_photos || []).filter(p => p.id !== photoId);
          
          const updatedEditedData = {
            ...editedData,
            damage_photos: updatedDamagePhotos
          };
          setEditedData(updatedEditedData);
          
          const appraisalRef = doc(db, recordCol, appraisal.id);
          await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
            damage_photos: updatedDamagePhotos,
            updated_at: new Date()
          })));
          onUpdate();
          showCustomAlert("success", "Foto Eliminada", "La foto de daño ha sido eliminada correctamente.");
        } catch (err: any) {
          console.error("Error deleting damage photo:", err);
          showCustomAlert("error", "Error", "No se pudo eliminar la foto.");
        }
      }
    });
  };

  const toExpositionPhotos = (list: MaquetadaPhoto[]): PhotoEntry[] =>
    list.map((m, i) => ({
      id: typeof m.id === 'number' ? m.id : (parseInt(String(m.id).replace(/\D/g, ''), 10) || (i + 100)),
      url: m.url,
      label: m.label || `Foto ${i + 1}`,
      isValid: true,
      ...(m.isPortada ? { isPortada: true } : {}),
      ...(m.isStockPhoto ? { isStockPhoto: true } : {}),
      ...(m.stockPackPath ? { stockPackPath: m.stockPackPath } : {}),
    }));

  const normalizePortadaFlags = <T extends { label?: string; isPortada?: boolean }>(items: T[]): T[] =>
    items.map((item, i) => {
      const baseLabel = String(item.label || `Foto ${i + 1}`).replace(/\s*\(\s*portada\s*\)\s*$/i, '').trim();
      return {
        ...item,
        isPortada: i === 0,
        label: i === 0 ? `${baseLabel || 'PORTADA'} (PORTADA)` : baseLabel,
      };
    });

  const handleSetExpositionPortada = async (targetPhoto: PhotoEntry) => {
    if (!editedData || !targetPhoto?.url) return;
    const currentOrdered = fotosExposicionDeVehiculo(editedData);
    const idx = currentOrdered.findIndex((p: any) => p?.id === targetPhoto.id || p?.url === targetPhoto.url);
    if (idx <= 0) return;

    const reorderedExp = [...currentOrdered];
    const [chosen] = reorderedExp.splice(idx, 1);
    reorderedExp.unshift(chosen);
    const updatedExp = normalizePortadaFlags(reorderedExp) as PhotoEntry[];

    let updatedMaq = editedData.maquetadas;
    if (Array.isArray(editedData.maquetadas) && editedData.maquetadas.length > 0) {
      const maqCopy = [...editedData.maquetadas];
      const maqIdx = maqCopy.findIndex((m) => m.url === targetPhoto.url);
      if (maqIdx >= 0) {
        const [chosenMaq] = maqCopy.splice(maqIdx, 1);
        maqCopy.unshift(chosenMaq);
        updatedMaq = normalizePortadaFlags(maqCopy);
      }
    }

    setEditedData({
      ...editedData,
      exposition_photos: updatedExp,
      ...(updatedMaq ? { maquetadas: updatedMaq } : {}),
    });

    if (appraisal.id) {
      try {
        const appraisalRef = doc(db, recordCol, appraisal.id);
        await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
          exposition_photos: updatedExp,
          ...(updatedMaq ? { maquetadas: updatedMaq } : {}),
          updated_at: new Date(),
        })));
        onUpdate();
      } catch (err) {
        console.error("Error guardando portada de exposición:", err);
      }
    }
  };

  const handleMoveMaquetada = async (idx: number, direction: 'left' | 'right') => {
    if (!editedData || !editedData.maquetadas) return;
    const list = [...editedData.maquetadas];
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;

    const normalizedList = normalizePortadaFlags(list);
    const expList = toExpositionPhotos(normalizedList);
    setEditedData({ ...editedData, maquetadas: normalizedList, exposition_photos: expList });
    if (appraisal.id) {
      try {
        const appraisalRef = doc(db, recordCol, appraisal.id);
        await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
          maquetadas: normalizedList,
          exposition_photos: expList,
          updated_at: new Date()
        })));
        onUpdate();
      } catch (err) {
        console.error("Error guardando orden de maquetadas:", err);
      }
    }
  };

  const handleDeleteMaquetada = async (id: string) => {
    if (!editedData) return;

    showCustomAlert(
      "confirm",
      "¿Eliminar foto maquetada?",
      "¿Estás seguro de que deseas eliminar esta foto maquetada de la ficha? Esta acción es definitiva.",
      async () => {
        const currentMaquetadas = editedData.maquetadas || [];
        const filtered = currentMaquetadas.filter(m => m.id !== id);
        const expFiltered = toExpositionPhotos(filtered);

        try {
          if (appraisal.id) {
            const appraisalRef = doc(db, recordCol, appraisal.id);
            const updateData = {
              maquetadas: filtered,
              exposition_photos: expFiltered,
              updated_at: new Date()
            };
            await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep(updateData)));

            setEditedData(prev => prev ? { ...prev, maquetadas: filtered, exposition_photos: expFiltered } : null);
            onUpdate();
          }
        } catch (err) {
          console.error("Error eliminando foto maquetada:", err);
          showCustomAlert("error", "Error al eliminar", "No se pudo eliminar la foto maquetada de la base de datos.");
        }
      }
    );
  };

  const handleDeleteAllMaquetadas = async () => {
    if (!editedData) return;

    showCustomAlert(
      "confirm",
      "¿Eliminar todas las fotos de exposición?",
      "¿Estás seguro de que deseas eliminar todas las fotos de exposición de este vehículo? Esta acción es definitiva.",
      async () => {
        try {
          if (appraisal.id) {
            const ocultar = esEstadoVisible(editedData.portal_status) ? { portal_status: 'No Visible' } : {};
            const appraisalRef = doc(db, recordCol, appraisal.id);
            const updateData = {
              maquetadas: [],
              exposition_photos: [],
              ...ocultar,
              updated_at: new Date()
            };
            await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep(updateData)));

            setEditedData(prev => prev ? { ...prev, maquetadas: [], exposition_photos: [], ...ocultar } : null);
            onUpdate();
            showCustomAlert("success", "Eliminado con éxito", "Se han eliminado todas las fotos de exposición.");
          }
        } catch (err) {
          console.error("Error eliminando todas las fotos de exposición:", err);
          showCustomAlert("error", "Error al eliminar", "No se pudieron eliminar las fotos de exposición de la base de datos.");
        }
      }
    );
  };

  const handleApplyStockPhotos = async (
    newStockPhotos: MaquetadaPhoto[],
    mode: 'replace' | 'append'
  ) => {
    if (!editedData || !appraisal.id) return;
    try {
      const existingMaq = editedData.maquetadas || [];
      const sanitizedAppend =
        mode === 'append' && existingMaq.length > 0
          ? newStockPhotos.map((p) => ({
              ...p,
              isPortada: false,
              label: p.label.replace(/\s*\(PORTADA\)\s*$/i, ''),
            }))
          : newStockPhotos;
      const updatedMaquetadas = mode === 'replace' ? newStockPhotos : [...existingMaq, ...sanitizedAppend];
      const expList = toExpositionPhotos(updatedMaquetadas);

      const appraisalRef = doc(db, recordCol, appraisal.id);
      const updateData = {
        maquetadas: updatedMaquetadas,
        exposition_photos: expList,
        updated_at: new Date()
      };

      await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep(updateData)));
      setEditedData(prev => prev ? { ...prev, maquetadas: updatedMaquetadas, exposition_photos: expList } : null);
      onUpdate();

      // Registrar ejecución para el contador de maquetaciones
      recordStockPhotosExecution({
        appraisal_id: appraisal.id,
        plate: editedData.plate || appraisal.plate || '',
        brand_model: editedData.brand_model || appraisal.brand_model || '',
        execution_type: 'stock_photos',
        photos_count: newStockPhotos.length,
        with_plate_replacement: true,
        user_id: user?.id || 'unknown',
        user_name: user?.username || user?.email || 'Usuario',
      }).catch((e) => console.warn('No se pudo registrar ejecución de maquetación:', e));

      showCustomAlert(
        "success",
        "Fotos de Stock Aplicadas",
        `✓ ¡Se han asignado ${newStockPhotos.length} fotos oficiales de stock en orden automático!`
      );
    } catch (err: any) {
      console.error("Error aplicando fotos de stock:", err);
      showCustomAlert("error", "Error al aplicar", `No se pudieron guardar las fotos de stock: ${err.message || ''}`);
    }
  };

  const handleDownloadExpositionZip = async () => {
    const photosToZip = (editedData?.maquetadas && editedData.maquetadas.length > 0)
      ? editedData.maquetadas
      : (editedData?.exposition_photos && editedData.exposition_photos.length > 0)
        ? editedData.exposition_photos
        : [];

    if (photosToZip.length === 0) {
      showCustomAlert("warning", "Sin fotos", "No hay fotos de exposición disponibles para descargar en ZIP.");
      return;
    }

    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const vehicleName = (editedData?.brand_model || appraisal?.brand_model || 'vehiculo').replace(/\s+/g, '_');
      const folderName = `fotos_exposicion_${vehicleName}`;
      const folder = zip.folder(folderName);

      let count = 0;
      for (let i = 0; i < photosToZip.length; i++) {
        const p = photosToZip[i];
        if (!p.url) continue;
        try {
          let fetchUrl = p.url;
          if (fetchUrl.startsWith('http') && !fetchUrl.includes(window.location.host)) {
            fetchUrl = `/api/gemini/proxy-external-image?url=${encodeURIComponent(p.url)}`;
          }
          const resp = await fetch(fetchUrl);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const blob = await resp.blob();
          const ext = blob.type.includes('webp') ? 'webp' : blob.type.includes('png') ? 'png' : 'jpg';
          const labelSafe = (p.label || `foto_${i+1}`).replace(/[\/\\?%*:|"<>]/g, '_');
          const fileName = `${String(i + 1).padStart(2, '0')}_${labelSafe}.${ext}`;
          folder?.file(fileName, blob);
          count++;
        } catch (fetchErr) {
          console.error(`Error fetching image ${p.url}:`, fetchErr);
        }
      }

      if (count === 0) {
        showCustomAlert("error", "Error", "No se pudieron descargar las imágenes para el ZIP.");
        return;
      }

      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fotos_exposicion_${editedData?.plate || appraisal.plate || appraisal.id || 'vehiculo'}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showCustomAlert("success", "ZIP Descargado", `Se han empaquetado y descargado ${count} fotos de exposición en un archivo ZIP.`);
    } catch (err: any) {
      console.error("Error generating ZIP:", err);
      showCustomAlert("error", "Error ZIP", err.message || "Error al generar el archivo ZIP.");
    }
  };

  const handleValuationLike = async () => {
    setFeedbackStatus('like');
    showCustomAlert("success", "Sugerencia Aceptada", "¡Gracias por valorar positivamente la tasación recomendada por la IA!");
  };

  const handleSendFeedback = async () => {
    if (!feedbackText.trim()) return;
    setSubmittingFeedback(true);
    try {
      const dataToUse = editedData || appraisal;
      await addDoc(collection(db, 'valuation_feedback'), {
        appraisal_id: appraisal?.id || '',
        vehicle_details: `${dataToUse?.brand_model || 'Vehículo'} ${dataToUse?.trim_level || ''} (${dataToUse?.reg_date?.split('-')[0] || ''})`,
        ai_recommended_price: Number(marketRecommendation?.recommendedOffer || 0),
        feedback_text: feedbackText,
        is_approved: false,
        created_at: new Date().toISOString()
      });
      setFeedbackStatus('dislike');
      setFeedbackPopupOpen(false);
      setFeedbackText('');
      showCustomAlert("success", "Feedback Enviado", "¡Gracias! Tu corrección ha sido registrada. Un administrador revisará este feedback en la vista de Prompts para calibrar el agente de IA.");
    } catch (err) {
      console.error("Error saving valuation feedback:", err);
      showCustomAlert("error", "Error", "No se pudo guardar el feedback. Revisa la conexión de red.");
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleMarketValuation = async () => {
    const dataToUse = editedData || appraisal;
    if (!dataToUse) return;

    setRecommendationLoading(true);
    setRecommendationError(null);
    setMarketRecommendation(null);

    try {
      const result = await getMarketValuation({
        brand_model: dataToUse.brand_model,
        trim_level: dataToUse.trim_level,
        reg_date: dataToUse.reg_date,
        km: dataToUse.km,
        fuel: dataToUse.fuel,
        checklist: dataToUse.checklist
      });

      if (!result) {
        setRecommendationError('No se pudo conectar con el recomendador de IA. Revisa los secretos de Gemini o inténtalo más tarde.');
      } else {
        setMarketRecommendation(result);
        
        // Auto-save the calculated price recommendation to the database
        if (appraisal.id) {
          try {
            const appraisalRef = doc(db, recordCol, appraisal.id);
            await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
              market_recommendation: result,
              updated_at: new Date()
            })));
            
            setEditedData(prev => prev ? { ...prev, market_recommendation: result } : null);
            onUpdate();
          } catch (saveErr) {
            console.error("Error auto-saving calculated price recommendation:", saveErr);
          }
        }
      }
    } catch (err: any) {
      console.error("AI estimation error:", err);
      setRecommendationError(err.message || 'Error inesperado al solicitar tasación inteligente');
    } finally {
      setRecommendationLoading(false);
    }
  };

  const applyRecommendedOffer = () => {
    if (!marketRecommendation || !editedData) return;
    
    const val = marketRecommendation.recommendedOffer;
    let nextStatus = editedData.status || 'pendiente_tasar';
    if (val > 0 && !editedData.bought && (nextStatus === 'pendiente_tasar' || nextStatus === 'pending')) {
      nextStatus = 'tasado';
    }

    const existingObs = editedData.valuation_data?.observations || '';
    const aiReasoning = marketRecommendation.reasoning ? `[Explicación IA]: ${marketRecommendation.reasoning}` : '';
    let updatedObs = existingObs;
    if (aiReasoning && !existingObs.includes(marketRecommendation.reasoning)) {
      updatedObs = existingObs ? `${existingObs}\n\n${aiReasoning}` : aiReasoning;
    }

    setEditedData({
      ...editedData,
      status: nextStatus,
      valuation_data: {
        ...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }),
        finalOffer: val,
        observations: updatedObs
      }
    });

    showCustomAlert('success', 'Oferta Inteligente Aplicada', `Se ha aplicado un precio de oferta de ${formatoMiles(val)} € y guardado la explicación de la IA.`);
  };

  if (!appraisal || !editedData) return null;

  const canEditPrice = hasPermission(rolePermissions, user?.role, 'edit_prices');
  const canSeePrice = hasPermission(rolePermissions, user?.role, 'view_prices');
  // En un coche comprado la oferta es la compra: sin acceso a datos financieros tampoco se imprime
  const cocheImpreso = editedData || appraisal;
  const paraImprimir = cocheImpreso && user && !puedeVerDatosFinancieros(user) && esCochePropioComprado(cocheImpreso)
    ? { ...cocheImpreso, valuation_data: { ...cocheImpreso.valuation_data, finalOffer: 0 } } as Appraisal
    : cocheImpreso;
  const canMaquetar = hasPermission(rolePermissions, user?.role, 'maquetar_with_ia') && maquetacionEnabled;
  const canEditAll = hasPermission(rolePermissions, user?.role, 'edit_all_fields');
  const canEditLogistics = hasPermission(rolePermissions, user?.role, 'edit_logistics');
  const canSeeCarfax = hasPermission(rolePermissions, user?.role, 'view_carfax');
  const canManageStockSales = hasPermission(rolePermissions, user?.role, 'manage_stock_sales');

  const handleUpdate = async () => {
    setLoading(true);

    const currentCarType = editedData.car_type || appraisal?.car_type;
    const isPurchaseType = currentCarType === 'COMPRA' || currentCarType === 'DEMO' || currentCarType === 'COMPRA_EXTERNA' || currentCarType === 'ALD';
    const currentTipoTasacion = editedData.tipo_tasacion || appraisal?.tipo_tasacion || (isPurchaseType ? 'Compra' : 'Retoma');
    const isTipoRetoma = currentTipoTasacion === 'Retoma' && !isPurchaseType;

    // Enforce mandatory field validation on save for non-super admins in Retoma (exempt for Compra)
    // La casilla «Reserva de Coche» y el Estado de la Venta «Reservado» tienen que ir juntos
    const errorReserva = recordCol === COLLECTION_VEHICLES ? mensajeReservaIncoherente(editedData) : null;
    if (errorReserva) {
      showCustomAlert("warning", "Reserva y Estado de la Venta", errorReserva);
      setLoading(false);
      return;
    }

    if (user?.role !== 'admin' && isTipoRetoma) {
      const validation = validateAppraisalMandatoryFields(
        editedData.photos, 
        editedData.dotacion, 
        user?.role, 
        editedData.brand_model, 
        currentCarType, 
        editedData.bought || editedData.status === 'comprado',
        currentTipoTasacion
      );
      if (!validation.isValid) {
        showCustomAlert(
          "warning",
          "Fotos Obligatorias en Retoma Faltantes",
          `No se pueden guardar los cambios porque en tipo Retoma es obligatorio subir las fotografías requeridas:\n\n${validation.errors.join('\n')}`
        );
        setLoading(false);
        return;
      }
    }

    // Validación obligatoria: si la Oferta Final difiere de la Oferta Inicial, debe indicarse el Responsable
    if (!isStockOrPurchased && !treatAsBought) {
      const initialOfferVal = Number(editedData.valuation_data?.initialOffer || 0);
      const finalOfferVal = Number(editedData.valuation_data?.finalOffer || 0);
      const authorizerVal = String(editedData.valuation_data?.offerAuthorizer || '').trim();
      if (initialOfferVal > 0 && finalOfferVal > 0 && initialOfferVal !== finalOfferVal && !authorizerVal) {
        showCustomAlert(
          "warning",
          "Responsable obligatorio",
          "Cuando la Oferta Final difiere de la Oferta Inicial, debes seleccionar el Responsable que ha autorizado la modificación."
        );
        setLoading(false);
        return;
      }
    }

    try {
      // Respect user's chosen status, default to 'pendiente_tasar' if empty
      let finalStatus = editedData.status || 'pendiente_tasar';
      let isBought = editedData.bought;
      let finalCarType = editedData.car_type || appraisal?.car_type;

      const wasFromTasacion = appraisal?.car_type === 'TASACION' ||
        appraisal?.from_tasacion === true ||
        editedData?.from_tasacion === true ||
        appraisal?.origin_tab === 'tasaciones' ||
        editedData?.origin_tab === 'tasaciones' ||
        (appraisal?.tipo_tasacion && appraisal.tipo_tasacion !== 'Compra') ||
        (editedData?.tipo_tasacion && editedData.tipo_tasacion !== 'Compra') ||
        (!appraisal?.car_type && appraisal?.car_type !== 'COMPRA' && appraisal?.car_type !== 'ALD' && appraisal?.car_type !== 'RENTING') ||
        (Array.isArray(appraisal?.photos) && appraisal.photos.length > 0 && appraisal.source !== 'renting_gmail') ||
        (appraisal?.valuation_data && ((appraisal.valuation_data.finalOffer || 0) > 0 || !!appraisal.valuation_data.observations)) ||
        (Array.isArray(appraisal?.damage_photos) && appraisal.damage_photos.length > 0) ||
        !!appraisal?.appraiser_id ||
        context === 'TASACION';

      if (recordCol === COLLECTION_VEHICLES) {
        if (!['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD'].includes(finalCarType || '')) {
          finalCarType = 'COMPRA';
        }
        if (finalStatus !== 'vendido') {
          finalStatus = 'comprado';
        }
        isBought = true;
      } else if (isBought || finalStatus === 'comprado') {
        if (finalCarType !== 'ALD' && finalCarType !== 'RENTING') {
          finalCarType = 'COMPRA';
        }
        if (finalStatus !== 'vendido') {
          finalStatus = 'comprado';
        }
      } else if (finalStatus === 'vendido') {
        // Keep as vendido
      } else if (!isBought && finalCarType === 'COMPRA' && (appraisal?.tipo_tasacion === 'Retoma' || editedData?.tipo_tasacion === 'Retoma' || wasFromTasacion)) {
        finalCarType = 'TASACION';
        finalStatus = (editedData.valuation_data?.finalOffer || 0) > 0 ? 'tasado' : 'pendiente_tasar';
      } else if (finalStatus === 'comprado' && !editedData.bought) {
        finalStatus = (editedData.valuation_data?.finalOffer || 0) > 0 ? 'tasado' : 'pendiente_tasar';
      }

      // Resolve appraiser name
      const assignedTasador = allTasadores.find(t => String(t.id) === String(editedData.appraiser_id));
      const appraiserName = assignedTasador ? assignedTasador.username : '';

      const appraiserIdChanged = String(editedData.appraiser_id || '') !== String(appraisal.appraiser_id || '');

      // El concesionario es el elegido en la lista de Configuración; no se rellena con la ubicación ni con otros campos
      const effectiveConcesionarioVal = editedData.concesionario ? concesionarioEnMayusculas(editedData.concesionario) : '';

      const effectiveUbicacionVal = editedData.ubicacion || editedData.location || '';

      const updatedPayload = {
        ...editedData,
        concesionario: effectiveConcesionarioVal,
        ubicacion: effectiveUbicacionVal,
        location: effectiveUbicacionVal,
        car_type: finalCarType,
        bought: isBought,
        from_tasacion: wasFromTasacion ? true : (editedData.from_tasacion ?? appraisal?.from_tasacion ?? false),
        origin_tab: wasFromTasacion ? 'tasaciones' : (editedData.origin_tab || appraisal?.origin_tab || (finalCarType === 'COMPRA' ? 'compras' : 'tasaciones')),
        appraiser_name: appraiserName,
        status: finalStatus,
        ...(appraiserIdChanged ? { appraiser_assigned_at: new Date().toISOString() } : {}),
        // If status changed to tasado/comprado and we have a price, track who did it
        ...((finalStatus === 'tasado' || finalStatus === 'comprado') && user ? {
          appraiser_user_id: user.id,
          appraiser_user_name: user.username
        } : {})
      };

      // Matrícula única en Stock: si el coche queda en Stock y su matrícula cambia (o entra ahora
      // en Stock), no puede estar ya en otra ficha de Stock
      if (esFichaDeStock(updatedPayload) &&
          (normalizarMatricula(updatedPayload.plate) !== normalizarMatricula(appraisal.plate) || !esFichaDeStock(appraisal))) {
        const errorMatricula = await errorMatriculaStock(updatedPayload.plate, appraisal.id);
        if (errorMatricula) {
          setLoading(false);
          showCustomAlert("error", "Matrícula ya existente", errorMatricula);
          return;
        }
      }

      // Send email to seller when priced
      if ((finalStatus === 'tasado' || finalStatus === 'comprado') && (appraisal.status !== 'tasado' && appraisal.status !== 'comprado')) {
        const tasador = user || assignedTasador;
        const logMsg = `NOTIFICACIÓN: El vehículo ${appraisal.plate} ha sido TASADO por ${tasador?.username || 'un experto'}. Enviando email al vendedor...`;
        setNotification(logMsg);
        
        try {
          const idToken = await auth.currentUser?.getIdToken();
          await fetch('/api/email/appraisal-priced', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
            },
            body: JSON.stringify({
              appraisalData: updatedPayload,
              appUrl: window.location.origin
            })
          });
        } catch (e) {
          console.error("Error trigger email:", e);
        }

        setTimeout(async () => {
          await executeUpdate(updatedPayload);
        }, 2000);
        return;
      }

      await executeUpdate(updatedPayload);
    } catch (err: any) {
      console.error("Error al actualizar tasación", err);
      setLoading(false);
      showCustomAlert("error", "Error de Actualización", `No se pudieron guardar los cambios en la tasación de la base de datos: ${err.message || 'Error desconocido'}`);
    }
  };

  // Toda escritura en el coche pasa por aquí para quedar en el histórico
  function conHistorico(datos: any, antes: any = editedData ?? appraisal) {
    const limpios = normalizarTextosVehiculo(datos);
    const cambios = calcularCambios(antes, limpios);
    if (!Object.keys(cambios).length) return limpios;
    return { ...limpios, vehicle_history: arrayUnion(entradaHistorico(cambios, { id: user?.id, nombre: user?.username })) };
  }

  const executeUpdate = async (dataToSave = editedData) => {
    if (!appraisal.id || !dataToSave) return;
    setLoading(true);
    try {
      const appraisalRef = doc(db, recordCol, appraisal.id);
      
      // Clean data before update to match rules and avoid trying to update immutable/metadata fields
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, created_at, ...updateableData } = dataToSave as any;
      
      // Remove undefined values which Firestore doesn't accept
      const cleanUpdateData: any = {};
      Object.keys(updateableData).forEach(key => {
        if (updateableData[key] !== undefined) {
          cleanUpdateData[key] = updateableData[key];
        }
      });

      // El histórico se añade aparte, sin reescribir el que ya tenga el coche
      delete cleanUpdateData.vehicle_history;
      const changesToSave = calcularCambios(appraisal, cleanUpdateData);
      if (Object.keys(changesToSave).length > 0) {
        cleanUpdateData.manually_modified_fields = Array.from(new Set([
            ...(appraisal.manually_modified_fields || []),
            ...Object.keys(changesToSave)
        ]));
      }

      const userRole = user?.role;
      const isStaffOrMaint =
        isFirestoreStaffRole(userRole, user?.base_role) ||
        userRole === 'mantenimiento' ||
        user?.base_role === 'mantenimiento';
      const isDocOwner = Boolean(
        user?.id && (appraisal.userId === user.id || appraisal.user_id === user.id)
      );

      if (user && !isStaffOrMaint && !isDocOwner && esFichaDeStock(appraisal)) {
        await updateStockCommercialFromApi(appraisal.id, removeUndefinedDeep(cleanUpdateData));
        comprobarPolizaTrasCambio(appraisal, { ...appraisal, ...cleanUpdateData }, appraisal.id);
        onUpdate();
        setIsEditing(false);
        onClose();
        return;
      }

      // Si es una tasación (`appraisals`) y se acaba de marcar como comprada, creamos/enlazamos
      // limpiamente el vehículo en `vehicles/{id}` manteniendo la tasación intacta en `appraisals/{id}`.
      const isConvertingTasacionToVehicle =
        recordCol === COLLECTION_APPRAISALS &&
        (cleanUpdateData.bought === true || cleanUpdateData.status === 'comprado') &&
        !(appraisal.bought === true && appraisal.vehicle_id);

      if (isConvertingTasacionToVehicle) {
        const cleanForConv = removeUndefinedDeep(cleanUpdateData);
        let convertedViaApi = false;
        try {
          await convertAppraisalToVehicleApi(appraisal.id, cleanForConv);
          convertedViaApi = true;
        } catch (convApiErr) {
          console.warn('[AppraisalDetailsModal] Fallback a Firestore directo para conversión Tasación->Vehículo:', convApiErr);
        }
        if (!convertedViaApi) {
          const vehicleDoc = normalizarTextosVehiculo(
            buildVehicleDocFromAppraisal(appraisal.id, appraisal as any, cleanForConv)
          );
          await setDoc(doc(db, COLLECTION_VEHICLES, appraisal.id), {
            ...vehicleDoc,
            updated_at: new Date(),
          }, { merge: true });
          await updateDoc(doc(db, COLLECTION_APPRAISALS, appraisal.id), conHistorico(removeUndefinedDeep({
            ...cleanForConv,
            entity_type: 'tasacion',
            car_type: 'TASACION',
            from_tasacion: true,
            bought: true,
            status: 'comprado',
            bought_date: vehicleDoc.bought_date,
            vehicle_id: appraisal.id,
            updated_at: new Date(),
          }), appraisal));
        }
        onUpdate();
        setIsEditing(false);
        onClose();
        return;
      }

      if (recordCol === COLLECTION_VEHICLES) {
        cleanUpdateData.entity_type = 'vehiculo';
      } else {
        cleanUpdateData.entity_type = 'tasacion';
      }

      const roleSafeUpdate = sanitizeAppraisalPayloadForRole(cleanUpdateData, user?.role, 'update', user?.base_role);

      await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
        ...roleSafeUpdate,
        updated_at: new Date() // Use client date for updated_at (matching rules expectation)
      }), appraisal));
      comprobarPolizaTrasCambio(appraisal, { ...appraisal, ...cleanUpdateData }, appraisal.id);

      // Evaluar alertas configurables de tasación (p.ej. >150.000 km o desviación ±750 € frente a la IA)
      if (recordCol === COLLECTION_APPRAISALS) {
        void evaluateAppraisalAlertsApi({
          appraisalId: appraisal.id,
          appraisalData: { ...appraisal, ...cleanUpdateData },
        });
      }
      
      // If we marked this vehicle as 'vendido', find and update matching ALD stock vehicle if exists
      if (isStaffOrMaint && cleanUpdateData.status === 'vendido') {
        const plateVal = cleanUpdateData.plate || appraisal.plate;
        const vinVal = cleanUpdateData.vin || appraisal.vin;
        if (plateVal || vinVal) {
          try {
            const vehiclesCol = collection(db, COLLECTION_VEHICLES);
            if (plateVal) {
              const qPlate = query(vehiclesCol, where('car_type', '==', 'ALD'), where('plate', '==', plateVal));
              const plateSnap = await getDocs(qPlate);
              for (const d of plateSnap.docs) {
                if (d.id !== appraisal.id && d.data().status !== 'vendido') {
                  await updateDoc(doc(db, COLLECTION_VEHICLES, d.id), conHistorico({
                    status: 'vendido',
                    sold_date: cleanUpdateData.sold_date || new Date().toISOString().split('T')[0],
                    updated_at: new Date()
                  }, d.data()));
                }
              }
            }
            if (vinVal) {
              const qVin = query(vehiclesCol, where('car_type', '==', 'ALD'), where('vin', '==', vinVal));
              const vinSnap = await getDocs(qVin);
              for (const d of vinSnap.docs) {
                if (d.id !== appraisal.id && d.data().status !== 'vendido') {
                  await updateDoc(doc(db, COLLECTION_VEHICLES, d.id), conHistorico({
                    status: 'vendido',
                    sold_date: cleanUpdateData.sold_date || new Date().toISOString().split('T')[0],
                    updated_at: new Date()
                  }, d.data()));
                }
              }
            }
          } catch (syncErr) {
            console.error("Error syncing stock status to 'vendido':", syncErr);
          }
        }
      }

      if (isStaffOrMaint && appraisal.status === 'vendido' && cleanUpdateData.status === 'comprado') {
        const plateVal = cleanUpdateData.plate || appraisal.plate;
        const vinVal = cleanUpdateData.vin || appraisal.vin;
        if (plateVal || vinVal) {
          try {
            const vehiclesCol = collection(db, COLLECTION_VEHICLES);
            if (plateVal) {
              const qPlate = query(vehiclesCol, where('car_type', '==', 'ALD'), where('plate', '==', plateVal));
              const plateSnap = await getDocs(qPlate);
              for (const d of plateSnap.docs) {
                if (d.id !== appraisal.id && d.data().status === 'vendido') {
                  await updateDoc(doc(db, COLLECTION_VEHICLES, d.id), conHistorico({
                    status: 'comprado',
                    sold_date: null,
                    fecha_venta: null,
                    vendido: false,
                    bought: true,
                    comprado: true,
                    updated_at: new Date()
                  }, d.data()));
                }
              }
            }
            if (vinVal) {
              const qVin = query(vehiclesCol, where('car_type', '==', 'ALD'), where('vin', '==', vinVal));
              const vinSnap = await getDocs(qVin);
              for (const d of vinSnap.docs) {
                if (d.id !== appraisal.id && d.data().status === 'vendido') {
                  await updateDoc(doc(db, COLLECTION_VEHICLES, d.id), conHistorico({
                    status: 'comprado',
                    sold_date: null,
                    fecha_venta: null,
                    vendido: false,
                    bought: true,
                    comprado: true,
                    updated_at: new Date()
                  }, d.data()));
                }
              }
            }
          } catch (syncErr) {
            console.error("Error syncing stock status to 'comprado':", syncErr);
          }
        }
      }
      
      onUpdate();
      setIsEditing(false);
      onClose();
    } catch (err) {
      console.error("Error firestore update", err);
      handleFirestoreError(err, OperationType.UPDATE, `appraisals/${appraisal.id}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!appraisal.id) return;
    
    setLoading(true);
    try {
      await deleteDoc(doc(db, recordCol, appraisal.id));
      onUpdate();
      onClose();
    } catch (err) {
      console.error("Error deleting appraisal:", err);
      handleFirestoreError(err, OperationType.DELETE, `appraisals/${appraisal.id}`);
    } finally {
      setLoading(false);
      setShowConfirmDelete(false);
    }
  };

  const activeLightboxPhotos: { url: string; label?: string }[] = React.useMemo(() => {
    const list: { url: string; label?: string }[] = [];
    const seen = new Set<string>();

    if (activePhotoTab === 'exposition') {
      const photos = editedData?.exposition_photos || appraisal?.exposition_photos || [];
      photos.forEach(p => {
        if (p?.url && !seen.has(p.url)) {
          seen.add(p.url);
          list.push({ url: p.url, label: p.label || 'Foto Exposición' });
        }
      });
    } else if (activePhotoTab === 'maquetadas') {
      const photos = editedData?.maquetadas || [];
      photos.forEach(p => {
        if (p?.url && !seen.has(p.url)) {
          seen.add(p.url);
          list.push({ url: p.url, label: p.label || 'Maquetada IA' });
        }
      });
    } else if (activePhotoTab === 'damages') {
      const photos = editedData?.damage_photos || [];
      photos.forEach(p => {
        if (p?.url && !seen.has(p.url)) {
          seen.add(p.url);
          list.push({ url: p.url, label: p.observations || 'Foto Daño' });
        }
      });
    } else {
      const photos = normalizePhotos(editedData?.photos || appraisal?.photos);
      photos.forEach(p => {
        const maq = editedData?.maquetadas?.find(m => m.originalPhotoId === p.id);
        const urlToUse = showOnlyMaquetadas && maq?.url ? maq.url : p.url;
        if (urlToUse && !seen.has(urlToUse)) {
          seen.add(urlToUse);
          list.push({ url: urlToUse, label: p.label });
        }
      });
    }

    // If the currently expanded photo is not in the active tab's list (e.g. opened from another place), add it
    if (expandedPhoto && !seen.has(expandedPhoto)) {
      list.unshift({ url: expandedPhoto, label: 'Foto' });
    }

    return list;
  }, [activePhotoTab, editedData, appraisal, showOnlyMaquetadas, expandedPhoto]);

  const currentLightboxIndex = React.useMemo(() => {
    if (!expandedPhoto) return -1;
    return activeLightboxPhotos.findIndex(p => p.url === expandedPhoto);
  }, [expandedPhoto, activeLightboxPhotos]);

  const handlePrevLightboxPhoto = React.useCallback(() => {
    if (activeLightboxPhotos.length <= 1) return;
    const prevIdx = currentLightboxIndex <= 0 ? activeLightboxPhotos.length - 1 : currentLightboxIndex - 1;
    setExpandedPhoto(activeLightboxPhotos[prevIdx].url);
  }, [activeLightboxPhotos, currentLightboxIndex]);

  const handleNextLightboxPhoto = React.useCallback(() => {
    if (activeLightboxPhotos.length <= 1) return;
    const nextIdx = currentLightboxIndex >= activeLightboxPhotos.length - 1 ? 0 : currentLightboxIndex + 1;
    setExpandedPhoto(activeLightboxPhotos[nextIdx].url);
  }, [activeLightboxPhotos, currentLightboxIndex]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!expandedPhoto) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedPhoto(null);
      } else if (e.key === 'ArrowLeft') {
        handlePrevLightboxPhoto();
      } else if (e.key === 'ArrowRight') {
        handleNextLightboxPhoto();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [expandedPhoto, handlePrevLightboxPhoto, handleNextLightboxPhoto]);

  if (!appraisal || !editedData) return null;

  return (
    <AnimatePresence>
      {/* Expanded Photo Lightbox Carousel */}
      <AnimatePresence>
        {expandedPhoto && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-md flex flex-col items-center justify-between p-3 sm:p-6 select-none"
            onClick={() => setExpandedPhoto(null)}
          >
            {/* Top Toolbar */}
            <div 
              className="w-full max-w-5xl flex items-center justify-between text-white z-[210] py-2 px-1"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <span className="text-xs font-black uppercase tracking-wider bg-white/10 px-3 py-1 rounded-full text-white/90 backdrop-blur-sm border border-white/10">
                  {currentLightboxIndex >= 0 ? `${currentLightboxIndex + 1} / ${activeLightboxPhotos.length}` : 'Foto'}
                </span>
                {currentLightboxIndex >= 0 && activeLightboxPhotos[currentLightboxIndex]?.label && (
                  <span className="text-xs font-semibold text-white/80 truncate max-w-[200px] sm:max-w-md">
                    {activeLightboxPhotos[currentLightboxIndex].label}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <a 
                  href={expandedPhoto} 
                  target="_blank" 
                  rel="noreferrer"
                  download
                  className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all cursor-pointer"
                  title="Abrir en pestaña nueva"
                >
                  <ExternalLink size={20} />
                </a>
                <button 
                  type="button"
                  onClick={() => setExpandedPhoto(null)} 
                  className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all cursor-pointer"
                  title="Cerrar (Esc)"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Main Carousel Area with Left / Right Arrows */}
            <div 
              className="relative flex-1 w-full max-w-5xl flex items-center justify-center my-auto min-h-0"
              onClick={e => e.stopPropagation()}
            >
              {/* Previous Button */}
              {activeLightboxPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrevLightboxPhoto}
                  className="absolute left-2 sm:left-4 z-20 p-2.5 sm:p-3.5 rounded-full bg-black/60 hover:bg-white/25 text-white backdrop-blur-md transition-all hover:scale-110 active:scale-95 shadow-2xl border border-white/10 cursor-pointer"
                  title="Foto anterior (Flecha izquierda)"
                >
                  <ChevronLeft size={24} className="sm:w-7 sm:h-7" />
                </button>
              )}

              {/* Central Image */}
              <div className="relative max-w-full max-h-[70vh] sm:max-h-[75vh] flex items-center justify-center">
                <img 
                  key={expandedPhoto}
                  src={expandedPhoto} 
                  alt={currentLightboxIndex >= 0 ? activeLightboxPhotos[currentLightboxIndex]?.label : 'Foto ampliada'}
                  className="max-w-full max-h-[70vh] sm:max-h-[75vh] object-contain rounded-xl shadow-2xl ring-1 ring-white/10 select-none animate-fade-in" 
                  referrerPolicy="no-referrer" 
                />
              </div>

              {/* Next Button */}
              {activeLightboxPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextLightboxPhoto}
                  className="absolute right-2 sm:right-4 z-20 p-2.5 sm:p-3.5 rounded-full bg-black/60 hover:bg-white/25 text-white backdrop-blur-md transition-all hover:scale-110 active:scale-95 shadow-2xl border border-white/10 cursor-pointer"
                  title="Siguiente foto (Flecha derecha)"
                >
                  <ChevronRight size={24} className="sm:w-7 sm:h-7" />
                </button>
              )}
            </div>

            {/* Bottom Thumbnails Strip */}
            {activeLightboxPhotos.length > 1 && (
              <div 
                className="w-full max-w-4xl overflow-x-auto py-2 px-3 flex items-center justify-start sm:justify-center gap-2 z-[210] scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent"
                onClick={e => e.stopPropagation()}
              >
                {activeLightboxPhotos.map((photo, index) => {
                  const isActive = index === currentLightboxIndex;
                  return (
                    <button
                      key={`lightbox-thumb-${photo.url}-${index}`}
                      type="button"
                      onClick={() => setExpandedPhoto(photo.url)}
                      className={`relative shrink-0 w-12 h-12 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        isActive 
                          ? 'border-toyota-red scale-105 ring-2 ring-toyota-red/50 opacity-100 shadow-lg' 
                          : 'border-white/20 opacity-50 hover:opacity-80 hover:border-white/50'
                      }`}
                    >
                      <img 
                        src={photo.url} 
                        alt={photo.label || `Miniatura ${index + 1}`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, y: "100%" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "100%" }}
          transition={{ type: "spring", damping: 25, stiffness: 200 }}
          className="bg-white w-full max-w-2xl max-h-[85vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-4 py-3 sm:p-4 border-b flex justify-between items-center bg-white sticky top-0 z-10 pt-[max(1rem,env(safe-area-inset-top,0px))] sm:pt-4">
            <div className="flex-1 min-w-0 pr-1.5 sm:pr-2">
              {isEditing ? (
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input 
                      className="input-field text-lg font-bold py-1 uppercase" 
                      value={editedData.brand_model} 
                      onChange={e => setEditedData({...editedData, brand_model: e.target.value})}
                    />
                    <input
                      className={`input-field text-sm font-semibold py-1 w-32 uppercase ${avisoMatricula ? 'border-red-400 ring-1 ring-red-200' : ''}`}
                      value={editedData.plate}
                      onChange={e => setEditedData({...editedData, plate: e.target.value.toUpperCase()})}
                    />
                  </div>
                  {avisoMatricula && <p className="text-[11px] text-red-600 font-semibold leading-snug">{avisoMatricula}</p>}
                  {!isStockOrPurchased && editedData.car_type !== 'RENTING' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1">
                        <label className="text-[10px] font-bold uppercase text-gray-400">Tipo:</label>
                        <select 
                          className="bg-gray-100 border-none text-[10px] font-bold uppercase py-1 px-2 rounded cursor-pointer"
                          value={editedData.tipo_tasacion || 'Retoma'}
                          onChange={e => setEditedData({...editedData, tipo_tasacion: e.target.value as any})}
                        >
                          <option value="Retoma">Retoma (Fotos Oblig.)</option>
                          <option value="Compra">Compra (Fotos Opc.)</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1">
                        <label className="text-[10px] font-bold uppercase text-gray-400">Estado:</label>
                        <select 
                          className="bg-gray-100 border-none text-[10px] font-bold uppercase py-1 px-2 rounded cursor-pointer"
                          value={editedData.status || 'pendiente_tasar'}
                          onChange={e => setEditedData({...editedData, status: e.target.value})}
                        >
                          <option value="pendiente_tasar">Pendiente de Tasar</option>
                          <option value="tasado">Tasado</option>
                          <option value="revision">Revisión</option>
                          <option value="cerrado">Cerrado</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                    <h2 className="text-[15px] sm:text-xl font-bold text-toyota-gray truncate" title={appraisal.brand_model}>{appraisal.brand_model}</h2>
                    {!isStockOrPurchased && appraisal.car_type !== 'RENTING' && (
                      <span className={`text-[9px] sm:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 ${
                        (appraisal.tipo_tasacion || 'Retoma') === 'Retoma' ? 'bg-purple-100 text-purple-700 border border-purple-200' : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                      }`}>
                        {appraisal.tipo_tasacion || 'Retoma'}
                      </span>
                    )}
                    {appraisal.car_type && appraisal.car_type !== 'TASACION' && (
                      <span className={`text-[9px] sm:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 ${
                        appraisal.car_type === 'ALD' ? 'bg-indigo-100 text-indigo-700' :
                        appraisal.car_type === 'RENTING' ? 'bg-sky-100 text-sky-700' :
                        'bg-blue-100 text-blue-700'
                      }`}>
                        {appraisal.car_type === 'ALD' ? 'Stock' : appraisal.car_type === 'RENTING' ? 'Renting' : 'Comprado'}
                      </span>
                    )}
                    {appraisal.car_type !== 'RENTING' && appraisal.car_type !== 'ALD' && appraisal.car_type !== 'COMPRA' && appraisal.car_type !== 'COMPRA_EXTERNA' && appraisal.car_type !== 'DEMO' && !(appraisal.status === 'comprado') && ( <span className={`text-[9px] sm:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 ${
                      appraisal.status === 'tasado' ? 'bg-green-100 text-green-700' :
                      appraisal.status === 'pendiente_tasar' || appraisal.status === 'pending' ? 'bg-orange-100 text-orange-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {appraisal.status === 'tasado' ? 'Tasado' : 
                       appraisal.status === 'pendiente_tasar' || appraisal.status === 'pending' ? 'Pendiente' : 
                       appraisal.status}
                    </span> )}
                  </div>
                  <p className="text-[11px] sm:text-sm text-toyota-red font-semibold">{appraisal.plate}</p>
                </>
              )}
            </div>
            <div className="flex items-center gap-0.5 sm:gap-2 flex-shrink-0">
              <div className="flex items-center gap-0.5">
                <button 
                  onClick={() => setShowConfirmDelete(true)}
                  className="p-1.5 sm:p-2 hover:bg-red-50 rounded-full transition-colors text-gray-400 hover:text-red-500 cursor-pointer"
                  title="Eliminar Tasación"
                >
                  <Trash2 size={18} className="sm:w-5 sm:h-5" />
                </button>
                <button 
                  onClick={downloadPDF}
                  disabled={isGeneratingPdf}
                  className="p-1.5 sm:p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500 hover:text-gray-900 cursor-pointer disabled:opacity-50"
                  title="Exportar a PDF"
                >
                  {isGeneratingPdf ? <Loader2 size={18} className="animate-spin sm:w-5 sm:h-5" /> : <FileText size={18} className="sm:w-5 sm:h-5" />}
                </button>
                {(isStockOrPurchased || treatAsBought) && (
                  <button 
                    onClick={async () => {
                      try {
                        await downloadPlanchaPDF(editedData || appraisal, window.location.origin);
                        showCustomAlert("success", "Percha Descargada", "La percha de stock ha sido descargada con éxito.");
                      } catch (err: any) {
                        showCustomAlert("error", "Error", "Error al generar la percha: " + (err?.message || ''));
                      }
                    }}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all active:scale-95 cursor-pointer ml-1"
                    title="Descargar Percha de Stock"
                    id="btn-download-plancha-appraisal-modal"
                  >
                    <Download size={13} />
                    <span className="hidden sm:inline">Percha</span>
                  </button>
                )}
                {canEditAll && !isEditing && (
                  <button 
                    onClick={() => setIsEditing(true)}
                    className="p-1.5 sm:p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500 hover:text-gray-900 cursor-pointer"
                    title="Editar Tasación"
                  >
                    <Pencil size={18} className="sm:w-5 sm:h-5" />
                  </button>
                )}
              </div>
              <button
                  onClick={() => setShowVehicleHistory(true)}
                  className="px-2.5 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all cursor-pointer mr-2"
                  title="Histórico del Vehículo"
                >
                  <History size={13} />
                  <span className="hidden sm:inline">Histórico</span>
                </button>
              <div className="w-px h-6 bg-gray-100 mx-1 hidden sm:block" />
              <button 
                onClick={handleClose}
                className="p-1.5 sm:p-2 bg-gray-50 hover:bg-gray-200 sm:bg-transparent rounded-full transition-colors text-gray-600 hover:text-gray-900 flex-shrink-0 cursor-pointer shadow-sm sm:shadow-none border border-gray-100/50 sm:border-transparent"
                aria-label="Cerrar"
                title="Cerrar"
              >
                <X size={20} className="sm:w-6 sm:h-6" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-8">
            {notification && (
              <div className="bg-green-600 text-white p-4 rounded-xl flex items-center gap-3 animate-bounce shadow-lg">
                <CheckCircle2 size={24} />
                <p className="font-bold text-sm">{notification}</p>
              </div>
            )}

            {previousAppraisal && !isStockOrPurchased && (
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex items-start gap-3">
                <AlertCircle className="text-amber-500 shrink-0 mt-0.5" size={20} />
                <div>
                  <p className="text-amber-800 font-bold text-sm">¡Vehículo ya tasado anteriormente!</p>
                  <p className="text-amber-700 text-xs mt-1">
                    Este vehículo ya fue tasado el <strong>{new Date(previousAppraisal.created_at).toLocaleDateString()}</strong> por <strong>{previousAppraisal.creator_name}</strong>.
                    ID de tasación: <strong>#{previousAppraisal.id}</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Comparison Result - Highly Visible */}
            {(editedData.delivery_comparison || comparisonResult) && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-purple-50 p-5 rounded-2xl border-2 border-purple-200 shadow-sm relative overflow-hidden"
              >
                <div className="absolute top-0 right-0 p-2 opacity-10">
                  <BarChart3 size={48} className="text-purple-600" />
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="bg-purple-600 p-1 rounded-lg">
                    <BarChart3 size={16} className="text-white" />
                  </div>
                  <p className="text-[11px] font-black uppercase text-purple-700 tracking-wider">Comparativa de Entrega</p>
                </div>
                <p className="text-sm text-purple-900 leading-relaxed font-bold italic z-10 relative">
                  "{comparisonResult || editedData.delivery_comparison}"
                </p>
              </motion.div>
            )}

            {/* Client Info */}
            {!isStockOrPurchased && !treatAsBought && (
              <section className="space-y-3">
              <div className="flex items-center gap-2 text-toyota-red">
                <User size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Datos del Cliente</h3>
              </div>
              <div className="grid grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl">
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold">Nombre</p>
                  {isEditing ? (
                    <input 
                      className="input-field text-sm py-1" 
                      value={editedData.client_name || ''} 
                      onChange={e => setEditedData({...editedData, client_name: e.target.value})}
                    />
                  ) : (
                    <p className="text-sm font-medium">{appraisal.client_name || '-'}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold">Teléfono</p>
                  {isEditing ? (
                    <input 
                      className="input-field text-sm py-1" 
                      value={editedData.client_phone || ''} 
                      onChange={e => setEditedData({...editedData, client_phone: e.target.value})}
                    />
                  ) : (
                    <p className="text-sm font-medium">{appraisal.client_phone || '-'}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold">Email</p>
                  {isEditing ? (
                    <input 
                      className="input-field text-sm py-1" 
                      value={editedData.client_email || ''} 
                      onChange={e => setEditedData({...editedData, client_email: e.target.value})}
                    />
                  ) : (
                    <p className="text-sm font-medium">{appraisal.client_email || '-'}</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold">DNI</p>
                  {isEditing ? (
                    <input 
                      className="input-field text-sm py-1" 
                      value={editedData.client_dni || ''} 
                      onChange={e => setEditedData({...editedData, client_dni: e.target.value})}
                    />
                  ) : (
                    <p className="text-sm font-medium">{appraisal.client_dni || '-'}</p>
                  )}
                </div>
              </div>
            </section>
            )}

            {isStockOrPurchased && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-toyota-red">
                  <Car size={18} />
                  <h3 className="font-bold uppercase text-xs tracking-wider">Datos Principales</h3>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Marca</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs py-1 mt-0.5 uppercase" 
                        value={editedData.car_features?.brand || editedData.brand_model?.split(' ')[0] || ''} 
                        onChange={e => setEditedData({
                          ...editedData,
                          car_features: { ...(editedData.car_features || {}), brand: e.target.value }
                        })}
                      />
                    ) : (
                      <p className="text-sm font-semibold text-gray-800">{editedData.car_features?.brand || editedData.brand_model?.split(' ')[0] || '-'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Modelo</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs py-1 mt-0.5 uppercase" 
                        value={editedData.car_features?.model || editedData.brand_model?.split(' ').slice(1).join(' ') || ''} 
                        onChange={e => setEditedData({
                          ...editedData,
                          car_features: { ...(editedData.car_features || {}), model: e.target.value }
                        })}
                      />
                    ) : (
                      <p className="text-sm font-semibold text-gray-800">{editedData.car_features?.model || editedData.brand_model?.split(' ').slice(1).join(' ') || '-'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Versión</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs py-1 mt-0.5 uppercase" 
                        value={editedData?.trim_level || ''} 
                        onChange={e => setEditedData(prev => prev ? ({ ...prev, trim_level: e.target.value }) : null)}
                        placeholder={getDerivedVersion(editedData || appraisal)}
                      />
                    ) : (
                      <p className="text-sm font-semibold text-gray-800">{editedData?.trim_level || getDerivedVersion(editedData || appraisal) || '-'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Bastidor (VIN)</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs font-mono py-1 mt-0.5" 
                        value={editedData.vin || ''} 
                        onChange={e => setEditedData({ ...editedData, vin: e.target.value })}
                      />
                    ) : (
                      <p className="text-sm font-mono font-semibold text-gray-800">{editedData.vin || '-'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Matrícula</p>
                    {isEditing ? (
                      <>
                        <input
                          className={`input-field text-xs uppercase font-mono py-1 mt-0.5 ${avisoMatricula ? 'border-red-400 ring-1 ring-red-200' : ''}`}
                          value={editedData.plate || ''}
                          onChange={e => setEditedData({ ...editedData, plate: e.target.value.toUpperCase() })}
                        />
                        {avisoMatricula && <p className="text-[10px] text-red-600 font-semibold mt-1 leading-snug">{avisoMatricula}</p>}
                      </>
                    ) : (
                      <p className="text-sm font-mono font-semibold text-gray-800">{editedData.plate || '-'}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Concesionario</p>
                    {isEditing ? (
                      <SelectConcesionario
                        className="input-field text-xs py-1 mt-0.5 uppercase"
                        value={editedData.concesionario}
                        onChange={e => setEditedData({ ...editedData, concesionario: e.target.value })}
                      />
                    ) : (
                      <p className="text-sm font-semibold text-gray-800">{editedData.concesionario ? concesionarioEnMayusculas(editedData.concesionario) : '-'}</p>
                    )}
                  </div>
                  {!(editedData.car_type === 'ALD' || editedData.car_type === 'RENTING' || editedData.username === 'Sistema ALD' || editedData.user_name === 'Sistema ALD') && (
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Creado Por</p>
                      <p className="text-sm font-semibold text-gray-800">{editedData.username || editedData.user_name || 'Sistema ALD'}</p>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Vehicle Info */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-toyota-red">
                <Car size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Detalles del Vehículo</h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 bg-gray-50 p-4 rounded-xl">
                <div className="flex items-center gap-2 col-span-2 md:col-span-3">
                  <Car size={14} className="text-gray-400" />
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Marca y Modelo</p>
                    {isEditing ? (
                      <input 
                        type="text"
                        className="input-field text-sm py-1 w-full uppercase" 
                        value={editedData.brand_model || ''} 
                        onChange={e => setEditedData({...editedData, brand_model: e.target.value})}
                      />
                    ) : (
                      <p className="text-sm font-medium">{appraisal.brand_model || '-'}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Gauge size={14} className="text-gray-400" />
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Kilómetros</p>
                    {isEditing ? (
                      <input 
                        type="number"
                        className="input-field text-sm py-1 w-24" 
                        value={editedData.km === 0 ? '' : (editedData.km || '')} 
                        onChange={e => setEditedData({...editedData, km: e.target.value === '' ? 0 : parseInt(e.target.value) || 0})}
                      />
                    ) : (
                      <p className="text-sm font-medium">{formatoMiles(appraisal.km)} km</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Fuel size={14} className="text-gray-400" />
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Combustible</p>
                    {isEditing ? (
                      <SelectCatalogo catalogo="combustibles" className="input-field text-sm py-1" value={(editedData.fuel || '').toLocaleUpperCase('es-ES')} onChange={e => setEditedData({...editedData, fuel: e.target.value})} />
                    ) : (
                      <p className="text-sm font-medium">{appraisal.fuel}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar size={14} className="text-gray-400" />
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Matriculación</p>
                    {isEditing ? (
                      <input 
                        type="date"
                        className="input-field text-sm py-1" 
                        value={editedData.reg_date} 
                        onChange={e => setEditedData({...editedData, reg_date: e.target.value})}
                      />
                    ) : (
                      <p className="text-sm font-medium">{appraisal.reg_date}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Car size={14} className="text-gray-400" />
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Estado</p>
                    {isEditing ? (
                      <select 
                        className="input-field text-sm py-1" 
                        value={editedData.vehicle_condition || 'Vehiculo Ocasion'} 
                        onChange={e => setEditedData({...editedData, vehicle_condition: e.target.value})}
                      >
                        <option value="Vehiculo Ocasion">Vehículo Ocasión</option>
                        <option value="Vehiculo Nuevo">Vehículo Nuevo</option>
                      </select>
                    ) : (
                      <p className="text-sm font-medium">
                        {appraisal.vehicle_condition === 'Vehiculo Nuevo' ? 'Vehículo Nuevo' : 'Vehículo Ocasión'}
                      </p>
                    )}
                  </div>
                </div>
                <div className="col-span-2 flex items-center gap-2">
                  <Hash size={14} className="text-gray-400" />
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Acabado (Versión)</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-sm py-1 uppercase" 
                        value={editedData?.trim_level || ''} 
                        onChange={e => setEditedData(prev => prev ? ({ ...prev, trim_level: e.target.value }) : null)}
                        placeholder={getDerivedVersion(editedData || appraisal)}
                      />
                    ) : (
                      <p className="text-sm font-medium">{editedData?.trim_level || getDerivedVersion(editedData || appraisal) || '-'}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Hash size={14} className="text-gray-400" />
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Bastidor (VIN)</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs font-mono py-1" 
                        value={editedData.vin} 
                        onChange={e => setEditedData({...editedData, vin: e.target.value})}
                      />
                    ) : (
                      <p className="text-xs font-mono font-medium">{appraisal.vin}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Hash size={14} className="text-gray-400" />
                  <div className="flex-1">
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Código JATO</p>
                    {isEditing ? (
                      <input 
                        className="input-field text-xs font-mono py-1" 
                        value={editedData.jato_id || ''} 
                        onChange={e => setEditedData({...editedData, jato_id: e.target.value})}
                      />
                    ) : (
                      <p className="text-xs font-mono font-medium">{editedData.jato_id || appraisal.jato_id || '-'}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Enriquecimiento Oficial JATO (selector + ficha técnica completa y equipamiento) */}
              {(isVehicleEligibleForJato(editedData || appraisal) || editedData.jato_data || editedData.jato_specs || appraisal.jato_data || appraisal.jato_specs) && (
                <div className="space-y-3 mt-4">
                  {(canEditAll || isEditing) && isVehicleEligibleForJato(editedData || appraisal) && (
                    <JatoSelector
                      vehicle={editedData || appraisal}
                      mode="edit"
                      onApply={async (patch) => {
                        const merged: Appraisal = {
                          ...(editedData || appraisal),
                          ...patch,
                          car_features: {
                            ...((editedData || appraisal).car_features || {}),
                            ...(patch.car_features || {}),
                          },
                        };
                        setEditedData(merged);
                        if (!isEditing && appraisal.id) {
                          await executeUpdate(merged);
                        }
                      }}
                    />
                  )}
                  <JatoTechSheet
                    jatoId={editedData.jato_id || appraisal.jato_id}
                    jatoData={editedData.jato_data || appraisal.jato_data}
                    jatoSpecs={editedData.jato_specs || appraisal.jato_specs}
                    selectedOptionIds={editedData.jato_selected_options || appraisal.jato_selected_options || []}
                    isEditing={isEditing}
                    onToggleOption={(optionId) => {
                      setEditedData((prev) => {
                        if (!prev) return prev;
                        const current = prev.jato_selected_options || [];
                        const next = current.includes(optionId)
                          ? current.filter((id) => id !== optionId)
                          : [...current, optionId];
                        return { ...prev, jato_selected_options: next };
                      });
                    }}
                    onInsertIntoArgument={(summaryText) => {
                      setEditedData((prev) => {
                        if (!prev) return prev;
                        const base = (prev.argumento || '').trim();
                        const nextArg = base ? `${base}\n\n${summaryText}` : summaryText;
                        return { ...prev, argumento: nextArg };
                      });
                      setNotification('Resumen técnico JATO añadido al argumento comercial (recuerda Guardar).');
                      setTimeout(() => setNotification(null), 4000);
                    }}
                  />
                </div>
              )}

              {isStockOrPurchased && (
                <section className="space-y-3 mt-6">
                  <PurchaseLogisticsForm
                    formData={isEditing ? (editedData || appraisal) : appraisal}
                    setFormData={(updater: any) => {
                      // El Estado de la Venta «Reservado» va ligado a la casilla de reserva
                      if (typeof updater === 'function') {
                        setEditedData(prev => prev ? ajustarReservaPorEstado(prev, updater(prev) as Appraisal, user?.id || '') : null);
                      } else {
                        setEditedData(prev => prev ? ajustarReservaPorEstado(prev, { ...prev, ...updater } as Appraisal, user?.id || '') : null);
                      }
                    }}
                    catalogs={catalogs}
                    usersMap={usersMap}
                    usersRolesMap={usersRolesMap}
                    user={user}
                    isEditing={isEditing}
                    showFinancials={true}
                    showSectionTitle={true}
                    seccionRecepcion={appraisal.id ? (
                      <RecepcionCoche
                        coche={{ ...appraisal, ...(editedData || {}) }}
                        ubicaciones={catalogs.ubicaciones}
                        user={user}
                        onGuardado={cambios => {
                          setEditedData(prev => prev ? ({ ...prev, ...cambios } as Appraisal) : prev);
                          onUpdate();
                        }}
                      />
                    ) : undefined}
                  />
                </section>
              )}

              {!isStockOrPurchased && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mt-4">
                    <div 
                      className={`flex items-center gap-2 p-2 bg-white border rounded-lg cursor-pointer transition-colors ${isEditing ? 'hover:border-toyota-red/50' : ''}`}
                      onClick={() => isEditing && setEditedData({...editedData, has_iva: !editedData.has_iva})}
                    >
                      {editedData.has_iva ? <CheckSquare size={16} className="text-toyota-red" /> : <Square size={16} className="text-gray-300" />}
                      <span className="text-xs font-medium">Tiene IVA</span>
                    </div>
                    <div 
                      className={`flex items-center gap-2 p-2 bg-white border rounded-lg cursor-pointer transition-colors ${isEditing ? 'hover:border-toyota-red/50' : ''}`}
                      onClick={() => isEditing && setEditedData({...editedData, publish_in_portals: !editedData.publish_in_portals})}
                    >
                      {editedData.publish_in_portals ? <CheckSquare size={16} className="text-toyota-red" /> : <Square size={16} className="text-gray-300" />}
                      <span className="text-xs font-medium">Publicar en Portales</span>
                    </div>
                    <div 
                      className={`flex items-center gap-2 p-2 bg-white border rounded-lg cursor-pointer transition-colors ${isEditing ? 'hover:border-toyota-red/50' : ''}`}
                      onClick={() => {
                        if (isEditing) {
                          const nextTested = !editedData.tested;
                          setEditedData({
                            ...editedData,
                            tested: nextTested,
                            tested_by: nextTested ? (user?.username || user?.email || 'Usuario') : ''
                          });
                        }
                      }}
                    >
                      {editedData.tested ? <CheckSquare size={16} className="text-toyota-red" /> : <Square size={16} className="text-gray-300" />}
                      <span className="text-xs font-medium">
                        {isEditing ? 'Probado' : `Probado ${editedData.tested_by ? `por ${editedData.tested_by}` : ''}`}
                      </span>
                    </div>

                    <div 
                      className={`flex items-center gap-2 p-2 bg-white border rounded-lg transition-colors ${
                        isEditing 
                          ? (user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador')
                            ? 'cursor-pointer hover:border-toyota-red/50'
                            : 'cursor-not-allowed opacity-60'
                          : ''
                      }`}
                      title={isEditing && !(user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador') ? "Solo disponible para Tasadores, Tasadores-Compradores o Administradores" : ""}
                      onClick={() => {
                        if (isEditing) {
                          if (user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador') {
                            const nextVerified = !editedData.verified;
                            setEditedData({
                              ...editedData,
                              verified: nextVerified,
                              verified_by: nextVerified ? (user?.username || user?.email || 'Usuario') : '',
                              verified_at: nextVerified ? new Date().toISOString() : ''
                            });
                          }
                        }
                      }}
                    >
                      {editedData.verified ? <CheckSquare size={16} className="text-toyota-red" /> : <Square size={16} className="text-gray-300" />}
                      <span className="text-xs font-medium">
                        {isEditing ? 'Verificado' : `Verificado ${editedData.verified_by ? `por ${editedData.verified_by}` : 'NO'}`}
                      </span>
                    </div>
                  </div>

                  {isEditing && editedData.verified && (
                    <div className="mt-3 space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Verificado por</label>
                      <input 
                        type="text" 
                        placeholder="Nombre del verificador..." 
                        className="input-field bg-gray-50 text-gray-500 cursor-not-allowed" 
                        value={editedData.verified_by || ''} 
                        readOnly
                      />
                    </div>
                  )}

                  {isEditing && editedData.tested && (
                    <div className="mt-3 space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Probado por</label>
                      <input 
                        type="text" 
                        placeholder="Nombre del probador..." 
                        className="input-field bg-gray-50 text-gray-500 cursor-not-allowed" 
                        value={editedData.tested_by || ''} 
                        readOnly
                      />
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Dotación */}
            {!isStockOrPurchased && (
              <section className="space-y-4 pt-4 border-t border-gray-100">
                <div className="flex items-center gap-2 text-toyota-red">
                  <ClipboardList size={18} />
                  <h3 className="font-bold uppercase text-xs tracking-wider">Dotación</h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {DOTACION_FIELDS.map(f => {
                    const currentDotacion = editedData.dotacion || INITIAL_DOTACION;
                    const val = currentDotacion[f.key];
                    const isYes = val === true;
                    const isNo = val === false;
                    return (
                      <div key={f.key} className="flex flex-col justify-between p-3 bg-gray-50 border rounded-xl hover:border-gray-200 transition-colors">
                        <span className="text-xs font-semibold text-gray-700 mb-2">{f.label}</span>
                        <div className="flex gap-1.5 self-start">
                          <button
                            type="button"
                            disabled={!isEditing}
                            onClick={() => {
                              if (isEditing) {
                                setEditedData({
                                  ...editedData,
                                  dotacion: {
                                    ...currentDotacion,
                                    [f.key]: true
                                  }
                                });
                              }
                            }}
                            className={`px-3 py-1 text-[11px] font-extrabold rounded-lg transition-colors ${
                              isYes 
                                ? 'bg-emerald-600 text-white shadow-sm font-black' 
                                : 'bg-white text-gray-400 border border-gray-100 hover:bg-gray-100/50'
                            } ${!isEditing ? 'cursor-not-allowed opacity-80' : ''}`}
                          >
                            SÍ
                          </button>
                          <button
                            type="button"
                            disabled={!isEditing}
                            onClick={() => {
                              if (isEditing) {
                                setEditedData({
                                  ...editedData,
                                  dotacion: {
                                    ...currentDotacion,
                                    [f.key]: false
                                  }
                                });
                              }
                            }}
                            className={`px-3 py-1 text-[11px] font-extrabold rounded-lg transition-colors ${
                              isNo 
                                ? 'bg-rose-600 text-white shadow-sm font-black' 
                                : 'bg-white text-gray-400 border border-gray-100 hover:bg-gray-100/50'
                            } ${!isEditing ? 'cursor-not-allowed opacity-80' : ''}`}
                          >
                            NO
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {isStockOrPurchased && (
              <>
                {/* 3. Especificaciones Técnicas */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-toyota-red">
                    <Gauge size={18} />
                    <h3 className="font-bold uppercase text-xs tracking-wider">Especificaciones Técnicas</h3>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha 1ª Matri</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={editedData.reg_date || ''} 
                          onChange={e => setEditedData({ ...editedData, reg_date: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.reg_date || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">4x4</p>
                      {isEditing ? (
                        <select 
                          className="input-field text-xs py-1 mt-0.5"
                          value={editedData.car_features?.is_4x4 ? 'SI' : 'NO'}
                          onChange={e => setEditedData({
                            ...editedData,
                            car_features: { ...(editedData.car_features || {}), is_4x4: e.target.value === 'SI' }
                          })}
                        >
                          <option value="NO">NO</option>
                          <option value="SI">SI</option>
                        </select>
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.car_features?.is_4x4 ? 'SI' : 'NO'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Carrocería</p>
                      {isEditing ? (
                        <SelectCatalogo catalogo="carrocerias" className="input-field text-xs py-1 mt-0.5 uppercase" value={editedData.carroceria || editedData.car_features?.bodytype || ''} onChange={e => setEditedData({ ...editedData, carroceria: e.target.value })} />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.carroceria || editedData.car_features?.bodytype || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Color</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5 uppercase" 
                          value={editedData.color || editedData.car_features?.color || ''} 
                          onChange={e => setEditedData({ ...editedData, color: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.color || editedData.car_features?.color || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Interior</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5 uppercase" 
                          value={editedData.interior || editedData.car_features?.interior_material || ''} 
                          onChange={e => setEditedData({ ...editedData, interior: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.interior || editedData.car_features?.interior_material || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Cambio</p>
                      {isEditing ? (
                        <SelectCatalogo catalogo="cambios" className="input-field text-xs py-1 mt-0.5 uppercase" value={editedData.transmission || editedData.car_features?.transmission || ''} onChange={e => setEditedData({ ...editedData, transmission: e.target.value })} />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.transmission || editedData.car_features?.transmission || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Marchas</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={cleanIntegerSpec(editedData.gears || editedData.car_features?.gears || '')} 
                          onChange={e => setEditedData({ ...editedData, gears: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{formatIntegerSpec(editedData.gears || editedData.car_features?.gears)}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">CV</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={cleanIntegerSpec(editedData.cv || editedData.car_features?.power || '')} 
                          onChange={e => setEditedData({ ...editedData, cv: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{formatIntegerSpec(editedData.cv || editedData.car_features?.power)}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Cilindrada</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={cleanIntegerSpec(editedData.engine_cc || editedData.car_features?.engine_size || '')} 
                          onChange={e => setEditedData({ ...editedData, engine_cc: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{formatIntegerSpec(editedData.engine_cc || editedData.car_features?.engine_size)}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Motor</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5 uppercase" 
                          value={editedData.motor || (editedData.car_features as any)?.motor || ''} 
                          onChange={e => setEditedData({ ...editedData, motor: e.target.value })}
                          placeholder="Ej: 1.5 TSI"
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.motor || (editedData.car_features as any)?.motor || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Puertas</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={cleanIntegerSpec(editedData.doors || editedData.car_features?.doors || '')} 
                          onChange={e => setEditedData({ ...editedData, doors: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{formatIntegerSpec(editedData.doors || editedData.car_features?.doors)}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Plazas</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={cleanIntegerSpec(editedData.seats || editedData.car_features?.seats || '')} 
                          onChange={e => setEditedData({ ...editedData, seats: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{formatIntegerSpec(editedData.seats || editedData.car_features?.seats)}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Kms</p>
                      {isEditing ? (
                        <input 
                          type="number"
                          className="input-field text-xs py-1 mt-0.5" 
                          value={editedData.km || ''} 
                          onChange={e => setEditedData({ ...editedData, km: parseInt(e.target.value) || 0 })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.km ? `${formatoMiles(editedData.km)} km` : '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Combustible</p>
                      {isEditing ? (
                        <SelectCatalogo catalogo="combustibles" className="input-field text-xs py-1 mt-0.5 uppercase" value={editedData.fuel || ''} onChange={e => setEditedData({ ...editedData, fuel: e.target.value })} />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.fuel || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Procedencia</p>
                      {isEditing ? (
                        <input 
                          className="input-field text-xs py-1 mt-0.5" 
                          value={editedData.source || editedData.car_features?.store || ''} 
                          onChange={e => setEditedData({ ...editedData, source: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.source || editedData.car_features?.store || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha ITV</p>
                      {isEditing ? (
                        <input 
                          type="date"
                          className="input-field text-xs py-1 mt-0.5" 
                          value={editedData.itv_date || ''} 
                          onChange={e => setEditedData({ ...editedData, itv_date: e.target.value })}
                        />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.itv_date || '-'}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 5. Estado y Varios */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-toyota-red">
                    <CheckCircle2 size={18} />
                    <h3 className="font-bold uppercase text-xs tracking-wider">Estado y Varios</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-3 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Etiqueta DGT</p>
                      {isEditing ? (
                        <SelectCatalogo catalogo="etiquetas" className="input-field text-xs py-1 mt-0.5" value={editedData.car_features?.environmental_badge || ''} onChange={e => setEditedData({
                            ...editedData,
                            car_features: { ...(editedData.car_features || {}), environmental_badge: e.target.value }
                          })} />
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">{editedData.car_features?.environmental_badge || '-'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Estado Portales</p>
                      {isEditing && isStockOrPurchased ? (
                        <select 
                          className="input-field text-xs py-1 mt-0.5"
                          value={editedData.portal_status || 'No Visible'}
                          onChange={e => setEditedData({ ...editedData, portal_status: e.target.value })}
                        >
                          {(catalogs?.estados_portales && catalogs.estados_portales.length > 0) ? (
                            catalogs.estados_portales.map(ep => (
                              <option key={ep.id} value={ep.name} disabled={!puedeSerVisible && esEstadoVisible(ep.name) && !esEstadoVisible(editedData.portal_status)}>{ep.name}</option>
                            ))
                          ) : (
                            <>
                              <option value="Visible" disabled={!puedeSerVisible && !esEstadoVisible(editedData.portal_status)}>Visible</option>
                              <option value="No Visible">No Visible</option>
                            </>
                          )}
                        </select>
                      ) : null}
                      {isEditing && isStockOrPurchased ? (
                        !puedeSerVisible && (
                          <p className="text-[10px] text-amber-700 font-medium mt-1">
                            {esEstadoVisible(editedData.portal_status)
                              ? 'Sin fotos de exposición: cámbialo a No Visible o sube las fotos.'
                              : 'Sube fotos de exposición para poder ponerlo Visible.'}
                          </p>
                        )
                      ) : (
                        <p className="text-sm font-semibold text-gray-800">
                          {isStockOrPurchased 
                            ? (editedData.portal_status || 'No Visible')
                            : (editedData.status === 'vendido' ? 'Vendido' : editedData.publish_in_portals ? 'Publicado' : 'No Visible')
                          }
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">CarFax / Informe DGT</p>
                      <p className="text-sm font-semibold text-gray-800">
                        {editedData.carfax_data?.pdf_url ? 'Disponible' : 'No disponible'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 6. Registro de Venta */}
                <div className="space-y-3 pt-3 border-t border-gray-100">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-toyota-red">
                      <ShoppingBag size={18} />
                      <h3 className="font-bold uppercase text-xs tracking-wider">Registro de Venta</h3>
                    </div>
                    {!canManageStockSales && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                        Solo lectura
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div 
                        className={`flex items-center gap-3 p-3 bg-indigo-50 rounded-xl border border-indigo-100 shadow-sm transition-all ${
                          canManageStockSales
                            ? 'cursor-pointer hover:shadow-md active:scale-[0.98]'
                            : 'cursor-default opacity-80'
                        }`}
                        onClick={canManageStockSales ? () => {
                            const nextVendido = editedData.status !== 'vendido';
                            if (nextVendido) {
                              // Los datos de la venta se piden en su ventana; el coche queda vendido al guardarla
                              setShowSalesPopup(true);
                            } else {
                              setEditedData({ 
                                ...editedData, 
                                status: 'comprado', 
                                bought: true, 
                                comprado: true, 
                                vendido: false, 
                                sold_date: '',
                                fecha_venta: '',
                                estado_venta: estadoAlDesmarcarVendido(editedData)
                              });
                            }
                        } : undefined}
                      >
                        <div className={`p-2 rounded-lg ${editedData.status === 'vendido' ? 'bg-indigo-600 text-white' : 'bg-white text-gray-400 border'}`}>
                          <ShoppingBag size={20} />
                        </div>
                        <div className="flex-1">
                          <p className="text-xs font-bold uppercase text-indigo-600">Vehículo Vendido</p>
                          <p className="text-[10px] text-indigo-600/60">
                            {canManageStockSales ? 'Marcar el vehículo como vendido' : (editedData.status === 'vendido' ? 'Vehículo marcado como vendido' : 'Disponible en stock')}
                          </p>
                        </div>
                        {editedData.status === 'vendido' ? <CheckSquare size={24} className="text-indigo-600" /> : <Square size={24} className="text-gray-300" />}
                      </div>
                      {editedData.status === 'vendido' && (
                        <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100/50 space-y-2">
                          <div>
                            <label htmlFor="sold_date_input_stock" className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Fecha de Venta</label>
                            <input 
                              id="sold_date_input_stock"
                              type="date" 
                              disabled={!canManageStockSales}
                              className="w-full text-xs bg-white border border-indigo-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-gray-50 disabled:text-gray-600" 
                              value={editedData.sold_date || ''} 
                              onChange={e => canManageStockSales && setEditedData({ ...editedData, sold_date: e.target.value })}
                            />
                          </div>
                          <div className="flex gap-2">
                            <div className="flex-1">
                              <label htmlFor="sale_price_input_stock" className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Precio de Venta (€)</label>
                              {/* Mismo campo (`sale_price`) que el Registro de Venta: se edita en cualquiera de los dos */}
                              <input
                                id="sale_price_input_stock"
                                type="number"
                                step="any"
                                min="0"
                                placeholder="-"
                                disabled={!canManageStockSales}
                                className="w-full text-xs bg-white border border-indigo-200 rounded-lg p-1.5 font-bold focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-gray-50 disabled:text-gray-600"
                                value={Number(editedData?.sale_price) > 0 ? editedData.sale_price : ''}
                                onChange={e => canManageStockSales && setEditedData({ ...editedData, ...precioVentaDesdeInput(e.target.value) })}
                              />
                            </div>
                            <div className="flex-1">
                              <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Tipo Venta</label>
                              <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                {editedData.sale_type || '-'}
                              </div>
                            </div>
                          </div>
                          {(editedData.fecha_factura_venta || editedData.fecha_provisional_circulacion) && (
                            <div className="flex gap-2">
                              {editedData.fecha_factura_venta && (
                                <div className="flex-1">
                                  <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Factura Venta</label>
                                  <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                    {editedData.fecha_factura_venta}
                                  </div>
                                </div>
                              )}
                              {editedData.fecha_provisional_circulacion && (
                                <div className="flex-1">
                                  <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Prov. Circulación</label>
                                  <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                    {editedData.fecha_provisional_circulacion}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                          {canManageStockSales && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setShowSalesPopup(true); }}
                              className="w-full mt-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase rounded-lg transition-colors"
                            >
                              Ver / Editar Registro de Venta
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {/* Reserva Section */}
                    <div className="space-y-2">
                      <div 
                        className={`flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-100 shadow-sm transition-all ${
                          canManageStockSales
                            ? 'cursor-pointer hover:shadow-md active:scale-[0.98]'
                            : 'cursor-default opacity-80'
                        }`}
                        onClick={canManageStockSales ? () => {
                            // Marcar la reserva pone el Estado de la Venta en «Reservado» (y al usuario como Vendedor Reserva);
                            // desmarcarla lo devuelve a «En venta», avisando antes
                            const aviso = editedData.is_reserved ? avisoAlQuitarReserva(editedData) : null;
                            if (aviso) {
                              showCustomAlert('confirm', 'Quitar la reserva', aviso, () => {
                                setEditedData(prev => prev ? marcarReserva(prev, false, user?.username || '') : prev);
                              }, { confirmLabel: 'Quitar reserva', aviso: true });
                              return;
                            }
                            setEditedData(marcarReserva(editedData, !editedData.is_reserved, user?.username || '', user?.id || ''));
                        } : undefined}
                      >
                        <div className={`p-2 rounded-lg ${editedData.is_reserved ? 'bg-amber-600 text-white' : 'bg-white text-gray-400 border'}`}>
                          <CheckCircle2 size={20} />
                        </div>
                        <div className="flex-1">
                          <p className="text-xs font-bold uppercase text-amber-600">Reserva de Coche</p>
                          <p className="text-[10px] text-amber-600/60">Actualizado desde Walcu</p>
                        </div>
                        {editedData.is_reserved ? <CheckSquare size={24} className="text-amber-600" /> : <Square size={24} className="text-gray-300" />}
                      </div>
                      {editedData.is_reserved && (
                        <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-100/50 space-y-2">
                          <div>
                            <label className="text-[9px] font-black uppercase text-amber-700 block mb-1">Fecha de Reserva</label>
                            <input 
                              type="date" 
                              disabled={!canManageStockSales}
                              className="w-full text-xs bg-white border border-amber-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-amber-600 disabled:bg-gray-50 disabled:text-gray-600" 
                              value={editedData.reservation_date || ''} 
                              onChange={e => canManageStockSales && setEditedData({ ...editedData, reservation_date: e.target.value })}
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-black uppercase text-amber-700 block mb-1">Vendedor Reserva</label>
                            <select 
                              disabled={!canManageStockSales}
                              className="w-full text-xs bg-white border border-amber-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-amber-600 disabled:bg-gray-50 disabled:text-gray-600" 
                              value={editedData.reservation_seller_id || ''} 
                              onChange={e => canManageStockSales && setEditedData({ ...editedData, reservation_seller_id: e.target.value })}
                            >
                              <option value="">Selecciona...</option>
                              {usersMap && Object.entries(usersMap).map(([id, name]) => (
                                <option key={id} value={id}>{name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[9px] font-black uppercase text-amber-700 block mb-1">Foto Comprobante</label>
                            {canManageStockSales ? (
                              <FotoComprobante
                                etiqueta="comprobante de pago"
                                url={editedData.reservation_receipt_url || ''}
                                onChange={url => setEditedData({ ...editedData, reservation_receipt_url: url })}
                              />
                            ) : editedData.reservation_receipt_url ? (
                              <a
                                href={editedData.reservation_receipt_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-amber-700 underline font-medium"
                              >
                                Ver comprobante de pago
                              </a>
                            ) : null}
                            {!editedData.reservation_receipt_url && (
                              <p className="text-[10px] text-amber-700 font-medium mt-1">Falta el comprobante de pago de la reserva.</p>
                            )}
                          </div>
                          <label className={`flex items-center gap-2 p-2 bg-white border border-amber-200 rounded-lg ${canManageStockSales ? 'cursor-pointer' : 'cursor-default opacity-80'}`}>
                            <input
                              type="checkbox"
                              disabled={!canManageStockSales}
                              className="w-4 h-4 accent-amber-600"
                              checked={!!editedData.facilitea}
                              onChange={e => canManageStockSales && setEditedData({ ...editedData, facilitea: e.target.checked })}
                            />
                            <span className="text-xs font-bold text-amber-800">Facilitea</span>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Publicación y Portales: plantilla y argumento comercial, para cualquier coche */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-toyota-red border-b border-gray-100 pb-2">
                <FileText size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Publicación y Portales</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-100">
                <div className="md:col-span-1">
                  <p className="text-[10px] text-gray-400 uppercase font-bold mb-1">Plantilla de Arg.</p>
                  {isEditing ? (
                    <select
                      aria-label="Plantilla de argumento"
                      className="input-field text-sm py-1.5"
                      value={editedData.argumento_marca || ''}
                      onChange={e => {
                        const marca = e.target.value;
                        // Elegir plantilla pone su texto, que luego se puede retocar
                        setEditedData({ ...editedData, argumento_marca: marca, argumento: marca ? (plantillasArgumento[marca] || '') : editedData.argumento });
                      }}
                    >
                      <option value="">Selecciona...</option>
                      {MARCAS_ARGUMENTO.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : (
                    <p className="text-sm font-semibold text-gray-800">{editedData.argumento_marca || '-'}</p>
                  )}
                </div>
                <div className="md:col-span-3">
                  <p className="text-[10px] text-gray-400 uppercase font-bold mb-1">Argumento Comercial</p>
                  {isEditing ? (
                    <textarea
                      aria-label="Argumento comercial"
                      className="input-field min-h-[140px] text-xs leading-relaxed"
                      value={editedData.argumento || ''}
                      onChange={e => setEditedData({ ...editedData, argumento: e.target.value })}
                      placeholder="Elige una plantilla o escribe el argumento de venta..."
                    />
                  ) : (
                    <p className="text-xs text-gray-700 whitespace-pre-line leading-relaxed">{editedData.argumento || '-'}</p>
                  )}
                </div>
              </div>
            </section>

            {/* Photos */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-2">
                <div className="flex items-center gap-2 text-toyota-red">
                  <ClipboardList size={18} />
                  <h3 className="font-bold uppercase text-xs tracking-wider">Registro Fotográfico</h3>
                </div>
                
                <div className="flex flex-wrap items-center gap-2">
                  <div className="bg-gray-100 p-0.5 rounded-lg flex border border-gray-200">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePhotoTab('originals');
                        setShowOnlyMaquetadas(false);
                      }}
                      className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded transition-all cursor-pointer ${activePhotoTab === 'originals' ? 'bg-white text-gray-950 shadow-xs' : 'text-gray-500 hover:text-gray-800'}`}
                    >Fotos Tasación</button>
                                        
                    <button
                      type="button"
                      onClick={() => {
                        setActivePhotoTab('exposition');
                        setShowOnlyMaquetadas(false);
                      }}
                      className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded transition-all cursor-pointer ${activePhotoTab === 'exposition' ? 'bg-indigo-600 text-white shadow-xs' : 'text-gray-500 hover:text-indigo-800'}`}
                    >Fotos Exposición</button>

                    {!isStockOrPurchased && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePhotoTab('damages');
                        }}
                        className={`px-2.5 py-1 text-[9px] font-bold uppercase rounded transition-all flex items-center gap-1 cursor-pointer ${activePhotoTab === 'damages' ? 'bg-amber-600 text-white shadow-xs' : 'text-gray-500 hover:text-amber-700'}`}
                      >
                        <AlertCircle size={10} /> Fotos de Daños
                      </button>
                    )}
                  </div>
                  
                  {(canEditAll) && (
                    <div className="relative">
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        id="upload-multiple-photos"
                        onChange={handleUploadMultiple}
                        disabled={isClassifying}
                      />
                      <label
                        htmlFor="upload-multiple-photos"
                        className={`text-[10px] font-bold uppercase px-2 py-1 rounded transition-colors cursor-pointer flex items-center gap-1
                          ${isClassifying 
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                            : 'text-toyota-red bg-red-50 hover:bg-red-100'
                          }`}
                      >
                        {isClassifying ? (
                          <>
                            <Loader2 size={12} className="animate-spin" /> Procesando IA...
                          </>
                        ) : activePhotoTab === 'exposition' ? (
                          <>
                            <Camera size={12} /> Subir Fotos Exposición
                          </>
                        ) : (
                          <>
                            <Camera size={12} /> Subir múltiples (Auto-IA)
                          </>
                        )}
                      </label>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleDownloadExpositionZip}
                    className="text-[10px] font-bold uppercase px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer flex items-center gap-1 shadow-xs"
                    title="Descargar todas las fotos de exposición en ZIP"
                  >
                    <Download size={12} /> Descargar ZIP Exposición
                  </button>
                  
                  {!isStockOrPurchased && (
                    <button 
                      onClick={() => setShowComparison(!showComparison)}
                      className="text-[10px] font-bold uppercase text-toyota-red bg-red-50 px-2 py-1 rounded hover:bg-red-100 transition-colors cursor-pointer"
                    >
                      {showComparison ? 'Cerrar Inspección' : 'Nueva Inspección (Comparar)'}
                    </button>
                  )}
                </div>
              </div>

              {activePhotoTab === 'exposition' && displayPhotos.length > 0 && (canEditAll || canMaquetar) && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Fotos de Exposición ({displayPhotos.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteAllMaquetadas}
                    className="px-2.5 py-1 text-[10px] font-black uppercase text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={11} />
                    <span>Borrar todas</span>
                  </button>
                </div>
              )}

              {showComparison ? (
                <div className="bg-gray-50 p-4 rounded-xl space-y-4 border border-dashed border-toyota-red/20 shadow-inner">
                  <p className="text-[10px] font-bold text-toyota-red uppercase mb-2">📸 Resube las fotos estandarizadas para comparar cambios:</p>
                  <PhotoModule 
                    appraisalId={appraisal.id} 
                    photos={newInspectionPhotos} 
                    setPhotos={setNewInspectionPhotos} 
                    userRole={user?.role} 
                    brandModel={editedData.brand_model} 
                    tipoTasacion={editedData.tipo_tasacion || appraisal.tipo_tasacion || (isStockOrPurchased ? 'Compra' : 'Retoma')}
                  />
                  <div className="flex flex-col gap-3">
                    <button 
                      onClick={handleCompare}
                      disabled={comparisonLoading}
                      className="btn-primary w-full flex items-center justify-center gap-2 py-3"
                    >
                      {comparisonLoading ? <Loader2 className="animate-spin" size={18} /> : <BarChart3 size={18} />}
                      Comparar con Estado Original
                    </button>
                    {comparisonResult && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-white p-4 rounded-xl border-l-4 border-toyota-red shadow-sm"
                      >
                        <p className="text-[10px] font-black uppercase text-gray-400 mb-1">Resultado de la IA:</p>
                        <p className="text-sm text-gray-700 leading-relaxed font-medium">"{comparisonResult}"</p>
                      </motion.div>
                    )}
                  </div>
                </div>
              ) : activePhotoTab === 'damages' ? (
                <div className="space-y-4">
                  <DamagePhotosModule appraisalId={appraisal.id} 
                    readOnly={!canEditAll}
                    damagePhotos={editedData?.damage_photos || []}
                    checklist={ensureChecklist(editedData?.checklist || appraisal.checklist)}
                    onPhotosChanged={async (newPhotos, updatedChecklist) => {
                      if (!editedData) return;
                      
                      const updatedEditedData = {
                        ...editedData,
                        damage_photos: newPhotos,
                        checklist: updatedChecklist
                      };
                      setEditedData(updatedEditedData);

                      // Also save immediately to Firestore in the AppraisalDetailsModal
                      const appraisalRef = doc(db, recordCol, appraisal.id);
                      await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
                        damage_photos: newPhotos,
                        checklist: updatedChecklist,
                        updated_at: new Date()
                      })));
                      
                      onUpdate();
                    }}
                    showCustomAlert={(type, title, msg) => {
                      showCustomAlert(type, title, msg);
                    }}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {displayPhotos.map((photo, idx) => {
                    const maq = editedData?.maquetadas?.find(m => m.originalPhotoId === photo.id);
                    const isPhotoMaquetada = !!maq;
                    const displayUrl = showOnlyMaquetadas ? maq?.url : photo.url;
                    const isUploading = photoUploadingId === photo.id;
                    
                    return (
                      <div 
                        key={`modal-photo-${appraisal.id || 'curr'}-${photo.id || idx}-${idx}`} 
                        className={`relative aspect-video rounded-lg overflow-hidden border transition-all duration-300 bg-gray-100 border-gray-150
                          ${(showOnlyMaquetadas && isPhotoMaquetada) ? 'border-emerald-500/50 shadow-sm shadow-emerald-500/5 bg-emerald-50/5' : ''}
                        `}
                      >
                        {isUploading ? (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-gray-50 text-gray-500 gap-1.5">
                            <Loader2 size={20} className="animate-spin text-toyota-red" />
                            <span className="text-[7px] font-bold uppercase text-gray-400">Procesando...</span>
                          </div>
                        ) : displayUrl ? (
                          <div 
                            className="w-full h-full relative group cursor-pointer"
                            onClick={() => setExpandedPhoto(displayUrl)}
                          >
                            <img 
                              src={displayUrl} 
                              alt={photo.label} 
                              className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" 
                              referrerPolicy="no-referrer"
                            />
                            
                            {/* Edit action overlay */}
                            {(canEditAll) && (
                              <div className="absolute inset-0 bg-black/25 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                {activePhotoTab === 'exposition' && idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSetExpositionPortada(photo);
                                    }}
                                    className="p-1.5 bg-white text-amber-600 rounded-full hover:bg-amber-500 hover:text-white transition-colors cursor-pointer shadow-sm"
                                    title="Marcar como Portada (#01)"
                                  >
                                    <Star size={14} />
                                  </button>
                                )}
                                <label 
                                  htmlFor={`replace-input-${photo.id}`}
                                  className="p-1.5 bg-white text-gray-800 rounded-full hover:bg-toyota-red hover:text-white transition-colors cursor-pointer shadow-sm"
                                  title="Sustituir Foto"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Camera size={14} />
                                </label>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClearPhoto(photo.id);
                                  }}
                                  className="p-1.5 bg-white text-gray-800 rounded-full hover:bg-red-600 hover:text-white transition-colors cursor-pointer shadow-sm"
                                  title="Eliminar Foto"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            )}

                            {/* Cover badge in Exposition tab */}
                            {activePhotoTab === 'exposition' && (idx === 0 || esPortada(photo)) && (
                              <div className="absolute top-1.5 left-1.5 bg-amber-500 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded shadow flex items-center gap-0.5 z-10 select-none">
                                <Star size={8} fill="currentColor" />
                                <span>PORTADA</span>
                              </div>
                            )}

                            {/* Always visible action buttons for mobile touch devices when editing */}
                            {(canEditAll) && (
                              <div className="absolute top-1 right-1 flex items-center gap-1 group-hover:hidden">
                                <label 
                                  htmlFor={`replace-input-${photo.id}`}
                                  className="p-1 bg-white/90 text-gray-800 rounded hover:bg-toyota-red hover:text-white transition-colors cursor-pointer shadow-xs"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Camera size={10} />
                                </label>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClearPhoto(photo.id);
                                  }}
                                  className="p-1 bg-white/90 text-red-600 rounded hover:bg-red-600 hover:text-white transition-colors cursor-pointer shadow-xs"
                                >
                                  <Trash2 size={10} />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <label 
                            htmlFor={`replace-input-${photo.id}`}
                            className="w-full h-full flex flex-col items-center justify-center border-2 border-dashed border-gray-300 rounded-lg hover:border-toyota-red/40 hover:bg-red-50/5 transition-all duration-300 cursor-pointer p-2 text-center"
                          >
                            <Camera size={16} className="text-gray-400 mb-1" />
                            <span className="text-[8px] text-gray-500 font-bold uppercase block leading-tight">{photo.label}</span>
                            <span className="text-[6px] text-gray-400 font-medium block mt-0.5">Haga clic para subir</span>
                          </label>
                        )}

                        <input 
                          type="file" 
                          id={`replace-input-${photo.id}`}
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleReplacePhoto(photo.id, e)}
                        />
                        
                        {/* Sparkles / status pill */}
                        {isPhotoMaquetada && (
                          <div className={`absolute top-1.5 left-1.5 text-[8px] font-black uppercase px-1.5 py-0.5 rounded shadow flex items-center gap-0.5 z-10 select-none
                            ${showOnlyMaquetadas ? 'bg-emerald-600 text-white animate-pulse' : 'bg-gray-900/80 text-emerald-350 backdrop-blur-xs'}
                          `}>
                            <Sparkles size={8} /> 
                            <span>{showOnlyMaquetadas ? 'MAQUETADA' : 'MAQUETADA DISPONIBLE'}</span>
                          </div>
                        )}
                        
                        <div className="absolute bottom-0 left-0 w-full bg-black/50 p-1">
                          <p className="text-[8px] text-white truncate font-bold uppercase">{photo.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Sección de Fotos de Maquetación de Stock (solo vehículos comprados o en stock) */}
            {canMaquetar && (isStockOrPurchased || treatAsBought) && (
              <section className="space-y-4 border-t border-gray-100 pt-6">
                <div className="flex items-center gap-2 text-emerald-600">
                  <Layers size={18} className="text-emerald-500" />
                  <h3 className="font-bold uppercase text-xs tracking-wider text-emerald-700">Fotos de Maquetación de Stock (Catálogo de Exposición)</h3>
                </div>

                <p className="text-[10px] text-gray-500 leading-relaxed font-semibold">
                  Asigna las fotos de estudio oficiales para el catálogo comercial del vehículo. La foto principal siempre mostrará la diagonal delantera derecha con la matrícula configurada.
                </p>

                {/* Opción de Cargar Fotos de Stock Oficiales */}
                <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Layers size={20} />
                    </div>
                    <div>
                      <h4 className="text-xs font-black uppercase text-gray-900 tracking-tight">
                        Fotos de Stock Oficiales
                      </h4>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsStockPhotosModalOpen(true)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Layers size={14} />
                    <span>Seleccionar Fotos de Stock</span>
                  </button>
                </div>
              </section>
            )}

            {/* Checklist */}
            {!isStockOrPurchased && (
              <section className="space-y-3">
              <div className="flex items-center gap-2 text-toyota-red">
                <CheckCircle2 size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Estado y Daños</h3>
              </div>
              <div className="grid grid-cols-1 gap-6">
                {isEditing ? (
                  <div className="space-y-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
                    <div>
                      <p className="text-[10px] text-gray-500 uppercase font-bold mb-2">Estado Mecánico / Eléctrico</p>
                      <div className="grid grid-cols-2 gap-2 bg-white p-3 rounded-lg border">
                        {['engine', 'clutch', 'gearbox', 'brakes', 'steering', 'lights', 'ac', 'battery'].map((key, i) => (
                          <label key={`chk-edit-mech-${key}-${i}`} className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                            <input 
                              type="checkbox" 
                              checked={editedData?.checklist?.mechanical?.[key] || false}
                              onChange={e => {
                                const currentChk = ensureChecklist(editedData?.checklist);
                                setEditedData({
                                  ...editedData,
                                  checklist: {
                                    ...currentChk,
                                    mechanical: {
                                      ...(currentChk.mechanical || {}),
                                      [key]: e.target.checked
                                    }
                                  }
                                });
                              }}
                              className="w-4 h-4 accent-toyota-red rounded"
                            />
                            {CHECKLIST_LABELS[key] || key}
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-500 uppercase font-bold mb-2">Carrocería e Interior</p>
                      <div className="grid grid-cols-2 gap-2 bg-white p-3 rounded-lg border">
                        {['windshield', 'seats', 'paint', 'dents', 'scratches', 'mirrors'].map((key, i) => (
                          <label key={`chk-edit-body-${key}-${i}`} className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                            <input 
                              type="checkbox" 
                              checked={editedData?.checklist?.bodywork?.[key] || false}
                              onChange={e => {
                                const currentChk = ensureChecklist(editedData?.checklist);
                                setEditedData({
                                  ...editedData,
                                  checklist: {
                                    ...currentChk,
                                    bodywork: {
                                      ...(currentChk.bodywork || {}),
                                      [key]: e.target.checked
                                    }
                                  }
                                });
                              }}
                              className="w-4 h-4 accent-toyota-red rounded"
                            />
                            {CHECKLIST_LABELS[key] || key}
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Tires status sliders inside edit mode */}
                    <div className="space-y-2 border-t pt-4">
                      <p className="text-[10px] text-gray-500 uppercase font-bold">Estado de Neumáticos (% de vida útil)</p>
                      <div className="grid grid-cols-2 gap-4 bg-white p-3 rounded-lg border">
                        {(['frontLeft', 'frontRight', 'rearLeft', 'rearRight'] as const).map((wheel) => (
                          <div key={`edit-tire-${wheel}`} className="space-y-1">
                            <label className="text-[9px] font-bold uppercase text-gray-400 block">
                              {wheel === 'frontLeft' ? 'Delantero Izq.' : 
                               wheel === 'frontRight' ? 'Delantero Der.' :
                               wheel === 'rearLeft' ? 'Trasero Izq.' : 'Trasero Der.'}
                            </label>
                            <input 
                              type="range" 
                              min="0" 
                              max="100" 
                              value={editedData?.checklist?.tires?.[wheel] ?? 100}
                              onChange={(e) => {
                                const currentChk = ensureChecklist(editedData?.checklist);
                                setEditedData({
                                  ...editedData,
                                  checklist: {
                                    ...currentChk,
                                    tires: {
                                      ...(currentChk.tires || { frontLeft: 100, frontRight: 100, rearLeft: 100, rearRight: 100 }),
                                      [wheel]: parseInt(e.target.value) || 0
                                    }
                                  }
                                });
                              }}
                              className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-toyota-red"
                            />
                            <div className="flex justify-between text-[8px] font-bold text-gray-400 font-mono">
                              <span>0% (Para tirar)</span>
                              <span className={
                                (editedData?.checklist?.tires?.[wheel] ?? 100) > 70 ? 'text-green-600' :
                                (editedData?.checklist?.tires?.[wheel] ?? 100) > 30 ? 'text-orange-500' :
                                'text-toyota-red'
                              }>
                                {(editedData?.checklist?.tires?.[wheel]) ?? 100}%
                              </span>
                              <span>100% (Nuevo)</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Interactive Damage diagram inside edit mode */}
                    <div className="space-y-2 border-t pt-4">
                      <p className="text-[10px] text-gray-500 uppercase font-bold">Diagrama de Daños</p>
                      <div className="bg-white p-3 rounded-lg border">
                        <DamageDiagram 
                          damages={editedData?.checklist?.bodywork_damages || []} 
                          setDamages={(newDamages) => {
                            const currentChk = ensureChecklist(editedData?.checklist);
                            setEditedData({
                              ...editedData,
                              checklist: {
                                ...currentChk,
                                bodywork_damages: newDamages
                              }
                            });
                          }} 
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Mecánica / Carrocería</p>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries({ ...(appraisal.checklist?.mechanical || {}), ...(appraisal.checklist?.bodywork || {}) })
                          .filter(([_, value]) => value)
                          .map(([key], idx) => (
                            <span key={`chk-view-${key}-${idx}`} className="bg-red-50 text-toyota-red text-[10px] px-2.5 py-1 rounded-full border border-red-100 font-medium">
                              {CHECKLIST_LABELS[key] || key}
                            </span>
                          ))}
                        {Object.entries({ ...(appraisal.checklist?.mechanical || {}), ...(appraisal.checklist?.bodywork || {}) })
                          .filter(([_, value]) => value).length === 0 && (
                          <p className="text-xs text-gray-400 italic">Sin incidencias marcadas</p>
                        )}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Daños en Carrocería (Diagrama)</p>
                      <div className="flex flex-wrap gap-1">
                        {appraisal.checklist?.bodywork_damages?.map((damage, index) => (
                          <span key={`damage-badge-${damage || 'nil'}-${index}`} className="bg-orange-50 text-orange-700 text-[10px] px-2.5 py-1 rounded-full border border-orange-100 font-medium font-mono font-bold">
                            {ZONE_LABELS[damage] || damage}
                          </span>
                        ))}
                        {(!appraisal.checklist?.bodywork_damages || appraisal.checklist.bodywork_damages.length === 0) && (
                          <p className="text-xs text-gray-400 italic">Sin daños exteriores</p>
                        )}
                      </div>
                    </div>

                    {/* Tires status read-only inside view mode */}
                    <div className="space-y-2 md:col-span-2 border-t pt-2">
                      <p className="text-[10px] text-gray-400 uppercase font-bold font-black">Estado de Neumáticos (% de vida útil)</p>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-gray-50 p-3 rounded-xl border border-gray-100">
                        {(['frontLeft', 'frontRight', 'rearLeft', 'rearRight'] as const).map((wheel) => (
                          <div key={`view-tire-${wheel}`} className="space-y-1">
                            <p className="text-[9px] font-bold uppercase text-gray-400 leading-none">
                              {wheel === 'frontLeft' ? 'Delantero Izq.' : 
                               wheel === 'frontRight' ? 'Delantero Der.' :
                               wheel === 'rearLeft' ? 'Trasero Izq.' : 'Trasero Der.'}
                            </p>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full transition-all ${
                                    (appraisal.checklist?.tires?.[wheel] ?? 100) > 70 ? 'bg-green-500' :
                                    (appraisal.checklist?.tires?.[wheel] ?? 100) > 30 ? 'bg-orange-500' :
                                    'bg-toyota-red'
                                  }`}
                                  style={{ width: `${appraisal.checklist?.tires?.[wheel] ?? 100}%` }} 
                                />
                              </div>
                              <span className={`text-[10px] font-black ${
                                (appraisal.checklist?.tires?.[wheel] ?? 100) > 70 ? 'text-green-600' :
                                (appraisal.checklist?.tires?.[wheel] ?? 100) > 30 ? 'text-orange-500' :
                                'text-toyota-red'
                              }`}>{appraisal.checklist?.tires?.[wheel] ?? 100}%</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-4">
                <p className="text-[10px] text-gray-400 uppercase font-bold mb-1">Observaciones del Vehículo</p>
                {isEditing ? (
                  <textarea 
                    className="input-field text-xs h-20 resize-none" 
                    value={editedData?.checklist?.observations || ''}
                    onChange={e => {
                      const currentChk = ensureChecklist(editedData?.checklist);
                      setEditedData({
                        ...editedData,
                        checklist: { ...currentChk, observations: e.target.value }
                      });
                    }}
                  />
                ) : (
                  <p className="text-xs bg-gray-50 p-2 rounded-lg italic">
                    {appraisal.checklist?.observations || 'Sin observaciones adicionales'}
                  </p>
                )}
              </div>
            </section>
            )}
            {!isStockOrPurchased && canSeePrice && (canEditPrice || isEditing) && appraisal.car_type !== 'RENTING' && (
              <section className="space-y-4 pt-4 border-t">
                <div className="flex items-center gap-2 text-toyota-red">
                  <Save size={18} />
                  <h3 className="font-bold uppercase text-xs tracking-wider">Valoración y Oferta</h3>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  
                  {!treatAsBought && (
                    <>
                      <div>
                        <p className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Vendedor (Creador)</p>
                        <p className="text-sm font-medium">
                          {(appraisal.userId && usersMap[appraisal.userId]) || (appraisal.user_id && usersMap[appraisal.user_id]) || appraisal.user_name || appraisal.username || 'Sistema'}
                        </p>
                      </div>
                      <div>
                        <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Tasador Asignado</label>
                        {isEditing || canEditPrice ? (
                          <select 
                            className="input-field text-xs" 
                            value={editedData.appraiser_id || ''} 
                            onChange={e => setEditedData({...editedData, appraiser_id: e.target.value || null})}
                          >
                            <option value="">Sin asignar</option>
                            {allTasadores.map((t, idx) => (
                              <option key={`tasador-option-${t.id || idx}-${idx}`} value={t.id}>{t.username}</option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-sm font-medium">
                            {allTasadores.find(t => String(t.id) === String(appraisal.appraiser_id))?.username || appraisal.appraiser_name || 'No asignado'}
                          </p>
                        )}
                      </div>

                      {/* AI Valuation Advisor */}
                      {editedData.car_type !== 'RENTING' && (
                      <div className="col-span-2 bg-gradient-to-br from-indigo-50 to-indigo-100/60 p-4 rounded-xl border border-indigo-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-indigo-800">
                        <Sparkles size={18} className="text-indigo-600 animate-pulse" />
                        <h4 className="font-bold text-xs uppercase tracking-wider">Tasación Recomendada con IA</h4>
                      </div>
                      <span className="text-[10px] font-bold bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded-full uppercase">
                        Tiempo Real (Google Search)
                      </span>
                    </div>
                    
                    <p className="text-xs text-indigo-950/75 leading-relaxed">
                      Analiza ofertas reales activas en el mercado español del vehículo usado para este {editedData.brand_model} acabado "{editedData.trim_level || 'Estándar'}" de {editedData.reg_date?.split('-')[0] || ''} con {editedData.km?.toLocaleString()} km.
                    </p>

                    {recommendationError && (
                      <div className="p-3 bg-red-50 rounded-lg text-xs text-red-600 border border-red-200">
                        {recommendationError}
                      </div>
                    )}

                    {marketRecommendation ? (
                      <div className="bg-white p-3 rounded-lg border border-indigo-100 space-y-3 shadow-sm">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-gray-50 p-2 rounded">
                            <p className="text-[9px] text-gray-400 font-bold uppercase">Mín. Público</p>
                            <p className="text-sm font-semibold text-gray-700">{formatoMiles(marketRecommendation.retailMin)} €</p>
                          </div>
                          <div className="bg-indigo-50/50 p-2 rounded border border-indigo-100/50">
                            <p className="text-[9px] text-indigo-400 font-bold uppercase">Medio Público</p>
                            <p className="text-sm font-bold text-indigo-700">{formatoMiles(marketRecommendation.marketAverage)} €</p>
                          </div>
                          <div className="bg-gray-50 p-2 rounded">
                            <p className="text-[9px] text-gray-400 font-bold uppercase">Máx. Público</p>
                            <p className="text-sm font-semibold text-gray-700">{formatoMiles(marketRecommendation.retailMax)} €</p>
                          </div>
                        </div>

                        <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[9px] text-indigo-500 font-bold uppercase">Oferta Compra Recomendada</p>
                            <p className="text-lg font-extrabold text-indigo-900">{formatoMiles(marketRecommendation.recommendedOffer)} €</p>
                          </div>
                          <button
                            type="button"
                            onClick={applyRecommendedOffer}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 shadow"
                          >
                            <TrendingUp size={14} />
                            Aplicar Oferta
                          </button>
                        </div>

                        <div className="text-xs leading-relaxed border-t border-indigo-100 pt-2.5 space-y-1.5 bg-indigo-50/60 p-3 rounded-lg">
                          <p className="font-bold text-indigo-900 flex items-center gap-1.5 text-xs">
                            <Sparkles size={14} className="text-indigo-600" />
                            Explicación / Justificación del Precio Recomendado (IA):
                          </p>
                          <p className="text-xs text-indigo-950/85 whitespace-pre-line leading-relaxed">{marketRecommendation.reasoning}</p>
                        </div>

                        {marketRecommendation.sources && marketRecommendation.sources.length > 0 && (
                          <div className="space-y-1 border-t pt-2">
                            <p className="text-[10px] font-bold text-gray-600 uppercase">Referencias reales encontradas:</p>
                            <div className="space-y-1.5 max-h-[120px] overflow-y-auto">
                              {marketRecommendation.sources.map((src, i) => (
                                <a
                                  key={`src-${i}`}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center justify-between bg-gray-50 hover:bg-indigo-50/50 p-1.5 rounded text-[11px] text-indigo-600 hover:text-indigo-900 font-medium transition-colors border border-gray-100"
                                >
                                  <span className="truncate max-w-[180px] text-neutral-700">{src.title}</span>
                                  <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-[10px] text-indigo-700">
                                    {src.price || "Ver anuncio"} <ExternalLink size={10} />
                                  </span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Feedback & Calibration Buttons */}
                        <div className="flex gap-2 items-center justify-between border-t border-gray-100 pt-2.5 mt-2">
                          <span className="text-[10px] text-gray-400 font-extrabold uppercase tracking-wide">¿Es correcta la valoración?</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={handleValuationLike}
                              className={`p-1.5 px-3 rounded-lg border transition-all flex items-center gap-1 shadow-sm ${
                                feedbackStatus === 'like'
                                  ? 'bg-emerald-500 border-emerald-600 text-white font-bold scale-105 animate-pulse'
                                  : 'bg-white border-gray-200 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50/50 hover:border-emerald-100'
                              }`}
                              title="La tasación es correcta/buena"
                            >
                              <ThumbsUp size={12} />
                              <span className="text-[9px] font-black uppercase">SÍ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFeedbackPopupOpen(true)}
                              className={`p-1.5 px-3 rounded-lg border transition-all flex items-center gap-1 shadow-sm ${
                                feedbackStatus === 'dislike'
                                  ? 'bg-red-500 border-red-600 text-white font-bold scale-105'
                                  : 'bg-white border-gray-200 text-gray-400 hover:text-red-600 hover:bg-red-50/50 hover:border-red-100'
                              }`}
                              title="La tasación es incorrecta/mala"
                            >
                              <ThumbsDown size={12} />
                              <span className="text-[9px] font-black uppercase">NO</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={handleMarketValuation}
                        disabled={recommendationLoading}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs px-4 py-2 rounded-lg transition-colors flex items-center gap-2 select-none shadow disabled:opacity-50"
                      >
                        {recommendationLoading ? (
                          <>
                            <Loader2 className="animate-spin text-white" size={14} />
                            <span>Buscando en portales de internet...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles size={14} />
                            <span>{marketRecommendation ? 'Volver a Consultar IA' : 'Recomendar Precio con IA (Internet)'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  )}

                  {/* CARFAX / TecDoc Section */}
                  {canSeeCarfax && (
                    <div className="col-span-2 my-2">
                      <CarfaxModule 
                        appraisal={editedData || appraisal}
                        carfaxData={editedData?.carfax_data || appraisal.carfax_data}
                        onUpdateCarfaxData={async (newCarfaxData) => {
                          setEditedData({
                            ...editedData,
                            carfax_data: newCarfaxData
                          });

                          if (appraisal.id) {
                            try {
                              const appraisalRef = doc(db, recordCol, appraisal.id);
                              await updateDoc(appraisalRef, conHistorico(removeUndefinedDeep({
                                carfax_data: newCarfaxData,
                                updated_at: new Date()
                              })));
                              onUpdate();
                            } catch (e) {
                              console.warn("Could not save carfax_data directly to Firestore appraisal doc:", e);
                            }
                          }
                        }}
                        isEditing={isEditing}
                        showCustomAlert={showCustomAlert}
                      />
                    </div>
                  )}
                  </>
                  )}

                  <div className="col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div 
                        data-testid="toggle-vehiculo-comprado"
                        className="flex items-center gap-3 p-3 bg-red-50 rounded-xl cursor-pointer border border-red-100 shadow-sm hover:shadow-md transition-all active:scale-[0.98]" 
                        onClick={() => {
                            const nextBought = !editedData.bought;
                            let nextStatus = editedData.status;
                            let nextBoughtDate = editedData.bought_date;
                            let nextCarType = editedData.car_type || appraisal?.car_type;
                            if (nextBought) {
                              // Los datos de compra (sociedad incluida) se piden en su ventana; el coche queda
                              // comprado al guardarla, no al pulsar el check
                              setShowCRMPopup(true);
                              return;
                            } else {
                              nextBoughtDate = '';
                              if (nextCarType === 'COMPRA' && (editedData.tipo_tasacion === 'Retoma' || appraisal?.tipo_tasacion === 'Retoma')) {
                                nextCarType = 'TASACION';
                              }
                              if ((editedData.valuation_data?.finalOffer || 0) > 0) {
                                nextStatus = 'tasado';
                              } else {
                                nextStatus = 'pendiente_tasar';
                              }
                            }
                            setEditedData({ ...editedData, bought: nextBought, status: nextStatus, car_type: nextCarType, bought_date: nextBoughtDate, from_tasacion: true, origin_tab: 'tasaciones' });
                        }}
                      >
                        <div className={`p-2 rounded-lg ${editedData.bought ? 'bg-toyota-red text-white' : 'bg-white text-gray-400 border'}`}>
                          <ShoppingCart size={20} />
                        </div>
                        <div className="flex-1">
                          <p className="text-xs font-bold uppercase text-toyota-red">Vehículo Comprado</p>
                          <p className="text-[10px] text-red-600/60">Activar para rellenar campos adicionales</p>
                        </div>
                        {editedData.bought ? <CheckSquare size={24} className="text-toyota-red" /> : <Square size={24} className="text-gray-300" />}
                      </div>
                      {editedData.bought && (
                        <div className="p-2 bg-red-50/50 rounded-xl border border-red-100/50">
                          <label htmlFor="bought_date_input" className="text-[9px] font-black uppercase text-red-700 block mb-1">Fecha de Compra</label>
                          <input 
                            id="bought_date_input"
                            type="date" 
                            className="w-full text-xs bg-white border border-red-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-toyota-red" 
                            value={editedData.bought_date || ''} 
                            onChange={e => setEditedData({ ...editedData, bought_date: e.target.value })}
                          />
                        </div>
                      )}
                    </div>

                    {treatAsBought && (
                      <div className="space-y-2">
                        <div 
                          className="flex items-center gap-3 p-3 bg-indigo-50 rounded-xl cursor-pointer border border-indigo-100 shadow-sm hover:shadow-md transition-all active:scale-[0.98]" 
                          onClick={() => {
                              const nextVendido = editedData.status !== 'vendido';
                              if (nextVendido) {
                                // Los datos de la venta se piden en su ventana; el coche queda vendido al guardarla
                                setShowSalesPopup(true);
                              } else {
                                setEditedData({ 
                                  ...editedData, 
                                  status: 'comprado', 
                                  bought: true, 
                                  comprado: true, 
                                  vendido: false, 
                                  sold_date: '',
                                  fecha_venta: '',
                                  estado_venta: estadoAlDesmarcarVendido(editedData)
                                });
                              }
                          }}
                        >
                          <div className={`p-2 rounded-lg ${editedData.status === 'vendido' ? 'bg-indigo-600 text-white' : 'bg-white text-gray-400 border'}`}>
                            <ShoppingBag size={20} />
                          </div>
                          <div className="flex-1">
                            <p className="text-xs font-bold uppercase text-indigo-600">Vehículo Vendido</p>
                            <p className="text-[10px] text-indigo-600/60">Marcar el vehículo como vendido</p>
                          </div>
                          {editedData.status === 'vendido' ? <CheckSquare size={24} className="text-indigo-600" /> : <Square size={24} className="text-gray-300" />}
                        </div>
                        {editedData.status === 'vendido' && (
                          <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100/50 space-y-2">
                            <div>
                              <label htmlFor="sold_date_input_stock" className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Fecha de Venta</label>
                              <input 
                                id="sold_date_input_stock"
                                type="date" 
                                className="w-full text-xs bg-white border border-indigo-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-600" 
                                value={editedData.sold_date || ''} 
                                onChange={e => setEditedData({ ...editedData, sold_date: e.target.value })}
                              />
                            </div>
                            <div className="flex gap-2">
                              <div className="flex-1">
                                <label htmlFor="sale_price_input_compra" className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Precio de Venta (€)</label>
                                {/* Mismo campo (`sale_price`) que el Registro de Venta: se edita en cualquiera de los dos */}
                                <input
                                  id="sale_price_input_compra"
                                  type="number"
                                  step="any"
                                  min="0"
                                  placeholder="-"
                                  disabled={!canManageStockSales}
                                  className="w-full text-xs bg-white border border-indigo-200 rounded-lg p-1.5 font-bold focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-gray-50 disabled:text-gray-600"
                                  value={Number(editedData?.sale_price) > 0 ? editedData.sale_price : ''}
                                  onChange={e => canManageStockSales && setEditedData({ ...editedData, ...precioVentaDesdeInput(e.target.value) })}
                                />
                              </div>
                              <div className="flex-1">
                                <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Tipo Venta</label>
                                <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                  {editedData.sale_type || '-'}
                                </div>
                              </div>
                            </div>
                            {(editedData.fecha_factura_venta || editedData.fecha_provisional_circulacion) && (
                              <div className="flex gap-2">
                                {editedData.fecha_factura_venta && (
                                  <div className="flex-1">
                                    <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Factura Venta</label>
                                    <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                      {editedData.fecha_factura_venta}
                                    </div>
                                  </div>
                                )}
                                {editedData.fecha_provisional_circulacion && (
                                  <div className="flex-1">
                                    <label className="text-[9px] font-black uppercase text-indigo-700 block mb-1">Prov. Circulación</label>
                                    <div className="text-xs bg-white border border-indigo-200 rounded-lg p-1.5 truncate">
                                      {editedData.fecha_provisional_circulacion}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setShowSalesPopup(true); }}
                              className="w-full mt-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase rounded-lg transition-colors"
                            >
                              Ver / Editar Registro de Venta
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!isStockOrPurchased && !treatAsBought && (
                    <>
                      <div>
                        <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Reacondicionamiento (€)</label>
                        <input 
                          type="number" 
                          className="input-field" 
                          value={editedData.valuation_data?.reconditioning === 0 ? '' : (editedData.valuation_data?.reconditioning || '')} 
                          onChange={e => setEditedData({...editedData, valuation_data: {...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }), reconditioning: e.target.value === '' ? 0 : parseInt(e.target.value) || 0}})}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Otros Gastos (€)</label>
                        <input 
                          type="number" 
                          className="input-field" 
                          value={editedData.valuation_data?.otherExpenses === 0 ? '' : (editedData.valuation_data?.otherExpenses || '')} 
                          onChange={e => setEditedData({...editedData, valuation_data: {...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }), otherExpenses: e.target.value === '' ? 0 : parseInt(e.target.value) || 0}})}
                        />
                      </div>
                      <div className="col-span-2 grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor="valuation-initial-offer" className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Oferta Inicial (€)</label>
                          <input
                            id="valuation-initial-offer"
                            type="number"
                            className="input-field text-lg font-bold text-gray-800"
                            value={editedData.valuation_data?.initialOffer === 0 || editedData.valuation_data?.initialOffer === undefined ? '' : editedData.valuation_data.initialOffer}
                            onChange={e => {
                              const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0;
                              setEditedData({
                                ...editedData,
                                valuation_data: {
                                  ...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }),
                                  initialOffer: val,
                                }
                              });
                            }}
                          />
                        </div>
                        <div>
                          <label htmlFor="valuation-final-offer" className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Oferta Final (€)</label>
                          <input 
                            id="valuation-final-offer"
                            type="number" 
                            className="input-field text-lg font-bold text-toyota-red" 
                            value={editedData.valuation_data?.finalOffer === 0 ? '' : (editedData.valuation_data?.finalOffer || '')} 
                            onChange={e => {
                              const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10) || 0;
                              let nextStatus = editedData.status || 'pendiente_tasar';
                              if (val > 0 && !editedData.bought && (nextStatus === 'pendiente_tasar' || nextStatus === 'pending')) {
                                nextStatus = 'tasado';
                              } else if (val === 0 && !editedData.bought && nextStatus === 'tasado') {
                                nextStatus = 'pendiente_tasar';
                              }
                              setEditedData({
                                ...editedData,
                                status: nextStatus,
                                valuation_data: {
                                  ...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }),
                                  finalOffer: val
                                }
                              });
                            }}
                          />
                        </div>
                        <div>
                          {(() => {
                            const initVal = Number(editedData.valuation_data?.initialOffer || 0);
                            const finVal = Number(editedData.valuation_data?.finalOffer || 0);
                            const isAuthorizerRequired = initVal > 0 && finVal > 0 && initVal !== finVal;
                            const authorizerOptions = Array.from(
                              new Map(
                                [
                                  ...allTasadores,
                                  ...(user ? [{ id: user.id, username: user.username }] : []),
                                ]
                                  .filter((u) => u && u.username)
                                  .map((u) => [u.username, u])
                              ).values()
                            );
                            return (
                              <>
                                <label htmlFor="valuation-offer-authorizer" className="text-[10px] text-gray-400 uppercase font-bold mb-1 flex items-center gap-1">
                                  <span>Responsable</span>
                                  {isAuthorizerRequired && (
                                    <span className="text-toyota-red font-black" title="Obligatorio cuando Oferta Final difiere de Oferta Inicial">*</span>
                                  )}
                                </label>
                                <select
                                  id="valuation-offer-authorizer"
                                  aria-label="Responsable de autorización de oferta"
                                  required={isAuthorizerRequired}
                                  className={`input-field h-[46px] text-sm font-semibold ${
                                    isAuthorizerRequired && !editedData.valuation_data?.offerAuthorizer
                                      ? 'border-amber-400 bg-amber-50/40'
                                      : ''
                                  }`}
                                  value={editedData.valuation_data?.offerAuthorizer || ''}
                                  onChange={(e) => {
                                    const selectedName = e.target.value;
                                    const matched = authorizerOptions.find((u) => u.username === selectedName);
                                    setEditedData({
                                      ...editedData,
                                      valuation_data: {
                                        ...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }),
                                        offerAuthorizer: selectedName,
                                        offerAuthorizerId: matched?.id || '',
                                      },
                                    });
                                  }}
                                >
                                  <option value="">{isAuthorizerRequired ? 'Seleccionar responsable *' : 'Sin cambios / Ninguno'}</option>
                                  {authorizerOptions.map((u) => (
                                    <option key={`auth-opt-${u.id || u.username}`} value={u.username}>
                                      {u.username}
                                    </option>
                                  ))}
                                  {editedData.valuation_data?.offerAuthorizer &&
                                    !authorizerOptions.some((u) => u.username === editedData.valuation_data?.offerAuthorizer) && (
                                      <option value={editedData.valuation_data.offerAuthorizer}>
                                        {editedData.valuation_data.offerAuthorizer}
                                      </option>
                                    )}
                                </select>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <label className="text-[10px] text-gray-400 uppercase font-bold mb-1 block">Observaciones</label>
                        <textarea 
                          className="input-field min-h-[80px]" 
                          value={editedData.valuation_data?.observations || ''} 
                          onChange={e => setEditedData({...editedData, valuation_data: {...(editedData.valuation_data || { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' }), observations: e.target.value}})}
                        />
                      </div>
                    </>
                  )}
                </div>
              </section>
            )}

            {(!isStockOrPurchased || isEditing || canEditAll || canEditPrice || canEditLogistics || canManageStockSales || Boolean(user?.id && (appraisal.userId === user.id || appraisal.user_id === user.id))) && (
              <div className="flex gap-2 pt-4 border-t border-gray-100">
                {isEditing && (
                  <button 
                    onClick={() => setIsEditing(false)}
                    className="btn-secondary flex-1"
                  >
                    Cancelar
                  </button>
                )}
                <button 
                  onClick={handleUpdate}
                  disabled={loading}
                  className="btn-primary flex-1 flex items-center justify-center gap-2"
                >
                  {loading ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                  {isEditing ? 'Guardar Cambios' : (isStockOrPurchased ? 'Actualizar Información' : 'Actualizar Valoración')}
                </button>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t bg-gray-50 flex justify-between items-center">
            <div className="text-xs text-gray-400">
              {appraisal.car_type === 'RENTING' ? `ID: #${appraisal.id}` : `ID Tasación: #${appraisal.id} • ${new Date(appraisal.created_at!).toLocaleString()}`}
            </div>
            {canSeePrice && !isStockOrPurchased && appraisal.car_type !== 'RENTING' && (
              <div className="text-lg font-bold text-toyota-red">
                {appraisal.valuation_data?.finalOffer || 0} €
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {canSeePrice && showPrint && createPortal(<PrintAppraisal appraisal={paraImprimir} maquetacionEnabled={maquetacionEnabled} />, document.body)}
      
      {/* Hidden container for PDF generation */}
      {canSeePrice && (
        <div style={{ position: 'absolute', left: '-9999px', top: '-9999px', pointerEvents: 'none' }}>
          <div id="pdf-template-container" className="w-[210mm] bg-white p-4" style={{ display: 'block' }}>
            <PrintAppraisal appraisal={paraImprimir} maquetacionEnabled={maquetacionEnabled} />
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {showConfirmDelete && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.3)]"
          >
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <Trash2 size={32} />
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">¿Eliminar esta tasación?</h3>
            <p className="text-gray-500 mb-6 text-sm">
              Estás a punto de eliminar esta tasación ({appraisal.plate}). Esta acción es definitiva.
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setShowConfirmDelete(false)}
                className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                disabled={loading}
              >
                Cancelar
              </button>
              <button 
                onClick={handleDelete}
                className="flex-1 px-4 py-2 bg-toyota-red text-white rounded-xl font-bold hover:bg-red-700 transition-colors shadow-lg shadow-red-100"
                disabled={loading}
              >
                {loading ? <Loader2 className="animate-spin mx-auto" size={18} /> : "Eliminar"}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Confirm Close Modal */}
      {showCloseConfirm && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center border border-gray-100"
          >
            <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={32} />
            </div>
            
            <h3 className="text-lg font-bold text-gray-900 mb-2">Cambios sin guardar</h3>
            <p className="text-gray-500 mb-6 text-xs leading-relaxed">
              Tienes cambios sin guardar en esta tasación. ¿Deseas guardarlos antes de salir?
            </p>

            <div className="flex flex-col gap-2">
              <button 
                onClick={async () => {
                  setShowCloseConfirm(false);
                  await handleUpdate();
                }}
                disabled={loading}
                className="w-full py-2 px-4 bg-toyota-red text-white rounded-xl font-bold hover:bg-red-700 transition-colors text-xs shadow-md shadow-red-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? <Loader2 className="animate-spin" size={14} /> : null}
                Guardar y Salir
              </button>
              <button 
                onClick={() => {
                  setShowCloseConfirm(false);
                  onClose();
                }}
                className="w-full py-2 px-4 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-colors text-xs cursor-pointer"
              >
                Descartar cambios y Salir
              </button>
              <button 
                onClick={() => setShowCloseConfirm(false)}
                className="w-full py-2 px-4 bg-white border border-gray-200 text-gray-500 rounded-xl font-medium hover:bg-gray-50 transition-colors text-xs cursor-pointer"
              >
                Seguir Editando
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* CRM Export Popup */}
      <CRMPopup 
        isOpen={showCRMPopup}
        onClose={() => setShowCRMPopup(false)}
        appraisal={editedData || appraisal}
        catalogs={catalogs}
        usersMap={usersMap}
        usersRolesMap={usersRolesMap}
        user={user}
        onSave={async (updatedFields) => {
          if (editedData) {
            setEditedData({ ...editedData, ...updatedFields });
          }
          onUpdate();
        }}
      />

      {/* Sales Details Popup */}
      <SalesDetailsModal
        isOpen={showSalesPopup}
        onClose={() => setShowSalesPopup(false)}
        appraisal={editedData || appraisal}
        usersMap={usersMap || {}}
        user={user}
        onSave={async (updatedFields) => {
          if (editedData) {
            setEditedData({ ...editedData, ...updatedFields });
          }
          onUpdate();
        }}
      />

      
      {/* Vehicle History Popup */}
      {showVehicleHistory && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col animate-fade-in-up">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50">
              <div className="flex items-center gap-2 text-indigo-600">
                <History size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Histórico del Vehículo</h3>
              </div>
              <button onClick={() => setShowVehicleHistory(false)} className="p-1 hover:bg-gray-200 rounded-full transition text-gray-500">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-3">
              {!appraisal.vehicle_history || appraisal.vehicle_history.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">Sin cambios desde el alta</p>
              ) : (
                [...appraisal.vehicle_history].reverse().map((entry, idx, arr) => {
                  
                  let rawChanges: [string, { old: any, new: any }][] = [];
                  if (entry.changes) {
                      rawChanges = Object.entries(entry.changes);
                  } else {
                      // Fallback for old history without 'changes'
                      const prevEntry = arr[idx + 1];
                      if (prevEntry && prevEntry.snapshot && entry.snapshot) {
                          Object.keys(entry.snapshot).forEach(key => {
                              const oldVal = prevEntry.snapshot[key as keyof typeof prevEntry.snapshot];
                              const newVal = entry.snapshot[key as keyof typeof entry.snapshot];
                              if (JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
                                  rawChanges.push([key, { old: oldVal, new: newVal }]);
                              }
                          });
                      } else if (!prevEntry && entry.snapshot) {
                          ['status', 'estado_venta', 'pvp_contado', 'km'].forEach(k => {
                              if (entry.snapshot[k as keyof typeof entry.snapshot] !== undefined) {
                                  rawChanges.push([k, { old: '-', new: entry.snapshot[k as keyof typeof entry.snapshot] }]);
                              }
                          });
                      }
                  }

                  const changesToShow: [string, { old: any, new: any }][] = [];
                  
                  const isObj = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
                  const processChange = (k: string, oldV: any, newV: any) => {
                      if (isObj(oldV) || isObj(newV)) {
                          const o = isObj(oldV) ? oldV : {};
                          const n = isObj(newV) ? newV : {};
                          const allKeys = new Set([...Object.keys(o), ...Object.keys(n)]);
                          allKeys.forEach(subK => {
                              if (JSON.stringify(o[subK]) !== JSON.stringify(n[subK])) {
                                  processChange(`${k} • ${subK.replace(/_/g, ' ')}`, o[subK], n[subK]);
                              }
                          });
                      } else {
                          changesToShow.push([k, { old: oldV, new: newV }]);
                      }
                  };

                  rawChanges.forEach(([k, vals]) => processChange(k, vals.old, vals.new));

                  const IGNORED_HISTORY_FIELDS = [
                      'sale_price',
                      'location',
                      'estado_portales',
                      'meses_garantia',
                      'vendido',
                      'promociones_desc_financiar',
                      'car_features • price',
                      'car_features • financed_price',
                      'car_features • monthly_payment'
                  ];
                  
                  const filteredChanges = changesToShow.filter(([key]) => !IGNORED_HISTORY_FIELDS.includes(key)
                    // Sin acceso, el histórico tampoco enseña datos financieros; en un coche comprado, la oferta es la compra
                    && (!user || puedeVerDatosFinancieros(user) || !(CAMPOS_FINANCIEROS.includes(key) || (isStockOrPurchased && key.includes('finalOffer')))));

                  const formatValue = (val: any) => {
                     if (val === null || val === undefined || val === '') return '-';
                     if (typeof val === 'number') return formatoMiles(val);
                     if (typeof val === 'boolean') return val ? 'Sí' : 'No';
                     if (Array.isArray(val)) return val.join(', ') || '-';
                     if (typeof val === 'object') return '{...}';
                     return String(val);
                  };

                  const etiqueta = (key: string) => ETIQUETAS_HISTORICO[key] || DEFAULT_FIELDS.find(f => f.key === key)?.label || key.replace('car_features • ', '').replace(/_/g, ' ');

                  return (
                  <div key={idx} className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-bold text-gray-700 flex items-center gap-1.5"><User size={12} className="text-gray-400" /> {entry.user_name}</span>
                      <span className="text-gray-400 font-medium">{new Date(entry.date).toLocaleString('es-ES')}</span>
                    </div>
                    
                    <div className="mt-2 pt-2 border-t border-gray-200/60 flex flex-col gap-1.5">
                        {filteredChanges.length > 0 ? (
                           filteredChanges.map(([key, vals]) => (
                              <div key={key} className="flex justify-between items-center text-[10px]">
                                 <span className="font-bold text-gray-500 uppercase truncate pr-2 w-1/3" title={etiqueta(key)}>{etiqueta(key)}</span>
                                 <div className="flex items-center gap-2 w-2/3 justify-end text-right">
                                     <span className="text-gray-400 line-through truncate max-w-[40%]">{formatValue(vals.old)}</span>
                                     <span className="text-gray-300">→</span>
                                     <span className="font-bold text-indigo-600 truncate max-w-[50%]">{formatValue(vals.new)}</span>
                                 </div>
                              </div>
                           ))
                        ) : (
                           <span className="text-[10px] text-gray-400 italic">Edición sin cambios registrados o guardado inicial.</span>
                        )}
                    </div>
                  </div>
                )})
              )}
              {(() => {
                const alta = creacionDe(appraisal);
                return (
                  <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-100 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-gray-700 flex items-center gap-1.5"><User size={12} className="text-gray-400" /> {alta.usuario}</span>
                      <span className="text-gray-400 font-medium">{alta.fecha ? alta.fecha.toLocaleString('es-ES') : 'Fecha no registrada'}</span>
                    </div>
                    <p className="mt-2 pt-2 border-t border-indigo-100 font-bold text-indigo-600 text-[10px] uppercase">Coche creado</p>
                  </div>
                );
              })()}
            </div>
            <div className="p-4 border-t bg-gray-50 flex justify-end">
              <button
                onClick={() => setShowVehicleHistory(false)}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg text-xs font-bold uppercase hover:bg-gray-300 transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Alert & Custom Confirm modal dialog overlay */}
      {alertState && alertState.isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center border border-gray-100"
          >
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
              alertState.type === 'success' ? 'bg-emerald-100 text-emerald-600' :
              alertState.type === 'error' ? 'bg-red-100 text-red-600' :
              alertState.type === 'warning' ? 'bg-amber-100 text-amber-600' :
              alertState.type === 'confirm' && alertState.aviso ? 'bg-amber-100 text-amber-600' :
              alertState.type === 'confirm' ? 'bg-red-100 text-toyota-red' :
              'bg-blue-100 text-blue-600'
            }`}>
              {alertState.type === 'success' ? <CheckCircle2 size={32} /> :
               alertState.type === 'confirm' && !alertState.aviso ? <Trash2 size={32} /> :
               <AlertCircle size={32} />}
            </div>
            
            <h3 className="text-lg font-bold text-gray-900 mb-2">{alertState.title}</h3>
            <p className="text-gray-500 mb-6 text-xs leading-relaxed whitespace-pre-line">
              {alertState.message}
            </p>

            {alertState.type === 'confirm' ? (
              <div className="flex gap-3">
                <button 
                  onClick={() => setAlertState(null)}
                  className="flex-1 py-2 px-4 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-colors text-xs"
                >
                  Cancelar
                </button>
                <button 
                  onClick={async () => {
                    if (alertState.onConfirm) {
                      await alertState.onConfirm();
                    }
                    setAlertState(null);
                  }}
                  className="flex-1 py-2 px-4 bg-toyota-red text-white rounded-xl font-bold hover:bg-red-700 transition-colors text-xs shadow-md shadow-red-100"
                >
                  {alertState.confirmLabel || 'Confirmar'}
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setAlertState(null)}
                className="w-full py-2.5 bg-gray-900 hover:bg-gray-800 text-white rounded-xl font-bold transition-colors text-xs text-center cursor-pointer shadow-md"
              >
                Entendido
              </button>
            )}
          </motion.div>
        </div>
      )}

      {/* Feedback Dialog Overlay */}
      {feedbackPopupOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-gray-100 space-y-4 relative animate-in fade-in zoom-in duration-200">
            <button
              type="button"
              onClick={() => setFeedbackPopupOpen(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X size={18} />
            </button>
            
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center">
                <ThumbsDown size={20} />
              </div>
              <div>
                <h4 className="text-sm font-black uppercase text-gray-900 leading-tight italic">Calibrar Tasación IA</h4>
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Ayúdanos a ajustar el algoritmo de tasación</p>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-700 block uppercase">Vehículo Evaluado:</label>
              <div className="bg-gray-50 p-2.5 rounded-xl border border-gray-100 text-xs font-black uppercase tracking-tight text-neutral-800">
                {editedData?.brand_model || appraisal?.brand_model} {editedData?.trim_level || appraisal?.trim_level} ({editedData?.reg_date?.split('-')[0] || appraisal?.reg_date?.split('-')[0]})
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700 block uppercase">¿Por qué consideras que está incorrecta?</label>
              <textarea
                className="input-field min-h-[120px] text-xs leading-relaxed resize-none p-3 focus:ring-red-500/20"
                placeholder="Ejemplo: El modelo en España se vende por más dinero debido a la escasez de esta motorización, o los desperfectos de chapa deprecian unos 1000 euros adicionales..."
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFeedbackPopupOpen(false)}
                className="btn-secondary !py-2.5 !px-5 text-xs font-black uppercase tracking-wider"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingFeedback || !feedbackText.trim()}
                onClick={handleSendFeedback}
                className="bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white text-xs font-black uppercase tracking-wider py-2.5 px-6 rounded-xl transition-all shadow-md shadow-red-100 flex items-center gap-2"
              >
                {submittingFeedback ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Guardar Corrección
              </button>
            </div>
          </div>
        </div>
      )}

      {isStockPhotosModalOpen && (isStockOrPurchased || treatAsBought) && (
        <StockPhotosSelectorModal
          isOpen={isStockPhotosModalOpen}
          onClose={() => setIsStockPhotosModalOpen(false)}
          vehicle={{
            brand: editedData?.brand_model?.split(' ')[0] || appraisal?.brand_model?.split(' ')[0],
            model: editedData?.brand_model || appraisal?.brand_model,
            year: editedData?.reg_date?.split('-')[0] || appraisal?.reg_date?.split('-')[0],
            reg_date: editedData?.reg_date || appraisal?.reg_date,
            trim_level: editedData?.trim_level || appraisal?.trim_level,
            color: (editedData as any)?.color || (appraisal as any)?.color || editedData?.car_features?.color || appraisal?.car_features?.color || '',
            plate: editedData?.plate || appraisal?.plate,
          }}
          onApplyStockPhotos={handleApplyStockPhotos}
        />
      )}
    </AnimatePresence>
  );
}
