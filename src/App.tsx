import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { DEFAULT_OWNER_EMAIL, esCorreoPropietario } from './config/appConfig';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { Appraisal, PhotoEntry, Checklist, ValuationData, Signatures, User, Dotacion } from './types';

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

import { compressImage } from './lib/imageUtils';
import PhotoModule from './components/PhotoModule';
import DocumentModule from './components/DocumentModule';
import ChecklistModule from './components/ChecklistModule';
import DamageDiagram from './components/DamageDiagram';
import DamagePhotosModule from './components/DamagePhotosModule';
import PurchaseLogisticsForm from './components/PurchaseLogisticsForm';
import CatalogManager from './components/CatalogManager';
import { getCatalogItems } from './services/catalogService';
import { normalizarTextosVehiculo } from './lib/textoVehiculo';
import { errorMatriculaStock } from './services/matriculaStock';
import { reconcileAppraisalNotifications } from './lib/appraisalNotifications';
import * as appraisalsApi from './services/appraisalsApi';
import { rentingApi } from './services/rentingApi';
import type { OfertaRentingGuardada } from './lib/rentingOfertas';
import {
  COLLECTION_APPRAISALS,
  COLLECTION_VEHICLES,
  getEntityCollection,
} from './lib/entityModel';
import type {
  AppraisalsCounts,
  AppraisalsFilterOptions,
  AppraisalsPageQuery,
} from './services/appraisalsApi';

const getOptionalAppraisalsPageFetcher = () => {
  try {
    return typeof appraisalsApi.fetchAppraisalsPageFromApi === 'function'
      ? appraisalsApi.fetchAppraisalsPageFromApi
      : null;
  } catch {
    return null;
  }
};

const getOptionalAppraisalByIdFetcher = () => {
  try {
    return typeof appraisalsApi.fetchAppraisalByIdFromApi === 'function'
      ? appraisalsApi.fetchAppraisalByIdFromApi
      : null;
  } catch {
    return null;
  }
};
import { normalizeAppraisalRecord, upsertAppraisalSorted, mergeAppraisalsWithPending, sortAppraisalsByCreatedDesc, claveRegistro } from './lib/appraisalState';
import { isRentingRecord, isStockRecord, isCompraRecord, isOwnRecord, isTasacionRecord } from './lib/vehicleTabs';
import { validateAppraisalMandatoryFields } from './lib/validation';
import AvisoPoliza from './components/AvisoPoliza';
import MultiSelectFilter from './components/MultiSelectFilter';
import InviteUsersModal from './components/InviteUsersModal';
import JatoSelector from './components/JatoSelector';
import JatoTechSheet from './components/JatoTechSheet';
import {
  DuplicateAppraisalModal,
  ValidationErrorModal,
  ChangePasswordModal,
} from './components/modals/AppModals';

const getOptionalDuplicateChecker = () => {
  try {
    return typeof appraisalsApi.checkAppraisalDuplicateFromApi === 'function'
      ? appraisalsApi.checkAppraisalDuplicateFromApi
      : null;
  } catch {
    return null;
  }
};

// firestore.rules bloquea 'valuation_data' no nulo al crear/editar fichas desde roles no-staff (p.ej. vendedor).
const sanitizePayloadForRole = sanitizeAppraisalPayloadForRole;

// Lazy-loaded heavy tabs & detail modal to keep initial bundle small (with chunk-reload retry)
const AppraisalDetailsModal = lazyWithRetry(() => import('./components/AppraisalDetailsModal'));
const UserManagement = lazyWithRetry(() => import('./components/UserManagement'));
const ReportsModule = lazyWithRetry(() => import('./components/ReportsModule'));
const PolizasModule = lazyWithRetry(() => import('./components/PolizasModule'));
const LogisticaModule = lazyWithRetry(() => import('./components/LogisticaModule'));
import { useNotificacionesApp } from './hooks/useNotificacionesApp';
const RentingModule = lazyWithRetry(() => import('./components/RentingModule'));
const StockPhotosManager = lazyWithRetry(() =>
  import('./components/StockPhotosManager').then((m) => ({ default: m.StockPhotosManager }))
);
import { 
  getVehicleConcesionarios, 
  esCocheAyvens,
  normalizeConcesionario, 
  getEffectiveConcesionario,
  concesionarioEnMayusculas,
  normalizeFilterText, 
  matchesNormalized, 
  includesNormalized, 
  normalizePlate, 
  matchesPlate, 
  createUniqueNormalizedOptions, 
  valueMatchesSelected, 
  multiValueMatchesSelected,
  getVehicleBrand,
  getVehicleModel,
  getVehicleVersion,
  getVehicleColor,
  formatStockCardTitle,
  getVehicleYear,
  getVehicleKm,
  getVehicleStockPrice,
  normalizeBrandName,
  getEstadoVentaDisplay
} from './utils/vehicleFilters';
import { Calendar,  Save, ArrowLeft, ArrowRight, CheckCircle, Car, User as UserIcon, ClipboardList, Calculator, PenTool, Loader2, Trash2, Users, LogOut, AlertCircle, BarChart2, ShoppingCart, Home, PlusCircle, LayoutDashboard, ChevronDown, Bell, Sparkles, Truck, RefreshCw, Key, KeyRound, ExternalLink, X, Database, UserPlus, ShieldCheck, Search, Download, SlidersHorizontal, Route } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { analyzeImageForDamages, extractDocumentData, extractMileage, extractToshikoData } from './services/geminiService';
import { auth, db, handleFirestoreError, OperationType, databaseId } from './lib/firebase';
import { reportClientError, flushQueuedClientErrors } from './services/errorReportingService';
import { 
  signInWithEmailAndPassword, 
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged, 
  signOut,
  sendPasswordResetEmail,
  updatePassword,
  deleteUser,
  User as FirebaseUser,
  getAuth
} from 'firebase/auth';
import { initializeApp, getApps } from 'firebase/app';
import firebaseConfig from '../firebase-applet-config.json';
import { 
  collection, 
  addDoc, 
  setDoc,
  getDocs, 
  getDoc, 
  doc, 
  query, 
  where, 
  orderBy, 
  deleteDoc, 
  serverTimestamp,
  Timestamp,
  limit,
  onSnapshot
} from 'firebase/firestore';
import {
  hasPermission,
  getRoleLabel,
  RolePermissions,
  canReadAllAppraisalsDirectlyInFirestore,
  sanitizeAppraisalPayloadForRole,
} from './lib/permissions';
import { evaluateAppraisalAlertsApi } from './services/alertsApi';
import SelectCatalogo from './components/SelectCatalogo';
import { formatoMiles } from './lib/formato';
import { esCochePropioComprado } from './lib/precios';
import { puedeVerDatosFinancieros } from './lib/permissions';
import RecepcionCoche from './components/RecepcionCoche';
import { prepararRecepcion } from './lib/recepcion';
import { conHistorico } from './lib/historico';
import { tieneFotosExposicion, obtenerFotoPortada, FOTO_COCHE_EN_PREPARACION } from './lib/ordenFotos';
import { exportarExcel } from './lib/exportarExcel';
import { columnasExcelCoches, colorCoche, precioTarjeta, estadoTarjeta } from './lib/exportarCoches';
import {
  PHOTO_LABELS,
  INITIAL_PHOTOS,
  INITIAL_CHECKLIST,
  INITIAL_DOTACION,
  DOTACION_FIELDS,
} from './lib/appraisalDefaults';
import LoginView from './components/LoginView';
import { BotonAyuda, IconoAyudaCabecera, AyudaHost } from './components/ayuda/Ayuda';

const STEPS = [
  { id: 'details', label: 'Datos', icon: UserIcon },
  { id: 'checklist', label: 'Estado', icon: ClipboardList },
];

