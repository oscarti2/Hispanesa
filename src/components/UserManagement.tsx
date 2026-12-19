import { PHOTO_LABELS } from '../constants/photos';
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { UserPlus, Shield, User as UserIcon, Loader2, Trash2, AlertCircle, CheckCircle2, KeyRound, Save, CheckSquare, Square, Search, ChevronLeft, ChevronRight, ChevronDown, RefreshCw, Database, Plus, X, Sparkles, ShieldCheck, Cpu, History, Sliders, Clock, FolderArchive, Activity, Eye, EyeOff, Bell } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User } from '../types';
import CatalogManager from './CatalogManager';
import LeadsHistoryTab from './LeadsHistoryTab';
import ErrorMonitoringTab from './ErrorMonitoringTab';
import AlertsConfigTab from './AlertsConfigTab';
import { getCatalogItems } from '../services/catalogService';
import { getWarrantyConfig, saveWarrantyConfig, WarrantyConfig, DEFAULT_WARRANTY_CONFIG } from '../services/warrantyService';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { 
  collection, 
  getDocs, 
  setDoc, 
  getDoc, 
  doc, 
  query, 
  orderBy, 
  deleteDoc, 
  updateDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut as secondarySignOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { 
  RolePermissions, 
  PERMISSION_METADATA, 
  DEFAULT_ROLE_PERMISSIONS, 
  CUSTOM_ROLES_METADATA_KEY,
  CUSTOM_ROLE_BASE_PROFILES,
  hasPermission,
  getRoleLabel,
  getCustomRolesMap,
  getAllRolesList,
  slugifyCustomRoleId,
  isBuiltInRole,
  type CustomRoleDefinition,
  type CustomRoleBaseProfile,
} from '../lib/permissions';

import PromptManagement from './PromptManagement';
import { BotonAyuda } from './ayuda/Ayuda';

const ImportModule = lazyWithRetry(() => import('./ImportModule'));
const StockPhotosManager = lazyWithRetry(() =>
  import('./StockPhotosManager').then(m => ({ default: m.StockPhotosManager }))
);

// Create a secondary app for admin user creation tasks
const existingSecondary = typeof getApps === 'function' ? getApps().find(a => a.name === 'Secondary') : undefined;
const secondaryApp = existingSecondary || initializeApp(firebaseConfig, 'Secondary');
const secondaryAuth = getAuth(secondaryApp);

interface UserManagementProps {
  currentUser?: User;
  rolePermissions?: Record<string, Partial<RolePermissions> | Record<string, boolean>> | null;
}

export default function UserManagement({ currentUser: propUser, rolePermissions: propPermissions }: UserManagementProps = {}) {
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [users, setUsers] = useState<User[]>([]);
  const [searchEmail, setSearchEmail] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string, name: string } | null>(null);
  const [newUser, setNewUser] = useState<{
    username: string;
    password: string;
    role: string;
    email: string;
    phone: string;
    delegacion: string;
  }>({ username: '', password: '', role: 'invitado', email: '', phone: '', delegacion: '' });
  const [createUserModalOpen, setCreateUserModalOpen] = useState(false);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [delegaciones, setDelegaciones] = useState<{ id: string; name: string }[]>([]);
  const [delegacionesLoading, setDelegacionesLoading] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [apiError, setApiError] = useState<{ projectId: string, actionType: 'create' | 'delete', errorMsg?: string } | null>(null);
  const [alertState, setAlertState] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const [customRoles, setCustomRoles] = useState<Record<string, CustomRoleDefinition>>(() =>
    getCustomRolesMap(propPermissions as any)
  );
  const [createRoleModalOpen, setCreateRoleModalOpen] = useState(false);
  const [newRoleDraft, setNewRoleDraft] = useState<{
    label: string;
    description: string;
    baseRole: CustomRoleBaseProfile;
  }>({ label: '', description: '', baseRole: 'vendedor' });

  const [permissionsState, setPermissionsState] = useState<Record<string, RolePermissions>>(() => {
    const merged: Record<string, RolePermissions> = { ...DEFAULT_ROLE_PERMISSIONS };
    if (propPermissions) {
      Object.keys(DEFAULT_ROLE_PERMISSIONS).forEach(r => {
        if ((propPermissions as any)[r]) {
          merged[r] = { ...DEFAULT_ROLE_PERMISSIONS[r], ...(propPermissions as any)[r] };
        }
      });
      const initialCustom = getCustomRolesMap(propPermissions as any);
      Object.values(initialCustom).forEach(cr => {
        const basePerms = DEFAULT_ROLE_PERMISSIONS[cr.baseRole] || DEFAULT_ROLE_PERMISSIONS.usuario;
        merged[cr.id] = { ...basePerms, ...((propPermissions as any)[cr.id] || {}) };
      });
    }
    return merged;
  });

  const permissionsPayloadForHelpers = {
    ...permissionsState,
    [CUSTOM_ROLES_METADATA_KEY]: customRoles,
  };
  const allAssignableRoles = getAllRolesList(permissionsPayloadForHelpers, { includeAdmin: true, includeUsuario: false });
  const allConfigurableRoles = getAllRolesList(permissionsPayloadForHelpers, { includeAdmin: false, includeUsuario: false });

  const effectiveRole = propUser?.role || (auth.currentUser ? (users.find(u => u.id === auth.currentUser?.uid || u.email === auth.currentUser?.email)?.role || 'admin') : 'admin');
  const isAdmin = effectiveRole === 'admin';
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [savePermissionsLoading, setSavePermissionsLoading] = useState(false);
  const [activePermissionsRole, setActivePermissionsRole] = useState<string>('invitado');

  const [maquetacionEnabled, setMaquetacionEnabled] = useState<boolean>(true);
  const [stockPackAiEnabled, setStockPackAiEnabled] = useState<boolean>(true);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [retomaRequired, setRetomaRequired] = useState<string[]>(PHOTO_LABELS);
  const [compraRequired, setCompraRequired] = useState<string[]>([]);
  const [globalSettingsLoading, setGlobalSettingsLoading] = useState(false);
  const [saveGlobalSettingsLoading, setSaveGlobalSettingsLoading] = useState(false);

  // Warranty Config State
  const [warrantyConfig, setWarrantyConfigState] = useState<WarrantyConfig>(DEFAULT_WARRANTY_CONFIG);
  const [saveWarrantyLoading, setSaveWarrantyLoading] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState('');

  // Walcu Config State
  const [walcuConfig, setWalcuConfig] = useState({
    email: '',
    enabled: true,
    webhookToken: '',
    fields: ['matricula', 'bastidor', 'marca', 'modelo', 'precio_tasacion', 'precio_venta', 'cliente_nombre', 'cliente_telefono', 'cliente_email', 'cliente_dni', 'km', 'combustible', 'fecha_matriculacion', 'acabado', 'tiene_iva', 'estado', 'tipo_coche', 'color', 'transmision', 'potencia_cv', 'cilindrada_cc', 'motor', 'puertas'] as string[]
  });
  const [walcuLoading, setWalcuLoading] = useState(false);

  // ALD Config State
  const [aldConfig, setAldConfig] = useState({
    url: '',
    schedules: [] as string[],
    enabled: true
  });
  const [newSchedule, setNewSchedule] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [aldLoading, setAldLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ success?: boolean; message?: string } | null>(null);

  // Renting Config State
  const [rentingConfig, setRentingConfig] = useState({
    auto_sync_enabled: false,
    sync_hour: 8,
    target_email: 'me',
    sender_email: ''
  });
  const [rentingConfigLoading, setRentingConfigLoading] = useState(false);

  const showCustomAlert = (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message: string
  ) => {
    setAlertState({
      isOpen: true,
      type,
      title,
      message
    });
  };

  const fetchPermissions = async () => {
    if (!isMountedRef.current) return;
    setPermissionsLoading(true);
    setGlobalSettingsLoading(true);
    try {
      const docRef = doc(db, 'settings', 'role_permissions');
      const docSnap = await getDoc(docRef);
      if (!isMountedRef.current) return;
      if (docSnap.exists()) {
        const data = docSnap.data();
        const loadedCustom = getCustomRolesMap(data);
        setCustomRoles(loadedCustom);
        const merged: Record<string, RolePermissions> = { ...DEFAULT_ROLE_PERMISSIONS };
        Object.keys(DEFAULT_ROLE_PERMISSIONS).forEach(role => {
          if (data[role]) {
            merged[role] = { ...DEFAULT_ROLE_PERMISSIONS[role], ...data[role] };
          }
        });
        Object.values(loadedCustom).forEach(cr => {
          const basePerms = DEFAULT_ROLE_PERMISSIONS[cr.baseRole] || DEFAULT_ROLE_PERMISSIONS.usuario;
          merged[cr.id] = { ...basePerms, ...(data[cr.id] || {}) };
        });
        setPermissionsState(merged);
      }

      // Fetch Walcu setting
      const walcuRef = doc(db, 'settings', 'walcu_integration');
      const walcuSnap = await getDoc(walcuRef);
      if (isMountedRef.current && walcuSnap.exists()) {
        const walcuData = walcuSnap.data();
        setWalcuConfig({
          email: walcuData.email || '',
          enabled: walcuData.enabled !== undefined ? walcuData.enabled : true,
          webhookToken: walcuData.webhookToken || '',
          fields: walcuData.fields || ['matricula', 'bastidor', 'marca', 'modelo', 'precio_tasacion', 'precio_venta', 'cliente_nombre', 'cliente_telefono', 'cliente_email', 'cliente_dni', 'km', 'combustible', 'fecha_matriculacion', 'acabado', 'tiene_iva', 'estado', 'tipo_coche', 'color', 'transmision', 'potencia_cv', 'cilindrada_cc', 'motor', 'puertas']
        });
      }

      // Fetch global settings (maquetacionEnabled, stockPackAiEnabled) from 'settings/ai_prompts'
      const promptsRef = doc(db, 'settings', 'ai_prompts');
      const promptsSnap = await getDoc(promptsRef);
      if (!isMountedRef.current) return;
      if (promptsSnap.exists()) {
        const promptsData = promptsSnap.data();
        if (promptsData.maquetacionEnabled !== undefined) {
          setMaquetacionEnabled(promptsData.maquetacionEnabled);
        }
        if (promptsData.stockPackAiEnabled !== undefined) {
          setStockPackAiEnabled(promptsData.stockPackAiEnabled);
        }
      }
      
      const reqRef = doc(db, 'settings', 'photo_requirements');
      const reqSnap = await getDoc(reqRef);
      if (reqSnap.exists()) {
        const reqData = reqSnap.data();
        if (reqData.retoma) setRetomaRequired(reqData.retoma);
        if (reqData.compra) setCompraRequired(reqData.compra);
      }

      // Fetch Warranty Config
      const wConf = await getWarrantyConfig();
      if (isMountedRef.current) {
        setWarrantyConfigState(wConf);
      }

    } catch (err) {
      if (isMountedRef.current) {
        console.error("Error fetching role permissions/settings:", err);
      }
    } finally {
      if (isMountedRef.current) {
        setPermissionsLoading(false);
        setGlobalSettingsLoading(false);
      }
    }
  };

  const handleSaveWalcuSettings = async () => {
    setWalcuLoading(true);
    try {
      const docRef = doc(db, 'settings', 'walcu_integration');
      let token = walcuConfig.webhookToken;
      if (!token) {
        token = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
      }
      await setDoc(docRef, {
        ...walcuConfig,
        webhookToken: token
      });
      setWalcuConfig(prev => ({ ...prev, webhookToken: token }));
      showCustomAlert("success", "Integración guardada", "La configuración de Walcu se ha guardado correctamente.");
    } catch (err: any) {
      console.error("Error saving walcu integration:", err);
      showCustomAlert("error", "Error al guardar", err.message || "No se pudo guardar la configuración.");
    } finally {
      setWalcuLoading(false);
    }
  };

  const handleSaveGlobalSettings = async () => {
    setSaveGlobalSettingsLoading(true);
    try {
      const docRef = doc(db, 'settings', 'ai_prompts');
      const docSnap = await getDoc(docRef);
      const currentData = docSnap.exists() ? docSnap.data() : {};
      
      await setDoc(docRef, {
        ...currentData,
        maquetacionEnabled: maquetacionEnabled,
        stockPackAiEnabled: stockPackAiEnabled,
      });

      const reqRef = doc(db, 'settings', 'photo_requirements');
      await setDoc(reqRef, {
        retoma: retomaRequired,
        compra: compraRequired
      }, { merge: true });
      
      showCustomAlert("success", "Ajustes globales guardados", "Los ajustes globales y las fotos obligatorias para Retoma y Compra se han guardado correctamente.");
    } catch (err: any) {
      console.error("Error saving global settings:", err);
      showCustomAlert("error", "Error al guardar", err.message || "No se pudieron guardar los ajustes.");
    } finally {
      setSaveGlobalSettingsLoading(false);
    }
  };

  const handleSaveWarrantyConfig = async () => {
    setSaveWarrantyLoading(true);
    try {
      await saveWarrantyConfig(warrantyConfig);
      showCustomAlert("success", "Reglas de Garantía Guardadas", "La configuración de marcas y meses de garantía calculada se ha guardado correctamente.");
    } catch (err: any) {
      console.error("Error saving warranty config:", err);
      showCustomAlert("error", "Error al guardar", err.message || "No se pudo guardar la configuración de garantía.");
    } finally {
      setSaveWarrantyLoading(false);
    }
  };

  const handleAddWarrantyBrand = () => {
    const trimmed = newBrandInput.trim().toLowerCase();
    if (!trimmed) return;
    if (warrantyConfig.specialBrands.map(b => b.toLowerCase()).includes(trimmed)) {
      setNewBrandInput('');
      return;
    }
    setWarrantyConfigState(prev => ({
      ...prev,
      specialBrands: [...prev.specialBrands, trimmed]
    }));
    setNewBrandInput('');
  };

  const handleRemoveWarrantyBrand = (brandToRemove: string) => {
    setWarrantyConfigState(prev => ({
      ...prev,
      specialBrands: prev.specialBrands.filter(b => b.toLowerCase() !== brandToRemove.toLowerCase())
    }));
  };

  const getApiUrl = (path: string) => {
    if (typeof window !== 'undefined' && window.location && window.location.origin) {
      return path;
    }
    return `http://localhost:3000${path}`;
  };

  const fetchAldConfig = async () => {
    if (!isMountedRef.current) return;
    console.log("[UserManagement] fetchAldConfig started");
    setAldLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!isMountedRef.current || !idToken) return;
      console.log("[UserManagement] fetchAldConfig idToken: present");
      const res = await fetch(getApiUrl('/api/ald/settings'), {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      if (!isMountedRef.current) return;
      console.log("[UserManagement] fetchAldConfig response ok:", res.ok);
      if (res.ok) {
        const data = await res.json();
        if (!isMountedRef.current) return;
        setAldConfig({
          url: data.url || '',
          schedules: data.schedules || [],
          enabled: data.enabled ?? true
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        console.error("Error fetching ALD config:", err);
      }
    } finally {
      if (isMountedRef.current) {
        console.log("[UserManagement] fetchAldConfig finished");
        try {
          setAldLoading(false);
        } catch (e) {
          // Safe catch for node test runner unmounts
        }
      }
    }
  };

  const fetchRentingConfig = async () => {
    if (!isMountedRef.current) return;
    setRentingConfigLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!isMountedRef.current) return;
      const res = await fetch(getApiUrl('/api/renting/settings'), {
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (!isMountedRef.current) return;
        setRentingConfig({
          auto_sync_enabled: data.auto_sync_enabled ?? false,
          sync_hour: data.sync_hour ?? 8,
          target_email: data.target_email || 'me',
          sender_email: data.sender_email || ''
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        console.error("Error fetching Renting config:", err);
      }
    } finally {
      if (isMountedRef.current) {
        setRentingConfigLoading(false);
      }
    }
  };

  const saveRentingConfig = async () => {
    setRentingConfigLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch(getApiUrl('/api/renting/settings'), {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify(rentingConfig)
      });
      if (res.ok) {
        showCustomAlert('success', 'Configuración de Renting', 'La configuración se ha guardado correctamente.');
      } else {
        const errData = await res.json().catch(() => ({}));
        showCustomAlert('error', 'Error al guardar', errData.error || 'Error desconocido.');
      }
    } catch (err: any) {
      showCustomAlert('error', 'Error al guardar', err.message || 'Error de red.');
    } finally {
      setRentingConfigLoading(false);
    }
  };

  const triggerManualRentingSync = async () => {
    try {
      showCustomAlert('info', 'Sincronizando Renting...', 'Iniciando sincronización con Gmail en segundo plano...');
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch(getApiUrl('/api/renting/sync'), {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({}) // Intentionally empty to use backend token
      });
      const data = await res.json().catch(() => ({ success: false, message: 'Error desconocido.' }));
      
      if (res.ok && data.success) {
        showCustomAlert('success', 'Sincronización Exitosa', `Se han importado ${data.total || 0} vehículos de Renting desde Gmail.`);
      } else {
        showCustomAlert('error', 'Error en sincronización', data.message || data.error || 'Error desconocido.');
      }
    } catch (err: any) {
      showCustomAlert('error', 'Error en sincronización', err.message || 'Error de red.');
    }
  };

  const saveAldConfig = async () => {
    setAldLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch(getApiUrl('/api/ald/settings'), {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(aldConfig)
      });
      if (res.ok) {
        showCustomAlert('success', 'Configuración de Stock', 'La configuración de sincronización de Stock se ha guardado correctamente.');
      } else {
        const errorData = await res.json().catch(() => ({}));
        const errorMessage = errorData.error || 'Error al guardar en el servidor';
        const errorDetails = errorData.details ? `: ${errorData.details}` : '';
        throw new Error(`${errorMessage}${errorDetails}`);
      }
    } catch (err: any) {
      console.error("Error saving ALD config:", err);
      showCustomAlert('error', 'Error al guardar', err.message);
    } finally {
      setAldLoading(false);
    }
  };

  const triggerManualSync = async () => {
    setIsSyncing(true);
    setSyncStatus(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ald/sync', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      let data: any = {};
      const resText = await res.text();
      try {
        data = JSON.parse(resText);
      } catch (parseErr) {
        data = { error: resText || 'Error en la respuesta del servidor' };
      }
      if (res.ok && data.success !== false) {
        setSyncStatus({ success: true, message: `Sincronización completada: ${data.processed ?? 0} vehículos procesados` });
        showCustomAlert('success', 'Sincronización de Stock', `Se han procesado ${data.processed ?? 0} vehículos del feed.`);
      } else {
        const errMsg = data.error || data.message || 'Error en la sincronización';
        setSyncStatus({ success: false, message: errMsg });
        showCustomAlert('error', 'Error de Sincronización', errMsg);
      }
    } catch (err: any) {
      console.error("Error triggering manual sync:", err);
      setSyncStatus({ success: false, message: 'Error de red' });
      showCustomAlert('error', 'Error de Red', err?.message || 'No se pudo conectar con el servidor para la sincronización.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteAllAld = async () => {
    console.log("[UserManagement] handleDeleteAllAld clicked - NO CONFIRM");
    
    console.log("[UserManagement] handleDeleteAllAld proceeding");
    setAldLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      console.log("[UserManagement] idToken:", idToken ? "present" : "missing");
      const res = await fetch('/api/ald/all', {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${idToken}` }
      });
      const data = await res.json();
      console.log("[UserManagement] response:", data);
      if (res.ok) {
        showCustomAlert('success', 'Limpieza de Stock', `Se han eliminado ${data.deletedCount} vehículos de Stock correctamente.`);
      } else {
        throw new Error(data.error || 'Error al eliminar');
      }
    } catch (err: any) {
      console.error("Error deleting all ALD:", err);
      showCustomAlert('error', 'Error', err.message);
    } finally {
      setAldLoading(false);
    }
  };

  useEffect(() => {
    fetchAldConfig();
    fetchRentingConfig();
  }, []);

  const fetchDelegaciones = async () => {
    if (!isMountedRef.current) return;
    setDelegacionesLoading(true);
    try {
      const items = await getCatalogItems('delegaciones');
      if (!isMountedRef.current) return;
      setDelegaciones(items);
    } catch (err) {
      if (isMountedRef.current) {
        console.error("Error fetching delegaciones:", err);
      }
    } finally {
      if (isMountedRef.current) {
        setDelegacionesLoading(false);
      }
    }
  };

  const handleDelegacionChange = async (userId: string, newDelegacion: string) => {
    try {
      await updateDoc(doc(db, 'users', userId), { delegacion: newDelegacion });
      await fetchUsers();
    } catch (err: any) {
      console.error("Error updating delegacion:", err);
      showCustomAlert("error", "Error de permisos", "No tienes permisos suficientes para cambiar la delegación de este usuario.");
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
      } catch (logErr) {
        // Suppress thrown exception from handleFirestoreError to prevent unhandled rejection
      }
    }
  };

  const handleToggleLogistico = async (userId: string, currentVal: boolean) => {
    try {
      await updateDoc(doc(db, 'users', userId), { responsable_logistico: !currentVal });
      await fetchUsers();
      showCustomAlert('success', 'Acceso actualizado', 'Se ha guardado el acceso de responsable logístico.');
    } catch (err: any) {
      console.error('Error actualizando el responsable logístico:', err);
      showCustomAlert('error', 'Error de permisos', 'No se ha podido cambiar el responsable logístico.');
    }
  };

  const handleToggleFinanciero = async (userId: string, currentVal: boolean) => {
    try {
      await updateDoc(doc(db, 'users', userId), { ver_datos_financieros: !currentVal });
      await fetchUsers();
      showCustomAlert('success', 'Acceso actualizado', 'Se ha guardado el acceso a datos financieros.');
    } catch (err: any) {
      console.error('Error actualizando el acceso a datos financieros:', err);
      showCustomAlert('error', 'Error de permisos', 'No se ha podido cambiar el acceso a datos financieros.');
    }
  };

  const handleToggleReminders = async (userId: string, currentVal: boolean) => {
    try {
      await updateDoc(doc(db, 'users', userId), { receive_reminders: !currentVal });
      await fetchUsers();
      showCustomAlert("success", "Recordatorios actualizados", "La preferencia de recordatorios se ha guardado correctamente.");
    } catch (err: any) {
      console.error("Error updating reminders setting:", err);
      showCustomAlert("error", "Error de permisos", "No tienes permisos suficientes para cambiar la configuración de recordatorios de este usuario.");
    }
  };

  const fetchUsers = async () => {
    if (!isMountedRef.current) return;
    try {
      const q = query(collection(db, 'users'), orderBy('username'));
      const snapshot = await getDocs(q);
      if (!isMountedRef.current) return;
      setUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as User)).sort((a,b) => (a.role || '').localeCompare(b.role || '') || (a.username || '').localeCompare(b.username || '', undefined, { numeric: true })));
    } catch (err) {
      if (isMountedRef.current) {
        console.error("Error fetching users:", err);
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchPermissions();
    fetchDelegaciones();
  }, []);

  const persistPermissionsAndCustomRoles = async (
    nextPermissions: Record<string, RolePermissions>,
    nextCustomRoles: Record<string, CustomRoleDefinition>,
    successTitle = "Permisos guardados",
    successMsg = "Los permisos de los roles han sido guardados correctamente en la base de datos."
  ) => {
    setSavePermissionsLoading(true);
    try {
      const docRef = doc(db, 'settings', 'role_permissions');
      await setDoc(docRef, {
        ...nextPermissions,
        [CUSTOM_ROLES_METADATA_KEY]: nextCustomRoles,
      });
      showCustomAlert("success", successTitle, successMsg);
      return true;
    } catch (err: any) {
      console.error("Error saving role permissions:", err);
      showCustomAlert("error", "Error al guardar", err.message || "No se pudieron guardar los permisos.");
      return false;
    } finally {
      setSavePermissionsLoading(false);
    }
  };

  const handleSavePermissions = async () => {
    await persistPermissionsAndCustomRoles(permissionsState, customRoles);
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newRoleDraft.label.trim();
    if (!label) {
      showCustomAlert("warning", "Nombre obligatorio", "Introduce un nombre para el nuevo rol.");
      return;
    }
    const roleId = slugifyCustomRoleId(label);
    if (!roleId || isBuiltInRole(roleId)) {
      showCustomAlert("warning", "Nombre no válido", "Usa letras o números para el nombre del rol.");
      return;
    }
    if (customRoles[roleId]) {
      showCustomAlert("warning", "Rol duplicado", `Ya existe un rol personalizado con el identificador «${label}».`);
      return;
    }

    const baseRole = newRoleDraft.baseRole;
    const newDef: CustomRoleDefinition = {
      id: roleId,
      label,
      description: newRoleDraft.description.trim(),
      baseRole,
      createdAt: new Date().toISOString(),
    };
    const nextCustomRoles: Record<string, CustomRoleDefinition> = {
      ...customRoles,
      [roleId]: newDef,
    };
    const nextPermissions: Record<string, RolePermissions> = {
      ...permissionsState,
      [roleId]: { ...(permissionsState[baseRole] || DEFAULT_ROLE_PERMISSIONS[baseRole] || DEFAULT_ROLE_PERMISSIONS.usuario) },
    };

    const ok = await persistPermissionsAndCustomRoles(
      nextPermissions,
      nextCustomRoles,
      "Rol creado",
      `Se ha creado el rol «${label}». Ya puedes ajustar sus permisos y asignarlo a cualquier usuario.`
    );
    if (ok) {
      setCustomRoles(nextCustomRoles);
      setPermissionsState(nextPermissions);
      setActivePermissionsRole(roleId);
      setNewRoleDraft({ label: '', description: '', baseRole: 'vendedor' });
      setCreateRoleModalOpen(false);
    }
  };

  const handleDeleteCustomRole = async (roleId: string) => {
    const def = customRoles[roleId];
    if (!def) return;
    const assignedUsers = users.filter((u) => u.role === roleId);
    if (assignedUsers.length > 0) {
      showCustomAlert(
        "warning",
        "Rol en uso",
        `Hay ${assignedUsers.length} usuario(s) con el rol «${def.label}». Cámbiales el rol primero antes de eliminarlo.`
      );
      return;
    }

    const nextCustomRoles = { ...customRoles };
    delete nextCustomRoles[roleId];
    const nextPermissions = { ...permissionsState };
    delete nextPermissions[roleId];

    const ok = await persistPermissionsAndCustomRoles(
      nextPermissions,
      nextCustomRoles,
      "Rol eliminado",
      `Se ha eliminado el rol personalizado «${def.label}».`
    );
    if (ok) {
      setCustomRoles(nextCustomRoles);
      setPermissionsState(nextPermissions);
      if (activePermissionsRole === roleId) {
        setActivePermissionsRole('vendedor');
      }
    }
  };

  const handlePermissionToggle = (role: string, permissionKey: keyof RolePermissions) => {
    setPermissionsState(prev => {
      const updatedRolePermissions = {
        ...prev[role],
        [permissionKey]: !prev[role]?.[permissionKey]
      };
      return {
        ...prev,
        [role]: updatedRolePermissions
      };
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    if (newUser.password.length < 6) {
      showCustomAlert("warning", "Contraseña demasiado corta", "La contraseña debe tener al menos 6 caracteres.");
      setLoading(false);
      return;
    }

    try {
      // 1. Resolve Auth account using secondary instance
      const email = newUser.email || `${newUser.username}@bafer.local`;
      let uid = '';

      try {
        const { user } = await createUserWithEmailAndPassword(secondaryAuth, email, newUser.password);
        uid = user.uid;
      } catch (authErr: any) {
        if (authErr.code === 'auth/email-already-in-use') {
          const userExistsInFirestore = users.some(u => u.email === email || (u.username === newUser.username && !u.email));
          
          if (!userExistsInFirestore) {
            try {
              const idToken = await auth.currentUser?.getIdToken();
              const cleanResp = await fetch(`/api/users/by-email/${encodeURIComponent(email)}`, {
                method: 'DELETE',
                headers: idToken ? { 'Authorization': `Bearer ${idToken}` } : {}
              });
              const cleanData = await cleanResp.json().catch(() => ({}));
              if (cleanResp.ok) {
                const { user } = await createUserWithEmailAndPassword(secondaryAuth, email, newUser.password);
                uid = user.uid;
              } else {
                if (cleanData.error === "api_disabled") {
                  setApiError({ 
                    projectId: cleanData.projectId || "hispanesa", 
                    actionType: 'create',
                    errorMsg: "El email ya está registrado en Firebase, pero no figura en tu base de datos de usuarios. No pudimos realizar la limpieza automática porque la API de Google de administración de identidades no está activada."
                  });
                  setLoading(false);
                  return;
                }
                throw new Error(cleanData.error || "No se pudo eliminar el registro huérfano anterior.");
              }
            } catch (cleanErr) {
              console.error("Error limpiando por API:", cleanErr);
              try {
                const { user } = await signInWithEmailAndPassword(secondaryAuth, email, newUser.password);
                uid = user.uid;
              } catch (syncErr) {
                throw new Error(`El email "${email}" ya está registrado en Firebase Authentication con otra contraseña diferente. Para usar este correo, inicia sesión con la contraseña actual, elimínalo manualmente desde tu consola de Firebase Auth, o ingresa un correo o usuario alternativo.`);
              }
            }
          } else {
            try {
              const { user } = await signInWithEmailAndPassword(secondaryAuth, email, newUser.password);
              uid = user.uid;
            } catch (syncErr) {
              throw new Error("El email ya está en uso con una contraseña diferente. No se puede sincronizar automáticamente.");
            }
          }
        } else {
          throw authErr;
        }
      }
      
      const customDef = customRoles[newUser.role];
      const userDocPayload: Record<string, any> = {
        username: newUser.username,
        role: newUser.role,
        email: newUser.email,
        phone: newUser.phone,
        delegacion: newUser.delegacion,
        is_invited: false,
        updated_at: serverTimestamp()
      };
      if (customDef) {
        userDocPayload.base_role = customDef.baseRole;
      }

      // 2. Create or Update Firestore document
      await setDoc(doc(db, 'users', uid), userDocPayload, { merge: true });

      // 3. Log out secondary instance immediately
      await secondarySignOut(secondaryAuth);

      const createdName = newUser.username;
      setNewUser({ username: '', password: '', role: 'invitado', email: '', phone: '', delegacion: '' });
      setShowNewUserPassword(false);
      setCreateUserModalOpen(false);
      await fetchUsers();
      showCustomAlert("success", "Usuario creado", `El usuario «${createdName}» se ha creado correctamente.`);
    } catch (err: any) {
      console.error("Error al crear/sincronizar usuario:", err);
      showCustomAlert("error", "Error al guardar usuario", err.message || "Fallo en la comunicación con el servidor");
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: User['role']) => {
    try {
      const customDef = customRoles[String(newRole)];
      const updatePayload: Record<string, any> = {
        role: newRole,
        base_role: customDef ? customDef.baseRole : null,
      };
      await updateDoc(doc(db, 'users', userId), updatePayload);
      await fetchUsers();
    } catch (err) {
      console.error("Error updating role:", err);
      handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
    }
  };

  const handleUsernameUpdate = async (userId: string) => {
    if (!editUsername.trim()) return;
    try {
      await updateDoc(doc(db, 'users', userId), { username: editUsername });
      setEditingUserId(null);
      await fetchUsers();
    } catch (err) {
      console.error("Error updating username:", err);
      handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
    }
  };

  const handleAdminChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordUser || newAdminPassword.length < 6) {
      setAlertState({ isOpen: true, type: 'warning', title: 'Contraseña inválida', message: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    setUpdatingPassword(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch(`/api/users/${passwordUser.id}/password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({ password: newAdminPassword })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Error al actualizar contraseña');
      
      setAlertState({ isOpen: true, type: 'success', title: 'Contraseña actualizada', message: `Se ha actualizado la contraseña de ${passwordUser.username}.` });
      setPasswordModalOpen(false);
      setPasswordUser(null);
      setNewAdminPassword('');
    } catch (err: any) {
      console.error(err);
      setAlertState({ isOpen: true, type: 'error', title: 'Error', message: err.message || 'No se pudo actualizar la contraseña.' });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleDeleteUser = async (id: string) => {
    setLoading(true);
    try {
      // 1. Delete user credentials from Firebase Authentication using backend API
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch(`/api/users/${id}`, {
        method: 'DELETE',
        headers: idToken ? { 'Authorization': `Bearer ${idToken}` } : {}
      });
      const errData = await response.json().catch(() => ({}));
      
      if (!response.ok) {
        if (errData.error === "api_disabled") {
          setApiError({ 
            projectId: errData.projectId || "hispanesa", 
            actionType: 'delete',
            errorMsg: errData.message || "La API de administración de identidades está desactivada en tu proyecto de Google Cloud."
          });
          setLoading(false);
          return;
        }
        throw new Error(errData.error || errData.message || "Fallo al eliminar el usuario de Firebase Authentication.");
      }

      // 2. Delete the profile document in Firestore (only if Auth deletion succeeded)
      await deleteDoc(doc(db, 'users', id));
      await fetchUsers();
      setConfirmDelete(null);
      setApiError(null);
    } catch (err: any) {
      console.error("Error deleting user:", err);
      showCustomAlert(
        "error",
        "Error al eliminar usuario",
        `No se pudo eliminar el usuario en Firebase Authentication: ${err.message}. La base de datos (Firestore) no ha sido modificada.`
      );
    } finally {
      setLoading(false);
    }
  };

  const [searchInvitedEmail, setSearchInvitedEmail] = useState('');
  const [currentInvitedPage, setCurrentInvitedPage] = useState(1);

  // Registered users (created via Gestión de Accesos or internal accounts)
  const registeredUsers = users.filter(u => !u.is_invited);
  const filteredUsers = registeredUsers.filter(u => {
    if (!searchEmail.trim()) return true;
    const term = searchEmail.toLowerCase();
    return (u.email || '').toLowerCase().includes(term) || (u.username || '').toLowerCase().includes(term);
  });
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / itemsPerPage));
  const displayedUsers = filteredUsers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Invited users (created via Invitar Usuarios)
  const invitedUsers = users.filter(u => !!u.is_invited);
  const filteredInvitedUsers = invitedUsers.filter(u => {
    if (!searchInvitedEmail.trim()) return true;
    const term = searchInvitedEmail.toLowerCase();
    return (u.email || '').toLowerCase().includes(term) || (u.username || '').toLowerCase().includes(term);
  });
  const totalInvitedPages = Math.max(1, Math.ceil(filteredInvitedUsers.length / itemsPerPage));
  const displayedInvitedUsers = filteredInvitedUsers.slice((currentInvitedPage - 1) * itemsPerPage, currentInvitedPage * itemsPerPage);

  type ConfigTabId =
    | 'users'
    | 'alerts'
    | 'integraciones'
    | 'leads_history'
    | 'ajustes_globales'
    | 'catalogos'
    | 'import'
    | 'prompts'
    | 'stock_photos'
    | 'error_monitoring';

  const [activeTab, setActiveTab] = useState<ConfigTabId>('users');

  const configNavGroups: Array<{
    groupTitle: string;
    items: Array<{
      id: ConfigTabId;
      label: string;
      description: string;
      icon: React.ReactNode;
      adminOnly?: boolean;
    }>;
  }> = [
    {
      groupTitle: 'Acceso y Seguridad',
      items: [
        {
          id: 'users',
          label: 'Usuarios & Permisos',
          description: 'Cuentas, invitados y permisos por rol',
          icon: <UserPlus size={16} />,
        },
      ],
    },
    {
      groupTitle: 'Plataforma y Reglas',
      items: [
        {
          id: 'ajustes_globales',
          label: 'Ajustes Globales',
          description: 'Módulos IA, fotos obligatorias y garantías',
          icon: <Sliders size={16} />,
          adminOnly: true,
        },
        {
          id: 'alerts',
          label: 'Alertas',
          description: 'Reglas de aviso por km, desviación IA y umbrales',
          icon: <Bell size={16} />,
          adminOnly: true,
        },
        {
          id: 'catalogos',
          label: 'Catálogos',
          description: 'Marcas, concesionarios y desplegables',
          icon: <Database size={16} />,
          adminOnly: true,
        },
        {
          id: 'stock_photos',
          label: 'Fotos de Stock',
          description: 'Banco de fotos, generador IA y métricas',
          icon: <FolderArchive size={16} />,
          adminOnly: true,
        },
        {
          id: 'prompts',
          label: 'Prompts',
          description: 'Argumentos de marca, emails e IA',
          icon: <Sparkles size={16} />,
          adminOnly: true,
        },
      ],
    },
    {
      groupTitle: 'Conectividad y Datos',
      items: [
        {
          id: 'integraciones',
          label: 'Integraciones',
          description: 'Walcu CRM, Stock ALD y Renting',
          icon: <Cpu size={16} />,
          adminOnly: true,
        },
        {
          id: 'leads_history',
          label: 'Histórico de Leads',
          description: 'Seguimiento y envíos al CRM',
          icon: <History size={16} />,
          adminOnly: true,
        },
        {
          id: 'import',
          label: 'Importar Datos',
          description: 'Cargas masivas desde CSV o Excel',
          icon: <RefreshCw size={16} />,
          adminOnly: true,
        },
      ],
    },
    {
      groupTitle: 'Supervisión',
      items: [
        {
          id: 'error_monitoring',
          label: 'Logs & Alertas',
          description: 'Monitorización y errores del sistema',
          icon: <Activity size={16} />,
          adminOnly: true,
        },
      ],
    },
  ];

  const visibleNavGroups = configNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || isAdmin),
    }))
    .filter((group) => group.items.length > 0);

  const activeNavGroup =
    visibleNavGroups.find((g) => g.items.some((i) => i.id === activeTab)) || visibleNavGroups[0];
  const activeNavItem =
    activeNavGroup?.items.find((i) => i.id === activeTab) || visibleNavGroups[0]?.items[0];

  const handleSelectConfigTab = (tabId: ConfigTabId) => {
    setActiveTab(tabId);
    setMobileNavOpen(false);
  };

  return (
    <div className="space-y-6" data-testid="config-shell">
      {/* Cabecera compacta móvil y tablet */}
      <div className="lg:hidden bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5 sm:p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-toyota-red flex items-center justify-center shrink-0">
            {activeNavItem?.icon}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-toyota-red truncate">
              {activeNavGroup?.groupTitle}
            </p>
            <p className="text-xs font-semibold text-gray-600 truncate">
              {activeNavItem?.description}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          aria-expanded={mobileNavOpen}
          aria-controls="config-navigation-menu"
          className="px-3 py-2 text-xs font-black uppercase tracking-wider bg-gray-900 hover:bg-gray-800 text-white rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <span>Secciones</span>
          <ChevronDown
            size={14}
            className={`transition-transform duration-200 ${mobileNavOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {/* Layout principal: Sidebar lateral en ordenador + panel colapsable agrupado en móvil/tablet */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <aside
          id="config-navigation-menu"
          className={`${mobileNavOpen ? 'block' : 'hidden'} lg:block w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20`}
        >
          <nav
            aria-label="Secciones de configuración"
            className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 sm:p-4 space-y-5"
          >
            {visibleNavGroups.map((group) => (
              <div key={group.groupTitle} className="space-y-1.5">
                <p className="px-2.5 text-[10px] font-black uppercase tracking-widest text-gray-400">
                  {group.groupTitle}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-1 gap-1.5">
                  {group.items.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectConfigTab(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-start gap-2.5 border ${
                          isActive
                            ? 'bg-red-50/80 border-red-200 text-toyota-red shadow-xs'
                            : 'bg-transparent border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                      >
                        <span
                          className={`mt-0.5 shrink-0 ${
                            isActive ? 'text-toyota-red' : 'text-gray-400'
                          }`}
                        >
                          {item.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-extrabold leading-tight truncate">
                            {item.label}
                          </span>
                          <span className="block text-[10px] font-medium text-gray-400 mt-0.5 leading-snug line-clamp-1">
                            {item.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <main className="flex-1 min-w-0 w-full space-y-6">
      {activeTab === 'users' && (
        <div className="space-y-8">
          {isAdmin && (
            <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-toyota-red">
                <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center shrink-0">
                  <UserPlus size={22} />
                </div>
                <div>
                  <h2 className="font-bold text-gray-900 leading-tight flex items-center gap-1.5">Gestión de Accesos <BotonAyuda pantalla="configuracion" /></h2>
                  <p className="text-[11px] font-medium text-gray-500 mt-0.5">
                    Da de alta cuentas internas, asigna roles (incluidos roles personalizados) y controla delegaciones.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="open-create-user-modal"
                onClick={() => {
                  setShowNewUserPassword(false);
                  setCreateUserModalOpen(true);
                }}
                className="btn-primary flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold shrink-0 cursor-pointer"
              >
                <UserPlus size={17} />
                Crear Nuevo Usuario
              </button>
            </section>
          )}

          <section className="card">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
              <div className="flex items-center gap-2 text-toyota-red">
                <Shield size={20} />
                <h2 className="font-bold uppercase tracking-wider text-base md:text-lg">Usuarios Registrados</h2>
              </div>
              <div className="flex items-center gap-3 w-full md:w-auto">
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Buscar por correo electrónico..."
                    value={searchEmail}
                    onChange={e => {
                      setSearchEmail(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red transition-all bg-white text-gray-800"
                  />
                </div>
              </div>
            </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-gray-400 uppercase bg-gray-50">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Contacto</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Delegación</th>
                <th className="px-4 py-3 text-center">Recordatorios</th>
                <th className="px-4 py-3 text-center">Datos financieros</th>
                <th className="px-4 py-3 text-center" title="Asigna transportista y día, reabre órdenes y gestiona transportistas">Resp. logística</th>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {displayedUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-400 italic">
                    No se encontraron usuarios con ese correo electrónico.
                  </td>
                </tr>
              ) : (
                displayedUsers.map((u, index) => (
                  <tr key={`user-row-${u.id}-${index}`} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <UserIcon size={14} className="text-gray-400" />
                        {editingUserId === u.id ? (
                          <div className="flex items-center gap-2">
                            <input 
                              value={editUsername}
                              onChange={e => setEditUsername(e.target.value)}
                              className="text-xs border rounded px-2 py-1 outline-none focus:border-toyota-red"
                              autoFocus
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleUsernameUpdate(u.id);
                                if (e.key === 'Escape') setEditingUserId(null);
                              }}
                            />
                            <button 
                              onClick={() => handleUsernameUpdate(u.id)}
                              className="text-emerald-600 hover:text-emerald-700"
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          </div>
                        ) : (
                          <div 
                            className="flex items-center gap-2 group cursor-pointer"
                            onClick={() => {
                              setEditingUserId(u.id);
                              setEditUsername(u.username);
                            }}
                          >
                            <span>{u.username}</span>
                            <span className="text-[8px] text-toyota-red opacity-0 group-hover:opacity-100 transition-opacity font-bold uppercase">(Editar)</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="text-xs text-gray-600">{u.email || '-'}</span>
                        <span className="text-[10px] text-gray-400 tracking-tighter">{u.phone || '-'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select 
                        value={u.role} 
                        onChange={(e) => handleRoleChange(u.id, e.target.value as any)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase border-none focus:ring-2 focus:ring-toyota-red/20 outline-none cursor-pointer appearance-none transition-all ${
                          u.role === 'admin' ? 'bg-purple-100 text-purple-700' :
                          u.role === 'tasador-creador' ? 'bg-indigo-100 text-indigo-700' :
                          u.role === 'tasador' ? 'bg-blue-100 text-blue-700' :
                          u.role === 'empleado' ? 'bg-orange-100 text-orange-700' :
                          u.role === 'financiero' ? 'bg-teal-100 text-teal-700' :
                          u.role === 'mantenimiento' ? 'bg-amber-100 text-amber-700' :
                          u.role === 'invitado' ? 'bg-green-100 text-green-700' :
                          customRoles[u.role] ? 'bg-rose-100 text-rose-700' :
                          'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {allAssignableRoles.map((r) => (
                          <option key={`user-role-opt-${r.id}`} value={r.id}>
                            {r.id === 'invitado' ? 'Cliente' : r.label}{r.isCustom ? ' ★' : ''}
                          </option>
                        ))}
                        {!allAssignableRoles.some((r) => r.id === u.role) && (
                          <option value={u.role}>{getRoleLabel(u.role, permissionsPayloadForHelpers)}</option>
                        )}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select 
                        value={u.delegacion || ''} 
                        onChange={(e) => handleDelegacionChange(u.id, e.target.value)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold uppercase border border-gray-200 focus:ring-2 focus:ring-toyota-red/20 outline-none cursor-pointer appearance-none transition-all bg-white text-gray-700"
                      >
                        <option value="">Ninguna</option>
                        {delegaciones.map(d => (
                          <option key={d.id} value={d.name}>{d.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleReminders(u.id, !!u.receive_reminders)}
                        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          u.receive_reminders ? 'bg-toyota-red' : 'bg-gray-200'
                        }`}
                        title={u.receive_reminders ? "Desactivar recordatorios" : "Activar recordatorios (>24h)"}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            u.receive_reminders ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'admin' ? (
                        <span className="text-[10px] font-bold text-gray-400">Siempre</span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Ver datos financieros: ${u.username}`}
                          title="Ver datos financieros (compra, costes, IVA y margen)"
                          checked={!!u.ver_datos_financieros}
                          onChange={() => handleToggleFinanciero(u.id, !!u.ver_datos_financieros)}
                          className="w-4 h-4 cursor-pointer accent-toyota-red"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'admin' ? (
                        <span className="text-[10px] font-bold text-gray-400">Siempre</span>
                      ) : u.role === 'invitado' ? (
                        <span className="text-[10px] font-bold text-gray-300">—</span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Responsable logístico: ${u.username}`}
                          title="Responsable logístico: asigna transportista y día, reabre órdenes y gestiona transportistas"
                          checked={!!u.responsable_logistico}
                          onChange={() => handleToggleLogistico(u.id, !!u.responsable_logistico)}
                          className="w-4 h-4 cursor-pointer accent-toyota-red"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-400 font-mono">{u.id}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPasswordUser(u);
                            setPasswordModalOpen(true);
                          }}
                          className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                          title="Cambiar contraseña"
                        >
                          <KeyRound size={16} />
                        </button>
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({ id: u.id, name: u.username });
                          }}
                          className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors"
                          title="Eliminar usuario"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación Usuarios Registrados */}
        {filteredUsers.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-gray-100 pt-4 mt-4">
            <span className="text-xs text-gray-500">
              Mostrando <span className="font-semibold text-gray-700">{(currentPage - 1) * itemsPerPage + 1}</span> al{" "}
              <span className="font-semibold text-gray-700">{Math.min(currentPage * itemsPerPage, filteredUsers.length)}</span> de{" "}
              <span className="font-semibold text-gray-700">{filteredUsers.length}</span> usuarios
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-all"
                  title="Página anterior"
                >
                  <ChevronLeft size={16} />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
                  <button
                    type="button"
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold transition-all ${
                      currentPage === pageNum
                        ? 'bg-toyota-red text-white shadow-sm'
                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-all"
                  title="Página siguiente"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Tabla 2: Usuarios Invitados (creados por Invitar Usuarios) */}
      <section className="card mt-8" data-testid="usuarios-invitados-section">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
          <div className="flex items-center gap-2 text-purple-700">
            <UserPlus size={20} />
            <h2 className="font-bold uppercase tracking-wider text-base md:text-lg">Usuarios Invitados</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
              {invitedUsers.length}
            </span>
          </div>
          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar invitado por correo..."
                value={searchInvitedEmail}
                onChange={e => {
                  setSearchInvitedEmail(e.target.value);
                  setCurrentInvitedPage(1);
                }}
                className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all bg-white text-gray-800"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-gray-400 uppercase bg-gray-50">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Contacto</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Delegación</th>
                <th className="px-4 py-3 text-center">Recordatorios</th>
                <th className="px-4 py-3 text-center">Datos financieros</th>
                <th className="px-4 py-3 text-center" title="Asigna transportista y día, reabre órdenes y gestiona transportistas">Resp. logística</th>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {displayedInvitedUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-400 italic">
                    {searchInvitedEmail.trim()
                      ? "No se encontraron usuarios invitados con ese correo electrónico."
                      : "No hay usuarios invitados en el sistema. Puedes invitar nuevos usuarios desde la vista de Tasaciones."}
                  </td>
                </tr>
              ) : (
                displayedInvitedUsers.map((u, index) => (
                  <tr key={`invited-user-row-${u.id}-${index}`} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <UserIcon size={14} className="text-purple-400" />
                        {editingUserId === u.id ? (
                          <div className="flex items-center gap-2">
                            <input 
                              value={editUsername}
                              onChange={e => setEditUsername(e.target.value)}
                              className="text-xs border rounded px-2 py-1 outline-none focus:border-purple-600"
                              autoFocus
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleUsernameUpdate(u.id);
                                if (e.key === 'Escape') setEditingUserId(null);
                              }}
                            />
                            <button 
                              onClick={() => handleUsernameUpdate(u.id)}
                              className="text-emerald-600 hover:text-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          </div>
                        ) : (
                          <div 
                            className="flex items-center gap-2 group cursor-pointer"
                            onClick={() => {
                              setEditingUserId(u.id);
                              setEditUsername(u.username);
                            }}
                          >
                            <span>{u.username}</span>
                            <span className="text-[8px] text-purple-600 opacity-0 group-hover:opacity-100 transition-opacity font-bold uppercase">(Editar)</span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-gray-600">{u.email || '-'}</span>
                        {u.phone && <span className="text-[10px] text-gray-400 tracking-tighter">{u.phone}</span>}
                        {u.expires_at && (() => {
                          const expMs = new Date(u.expires_at).getTime();
                          const isExpired = !isNaN(expMs) && Date.now() > expMs;
                          const dateFormatted = new Date(u.expires_at).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
                          return (
                            <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md mt-0.5 w-fit ${
                              isExpired 
                                ? 'bg-red-50 text-red-700 border border-red-200' 
                                : 'bg-purple-50 text-purple-700 border border-purple-200'
                            }`}>
                              <Clock size={10} />
                              {isExpired ? `Expirado (${dateFormatted})` : `Expira: ${dateFormatted}`}
                            </span>
                          );
                        })()}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select 
                        value={u.role} 
                        onChange={(e) => handleRoleChange(u.id, e.target.value as any)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase border-none focus:ring-2 focus:ring-purple-500/20 outline-none cursor-pointer appearance-none transition-all ${
                          u.role === 'admin' ? 'bg-purple-100 text-purple-700' :
                          u.role === 'tasador-creador' ? 'bg-indigo-100 text-indigo-700' :
                          u.role === 'tasador' ? 'bg-blue-100 text-blue-700' :
                          u.role === 'empleado' ? 'bg-orange-100 text-orange-700' :
                          u.role === 'financiero' ? 'bg-teal-100 text-teal-700' :
                          u.role === 'mantenimiento' ? 'bg-amber-100 text-amber-700' :
                          u.role === 'invitado' ? 'bg-green-100 text-green-700' :
                          'bg-gray-100 text-gray-700'
                        }`}
                      >
                        <option value="vendedor">Vendedor</option>
                        <option value="tasador">Tasador</option>
                        <option value="tasador-creador">Responsable</option>
                        <option value="empleado">Administración</option>
                        <option value="financiero">Financiero</option>
                        <option value="mantenimiento">Mantenimiento</option>
                        <option value="invitado">Cliente</option>
                        <option value="admin">Súper-Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select 
                        value={u.delegacion || ''} 
                        onChange={(e) => handleDelegacionChange(u.id, e.target.value)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold uppercase border border-gray-200 focus:ring-2 focus:ring-purple-500/20 outline-none cursor-pointer appearance-none transition-all bg-white text-gray-700"
                      >
                        <option value="">Ninguna</option>
                        {delegaciones.map(d => (
                          <option key={d.id} value={d.name}>{d.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleReminders(u.id, !!u.receive_reminders)}
                        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          u.receive_reminders ? 'bg-toyota-red' : 'bg-gray-200'
                        }`}
                        title={u.receive_reminders ? "Desactivar recordatorios" : "Activar recordatorios (>24h)"}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                            u.receive_reminders ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'admin' ? (
                        <span className="text-[10px] font-bold text-gray-400">Siempre</span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Ver datos financieros: ${u.username}`}
                          title="Ver datos financieros (compra, costes, IVA y margen)"
                          checked={!!u.ver_datos_financieros}
                          onChange={() => handleToggleFinanciero(u.id, !!u.ver_datos_financieros)}
                          className="w-4 h-4 cursor-pointer accent-toyota-red"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'admin' ? (
                        <span className="text-[10px] font-bold text-gray-400">Siempre</span>
                      ) : u.role === 'invitado' ? (
                        <span className="text-[10px] font-bold text-gray-300">—</span>
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Responsable logístico: ${u.username}`}
                          title="Responsable logístico: asigna transportista y día, reabre órdenes y gestiona transportistas"
                          checked={!!u.responsable_logistico}
                          onChange={() => handleToggleLogistico(u.id, !!u.responsable_logistico)}
                          className="w-4 h-4 cursor-pointer accent-toyota-red"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-400 font-mono">{u.id}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPasswordUser(u);
                            setPasswordModalOpen(true);
                          }}
                          className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors cursor-pointer"
                          title="Cambiar contraseña"
                        >
                          <KeyRound size={16} />
                        </button>
                        <button 
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete({ id: u.id, name: u.username });
                          }}
                          className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors cursor-pointer"
                          title="Eliminar usuario"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación Usuarios Invitados */}
        {filteredInvitedUsers.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-gray-100 pt-4 mt-4">
            <span className="text-xs text-gray-500">
              Mostrando <span className="font-semibold text-gray-700">{(currentInvitedPage - 1) * itemsPerPage + 1}</span> al{" "}
              <span className="font-semibold text-gray-700">{Math.min(currentInvitedPage * itemsPerPage, filteredInvitedUsers.length)}</span> de{" "}
              <span className="font-semibold text-gray-700">{filteredInvitedUsers.length}</span> usuarios invitados
            </span>
            {totalInvitedPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentInvitedPage(prev => Math.max(1, prev - 1))}
                  disabled={currentInvitedPage === 1}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-all cursor-pointer"
                  title="Página anterior"
                >
                  <ChevronLeft size={16} />
                </button>
                {Array.from({ length: totalInvitedPages }, (_, i) => i + 1).map(pageNum => (
                  <button
                    type="button"
                    key={`inv-page-${pageNum}`}
                    onClick={() => setCurrentInvitedPage(pageNum)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold transition-all cursor-pointer ${
                      currentInvitedPage === pageNum
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCurrentInvitedPage(prev => Math.min(totalInvitedPages, prev + 1))}
                  disabled={currentInvitedPage === totalInvitedPages}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 border border-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent transition-all cursor-pointer"
                  title="Página siguiente"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Modal de Invitar Usuarios - Eliminado para dejar como único punto de acceso la vista de tasaciones */}

      {isAdmin && (
        <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mt-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3 text-toyota-red">
              <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center shrink-0">
                <KeyRound size={22} />
              </div>
              <div>
                <h2 className="font-bold text-gray-900 leading-tight">Configuración de Permisos por Rol</h2>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Controla el acceso de cada rol o crea roles personalizados</p>
              </div>
            </div>
            <button
              type="button"
              data-testid="open-create-role-modal"
              onClick={() => setCreateRoleModalOpen(true)}
              className="px-4 py-2 text-xs font-bold bg-gray-900 hover:bg-gray-800 text-white rounded-xl transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Plus size={15} />
              Crear Rol
            </button>
          </div>

          {/* Roles Tabs (built-in + custom) */}
          <div className="flex flex-wrap gap-2 border-b border-gray-150 pb-4 mb-6">
            {allConfigurableRoles.map(role => (
              <div key={`role-tab-wrap-${role.id}`} className="inline-flex items-center">
                <button
                  key={`role-tab-${role.id}`}
                  type="button"
                  onClick={() => setActivePermissionsRole(role.id)}
                  className={`px-4 py-2 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    role.isCustom ? 'rounded-l-xl' : 'rounded-xl'
                  } ${
                    activePermissionsRole === role.id
                      ? 'bg-toyota-red text-white shadow-md shadow-red-100'
                      : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <span>{role.label}</span>
                  {role.isCustom && (
                    <span
                      className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                        activePermissionsRole === role.id
                          ? 'bg-white/20 text-white'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      Custom
                    </span>
                  )}
                </button>
                {role.isCustom && (
                  <button
                    type="button"
                    aria-label={`Eliminar rol ${role.label}`}
                    title={`Eliminar rol personalizado ${role.label}`}
                    onClick={() => handleDeleteCustomRole(role.id)}
                    className={`px-2 py-2 rounded-r-xl border-l transition-colors cursor-pointer ${
                      activePermissionsRole === role.id
                        ? 'bg-red-700 text-white/90 hover:bg-red-800 border-red-500/40'
                        : 'bg-gray-100 text-gray-400 hover:text-red-600 hover:bg-red-50 border-gray-200'
                    }`}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {customRoles[activePermissionsRole] && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-rose-50/70 border border-rose-100 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-black">Rol personalizado:</span> {customRoles[activePermissionsRole].label}
                {customRoles[activePermissionsRole].description && (
                  <span className="text-rose-700"> — {customRoles[activePermissionsRole].description}</span>
                )}
              </div>
              <span className="text-[10px] font-bold uppercase bg-white px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700">
                Perfil base BD: {getRoleLabel(customRoles[activePermissionsRole].baseRole)}
              </span>
            </div>
          )}

          {permissionsLoading ? (
            <div className="flex items-center justify-center py-12 text-gray-400 gap-2">
              <Loader2 className="animate-spin text-toyota-red" size={24} />
              <span className="text-sm font-medium">Cargando permisos...</span>
            </div>
          ) : (
            <div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                {(Object.keys(PERMISSION_METADATA) as Array<keyof RolePermissions>)
                  .filter(key => {
                    // Never allow 'view_reports' or 'manage_stock_sales' for 'invitado' role
                    if (activePermissionsRole === 'invitado' && (key === 'view_reports' || key === 'manage_stock_sales')) return false;
                    return true;
                  })
                  .map(key => {
                  const meta = PERMISSION_METADATA[key];
                  const isChecked = !!permissionsState[activePermissionsRole]?.[key];
                  return (
                    <div
                      key={`perm-${activePermissionsRole}-${key}`}
                      onClick={() => handlePermissionToggle(activePermissionsRole, key)}
                      className={`flex items-start gap-4 p-4 rounded-2xl border transition-all cursor-pointer select-none ${
                        isChecked
                          ? 'border-red-100 bg-red-50/20 hover:bg-red-50/40'
                          : 'border-gray-100 bg-white hover:border-gray-200'
                      }`}
                    >
                      <div className="mt-0.5 shrink-0 text-toyota-red">
                        {isChecked ? (
                          <CheckSquare size={20} className="fill-red-50" />
                        ) : (
                          <Square size={20} className="text-gray-300" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-gray-800 leading-tight">{meta.label}</h4>
                        <p className="text-xs text-gray-400 mt-1 leading-normal">{meta.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div className="text-xs text-gray-500">
                  💡 <span className="font-bold text-gray-700">Nota:</span> Estos controles desactivarán o habilitarán la funcionalidad en tiempo real para todos los usuarios con el rol <span className="font-bold text-toyota-red uppercase">{getRoleLabel(activePermissionsRole, permissionsPayloadForHelpers)}</span>. Súper-Admin siempre mantiene acceso total.
                </div>
                <button
                  type="button"
                  onClick={handleSavePermissions}
                  disabled={savePermissionsLoading}
                  className="btn-primary flex items-center gap-2 px-6 shrink-0 shadow-lg shadow-red-100 w-full sm:w-auto justify-center"
                >
                  {savePermissionsLoading ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <Save size={18} />
                  )}
                  Guardar Permisos
                </button>
              </div>
            </div>
          )}
        </section>
      )}
        </div>
      )}

      {/* Tab: Integraciones (Walcu, ALD Stock Sync, Renting Gmail Sync) */}
      {activeTab === 'integraciones' && (
        <div className="space-y-8">
      {/* Walcu Integration Settings */}
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex justify-between items-center mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
              <Save size={22} className="text-blue-600" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 leading-tight">Integración Walcu (JSONLead)</h2>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Configura el envío de tasaciones y sincronización de ventas.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWalcuConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${walcuConfig.enabled ? 'bg-blue-600' : 'bg-gray-200'}`}
          >
            <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${walcuConfig.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
          </button>
        </div>
        <div className={`space-y-6 ${!walcuConfig.enabled ? 'opacity-50 pointer-events-none' : ''}`}>
          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase text-gray-400 block tracking-wider">
              Correo(s) Destino (separados por coma)
            </label>
            <input 
              type="email"
              placeholder="ejemplo@walcu.com"
              className="input-field w-full"
              value={walcuConfig.email}
              onChange={e => setWalcuConfig(prev => ({ ...prev, email: e.target.value }))}
            />
          </div>
          
          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase text-gray-400 block tracking-wider">
              Campos a incluir en el JSONLead
            </label>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {['matricula', 'bastidor', 'marca', 'modelo', 'precio_tasacion', 'precio_venta', 'cliente_nombre', 'cliente_telefono', 'cliente_email', 'cliente_dni', 'km', 'combustible', 'fecha_matriculacion', 'acabado', 'tiene_iva', 'estado', 'tipo_coche', 'color', 'transmision', 'potencia_cv', 'cilindrada_cc', 'motor', 'puertas'].map(field => (
                <label key={field} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input 
                    type="checkbox" 
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                    checked={walcuConfig.fields.includes(field)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setWalcuConfig(prev => ({ ...prev, fields: [...prev.fields, field] }));
                      } else {
                        setWalcuConfig(prev => ({ ...prev, fields: prev.fields.filter(f => f !== field) }));
                      }
                    }}
                  />
                  <span className="capitalize">{field}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-black uppercase text-gray-400 block tracking-wider">
              Token Webhook (Ventas)
            </label>
            <div className="flex gap-2">
              <input 
                type="text"
                className="input-field flex-1 font-mono text-xs"
                readOnly
                value={walcuConfig.webhookToken || 'Se generará al guardar'}
              />
              <button 
                onClick={() => {
                  const newToken = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
                  setWalcuConfig(prev => ({ ...prev, webhookToken: newToken }));
                }}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-medium transition-colors"
              >
                Generar Nuevo
              </button>
            </div>
            <p className="text-[10px] text-gray-400">
              URL Webhook: <code className="bg-gray-100 px-1 py-0.5 rounded">/api/walcu/webhook</code> (Método POST, Header: <code className="bg-gray-100 px-1 py-0.5 rounded">Authorization: Bearer [TOKEN]</code>)
            </p>
          </div>

          <div className="flex justify-end pt-4 border-t border-gray-100">
            <button
              onClick={handleSaveWalcuSettings}
              disabled={walcuLoading}
              className="px-6 py-2 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
            >
              {walcuLoading ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
              Guardar Configuración
            </button>
          </div>
        </div>
      </section>

      {/* Ajustes de Funcionalidades Globales */}
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mt-8">
        <div className="flex items-center gap-3 text-toyota-red mb-6">
          <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
            <RefreshCw size={22} className="text-indigo-600" />
          </div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Sincronización de Stock</h2>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Configura la extracción automática de vehículos desde el feed XML</p>
          </div>
        </div>

        {aldLoading ? (
          <div className="flex items-center justify-center py-6 text-gray-400 gap-2">
            <Loader2 className="animate-spin text-indigo-600" size={20} />
            <span className="text-xs font-medium">Cargando configuración de Stock...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-indigo-50 bg-indigo-50/20">
              <div>
                <h4 className="text-sm font-bold text-indigo-900 leading-tight">Sincronización Automática</h4>
                <p className="text-[10px] text-indigo-700 mt-1 leading-normal">
                  Activa o desactiva la ejecución de los horarios programados para la extracción de stock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAldConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  aldConfig.enabled ? 'bg-indigo-600' : 'bg-gray-200'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    aldConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div>
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">URL del Feed XML</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input 
                  type="url"
                  placeholder="https://ejemplo.com/feed.xml"
                  className="input-field flex-1"
                  value={aldConfig.url}
                  onChange={e => setAldConfig(prev => ({ ...prev, url: e.target.value }))}
                />
                <button 
                  onClick={saveAldConfig}
                  disabled={aldLoading}
                  className="btn-primary bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-2"
                >
                  {aldLoading ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                  Guardar URL
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-gray-50">
              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-4">Horarios de Extracción (Cron Expression)</label>
                <div className="flex gap-2 mb-4">
                  <input 
                    type="text"
                    placeholder="0 * * * * (Cada hora)"
                    className="input-field"
                    value={newSchedule}
                    onChange={e => setNewSchedule(e.target.value)}
                  />
                  <button 
                    onClick={() => {
                      if (newSchedule && !aldConfig.schedules.includes(newSchedule)) {
                        setAldConfig(prev => ({ ...prev, schedules: [...prev.schedules, newSchedule] }));
                        setNewSchedule('');
                      }
                    }}
                    className="p-3 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 transition-colors"
                  >
                    <RefreshCw size={20} />
                  </button>
                </div>

                <div className="space-y-2">
                  {aldConfig.schedules.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">No hay horarios programados</p>
                  ) : (
                    aldConfig.schedules.map((sched, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                        <span className="text-xs font-mono font-bold text-gray-700">{sched}</span>
                        <button 
                          onClick={() => setAldConfig(prev => ({ ...prev, schedules: prev.schedules.filter((_, i) => i !== idx) }))}
                          className="text-gray-400 hover:text-red-500 transition-colors"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-indigo-50/50 rounded-2xl p-6 border border-indigo-100 flex flex-col justify-between">
                <div>
                  <h4 className="text-sm font-bold text-indigo-900 mb-2">Acciones Manuales</h4>
                  <p className="text-[10px] text-indigo-700 mb-6">Fuerza la sincronización ahora para actualizar el stock inmediatamente desde el feed.</p>
                </div>
                
                <div className="space-y-3">
                  <button 
                    onClick={triggerManualSync}
                    disabled={isSyncing}
                    className="w-full btn-primary bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-2 py-3 shadow-lg shadow-indigo-100"
                  >
                    {isSyncing ? <Loader2 size={20} className="animate-spin" /> : <RefreshCw size={20} />}
                    {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                  </button>
                  <button 
                    onClick={handleDeleteAllAld}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-red-100"
                  >
                    {aldLoading ? <Loader2 size={20} className="animate-spin" /> : <Trash2 size={20} />}
                    Borrar todo el Stock
                  </button>

                  {syncStatus && (
                    <div className={`p-3 rounded-xl flex items-center gap-3 text-[10px] font-bold ${syncStatus.success ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-red-100 text-red-700 border border-red-200'}`}>
                      {syncStatus.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                      {syncStatus.message}
                    </div>
                  )}
                </div>
              </div>
            </div>
            
            <div className="flex justify-end pt-4">
               <button
                type="button"
                onClick={saveAldConfig}
                disabled={aldLoading}
                className="btn-primary flex items-center gap-2 px-6 shadow-lg shadow-indigo-100 bg-indigo-600 hover:bg-indigo-700"
              >
                {aldLoading ? (
                  <Loader2 className="animate-spin" size={18} />
                ) : (
                  <Save size={18} />
                )}
                Guardar Todo
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Sincronización de Renting */}
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mt-8">
        <div className="flex items-center gap-3 text-emerald-600 mb-6">
          <div className="w-10 h-10 bg-emerald-50 rounded-xl flex items-center justify-center">
            <RefreshCw size={22} className="text-emerald-600" />
          </div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Sincronización de Renting (Gmail)</h2>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Configura la extracción programada de XLS/CSV desde Gmail</p>
          </div>
        </div>

        {rentingConfigLoading ? (
          <div className="flex items-center justify-center py-6 text-gray-400 gap-2">
            <Loader2 className="animate-spin text-emerald-600" size={20} />
            <span className="text-xs font-medium">Cargando configuración de Renting...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-emerald-50 bg-emerald-50/20">
              <div>
                <h4 className="text-sm font-bold text-emerald-900 leading-tight">Sincronización Automática Diaria</h4>
                <p className="text-[10px] text-emerald-700 mt-1 leading-normal">
                  Busca y procesa automáticamente el último archivo XLSX/CSV de Renting recibido todos los días a la hora configurada.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRentingConfig(prev => ({ ...prev, auto_sync_enabled: !prev.auto_sync_enabled }))}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  rentingConfig.auto_sync_enabled ? 'bg-emerald-600' : 'bg-gray-200'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    rentingConfig.auto_sync_enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-gray-50">
              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Hora de Sincronización</label>
                <select
                  className="input-field w-full"
                  value={rentingConfig.sync_hour}
                  onChange={e => setRentingConfig(prev => ({ ...prev, sync_hour: parseInt(e.target.value) }))}
                >
                  {Array.from({ length: 24 }).map((_, i) => (
                    <option key={i} value={i}>
                      {String(i).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Correo Objetivo (Buzón)</label>
                <input
                  type="text"
                  placeholder="me o apraiviabafer@gmail.com"
                  className="input-field w-full"
                  value={rentingConfig.target_email}
                  onChange={e => setRentingConfig(prev => ({ ...prev, target_email: e.target.value }))}
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Dirección Proveniente (De/From)</label>
                <input
                  type="text"
                  placeholder="ej. notificaciones@aldautomotive.com"
                  className="input-field w-full"
                  value={rentingConfig.sender_email}
                  onChange={e => setRentingConfig(prev => ({ ...prev, sender_email: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
              <button
                type="button"
                onClick={triggerManualRentingSync}
                className="btn-secondary flex items-center gap-2 px-6 shadow-sm border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
              >
                <RefreshCw size={18} />
                Sincronizar Ahora (Usar Token)
              </button>
              <button
                type="button"
                onClick={saveRentingConfig}
                disabled={rentingConfigLoading}
                className="btn-primary flex items-center gap-2 px-6 shadow-lg shadow-emerald-100 bg-emerald-600 hover:bg-emerald-700"
              >
                {rentingConfigLoading ? (
                  <Loader2 className="animate-spin" size={18} />
                ) : (
                  <Save size={18} />
                )}
                Guardar Configuración Renting
              </button>
            </div>
          </div>
        )}
      </section>
        </div>
      )}

      {/* Tab: Histórico de Leads Mandados (Walcu CRM) */}
      {activeTab === 'leads_history' && (
        <LeadsHistoryTab defaultWalcuEmail={walcuConfig.email} />
      )}

      {/* Tab: Ajustes Globales (Funcionalidades Globales & Garantía Calculada) */}
      {activeTab === 'ajustes_globales' && (
        <div className="space-y-8">
      {/* Ajustes de Funcionalidades Globales */}
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex items-center gap-3 text-toyota-red mb-6">
          <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
            <Shield size={22} />
          </div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Ajustes de Funcionalidades Globales</h2>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Habilita o deshabilita módulos en toda la plataforma</p>
          </div>
        </div>

        {globalSettingsLoading ? (
          <div className="flex items-center justify-center py-6 text-gray-400 gap-2">
            <Loader2 className="animate-spin text-toyota-red" size={20} />
            <span className="text-xs font-medium">Cargando ajustes...</span>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="flex items-start justify-between gap-4 p-4 rounded-2xl border border-gray-100 bg-gray-50/40 hover:border-gray-200 transition-all">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-gray-800 leading-tight">Módulo de Maquetación con Fotos IA</h4>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        maquetacionEnabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-gray-100 text-gray-500 border border-gray-200'
                      }`}
                    >
                      {maquetacionEnabled ? 'Activo' : 'Desactivado'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1.5 leading-normal">
                    Activa o desactiva la visibilidad del módulo de maquetado con inteligencia artificial de fotos de exposición en toda la plataforma. Si está desactivado, no se mostrará para ningún usuario.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={maquetacionEnabled}
                  aria-label="Activar o desactivar Módulo de Maquetación con Fotos IA"
                  onClick={() => setMaquetacionEnabled(!maquetacionEnabled)}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    maquetacionEnabled ? 'bg-emerald-500' : 'bg-gray-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      maquetacionEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-4 p-4 rounded-2xl border border-gray-100 bg-gray-50/40 hover:border-gray-200 transition-all">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-gray-800 leading-tight">Generador IA de Fotos de Stock</h4>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        stockPackAiEnabled
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-gray-100 text-gray-500 border border-gray-200'
                      }`}
                    >
                      {stockPackAiEnabled ? 'Activo' : 'Desactivado'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1.5 leading-normal">
                    Activa o desactiva la generación y cambio de color con IA de lotes de fotos de stock en toda la aplicación. Si está desactivado, ningún usuario podrá generar fotos de stock con IA independientemente de su rol.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={stockPackAiEnabled}
                  aria-label="Activar o desactivar Generador IA de Fotos de Stock"
                  onClick={() => setStockPackAiEnabled(!stockPackAiEnabled)}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    stockPackAiEnabled ? 'bg-emerald-500' : 'bg-gray-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      stockPackAiEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-gray-100 bg-white hover:border-gray-200 transition-all">
              <div className="w-full">
                <h4 className="text-sm font-bold text-gray-800 leading-tight">Fotos Obligatorias</h4>
                <p className="text-xs text-gray-400 mt-1 leading-normal">
                  Configura qué fotos son obligatorias para cada tipo de tasación (Retoma o Compra). Las fotos seleccionadas aparecerán marcadas en rojo en la pantalla de fotos.
                </p>
                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="p-3 bg-gray-50/70 rounded-xl border border-gray-100">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-200">
                      <h5 className="text-xs font-bold text-gray-800">RETOMA (Tasación)</h5>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setRetomaRequired([...PHOTO_LABELS])}
                          className="text-toyota-red hover:underline font-bold"
                        >
                          Marcar todas
                        </button>
                        <span className="text-gray-300">|</span>
                        <button
                          type="button"
                          onClick={() => setRetomaRequired([])}
                          className="text-gray-500 hover:underline font-medium"
                        >
                          Desmarcar
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-2">
                      {PHOTO_LABELS.map(label => (
                        <label key={'retoma-'+label} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-white p-1 rounded transition-colors">
                          <input 
                            type="checkbox" 
                            checked={retomaRequired.includes(label)} 
                            onChange={(e) => {
                              if (e.target.checked) setRetomaRequired(prev => [...prev, label]);
                              else setRetomaRequired(prev => prev.filter(l => l !== label));
                            }} 
                            className="rounded text-toyota-red focus:ring-toyota-red"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50/70 rounded-xl border border-gray-100">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-200">
                      <h5 className="text-xs font-bold text-gray-800">COMPRA (Entrada)</h5>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setCompraRequired([...PHOTO_LABELS])}
                          className="text-toyota-red hover:underline font-bold"
                        >
                          Marcar todas
                        </button>
                        <span className="text-gray-300">|</span>
                        <button
                          type="button"
                          onClick={() => setCompraRequired([])}
                          className="text-gray-500 hover:underline font-medium"
                        >
                          Desmarcar
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-2">
                      {PHOTO_LABELS.map(label => (
                        <label key={'compra-'+label} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-white p-1 rounded transition-colors">
                          <input 
                            type="checkbox" 
                            checked={compraRequired.includes(label)} 
                            onChange={(e) => {
                              if (e.target.checked) setCompraRequired(prev => [...prev, label]);
                              else setCompraRequired(prev => prev.filter(l => l !== label));
                            }} 
                            className="rounded text-toyota-red focus:ring-toyota-red"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveGlobalSettings}
                disabled={saveGlobalSettingsLoading}
                className="btn-primary flex items-center gap-2 px-6 shadow-lg shadow-red-100"
              >
                {saveGlobalSettingsLoading ? (
                  <Loader2 className="animate-spin" size={18} />
                ) : (
                  <Save size={18} />
                )}
                Guardar Ajustes Globales
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Configuración de Garantía Calculada */}
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mt-8">
        <div className="flex items-center gap-3 text-blue-600 mb-6">
          <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
            <ShieldCheck size={22} className="text-blue-600" />
          </div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Configuración de Garantía Calculada (Stock)</h2>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Reglas automáticas de meses de garantía para vehículos en stock y datos financieros</p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Explicación de la regla */}
          <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-950 space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-blue-900">
              <Sparkles size={14} className="text-blue-600" />
              Lógica del cálculo automático:
            </div>
            <ul className="list-disc list-inside space-y-1 text-gray-700 pl-1">
              <li>
                <strong>Marcas con regla oficial ({(warrantyConfig.specialBrands || ['toyota', 'lexus']).map(b => b.toUpperCase()).join(', ')}):</strong>
                <ul className="list-circle list-inside pl-4 mt-0.5 space-y-0.5 text-gray-600">
                  <li>Si el coche tiene más de {warrantyConfig.thresholdYears ?? 3} años ({warrantyConfig.thresholdMonths ?? 36} meses): <strong>{warrantyConfig.specialBaseMonths ?? 24} Meses</strong>.</li>
                  <li>Si el coche tiene menos de {warrantyConfig.thresholdYears ?? 3} años: <strong>{warrantyConfig.specialBaseMonths ?? 24} meses + meses restantes hasta {warrantyConfig.thresholdMonths ?? 36} meses</strong> desde matriculación (es decir: (36 – (mes actual – mes matriculación) + 24)).</li>
                </ul>
              </li>
              <li>
                <strong>Para el resto de coches:</strong> <strong>{warrantyConfig.defaultMonths ?? 12} Meses</strong> fijos.
              </li>
            </ul>
          </div>

          {/* Marcas configurables */}
          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
            <label className="text-xs font-bold text-gray-800 uppercase tracking-wider block mb-1">
              Marcas con Regla Oficial de Garantía
            </label>
            <p className="text-xs text-gray-500 mb-3">
              Vehículos cuya marca o modelo contenga alguno de estos textos (coincidencia sin distinción de mayúsculas o minúsculas). Puedes añadir nuevas marcas a futuro.
            </p>
            
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {(warrantyConfig.specialBrands || []).map(b => (
                <span
                  key={b}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-blue-200 text-blue-800 text-xs font-bold shadow-sm"
                >
                  <span className="uppercase">{b}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveWarrantyBrand(b)}
                    className="text-gray-400 hover:text-red-500 rounded p-0.5 transition-colors"
                    title={`Eliminar ${b}`}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
              {warrantyConfig.specialBrands.length === 0 && (
                <span className="text-xs text-gray-400 italic">No hay marcas configuradas</span>
              )}
            </div>

            <div className="flex items-center gap-2 max-w-md">
              <input
                type="text"
                placeholder="Añadir marca (ej. toyota, lexus, kia, audi...)"
                value={newBrandInput}
                onChange={e => setNewBrandInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddWarrantyBrand();
                  }
                }}
                className="input-field text-xs py-2 flex-1"
              />
              <button
                type="button"
                onClick={handleAddWarrantyBrand}
                disabled={!newBrandInput.trim()}
                className="btn-secondary text-xs px-3 py-2 flex items-center gap-1 border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                <Plus size={14} />
                Añadir Marca
              </button>
            </div>
          </div>

          {/* Parámetros numéricos */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-700 uppercase block mb-1">
                Meses Base Marcas Oficiales
              </label>
              <input
                type="number"
                min={0}
                value={warrantyConfig.specialBaseMonths}
                onChange={e => setWarrantyConfigState(prev => ({
                  ...prev,
                  specialBaseMonths: Math.max(0, parseInt(e.target.value, 10) || 0)
                }))}
                className="input-field text-xs py-2"
              />
              <span className="text-[10px] text-gray-400 mt-1 block">Por defecto: 24 meses</span>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase block mb-1">
                Umbral Garantía Oficial (Años)
              </label>
              <input
                type="number"
                min={1}
                value={warrantyConfig.thresholdYears}
                onChange={e => {
                  const years = Math.max(1, parseInt(e.target.value, 10) || 1);
                  setWarrantyConfigState(prev => ({
                    ...prev,
                    thresholdYears: years,
                    thresholdMonths: years * 12
                  }));
                }}
                className="input-field text-xs py-2"
              />
              <span className="text-[10px] text-gray-400 mt-1 block">
                Equivale a {warrantyConfig.thresholdMonths || warrantyConfig.thresholdYears * 12} meses (por defecto 3 años)
              </span>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase block mb-1">
                Meses para Resto de Coches
              </label>
              <input
                type="number"
                min={0}
                value={warrantyConfig.defaultMonths}
                onChange={e => setWarrantyConfigState(prev => ({
                  ...prev,
                  defaultMonths: Math.max(0, parseInt(e.target.value, 10) || 0)
                }))}
                className="input-field text-xs py-2"
              />
              <span className="text-[10px] text-gray-400 mt-1 block">Por defecto: 24 meses</span>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={handleSaveWarrantyConfig}
              disabled={saveWarrantyLoading}
              className="btn-primary flex items-center gap-2 px-6 shadow-lg shadow-blue-100 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {saveWarrantyLoading ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <Save size={18} />
              )}
              Guardar Configuración de Garantía
            </button>
          </div>
        </div>
      </section>
        </div>
      )}

      {activeTab === 'catalogos' && (
        <CatalogManager />
      )}

      {activeTab === 'prompts' && isAdmin && (
        <PromptManagement />
      )}

      {activeTab === 'stock_photos' && isAdmin && (
        <div className="space-y-4">
          <Suspense fallback={<div className="flex items-center justify-center py-12 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando banco de fotos...</div>}>
            <StockPhotosManager
              isAdmin={isAdmin}
              canGenerateAi={
                stockPackAiEnabled &&
                hasPermission(permissionsState, effectiveRole, 'generate_ai_stock_photos')
              }
            />
          </Suspense>
        </div>
      )}

      {activeTab === 'import' && (
        <Suspense fallback={<div className="flex items-center justify-center py-12 text-gray-500 text-sm"><Loader2 className="animate-spin mr-2" size={18} />Cargando módulo de importación...</div>}>
          <ImportModule />
        </Suspense>
      )}

      {activeTab === 'alerts' && isAdmin && (
        <AlertsConfigTab
          availableRoles={allAssignableRoles}
          currentUserEmail={propUser?.email || auth.currentUser?.email || undefined}
          onFeedback={showCustomAlert}
        />
      )}

      {activeTab === 'error_monitoring' && isAdmin && (
        <ErrorMonitoringTab />
      )}
        </main>
      </div>

      {/* Modal Crear Nuevo Usuario (con icono de ojo en contraseña) */}
      <AnimatePresence>
        {createUserModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[200]">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              role="dialog"
              aria-modal="true"
              aria-label="Crear nuevo usuario"
              className="bg-white rounded-3xl p-6 md:p-8 max-w-xl w-full shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-red-50 text-toyota-red rounded-xl flex items-center justify-center">
                    <UserPlus size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-900">Crear Nuevo Usuario</h3>
                    <p className="text-xs text-gray-500">Introduce los datos de acceso y selecciona su rol y delegación.</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar modal de crear usuario"
                  onClick={() => {
                    setCreateUserModalOpen(false);
                    setShowNewUserPassword(false);
                  }}
                  className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="create-user-username" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Usuario *
                    </label>
                    <input
                      id="create-user-username"
                      className="input-field w-full"
                      placeholder="Nombre visible o alias"
                      value={newUser.username}
                      onChange={e => setNewUser({ ...newUser, username: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="create-user-password" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Contraseña *
                    </label>
                    <div className="relative">
                      <input
                        id="create-user-password"
                        type={showNewUserPassword ? 'text' : 'password'}
                        className="input-field w-full pr-10"
                        placeholder="Mínimo 6 caracteres"
                        value={newUser.password}
                        onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewUserPassword((prev) => !prev)}
                        aria-label={showNewUserPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        title={showNewUserPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                      >
                        {showNewUserPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="create-user-email" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Email
                    </label>
                    <input
                      id="create-user-email"
                      type="email"
                      className="input-field w-full"
                      placeholder="usuario@grupobafer.com"
                      value={newUser.email}
                      onChange={e => setNewUser({ ...newUser, email: e.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor="create-user-phone" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Teléfono
                    </label>
                    <input
                      id="create-user-phone"
                      className="input-field w-full"
                      placeholder="600 000 000"
                      value={newUser.phone}
                      onChange={e => setNewUser({ ...newUser, phone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="create-user-role" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Rol *
                    </label>
                    <select
                      id="create-user-role"
                      className="input-field w-full"
                      value={newUser.role}
                      onChange={e => setNewUser({ ...newUser, role: e.target.value })}
                    >
                      {allAssignableRoles.map((r) => (
                        <option key={`create-role-opt-${r.id}`} value={r.id}>
                          {r.label}{r.isCustom ? ' (Personalizado)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="create-user-delegacion" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                      Delegación
                    </label>
                    <select
                      id="create-user-delegacion"
                      className="input-field w-full"
                      value={newUser.delegacion}
                      onChange={e => setNewUser({ ...newUser, delegacion: e.target.value })}
                    >
                      <option value="">Ninguna</option>
                      {delegaciones.map(d => (
                        <option key={d.id} value={d.name}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateUserModalOpen(false);
                      setShowNewUserPassword(false);
                    }}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    {loading ? <Loader2 className="animate-spin" size={16} /> : <UserPlus size={16} />}
                    Crear Usuario
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Crear Rol Personalizado */}
      <AnimatePresence>
        {createRoleModalOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[200]">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              role="dialog"
              aria-modal="true"
              aria-label="Crear rol personalizado"
              className="bg-white rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl border border-gray-100"
            >
              <div className="flex items-center justify-between mb-5 pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-toyota-red flex items-center justify-center">
                    <KeyRound size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-gray-900">Crear Rol Personalizado</h3>
                    <p className="text-[11px] text-gray-500">Define el nombre, clona un perfil base y ajusta sus permisos.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateRoleModalOpen(false)}
                  className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateCustomRole} className="space-y-4">
                <div>
                  <label htmlFor="custom-role-name" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                    Nombre del rol *
                  </label>
                  <input
                    id="custom-role-name"
                    type="text"
                    required
                    placeholder="Ej. Jefe de Ventas VO"
                    value={newRoleDraft.label}
                    onChange={(e) => setNewRoleDraft({ ...newRoleDraft, label: e.target.value })}
                    className="input-field w-full"
                  />
                </div>

                <div>
                  <label htmlFor="custom-role-desc" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                    Descripción (opcional)
                  </label>
                  <input
                    id="custom-role-desc"
                    type="text"
                    placeholder="Responsabilidades principales de este perfil"
                    value={newRoleDraft.description}
                    onChange={(e) => setNewRoleDraft({ ...newRoleDraft, description: e.target.value })}
                    className="input-field w-full"
                  />
                </div>

                <div>
                  <label htmlFor="custom-role-base" className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                    Perfil base (permisos iniciales y reglas de seguridad) *
                  </label>
                  <select
                    id="custom-role-base"
                    value={newRoleDraft.baseRole}
                    onChange={(e) => setNewRoleDraft({ ...newRoleDraft, baseRole: e.target.value as CustomRoleBaseProfile })}
                    className="input-field w-full"
                  >
                    {CUSTOM_ROLE_BASE_PROFILES.map((bp) => (
                      <option key={`base-profile-${bp.id}`} value={bp.id}>
                        {bp.label} — {bp.hint}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setCreateRoleModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savePermissionsLoading}
                    className="btn-primary flex items-center gap-2 px-5 py-2 text-xs font-bold cursor-pointer"
                  >
                    {savePermissionsLoading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                    Crear Rol
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDelete && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center"
            >
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">¿Eliminar usuario?</h3>
              <p className="text-gray-500 mb-6 text-sm">
                Estás a punto de eliminar al usuario <span className="font-bold">{confirmDelete.name}</span>. Esta acción quitará sus permisos y su ficha de la lista.
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setConfirmDelete(null)}
                  className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-xl font-bold hover:bg-gray-200 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => handleDeleteUser(confirmDelete.id)}
                  className="flex-1 px-4 py-2 bg-toyota-red text-white rounded-xl font-bold hover:bg-red-700 transition-colors shadow-lg shadow-red-100 flex items-center justify-center gap-2"
                  disabled={loading}
                >
                  {loading ? <Loader2 className="animate-spin" size={18} /> : "Eliminar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {apiError && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 text-left border border-gray-100"
            >
              <div className="flex items-start gap-3 text-amber-600 mb-4 bg-amber-50 p-3 rounded-xl border border-amber-100">
                <Shield size={22} className="shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-gray-900 leading-tight">Activar administración de identidades</h3>
                  <p className="text-[11px] text-gray-500 mt-0.5">Google Cloud requiere activar la API "Identity Toolkit" en tu consola.</p>
                </div>
              </div>

              <div className="space-y-3 text-xs text-gray-600 leading-relaxed">
                {apiError.actionType === 'delete' ? (
                  <p>
                    Para eliminar usuarios de tu base de datos y de <strong>Firebase Authentication</strong> simultáneamente, Google requiere activar su API una única vez.
                  </p>
                ) : (
                  <p>
                    {apiError.errorMsg || "Detectamos una cuenta existente en Firebase Authentication, pero la API de Google necesaria para sincronizarla está inactiva."}
                  </p>
                )}
                <div className="bg-gray-50 text-gray-500 p-3 rounded-lg border border-gray-100">
                  <span className="font-bold text-gray-700">💡 Instrucciones rápidas:</span>
                  <ol className="list-decimal pl-4 mt-1 space-y-1">
                    <li>Haz clic en el botón azul para abrir la consola de Google.</li>
                    <li>Presiona el botón <strong>"Habilitar"</strong> (es completamente gratis).</li>
                    <li>Listo, puedes volver a intentar la operación normalmente.</li>
                  </ol>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2">
                <a 
                  href={`https://console.developers.google.com/apis/api/identitytoolkit.googleapis.com/overview?project=${apiError.projectId}`}
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-colors text-center text-xs shadow-md shadow-blue-100 flex items-center justify-center gap-2"
                >
                  🚀 Habilitar API en Google Cloud
                </a>

                <button 
                  onClick={() => setApiError(null)}
                  className="w-full py-2 bg-gray-150 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-colors text-xs text-center border border-gray-100"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {alertState && alertState.isOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center border border-gray-100"
            >
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
                alertState.type === 'success' ? 'bg-emerald-100 text-emerald-600' :
                alertState.type === 'error' ? 'bg-red-100 text-red-600' :
                alertState.type === 'warning' ? 'bg-amber-100 text-amber-600' :
                'bg-blue-100 text-blue-600'
              }`}>
                {alertState.type === 'success' ? <CheckCircle2 size={32} /> : <AlertCircle size={32} />}
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">{alertState.title}</h3>
              <p className="text-gray-500 mb-6 text-xs leading-relaxed whitespace-pre-line">
                {alertState.message}
              </p>
              <button 
                onClick={() => setAlertState(null)}
                className="w-full py-2.5 bg-gray-900 hover:bg-gray-800 text-white rounded-xl font-bold transition-colors text-xs text-center cursor-pointer shadow-md"
              >
                Entendido
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Change Password Modal (Admin) */}
      <AnimatePresence>
        {passwordModalOpen && passwordUser && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center p-4 z-[200]">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl relative"
            >
              <h3 className="text-xl font-bold mb-4">Actualizar Contraseña</h3>
              <p className="text-sm text-gray-600 mb-6">
                Cambiar la contraseña para el usuario <strong>{passwordUser.username}</strong>.
              </p>
              <form onSubmit={handleAdminChangePassword} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">Nueva Contraseña</label>
                  <div className="relative">
                    <input 
                      type={showAdminPassword ? 'text' : 'password'}
                      value={newAdminPassword}
                      onChange={e => setNewAdminPassword(e.target.value)}
                      className="w-full px-4 py-2 pr-10 border border-gray-200 rounded-xl focus:ring-2 focus:ring-toyota-red/20 outline-none transition-all"
                      placeholder="Mínimo 6 caracteres"
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      aria-label={showAdminPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 rounded-lg cursor-pointer"
                    >
                      {showAdminPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <div className="flex gap-3 justify-end mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordModalOpen(false);
                      setPasswordUser(null);
                      setNewAdminPassword('');
                      setShowAdminPassword(false);
                    }}
                    className="px-4 py-2 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={updatingPassword}
                    className="px-6 py-2 rounded-xl text-sm font-bold bg-toyota-red text-white flex items-center gap-2"
                  >
                    {updatingPassword ? <Loader2 size={16} className="animate-spin" /> : 'Actualizar'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