export default function App() {
  const OWNER_EMAIL = DEFAULT_OWNER_EMAIL;
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(true);
  const [rolePermissions, setRolePermissions] = useState<Record<string, Record<string, boolean>> | null>(null);

  const [retomaRequired, setRetomaRequired] = useState<string[]>(PHOTO_LABELS);
  const [compraRequired, setCompraRequired] = useState<string[]>([]);
  const [stockPackAiEnabled, setStockPackAiEnabled] = useState<boolean>(true);


  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (docSnap) => {
        if (!docSnap.exists()) return;
        const data = docSnap.data();
        if (!data || typeof data.role !== 'string' || !data.role.trim()) return;
        setUser((prev) => {
          if (!prev || prev.id !== uid) return prev;
          const isAdminSeed = esCorreoPropietario(prev.email);
          const nextRole = (isAdminSeed ? 'admin' : data.role) as User['role'];
          if (
            prev.role === nextRole &&
            prev.ver_datos_financieros === data.ver_datos_financieros &&
            prev.responsable_logistico === data.responsable_logistico &&
            prev.username === (data.username ?? prev.username) &&
            prev.delegacion === (data.delegacion ?? prev.delegacion)
          ) {
            return prev;
          }
          return {
            ...prev,
            ...data,
            id: uid,
            role: nextRole,
          } as User;
        });
      },
      (err) => {
        console.warn('No se pudo escuchar el perfil del usuario en tiempo real:', err);
      }
    );

    const unsub = onSnapshot(
      doc(db, 'settings', 'role_permissions'),
      (docSnap) => {
        if (docSnap.exists()) {
          setRolePermissions(docSnap.data());
        } else {
          setRolePermissions(null);
        }
      },
      (err) => {
        console.warn('No se pudo escuchar settings/role_permissions en tiempo real:', err);
      }
    );

    const unsubReq = onSnapshot(doc(db, 'settings', 'photo_requirements'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.retoma) setRetomaRequired(data.retoma);
        if (data.compra) setCompraRequired(data.compra);
      }
    });

    const unsubPrompts = onSnapshot(doc(db, 'settings', 'ai_prompts'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setStockPackAiEnabled(data.stockPackAiEnabled !== false);
      } else {
        setStockPackAiEnabled(true);
      }
    });

    return () => {
      if (typeof unsubUser === 'function') unsubUser();
      if (typeof unsub === 'function') unsub();
      if (typeof unsubReq === 'function') unsubReq();
      if (typeof unsubPrompts === 'function') unsubPrompts();
    };
  }, [user?.id, OWNER_EMAIL]);

  const [step, setStep] = useState(0);
  const [appraisals, setAppraisals] = useState<Appraisal[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string, name?: string } | null>(null);
  const [selectedAppraisal, setSelectedAppraisal] = useState<Appraisal | null>(null);
  const [selectedAppraisalContext, setSelectedAppraisalContext] = useState<string | undefined>(undefined);
  const [view, setView] = useState<'login' | 'dashboard' | 'new'>('login');
  const [activeTab, setActiveTab] = useState<'appraisals' | 'compras' | 'ald' | 'renting' | 'seguros' | 'users' | 'reports' | 'stock_photos_ai' | 'logistica'>('appraisals');
  const [rentingLastSync, setRentingLastSync] = useState<string | null>(null);
  const [rentingSyncProgress, setRentingSyncProgress] = useState<any>(null);
  const [isSyncingRenting, setIsSyncingRenting] = useState(false);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [changePasswordData, setChangePasswordData] = useState({ newPassword: '', confirmPassword: '' });
  const [changePasswordError, setChangePasswordError] = useState<string|null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisCurrent, setAnalysisCurrent] = useState(0);
  const [analysisTotal, setAnalysisTotal] = useState(0);
  const [usersMap, setUsersMap] = useState<Record<string, string>>({});
  const [usersRolesMap, setUsersRolesMap] = useState<Record<string, string>>({});
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  // Avisos guardados en Firestore (hoy, de Logística), además de los de tasaciones pendientes
  const { notificaciones: avisosApp, marcarLeida: marcarAvisoLeido, marcarTodasLeidas: marcarAvisosLeidos, msDe: msDeAviso } = useNotificacionesApp(user?.id);
  const [ordenLogisticaAbrir, setOrdenLogisticaAbrir] = useState<string | null>(null);
  const totalAvisos = notifications.length + avisosApp.length;
  const [showWelcomeNotification, setShowWelcomeNotification] = useState<any>(null);
  const notificationInitialSyncDoneRef = useRef<boolean>(false);
  const notificationSessionStartedAtRef = useRef<number>(Date.now());
  const lastNotificationUserIdRef = useRef<string | null>(null);
  const [resetLinkModal, setResetLinkModal] = useState<string | null>(null);
  const [aldLastSync, setAldLastSync] = useState<string | null>(null);

  const [filterMonth, setFilterMonth] = useState<string>('');
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());

  const [isRefreshingAld, setIsRefreshingAld] = useState(false);

  // Form State
  const [formData, setFormData] = useState<Partial<Appraisal>>({
    client_name: '', client_phone: '', client_email: '', client_dni: '', vn_delivery_date: '',
    interested_in: '',
    plate: '', brand_model: '', km: 0, fuel: 'GASOLINA', reg_date: '', vin: '',
    katashiko: '',
    trim_level: '', has_iva: false, tested: false, tested_by: '', bought: false,
    verified: false, verified_by: '', verified_at: '',
    checklist: INITIAL_CHECKLIST,
    dotacion: INITIAL_DOTACION,
    photos: INITIAL_PHOTOS,
    damage_photos: [],
    valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' },
    signatures: { client: null, appraiser: null },
    vehicle_condition: 'Vehiculo Ocasion',
    tipo_tasacion: 'Retoma'
  });

  const [photoValidationFailed, setPhotoValidationFailed] = useState(false);
  const [loginData, setLoginData] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState<string | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<{ title: string; message: string; items?: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<Appraisal | null>(null);
  const [isSearchingDuplicate, setIsSearchingDuplicate] = useState(false);
  const [appraisalsLoaded, setAppraisalsLoaded] = useState(false);
  const [showDuplicateSaveModal, setShowDuplicateSaveModal] = useState(false);
  const [dashboardFilter, setDashboardFilter] = useState<string | null>(null);
  const [duplicateDocId, setDuplicateDocId] = useState<string | null>(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  // List filter and pagination states
  const [listSearch, setListSearch] = useState('');
  const [listBrand, setListBrand] = useState('');
  const [listModel, setListModel] = useState('');
  const [listBrands, setListBrands] = useState<string[]>([]);
  const [excludeListBrand, setExcludeListBrand] = useState(false);
  const [listModels, setListModels] = useState<string[]>([]);
  const [excludeListModel, setExcludeListModel] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [listVin, setListVin] = useState('');
  const [listPlate, setListPlate] = useState('');
  // Stock sin los coches de Ayvens, salvo que se pida verlos (por defecto "No Incluir")
  const [incluirAyvens, setIncluirAyvens] = useState<boolean>(false);
  const [listAppraisers, setListAppraisers] = useState<string[]>([]);
  const [excludeListAppraiser, setExcludeListAppraiser] = useState(false);
  const [listVendedores, setListVendedores] = useState<string[]>([]);
  const [excludeListVendedor, setExcludeListVendedor] = useState(false);
  const [listStatuses, setListStatuses] = useState<string[]>([]);
  const [excludeListStatus, setExcludeListStatus] = useState(false);
  const [listStores, setListStores] = useState<string[]>([]);
  const [listPortalStatuses, setListPortalStatuses] = useState<string[]>([]);
  const [listPurchaseOptions, setListPurchaseOptions] = useState<string[]>([]);
  const [excludeListStore, setExcludeListStore] = useState(false);
  const [excludeListPortalStatus, setExcludeListPortalStatus] = useState(false);
  const [excludeListPurchaseOption, setExcludeListPurchaseOption] = useState(false);
  const [listSociedades, setListSociedades] = useState<string[]>([]);
  const [excludeListSociedad, setExcludeListSociedad] = useState(false);
  const [listOrigenes, setListOrigenes] = useState<string[]>([]);
  const [excludeListOrigen, setExcludeListOrigen] = useState(false);
  const [listEstadosCoche, setListEstadosCoche] = useState<string[]>([]);
  const [excludeListEstadoCoche, setExcludeListEstadoCoche] = useState(false);
  const [listConcesionarios, setListConcesionarios] = useState<string[]>([]);
  const [excludeListConcesionario, setExcludeListConcesionario] = useState(false);
  const [listEstadosVenta, setListEstadosVenta] = useState<string[]>([]);
  const [excludeListEstadoVenta, setExcludeListEstadoVenta] = useState(false);
  const [listVersions, setListVersions] = useState<string[]>([]);
  const [excludeListVersion, setExcludeListVersion] = useState(false);
  const [listColors, setListColors] = useState<string[]>([]);
  const [excludeListColor, setExcludeListColor] = useState(false);
  const [listKmMin, setListKmMin] = useState('');
  const [listKmMax, setListKmMax] = useState('');
  const [listPriceMin, setListPriceMin] = useState('');
  const [listPriceMax, setListPriceMax] = useState('');
  const [listYearMin, setListYearMin] = useState('');
  const [listYearMax, setListYearMax] = useState('');
  const [showStockAdvancedFilters, setShowStockAdvancedFilters] = useState(false);
  const [listPage, setListPage] = useState(1);
  const itemsPerPage = 10;
  const [serverPaginationActive, setServerPaginationActive] = useState(false);
  const [serverTotalItems, setServerTotalItems] = useState(0);
  const [serverCounts, setServerCounts] = useState<AppraisalsCounts | null>(null);
  const [serverFilterOptions, setServerFilterOptions] = useState<AppraisalsFilterOptions | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [reportsAppraisals, setReportsAppraisals] = useState<Appraisal[] | null>(null);
  const [reportsRentingOffers, setReportsRentingOffers] = useState<OfertaRentingGuardada[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [reportsReloadToken, setReportsReloadToken] = useState(0);
  const [exportingExcel, setExportingExcel] = useState(false);
  const pageRequestIdRef = useRef(0);
  const reportsInFlightRef = useRef(false);
  const reportsRequestIdRef = useRef(0);
  const reportsUserIdRef = useRef<string | null>(null);

  const [catalogs, setCatalogs] = useState<{
    sociedades: {id: string; name: string}[];
    origenes: {id: string; name: string}[];
    estados_coche: {id: string; name: string}[];
    ubicaciones: {id: string; name: string}[];
    estados_venta: {id: string; name: string}[];
    estados_portales: {id: string; name: string}[];
    tipo_entrada: {id: string; name: string}[];
    tipos_vo: {id: string; name: string}[];
  }>({
    sociedades: [], origenes: [], estados_coche: [], ubicaciones: [], estados_venta: [], estados_portales: [], tipo_entrada: [], tipos_vo: []
  });

  const [hasSharedReports, setHasSharedReports] = useState(false);

  // Pool of appraisals belonging to the current activeTab / view
  const currentTabAppraisals = useMemo(() => {
    // Quien no puede ver todas las tasaciones puede recibir coches de stock, compras o renting
    // de otros usuarios (según sus permisos), pero en Tasaciones solo ve las suyas.
    const canViewAllAppraisals = hasPermission(rolePermissions, user?.role, 'view_all_appraisals');
    return appraisals.filter(a => {
      const isRenting = isRentingRecord(a);
      const isAld = a.car_type === 'ALD';

      if (activeTab === 'renting') {
        return isRenting;
      } else if (activeTab === 'ald') {
        return isStockRecord(a) && (incluirAyvens || !esCocheAyvens(a));
      } else if (activeTab === 'compras') {
        return isCompraRecord(a);
      } else if (activeTab === 'appraisals') {
        // Tasaciones: Tasaciones pendientes, tasadas o compradas (se mantienen visibles en Tasaciones y además aparecen en Compras y Stock)
        if (isRenting || isAld) return false;
        if (!canViewAllAppraisals && !isOwnRecord(a, user?.id)) return false;
        return isTasacionRecord(a);
      }
      return true;
    });
  }, [appraisals, activeTab, rolePermissions, user, incluirAyvens]);

  const brandOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.brands;
    const rawBrands = currentTabAppraisals.map(a => getVehicleBrand(a)).filter(Boolean);
    return createUniqueNormalizedOptions(rawBrands, normalizeBrandName);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const modelOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.models;
    const filteredByBrand = listBrands.length > 0
      ? currentTabAppraisals.filter(a => {
          const b = getVehicleBrand(a);
          const isMatch = valueMatchesSelected(b, listBrands) || (a.brand_model ? listBrands.some(sel => includesNormalized(a.brand_model, sel)) : false);
          return excludeListBrand ? !isMatch : isMatch;
        })
      : currentTabAppraisals;
    const rawModels = filteredByBrand.map(a => getVehicleModel(a)).filter(Boolean);
    return createUniqueNormalizedOptions(rawModels);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals, listBrands, excludeListBrand]);

  const versionOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.versions || [];
    const filteredByBrand = listBrands.length > 0
      ? currentTabAppraisals.filter(a => {
          const b = getVehicleBrand(a);
          const isMatch = valueMatchesSelected(b, listBrands) || (a.brand_model ? listBrands.some(sel => includesNormalized(a.brand_model, sel)) : false);
          return excludeListBrand ? !isMatch : isMatch;
        })
      : currentTabAppraisals;
    const filteredByModel = listModels.length > 0
      ? filteredByBrand.filter(a => {
          const m = getVehicleModel(a);
          const isMatch = valueMatchesSelected(m, listModels) || (a.brand_model ? listModels.some(sel => includesNormalized(a.brand_model, sel)) : false);
          return excludeListModel ? !isMatch : isMatch;
        })
      : filteredByBrand;
    const rawVersions = filteredByModel.map(a => getVehicleVersion(a)).filter(Boolean);
    return createUniqueNormalizedOptions(rawVersions);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals, listBrands, excludeListBrand, listModels, excludeListModel]);

  const colorOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.colors || [];
    const rawColors = currentTabAppraisals.map(a => getVehicleColor(a)).filter(Boolean);
    return createUniqueNormalizedOptions(rawColors);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const cochesAyvensEnStock = useMemo(() => {
    if (serverPaginationActive && serverCounts) return serverCounts.cochesAyvensEnStock;
    return appraisals.filter(a => isStockRecord(a) && esCocheAyvens(a)).length;
  }, [serverPaginationActive, serverCounts, appraisals]);

  const concesionarioOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.concesionarios;
    const rawStores: string[] = [];
    currentTabAppraisals.forEach(a => {
      getVehicleConcesionarios(a).forEach(c => {
        if (c) rawStores.push(c);
      });
    });
    return createUniqueNormalizedOptions(rawStores, concesionarioEnMayusculas);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const sociedadOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.sociedades;
    const rawSociedades = currentTabAppraisals.map(a => a.sociedad).filter(Boolean);
    return createUniqueNormalizedOptions(rawSociedades);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const origenOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.origenes;
    const rawOrigenes = currentTabAppraisals.map(a => a.origen).filter(Boolean);
    return createUniqueNormalizedOptions(rawOrigenes);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const estadoCocheOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.estadosCoche;
    const rawEstados = currentTabAppraisals.map(a => a.estado_coche).filter(Boolean);
    return createUniqueNormalizedOptions(rawEstados);
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const portalStatusOptions = useMemo(() => {
    const options = (serverPaginationActive && serverFilterOptions)
      ? serverFilterOptions.portalStatuses
      : createUniqueNormalizedOptions(currentTabAppraisals.map(a => a.portal_status).filter(Boolean));
    if (options.length === 0) {
      return (catalogs.estados_portales && catalogs.estados_portales.length > 0)
        ? catalogs.estados_portales.map(item => ({ value: item.name, label: item.name }))
        : [
            { value: 'Visible', label: 'Visible' },
            { value: 'No Visible', label: 'No Visible' },
          ];
    }
    return options;
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals, catalogs.estados_portales]);

  const estadoVentaOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) {
      if (serverFilterOptions.estadosVenta.length > 0) return serverFilterOptions.estadosVenta;
      return [
        { value: 'En venta', label: 'En venta' },
        { value: 'Vendido', label: 'Vendido' },
        { value: 'Reservado', label: 'Reservado' },
        { value: 'Pendiente', label: 'Pendiente' },
      ];
    }
    const rawEstados = currentTabAppraisals
      .map(a => {
        const val = a.estado_venta?.trim();
        if (!val) return null;
        if (val.toLowerCase() === 'visible') return 'En venta';
        return val;
      })
      .filter(Boolean);
    const options = createUniqueNormalizedOptions(rawEstados);
    const filteredOptions = options.filter(opt => opt.value.toLowerCase() !== 'visible');
    if (filteredOptions.length === 0) {
      return [
        { value: 'En venta', label: 'En venta' },
        { value: 'Vendido', label: 'Vendido' },
        { value: 'Reservado', label: 'Reservado' },
        { value: 'Pendiente', label: 'Pendiente' },
      ];
    }
    return filteredOptions;
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const vendedorOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) {
      return serverFilterOptions.vendedores
        .map(opt => ({ value: opt.value, label: usersMap[opt.value] || opt.label || opt.value }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
    }
    const rawIds = Array.from(new Set(currentTabAppraisals.map(a => a.userId || a.user_id).filter(Boolean)));
    return rawIds.map(id => {
      const fallbackName = currentTabAppraisals.find(a => (a.userId === id && a.user_name) || (a.user_id === id && a.user_name) || (a.userId === id && a.username) || (a.user_id === id && a.username))?.user_name || currentTabAppraisals.find(a => a.userId === id || a.user_id === id)?.username || '';
      return { value: id, label: usersMap[id] || fallbackName || id };
    }).sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals, usersMap]);

  const appraiserOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) {
      return serverFilterOptions.appraisers
        .map(opt => ({ value: opt.value, label: usersMap[opt.value] || opt.label || opt.value }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
    }
    const rawIds = Array.from(new Set(currentTabAppraisals.map(a => a.appraiser_id).filter(Boolean)));
    return rawIds.map(id => {
      const fallbackName = currentTabAppraisals.find(a => a.appraiser_id === id && a.appraiser_name)?.appraiser_name || '';
      return { value: id, label: usersMap[id] || fallbackName || id };
    }).sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals, usersMap]);

  const statusOptions = useMemo(() => {
    if (serverPaginationActive && serverFilterOptions) return serverFilterOptions.statuses;
    const opts: { value: string; label: string }[] = [];
    if (currentTabAppraisals.some(a => a.status !== 'tasado' && !a.bought && a.status !== 'comprado' && a.status !== 'vendido')) {
      opts.push({ value: 'pendiente', label: 'Pendiente' });
    }
    if (currentTabAppraisals.some(a => a.status === 'tasado' && !a.bought)) {
      opts.push({ value: 'tasado', label: 'Tasado' });
    }
    if (currentTabAppraisals.some(a => a.bought || a.status === 'comprado' || a.status === 'vendido')) {
      opts.push({ value: 'comprado', label: 'Comprado' });
    }
    return opts;
  }, [serverPaginationActive, serverFilterOptions, currentTabAppraisals]);

  const filteredList = useMemo(() => {
    return currentTabAppraisals.filter(a => {
      if (activeTab === 'compras') {
        if (listPlate && !matchesPlate(a.plate, listPlate)) {
          return false;
        }
        if (listBrands.length > 0) {
          const vBrand = getVehicleBrand(a);
          const isBrandMatch = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
          if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
        }
        if (listModels.length > 0) {
          const vModel = getVehicleModel(a);
          const isModelMatch = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
          if (excludeListModel ? isModelMatch : !isModelMatch) return false;
        }
        if (listSociedades.length > 0) {
          const isMatch = valueMatchesSelected(a.sociedad, listSociedades);
          if (excludeListSociedad ? isMatch : !isMatch) return false;
        }
        if (listConcesionarios.length > 0) {
          const vehicleDealers = getVehicleConcesionarios(a);
          const isMatch = multiValueMatchesSelected(vehicleDealers, listConcesionarios);
          if (excludeListConcesionario ? isMatch : !isMatch) return false;
        }
        if (listPortalStatuses.length > 0) {
          const portalVal = a.portal_status || 'No Visible';
          const isMatch = valueMatchesSelected(portalVal, listPortalStatuses);
          if (excludeListPortalStatus ? isMatch : !isMatch) return false;
        }
        if (listEstadosCoche.length > 0) {
          const isMatch = valueMatchesSelected(a.estado_coche, listEstadosCoche);
          if (excludeListEstadoCoche ? isMatch : !isMatch) return false;
        }
        if (listEstadosVenta.length > 0) {
          const rawEv = a.estado_venta || (a.status === 'vendido' ? 'Vendido' : a.status === 'comprado' ? 'En venta' : 'Pendiente');
          const ev = rawEv?.toLowerCase() === 'visible' ? 'En venta' : rawEv;
          const isMatch = valueMatchesSelected(ev, listEstadosVenta);
          if (excludeListEstadoVenta ? isMatch : !isMatch) return false;
        }
      } else if (activeTab === 'renting') {
        if (listBrands.length > 0) {
          const vBrand = getVehicleBrand(a);
          const isBrandMatch = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
          if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
        } else if (listBrand && !includesNormalized(a.car_features?.brand || a.brand_model, listBrand)) {
          return false;
        }
        if (listModels.length > 0) {
          const vModel = getVehicleModel(a);
          const isModelMatch = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
          if (excludeListModel ? isModelMatch : !isModelMatch) return false;
        } else if (listModel && !includesNormalized(a.car_features?.model || a.brand_model, listModel)) {
          return false;
        }
        if (listVin && !includesNormalized(a.vin, listVin)) {
          return false;
        }
        if (listPlate && !matchesPlate(a.plate, listPlate)) {
          return false;
        }
      } else if (activeTab === 'ald') {
        if (listPlate && !matchesPlate(a.plate, listPlate)) {
          return false;
        }
        if (listBrands.length > 0) {
          const vBrand = getVehicleBrand(a);
          const isBrandMatch = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
          if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
        }
        if (listModels.length > 0) {
          const vModel = getVehicleModel(a);
          const isModelMatch = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
          if (excludeListModel ? isModelMatch : !isModelMatch) return false;
        }
        if (listVersions.length > 0) {
          const vVersion = getVehicleVersion(a);
          const isVersionMatch = valueMatchesSelected(vVersion, listVersions) || (vVersion ? listVersions.some(v => includesNormalized(vVersion, v)) : false);
          if (excludeListVersion ? isVersionMatch : !isVersionMatch) return false;
        }
        if (listColors.length > 0) {
          const vColor = getVehicleColor(a);
          const isColorMatch = valueMatchesSelected(vColor, listColors);
          if (excludeListColor ? isColorMatch : !isColorMatch) return false;
        }
        const parsedKmMin = listKmMin.trim() !== '' && Number.isFinite(Number(listKmMin)) ? Number(listKmMin) : undefined;
        const parsedKmMax = listKmMax.trim() !== '' && Number.isFinite(Number(listKmMax)) ? Number(listKmMax) : undefined;
        if (parsedKmMin !== undefined || parsedKmMax !== undefined) {
          const vKm = getVehicleKm(a);
          if (vKm === null) return false;
          if (parsedKmMin !== undefined && vKm < parsedKmMin) return false;
          if (parsedKmMax !== undefined && vKm > parsedKmMax) return false;
        }
        const parsedPriceMin = listPriceMin.trim() !== '' && Number.isFinite(Number(listPriceMin)) ? Number(listPriceMin) : undefined;
        const parsedPriceMax = listPriceMax.trim() !== '' && Number.isFinite(Number(listPriceMax)) ? Number(listPriceMax) : undefined;
        if (parsedPriceMin !== undefined || parsedPriceMax !== undefined) {
          const vPrice = getVehicleStockPrice(a);
          if (vPrice === null) return false;
          if (parsedPriceMin !== undefined && vPrice < parsedPriceMin) return false;
          if (parsedPriceMax !== undefined && vPrice > parsedPriceMax) return false;
        }
        const parsedYearMin = listYearMin.trim() !== '' && Number.isFinite(Number(listYearMin)) ? Number(listYearMin) : undefined;
        const parsedYearMax = listYearMax.trim() !== '' && Number.isFinite(Number(listYearMax)) ? Number(listYearMax) : undefined;
        if (parsedYearMin !== undefined || parsedYearMax !== undefined) {
          const vYear = getVehicleYear(a);
          if (vYear === null) return false;
          if (parsedYearMin !== undefined && vYear < parsedYearMin) return false;
          if (parsedYearMax !== undefined && vYear > parsedYearMax) return false;
        }
        if (listSociedades.length > 0) {
          const isMatch = valueMatchesSelected(a.sociedad, listSociedades);
          if (excludeListSociedad ? isMatch : !isMatch) return false;
        }
        if (listConcesionarios.length > 0) {
          const vehicleDealers = getVehicleConcesionarios(a);
          const isMatch = multiValueMatchesSelected(vehicleDealers, listConcesionarios);
          if (excludeListConcesionario ? isMatch : !isMatch) return false;
        }
        if (listPortalStatuses.length > 0) {
          const portalVal = a.portal_status || 'No Visible';
          const isMatch = valueMatchesSelected(portalVal, listPortalStatuses);
          if (excludeListPortalStatus ? isMatch : !isMatch) return false;
        }
        if (listEstadosCoche.length > 0) {
          const isMatch = valueMatchesSelected(a.estado_coche, listEstadosCoche);
          if (excludeListEstadoCoche ? isMatch : !isMatch) return false;
        }
        if (listEstadosVenta.length > 0) {
          const rawEv = a.estado_venta || (a.status === 'vendido' ? 'Vendido' : a.status === 'comprado' ? 'En venta' : 'Pendiente');
          const ev = rawEv?.toLowerCase() === 'visible' ? 'En venta' : rawEv;
          const isMatch = valueMatchesSelected(ev, listEstadosVenta);
          if (excludeListEstadoVenta ? isMatch : !isMatch) return false;
        }
      } else {
        if (listBrands.length > 0) {
          const vBrand = getVehicleBrand(a);
          const isBrandMatch = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
          if (excludeListBrand ? isBrandMatch : !isBrandMatch) return false;
        } else if (listBrand && !includesNormalized(a.car_features?.brand || a.brand_model, listBrand)) {
          return false;
        }
        if (listModels.length > 0) {
          const vModel = getVehicleModel(a);
          const isModelMatch = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(m => includesNormalized(a.brand_model, m)) : false);
          if (excludeListModel ? isModelMatch : !isModelMatch) return false;
        } else if (listModel && !includesNormalized(a.car_features?.model || a.brand_model, listModel)) {
          return false;
        }
        if (listVin && !includesNormalized(a.vin, listVin)) {
          return false;
        }
        if (listPlate && !matchesPlate(a.plate, listPlate)) {
          return false;
        }
        if (listSearch) {
          const matchesBrandModel = includesNormalized(a.brand_model, listSearch);
          const matchesClient = includesNormalized(a.client_name, listSearch);
          const matchesPlateNum = matchesPlate(a.plate, listSearch);
          const matchesVinNum = includesNormalized(a.vin, listSearch);
          if (!matchesBrandModel && !matchesClient && !matchesPlateNum && !matchesVinNum) return false;
        }

        if (listVendedores.length > 0) {
          const creatorId = a.userId || a.user_id || '';
          const isVendedorMatch = listVendedores.includes(creatorId);
          if (excludeListVendedor ? isVendedorMatch : !isVendedorMatch) return false;
        }

        if (listAppraisers.length > 0) {
          const appraiserId = a.appraiser_id || '';
          const isAppraiserMatch = listAppraisers.includes(appraiserId);
          if (excludeListAppraiser ? isAppraiserMatch : !isAppraiserMatch) return false;
        }

        if (listStatuses.length > 0) {
          const isStatusMatch = listStatuses.some(sKey => {
            if (sKey === 'comprado') return !!(a.bought || a.status === 'comprado' || a.status === 'vendido');
            if (sKey === 'tasado') return a.status === 'tasado' && !a.bought;
            if (sKey === 'pendiente') return a.status !== 'tasado' && !a.bought && a.status !== 'comprado' && a.status !== 'vendido';
            return false;
          });
          if (excludeListStatus ? isStatusMatch : !isStatusMatch) return false;
        }
      }

      return true;
    });
  }, [
    currentTabAppraisals, activeTab, listPlate, listSociedades, excludeListSociedad,
    listConcesionarios, excludeListConcesionario, listPortalStatuses, excludeListPortalStatus,
    listEstadosVenta, excludeListEstadoVenta, listEstadosCoche, excludeListEstadoCoche, listBrand, listModel, listBrands, excludeListBrand,
    listModels, excludeListModel, listVersions, excludeListVersion, listColors, excludeListColor, listKmMin, listKmMax, listPriceMin, listPriceMax, listYearMin, listYearMax, listVin, listSearch,
    listVendedores, excludeListVendedor, listAppraisers, excludeListAppraiser, listStatuses, excludeListStatus
  ]);

  
  const monthFilteredList = useMemo(() => {
    if (activeTab !== 'appraisals') return filteredList;
    if (!filterMonth && !filterYear) return filteredList;
    
    return filteredList.filter(a => {
      const dateStr = a.created_at || '';
      if (!dateStr) return false;
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return false;
      
      let match = true;
      if (filterYear && d.getFullYear().toString() !== filterYear) match = false;
      if (filterMonth && (d.getMonth() + 1).toString() !== filterMonth) match = false;
      
      return match;
    });
  }, [filteredList, activeTab, filterMonth, filterYear]);

  const loadCatalogs = () => {
    Promise.all([
      getCatalogItems('sociedades'),
      getCatalogItems('origenes'),
      getCatalogItems('estados_coche'),
      getCatalogItems('ubicaciones'),
      getCatalogItems('estados_venta'),
      getCatalogItems('estados_portales'),
      getCatalogItems('tipo_entrada'),
      getCatalogItems('tipos_vo')
    ]).then(([sociedades, origenes, estados_coche, ubicaciones, estados_venta, estados_portales, tipo_entrada, tipos_vo]) => {
      setCatalogs({ sociedades, origenes, estados_coche, ubicaciones, estados_venta, estados_portales, tipo_entrada, tipos_vo });
    }).catch(err => console.error("Error loading catalogs:", err));
  };

  // Reset pagination when activeTab, filters or search query changes
  useEffect(() => {
    setListPage(1);
  }, [
    activeTab,
    dashboardFilter,
    listSearch,
    listBrand,
    listModel,
    listBrands,
    excludeListBrand,
    listModels,
    excludeListModel,
    listVin,
    listPlate,
    listAppraisers,
    excludeListAppraiser,
    listVendedores,
    excludeListVendedor,
    listStatuses,
    excludeListStatus,
    listStores,
    listPortalStatuses,
    listPurchaseOptions,
    excludeListStore,
    excludeListPortalStatus,
    excludeListPurchaseOption,
    listSociedades,
    excludeListSociedad,
    listOrigenes,
    excludeListOrigen,
    listEstadosCoche,
    excludeListEstadoCoche,
    listConcesionarios,
    excludeListConcesionario,
    listEstadosVenta,
    excludeListEstadoVenta
  ]);

  // Sync selectedAppraisal details if list refreshes in the background (e.g. after maquetar is done)
  // Never overwrite a hydrated full document with a slim summary item from paginated list
  useEffect(() => {
    if (selectedAppraisal) {
      // Mismo registro (colección + id): un vehículo y su tasación de origen comparten id
      const updated = appraisals.find(a => claveRegistro(a) === claveRegistro(selectedAppraisal));
      if (updated && !(updated as any)._isSummary && JSON.stringify(updated) !== JSON.stringify(selectedAppraisal)) {
        setSelectedAppraisal(updated);
      }
    }
  }, [appraisals, selectedAppraisal]);

  useEffect(() => {
    if (!user) {
      setHasSharedReports(false);
      return;
    }
    const checkSharedReports = async () => {
      try {
        const q = query(collection(db, 'report_presets'));
        const snap = await getDocs(q);
        const hasShared = snap.docs.some(doc => {
          const data = doc.data();
          const sharedWith = data.sharedWith || [];
          return sharedWith.includes(user.id);
        });
        setHasSharedReports(hasShared);
      } catch (err) {
        console.error("Error checking shared reports:", err);
      }
    };
    checkSharedReports();
  }, [user]);

  useEffect(() => {
    if (activeTab === 'ald' && user) {
      let cancelled = false;
      (async () => {
        try {
          const headers = await getAuthHeaders();
          if (!headers['Authorization']) return;
          const res = await fetch('/api/ald/settings', { headers });
          if (!res.ok || cancelled) return;
          const data = await res.json();
          if (!cancelled && data && data.last_sync) {
            setAldLastSync(data.last_sync);
          }
        } catch (err) {
          console.error("Error fetching ALD settings:", err);
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [activeTab, user]);

  useEffect(() => {
    if (activeTab === 'renting' && user && (user.role === 'admin' || hasPermission(rolePermissions, user.role, 'view_renting'))) {
      fetchRentingSettings();
    }
  }, [activeTab, user, rolePermissions]);

  // Check for duplicate appraisal when plate or VIN changes
  useEffect(() => {
    const checkDuplicate = async () => {
      const identifier = formData.plate?.trim() || formData.vin?.trim();
      if (!identifier || identifier.length < 5 || step !== 0) {
        setDuplicateWarning(null);
        return;
      }

      setIsSearchingDuplicate(true);
      try {
        // Primero comprobamos vía API del servidor (funciona para todos los roles, incluido vendedor, sin violar firestore.rules)
        const checkDupApi = getOptionalDuplicateChecker();
        if (checkDupApi && auth.currentUser) {
          try {
            const dupRes = await checkDupApi({
              plate: formData.plate?.trim() || undefined,
              vin: formData.vin?.trim() || undefined,
            });
            setDuplicateWarning(dupRes.duplicate && dupRes.match ? dupRes.match : null);
            return;
          } catch (apiErr) {
            console.warn("checkDuplicate API fallback:", apiErr);
          }
        }

        // Fallback Firestore: solo consultar toda la colección si firestore.rules permite lectura global al rol
        // (p.ej. 'vendedor' tiene view_all_appraisals vía API, pero en Firestore cliente solo puede leer sus propios docs).
        const canReadAll =
          hasPermission(rolePermissions, user?.role, 'view_all_appraisals') &&
          canReadAllAppraisalsDirectlyInFirestore(user?.role, user?.base_role);
        const appraisalsRef = collection(db, 'appraisals');
        let prevDocs: any[] = [];

        if (formData.plate?.trim()) {
          const qp = canReadAll
            ? query(appraisalsRef, where('plate', '==', formData.plate.trim()), orderBy('created_at', 'desc'), limit(1))
            : user?.id
              ? query(appraisalsRef, where('userId', '==', user.id), where('plate', '==', formData.plate.trim()), limit(1))
              : null;
          if (qp) {
            const snapP = await getDocs(qp);
            prevDocs.push(...snapP.docs);
          }
        }

        if (formData.vin?.trim() && prevDocs.length === 0) {
          const qv = canReadAll
            ? query(appraisalsRef, where('vin', '==', formData.vin.trim()), orderBy('created_at', 'desc'), limit(1))
            : user?.id
              ? query(appraisalsRef, where('userId', '==', user.id), where('vin', '==', formData.vin.trim()), limit(1))
              : null;
          if (qv) {
            const snapV = await getDocs(qv);
            prevDocs.push(...snapV.docs);
          }
        }

        if (prevDocs.length > 0) {
          const bestMatch = prevDocs[0];
          setDuplicateWarning({ ...bestMatch.data(), id: bestMatch.id } as Appraisal);
        } else {
          setDuplicateWarning(null);
        }
      } catch (err) {
        console.warn("Error checking for duplicates:", err);
      } finally {
        setIsSearchingDuplicate(false);
      }
    };

    const timer = setTimeout(checkDuplicate, 800);
    return () => clearTimeout(timer);
  }, [formData.plate, formData.vin, step]);

  const handleUsePreviousData = () => {
    if (!duplicateWarning) return;
    
    // Clone all data except ID and timestamps
    const { id, created_at, updated_at, status, bought, userId, user_id, ...dataToClone } = duplicateWarning as any;
    
    setFormData(prev => ({
      ...prev,
      ...dataToClone,
      // Keep some current fields if they were already filled
      client_name: prev.client_name || dataToClone.client_name,
      client_phone: prev.client_phone || dataToClone.client_phone,
      client_email: prev.client_email || dataToClone.client_email,
      client_dni: prev.client_dni || dataToClone.client_dni,
      // Ensure we keep the identifier that triggered the match
      plate: formData.plate || dataToClone.plate,
      vin: formData.vin || dataToClone.vin
    }));
    
    setDuplicateWarning(null);
  };

  const handleNext = async () => {
    if (step === 0) {
      const isCompraExterna = formData.car_type === 'COMPRA_EXTERNA';
      const isPurchaseType = formData.car_type === 'COMPRA' || formData.car_type === 'DEMO' || formData.car_type === 'COMPRA_EXTERNA' || formData.car_type === 'ALD';
      const currentTipoTasacion = formData.tipo_tasacion || (isPurchaseType ? 'Compra' : 'Retoma');
      const isTipoCompra = currentTipoTasacion === 'Compra' || isPurchaseType;
      const isTipoRetoma = currentTipoTasacion === 'Retoma' && !isPurchaseType;

      if (!isCompraExterna) {
        const missingFields = [];
        if (!formData.plate?.trim()) missingFields.push("Matrícula");
        if (!formData.vin?.trim()) missingFields.push("Bastidor (VIN)");
        
        if (missingFields.length > 0) {
          setValidationError({
            title: "Campos Obligatorios Faltantes",
            message: "La matrícula y el número de bastidor son obligatorios para todos los usuarios para pasar a la siguiente pantalla.",
            items: missingFields
          });
          return;
        }

        // Mandatory validation for non-super admins (everyone except admin role) in Retoma

        if (user?.role === 'invitado' && isTipoRetoma) {
          const missingPhotos = formData.photos?.filter(p => !p.url) || [];
          if (missingPhotos.length > 0) {
            setPhotoValidationFailed(true);
            setValidationError({
              title: "Fotos Obligatorias Faltantes",
              message: "Como cliente (rol Invitado), debes subir obligatoriamente las 20 fotos estandarizadas indicadas para continuar.",
              items: missingPhotos.map(p => p.label)
            });
            return;
          }
        }

        // Mandatory validation for non-super admins (everyone except admin role) in Retoma
        if (user?.role !== 'admin' && isTipoRetoma) {
          const validation = validateAppraisalMandatoryFields(formData.photos, formData.dotacion, user?.role, formData.brand_model, formData.car_type, false, currentTipoTasacion, retomaRequired, compraRequired);
          if (!validation.isValid) {
            setPhotoValidationFailed(true);
            const validationItems = [];
            if (validation.missingPhotos.length > 0) {
              validationItems.push(...validation.missingPhotos);
            }
            if (validation.missingSecondKey) {
              validationItems.push("Especificar si tiene o no Segunda Llave");
            }
            setValidationError({
              title: "Campos Obligatorios Faltantes",
              message: "Como no eres Súper Administrador, es obligatorio rellenar los siguientes campos y subir las siguientes fotos mínimas para continuar:",
              items: validationItems
            });
            return;
          }
        }
      }

      setPhotoValidationFailed(false);

      // Analyze all photos when moving from step 0 (Datos + Photos) to step 1 (Checklist)
      setAnalyzing(true);
      try {
        const validPhotos = formData.photos?.filter(p => p.url) || [];
        setAnalysisTotal(validPhotos.length);
        setAnalysisCurrent(0);
        
        let newMechanical = {};
        let newBodywork = {};
        let newDamages: string[] = [];
        let observationsList: string[] = [];

        let currentIdx = 0;
        for (const photo of validPhotos) {
          currentIdx++;
          setAnalysisCurrent(currentIdx);
          const result = await analyzeImageForDamages(photo.url!, 'image/jpeg');
          
          const mechanicalArray = result?.mechanical || [];
          const bodyworkArray = result?.bodywork || [];
          const damagesArray = result?.damages || [];
          
          mechanicalArray.forEach(id => { (newMechanical as any)[id] = true; });
          bodyworkArray.forEach(id => { (newBodywork as any)[id] = true; });
          damagesArray.forEach(id => { if (!newDamages.includes(id)) newDamages.push(id); });
          
          if (result?.observations && result.observations.trim() !== '') {
            observationsList.push(`[${photo.label}]: ${result.observations.trim()}`);
          }
        }

        setFormData(prev => ({
          ...prev,
          checklist: {
            ...INITIAL_CHECKLIST,
            mechanical: newMechanical,
            bodywork: newBodywork,
            bodywork_damages: newDamages,
            observations: observationsList.join("\n")
          }
        }));
      } catch (err) {
        console.error("Error during batch photo analysis:", err);
      } finally {
        setAnalyzing(false);
      }
    }
    setStep(step + 1);
  };

  const resetForm = () => {
    setFormData({
      client_name: '', client_phone: '', client_email: '', client_dni: '', vn_delivery_date: '',
      interested_in: '',
      plate: '', brand_model: '', km: 0, fuel: 'GASOLINA', reg_date: '', vin: '',
      katashiko: '',
      trim_level: '', has_iva: false, tested: false, tested_by: '', bought: false,
      verified: false, verified_by: '', verified_at: '',
      checklist: INITIAL_CHECKLIST,
      dotacion: INITIAL_DOTACION,
      photos: INITIAL_PHOTOS,
      damage_photos: [],
      valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 0, observations: '' },
      signatures: { client: null, appraiser: null },
      vehicle_condition: 'Vehiculo Ocasion'
    });
    setStep(0);
  };

const safeParseLocalStorage = (key: string, fallback: any = []) => {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch (e) {
    return fallback;
  }
};

  // Sync pending appraisals notifications
  useEffect(() => {
    if (!user) {
      setNotifications([]);
      notificationInitialSyncDoneRef.current = false;
      lastNotificationUserIdRef.current = null;
      return;
    }

    if (lastNotificationUserIdRef.current !== user.id) {
      lastNotificationUserIdRef.current = user.id;
      notificationInitialSyncDoneRef.current = false;
      notificationSessionStartedAtRef.current = Date.now();
    }

    // If appraisals are not fully loaded from Firebase yet, do NOT sync / clean up
    if (!appraisalsLoaded) {
      const savedNotifications = safeParseLocalStorage(`app_notifications_${user.id}`);
      setNotifications(savedNotifications);
      return;
    }

    const savedNotifications = safeParseLocalStorage(`app_notifications_${user.id}`);
    const deletedList = safeParseLocalStorage(`app_deleted_notifications_v2_${user.id}`);

    const { validNotifications, updated, toastNotification } = reconcileAppraisalNotifications({
      appraisals,
      user,
      savedNotifications,
      deletedList,
      isPartialList: serverPaginationActive,
      activeTab,
      listPage,
      isInitialSync: !notificationInitialSyncDoneRef.current,
      sessionStartedAtMs: notificationSessionStartedAtRef.current,
    });

    if (activeTab === 'appraisals') {
      notificationInitialSyncDoneRef.current = true;
    }

    if (updated) {
      localStorage.setItem(`app_notifications_${user.id}`, JSON.stringify(validNotifications));
      setNotifications(validNotifications);
      if (toastNotification) {
        setShowWelcomeNotification(toastNotification);
      }
    } else {
      setNotifications(validNotifications);
    }
  }, [appraisals, user, appraisalsLoaded, usersRolesMap, serverPaginationActive, activeTab, listPage]);

  const handleDeleteNotification = (e: React.MouseEvent, notifId: string) => {
    e.stopPropagation();
    const current = notifications.filter(n => n.id !== notifId);
    setNotifications(current);
    if (user) {
      localStorage.setItem(`app_notifications_${user.id}`, JSON.stringify(current));
      
      const deletedList = safeParseLocalStorage(`app_deleted_notifications_v2_${user.id}`);
      const filtered = deletedList.filter((d: any) => d.appraisalId !== notifId);
      filtered.push({
        appraisalId: notifId,
        deletedAt: new Date().toISOString()
      });
      localStorage.setItem(`app_deleted_notifications_v2_${user.id}`, JSON.stringify(filtered));
    }
  };

  const handleClearAllNotifications = () => {
    if (user) {
      const deletedList = safeParseLocalStorage(`app_deleted_notifications_v2_${user.id}`);
      notifications.forEach(n => {
        const idx = deletedList.findIndex((d: any) => d.appraisalId === n.appraisalId);
        if (idx !== -1) {
          deletedList.splice(idx, 1);
        }
        deletedList.push({
          appraisalId: n.appraisalId,
          deletedAt: new Date().toISOString()
        });
      });
      localStorage.setItem(`app_deleted_notifications_v2_${user.id}`, JSON.stringify(deletedList));
      setNotifications([]);
      localStorage.setItem(`app_notifications_${user.id}`, JSON.stringify([]));
    }
  };

  const openAppraisalDetails = async (appraisal: Appraisal, context?: string) => {
    setSelectedAppraisalContext(context);
    if ((appraisal as any)._isSummary && appraisal.id) {
      setLoadingDetailId(appraisal.id);
      const targetCol = getEntityCollection(appraisal) === COLLECTION_VEHICLES ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS;
      const targetEntity = targetCol === COLLECTION_VEHICLES ? 'vehiculo' : 'tasacion';
      try {
        let fullDoc: Appraisal | null = null;
        const fetchById = getOptionalAppraisalByIdFetcher();
        if (fetchById) {
          try {
            fullDoc = await fetchById(appraisal.id, targetEntity);
          } catch (apiErr) {
            console.warn('[openAppraisalDetails] Fallback a Firestore getDoc para detalle:', apiErr);
          }
        }
        if (!fullDoc) {
          const snap = await getDoc(doc(db, targetCol, appraisal.id));
          if (snap.exists()) {
            fullDoc = normalizeAppraisalRecord({ id: snap.id, _collection: targetCol, ...snap.data() } as Appraisal);
          }
        }
        setSelectedAppraisal(fullDoc ? normalizeAppraisalRecord(fullDoc) : appraisal);
      } catch (err) {
        console.warn('[openAppraisalDetails] No se pudo hidratar el detalle completo:', err);
        setSelectedAppraisal(appraisal);
      } finally {
        setLoadingDetailId(null);
      }
      return;
    }
    setSelectedAppraisal(appraisal);
  };

  const handleNotificationClick = async (appraisalId: string) => {
    setShowNotificationsDropdown(false);
    const appraisal = appraisals.find(a => a.id === appraisalId);
    if (appraisal) {
      await openAppraisalDetails(appraisal);
      return;
    }
    // En modo paginado el vehículo de la notificación puede estar en otra página: lo cargamos por ID
    try {
      let fullDoc: Appraisal | null = null;
      const fetchById = getOptionalAppraisalByIdFetcher();
      if (fetchById) {
        try {
          fullDoc = await fetchById(appraisalId);
        } catch {
          // fallback Firestore
        }
      }
      if (!fullDoc) {
        const snap = await getDoc(doc(db, 'appraisals', appraisalId));
        if (snap.exists()) {
          fullDoc = normalizeAppraisalRecord({ id: snap.id, ...snap.data() } as Appraisal);
        }
      }
      if (fullDoc) {
        setSelectedAppraisal(normalizeAppraisalRecord(fullDoc));
      }
    } catch (err) {
      console.warn('[handleNotificationClick] Error cargando vehículo:', err);
    }
  };

  useEffect(() => {
    // Safety timeout to ensure authReady is ALWAYS true quickly
    const safetyTimeout = setTimeout(() => {
      setAuthReady(prev => {
        if (!prev) console.warn("Forcing authReady via safety timeout");
        return true;
      });
    }, 1200);

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          const userRef = doc(db, 'users', firebaseUser.uid);
          let userData: User;
          
          // Seed admin check
          const isAdminSeed = esCorreoPropietario(firebaseUser.email);
          
          try {
            const userDoc = await getDoc(userRef);
            if (userDoc.exists()) {
              const data = userDoc.data();
              userData = { id: firebaseUser.uid, ...data } as User;
              
              // Check if invited user account has expired
              if (userData.is_invited || userData.role === 'invitado') {
                if (userData.expires_at) {
                  const expiresAtMs = typeof userData.expires_at === 'string'
                    ? new Date(userData.expires_at).getTime()
                    : ((userData.expires_at as any)?.toDate ? (userData.expires_at as any).toDate().getTime() : new Date(userData.expires_at).getTime());
                  if (!isNaN(expiresAtMs) && Date.now() > expiresAtMs) {
                    console.warn(`[Auth Guard] Invited user ${firebaseUser.email} expired at ${new Date(expiresAtMs).toISOString()}`);
                    await signOut(auth);
                    setUser(null);
                    setView('login');
                    setLoginError("Tu invitación de acceso ha expirado. Por favor, contacta con tu asesor o concesionario para renovarla.");
                    return;
                  }
                }
              }

              // If it's a seed admin but role is wrong, update it
              if (isAdminSeed && userData.role !== 'admin') {
                userData.role = 'admin';
                await setDoc(userRef, { role: 'admin' }, { merge: true });
              }
              setUser(userData);
              setView('dashboard');
              fetchUsersMap();
              loadCatalogs();
            } else if (isAdminSeed) {
              // Only create user doc automatically if it is a system seed admin
              userData = { 
                id: firebaseUser.uid, 
                username: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Admin', 
                role: 'admin',
                email: firebaseUser.email || undefined
              } as User;
              
              await setDoc(userRef, {
                username: userData.username,
                role: 'admin',
                email: userData.email,
                created_at: serverTimestamp()
              });
              setUser(userData);
              setView('dashboard');
              fetchUsersMap();
              loadCatalogs();
            } else {
              // User profile does not exist in Firestore (user was deleted by admin)
              console.warn(`[Auth Guard] User ${firebaseUser.email} (UID ${firebaseUser.uid}) has no profile document in Firestore. Logging out and cleaning orphaned auth account.`);
              await deleteUser(firebaseUser).catch(() => {});
              await signOut(auth);
              setUser(null);
              setView('login');
              setLoginError("Tu usuario no está registrado en el sistema o ha sido eliminado por un administrador.");
              return;
            }
          } catch (docErr: any) {
            console.error("Firestore initial doc error (detailed):", docErr);
            const isQuotaError = String(docErr).includes('Quota exceeded') || String(docErr).includes('quota');
            if (isQuotaError) {
              setSystemError("Se ha superado la cuota gratuita de lectura de base de datos. Por favor, intente más tarde.");
            }
            if (isAdminSeed) {
              userData = { 
                id: firebaseUser.uid, 
                username: firebaseUser.email?.split('@')[0] || 'Admin', 
                role: 'admin',
                email: firebaseUser.email || undefined
              };
              setUser(userData);
              setView('dashboard');
            } else {
              await signOut(auth).catch(() => {});
              setUser(null);
              setView('login');
              setLoginError("No se pudo verificar el perfil de usuario. Acceso no autorizado.");
            }
          }
        } else {
          setUser(null);
          setView('login');
        }
      } catch (err) {
        console.error("Major auth listener error:", err);
      } finally {
        setAuthReady(true);
        clearTimeout(safetyTimeout);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(safetyTimeout);
    };
  }, []);

  const handleForgotPassword = async () => {
    // Hispanesa: con el correo desactivado nunca se recurre al envío de Firebase.
    const correoBloqueado = Boolean((window as any).__BAFER_RUNTIME_CONFIG__?.correoDesactivado);
    if (!loginData.username) {
      setLoginError("Por favor, introduce tu correo electrónico para recuperar la contraseña.");
      return;
    }
    setLoading(true);
    setLoginError(null);
    const email = loginData.username.includes('@') ? loginData.username : `${loginData.username}@bafer.local`;
    try {
      const res = await fetch('/api/auth/send-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();

      if (data.fallbackToClient && !correoBloqueado) {
        await sendPasswordResetEmail(auth, email);
        alert("Se ha enviado un correo con instrucciones para restablecer tu contraseña.");
        return;
      }
      if (data.fallbackToClient && correoBloqueado) {
        setLoginError("El correo está desactivado en este entorno. Pide a un administrador que te cambie la contraseña.");
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || "Error al solicitar el restablecimiento de contraseña.");
      }

      if (data.sentViaEmail) {
        alert("Se ha enviado un correo con instrucciones para restablecer tu contraseña.");
      } else if (data.resetLink) {
        setResetLinkModal(data.resetLink);
      } else {
        alert(data.message || "Proceso completado correctamente.");
      }
    } catch (err: any) {
      console.warn("Server reset endpoint error, trying client SDK fallback:", err);
      if (correoBloqueado) {
        setLoginError("El correo está desactivado en este entorno. Pide a un administrador que te cambie la contraseña.");
        return;
      }
      try {
        await sendPasswordResetEmail(auth, email);
        alert("Se ha enviado un correo con instrucciones para restablecer tu contraseña.");
      } catch (clientErr: any) {
        console.error(clientErr);
        if (clientErr.code === 'auth/user-not-found') {
          setLoginError("No existe ninguna cuenta asociada a este correo electrónico.");
        } else {
          setLoginError(clientErr.message || err.message || "Error al enviar la solicitud de recuperación.");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLoginError(null);
    try {
      // Support the 'admin' seed username by appending a dummy domain for Firebase Auth
      const email = loginData.username.includes('@') ? loginData.username : `${loginData.username}@bafer.local`;
      
      try {
        await signInWithEmailAndPassword(auth, email, loginData.password);
        
        const isAdminSeed = esCorreoPropietario(email);
        const userRef = doc(db, 'users', auth.currentUser!.uid);
        const userDoc = await getDoc(userRef);

        // If user was deleted by admin and has no profile document, immediately purge auth and reject login
        if (!userDoc.exists() && !isAdminSeed) {
          console.warn(`[Login Guard] User ${email} does not exist in Firestore. Purging deleted account.`);
          await deleteUser(auth.currentUser!).catch(() => {});
          await signOut(auth);
          setLoginError("Tu usuario no está registrado en el sistema o ha sido eliminado por un administrador.");
          return;
        }

        // Check if invited user account has expired
        if (userDoc.exists()) {
          const docData = userDoc.data();
          if (docData?.is_invited || docData?.role === 'invitado') {
            if (docData.expires_at) {
              const expiresAtMs = typeof docData.expires_at === 'string'
                ? new Date(docData.expires_at).getTime()
                : ((docData.expires_at as any)?.toDate ? (docData.expires_at as any).toDate().getTime() : new Date(docData.expires_at).getTime());
              if (!isNaN(expiresAtMs) && Date.now() > expiresAtMs) {
                console.warn(`[Login Guard] Invited user ${email} expired at ${new Date(expiresAtMs).toISOString()}`);
                await signOut(auth);
                setLoginError("Tu invitación de acceso ha expirado. Por favor, contacta con tu asesor o concesionario para renovarla.");
                return;
              }
            }
          }
        }

        // After successful sign in, ensure the Firestore document exists for seed admin
        if (isAdminSeed && (!userDoc.exists() || userDoc.data()?.role !== 'admin')) {
          await setDoc(userRef, {
            username: email.toLowerCase() === 'admin@bafer.local' ? 'admin' : (auth.currentUser!.displayName || email.split('@')[0]),
            role: 'admin',
            email: email,
            updated_at: serverTimestamp()
          }, { merge: true });
        }
      } catch (authErr: any) {
        console.error("Auth Error Code:", authErr.code);
        
        // Handle specific Firebase Auth errors
        if (authErr.code === 'auth/operation-not-allowed') {
          setLoginError("Configuración requerida: Debes activar 'Correo electrónico/contraseña' en el Sign-in method de tu consola de Firebase Auth.");
          return;
        }
        throw authErr;
      }
    } catch (err: any) {
      setLoginError("Error: " + (err.message || "Credenciales inválidas"));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setLoginError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      setLoginError("Error al entrar con Google: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const pendingLocalAppraisalsRef = useRef<Map<string, Appraisal>>(new Map());

  const buildCurrentPageQuery = (overrides?: {
    tab?: 'appraisals' | 'compras' | 'ald' | 'renting';
    page?: number;
    fresh?: boolean;
  }): AppraisalsPageQuery & { fresh?: boolean } => {
    const resolvedTab =
      overrides?.tab ||
      (activeTab === 'compras' || activeTab === 'ald' || activeTab === 'renting'
        ? activeTab
        : 'appraisals');
    return {
      tab: resolvedTab,
      page: overrides?.page ?? listPage,
      pageSize: itemsPerPage,
      incluirAyvens,
      plate: listPlate,
      vin: listVin,
      search: listSearch,
      brand: listBrand,
      model: listModel,
      brands: listBrands,
      excludeBrand: excludeListBrand,
      models: listModels,
      excludeModel: excludeListModel,
      versions: listVersions,
      excludeVersion: excludeListVersion,
      colors: listColors,
      excludeColor: excludeListColor,
      kmMin: listKmMin.trim() !== '' && Number.isFinite(Number(listKmMin)) ? Number(listKmMin) : undefined,
      kmMax: listKmMax.trim() !== '' && Number.isFinite(Number(listKmMax)) ? Number(listKmMax) : undefined,
      priceMin: listPriceMin.trim() !== '' && Number.isFinite(Number(listPriceMin)) ? Number(listPriceMin) : undefined,
      priceMax: listPriceMax.trim() !== '' && Number.isFinite(Number(listPriceMax)) ? Number(listPriceMax) : undefined,
      yearMin: listYearMin.trim() !== '' && Number.isFinite(Number(listYearMin)) ? Number(listYearMin) : undefined,
      yearMax: listYearMax.trim() !== '' && Number.isFinite(Number(listYearMax)) ? Number(listYearMax) : undefined,
      sociedades: listSociedades,
      excludeSociedad: excludeListSociedad,
      concesionarios: listConcesionarios,
      excludeConcesionario: excludeListConcesionario,
      portalStatuses: listPortalStatuses,
      excludePortalStatus: excludeListPortalStatus,
      estadosCoche: listEstadosCoche,
      excludeEstadoCoche: excludeListEstadoCoche,
      estadosVenta: listEstadosVenta,
      excludeEstadoVenta: excludeListEstadoVenta,
      vendedores: listVendedores,
      excludeVendedor: excludeListVendedor,
      appraisers: listAppraisers,
      excludeAppraiser: excludeListAppraiser,
      statuses: listStatuses,
      excludeStatus: excludeListStatus,
      filterYear,
      filterMonth,
      fresh: overrides?.fresh,
    };
  };

  const fetchServerPage = async (
    queryParams: AppraisalsPageQuery & { fresh?: boolean }
  ): Promise<boolean> => {
    const fetchPage = getOptionalAppraisalsPageFetcher();
    if (!fetchPage) return false;
    const reqId = ++pageRequestIdRef.current;
    setPageLoading(true);
    try {
      const result = await fetchPage(queryParams);
      if (reqId !== pageRequestIdRef.current) return true;

      const formattedPage = result.appraisals.map(normalizeAppraisalRecord);
      const fetchedIds = new Set(formattedPage.map(item => item.id).filter(Boolean));
      const nowMs = Date.now();
      for (const [pendingId, pendingItem] of pendingLocalAppraisalsRef.current.entries()) {
        const ageMs = nowMs - new Date(pendingItem.created_at || nowMs).getTime();
        if (fetchedIds.has(pendingId) || ageMs > 5 * 60 * 1000) {
          pendingLocalAppraisalsRef.current.delete(pendingId);
        }
      }

      let finalPage = formattedPage;
      let extraPendingCount = 0;
      if ((queryParams.page ?? 1) === 1 && pendingLocalAppraisalsRef.current.size > 0) {
        const pendingValues = Array.from(pendingLocalAppraisalsRef.current.values());
        const tab = queryParams.tab || 'appraisals';
        const matchingPending = pendingValues.filter(p => {
          if (tab === 'compras') return isCompraRecord(p);
          if (tab === 'ald') return isStockRecord(p) && (queryParams.incluirAyvens || !esCocheAyvens(p));
          if (tab === 'renting') return isRentingRecord(p);
          return isTasacionRecord(p);
        });
        extraPendingCount = matchingPending.filter(p => !fetchedIds.has(p.id)).length;
        if (matchingPending.length > 0) {
          finalPage = mergeAppraisalsWithPending(formattedPage, matchingPending).slice(0, itemsPerPage);
        }
      }

      setAppraisals(finalPage);
      setServerPaginationActive(true);
      setServerTotalItems(result.total + extraPendingCount);
      setServerCounts(
        extraPendingCount > 0
          ? {
              ...result.counts,
              filteredTotal: result.counts.filteredTotal + extraPendingCount,
              monthFilteredTotal: result.counts.monthFilteredTotal + extraPendingCount,
            }
          : result.counts
      );
      setServerFilterOptions(result.filterOptions);
      if (queryParams.fresh) {
        setReportsAppraisals(null);
      }
      setAppraisalsLoaded(true);
      return true;
    } finally {
      if (reqId === pageRequestIdRef.current) {
        setPageLoading(false);
      }
    }
  };

  const fetchAppraisalsFromFirestoreFallback = async (userToUse: NonNullable<typeof user>): Promise<Appraisal[]> => {
    const appraisalsRef = collection(db, COLLECTION_APPRAISALS);
    const vehiclesRef = collection(db, COLLECTION_VEHICLES);
    const dedupeMap = new Map<string, Appraisal>();

    const queryOwnRecords = async () => {
      const [snapA1, snapA2, snapV1, snapV2] = await Promise.all([
        getDocs(query(appraisalsRef, where('userId', '==', userToUse.id))).catch(() => ({ docs: [] as any[] })),
        getDocs(query(appraisalsRef, where('user_id', '==', userToUse.id))).catch(() => ({ docs: [] as any[] })),
        getDocs(query(vehiclesRef, where('userId', '==', userToUse.id))).catch(() => ({ docs: [] as any[] })),
        getDocs(query(vehiclesRef, where('user_id', '==', userToUse.id))).catch(() => ({ docs: [] as any[] })),
      ]);
      const vehicleDocs = [...snapV1.docs, ...snapV2.docs].filter((d: any) => {
        const data = d.data() || {};
        return data.entity_type === 'vehiculo' || ['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD'].includes(data.car_type || '');
      });
      const hasSep = vehicleDocs.length > 0;
      vehicleDocs.forEach((d: any) => {
        dedupeMap.set(`${COLLECTION_VEHICLES}:${d.id}`, { id: d.id, _collection: COLLECTION_VEHICLES, entity_type: 'vehiculo', ...d.data() } as Appraisal);
      });
      [...snapA1.docs, ...snapA2.docs].forEach((d: any) => {
        dedupeMap.set(`${COLLECTION_APPRAISALS}:${d.id}`, { id: d.id, ...(hasSep ? { _collection: COLLECTION_APPRAISALS, entity_type: 'tasacion' } : {}), ...d.data() } as Appraisal);
      });
      return Array.from(dedupeMap.values());
    };

    // Evita condición de carrera inicial cuando rolePermissions aún no llegó por onSnapshot
    let effectivePerms = rolePermissions;
    if (!effectivePerms) {
      try {
        const permSnap = await getDoc(doc(db, 'settings', 'role_permissions'));
        if (permSnap.exists()) {
          effectivePerms = permSnap.data();
        }
      } catch (permErr: any) {
        console.warn("fetchAppraisals: no se pudo leer role_permissions en fallback", permErr);
        void reportClientError({
          severity: 'warning',
          source: 'firestore',
          category: 'firestore_permissions_read_fallback',
          message: permErr?.message || 'Error leyendo settings/role_permissions en fallback',
          route: 'firestore:get:settings/role_permissions',
          user_role: userToUse.role,
        });
      }
    }

    if (
      !hasPermission(effectivePerms, userToUse.role, 'view_all_appraisals') ||
      !canReadAllAppraisalsDirectlyInFirestore(userToUse.role, userToUse.base_role)
    ) {
      return queryOwnRecords();
    }

    // Admin/Tasador/Tasador-Creador/Empleado - See all, con fallback seguro a registros propios ante PERMISSION_DENIED
    try {
      const q = query(appraisalsRef, orderBy('created_at', 'desc'));
      const [snapA, snapV] = await Promise.all([
        getDocs(q),
        getDocs(vehiclesRef).catch(() => ({ docs: [] as any[] })),
      ]);
      const vehicleDocs = (snapV?.docs || []).filter((d: any) => {
        const data = d.data() || {};
        return data.entity_type === 'vehiculo' || ['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD'].includes(data.car_type || '');
      });
      const hasSep = vehicleDocs.length > 0;
      vehicleDocs.forEach((d: any) => {
        dedupeMap.set(`${COLLECTION_VEHICLES}:${d.id}`, { id: d.id, _collection: COLLECTION_VEHICLES, entity_type: 'vehiculo', ...d.data() } as Appraisal);
      });
      snapA.docs.forEach((d: any) => {
        dedupeMap.set(`${COLLECTION_APPRAISALS}:${d.id}`, { id: d.id, ...(hasSep ? { _collection: COLLECTION_APPRAISALS, entity_type: 'tasacion' } : {}), ...d.data() } as Appraisal);
      });
      let data = Array.from(dedupeMap.values());

      // If count is 0, maybe there's a problem with orderBy (missing fields)
      if (data.length === 0) {
        const snapFallback = await getDocs(query(appraisalsRef, limit(50)));
        if (snapFallback.size > 0) {
          snapFallback.docs.forEach(d => {
            dedupeMap.set(`${COLLECTION_APPRAISALS}:${d.id}`, { id: d.id, ...d.data() } as Appraisal);
          });
          data = Array.from(dedupeMap.values());
        }
      }
      return data;
    } catch (allReadErr: any) {
      const msg = String(allReadErr?.code || allReadErr?.message || allReadErr);
      if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions')) {
        console.warn("fetchAppraisals: sin permisos para lectura global, cargando registros propios", allReadErr);
        void reportClientError({
          severity: 'error',
          source: 'firestore',
          category: 'firestore_permission_fallback',
          message: `Lectura global rechazada para rol "${userToUse.role}": ${msg}`,
          stack: allReadErr?.stack,
          route: 'firestore:list:appraisals',
          user_role: userToUse.role,
        });
        return queryOwnRecords();
      }
      throw allReadErr;
    }
  };

  const fetchAppraisals = async (
    currentUser = user,
    options?: { fresh?: boolean; pageOverride?: number; tabOverride?: 'appraisals' | 'compras' | 'ald' | 'renting' }
  ) => {
    const userToUse = (currentUser && typeof currentUser === 'object' && 'id' in currentUser) ? currentUser : user;
    if (!userToUse) {
      return;
    }
    
    // Refresh users map whenever we fetch appraisals to ensure names are up to date
    fetchUsersMap();
    
    try {
      let data: Appraisal[] = [];

      // Modo paginado real: trae solo los registros de la página actual + contadores del servidor.
      // Si el módulo está mockeado solo con fetchAppraisalsFromApi (tests legados) usa la carga completa.
      // Si la API no responde, se mantiene la lectura directa de Firestore de siempre.
      let loadedFromApi = false;
      try {
        if (getOptionalAppraisalsPageFetcher()) {
          const ok = await fetchServerPage(
            buildCurrentPageQuery({
              tab: options?.tabOverride,
              page: options?.pageOverride,
              fresh: options?.fresh ?? true,
            })
          );
          if (ok) return;
        }
        data = await appraisalsApi.fetchAppraisalsFromApi();
        setServerPaginationActive(false);
        loadedFromApi = true;
      } catch (apiError: any) {
        setServerPaginationActive(false);
        console.warn("fetchAppraisals: /api/appraisals no disponible, se lee de Firestore", apiError);
        void reportClientError({
          severity: 'warning',
          source: 'client',
          category: 'appraisal_api_fallback',
          message: apiError?.message || 'Error al consultar /api/appraisals, usando fallback Firestore',
          stack: apiError?.stack,
          route: 'GET /api/appraisals',
          user_role: userToUse.role,
        });
      }

      if (!loadedFromApi) {
        data = await fetchAppraisalsFromFirestoreFallback(userToUse);
      }

      // Format data
      const formattedData = sortAppraisalsByCreatedDesc(data.map(normalizeAppraisalRecord));
      const fetchedIds = new Set(formattedData.map(item => item.id).filter(Boolean));
      const nowMs = Date.now();
      for (const [pendingId, pendingItem] of pendingLocalAppraisalsRef.current.entries()) {
        const ageMs = nowMs - new Date(pendingItem.created_at || nowMs).getTime();
        if (fetchedIds.has(pendingId) || ageMs > 5 * 60 * 1000) {
          pendingLocalAppraisalsRef.current.delete(pendingId);
        }
      }

      const finalData = mergeAppraisalsWithPending(
        formattedData,
        Array.from(pendingLocalAppraisalsRef.current.values())
      );

      setAppraisals(finalData);
      setAppraisalsLoaded(true);
    } catch (error: any) {
      console.error("fetchAppraisals caught error:", error);
      const isQuotaError = String(error).includes('Quota exceeded') || String(error).includes('quota');
      if (isQuotaError) {
        setSystemError("Se ha superado la cuota gratuita de lectura de base de datos. Por favor, intente más tarde.");
      } else {
        setSystemError("No se pudieron recargar todas las tasaciones desde el servidor. Revisa tu conexión o recarga la página.");
      }
      if (pendingLocalAppraisalsRef.current.size > 0) {
        setAppraisals(prev => mergeAppraisalsWithPending(prev, Array.from(pendingLocalAppraisalsRef.current.values())));
      }
      void reportClientError({
        severity: 'critical',
        source: 'client',
        category: 'appraisal_fetch_failed',
        message: error?.message || String(error),
        stack: error?.stack,
        route: 'fetchAppraisals',
        user_role: userToUse.role,
      });
      try { handleFirestoreError(error, OperationType.LIST, 'appraisals'); } catch (e) {}
    } finally {
      setAppraisalsLoaded(true); // Ensure we set loaded to prevent infinite loading state or block
    }
  };

  useEffect(() => {
    if (user && db) {
      let wasSyncing = false;
      const unsub = onSnapshot(doc(db, 'settings', 'renting_sync_status'), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setRentingSyncProgress(data);
          setIsSyncingRenting(data.isSyncing === true);
          
          if (data.isSyncing === false && wasSyncing) {
            // Auto refresh when done
            fetchAppraisals(user).catch(console.error);
          }
          wasSyncing = data.isSyncing === true;
        }
      });
      return () => unsub();
    }
  }, [user]);

  // Carga inicial ligera: en modo paginado solo pide la página 1 + contadores (~10-20 KB).
  const cargaInicialDe = useRef<string | null>(null);
  const skipNextServerPageEffectRef = useRef(false);
  useEffect(() => {
    if (user && cargaInicialDe.current !== user.id) {
      cargaInicialDe.current = user.id;
      skipNextServerPageEffectRef.current = true;
      void flushQueuedClientErrors();
      fetchAppraisals(user, { fresh: false }).catch(err => console.error("Initial fetch failed:", err));
    }
  }, [user]);

  // Paginación y filtrado real en servidor al cambiar de página, pestaña o filtros
  useEffect(() => {
    if (!user || !serverPaginationActive) return;
    if (activeTab !== 'appraisals' && activeTab !== 'compras' && activeTab !== 'ald' && activeTab !== 'renting') {
      return;
    }
    if (skipNextServerPageEffectRef.current) {
      skipNextServerPageEffectRef.current = false;
      return;
    }
    const hasTextFilter = Boolean(
      listSearch || listPlate || listVin || listBrand || listModel ||
      listKmMin || listKmMax || listPriceMin || listPriceMax || listYearMin || listYearMax
    );
    const delayMs = hasTextFilter ? 250 : 0;
    const timer = setTimeout(() => {
      fetchServerPage(buildCurrentPageQuery({ fresh: false })).catch(err => {
        console.warn('[ServerPagination] Error cargando página:', err);
      });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [
    user,
    serverPaginationActive,
    activeTab,
    listPage,
    incluirAyvens,
    listSearch,
    listPlate,
    listVin,
    listBrand,
    listModel,
    listBrands,
    excludeListBrand,
    listModels,
    excludeListModel,
    listVersions,
    excludeListVersion,
    listColors,
    excludeListColor,
    listKmMin,
    listKmMax,
    listPriceMin,
    listPriceMax,
    listYearMin,
    listYearMax,
    listSociedades,
    excludeListSociedad,
    listConcesionarios,
    excludeListConcesionario,
    listPortalStatuses,
    excludeListPortalStatus,
    listEstadosCoche,
    excludeListEstadoCoche,
    listEstadosVenta,
    excludeListEstadoVenta,
    listVendedores,
    excludeListVendedor,
    listAppraisers,
    excludeListAppraiser,
    listStatuses,
    excludeListStatus,
    filterYear,
    filterMonth,
  ]);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (reportsUserIdRef.current !== nextUserId) {
      reportsUserIdRef.current = nextUserId;
      reportsInFlightRef.current = false;
      reportsRequestIdRef.current += 1;
      setReportsAppraisals(null);
      setReportsLoading(false);
      setReportsError(null);
    }
  }, [user?.id]);

  // Cargar ofertas de renting (entidad `renting_ofertas`) bajo demanda al entrar a Informes
  useEffect(() => {
    if (!user || activeTab !== 'reports') return;
    if (!hasPermission(rolePermissions, user.role, 'view_renting') && user.role !== 'admin') return;
    let cancelled = false;
    rentingApi.listar()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.ofertas)) {
          setReportsRentingOffers(res.ofertas);
        }
      })
      .catch((err) => {
        console.warn('[Reports] No se pudieron cargar las ofertas de renting:', err);
      });
    return () => { cancelled = true; };
  }, [user?.id, user?.role, activeTab, rolePermissions, reportsReloadToken]);

  // Carga completa bajo demanda solo cuando el usuario abre la pestaña Informes
  useEffect(() => {
    if (!user || !serverPaginationActive || activeTab !== 'reports' || reportsAppraisals !== null) {
      return;
    }
    if (reportsInFlightRef.current) {
      return;
    }

    let cancelled = false;
    const reqId = ++reportsRequestIdRef.current;
    const targetUserId = user.id;
    reportsInFlightRef.current = true;
    setReportsError(null);
    setReportsLoading(true);

    (async () => {
      try {
        let all: Appraisal[];
        try {
          all = await appraisalsApi.fetchAppraisalsFromApi();
        } catch (apiErr: any) {
          console.warn('[Reports] /api/appraisals falló, intentando fallback Firestore:', apiErr);
          void reportClientError({
            severity: 'warning',
            source: 'client',
            category: 'reports_api_fallback',
            message: apiErr?.message || 'Error al consultar /api/appraisals en Informes, usando fallback Firestore',
            stack: apiErr?.stack,
            route: 'GET /api/appraisals',
            user_role: user.role,
          });
          all = await fetchAppraisalsFromFirestoreFallback(user);
        }

        if (!cancelled && reqId === reportsRequestIdRef.current && reportsUserIdRef.current === targetUserId) {
          const formatted = sortAppraisalsByCreatedDesc(all.map(normalizeAppraisalRecord));
          const merged = mergeAppraisalsWithPending(
            formatted,
            Array.from(pendingLocalAppraisalsRef.current.values())
          );
          setReportsAppraisals(merged);
        }
      } catch (err: any) {
        console.error('[Reports] Error cargando listado completo para informes:', err);
        if (!cancelled && reqId === reportsRequestIdRef.current) {
          setReportsError(err?.message || 'No se pudieron cargar los datos completos para informes.');
        }
      } finally {
        if (reqId === reportsRequestIdRef.current) {
          reportsInFlightRef.current = false;
          setReportsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      reportsInFlightRef.current = false;
    };
  }, [user?.id, user?.role, serverPaginationActive, activeTab, reportsAppraisals, reportsReloadToken]);

  const handleExportCurrentTabExcel = async () => {
    if (activeTab !== 'compras' && activeTab !== 'ald' && activeTab !== 'appraisals') return;
    const tabFileName = activeTab === 'ald' ? 'stock' : activeTab === 'compras' ? 'compras' : 'tasaciones';
    const tabSheetName = activeTab === 'ald' ? 'Stock' : activeTab === 'compras' ? 'Compras' : 'Tasaciones';

    if (!serverPaginationActive) {
      exportarExcel(tabFileName, tabSheetName, columnasExcelCoches(activeTab, usersMap), monthFilteredList);
      return;
    }

    setExportingExcel(true);
    try {
      let fullList = reportsAppraisals;
      if (!fullList) {
        const fetched = await appraisalsApi.fetchAppraisalsFromApi();
        fullList = sortAppraisalsByCreatedDesc(fetched.map(normalizeAppraisalRecord));
        setReportsAppraisals(fullList);
      }
      const canViewAll = hasPermission(rolePermissions, user?.role, 'view_all_appraisals');
      const tabPool = fullList.filter(a => {
        const isRenting = isRentingRecord(a);
        const isAld = a.car_type === 'ALD';
        if (activeTab === 'ald') return isStockRecord(a) && (incluirAyvens || !esCocheAyvens(a));
        if (activeTab === 'compras') return isCompraRecord(a);
        if (isRenting || isAld) return false;
        if (!canViewAll && !isOwnRecord(a, user?.id)) return false;
        return isTasacionRecord(a);
      });
      const filteredForExport = tabPool.filter(a => {
        if (activeTab === 'compras' || activeTab === 'ald') {
          if (listPlate && !matchesPlate(a.plate, listPlate)) return false;
          if (listBrands.length > 0) {
            const vBrand = getVehicleBrand(a);
            const m = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
            if (excludeListBrand ? m : !m) return false;
          }
          if (listModels.length > 0) {
            const vModel = getVehicleModel(a);
            const m = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(mo => includesNormalized(a.brand_model, mo)) : false);
            if (excludeListModel ? m : !m) return false;
          }
          if (listVersions.length > 0) {
            const vVersion = getVehicleVersion(a);
            const m = valueMatchesSelected(vVersion, listVersions) || (vVersion ? listVersions.some(v => includesNormalized(vVersion, v)) : false);
            if (excludeListVersion ? m : !m) return false;
          }
          if (listColors.length > 0) {
            const vColor = getVehicleColor(a);
            const m = valueMatchesSelected(vColor, listColors);
            if (excludeListColor ? m : !m) return false;
          }
          if (listKmMin.trim() !== '' || listKmMax.trim() !== '') {
            const vKm = getVehicleKm(a);
            if (vKm === null) return false;
            if (listKmMin.trim() !== '' && Number.isFinite(Number(listKmMin)) && vKm < Number(listKmMin)) return false;
            if (listKmMax.trim() !== '' && Number.isFinite(Number(listKmMax)) && vKm > Number(listKmMax)) return false;
          }
          if (listPriceMin.trim() !== '' || listPriceMax.trim() !== '') {
            const vPrice = getVehicleStockPrice(a);
            if (vPrice === null) return false;
            if (listPriceMin.trim() !== '' && Number.isFinite(Number(listPriceMin)) && vPrice < Number(listPriceMin)) return false;
            if (listPriceMax.trim() !== '' && Number.isFinite(Number(listPriceMax)) && vPrice > Number(listPriceMax)) return false;
          }
          if (listYearMin.trim() !== '' || listYearMax.trim() !== '') {
            const vYear = getVehicleYear(a);
            if (vYear === null) return false;
            if (listYearMin.trim() !== '' && Number.isFinite(Number(listYearMin)) && vYear < Number(listYearMin)) return false;
            if (listYearMax.trim() !== '' && Number.isFinite(Number(listYearMax)) && vYear > Number(listYearMax)) return false;
          }
          if (listSociedades.length > 0 && (excludeListSociedad ? valueMatchesSelected(a.sociedad, listSociedades) : !valueMatchesSelected(a.sociedad, listSociedades))) return false;
          if (listConcesionarios.length > 0) {
            const m = multiValueMatchesSelected(getVehicleConcesionarios(a), listConcesionarios);
            if (excludeListConcesionario ? m : !m) return false;
          }
          if (listPortalStatuses.length > 0) {
            const m = valueMatchesSelected(a.portal_status || 'No Visible', listPortalStatuses);
            if (excludeListPortalStatus ? m : !m) return false;
          }
          if (listEstadosCoche.length > 0 && (excludeListEstadoCoche ? valueMatchesSelected(a.estado_coche, listEstadosCoche) : !valueMatchesSelected(a.estado_coche, listEstadosCoche))) return false;
          if (listEstadosVenta.length > 0) {
            const rawEv = a.estado_venta || (a.status === 'vendido' ? 'Vendido' : a.status === 'comprado' ? 'En venta' : 'Pendiente');
            const ev = rawEv?.toLowerCase() === 'visible' ? 'En venta' : rawEv;
            const m = valueMatchesSelected(ev, listEstadosVenta);
            if (excludeListEstadoVenta ? m : !m) return false;
          }
          return true;
        }
        if (listBrands.length > 0) {
          const vBrand = getVehicleBrand(a);
          const m = valueMatchesSelected(vBrand, listBrands) || (a.brand_model ? listBrands.some(b => includesNormalized(a.brand_model, b)) : false);
          if (excludeListBrand ? m : !m) return false;
        } else if (listBrand && !includesNormalized(a.car_features?.brand || a.brand_model, listBrand)) return false;
        if (listModels.length > 0) {
          const vModel = getVehicleModel(a);
          const m = valueMatchesSelected(vModel, listModels) || (a.brand_model ? listModels.some(mo => includesNormalized(a.brand_model, mo)) : false);
          if (excludeListModel ? m : !m) return false;
        } else if (listModel && !includesNormalized(a.car_features?.model || a.brand_model, listModel)) return false;
        if (listVin && !includesNormalized(a.vin, listVin)) return false;
        if (listPlate && !matchesPlate(a.plate, listPlate)) return false;
        if (listSearch && !includesNormalized(a.brand_model, listSearch) && !includesNormalized(a.client_name, listSearch) && !matchesPlate(a.plate, listSearch) && !includesNormalized(a.vin, listSearch)) return false;
        if (listVendedores.length > 0) {
          const m = listVendedores.includes(a.userId || a.user_id || '');
          if (excludeListVendedor ? m : !m) return false;
        }
        if (listAppraisers.length > 0) {
          const m = listAppraisers.includes(a.appraiser_id || '');
          if (excludeListAppraiser ? m : !m) return false;
        }
        if (listStatuses.length > 0) {
          const m = listStatuses.some(sKey => {
            if (sKey === 'comprado') return !!(a.bought || a.status === 'comprado' || a.status === 'vendido');
            if (sKey === 'tasado') return a.status === 'tasado' && !a.bought;
            if (sKey === 'pendiente') return a.status !== 'tasado' && !a.bought && a.status !== 'comprado' && a.status !== 'vendido';
            return false;
          });
          if (excludeListStatus ? m : !m) return false;
        }
        if (filterMonth || filterYear) {
          const dateStr = a.created_at || '';
          if (!dateStr) return false;
          const d = new Date(dateStr);
          if (isNaN(d.getTime())) return false;
          if (filterYear && d.getFullYear().toString() !== filterYear) return false;
          if (filterMonth && (d.getMonth() + 1).toString() !== filterMonth) return false;
        }
        return true;
      });
      exportarExcel(tabFileName, tabSheetName, columnasExcelCoches(activeTab, usersMap), filteredForExport);
    } catch (err) {
      console.error('[ExportExcel] Error cargando vehículos para exportar:', err);
      setSystemError('No se pudo cargar el listado completo para exportar a Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const fetchUsersMap = async () => {
    if (!user) return;
    
    try {
      const q = query(collection(db, 'users'));
      const snapshot = await getDocs(q);
      const mapping: Record<string, string> = {};
      const rolesMapping: Record<string, string> = {};
      snapshot.docs.forEach(d => {
        mapping[d.id] = d.data().username || d.data().name || 'Usuario';
        rolesMapping[d.id] = d.data().role || 'usuario';
      });
      setUsersMap(mapping);
      setUsersRolesMap(rolesMapping);
    } catch (err: any) {
      console.error("Error fetching users map:", err);
      void reportClientError({
        severity: 'warning',
        source: 'firestore',
        category: 'users_map_fetch',
        message: err?.message || 'Error al cargar listado de usuarios',
        route: 'firestore:list:users',
        user_role: user.role,
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!id) return;
    setLoading(true);
    // Si el id existe en las dos colecciones (vehículo y su tasación de origen), se borra el de la pestaña activa
    const enPestanaVehiculos = activeTab === 'compras' || activeTab === 'ald';
    const candidatos = appraisals.filter(a => a.id === id);
    const existing = candidatos.find(a => (getEntityCollection(a) === COLLECTION_VEHICLES) === enPestanaVehiculos) || candidatos[0];
    const targetCol = existing
      ? (getEntityCollection(existing) === COLLECTION_VEHICLES ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS)
      : (activeTab === 'compras' || activeTab === 'ald' ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS);
    try {
      await deleteDoc(doc(db, targetCol, id));
      await fetchAppraisals();
      setConfirmDelete(null);
    } catch (error) {
      console.error("Error deleting appraisal:", error);
      handleFirestoreError(error, OperationType.DELETE, `${targetCol}/${id}`);
    } finally {
      setLoading(false);
    }
  };

  const cleanData = (obj: any): any => {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return obj;
    if (Array.isArray(obj)) return obj.map(cleanData);
    const cleaned: any = {};
    Object.keys(obj).forEach(key => {
      if (obj[key] !== undefined) {
        cleaned[key] = cleanData(obj[key]);
      }
    });
    return cleaned;
  };

  const handleSave = async () => {
    setLoading(true);
    if (!user) return;

    const targetCarType = formData.car_type || 'TASACION';
    const isPurchaseType = targetCarType === 'COMPRA' || targetCarType === 'DEMO' || targetCarType === 'COMPRA_EXTERNA' || targetCarType === 'ALD';
    const currentTipoTasacion = formData.tipo_tasacion || (isPurchaseType ? 'Compra' : 'Retoma');
    const isTipoCompra = currentTipoTasacion === 'Compra' || isPurchaseType;
    const isTipoRetoma = currentTipoTasacion === 'Retoma' && !isPurchaseType;

    // Enforce mandatory field validation on save for non-super admins
    if (user.role !== 'admin') {
      const validation = validateAppraisalMandatoryFields(formData.photos, formData.dotacion, user.role, formData.brand_model, targetCarType, false, currentTipoTasacion, retomaRequired, compraRequired);
      if (!validation.isValid) {
        setPhotoValidationFailed(true);
        const validationItems = [];
        if (validation.missingPhotos.length > 0) {
          validationItems.push(...validation.missingPhotos);
        }
        if (validation.missingSecondKey) {
          validationItems.push("Especificar si tiene o no Segunda Llave");
        }
        setValidationError({
          title: "Fotos Obligatorias Faltantes",
          message: "Es obligatorio subir las fotos mínimas requeridas para poder guardar:",
          items: validationItems
        });
        setLoading(false);
        return;
      }
    }

    try {
      // Comprobación de duplicados vía servidor (evita PERMISSION_DENIED a vendedores en Firestore list)
      // Nunca bloquea el guardado si falla por permisos o red.
      const plateToCheck = formData.plate?.trim().toUpperCase();
      const vinToCheck = formData.vin?.trim().toUpperCase();
      if ((plateToCheck && plateToCheck.length >= 5) || (vinToCheck && vinToCheck.length >= 5)) {
        let hasDup = false;
        let dupId: string | null = null;
        let checkedByApi = false;

        const checkDupApi = getOptionalDuplicateChecker();
        if (checkDupApi && auth.currentUser) {
          try {
            const dupRes = await checkDupApi({
              plate: plateToCheck || undefined,
              vin: vinToCheck || undefined,
            });
            checkedByApi = true;
            if (dupRes.duplicate && dupRes.duplicateId) {
              hasDup = true;
              dupId = dupRes.duplicateId;
            }
          } catch (apiDupErr) {
            console.warn("handleSubmit duplicate check API fallback:", apiDupErr);
          }
        }

        if (!checkedByApi) {
          try {
            const canReadAll =
              hasPermission(rolePermissions, user?.role, 'view_all_appraisals') &&
              canReadAllAppraisalsDirectlyInFirestore(user?.role, user?.base_role);
            const qPlate = plateToCheck
              ? canReadAll
                ? query(collection(db, 'appraisals'), where('plate', '==', plateToCheck))
                : query(collection(db, 'appraisals'), where('userId', '==', user.id), where('plate', '==', plateToCheck))
              : null;
            const qVin = vinToCheck
              ? canReadAll
                ? query(collection(db, 'appraisals'), where('vin', '==', vinToCheck))
                : query(collection(db, 'appraisals'), where('userId', '==', user.id), where('vin', '==', vinToCheck))
              : null;

            if (qPlate) {
              const snap = await getDocs(qPlate);
              if (!snap.empty) {
                hasDup = true;
                dupId = snap.docs[0].id;
              }
            }
            if (!hasDup && qVin) {
              const snap = await getDocs(qVin);
              if (!snap.empty) {
                hasDup = true;
                dupId = snap.docs[0].id;
              }
            }
          } catch (dupErr) {
            // No bloquear el alta de tasación si falla la consulta auxiliar de duplicados
            console.warn("handleSubmit: omitiendo comprobación de duplicados por error de lectura:", dupErr);
          }
        }

        if (hasDup) {
          setDuplicateDocId(dupId);
          setLoading(false);
          setShowDuplicateSaveModal(true);
          return;
        }
      }

      if (isPurchaseType && await matriculaYaEnStock()) return;

      const cleanedFormData = sanitizePayloadForRole(cleanData(formData), user.role, 'create', user.base_role);
      if (isPurchaseType && cleanedFormData.photos && Array.isArray(cleanedFormData.photos)) {
          cleanedFormData.exposition_photos = [...cleanedFormData.photos];
          cleanedFormData.photos = [];
      }
      const targetCol = isPurchaseType ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS;
      const rawData = { 
        ...cleanedFormData, 
        entity_type: isPurchaseType ? 'vehiculo' : 'tasacion',
        car_type: targetCarType,
        tipo_tasacion: currentTipoTasacion,
        from_tasacion: !isPurchaseType,
        origin_tab: isPurchaseType ? 'compras' : 'tasaciones',
        bought: isPurchaseType ? true : (cleanedFormData.bought || false),
        bought_date: isPurchaseType ? (cleanedFormData.bought_date || cleanedFormData.fecha_entrada || new Date().toISOString().split('T')[0]) : (cleanedFormData.bought_date || ''),
        pvp_contado: isPurchaseType ? (cleanedFormData.pvp_contado || cleanedFormData.sale_price || null) : (cleanedFormData.pvp_contado || cleanedFormData.sale_price || 0),
        sale_price: isPurchaseType ? (cleanedFormData.sale_price || cleanedFormData.pvp_contado || null) : (cleanedFormData.sale_price || cleanedFormData.pvp_contado || 0),
        userId: user.id,
        user_id: user.id, // Backwards compatibility
        user_name: user.username, // Store name to show in lists
        username: user.username,  // Sometimes used as username
        user_role: user.role,     // Store creator's role
        entry_user_id: user.id,
        entry_user_name: user.username,
        delegacion: user.delegacion || '',
        location: cleanedFormData.location || cleanedFormData.ubicacion || user.delegacion || '',
        ubicacion: cleanedFormData.ubicacion || cleanedFormData.location || user.delegacion || '',
        concesionario: cleanedFormData.concesionario || cleanedFormData.location || cleanedFormData.ubicacion || user.delegacion || '',
        status: isPurchaseType ? 'comprado' : 'pendiente_tasar',
        created_at: serverTimestamp()
      };

      const payloadToSave = normalizarTextosVehiculo(rawData);
      const docRef = await addDoc(collection(db, targetCol), payloadToSave);
      const createdId = docRef?.id || `local-${Date.now()}`;
      const optimisticRecord = normalizeAppraisalRecord({
        ...payloadToSave,
        id: createdId,
        _collection: targetCol,
        created_at: new Date().toISOString(),
      });
      pendingLocalAppraisalsRef.current.set(createdId, optimisticRecord);
      setAppraisals(prev => upsertAppraisalSorted(prev, optimisticRecord));
      setAppraisalsLoaded(true);

      // Disparar notificaciones en segundo plano para no bloquear ni frenar la UI si SMTP falla o tarda
      auth.currentUser?.getIdToken()
        .then((idToken) => {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
          };
          fetch('/api/email/new-appraisal', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              appraisalData: rawData,
              appUrl: window.location.origin
            })
          })
            .then((res) => {
              if (res && !res.ok) {
                void reportClientError({
                  severity: 'warning',
                  source: 'client',
                  category: 'smtp_email',
                  message: `/api/email/new-appraisal respondió ${res.status}`,
                  http_status: res.status,
                  route: 'POST /api/email/new-appraisal',
                  user_role: user.role,
                  context: { appraisalId: createdId, plate: rawData.plate },
                });
              }
            })
            .catch(err => {
              console.error("Error trigger email:", err);
              void reportClientError({
                severity: 'warning',
                source: 'client',
                category: 'smtp_email',
                message: err?.message || 'Fallo al disparar email de nueva tasación',
                route: 'POST /api/email/new-appraisal',
                user_role: user.role,
                context: { appraisalId: createdId, plate: rawData.plate },
              });
            });

          if (!isPurchaseType) {
            void evaluateAppraisalAlertsApi({
              appraisalId: createdId,
              appraisalData: { ...rawData, id: createdId },
              appUrl: window.location.origin,
            }).catch((alertErr) => {
              console.warn('Error evaluando alertas en alta de tasación:', alertErr);
            });
          }

          fetch('/api/walcu/send-jsonlead', {
            method: 'POST',
            headers,
            body: JSON.stringify({ appraisalData: rawData })
          })
            .then((res) => {
              if (res && !res.ok) {
                void reportClientError({
                  severity: 'warning',
                  source: 'client',
                  category: 'walcu_crm',
                  message: `/api/walcu/send-jsonlead respondió ${res.status}`,
                  http_status: res.status,
                  route: 'POST /api/walcu/send-jsonlead',
                  user_role: user.role,
                  context: { appraisalId: createdId, plate: rawData.plate },
                });
              }
            })
            .catch(err => {
              console.error("Error triggering Walcu JSONLead:", err);
              void reportClientError({
                severity: 'warning',
                source: 'client',
                category: 'walcu_crm',
                message: err?.message || 'Fallo al enviar JSONLead a Walcu',
                route: 'POST /api/walcu/send-jsonlead',
                user_role: user.role,
                context: { appraisalId: createdId, plate: rawData.plate },
              });
            });
        })
        .catch(err => {
          console.error("Error obteniendo token para notificaciones:", err);
          void reportClientError({
            severity: 'warning',
            source: 'auth',
            category: 'notification_token_error',
            message: err?.message || 'Error obteniendo token para notificaciones',
            user_role: user.role,
          });
        });

      const currentYearStr = new Date().getFullYear().toString();
      const nextTab = isPurchaseType ? 'compras' : 'appraisals';
      setActiveTab(nextTab);
      setListPage(1);
      setDashboardFilter(null);
      setFilterMonth('');
      setFilterYear(prev => (prev && prev !== currentYearStr ? currentYearStr : prev));
      setView('dashboard');
      fetchAppraisals(user, { fresh: true, pageOverride: 1, tabOverride: nextTab });
      resetForm();
      setDuplicateWarning(null);
    } catch (error: any) {
      setSystemError("No se pudo guardar la tasación en la base de datos. Se ha registrado el incidente.");
      handleFirestoreError(error, OperationType.CREATE, 'appraisals');
    } finally {
      setLoading(false);
    }
  };

  // Matrícula única en Stock: si el coche que se guarda entra en Stock y su matrícula ya está en
  // otra ficha de Stock, muestra el aviso y devuelve true para no guardar.
  const matriculaYaEnStock = async (excluirId?: string | null): Promise<boolean> => {
    const error = await errorMatriculaStock(formData.plate, excluirId);
    if (!error) return false;
    setValidationError({ title: 'Matrícula ya existente', message: error, items: [] });
    setLoading(false);
    return true;
  };

  const handleSaveDuplicateExecute = async () => {
    setShowDuplicateSaveModal(false);
    setLoading(true);
    if (!user) return;
    try {
      const cleanedFormData = sanitizePayloadForRole(cleanData(formData), user.role, 'create', user.base_role);
      const targetCarType = cleanedFormData.car_type || 'TASACION';
      const isPurchaseType = targetCarType === 'COMPRA' || targetCarType === 'DEMO' || targetCarType === 'COMPRA_EXTERNA';
      if (isPurchaseType && await matriculaYaEnStock()) return;
      if (isPurchaseType && cleanedFormData.photos && Array.isArray(cleanedFormData.photos)) {
          cleanedFormData.exposition_photos = [...cleanedFormData.photos];
          cleanedFormData.photos = [];
      }
      const targetCol = isPurchaseType ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS;
      const rawData = { 
        ...cleanedFormData, 
        entity_type: isPurchaseType ? 'vehiculo' : 'tasacion',
        car_type: targetCarType,
        from_tasacion: !isPurchaseType,
        origin_tab: isPurchaseType ? 'compras' : 'tasaciones',
        bought: isPurchaseType ? true : (cleanedFormData.bought || false),
        bought_date: isPurchaseType ? (cleanedFormData.bought_date || cleanedFormData.fecha_entrada || new Date().toISOString().split('T')[0]) : (cleanedFormData.bought_date || ''),
        pvp_contado: isPurchaseType ? (cleanedFormData.pvp_contado || cleanedFormData.sale_price || null) : (cleanedFormData.pvp_contado || cleanedFormData.sale_price || 0),
        sale_price: isPurchaseType ? (cleanedFormData.sale_price || cleanedFormData.pvp_contado || null) : (cleanedFormData.sale_price || cleanedFormData.pvp_contado || 0),
        userId: user.id,
        user_id: user.id,
        user_name: user.username,
        username: user.username,
        user_role: user.role, // Store creator's role
        entry_user_id: user.id,
        entry_user_name: user.username,
        delegacion: user.delegacion || '',
        location: cleanedFormData.location || cleanedFormData.ubicacion || user.delegacion || '',
        ubicacion: cleanedFormData.ubicacion || cleanedFormData.location || user.delegacion || '',
        concesionario: cleanedFormData.concesionario || cleanedFormData.location || cleanedFormData.ubicacion || user.delegacion || '',
        status: isPurchaseType ? 'comprado' : 'pendiente_tasar',
        created_at: serverTimestamp()
      };

      const payloadToSave = normalizarTextosVehiculo(rawData);
      const docRef = await addDoc(collection(db, targetCol), payloadToSave);
      const createdId = docRef?.id || `local-${Date.now()}`;
      const optimisticRecord = normalizeAppraisalRecord({
        ...payloadToSave,
        id: createdId,
        _collection: targetCol,
        created_at: new Date().toISOString(),
      });
      pendingLocalAppraisalsRef.current.set(createdId, optimisticRecord);
      setAppraisals(prev => upsertAppraisalSorted(prev, optimisticRecord));
      setAppraisalsLoaded(true);

      auth.currentUser?.getIdToken()
        .then((idToken) => {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
          };
          fetch('/api/email/new-appraisal', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              appraisalData: rawData,
              appUrl: window.location.origin
            })
          }).catch(err => console.error("Error trigger email:", err));

          if (!isPurchaseType) {
            void evaluateAppraisalAlertsApi({
              appraisalId: createdId,
              appraisalData: { ...rawData, id: createdId },
              appUrl: window.location.origin,
            }).catch((alertErr) => {
              console.warn('Error evaluando alertas en alta duplicada:', alertErr);
            });
          }

          fetch('/api/walcu/send-jsonlead', {
            method: 'POST',
            headers,
            body: JSON.stringify({ appraisalData: rawData })
          }).catch(err => console.error("Error triggering Walcu JSONLead:", err));
        })
        .catch(err => console.error("Error obteniendo token para notificaciones:", err));
      
      const currentYearStr = new Date().getFullYear().toString();
      const nextTab = isPurchaseType ? 'compras' : 'appraisals';
      setActiveTab(nextTab);
      setListPage(1);
      setDashboardFilter(null);
      setFilterMonth('');
      setFilterYear(prev => (prev && prev !== currentYearStr ? currentYearStr : prev));
      setView('dashboard');
      fetchAppraisals(user, { fresh: true, pageOverride: 1, tabOverride: nextTab });
      resetForm();
      setDuplicateWarning(null);
      setDuplicateDocId(null);
    } catch (error) {
      setSystemError("No se pudo guardar la tasación duplicada en la base de datos. Se ha registrado el incidente.");
      handleFirestoreError(error, OperationType.CREATE, 'appraisals');
    } finally {
      setLoading(false);
    }
  };

  const handleOverwriteDuplicateExecute = async () => {
    if (!duplicateDocId || !user) return;
    setShowDuplicateSaveModal(false);
    setLoading(true);
    try {
      const cleanedFormData = sanitizePayloadForRole(cleanData(formData), user.role, 'update', user.base_role);
      const targetCarType = cleanedFormData.car_type || 'TASACION';
      const isPurchaseType = targetCarType === 'COMPRA' || targetCarType === 'DEMO' || targetCarType === 'COMPRA_EXTERNA';
      // Se sobrescribe la ficha duplicada: esa no cuenta, pero no puede haber otra de Stock
      if (isPurchaseType && await matriculaYaEnStock(duplicateDocId)) return;
      const targetCol = (isPurchaseType || getEntityCollection(duplicateWarning) === COLLECTION_VEHICLES)
        ? COLLECTION_VEHICLES
        : COLLECTION_APPRAISALS;
      const rawData = {
        ...cleanedFormData,
        entity_type: targetCol === COLLECTION_VEHICLES ? 'vehiculo' : 'tasacion',
        car_type: targetCarType,
        bought: isPurchaseType ? true : (cleanedFormData.bought || false),
        bought_date: isPurchaseType ? (cleanedFormData.bought_date || cleanedFormData.fecha_entrada || new Date().toISOString().split('T')[0]) : (cleanedFormData.bought_date || ''),
        pvp_contado: isPurchaseType ? (cleanedFormData.pvp_contado || cleanedFormData.sale_price || null) : (cleanedFormData.pvp_contado || cleanedFormData.sale_price || 0),
        sale_price: isPurchaseType ? (cleanedFormData.sale_price || cleanedFormData.pvp_contado || null) : (cleanedFormData.sale_price || cleanedFormData.pvp_contado || 0),
        userId: user.id,
        user_id: user.id,
        user_name: user.username,
        username: user.username,
        status: isPurchaseType ? 'comprado' : 'pendiente_tasar',
        created_at: serverTimestamp()
      };

      const payloadToSave = normalizarTextosVehiculo(conHistorico(duplicateWarning, rawData, { id: user.id, nombre: user.username }));
      await setDoc(doc(db, targetCol, duplicateDocId), payloadToSave);
      const optimisticRecord = normalizeAppraisalRecord({
        ...payloadToSave,
        id: duplicateDocId,
        _collection: targetCol,
        created_at: new Date().toISOString(),
      });
      pendingLocalAppraisalsRef.current.set(duplicateDocId, optimisticRecord);
      setAppraisals(prev => upsertAppraisalSorted(prev, optimisticRecord));
      setAppraisalsLoaded(true);
      
      const currentYearStr = new Date().getFullYear().toString();
      const nextTab = isPurchaseType ? 'compras' : 'appraisals';
      setActiveTab(nextTab);
      setListPage(1);
      setDashboardFilter(null);
      setFilterMonth('');
      setFilterYear(prev => (prev && prev !== currentYearStr ? currentYearStr : prev));
      setView('dashboard');
      fetchAppraisals(user, { fresh: true, pageOverride: 1, tabOverride: nextTab });
      resetForm();
      setDuplicateWarning(null);
      setDuplicateDocId(null);
    } catch (error) {
      setSystemError("No se pudo sobrescribir la tasación en la base de datos. Se ha registrado el incidente.");
      handleFirestoreError(error, OperationType.UPDATE, `appraisals/${duplicateDocId}`);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    pendingLocalAppraisalsRef.current.clear();
    reportsInFlightRef.current = false;
    reportsRequestIdRef.current += 1;
    reportsUserIdRef.current = null;
    setUser(null);
    setAppraisals([]);
    setAppraisalsLoaded(false);
    setReportsAppraisals(null);
    setReportsLoading(false);
    setReportsError(null);
    setServerPaginationActive(false);
    setServerTotalItems(0);
    setServerCounts(null);
    setServerFilterOptions(null);
    cargaInicialDe.current = null;
    setNotifications([]);
    setView('login');
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePasswordError(null);
    if (changePasswordData.newPassword !== changePasswordData.confirmPassword) {
      setChangePasswordError("Las contraseñas no coinciden.");
      return;
    }
    if (changePasswordData.newPassword.length < 6) {
      setChangePasswordError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    
    setChangingPassword(true);
    try {
      if (!auth.currentUser) throw new Error("No hay usuario autenticado.");
      await updatePassword(auth.currentUser, changePasswordData.newPassword);
      setShowChangePasswordModal(false);
      setChangePasswordData({ newPassword: '', confirmPassword: '' });
      alert("Contraseña actualizada correctamente.");
    } catch (err: any) {
      console.error("Error updating password:", err);
      if (err.code === 'auth/requires-recent-login') {
        setChangePasswordError("Por seguridad, debes cerrar sesión y volver a entrar antes de cambiar tu contraseña.");
      } else {
        setChangePasswordError(err.message || "Error al actualizar la contraseña.");
      }
    } finally {
      setChangingPassword(false);
    }
  };

  const getLastAldSyncTime = () => {
    let latestTime = 0;
    
    const parseVal = (val: any) => {
      if (!val) return 0;
      if (val instanceof Date) return val.getTime();
      if (typeof val.toDate === 'function') {
        try { return val.toDate().getTime(); } catch(e) {}
      }
      if (typeof val === 'object') {
        if (typeof val.seconds === 'number') return val.seconds * 1000;
        if (typeof val._seconds === 'number') return val._seconds * 1000;
      }
      const t = new Date(val).getTime();
      return isNaN(t) ? 0 : t;
    };

    if (aldLastSync) {
      const time = parseVal(aldLastSync);
      if (time > latestTime) latestTime = time;
    }
    
    const aldAppraisals = appraisals.filter(a => a.car_type === 'ALD');
    for (const a of aldAppraisals) {
      const time = parseVal(a.updated_at || a.created_at);
      if (time > latestTime) {
        latestTime = time;
      }
    }
    
    if (latestTime === 0) return 'No disponible';
    return new Date(latestTime).toLocaleString('es-ES', { 
      day: '2-digit', 
      month: '2-digit', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const getLastRentingSyncTime = () => {
    let latestTime = 0;
    
    const parseVal = (val: any) => {
      if (!val) return 0;
      if (val instanceof Date) return val.getTime();
      if (typeof val.toDate === 'function') {
        try { return val.toDate().getTime(); } catch(e) {}
      }
      if (typeof val === 'object') {
        if (typeof val.seconds === 'number') return val.seconds * 1000;
        if (typeof val._seconds === 'number') return val._seconds * 1000;
      }
      const t = new Date(val).getTime();
      return isNaN(t) ? 0 : t;
    };

    if (rentingLastSync) {
      const time = parseVal(rentingLastSync);
      if (time > latestTime) latestTime = time;
    }
    
    const rentingAppraisals = appraisals.filter(a => a.car_type === 'RENTING' || a.import_source === 'renting_gmail');
    for (const a of rentingAppraisals) {
      const time = parseVal(a.updated_at || a.created_at);
      if (time > latestTime) {
        latestTime = time;
      }
    }
    
    if (latestTime === 0) return 'No disponible';
    return new Date(latestTime).toLocaleString('es-ES', { 
      day: '2-digit', 
      month: '2-digit', 
      year: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const getAuthHeaders = async (extraHeaders: Record<string, string> = {}) => {
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      return {
        ...extraHeaders,
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      };
    } catch (e) {
      return extraHeaders;
    }
  };

  const refreshAldData = async () => {
    setIsRefreshingAld(true);
    try {
      await fetchAppraisals();
      const headers = await getAuthHeaders();
      if (!headers['Authorization']) return;
      const res = await fetch('/api/ald/settings', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data && data.last_sync) {
          setAldLastSync(data.last_sync);
        }
      }
    } catch (err) {
      console.error("Error refreshing ALD data:", err);
    } finally {
      setIsRefreshingAld(false);
    }
  };

  const refreshRentingData = async () => {
    setIsSyncingRenting(true);
    try {
      // First try to trigger background sync via backend token
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/renting/sync', {
        method: 'POST',
        headers,
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.last_sync) {
        setRentingLastSync(data.last_sync);
      } else {
        await fetchRentingSettings();
      }
      await fetchAppraisals();
    } catch (err) {
      console.error("Error refreshing Renting data:", err);
    } finally {
      setIsSyncingRenting(false);
    }
  };

  const fetchRentingSettings = async () => {
    if (user && user.role !== 'admin' && !hasPermission(rolePermissions, user.role, 'view_renting')) {
      return;
    }
    try {
      const headers = await getAuthHeaders();
      if (!headers['Authorization']) return;
      const res = await fetch('/api/renting/settings', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data && data.last_sync) {
          setRentingLastSync(data.last_sync);
        }
      }
    } catch (err) {
      console.error("Error fetching Renting settings:", err);
    }
  };

  const connectGmail = async () => {
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
      // Forcing prompt helps ensure we get the right token and scopes
      provider.setCustomParameters({ prompt: 'select_account' });
      
      // Use a secondary app so we don't log out the main user
      const secondaryApp = getApps().find(a => a.name === 'SecondaryApp') || initializeApp(firebaseConfig, 'SecondaryApp');
      const secondaryAuth = getAuth(secondaryApp);
      
      const result = await signInWithPopup(secondaryAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      
      await secondaryAuth.signOut(); // Clean up state in secondary app
      
      if (credential?.accessToken) {
        setGmailToken(credential.accessToken);
        return credential.accessToken;
      }
    } catch (err: any) {
      console.error("Error connecting Gmail:", err);
      alert("Error al conectar Gmail: " + err.message);
    }
    return null;
  };

  const syncRentingData = async () => {
    let tokenToUse = gmailToken;
    if (!tokenToUse) {
       tokenToUse = await connectGmail();
       if (!tokenToUse) return;
    }
    
    setIsSyncingRenting(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/renting/sync', { 
         method: 'POST', 
         headers,
         body: JSON.stringify({ gmailToken: tokenToUse })
      });
      const data = await res.json();
      if (data.success) {
        setRentingLastSync(data.last_sync || new Date().toISOString());
        await fetchAppraisals();
        alert(data.message || 'Sincronizado con éxito desde Gmail.');
      } else {
        alert(data.error || data.message || 'No se pudo sincronizar automáticamente desde Gmail.');
        // If the token was invalid, clear it
        if (data.message && data.message.includes("token es inválido")) {
           setGmailToken(null);
        }
      }
    } catch (e: any) {
      console.error("Error syncing Renting:", e);
      alert("Error de conexión al sincronizar Renting.");
    } finally {
      setIsSyncingRenting(false);
    }
  };

  const uploadRentingCsv = async (file: File) => {
    setIsSyncingRenting(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const resultStr = reader.result as string;
          const base64Data = resultStr.includes('base64,') ? resultStr.split('base64,')[1] : resultStr;
          const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch('/api/renting/upload-csv', {
            method: 'POST',
            headers,
            body: JSON.stringify({ fileBase64: base64Data, filename: file.name })
          });
          const data = await res.json();
          if (data.success) {
            setRentingLastSync(data.last_sync || new Date().toISOString());
            await fetchAppraisals();
            alert(data.message || 'Archivo procesado y datos de Renting actualizados.');
          } else {
            alert(data.error || 'Error procesando el archivo');
          }
        } catch (err: any) {
          console.error("Error processing file response:", err);
          alert("Error al procesar la respuesta del servidor.");
        } finally {
          setIsSyncingRenting(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (e: any) {
      console.error("Error uploading Renting file:", e);
      alert("Error al procesar el archivo");
      setIsSyncingRenting(false);
    }
  };

  if (view === 'login') {
    return (
      <LoginView
        loginData={loginData}
        setLoginData={setLoginData}
        loginError={loginError}
        loading={loading}
        onLogin={handleLogin}
        onForgotPassword={handleForgotPassword}
        onGoogleLogin={handleGoogleLogin}
      />
    );
  }

  if (view === 'dashboard') {
    return (
      <div className="min-h-screen bg-gray-50 pb-20 md:pb-0 pt-16">
        <AyudaHost usuario={user} />
        {/* Header Desktop & Mobile */}
        <header className="bg-white/80 backdrop-blur-md border-b px-4 py-3 flex justify-between items-center fixed top-0 left-0 right-0 z-50">
          <div 
            onClick={() => { setView('dashboard'); setActiveTab('appraisals'); setSelectedAppraisal(null); }}
            className="flex items-center gap-3 cursor-pointer hover:opacity-85 transition-opacity"
          >
            <div className="w-8 h-8 bg-toyota-red rounded-lg flex items-center justify-center text-white shadow-lg shadow-red-100">
              <Car size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-900 leading-tight">Bafer Ocasión</h1>
              <div className="flex items-center gap-1.5 leading-none mt-0.5">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Toyota VO</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Desktop Navigation Tabs */}
            <nav className="hidden md:flex items-center gap-1 bg-gray-100 p-1 rounded-xl overflow-x-auto max-w-[calc(100vw-155px)] sm:max-w-none md:max-w-none scrollbar-none flex-nowrap shrink-0">
              <button 
                onClick={() => { setView('dashboard'); setActiveTab('appraisals'); setSelectedAppraisal(null); }}
                className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'appraisals' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
              >
                Tasaciones
              </button>
              {(hasPermission(rolePermissions, user.role, 'view_compras') || hasPermission(rolePermissions, user.role, 'create_demo') || hasPermission(rolePermissions, user.role, 'create_compra_externa')) && (
                <button 
                  onClick={() => { setView('dashboard'); setActiveTab('compras'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'compras' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Compras
                </button>
              )}
              {hasPermission(rolePermissions, user.role, 'view_ald') && (
                <button 
                  onClick={() => { setView('dashboard'); setActiveTab('ald'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'ald' && view === 'dashboard' ? 'bg-white text-indigo-600 shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Stock
                </button>
              )}
              {hasPermission(rolePermissions, user.role, 'view_logistica') && (
                <button
                  onClick={() => { setView('dashboard'); setActiveTab('logistica'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'logistica' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Logística
                </button>
              )}
              {hasPermission(rolePermissions, user.role, 'view_renting') && (
                <button 
                  onClick={() => { setView('dashboard'); setActiveTab('renting'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'renting' && view === 'dashboard' ? 'bg-white text-emerald-600 shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Renting
                </button>
              )}
              {(hasPermission(rolePermissions, user.role, 'view_seguros') || hasPermission(rolePermissions, user.role, 'view_financiacion')) && (
                <button
                  onClick={() => { setView('dashboard'); setActiveTab('seguros'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'seguros' && view === 'dashboard' ? 'bg-white text-teal-600 shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Pólizas
                </button>
              )}
              {(user.role === 'admin' || hasPermission(rolePermissions, user.role, 'view_reports') || hasSharedReports) && (
                <button
                  onClick={() => { setView('dashboard'); setActiveTab('reports'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'reports' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Informes
                </button>
              )}
              {user.role !== 'admin' && stockPackAiEnabled && hasPermission(rolePermissions, user.role, 'generate_ai_stock_photos') && (
                <button
                  onClick={() => { setView('dashboard'); setActiveTab('stock_photos_ai'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'stock_photos_ai' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Fotos Stock IA
                </button>
              )}
              {user.role === 'admin' && (
                <button 
                  onClick={() => { setView('dashboard'); setActiveTab('users'); setSelectedAppraisal(null); }}
                  className={`px-3 py-1.5 md:px-4 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${activeTab === 'users' && view === 'dashboard' ? 'bg-white text-toyota-red shadow-sm font-black' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  Configuración
                </button>
              )}
            </nav>

            {/* Mobile Navigation Dropdown */}
            <div className="relative md:hidden">
              <button
                onClick={() => {
                  setShowMobileMenu(!showMobileMenu);
                  setShowNotificationsDropdown(false);
                  setShowUserMenu(false);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-gray-50 hover:bg-gray-100 text-gray-800 rounded-xl transition-all border border-gray-200/50 text-xs font-bold active:scale-95"
              >
                <span className="text-gray-900">
                  {activeTab === 'appraisals' && 'Tasaciones'}
                  {activeTab === 'compras' && 'Compras'}
                  {activeTab === 'ald' && 'Stock'}
                  {activeTab === 'logistica' && 'Logística'}
                  {activeTab === 'renting' && 'Renting'}
                  {activeTab === 'seguros' && 'Pólizas'}
                  {activeTab === 'reports' && 'Informes'}
                  {activeTab === 'stock_photos_ai' && 'Fotos Stock IA'}
                  {activeTab === 'users' && 'Configuración'}
                </span>
                <ChevronDown size={14} className={`text-gray-500 transition-transform ${showMobileMenu ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {showMobileMenu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowMobileMenu(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-xl border border-gray-100 p-1.5 z-50 flex flex-col gap-0.5"
                    >
                      <button
                        onClick={() => {
                          setView('dashboard');
                          setActiveTab('appraisals');
                          setSelectedAppraisal(null);
                          setShowMobileMenu(false);
                        }}
                        className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'appraisals' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                      >
                        <LayoutDashboard size={14} />
                        Tasaciones
                      </button>

                      {(hasPermission(rolePermissions, user.role, 'view_compras') || hasPermission(rolePermissions, user.role, 'create_demo') || hasPermission(rolePermissions, user.role, 'create_compra_externa')) && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('compras');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'compras' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <ShoppingCart size={14} />
                          Compras
                        </button>
                      )}

                      {hasPermission(rolePermissions, user.role, 'view_ald') && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('ald');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'ald' ? 'bg-indigo-50 text-indigo-600' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <Truck size={14} />
                          Stock
                        </button>
                      )}

                      {hasPermission(rolePermissions, user.role, 'view_logistica') && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('logistica');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'logistica' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <Route size={14} />
                          Logística
                        </button>
                      )}

                      {hasPermission(rolePermissions, user.role, 'view_renting') && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('renting');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'renting' ? 'bg-emerald-50 text-emerald-600' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <Truck size={14} />
                          Renting
                        </button>
                      )}

                      {(hasPermission(rolePermissions, user.role, 'view_seguros') || hasPermission(rolePermissions, user.role, 'view_financiacion')) && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('seguros');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'seguros' ? 'bg-teal-50 text-teal-600' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <ShieldCheck size={14} />
                          Pólizas
                        </button>
                      )}

                      {(user.role === 'admin' || hasPermission(rolePermissions, user.role, 'view_reports') || hasSharedReports) && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('reports');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'reports' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <BarChart2 size={14} />
                          Informes
                        </button>
                      )}

                      {user.role !== 'admin' && stockPackAiEnabled && hasPermission(rolePermissions, user.role, 'generate_ai_stock_photos') && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('stock_photos_ai');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'stock_photos_ai' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <Sparkles size={14} />
                          Fotos Stock IA
                        </button>
                      )}

                      {user.role === 'admin' && (
                        <button
                          onClick={() => {
                            setView('dashboard');
                            setActiveTab('users');
                            setSelectedAppraisal(null);
                            setShowMobileMenu(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-xl transition-colors text-left ${activeTab === 'users' ? 'bg-red-50 text-toyota-red' : 'text-gray-600 hover:bg-gray-50'}`}
                        >
                          <Users size={14} />
                          Configuración
                        </button>
                      )}

                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <div className="h-6 w-px bg-gray-100 hidden md:block" />

            <IconoAyudaCabecera usuario={user} />

            {/* Notifications Bell */}
            <div className="relative">
              <button 
                onClick={() => {
                  setShowNotificationsDropdown(!showNotificationsDropdown);
                  setShowUserMenu(false);
                }}
                className="relative p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors active:scale-95"
                title="Notificaciones"
              >
                <Bell size={20} />
                {totalAvisos > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-0.5 bg-toyota-red text-white text-[9px] font-bold rounded-full flex items-center justify-center animate-pulse" data-testid="contador-notificaciones">
                    {totalAvisos > 99 ? '99+' : totalAvisos}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {showNotificationsDropdown && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowNotificationsDropdown(false)} />
                    <motion.div 
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute right-[-56px] sm:right-0 mt-2 w-[85vw] sm:w-80 max-w-[340px] sm:max-w-none bg-white rounded-2xl shadow-xl border border-gray-100 p-3 z-50 overflow-hidden"
                    >
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-100">
                        <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider">Notificaciones</h4>
                        {totalAvisos > 0 && (
                          <button 
                            onClick={() => { handleClearAllNotifications(); marcarAvisosLeidos(); }}
                            className="text-[10px] font-bold text-toyota-red hover:underline"
                          >
                            Borrar todas
                          </button>
                        )}
                      </div>

                      {avisosApp.length > 0 && (
                        <div className="max-h-60 overflow-y-auto space-y-1 divide-y divide-gray-50 pr-1 mb-1" data-testid="avisos-logistica">
                          {avisosApp.map((n) => (
                            <div
                              key={`aviso-${n.id}`}
                              onClick={() => {
                                marcarAvisoLeido(n.id);
                                setShowNotificationsDropdown(false);
                                if (n.orden_id && hasPermission(rolePermissions, user.role, 'view_logistica')) {
                                  setOrdenLogisticaAbrir(n.orden_id);
                                  setActiveTab('logistica');
                                }
                              }}
                              className="group flex items-start gap-2 p-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer text-left"
                            >
                              <div className="w-6 h-6 rounded-lg bg-red-50 text-toyota-red flex items-center justify-center flex-shrink-0"><Truck size={13} /></div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-extrabold text-gray-900 leading-tight">{n.titulo}</p>
                                <p className="text-[11px] font-bold text-toyota-red mt-0.5 line-clamp-2">{n.mensaje}</p>
                                <p className="text-[9px] text-gray-400 mt-0.5 font-mono">{msDeAviso(n.fecha) ? new Date(msDeAviso(n.fecha)).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</p>
                              </div>
                              <button
                                onClick={(e) => { e.stopPropagation(); marcarAvisoLeido(n.id); }}
                                className="p-1.5 text-gray-400 hover:text-toyota-red hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                                title="Marcar como leída"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {totalAvisos === 0 ? (
                        <div className="py-8 text-center text-gray-400 flex flex-col items-center gap-2">
                          <Bell size={24} className="opacity-40" />
                          <p className="text-xs font-medium">No tienes notificaciones pendientes</p>
                        </div>
                      ) : notifications.length > 0 && (
                        <div className="max-y-60 max-h-60 overflow-y-auto space-y-1 divide-y divide-gray-50 pr-1">
                          {notifications.map((n, idx) => (
                            <div 
                              key={`notif-entity-${n.id || 'notset'}-${idx}`}
                              onClick={() => handleNotificationClick(n.appraisalId)}
                              className="group flex items-start gap-2 p-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer text-left"
                            >
                              <div className="w-2 h-2 rounded-full bg-toyota-red mt-1.5 flex-shrink-0 animate-pulse" />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-extrabold text-gray-900 leading-tight">
                                  {n.title}
                                </p>
                                <p className="text-[11px] font-bold text-toyota-red truncate mt-0.5">
                                  {n.vehicle}
                                </p>
                                <p className="text-[9px] text-gray-400 mt-0.5 font-mono">
                                  {new Date(n.createdAt).toLocaleDateString()}
                                </p>
                              </div>
                              <button 
                                onClick={(e) => handleDeleteNotification(e, n.id)}
                                className="p-1.5 text-gray-400 hover:text-toyota-red hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                                title="Eliminar notificación"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <div className="relative">
              <button 
                onClick={() => {
                  setShowUserMenu(!showUserMenu);
                  setShowNotificationsDropdown(false);
                }}
                className="flex items-center gap-2 p-1 pl-2 pr-1 rounded-full hover:bg-gray-100 transition-colors border border-transparent hover:border-gray-100"
              >
                <div className="text-right hidden sm:block">
                  <p className="text-[11px] font-bold text-gray-900 leading-none mb-0.5">{user.username}</p>
                  <p className="text-[9px] font-bold text-toyota-red uppercase leading-none">{getRoleLabel(user.role, rolePermissions)}</p>
                </div>
                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 overflow-hidden">
                  <UserIcon size={18} />
                </div>
                <ChevronDown size={14} className={`text-gray-400 transition-transform ${showUserMenu ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {showUserMenu && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowUserMenu(false)} />
                    <motion.div 
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-gray-100 p-2 z-50"
                    >
                      <div className="px-3 py-2 mb-2 border-b border-gray-50 md:hidden">
                        <p className="text-xs font-bold text-gray-900">{user.username}</p>
                        <p className="text-[10px] text-toyota-red uppercase font-bold">{getRoleLabel(user.role, rolePermissions)}</p>
                      </div>

                      <button 
                        type="button"
                        onClick={() => {
                          setShowUserMenu(false);
                          setShowChangePasswordModal(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-xl transition-colors text-left"
                      >
                        <Key size={16} />
                        Cambiar Contraseña
                      </button>

                      <button 
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors text-left"
                      >
                        <LogOut size={16} />
                        Cerrar Sesión
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {systemError && (
          <div className="mx-4 mt-4 px-4 py-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-sm font-bold flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AlertCircle size={20} className="text-red-500 flex-shrink-0" />
              <p>{systemError}</p>
            </div>
            <button
              type="button"
              onClick={() => setSystemError(null)}
              className="p-1 text-red-400 hover:text-red-700 rounded-lg transition-colors"
              aria-label="Cerrar aviso"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Mobile Floating Plus Button */}
        {hasPermission(rolePermissions, user?.role, 'create_appraisals') && (activeTab === 'appraisals' || activeTab === 'compras') && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] md:hidden pointer-events-none">
            <button 
              onClick={() => { 
                setView('new'); 
                setSelectedAppraisal(null); 
                setPhotoValidationFailed(false);
                const isPurchaseTab = activeTab === 'compras';
                setFormData(prev => ({
                  ...prev, 
                  car_type: isPurchaseTab ? 'COMPRA' : 'TASACION',
                  tipo_tasacion: isPurchaseTab ? 'Compra' : 'Retoma',
                  from_tasacion: !isPurchaseTab,
                  origin_tab: isPurchaseTab ? 'compras' : 'tasaciones'
                }));
              }}
              className="pointer-events-auto w-14 h-14 bg-toyota-red text-white rounded-full flex items-center justify-center shadow-2xl shadow-red-500/40 hover:bg-red-700 transition-all active:scale-95 border-4 border-white"
              title={activeTab === 'appraisals' ? "Nueva Tasación" : "Nueva Compra / Entrada"}
            >
              <PlusCircle size={28} />
            </button>
          </div>
        )}

        {/* Floating Action Button (FAB) for Desktop */}
        {hasPermission(rolePermissions, user?.role, 'create_appraisals') && (activeTab === 'appraisals' || activeTab === 'compras') && (
          <button 
            onClick={() => { 
              setView('new'); 
              setSelectedAppraisal(null); 
              setPhotoValidationFailed(false);
              const isPurchaseTab = activeTab === 'compras';
              setFormData(prev => ({
                ...prev, 
                car_type: isPurchaseTab ? 'COMPRA' : 'TASACION',
                tipo_tasacion: isPurchaseTab ? 'Compra' : 'Retoma',
                from_tasacion: !isPurchaseTab,
                origin_tab: isPurchaseTab ? 'compras' : 'tasaciones'
              }));
            }}
            className="hidden md:flex fixed bottom-8 right-8 btn-primary !rounded-full w-14 h-14 shadow-2xl hover:scale-110 active:scale-95 transition-all z-40 p-0 items-center justify-center"
            title={activeTab === 'appraisals' ? "Nueva Tasación" : "Nueva Compra / Entrada"}
          >
            <PlusCircle size={28} />
          </button>
        )}

        <main className="p-4 pt-4 md:p-8 max-w-5xl mx-auto space-y-6">
          {hasPermission(rolePermissions, user.role, 'view_all_appraisals') && (activeTab === 'appraisals' || activeTab === 'compras' || activeTab === 'ald') && (
            <div className={`grid ${(activeTab === 'appraisals' || activeTab === 'ald') ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'} gap-4`}>
              <div 
                onClick={() => { setDashboardFilter(null); setFilterMonth(''); setFilterYear(new Date().getFullYear().toString()); }}
                className={`card flex items-center gap-4 border-none shadow-sm cursor-pointer transition-all hover:scale-[1.01] active:scale-95 ${dashboardFilter === null && !filterMonth ? 'bg-blue-50 ring-2 ring-blue-500/20' : 'bg-gray-50'}`}
              >
                <div className="p-3 bg-blue-100 text-blue-600 rounded-xl">
                  <BarChart2 size={24} />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                    {activeTab === 'compras' ? 'Total Compras' : activeTab === 'ald' ? 'Total Vehículos' : 'Total Tasaciones'}
                  </p>
                  <p className="text-2xl font-bold text-gray-800">
                    {appraisalsLoaded
                      ? (serverPaginationActive && serverCounts ? serverCounts.filteredTotal : filteredList.length)
                      : <Loader2 size={22} className="animate-spin text-gray-400 mt-1" aria-label="Cargando" />}
                  </p>
                </div>
              </div>

              {activeTab === 'ald' && (
                <div className="card flex items-center gap-4 border-none shadow-sm bg-gray-50" data-testid="stock-kpi-ayvens">
                  <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl">
                    <Car size={24} />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                      Ayvens
                    </p>
                    <p className="text-2xl font-bold text-gray-800">
                      {appraisalsLoaded ? cochesAyvensEnStock : <Loader2 size={22} className="animate-spin text-gray-400 mt-1" aria-label="Cargando" />}
                    </p>
                  </div>
                </div>
              )}
              
              {activeTab === 'appraisals' && (
                <div 
                  className={`card flex items-center justify-between gap-4 border-none shadow-sm transition-all ${filterMonth || filterYear ? 'bg-blue-50 ring-2 ring-blue-500/20' : 'bg-gray-50'}`}
                >
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl">
                      <Calendar size={24} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Vehículos Mes</p>
                      <p className="text-2xl font-bold text-gray-800">
                        {serverPaginationActive && serverCounts ? serverCounts.monthFilteredTotal : monthFilteredList.length}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <select 
                      className="input-field py-1 text-sm bg-white"
                      value={filterMonth}
                      onChange={e => { setDashboardFilter(null); setFilterMonth(e.target.value); }}
                    >
                      <option value="">Todos</option>
                      <option value="1">Ene</option>
                      <option value="2">Feb</option>
                      <option value="3">Mar</option>
                      <option value="4">Abr</option>
                      <option value="5">May</option>
                      <option value="6">Jun</option>
                      <option value="7">Jul</option>
                      <option value="8">Ago</option>
                      <option value="9">Sep</option>
                      <option value="10">Oct</option>
                      <option value="11">Nov</option>
                      <option value="12">Dic</option>
                    </select>
                    <select
                      className="input-field py-1 text-sm bg-white w-24"
                      value={filterYear}
                      onChange={e => { setDashboardFilter(null); setFilterYear(e.target.value); }}
                    >
                      {[...Array(5)].map((_, i) => {
                        const y = new Date().getFullYear() - i;
                        return <option key={y} value={y}>{y}</option>;
                      })}
                      <option value="">Todos</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'users' && user.role === 'admin' ? (
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando administración...</div>}>
              <UserManagement currentUser={user} rolePermissions={rolePermissions} />
            </Suspense>
          ) : activeTab === 'stock_photos_ai' && stockPackAiEnabled && hasPermission(rolePermissions, user.role, 'generate_ai_stock_photos') ? (
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando generador IA de fotos de stock...</div>}>
              <StockPhotosManager
                isAdmin={user.role === 'admin'}
                canGenerateAi={stockPackAiEnabled && hasPermission(rolePermissions, user.role, 'generate_ai_stock_photos')}
                initialSubTab="ai-generator"
              />
            </Suspense>
          ) : activeTab === 'logistica' && hasPermission(rolePermissions, user.role, 'view_logistica') ? (
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando logística...</div>}>
              <LogisticaModule usuario={user} abrirOrdenId={ordenLogisticaAbrir} onOrdenAbierta={() => setOrdenLogisticaAbrir(null)} />
            </Suspense>
          ) : activeTab === 'seguros' && (hasPermission(rolePermissions, user.role, 'view_seguros') || hasPermission(rolePermissions, user.role, 'view_financiacion')) ? (
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando pólizas...</div>}>
              <PolizasModule
                verSeguros={hasPermission(rolePermissions, user.role, 'view_seguros')}
                gestionarSeguros={hasPermission(rolePermissions, user.role, 'manage_seguros')}
                verFinanciacion={hasPermission(rolePermissions, user.role, 'view_financiacion')}
                gestionarFinanciacion={hasPermission(rolePermissions, user.role, 'manage_financiacion')}
              />
            </Suspense>
          ) : activeTab === 'reports' && (user.role === 'admin' || hasPermission(rolePermissions, user.role, 'view_reports') || hasSharedReports) ? (
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando informes...</div>}>
              {serverPaginationActive && reportsLoading && !reportsAppraisals ? (
                <div className="flex items-center justify-center py-16 text-gray-500 text-sm">
                  <Loader2 className="animate-spin mr-2" size={18} />Cargando datos completos para informes...
                </div>
              ) : serverPaginationActive && reportsError && !reportsAppraisals ? (
                <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
                  <p className="text-sm text-red-600">{reportsError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setReportsError(null);
                      setReportsReloadToken(token => token + 1);
                    }}
                    className="btn-primary text-sm"
                  >
                    Reintentar
                  </button>
                </div>
              ) : (
                <ReportsModule 
                  appraisals={serverPaginationActive ? (reportsAppraisals ?? appraisals) : appraisals} 
                  rentingOffers={reportsRentingOffers}
                  usersMap={usersMap}
                  usersRolesMap={usersRolesMap}
                  currentUser={user}
                  onSelectAppraisal={(appraisal, ctx) => {
                    void openAppraisalDetails(appraisal, ctx);
                  }} 
                  hasReportPermission={user.role === 'admin' || hasPermission(rolePermissions, user.role, 'view_reports')}
                />
              )}
            </Suspense>
          ) : activeTab === 'renting' && hasPermission(rolePermissions, user.role, 'view_renting') ? (
            // Las ofertas de renting son de otra empresa: ventana propia, con su propia carga de datos
            <Suspense fallback={<div className="flex items-center justify-center py-16 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando renting...</div>}>
              <RentingModule />
            </Suspense>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                    <h2 className="section-title mb-0">
                      {activeTab === 'compras' ? 'Historial y Gestión de Compras' : activeTab === 'ald' ? 'Stock de Vehículos' : activeTab === 'renting' ? 'Vehículos de Renting' : 'Historial de Tasaciones'}
                    </h2>
                    <BotonAyuda pantalla={activeTab === 'compras' ? 'compras' : activeTab === 'ald' ? 'stock' : activeTab === 'renting' ? 'renting' : 'tasaciones'} />
                    {(activeTab === 'compras' || activeTab === 'ald' || activeTab === 'appraisals') && (
                      <button
                        type="button"
                        onClick={() => void handleExportCurrentTabExcel()}
                        disabled={!appraisalsLoaded || exportingExcel || (serverPaginationActive ? serverTotalItems === 0 : !monthFilteredList.length)}
                        className="btn-excel"
                        title="Exportar a Excel los vehículos que cumplen los filtros"
                      >
                        {exportingExcel ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Exportar
                      </button>
                    )}
                    {activeTab === 'appraisals' && (user.role === 'admin' || user.role === 'vendedor' || hasPermission(rolePermissions, user.role, 'invite_users')) && (
                      <button
                        type="button"
                        onClick={() => setShowInviteModal(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 hover:text-purple-900 text-xs font-bold rounded-lg border border-purple-200 shadow-sm transition-all cursor-pointer"
                        title="Invitar nuevos usuarios por correo electrónico"
                        id="btn-invitar-usuarios-tasaciones"
                      >
                        <UserPlus size={13} className="text-purple-600" />
                        <span>Invitar Usuarios</span>
                      </button>
                    )}
                  </div>

                  {activeTab === 'ald' && (
                    <div className="flex items-center gap-2 mt-1">
                      <p className="text-[11px] text-gray-500 font-medium">
                        Última actualización: {getLastAldSyncTime()}
                      </p>
                      <button
                        onClick={refreshAldData}
                        disabled={isRefreshingAld}
                        className="p-1 hover:bg-gray-100 rounded-full transition-colors text-gray-500 hover:text-gray-900 flex items-center justify-center"
                        title="Actualizar datos de Stock"
                        id="refresh-ald-btn"
                      >
                        <RefreshCw size={12} className={isRefreshingAld ? "animate-spin text-toyota-red" : ""} />
                      </button>
                    </div>
                  )}
                  {activeTab === 'renting' && (
                    <div className="flex flex-col gap-2 mt-1">
                      <div className="flex items-center gap-2">
                        <p className="text-[11px] text-gray-500 font-medium">
                          Última actualización: {getLastRentingSyncTime()}
                        </p>
                        <button
                          onClick={refreshRentingData}
                          disabled={isSyncingRenting}
                          className="p-1 hover:bg-gray-100 rounded-full transition-colors text-gray-500 hover:text-gray-900 flex items-center justify-center"
                          title="Actualizar datos de Renting"
                          id="refresh-renting-btn"
                        >
                          <RefreshCw size={12} className={isSyncingRenting ? "animate-spin text-toyota-red" : ""} />
                        </button>
                      </div>
                      
                      {isSyncingRenting && rentingSyncProgress && rentingSyncProgress.isSyncing && (
                        <div className="flex flex-col gap-2 p-3 bg-blue-50 border border-blue-100 rounded-xl mt-2 max-w-lg">
                          <div className="flex items-center gap-2 text-blue-700">
                            <RefreshCw size={14} className="animate-spin" />
                            <span className="text-xs font-bold uppercase tracking-wider">Sincronizando Renting</span>
                          </div>
                          <p className="text-xs text-blue-600 font-medium">
                            {rentingSyncProgress.phase || "Procesando vehículos..."}
                          </p>
                          {rentingSyncProgress.total > 0 && (
                            <div className="w-full bg-blue-200/50 rounded-full h-1.5 mt-1 overflow-hidden">
                              <div 
                                className="bg-blue-600 h-1.5 rounded-full transition-all duration-300"
                                style={{ width: `${Math.min(100, Math.max(0, (rentingSyncProgress.current / rentingSyncProgress.total) * 100))}%` }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  {dashboardFilter && (
                    <button 
                      onClick={() => setDashboardFilter(null)}
                      className="text-xs font-bold text-toyota-red hover:underline flex items-center gap-1"
                    >
                      Ver todas ✕
                    </button>
                  )}
                </div>
              </div>

              {!appraisalsLoaded ? (
                <div className="text-center py-20 text-gray-400" role="status">
                  <Loader2 size={40} className="mx-auto mb-4 animate-spin text-toyota-red/60" />
                  <p className="font-bold text-gray-500">Cargando vehículos…</p>
                  <p className="text-xs mt-1">La primera carga puede tardar unos segundos.</p>
                </div>
              ) : (serverPaginationActive ? (serverCounts?.tabs.totalVisible === 0 && appraisals.length === 0) : appraisals.length === 0) ? (
                <div className="text-center py-20 text-gray-400">
                  <ClipboardList size={48} className="mx-auto mb-4 opacity-20" />
                  <p>No hay registros disponibles</p>
                </div>
              ) : (() => {
                const totalItems = serverPaginationActive ? serverTotalItems : monthFilteredList.length;
                const totalPages = Math.ceil(totalItems / itemsPerPage);
                const startIndex = (listPage - 1) * itemsPerPage;
                const paginatedList = serverPaginationActive
                  ? appraisals
                  : monthFilteredList.slice(startIndex, startIndex + itemsPerPage);

                return (
                  <div className="space-y-4">
                    {/* Filter Controls Panel */}
                    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3 shadow-sm">
                      {activeTab === 'ald' ? (() => {
                        const advancedCount =
                          (listSociedades.length > 0 ? 1 : 0) +
                          (listConcesionarios.length > 0 ? 1 : 0) +
                          (listPortalStatuses.length > 0 ? 1 : 0) +
                          (listEstadosVenta.length > 0 ? 1 : 0);
                        const hasAnyStockFilter = Boolean(
                          listPlate ||
                          listBrands.length > 0 ||
                          listModels.length > 0 ||
                          listVersions.length > 0 ||
                          listColors.length > 0 ||
                          listEstadosCoche.length > 0 ||
                          listKmMin ||
                          listKmMax ||
                          listPriceMin ||
                          listPriceMax ||
                          listYearMin ||
                          listYearMax ||
                          incluirAyvens ||
                          advancedCount > 0
                        );
                        const clearAllStockFilters = () => {
                          setListPlate('');
                          setListBrands([]);
                          setExcludeListBrand(false);
                          setListModels([]);
                          setExcludeListModel(false);
                          setListVersions([]);
                          setExcludeListVersion(false);
                          setListColors([]);
                          setExcludeListColor(false);
                          setListKmMin('');
                          setListKmMax('');
                          setListPriceMin('');
                          setListPriceMax('');
                          setListYearMin('');
                          setListYearMax('');
                          setListEstadosCoche([]);
                          setExcludeListEstadoCoche(false);
                          setListSociedades([]);
                          setExcludeListSociedad(false);
                          setListConcesionarios([]);
                          setExcludeListConcesionario(false);
                          setListPortalStatuses([]);
                          setExcludeListPortalStatus(false);
                          setListEstadosVenta([]);
                          setExcludeListEstadoVenta(false);
                          setIncluirAyvens(false);
                          setListPage(1);
                        };
                        return (
                          <div className="space-y-3" data-testid="stock-filters-panel">
                            {/* Cabecera rápida: Matrícula + Incluir Ayvens + Botón Más Filtros (Gestión) + Limpiar */}
                            <div className="flex flex-wrap items-end justify-between gap-3">
                              <div className="flex flex-wrap items-end gap-3 flex-1 min-w-0">
                                <div className="w-full sm:max-w-xs">
                                  <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">Matrícula</label>
                                  <div className="relative">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                    <input
                                      type="text"
                                      placeholder="Buscar por matrícula..."
                                      className="input-field py-1.5 pl-8"
                                      value={listPlate}
                                      onChange={e => { setListPlate(e.target.value); setListPage(1); }}
                                    />
                                  </div>
                                </div>
                                <div className="w-40" data-testid="filter-incluir-ayvens">
                                  <label
                                    htmlFor="stock-incluir-ayvens"
                                    className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1"
                                  >
                                    Incluir Ayvens
                                  </label>
                                  <select
                                    id="stock-incluir-ayvens"
                                    aria-label="Incluir Ayvens"
                                    value={incluirAyvens ? 'si' : 'no'}
                                    onChange={e => { setIncluirAyvens(e.target.value === 'si'); setListPage(1); }}
                                    className={`w-full px-3 py-1.5 bg-white border rounded-lg shadow-sm text-xs transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer ${
                                      incluirAyvens
                                        ? 'border-indigo-300 text-indigo-700 font-bold bg-indigo-50/10'
                                        : 'border-gray-200 text-gray-700'
                                    }`}
                                  >
                                    <option value="no">No Incluir</option>
                                    <option value="si">Incluir</option>
                                  </select>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowStockAdvancedFilters(prev => !prev)}
                                  aria-expanded={showStockAdvancedFilters}
                                  data-testid="toggle-stock-advanced-filters"
                                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                    showStockAdvancedFilters || advancedCount > 0
                                      ? 'bg-red-50 border-red-200 text-toyota-red'
                                      : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                                  }`}
                                >
                                  <SlidersHorizontal size={13} />
                                  <span>Más filtros (Gestión)</span>
                                  {advancedCount > 0 && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-toyota-red text-white leading-none">
                                      {advancedCount}
                                    </span>
                                  )}
                                  <ChevronDown
                                    size={13}
                                    className={`transition-transform duration-200 ${showStockAdvancedFilters ? 'rotate-180' : ''}`}
                                  />
                                </button>
                                {hasAnyStockFilter && (
                                  <button
                                    type="button"
                                    onClick={clearAllStockFilters}
                                    className="px-3 py-2 rounded-xl text-xs font-bold text-gray-500 hover:text-toyota-red hover:bg-red-50/60 transition cursor-pointer flex items-center gap-1"
                                  >
                                    <X size={13} />
                                    <span>Limpiar filtros</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Fila 1: Filtros comerciales principales (Marca, Modelo, Versión, Color, Estado Coche) */}
                            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5" data-testid="stock-commercial-filters">
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Marca"
                                  options={brandOptions}
                                  selected={listBrands}
                                  onChange={selected => { setListBrands(selected); setListPage(1); }}
                                  exclude={excludeListBrand}
                                  onExcludeChange={exclude => { setExcludeListBrand(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Modelo"
                                  options={modelOptions}
                                  selected={listModels}
                                  onChange={selected => { setListModels(selected); setListPage(1); }}
                                  exclude={excludeListModel}
                                  onExcludeChange={exclude => { setExcludeListModel(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Versión"
                                  options={versionOptions}
                                  selected={listVersions}
                                  onChange={selected => { setListVersions(selected); setListPage(1); }}
                                  exclude={excludeListVersion}
                                  onExcludeChange={exclude => { setExcludeListVersion(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Color"
                                  options={colorOptions}
                                  selected={listColors}
                                  onChange={selected => { setListColors(selected); setListPage(1); }}
                                  exclude={excludeListColor}
                                  onExcludeChange={exclude => { setExcludeListColor(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Estado Coche"
                                  options={estadoCocheOptions}
                                  selected={listEstadosCoche}
                                  onChange={selected => { setListEstadosCoche(selected); setListPage(1); }}
                                  exclude={excludeListEstadoCoche}
                                  onExcludeChange={exclude => { setExcludeListEstadoCoche(exclude); setListPage(1); }}
                                />
                              </div>
                            </div>

                            {/* Fila 2: Rangos comerciales estilo Coches.net (Precio, Kilómetros, Año) */}
                            <div className="grid gap-3 grid-cols-1 sm:grid-cols-3 pt-1">
                              <div className="bg-gray-50/80 border border-gray-100 rounded-xl p-2.5">
                                <span className="text-[10px] text-gray-500 uppercase font-black tracking-wider block mb-1.5">
                                  Precio (€)
                                </span>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="500"
                                    placeholder="Desde €"
                                    aria-label="Precio mínimo"
                                    value={listPriceMin}
                                    onChange={e => { setListPriceMin(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                  <input
                                    type="number"
                                    min="0"
                                    step="500"
                                    placeholder="Hasta €"
                                    aria-label="Precio máximo"
                                    value={listPriceMax}
                                    onChange={e => { setListPriceMax(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                </div>
                              </div>

                              <div className="bg-gray-50/80 border border-gray-100 rounded-xl p-2.5">
                                <span className="text-[10px] text-gray-500 uppercase font-black tracking-wider block mb-1.5">
                                  Kilómetros (km)
                                </span>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="5000"
                                    placeholder="Desde km"
                                    aria-label="Kilómetros mínimos"
                                    value={listKmMin}
                                    onChange={e => { setListKmMin(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                  <input
                                    type="number"
                                    min="0"
                                    step="5000"
                                    placeholder="Hasta km"
                                    aria-label="Kilómetros máximos"
                                    value={listKmMax}
                                    onChange={e => { setListKmMax(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                </div>
                              </div>

                              <div className="bg-gray-50/80 border border-gray-100 rounded-xl p-2.5">
                                <span className="text-[10px] text-gray-500 uppercase font-black tracking-wider block mb-1.5">
                                  Año (Matriculación / Fab.)
                                </span>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min="1990"
                                    max="2035"
                                    placeholder="Desde 2020"
                                    aria-label="Año desde"
                                    value={listYearMin}
                                    onChange={e => { setListYearMin(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                  <input
                                    type="number"
                                    min="1990"
                                    max="2035"
                                    placeholder="Hasta 2026"
                                    aria-label="Año hasta"
                                    value={listYearMax}
                                    onChange={e => { setListYearMax(e.target.value); setListPage(1); }}
                                    className="input-field py-1.5 bg-white text-xs"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Panel plegable de filtros de gestión (Estado Venta, Concesionario, Sociedad, Estado Portal) */}
                            {showStockAdvancedFilters && (
                              <div
                                className="pt-3 border-t border-gray-100 grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                                data-testid="stock-advanced-filters"
                              >
                                <div className="relative">
                                  <MultiSelectFilter
                                    label="Estado Venta"
                                    options={estadoVentaOptions}
                                    selected={listEstadosVenta}
                                    onChange={selected => { setListEstadosVenta(selected); setListPage(1); }}
                                    exclude={excludeListEstadoVenta}
                                    onExcludeChange={exclude => { setExcludeListEstadoVenta(exclude); setListPage(1); }}
                                  />
                                </div>
                                <div className="relative">
                                  <MultiSelectFilter
                                    label="Concesionario"
                                    options={concesionarioOptions}
                                    selected={listConcesionarios}
                                    onChange={selected => { setListConcesionarios(selected); setListPage(1); }}
                                    exclude={excludeListConcesionario}
                                    onExcludeChange={exclude => { setExcludeListConcesionario(exclude); setListPage(1); }}
                                  />
                                </div>
                                <div className="relative">
                                  <MultiSelectFilter
                                    label="Sociedad"
                                    options={sociedadOptions}
                                    selected={listSociedades}
                                    onChange={selected => { setListSociedades(selected); setListPage(1); }}
                                    exclude={excludeListSociedad}
                                    onExcludeChange={exclude => { setExcludeListSociedad(exclude); setListPage(1); }}
                                  />
                                </div>
                                <div className="relative">
                                  <MultiSelectFilter
                                    label="Estado Portal"
                                    options={portalStatusOptions}
                                    selected={listPortalStatuses}
                                    onChange={selected => { setListPortalStatuses(selected); setListPage(1); }}
                                    exclude={excludeListPortalStatus}
                                    onExcludeChange={exclude => { setExcludeListPortalStatus(exclude); setListPage(1); }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Chips de filtros activos (estilo Coches.net) */}
                            {hasAnyStockFilter && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100" data-testid="stock-active-filter-chips">
                                {(listPriceMin || listPriceMax) && (
                                  <button
                                    type="button"
                                    onClick={() => { setListPriceMin(''); setListPriceMax(''); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-toyota-red border border-red-200 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                  >
                                    <span>
                                      Precio: {listPriceMin ? `${formatoMiles(Number(listPriceMin))} €` : '0 €'} – {listPriceMax ? `${formatoMiles(Number(listPriceMax))} €` : '∞'}
                                    </span>
                                    <X size={11} />
                                  </button>
                                )}
                                {(listKmMin || listKmMax) && (
                                  <button
                                    type="button"
                                    onClick={() => { setListKmMin(''); setListKmMax(''); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-toyota-red border border-red-200 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                  >
                                    <span>
                                      Kms: {listKmMin ? formatoMiles(Number(listKmMin)) : '0'} – {listKmMax ? `${formatoMiles(Number(listKmMax))} km` : '∞'}
                                    </span>
                                    <X size={11} />
                                  </button>
                                )}
                                {(listYearMin || listYearMax) && (
                                  <button
                                    type="button"
                                    onClick={() => { setListYearMin(''); setListYearMax(''); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-toyota-red border border-red-200 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                                  >
                                    <span>
                                      Año: {listYearMin || '…'} – {listYearMax || '…'}
                                    </span>
                                    <X size={11} />
                                  </button>
                                )}
                                {listVersions.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => { setListVersions([]); setExcludeListVersion(false); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 border border-gray-200 text-[11px] font-bold hover:bg-gray-200 cursor-pointer"
                                  >
                                    <span>{excludeListVersion ? 'Sin versión: ' : 'Versión: '}{listVersions.join(', ')}</span>
                                    <X size={11} />
                                  </button>
                                )}
                                {listColors.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => { setListColors([]); setExcludeListColor(false); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 border border-gray-200 text-[11px] font-bold hover:bg-gray-200 cursor-pointer"
                                  >
                                    <span>{excludeListColor ? 'Sin color: ' : 'Color: '}{listColors.join(', ')}</span>
                                    <X size={11} />
                                  </button>
                                )}
                                {incluirAyvens && (
                                  <button
                                    type="button"
                                    onClick={() => { setIncluirAyvens(false); setListPage(1); }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold hover:bg-indigo-100 cursor-pointer"
                                  >
                                    <span>Incluye Ayvens</span>
                                    <X size={11} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })() : (
                        <>
                          {activeTab === 'compras' && (
                            <div className="flex flex-wrap items-end justify-between gap-3">
                              <div className="w-full sm:max-w-xs">
                                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">Matrícula</label>
                                <div className="relative">
                                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                  <input
                                    type="text"
                                    placeholder="Buscar por matrícula..."
                                    className="input-field py-1.5 pl-8"
                                    value={listPlate}
                                    onChange={e => { setListPlate(e.target.value); setListPage(1); }}
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
                          {activeTab === 'compras' ? (
                            <>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Marca"
                                  options={brandOptions}
                                  selected={listBrands}
                                  onChange={selected => { setListBrands(selected); setListPage(1); }}
                                  exclude={excludeListBrand}
                                  onExcludeChange={exclude => { setExcludeListBrand(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Modelo"
                                  options={modelOptions}
                                  selected={listModels}
                                  onChange={selected => { setListModels(selected); setListPage(1); }}
                                  exclude={excludeListModel}
                                  onExcludeChange={exclude => { setExcludeListModel(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Sociedad"
                                  options={sociedadOptions}
                                  selected={listSociedades}
                                  onChange={selected => { setListSociedades(selected); setListPage(1); }}
                                  exclude={excludeListSociedad}
                                  onExcludeChange={exclude => { setExcludeListSociedad(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Concesionario"
                                  options={concesionarioOptions}
                                  selected={listConcesionarios}
                                  onChange={selected => { setListConcesionarios(selected); setListPage(1); }}
                                  exclude={excludeListConcesionario}
                                  onExcludeChange={exclude => { setExcludeListConcesionario(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Estado Coche"
                                  options={estadoCocheOptions}
                                  selected={listEstadosCoche}
                                  onChange={selected => { setListEstadosCoche(selected); setListPage(1); }}
                                  exclude={excludeListEstadoCoche}
                                  onExcludeChange={exclude => { setExcludeListEstadoCoche(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Estado Portal"
                                  options={portalStatusOptions}
                                  selected={listPortalStatuses}
                                  onChange={selected => { setListPortalStatuses(selected); setListPage(1); }}
                                  exclude={excludeListPortalStatus}
                                  onExcludeChange={exclude => { setExcludeListPortalStatus(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Estado Venta"
                                  options={estadoVentaOptions}
                                  selected={listEstadosVenta}
                                  onChange={selected => { setListEstadosVenta(selected); setListPage(1); }}
                                  exclude={excludeListEstadoVenta}
                                  onExcludeChange={exclude => { setExcludeListEstadoVenta(exclude); setListPage(1); }}
                                />
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Marca"
                                  options={brandOptions}
                                  selected={listBrands}
                                  onChange={selected => { setListBrands(selected); setListPage(1); }}
                                  exclude={excludeListBrand}
                                  onExcludeChange={exclude => { setExcludeListBrand(exclude); setListPage(1); }}
                                />
                              </div>
                              <div className="relative">
                                <MultiSelectFilter
                                  label="Modelo"
                                  options={modelOptions}
                                  selected={listModels}
                                  onChange={selected => { setListModels(selected); setListPage(1); }}
                                  exclude={excludeListModel}
                                  onExcludeChange={exclude => { setExcludeListModel(exclude); setListPage(1); }}
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">VIN (Nº Bastidor)</label>
                                <input
                                  type="text"
                                  placeholder="Filtrar por VIN..."
                                  className="input-field py-1.5"
                                  value={listVin}
                                  onChange={e => { setListVin(e.target.value); setListPage(1); }}
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">Matrícula</label>
                                <input
                                  type="text"
                                  placeholder="Filtrar por matrícula..."
                                  className="input-field py-1.5"
                                  value={listPlate}
                                  onChange={e => { setListPlate(e.target.value); setListPage(1); }}
                                />
                              </div>
                               {activeTab !== 'renting' && (
                                 <div className="relative">
                                   <MultiSelectFilter
                                     label="Vendedor"
                                     options={vendedorOptions}
                                     selected={listVendedores}
                                     onChange={selected => { setListVendedores(selected); setListPage(1); }}
                                     exclude={excludeListVendedor}
                                     onExcludeChange={exclude => { setExcludeListVendedor(exclude); setListPage(1); }}
                                   />
                                 </div>
                               )}

                               {activeTab !== 'renting' && (
                                 <div className="relative">
                                   <MultiSelectFilter
                                     label="Tasador"
                                     options={appraiserOptions}
                                     selected={listAppraisers}
                                     onChange={selected => { setListAppraisers(selected); setListPage(1); }}
                                     exclude={excludeListAppraiser}
                                     onExcludeChange={exclude => { setExcludeListAppraiser(exclude); setListPage(1); }}
                                   />
                                 </div>
                               )}

                               {activeTab !== 'renting' && (
                                 <div className="relative">
                                   <MultiSelectFilter
                                     label="Estado Tasa"
                                     options={statusOptions}
                                     selected={listStatuses}
                                     onChange={selected => { setListStatuses(selected); setListPage(1); }}
                                     exclude={excludeListStatus}
                                     onExcludeChange={exclude => { setExcludeListStatus(exclude); setListPage(1); }}
                                   />
                                 </div>
                               )}
                            </>
                          )}
                          </div>
                        </>
                      )}
                    </div>

                    {(serverPaginationActive ? paginatedList.length === 0 : monthFilteredList.length === 0) ? (
                      <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400">
                        <p className="font-bold">Ningún vehículo coincide con los filtros aplicados</p>
                        {(listSearch || listBrand || listModel || listBrands.length > 0 || listModels.length > 0 || listVersions.length > 0 || listColors.length > 0 || listKmMin || listKmMax || listPriceMin || listPriceMax || listYearMin || listYearMax || listVin || listPlate || listAppraisers.length > 0 || listVendedores.length > 0 || listStatuses.length > 0 || listStores.length > 0 || listPortalStatuses.length > 0 || listPurchaseOptions.length > 0 || listSociedades.length > 0 || listOrigenes.length > 0 || listEstadosCoche.length > 0 || listConcesionarios.length > 0 || listEstadosVenta.length > 0 || incluirAyvens || dashboardFilter || filterMonth || filterYear !== new Date().getFullYear().toString()) && (
                          <button
                            onClick={() => {
                              setListSearch('');
                              setListBrand('');
                              setListModel('');
                              setListBrands([]);
                              setExcludeListBrand(false);
                              setListModels([]);
                              setExcludeListModel(false);
                              setListVersions([]);
                              setExcludeListVersion(false);
                              setListColors([]);
                              setExcludeListColor(false);
                              setListKmMin('');
                              setListKmMax('');
                              setListPriceMin('');
                              setListPriceMax('');
                              setListYearMin('');
                              setListYearMax('');
                              setListVin('');
                              setListPlate('');
                              setListAppraisers([]);
                              setListVendedores([]);
                              setListStatuses([]);
                              setListStores([]);
                              setListPortalStatuses([]);
                              setListPurchaseOptions([]);
                              setExcludeListAppraiser(false);
                              setExcludeListVendedor(false);
                              setExcludeListStatus(false);
                              setExcludeListStore(false);
                              setExcludeListPortalStatus(false);
                              setExcludeListPurchaseOption(false);
                              setListSociedades([]);
                              setExcludeListSociedad(false);
                              setListOrigenes([]);
                              setExcludeListOrigen(false);
                              setListEstadosCoche([]);
                              setExcludeListEstadoCoche(false);
                              setListConcesionarios([]);
                              setExcludeListConcesionario(false);
                              setListEstadosVenta([]);
                              setExcludeListEstadoVenta(false);
                              setIncluirAyvens(false);
                              setFilterMonth('');
                              setFilterYear(new Date().getFullYear().toString());
                              setDashboardFilter(null);
                            }}
                            className="mt-2 text-xs font-bold text-toyota-red hover:underline"
                          >
                            Limpiar filtros
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className={`grid gap-3 md:gap-4 transition-opacity ${pageLoading ? 'opacity-60 pointer-events-none' : ''}`}>
                          {paginatedList.map((a, idx) => {
                            const firstValidPhotoUrl = obtenerFotoPortada(a);

                            // En Stock y Compras, sin fotos de exposición o maquetación el coche sale tapado (coche en preparación)
                            const enPreparacion = (activeTab === 'compras' || activeTab === 'ald') && !tieneFotosExposicion(a);
                            const profilePhoto = enPreparacion ? FOTO_COCHE_EN_PREPARACION : (firstValidPhotoUrl || FOTO_COCHE_EN_PREPARACION);
                            return (
                              <div 
                                key={`appr-list-item-${a.id || 'notset'}-${idx}`} 
                                onClick={() => {
                                  let ctx: string | undefined;
                                  if (activeTab === 'appraisals') {
                                    ctx = 'TASACION';
                                  } else if (activeTab === 'compras' || activeTab === 'ald' || activeTab === 'renting') {
                                    ctx = 'COMPRA';
                                  } else {
                                    const isBought = a.bought || a.status === 'comprado' || a.status === 'vendido';
                                    ctx = isBought ? 'COMPRA' : undefined;
                                  }
                                  void openAppraisalDetails(a, ctx);
                                }}
                                className="group bg-white rounded-2xl border border-gray-100 p-3 hover:border-toyota-red/30 hover:shadow-xl hover:shadow-toyota-red/5 transition-all cursor-pointer relative overflow-hidden"
                              >
                                {loadingDetailId && loadingDetailId === a.id && (
                                  <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-30 flex items-center justify-center">
                                    <Loader2 size={24} className="animate-spin text-toyota-red" />
                                  </div>
                                )}
                                <div className="flex gap-3 h-full">
                                  <div className="w-24 h-24 sm:w-28 sm:h-28 flex-shrink-0 rounded-xl overflow-hidden bg-gray-100 border border-gray-50">
                                    {profilePhoto ? (
                                      <img src={profilePhoto} alt={enPreparacion ? 'Coche en preparación' : 'Perfil'} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" referrerPolicy="no-referrer" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-gray-300">
                                        <Car size={32} strokeWidth={1} />
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex-1 flex flex-col justify-between min-w-0 py-1">
                                    <div className="flex justify-between items-start gap-2">
                                      <div className="min-w-0 space-y-0.5">
                                        <h3 className="font-bold text-base sm:text-lg text-gray-900 truncate group-hover:text-toyota-red transition-colors leading-tight">
                                          {formatStockCardTitle(a)}
                                        </h3>
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-mono font-bold bg-gray-900 text-white px-2 py-0.5 rounded tracking-tighter">
                                            {a.plate || 'S/M'}
                                          </span>
                                          <span className="text-xs font-bold text-gray-400 capitalize truncate">
                                            {colorCoche(a) ? `${colorCoche(a)} | ` : ''}{formatoMiles(a.km)} km | {a.fuel}
                                          </span>
                                        </div>
                                      </div>
                                      <div className={`flex flex-col items-end gap-1.5 flex-shrink-0 ${hasPermission(rolePermissions, user.role, 'delete_appraisal') ? 'sm:pr-7' : ''}`}>
                                        {activeTab === 'ald' ? (
                                          <div className="text-right flex flex-col items-end">
                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">PVP Contado</span>
                                            <p className="text-sm font-black text-toyota-red">{formatoMiles(precioTarjeta(a))} €</p>
                                          </div>
                                        ) : (
                                          <>
                                            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                              (a.car_type === 'RENTING') ? 'bg-sky-100 text-sky-700' :
                                              (a.status === 'vendido') ? 'bg-indigo-100 text-indigo-700' :
                                              (a.car_type === 'ALD') ? 'bg-indigo-100 text-indigo-700' :
                                              (a.bought || a.status === 'comprado' || a.car_type === 'COMPRA' || a.car_type === 'COMPRA_EXTERNA' || a.car_type === 'DEMO') ? 'bg-purple-100 text-purple-700' :
                                              (a.status === 'tasado') ? 'bg-emerald-100 text-emerald-700' :
                                              'bg-orange-100 text-orange-700'
                                            }`}>
                                              {estadoTarjeta(a)}
                                            </span>
                                            <div className="text-right">
                                              {a.car_type !== 'RENTING' && (
                                                <p className="text-xs font-bold text-gray-900">{formatoMiles(precioTarjeta(a))} €</p>
                                              )}
                                            </div>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {a.car_type === 'RENTING' ? (
                                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-6 gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100/50">
                                        <div className="min-w-0">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Ubicación</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{getEffectiveConcesionario(a) || a.location || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Marca</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.car_features?.brand || a.brand_model?.split(' ')[0] || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Modelo</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.car_features?.model || a.brand_model?.split(' ').slice(1).join(' ') || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Kilómetros</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.km !== undefined ? `${formatoMiles(a.km)} km` : '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Combustible</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.fuel || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Fecha Matri.</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">
                                            {a.reg_date ? new Date(a.reg_date).toLocaleDateString() : '—'}
                                          </p>
                                        </div>
                                      </div>
                                    ) : activeTab === 'ald' ? (
                                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100/50" data-testid="stock-card-fields">
                                        <div className="min-w-0">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Estado Venta</p>
                                          {(() => {
                                            const evDisplay = getEstadoVentaDisplay(a.estado_venta, a.status);
                                            return (
                                              <p className={`text-xs truncate ${evDisplay.className}`}>
                                                {evDisplay.label}
                                              </p>
                                            );
                                          })()}
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Concesionario</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{getEffectiveConcesionario(a) || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Tipo de IVA</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.tipo_iva || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Estado del Coche</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.estado_coche || '—'}</p>
                                        </div>
                                      </div>
                                    ) : (activeTab === 'compras') ? (
                                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100/50">
                                        <div className="min-w-0">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Sociedad</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.sociedad || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Origen</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.origen || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Estado Coche</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.estado_coche || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Estado Venta</p>
                                          {(() => {
                                            const evDisplay = getEstadoVentaDisplay(a.estado_venta, a.status);
                                            return (
                                              <p className={`text-xs truncate ${evDisplay.className}`}>
                                                {evDisplay.label}
                                              </p>
                                            );
                                          })()}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-6 gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100/50">
                                        <div className="min-w-0">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Cliente</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">{a.client_name || 'Desconocido'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Vendedor</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">
                                            {(a.userId && usersMap[a.userId]) || (a.user_id && usersMap[a.user_id]) || a.user_name || a.username || 'Sin asignar'}
                                          </p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Tasador</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">
                                            {(a.appraiser_id && usersMap[a.appraiser_id]) || a.appraiser_name || 'Sin asignar'}
                                          </p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Interesado en</p>
                                          <p className="text-xs font-extrabold text-indigo-700 truncate">{a.interested_in || '—'}</p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2 col-span-1">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">F. Prev. Entrega</p>
                                          <p className="text-xs font-bold text-gray-700 truncate">
                                            {a.vn_delivery_date ? new Date(a.vn_delivery_date).toLocaleDateString() : '—'}
                                          </p>
                                        </div>
                                        <div className="min-w-0 border-l border-gray-200 pl-2">
                                          <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">F. Tasación</p>
                                          <p className="text-xs font-bold text-gray-700">
                                            {a.created_at ? new Date(a.created_at).toLocaleDateString() : '—'}
                                          </p>
                                        </div>
                                      </div>
                                    )}

                                    {/* Quick Actions */}
                                    {hasPermission(rolePermissions, user.role, 'delete_appraisal') && (
                                      <button 
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setConfirmDelete({ id: a.id!, name: a.plate });
                                        }}
                                        className="absolute top-3 right-3 p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover:opacity-100 active:opacity-100 hidden sm:block z-20"
                                        title="Eliminar tasación"
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                          <div className="flex items-center justify-between border-t border-gray-100 pt-4 mt-6">
                            <button
                              onClick={() => setListPage(prev => Math.max(prev - 1, 1))}
                              disabled={listPage === 1}
                              className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                            >
                              Anterior
                            </button>
                            <span className="text-xs font-bold text-gray-500">
                              Página {listPage} de {totalPages} ({totalItems} registros)
                            </span>
                            <button
                              onClick={() => setListPage(prev => Math.min(prev + 1, totalPages))}
                              disabled={listPage === totalPages}
                              className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                            >
                              Siguiente
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
            </>
          )}
        </main>

        {user && <AvisoPoliza canManage={hasPermission(rolePermissions, user.role, 'manage_seguros')} />}

        {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center"
          >
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <Trash2 size={32} />
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">¿Eliminar tasación?</h3>
            <p className="text-gray-500 mb-6 text-sm">
              Estás a punto de eliminar la tasación del vehículo con matrícula <span className="font-bold">{confirmDelete.name}</span>. Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-3">
              <button 
                onClick={() => setConfirmDelete(null)}
                className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                disabled={loading}
              >
                Cancelar
              </button>
              <button 
                onClick={() => handleDelete(confirmDelete.id)}
                className="flex-1 px-4 py-2 bg-toyota-red text-white rounded-xl font-bold hover:bg-red-700 transition-colors shadow-lg shadow-red-100 flex items-center justify-center gap-2"
                disabled={loading}
              >
                {loading ? <Loader2 className="animate-spin" size={18} /> : "Eliminar"}
              </button>
            </div>
          </motion.div>
        </div>
      )}



      {/* Modal de Advertencia de Duplicado al Guardar */}
      <DuplicateAppraisalModal
        isOpen={showDuplicateSaveModal}
        onClose={() => setShowDuplicateSaveModal(false)}
        onSaveDuplicate={handleSaveDuplicateExecute}
        onOverwriteExisting={handleOverwriteDuplicateExecute}
      />

      {selectedAppraisal && (
          <Suspense fallback={<div className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-[150]"><div className="bg-white rounded-2xl px-6 py-4 shadow-xl flex items-center gap-2 text-sm text-gray-700"><Loader2 className="animate-spin text-toyota-red" size={18} />Cargando ficha del vehículo...</div></div>}>
            <AppraisalDetailsModal 
              appraisal={selectedAppraisal} 
              onClose={() => { setSelectedAppraisal(null); setSelectedAppraisalContext(undefined); }} 
              user={user}
              onUpdate={fetchAppraisals}
              rolePermissions={rolePermissions}
              usersMap={usersMap}
              usersRolesMap={usersRolesMap}
              catalogs={catalogs}
              context={selectedAppraisalContext}
            />
          </Suspense>
        )}

        {showInviteModal && (
          <InviteUsersModal 
            isOpen={showInviteModal}
            onClose={() => setShowInviteModal(false)}
            onSuccess={() => fetchAppraisals()}
          />
        )}

        {/* Change Password Modal */}
        <ChangePasswordModal
          isOpen={showChangePasswordModal}
          error={changePasswordError}
          newPassword={changePasswordData.newPassword}
          confirmPassword={changePasswordData.confirmPassword}
          submitting={changingPassword}
          onChangeNewPassword={v => setChangePasswordData({ ...changePasswordData, newPassword: v })}
          onChangeConfirmPassword={v => setChangePasswordData({ ...changePasswordData, confirmPassword: v })}
          onClose={() => {
            setShowChangePasswordModal(false);
            setChangePasswordError(null);
            setChangePasswordData({ newPassword: '', confirmPassword: '' });
          }}
          onSubmit={handleChangePasswordSubmit}
        />

      {/* Floating Welcome Toast Overlay */}
      <AnimatePresence>
        {showWelcomeNotification && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 50 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 50 }}
            className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:w-96 bg-white border border-gray-100 rounded-2xl shadow-2xl p-4 z-[100] flex items-start gap-3 pointer-events-auto"
          >
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center text-toyota-red flex-shrink-0">
              <Bell size={20} className="animate-bounce" />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-black text-gray-900 uppercase">
                {showWelcomeNotification.latest?.title === 'Nuevo Vehículo Sin Tasador Asignado' 
                  ? '¡Nuevo Vehículo Sin Tasador!' 
                  : '¡Nueva Tasación Asignada!'}
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                {showWelcomeNotification.latest?.title === 'Nuevo Vehículo Sin Tasador Asignado'
                  ? `Hay ${showWelcomeNotification.count} vehículo${showWelcomeNotification.count > 1 ? 's' : ''} sin tasador asignado pendiente${showWelcomeNotification.count > 1 ? 's' : ''}.`
                  : `Tienes ${showWelcomeNotification.count} tasación${showWelcomeNotification.count > 1 ? 'es' : ''} pendiente${showWelcomeNotification.count > 1 ? 's' : ''} asignada${showWelcomeNotification.count > 1 ? 's' : ''}.`
                }
              </p>
              {showWelcomeNotification.latest && (
                <div className="mt-2 text-xs bg-gray-50 p-2 rounded-xl flex justify-between items-center">
                  <span className="font-bold text-toyota-red truncate mr-2">{showWelcomeNotification.latest.vehicle}</span>
                  <button 
                    onClick={() => {
                      handleNotificationClick(showWelcomeNotification.latest.appraisalId);
                      setShowWelcomeNotification(null);
                    }}
                    className="text-[10px] bg-toyota-red text-white py-1.5 px-3 rounded-lg font-bold hover:bg-red-700 transition-colors"
                  >
                    Ver tasación
                  </button>
                </div>
              )}
            </div>
            <button 
              onClick={() => setShowWelcomeNotification(null)}
              className="text-gray-400 hover:text-gray-600 text-xs font-bold px-1"
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    );
  }

  const isPurchase = formData.car_type === 'COMPRA' || formData.car_type === 'DEMO' || formData.car_type === 'COMPRA_EXTERNA';
  // En compras, Datos del Vehículo usa el mismo formato que las secciones de la ficha
  const etiquetaVehiculo = isPurchase ? 'text-[10px] font-bold text-gray-400 uppercase mb-1 block' : 'text-xs font-bold text-gray-500 uppercase mb-1 block';
  const campoVehiculo = isPurchase ? 'input-field bg-white text-sm py-1' : 'input-field';
  const activeSteps = isPurchase ? [STEPS[0]] : STEPS;

  return (
    <div className="h-screen flex flex-col bg-gray-50/50 overflow-hidden">
      <AyudaHost usuario={user} />
      <header className="bg-white border-b px-4 py-3 flex items-center justify-between sticky top-0 z-[60]">
        <div className="flex items-center gap-3">
          <button onClick={() => setView('dashboard')} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="font-bold text-gray-900 leading-tight text-sm">
              {isPurchase ? 'Nueva Compra / Stock' : 'Nueva Tasación'}
              <BotonAyuda pantalla="tasacion-nueva" className="ml-1 align-middle" />
            </h1>
            <p className="text-[10px] font-bold text-toyota-red uppercase tracking-tight">{activeSteps[step]?.label || ''}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-1.5">
              {activeSteps.map((s, i) => (
                <div 
                  key={`step-indicator-${s.id}-${i}`}
                  className={`w-2 h-2 rounded-full transition-all duration-300 ${i <= step ? 'bg-toyota-red w-4' : 'bg-gray-200'}`}
                />
              ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-8 max-w-4xl mx-auto w-full pb-12">
        {/* Progress Timeline for Desktop */}
        <div className="hidden md:flex justify-between mb-12 relative max-w-2xl mx-auto">
          <div className="absolute top-1/2 left-0 w-full h-0.5 bg-gray-100 -translate-y-1/2 z-0" />
          {activeSteps.map((s, i) => (
            <div key={`timeline-item-${s.id}-${i}`} className="relative z-10 flex flex-col items-center gap-2">
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xs font-bold transition-all duration-300 shadow-sm
                ${i <= step ? 'bg-toyota-red text-white scale-110 shadow-red-100' : 'bg-white text-gray-400 border border-gray-100'}
              `}>
                <s.icon size={18} />
              </div>
              <span className={`text-[10px] font-black uppercase tracking-wider ${i <= step ? 'text-toyota-red' : 'text-gray-400'}`}>
                {s.label}
              </span>
            </div>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-6"
          >
            {step === 0 && (
              <div className="space-y-8">
                {/* Selector Tipo de Tasación: Retoma vs Compra */}
                {!isPurchase && (
                  <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <label className="text-xs font-black text-gray-700 uppercase block">Tipo de Tasación</label>
                      <p className="text-[11px] text-gray-500">
                        {(formData.tipo_tasacion || 'Retoma') === 'Retoma'
                          ? 'Retoma: Fotos requeridas según la configuración del sistema'
                          : 'Compra: Fotos requeridas según la configuración del sistema'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {[
                        { id: 'Retoma', label: 'Retoma' },
                        { id: 'Compra', label: 'Compra' }
                      ].map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({ ...prev, tipo_tasacion: t.id as any }));
                            setPhotoValidationFailed(false);
                          }}
                          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                            (formData.tipo_tasacion || 'Retoma') === t.id
                              ? 'bg-toyota-red text-white shadow-md shadow-red-200'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isPurchase && (
                  <PurchaseLogisticsForm 
                    formData={formData} 
                    setFormData={setFormData} 
                    catalogs={catalogs} 
                    usersMap={usersMap} 
                    usersRolesMap={usersRolesMap} 
                    user={user} esAlta
                    seccionRecepcion={
                      <RecepcionCoche
                        coche={formData}
                        ubicaciones={catalogs.ubicaciones}
                        user={user}
                        guardarEnAlta={(datos, completar) => {
                          const { recepcion: _previa, ...coche } = formData as any;
                          // En un coche nuevo no hay valores anteriores que conservar en el histórico
                          const { vehicle_history: _historico, location: _location, ...cambios } = prepararRecepcion(
                            { ...coche, vehicle_history: [] }, { ...datos, completar }, { id: user.id, nombre: user.username, role: user.role }
                          );
                          return cambios;
                        }}
                        onGuardado={cambios => setFormData(prev => ({ ...prev, ...cambios }))}
                      />
                    }
                  />
                )}

                {/* Vehicle Condition (Nuevo vs Ocasión) Selection */}
                <div className="space-y-3">
                  <h2 className="section-title">Tipo de Vehículo</h2>
                  <select 
                    className="input-field cursor-pointer" 
                    value={formData.vehicle_condition || 'Vehiculo Ocasion'} 
                    onChange={e => setFormData({...formData, vehicle_condition: e.target.value})}
                  >
                    <option value="Vehiculo Ocasion">Vehículo Ocasión</option>
                    <option value="Vehiculo Nuevo">Vehículo Nuevo</option>
                  </select>
                </div>

                {/* Photos loading at the very beginning, right after Tipo de Vehículo */}
                <div className="space-y-4">
                  <PhotoModule 
                    photos={formData.photos!} 
                    setPhotos={(p) => setFormData({...formData, photos: p})}
                    userRole={user?.role}
                    brandModel={formData.brand_model}
                    tipoTasacion={formData.tipo_tasacion || (isPurchase ? 'Compra' : 'Retoma')}
                    highlightMissing={photoValidationFailed}
                    retomaRequired={retomaRequired}
                    compraRequired={compraRequired}
                    onPhotoAdded={async (id, url, base64) => {
                      const photo = formData.photos?.find(p => p.id === id);
                      if (!photo) return;
                      if (base64 && ["Ficha Técnica", "Ficha Técnica por detrás", "Permiso de Circulación Delante"].includes(photo.label)) {
                        try {
                          const data = await extractDocumentData(base64);
                          if (data.plate || data.vin || data.regDate || data.brand || data.clientName || data.katashiko) {
                            setFormData(prev => ({
                              ...prev,
                              plate: data.plate || prev.plate,
                              vin: data.vin || prev.vin,
                              reg_date: data.regDate || prev.reg_date,
                              brand_model: data.brand || prev.brand_model,
                              client_name: data.clientName || prev.client_name,
                              katashiko: data.katashiko || prev.katashiko
                            }));
                          }
                        } catch (err) {
                          console.error("Error extracting document data in onPhotoAdded:", err);
                        }
                      }
                      if (base64 && photo.label === "Foto Toshiko") {
                        try {
                          const data = await extractToshikoData(base64);
                          if (data.version || data.brand || data.model || data.plate || data.regDate || data.fuel || data.katashiko) {
                            setFormData(prev => ({
                              ...prev,
                              trim_level: data.version || prev.trim_level,
                              brand_model: (data.brand && data.model) ? `${data.brand} ${data.model}` : (data.brand || data.model || prev.brand_model),
                              plate: data.plate || prev.plate,
                              reg_date: data.regDate || prev.reg_date,
                              fuel: data.fuel || prev.fuel,
                              katashiko: data.katashiko || prev.katashiko
                            }));
                          }
                        } catch (err) {
                          console.error("Error extracting Toshiko data in onPhotoAdded:", err);
                        }
                      }
                      if (base64 && photo.label === "Cuenta Kilómetros") {
                        try {
                          const mileageResult = await extractMileage(base64);
                          if (mileageResult && mileageResult.km !== null && mileageResult.km > 0) {
                            setFormData(prev => ({
                              ...prev,
                              km: mileageResult.km!
                            }));
                          }
                        } catch (err) {
                          console.error("Error extracting mileage in onPhotoAdded:", err);
                        }
                      }
                    }}
                  />
                  {analyzing && (
                    <div className="flex items-center gap-2 text-toyota-red text-sm font-bold animate-pulse">
                      <Loader2 className="animate-spin" size={16} />
                      {analysisTotal > 0 ? (
                        <span>Analizando fotos con IA ({analysisCurrent}/{analysisTotal})...</span>
                      ) : (
                        <span>Analizando todas las fotos con IA...</span>
                      )}
                    </div>
                  )}
                </div>

                {duplicateWarning && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="bg-orange-50 border-2 border-orange-200 rounded-2xl p-5 shadow-sm"
                  >
                    <div className="flex items-start gap-4">
                      <div className="bg-orange-100 p-2 rounded-xl text-orange-600">
                        <AlertCircle size={24} />
                      </div>
                      <div className="flex-1 space-y-3">
                        <div>
                          <h4 className="text-orange-900 font-bold text-sm">Vehículo ya tasado previamente</h4>
                          <p className="text-orange-700 text-xs">Se ha encontrado una tasación previa para este vehículo ({duplicateWarning.plate || duplicateWarning.vin}).</p>
                        </div>
                        
                        <div className="bg-white/50 rounded-xl p-3 border border-orange-100 text-xs space-y-1">
                          <p className="font-bold text-gray-700">{duplicateWarning.brand_model}</p>
                          <p className="text-gray-500">{formatoMiles(duplicateWarning.km)} KM • {duplicateWarning.fuel}</p>
                          <div className="flex justify-between pt-1 border-t border-orange-50 mt-1">
                            {user?.role !== 'invitado' && duplicateWarning.car_type !== 'RENTING' && (puedeVerDatosFinancieros(user) || !esCochePropioComprado(duplicateWarning)) && (
                              <span className="text-gray-400">Oferta: <span className="text-gray-900 font-bold">{duplicateWarning.valuation_data?.finalOffer || 0} €</span></span>
                            )}
                            <span className="text-gray-400">Fecha: <span className="text-gray-900 font-bold">
                              {(() => {
                                const ca = duplicateWarning.created_at as any;
                                const date = ca?.toDate ? ca.toDate() : new Date(ca);
                                return isNaN(date.getTime()) ? 'Reciente' : date.toLocaleDateString();
                              })()}
                            </span></span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2 pt-2">
                          <button 
                            onClick={handleUsePreviousData}
                            className="btn-primary !bg-orange-600 !hover:bg-orange-700 text-xs py-2 px-4 shadow-orange-100 flex items-center justify-center gap-2"
                          >
                            <PenTool size={14} />
                            Copiar datos a nueva tasación
                          </button>
                          <button 
                            onClick={() => setView('dashboard')}
                            className="px-4 py-2 bg-white text-orange-700 border border-orange-200 rounded-xl font-bold text-xs hover:bg-orange-100 transition-colors"
                          >
                            Salir
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {!isPurchase && (
                  <div className="space-y-4">
                    <h2 className="section-title">Datos del Cliente</h2>
                    <div className="grid gap-4">
                      <input placeholder="Nombre y Apellidos" className="input-field" value={formData.client_name} onChange={e => setFormData({...formData, client_name: e.target.value})} />
                      <input placeholder="Teléfono" className="input-field" value={formData.client_phone} onChange={e => setFormData({...formData, client_phone: e.target.value})} />
                      <input placeholder="Email" className="input-field" value={formData.client_email} onChange={e => setFormData({...formData, client_email: e.target.value})} />
                      <input placeholder="DNI / NIE (Opcional)" className="input-field" value={formData.client_dni || ''} onChange={e => setFormData({...formData, client_dni: e.target.value})} />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-gray-500 uppercase mb-1 block">Fecha Previsión Entrega VN</label>
                          <input type="date" className="input-field" value={formData.vn_delivery_date} onChange={e => setFormData({...formData, vn_delivery_date: e.target.value})} />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-gray-500 uppercase mb-1 block">Interesado en</label>
                          <input placeholder="Coche interesado (ej. Toyota Yaris)" className="input-field" value={formData.interested_in || ''} onChange={e => setFormData({...formData, interested_in: e.target.value})} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-6">
                  <div className="space-y-4">
                    {isPurchase ? (
                      <div className="flex items-center gap-2 text-toyota-red">
                        <Car size={18} />
                        <h3 className="font-bold uppercase text-xs tracking-wider">Datos del Vehículo</h3>
                      </div>
                    ) : (
                      <h2 className="section-title">Datos del Vehículo</h2>
                    )}
                    {user?.role !== 'invitado' && (
                      <div className="space-y-3">
                        <JatoSelector
                          vehicle={formData}
                          mode="create"
                          onApply={(patch) => {
                            setFormData((prev) => ({
                              ...prev,
                              ...patch,
                              car_features: {
                                ...(prev.car_features || {}),
                                ...(patch.car_features || {}),
                              },
                            }));
                          }}
                        />
                        {(formData.jato_data || formData.jato_specs) && (
                          <JatoTechSheet
                            jatoId={formData.jato_id}
                            jatoData={formData.jato_data}
                            jatoSpecs={formData.jato_specs}
                            selectedOptionIds={formData.jato_selected_options || []}
                            isEditing={true}
                            onToggleOption={(optionId) => {
                              setFormData((prev) => {
                                const current = prev.jato_selected_options || [];
                                const next = current.includes(optionId)
                                  ? current.filter((id) => id !== optionId)
                                  : [...current, optionId];
                                return { ...prev, jato_selected_options: next };
                              });
                            }}
                          />
                        )}
                      </div>
                    )}
                    <div className={isPurchase ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 bg-gray-50 p-4 rounded-xl sin-flechas' : 'grid grid-cols-2 gap-4'}>
                      {isPurchase && <p className="col-span-full text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1">Identificación</p>}
                      <div className={isPurchase ? '' : 'col-span-2'}>
                        <label className={etiquetaVehiculo}>Matrícula</label>
                        <input placeholder="Matrícula" className={`${campoVehiculo} uppercase`} value={formData.plate} onChange={e => setFormData(prev => ({...prev, plate: e.target.value.toUpperCase()}))} />
                      </div>
                      <div>
                        <label className={etiquetaVehiculo}>Marca / Modelo {isPurchase ? '' : '*'}</label>
                        <input placeholder="Ej: Toyota Corolla" className={`${campoVehiculo} uppercase`} value={formData.brand_model} onChange={e => setFormData(prev => ({...prev, brand_model: e.target.value}))} required={!isPurchase} />
                      </div>
                      <div>
                        <label className={etiquetaVehiculo}>Acabado {isPurchase ? '' : '*'}</label>
                        <input placeholder="Ej: Style Plus" className={`${campoVehiculo} uppercase`} value={formData.trim_level} onChange={e => setFormData(prev => ({...prev, trim_level: e.target.value}))} required={!isPurchase} />
                      </div>
                      <div>
                        <label className={etiquetaVehiculo}>Kilómetros {isPurchase ? '' : '*'}</label>
                        <input 
                          placeholder="Kilómetros" 
                          type="number" 
                          className={campoVehiculo} 
                          value={formData.km === 0 ? '' : formData.km} 
                          onChange={e => setFormData(prev => ({...prev, km: e.target.value === '' ? 0 : parseInt(e.target.value) || 0}))} 
                        />
                      </div>
                      <div>
                        <label className={etiquetaVehiculo}>Combustible</label>
                        <SelectCatalogo catalogo="combustibles" className={campoVehiculo} value={(formData.fuel || '').toLocaleUpperCase('es-ES')} onChange={e => setFormData(prev => ({...prev, fuel: e.target.value}))} />
                      </div>
                      <div className={isPurchase ? '' : 'col-span-2'}>
                        <label className={etiquetaVehiculo}>Fecha Matriculación</label>
                        <input type="date" className={campoVehiculo} value={formData.reg_date} onChange={e => setFormData(prev => ({...prev, reg_date: e.target.value}))} />
                      </div>
                      <div className={isPurchase ? '' : 'col-span-2'}>
                        <label className={etiquetaVehiculo}>Bastidor (VIN)</label>
                        <input placeholder="Bastidor (VIN)" className={`${campoVehiculo} uppercase`} value={formData.vin} id="vin-input" onChange={e => setFormData(prev => ({...prev, vin: e.target.value}))} />
                      </div>
                      <div className={isPurchase ? '' : 'col-span-2'}>
                        <label className={etiquetaVehiculo}>KATASHIKO ID</label>
                        <input placeholder="CÓDIGO KATASHIKO" className={`${campoVehiculo} uppercase`} value={formData.katashiko || ''} id="katashiko-input" onChange={e => setFormData(prev => ({...prev, katashiko: e.target.value}))} />
                      </div>

                      {isPurchase && (
                        <>
                          <h3 className="col-span-full text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mt-2">Especificaciones Técnicas</h3>
                          <div>
                            <label className={etiquetaVehiculo}>4x4</label>
                            <select 
                              className={`${campoVehiculo} cursor-pointer`}
                              value={formData.car_features?.is_4x4 ? 'SI' : 'NO'}
                              onChange={e => setFormData(prev => ({
                                ...prev,
                                car_features: { ...(prev.car_features || {}), is_4x4: e.target.value === 'SI' }
                              }))}
                            >
                              <option value="NO">NO</option>
                              <option value="SI">SI</option>
                            </select>
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Carrocería</label>
                            <SelectCatalogo catalogo="carrocerias" className={`${campoVehiculo} uppercase`} value={formData.carroceria || ''} onChange={e => setFormData(prev => ({ ...prev, carroceria: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Color</label>
                            <input placeholder="Ej: Blanco" className={`${campoVehiculo} uppercase`} value={formData.color || ''} onChange={e => setFormData(prev => ({ ...prev, color: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Interior</label>
                            <input placeholder="Ej: Cuero Negro" className={`${campoVehiculo} uppercase`} value={formData.interior || ''} onChange={e => setFormData(prev => ({ ...prev, interior: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Cambio</label>
                            <SelectCatalogo catalogo="cambios" className={`${campoVehiculo} uppercase`} value={formData.transmission || ''} onChange={e => setFormData(prev => ({ ...prev, transmission: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Marchas</label>
                            <input placeholder="Ej: 6" className={campoVehiculo} value={formData.gears || ''} onChange={e => setFormData(prev => ({ ...prev, gears: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>CV</label>
                            <input placeholder="Ej: 110" className={campoVehiculo} value={formData.cv || ''} onChange={e => setFormData(prev => ({ ...prev, cv: e.target.value }))} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Cilindrada</label>
                            <input placeholder="Ej: 1995" className={campoVehiculo} value={formData.engine_cc || ''} onChange={e => setFormData({...formData, engine_cc: e.target.value})} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Motor</label>
                            <input placeholder="Ej: 1.5 TSI, 2.0 TDI" className={`${campoVehiculo} uppercase`} value={formData.motor || ''} onChange={e => setFormData({...formData, motor: e.target.value})} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Puertas</label>
                            <input placeholder="Ej: 5" className={campoVehiculo} value={formData.doors || ''} onChange={e => setFormData({...formData, doors: e.target.value})} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Plazas</label>
                            <input placeholder="Ej: 5" className={campoVehiculo} value={formData.seats || ''} onChange={e => setFormData({...formData, seats: e.target.value})} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Procedencia</label>
                            <input placeholder="Ej: Flota / Empresa, Particular" className={campoVehiculo} value={formData.source || ''} onChange={e => setFormData({...formData, source: e.target.value})} />
                          </div>
                          <div>
                            <label className={etiquetaVehiculo}>Fecha ITV</label>
                            <input type="date" className={campoVehiculo} value={formData.itv_date || ''} onChange={e => setFormData({...formData, itv_date: e.target.value})} />
                          </div>
                        </>
                      )}
                      
                      {user?.role !== 'invitado' && duplicateWarning?.car_type !== 'RENTING' && !isPurchase && (
                        <div className="col-span-2 pt-4 border-t grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                          <label className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl cursor-pointer">
                            <input type="checkbox" className="w-5 h-5 accent-toyota-red" checked={formData.has_iva} onChange={e => setFormData({...formData, has_iva: e.target.checked})} />
                            <span className="text-sm font-bold text-gray-700">Tiene IVA</span>
                          </label>
                          
                          <div className="space-y-3">
                            <label className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl cursor-pointer">
                              <input 
                                type="checkbox" 
                                className="w-5 h-5 accent-toyota-red" 
                                checked={formData.tested} 
                                onChange={e => {
                                  const isChecked = e.target.checked;
                                  setFormData({
                                    ...formData,
                                    tested: isChecked,
                                    tested_by: isChecked ? (user?.username || user?.email || 'Usuario') : ''
                                  });
                                }} 
                              />
                              <span className="text-sm font-bold text-gray-700">Coche Probado</span>
                            </label>
                            {formData.tested && (
                              <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Probado por</label>
                                <input 
                                  placeholder="¿Quién lo ha probado?" 
                                  className="input-field bg-gray-50 text-gray-500 cursor-not-allowed" 
                                  value={formData.tested_by} 
                                  readOnly
                                />
                              </div>
                            )}
                          </div>

                          <div className="space-y-3">
                            <label 
                              className={`flex items-center gap-3 p-3 bg-gray-50 rounded-xl transition-all duration-200 ${
                                (user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador') 
                                  ? 'cursor-pointer hover:bg-gray-100/70' 
                                  : 'cursor-not-allowed opacity-60'
                              }`}
                              title={!(user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador') ? "Solo disponible para Tasadores, Tasadores-Compradores o Administradores" : ""}
                            >
                              <input 
                                type="checkbox" 
                                className="w-5 h-5 accent-toyota-red disabled:opacity-50" 
                                checked={formData.verified || false} 
                                disabled={!(user?.role === 'admin' || user?.role === 'tasador' || user?.role === 'tasador-creador')}
                                onChange={e => {
                                  const isChecked = e.target.checked;
                                  setFormData({
                                    ...formData,
                                    verified: isChecked,
                                    verified_by: isChecked ? (user?.username || user?.email || 'Usuario') : ''
                                  });
                                }} 
                              />
                              <span className="text-sm font-bold text-gray-700">Verificado</span>
                            </label>
                            {formData.verified && (
                              <div className="space-y-1">
                                <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Verificado por</label>
                                <input 
                                  placeholder="¿Quién lo ha verificado?" 
                                  className="input-field bg-gray-50 text-gray-500 cursor-not-allowed" 
                                  value={formData.verified_by || ''} 
                                  readOnly
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {!isPurchase && (
                        <div className="col-span-2 pt-6 border-t space-y-4">
                          <div className="flex items-center gap-2 text-toyota-red">
                            <ClipboardList size={18} />
                            <h3 className="font-bold uppercase text-xs tracking-wider">Dotación</h3>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {DOTACION_FIELDS.map(f => {
                              const val = formData.dotacion?.[f.key];
                              const isYes = val === true;
                              const isNo = val === false;
                              return (
                                <div key={f.key} className="flex flex-col justify-between p-3 bg-gray-50 border rounded-xl hover:border-gray-200 transition-colors">
                                  <span className="text-xs font-semibold text-gray-700 mb-2">{f.label}</span>
                                  <div className="flex gap-1.5 self-start">
                                    <button
                                      type="button"
                                      onClick={() => setFormData({
                                        ...formData,
                                        dotacion: {
                                          ...(formData.dotacion || INITIAL_DOTACION),
                                          [f.key]: true
                                        }
                                      })}
                                      className={`px-3 py-1 text-[11px] font-extrabold rounded-lg transition-colors ${
                                        isYes 
                                          ? 'bg-emerald-600 text-white shadow-sm font-black' 
                                          : 'bg-white text-gray-400 border border-gray-100 hover:bg-gray-100/50'
                                      }`}
                                    >
                                      SÍ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setFormData({
                                        ...formData,
                                        dotacion: {
                                          ...(formData.dotacion || INITIAL_DOTACION),
                                          [f.key]: false
                                        }
                                      })}
                                      className={`px-3 py-1 text-[11px] font-extrabold rounded-lg transition-colors ${
                                        isNo 
                                          ? 'bg-rose-600 text-white shadow-sm font-black' 
                                          : 'bg-white text-gray-400 border border-gray-100 hover:bg-gray-100/50'
                                      }`}
                                    >
                                      NO
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      
                    </div>
                  </div>
                </div>

                {isPurchase && (
                  <div className="space-y-4 pt-6 border-t border-gray-100">
                    <h2 className="section-title">Publicación y Portales</h2>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="space-y-1 md:col-span-1">
                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Plantilla de Arg.</label>
                        <select 
                          className="input-field" 
                          value={formData.argumento_marca || 'Otros'} 
                          onChange={e => {
                            const val = e.target.value;
                            let newArg = '';
                            if (val === 'Toyota') {
                              newArg = "Vehículo nacional acogido al programa Toyota Ocasión que incluye:\n- Revisión de 150 puntos\n- Certificado de kilometraje\n- Certificado de no siniestralidad\n- Historial libre de cargas\n- Certificado de higienización y desinfección\n- Garantía oficial hasta 48 meses\n- Asistencia en carretera\n- Vehículo de sustitución\nDisfrute de hasta 15 años o 250.000 km de garantía en su vehículo con TOYOTA RELAX (consultar condiciones).\nGastos de cambio de titularidad no incluidos en el precio 300€.\nPosibilidad de FINANCIACIÓN al 100%\nConsulte condiciones de financiación y cotización de su seguro Toyota a nuestro equipo comercial.\nAceptamos su vehículo como parte de pago con TASACIÓN GRATUITA\nEntregamos su vehículo en cualquier punto de la península (consultar presupuesto).";
                            } else if (val === 'Lexus') {
                              newArg = "¡Últimas unidades de entrega inmediata!\nLlévate este coche financiando, con 24 meses de garantía adicional, sujeto a condiciones de financiación con PRIVILEGE VO LFS.\nPuedes llevarte este coche con seguro a todo riesgo del primer año y con los mantenimientos contratados, además de un pack de accesorios. Consulta a nuestros comerciales.\nGarantizado a través del programa LEXUS SELECT, revisado en 150 puntos.\nGarantizado en caso de disconformidad puedes cambiar o devolver el vehículo (15 días o 1.000Kms)\nRecogemos su vehículo como parte de pago, tasación on-line.\nConsultar ubicación del vehículo. El anuncio puede contener errores, no tiene carácter contractual. El precio no incluye gastos de gestión y transferencia: 300€ a incluir.";
                            } else {
                              newArg = "GRUPOBAFER, ESPECIALISTAS EN VEHICULOS DE OCASION!\nVEHICULO NACIONAL, REVISADO EN 150 PUNTOS.\nFINANCIACION 100%\nGARANTIA DE 12 MESES\nGASTOS DE GESTION 300€ NO INCLUIDOS EN EL PRECIO\nTASACION DE SU VEHICULO USADO SIN COMPROMISO\nVENTA 100% ON LINE SI LO DESEA\nENVIAMOS A TODA ESPAÑA, PIDA SU PRESUPUESTO\nESTE MES, 2000€ DE DESCUENTO POR FINANCIACION, MINIMO 15000€.";
                            }
                            setFormData({...formData, argumento_marca: val, argumento: newArg});
                          }}
                        >
                          <option value="Toyota">Toyota</option>
                          <option value="Lexus">Lexus</option>
                          <option value="Otros">Otros</option>
                        </select>
                      </div>
                      <div className="space-y-1 md:col-span-3">
                        <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Argumento Comercial</label>
                        <textarea 
                          className="input-field min-h-[140px] text-xs leading-relaxed" 
                          value={formData.argumento || ''} 
                          onChange={e => setFormData({...formData, argumento: e.target.value})} 
                          placeholder="Sugerencia de argumento de venta para redactar o editar..."
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-8">
                <ChecklistModule checklist={formData.checklist!} setChecklist={(c) => setFormData({...formData, checklist: c})} />
                <DamageDiagram 
                  damages={formData.checklist?.bodywork_damages || []} 
                  setDamages={(d) => setFormData({...formData, checklist: { ...formData.checklist!, bodywork_damages: d }})} 
                />
                <DamagePhotosModule 
                  damagePhotos={formData.damage_photos || []}
                  checklist={formData.checklist!}
                  onPhotosChanged={(newPhotos, updatedChecklist) => setFormData(prev => ({
                    ...prev,
                    damage_photos: newPhotos,
                    checklist: updatedChecklist
                  }))}
                />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <footer className="bg-white border-t p-4 flex justify-between gap-4 z-20 shrink-0">
        {step > 0 ? (
          <button onClick={() => setStep(step - 1)} className="flex-1 p-3 border rounded-xl font-bold flex items-center justify-center gap-2">
            <ArrowLeft size={18} /> Anterior
          </button>
        ) : (
          <div className="flex-1" />
        )}
        
        {step < activeSteps.length - 1 ? (
          <button data-testid="form-next-button" onClick={handleNext} disabled={analyzing} className="flex-1 btn-primary flex items-center justify-center gap-2">
            {analyzing ? (
              <>
                <Loader2 className="animate-spin" />
                <span>Analizando ({analysisCurrent}/{analysisTotal})</span>
              </>
            ) : (
              <>Siguiente <ArrowRight size={18} /></>
            )}
          </button>
        ) : (
          <button onClick={handleSave} disabled={loading} className="flex-1 btn-primary flex items-center justify-center gap-2">
            {loading ? <Loader2 className="animate-spin" /> : <Save size={18} />}
            {isPurchase ? "Guardar Vehículo" : "Finalizar Tasación"}
          </button>
        )}
      </footer>

      {/* Modal de Advertencia de Duplicado al Guardar */}
      <DuplicateAppraisalModal
        isOpen={showDuplicateSaveModal}
        onClose={() => setShowDuplicateSaveModal(false)}
        onSaveDuplicate={handleSaveDuplicateExecute}
        onOverwriteExisting={handleOverwriteDuplicateExecute}
      />

      {/* Custom Validation Error Pop-Up Modal */}
      <ValidationErrorModal error={validationError} onClose={() => setValidationError(null)} />

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={showChangePasswordModal}
        error={changePasswordError}
        newPassword={changePasswordData.newPassword}
        confirmPassword={changePasswordData.confirmPassword}
        submitting={changingPassword}
        onChangeNewPassword={v => setChangePasswordData({ ...changePasswordData, newPassword: v })}
        onChangeConfirmPassword={v => setChangePasswordData({ ...changePasswordData, confirmPassword: v })}
        onClose={() => {
          setShowChangePasswordModal(false);
          setChangePasswordError(null);
          setChangePasswordData({ newPassword: '', confirmPassword: '' });
        }}
        onSubmit={handleChangePasswordSubmit}
      />

      <AnimatePresence>
        {/* Modal de Enlace Directo para Restablecimiento de Contraseña */}
        {resetLinkModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl border border-gray-100 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-black uppercase tracking-wider text-gray-900">Restablecer Contraseña</h3>
                    <p className="text-xs text-gray-500 font-medium">Tasación Inteligente VO - Grupo BAFER</p>
                  </div>
                </div>
                <button 
                  onClick={() => setResetLinkModal(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-gray-600 leading-relaxed">
                <p>
                  Se ha generado un enlace seguro de recuperación para tu cuenta.
                </p>
                <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-xl border border-gray-100">
                  Haz clic en el siguiente botón para abrir la pantalla de restablecimiento de contraseña de la aplicación:
                </p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row gap-3">
                <a
                  href={resetLinkModal}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setResetLinkModal(null)}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl text-center text-sm transition-colors shadow-md shadow-blue-200 flex items-center justify-center gap-2"
                >
                  <span>Abrir enlace de restablecimiento</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setResetLinkModal(null)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-5 rounded-xl text-center text-sm transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
