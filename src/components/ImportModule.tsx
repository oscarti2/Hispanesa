import React, { useState, useMemo, useEffect } from 'react';
import { Upload, FileSpreadsheet, Loader2, CheckCircle2, ChevronRight, X, Sparkles, Database, Plus, SlidersHorizontal, Mail, RefreshCw, Inbox, FileText } from 'lucide-react';
import Papa from 'papaparse';
import { db, auth, fbConfig } from '../lib/firebase';
import { collection, addDoc, getDocs, serverTimestamp, Timestamp, doc, setDoc, query, orderBy } from 'firebase/firestore';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { GoogleAuthProvider, signInWithPopup, getAuth } from 'firebase/auth';
import AppraisalDetailsModal from './AppraisalDetailsModal';
import { Appraisal, PhotoEntry, User } from '../types';
import { normalizarTextosVehiculo } from '../lib/textoVehiculo';
import { COLLECTION_APPRAISALS, COLLECTION_VEHICLES } from '../lib/entityModel';
import { conHistoricoDeSociedad } from '../lib/historico';
import { mencionaAyvens } from '../lib/ayvens';

export interface EnumOption {
  value: string;
  label: string;
}

export interface EnumConfig {
  label: string;
  options: EnumOption[];
  defaultValue: string;
}

export const ENUM_CONFIGS: Record<string, EnumConfig> = {
  status: {
    label: 'Estado Tasación',
    options: [
      { value: 'pendiente_tasar', label: 'Pendiente de Tasar' },
      { value: 'tasado', label: 'Tasado' },
      { value: 'comprado', label: 'Comprado' },
      { value: 'vendido', label: 'Vendido' },
      { value: 'revision', label: 'Revisión' },
      { value: 'cerrado', label: 'Cerrado' },
    ],
    defaultValue: 'pendiente_tasar',
  },
  car_type: {
    label: 'Tipo de Registro',
    options: [
      { value: 'TASACION', label: 'Tasación' },
      { value: 'COMPRA', label: 'Compra' },
      { value: 'ALD', label: 'Stock (ALD)' },
      { value: 'RENTING', label: 'Renting' },
    ],
    defaultValue: 'TASACION',
  },
  fuel: {
    label: 'Combustible',
    options: [
      { value: 'Gasolina', label: 'Gasolina' },
      { value: 'Diésel', label: 'Diésel' },
      { value: 'Híbrido', label: 'Híbrido' },
      { value: 'Eléctrico', label: 'Eléctrico' },
      { value: 'Híbrido Enchufable', label: 'Híbrido Enchufable' },
      { value: 'GLP', label: 'GLP' },
      { value: 'GNC', label: 'GNC' },
    ],
    defaultValue: 'Gasolina',
  },
  transmission: {
    label: 'Cambio',
    options: [
      { value: 'Manual', label: 'Manual' },
      { value: 'Automático', label: 'Automático' },
    ],
    defaultValue: 'Manual',
  },
  dgt_label: {
    label: 'Etiqueta DGT',
    options: [
      { value: '0', label: '0 Emisiones' },
      { value: 'ECO', label: 'ECO' },
      { value: 'C', label: 'C' },
      { value: 'B', label: 'B' },
      { value: 'Sin etiqueta', label: 'Sin etiqueta' },
    ],
    defaultValue: 'C',
  },
  vehicle_condition: {
    label: 'Estado General',
    options: [
      { value: 'Vehiculo Ocasion', label: 'Vehículo Ocasión' },
      { value: 'Vehiculo Nuevo', label: 'Vehículo Nuevo' },
      { value: 'Excelente', label: 'Excelente' },
      { value: 'Bueno', label: 'Bueno' },
      { value: 'Razonable', label: 'Razonable' },
      { value: 'Malo', label: 'Malo' },
    ],
    defaultValue: 'Vehiculo Ocasion',
  },
  portal_status: {
    label: 'Estado Portales',
    options: [
      { value: 'Visible', label: 'Visible' },
      { value: 'No Visible', label: 'No Visible' },
    ],
    defaultValue: 'No Visible',
  },
};

const BASE_TARGET_FIELDS = [
  { id: 'ignore', name: 'Ignorar', category: 'General', description: 'No importar esta columna' },
  
  // Datos Principales y Clasificación
  { id: 'plate', name: 'Matrícula', category: 'Datos Principales', description: 'Matrícula del vehículo' },
  { id: 'vin', name: 'Bastidor (VIN)', category: 'Datos Principales', description: 'Número de bastidor' },
  { id: 'brand_model', name: 'Marca y Modelo', category: 'Datos Principales', description: 'Marca y modelo combinado' },
  { id: 'marca', name: 'Marca', category: 'Datos Principales', description: 'Marca (se combinará con modelo)' },
  { id: 'modelo', name: 'Modelo', category: 'Datos Principales', description: 'Modelo (se combinará con marca)' },
  { id: 'trim_level', name: 'Versión / Acabado', category: 'Datos Principales', description: 'Versión o acabado' },
  { id: 'jato_id', name: 'Código JATO', category: 'Datos Principales', description: 'Código JATO del vehículo' },
  { id: 'katashiko', name: 'Katashiko ID', category: 'Datos Principales', description: 'Código Katashiko' },
  { id: 'car_type', name: 'Tipo de Registro', category: 'Datos Principales', description: 'TASACION, COMPRA, ALD, RENTING' },
  { id: 'status', name: 'Estado Tasación', category: 'Datos Principales', description: 'Pendiente de tasar, Tasado, Revisión, Cerrado' },
  { id: 'location', name: 'Ubicación / Centro', category: 'Datos Principales', description: 'Ubicación o concesionario' },
  { id: 'user_name', name: 'Usuario Creador / UD. Public', category: 'Datos Principales', description: 'Usuario creador del registro' },
  { id: 'appraiser_name', name: 'Tasador Asignado', category: 'Datos Principales', description: 'Nombre del tasador' },
  { id: 'source', name: 'Origen / Procedencia', category: 'Datos Principales', description: 'Medio de procedencia general' },
  { id: 'medio', name: 'Medio', category: 'Datos Principales', description: 'Canal específico del lead' },
  { id: 'motivo_venta', name: 'Motivo de Venta', category: 'Datos Principales', description: 'Motivo de venta expresado por cliente' },
  { id: 'cuando_venderia', name: 'Cuándo vendería', category: 'Datos Principales', description: 'Plazo previsto para vender' },
  { id: 'created_at', name: 'Fecha de Creación', category: 'Datos Principales', description: 'Fecha original del registro' },

  // Cliente
  { id: 'client_name', name: 'Nombre Cliente', category: 'Cliente', description: 'Nombre del propietario/cliente' },
  { id: 'cliente_apellidos', name: 'Apellidos Cliente', category: 'Cliente', description: 'Apellidos (se unirán al nombre si aplica)' },
  { id: 'client_phone', name: 'Teléfono Cliente', category: 'Cliente', description: 'Teléfono del cliente' },
  { id: 'client_email', name: 'Email Cliente', category: 'Cliente', description: 'Email del cliente' },
  { id: 'client_dni', name: 'DNI / NIE Cliente', category: 'Cliente', description: 'Documento de identidad' },
  { id: 'interested_in', name: 'Interesado en', category: 'Cliente', description: 'Vehículo de interés' },

  // Especificaciones Técnicas
  { id: 'reg_date', name: 'Fecha 1ª Matriculación', category: 'Especificaciones Técnicas', description: 'Fecha de matriculación' },
  { id: 'km', name: 'Kilómetros', category: 'Especificaciones Técnicas', description: 'Kilometraje actual' },
  { id: 'fuel', name: 'Combustible', category: 'Especificaciones Técnicas', description: 'Gasolina, Diésel, Híbrido, etc.' },
  { id: 'cv', name: 'Potencia (CV)', category: 'Especificaciones Técnicas', description: 'Caballos de potencia' },
  { id: 'engine_cc', name: 'Cilindrada', category: 'Especificaciones Técnicas', description: 'Cilindrada en cc' },
  { id: 'motor', name: 'Motor', category: 'Especificaciones Técnicas', description: 'Motorización del vehículo (ej: 1.5 TSI, 2.0 TDI)' },
  { id: 'transmission', name: 'Cambio', category: 'Especificaciones Técnicas', description: 'Manual o Automático' },
  { id: 'gears', name: 'Marchas', category: 'Especificaciones Técnicas', description: 'Número de velocidades' },
  { id: 'doors', name: 'Puertas', category: 'Especificaciones Técnicas', description: 'Número de puertas' },
  { id: 'seats', name: 'Plazas', category: 'Especificaciones Técnicas', description: 'Número de plazas' },
  { id: 'color', name: 'Color Exterior', category: 'Especificaciones Técnicas', description: 'Color exterior del vehículo' },
  { id: 'interior', name: 'Interior / Tapicería', category: 'Especificaciones Técnicas', description: 'Material o color del interior' },
  { id: 'carroceria', name: 'Carrocería', category: 'Especificaciones Técnicas', description: 'Berlina, SUV, Compacto, etc.' },
  { id: 'four_x_four', name: 'Tracción 4x4 (SÍ/NO)', category: 'Especificaciones Técnicas', description: 'SÍ o NO' },
  { id: 'itv_date', name: 'Fecha ITV', category: 'Especificaciones Técnicas', description: 'Próxima o última fecha de ITV' },
  { id: 'dgt_label', name: 'Etiqueta DGT', category: 'Especificaciones Técnicas', description: '0, ECO, C, B, Sin etiqueta' },

  // Precios, Valoración y Estado
  { id: 'valuation', name: 'Valoración / Oferta (€)', category: 'Precios y Valoración', description: 'Precio final de oferta/tasación' },
  { id: 'reconditioning', name: 'Reacondicionamiento (€)', category: 'Precios y Valoración', description: 'Gastos de reacondicionamiento' },
  { id: 'otherExpenses', name: 'Otros Gastos (€)', category: 'Precios y Valoración', description: 'Otros gastos acumulados' },
  { id: 'finalOffer', name: 'Oferta Final (€)', category: 'Precios y Valoración', description: 'Importe de oferta final' },
  { id: 'observations', name: 'Observaciones de Tasación', category: 'Precios y Valoración', description: 'Comentarios u observaciones' },
  { id: 'pvp_contado', name: 'PVP Contado (€)', category: 'Precios y Valoración', description: 'Precio de venta al público (PVP Contado)' },
  { id: 'sale_price', name: 'Precio Venta (€) [Legacy]', category: 'Precios y Valoración', description: 'Precio de venta al público' },
  { id: 'financed_price', name: 'Precio Financiado (€)', category: 'Precios y Valoración', description: 'Precio financiando el vehículo' },
  { id: 'finance_discount', name: 'Promociones / Desc. Financiar', category: 'Precios y Valoración', description: 'Descuento o condiciones de financiación' },
  { id: 'has_iva', name: 'Tiene IVA (SÍ/NO)', category: 'Precios y Valoración', description: 'Indica si incluye IVA' },
  { id: 'bought', name: 'Comprado (SÍ/NO)', category: 'Precios y Valoración', description: 'Marcar vehículo como Comprado' },
  { id: 'sold', name: 'Vendido (SÍ/NO)', category: 'Precios y Valoración', description: 'Marcar vehículo como Vendido' },
  { id: 'bought_date', name: 'Fecha de Compra', category: 'Precios y Valoración', description: 'Fecha en la que fue comprado el vehículo' },
  { id: 'portal_status', name: 'Estado Portales', category: 'Precios y Valoración', description: 'Visible, No Visible' },
  { id: 'publish_in_portals', name: 'Publicar en Portales (SÍ/NO)', category: 'Precios y Valoración', description: 'Si se publica externamente' },
  { id: 'tested', name: 'Probado (SÍ/NO)', category: 'Precios y Valoración', description: 'Si el vehículo ha sido probado' },
  { id: 'verified', name: 'Verificado (SÍ/NO)', category: 'Precios y Valoración', description: 'Si está verificado' },
  { id: 'vehicle_condition', name: 'Estado General / Ocasión', category: 'Precios y Valoración', description: 'Vehículo Ocasión, Nuevo, etc.' },
  { id: 'warranty', name: 'Garantía', category: 'Precios y Valoración', description: 'Años o tipo de garantía' },
  { id: 'carfax_verified', name: 'CarFax / Informe DGT (SÍ/NO)', category: 'Precios y Valoración', description: 'Si tiene informe CarFax/DGT ok' },

  // Neumáticos
  { id: 'tire_fl', name: 'Neumático Delantero Izq. (%)', category: 'Neumáticos', description: 'Porcentaje de vida útil (0-100)' },
  { id: 'tire_fr', name: 'Neumático Delantero Der. (%)', category: 'Neumáticos', description: 'Porcentaje de vida útil (0-100)' },
  { id: 'tire_rl', name: 'Neumático Trasero Izq. (%)', category: 'Neumáticos', description: 'Porcentaje de vida útil (0-100)' },
  { id: 'tire_rr', name: 'Neumático Trasero Der. (%)', category: 'Neumáticos', description: 'Porcentaje de vida útil (0-100)' },

  // Dotación
  { id: 'dot_fichaTecnica', name: 'Dotación: Ficha Técnica (SÍ/NO)', category: 'Dotación / Documentos', description: 'Documento disponible' },
  { id: 'dot_permisoCirculacion', name: 'Dotación: Permiso Circulación (SÍ/NO)', category: 'Dotación / Documentos', description: 'Documento disponible' },
  { id: 'dot_impuestoCirculacion', name: 'Dotación: Impuesto Circulación (SÍ/NO)', category: 'Dotación / Documentos', description: 'Documento disponible' },
  { id: 'dot_libroMantenimiento', name: 'Dotación: Libro Mantenimiento (SÍ/NO)', category: 'Dotación / Documentos', description: 'Documento disponible' },
  { id: 'dot_manuales', name: 'Dotación: Manuales (SÍ/NO)', category: 'Dotación / Documentos', description: 'Manuales disponibles' },
  { id: 'dot_llavePrincipal', name: 'Dotación: Llave Principal (SÍ/NO)', category: 'Dotación / Documentos', description: 'Llave principal disponible' },
  { id: 'dot_llaveSecundaria', name: 'Dotación: Llave Secundaria (SÍ/NO)', category: 'Dotación / Documentos', description: 'Llave secundaria disponible' },
  { id: 'dot_llaveAnexa', name: 'Dotación: Llave Anexa (SÍ/NO)', category: 'Dotación / Documentos', description: 'Llave anexa disponible' },
  { id: 'dot_chaleco', name: 'Dotación: Chaleco (SÍ/NO)', category: 'Dotación / Documentos', description: 'Chaleco disponible' },
  { id: 'dot_triangulos', name: 'Dotación: Triángulos (SÍ/NO)', category: 'Dotación / Documentos', description: 'Triángulos disponibles' },
  { id: 'dot_baliza', name: 'Dotación: Baliza (SÍ/NO)', category: 'Dotación / Documentos', description: 'Baliza V16 disponible' },
  { id: 'dot_seguroTodoRiesgo', name: 'Dotación: Seguro Todo Riesgo (SÍ/NO)', category: 'Dotación / Documentos', description: 'Seguro todo riesgo' },
  { id: 'dot_seguroTerceros', name: 'Dotación: Seguro Terceros (SÍ/NO)', category: 'Dotación / Documentos', description: 'Seguro terceros' },
  { id: 'dot_itvVigor', name: 'Dotación: ITV en Vigor (SÍ/NO)', category: 'Dotación / Documentos', description: 'ITV vigente' },

  // Fotos
  { id: 'photos', name: 'Fotos (URLs separadas por coma)', category: 'Fotos', description: 'Gama de URLs de imágenes' },
  { id: 'photo_frontal', name: 'Foto: Frontal', category: 'Fotos', description: 'URL de foto frontal' },
  { id: 'photo_diag_del_der', name: 'Foto: Diagonal Delantera Derecha', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_lat_der', name: 'Foto: Lateral Derecho', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_diag_tras_der', name: 'Foto: Diagonal Trasera Derecha', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_trasera', name: 'Foto: Trasera', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_diag_tras_izq', name: 'Foto: Diagonal Trasera Izquierda', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_lat_izq', name: 'Foto: Lateral Izquierdo', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_diag_del_izq', name: 'Foto: Diagonal Delantera Izquierda', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_rueda_del_izq', name: 'Foto: Rueda/Llanta Delantera Izq.', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_rueda_del_der', name: 'Foto: Rueda/Llanta Delantera Der.', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_rueda_tras_izq', name: 'Foto: Rueda/Llanta Trasera Izq.', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_rueda_tras_der', name: 'Foto: Rueda/Llanta Trasera Der.', category: 'Fotos', description: 'URL de foto' },
  { id: 'photo_km', name: 'Foto: Cuenta Kilómetros', category: 'Fotos', description: 'URL de foto de odómetro' },
  { id: 'photo_tapiceria', name: 'Foto: Tapicería / Interior', category: 'Fotos', description: 'URL de foto interior' },
  { id: 'photo_motor', name: 'Foto: Motor', category: 'Fotos', description: 'URL de foto motor' },
  { id: 'photo_maletero', name: 'Foto: Maletero', category: 'Fotos', description: 'URL de foto maletero' },
  { id: 'photo_techo', name: 'Foto: Techo', category: 'Fotos', description: 'URL de foto techo' },
  { id: 'photo_ficha', name: 'Foto: Ficha Técnica (Frente)', category: 'Fotos', description: 'URL de foto ficha técnica' },
  { id: 'photo_ficha_atras', name: 'Foto: Ficha Técnica (Detrás)', category: 'Fotos', description: 'URL de foto ficha técnica atrás' },
  { id: 'photo_permiso', name: 'Foto: Permiso de Circulación', category: 'Fotos', description: 'URL de foto permiso circulación' },
  { id: 'photo_parabrisas', name: 'Foto: Luna / Parabrisas', category: 'Fotos', description: 'URL de foto parabrisas' },
  { id: 'photo_toshiko', name: 'Foto: Toshiko / Inspección Extra', category: 'Fotos', description: 'URL de foto extra' },
];

const PHOTO_KEY_TO_LABEL: Record<string, string> = {
  photo_frontal: 'Frontal',
  photo_diag_del_der: 'Diagonal Delantera Derecha',
  photo_lat_der: 'Lateral Derecho',
  photo_diag_tras_der: 'Diagonal Trasera Derecha',
  photo_trasera: 'Trasera',
  photo_diag_tras_izq: 'Diagonal Trasera Izquierda',
  photo_lat_izq: 'Lateral Izquierdo',
  photo_diag_del_izq: 'Diagonal Delantera Izquierda',
  photo_rueda_del_izq: 'Rueda/Llanta Delantera Izquierda',
  photo_rueda_del_der: 'Rueda/Llanta Delantera Derecha',
  photo_rueda_tras_izq: 'Rueda/Llanta Trasera Izquierda',
  photo_rueda_tras_der: 'Rueda/Llanta Trasera Derecha',
  photo_km: 'Cuenta Kilómetros',
  photo_tapiceria: 'Tapicería',
  photo_motor: 'Motor',
  photo_maletero: 'Maletero',
  photo_techo: 'Techo',
  photo_ficha: 'Ficha Técnica',
  photo_ficha_atras: 'Ficha Técnica por detrás',
  photo_permiso: 'Permiso de Circulación Delante',
  photo_parabrisas: 'Luna / Parabrisas',
  photo_toshiko: 'Foto Toshiko',
};

export default function ImportModule() {
  const [file, setFile] = useState<File | null>(null);
  const [targetCollection, setTargetCollection] = useState('TASACION');
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1); // 1: Upload, 2: Map, 3: Preview & Import
  const [csvData, setCsvData] = useState<any[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [customFields, setCustomFields] = useState<Array<{ id: string; name: string; category: string; description: string }>>([]);
  const [newCustomFieldName, setNewCustomFieldName] = useState('');
  const [importResult, setImportResult] = useState<{ success: number; errors: number; log: string[] } | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [overrideDuplicates, setOverrideDuplicates] = useState(false);
  const [initialBatchStatus, setInitialBatchStatus] = useState<string>('auto');
  const [users, setUsers] = useState<User[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');

  // Gmail Import state
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailAttachments, setGmailAttachments] = useState<Array<{
    id: string;
    messageId: string;
    filename: string;
    subject: string;
    from: string;
    date: string;
    size: number;
    csvContent: string;
  }>>([]);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [showGmailPanel, setShowGmailPanel] = useState(false);

  const fetchGmailCsvs = async () => {
    setGmailLoading(true);
    setGmailError(null);
    setShowGmailPanel(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/gmail/fetch-csv?q=' + encodeURIComponent('to:apraiviabafer@gmail.com has:attachment'), {
        headers: {
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.attachments)) {
        setGmailAttachments(data.attachments);
        if (data.attachments.length === 0) {
          setGmailError('No se encontraron correos con adjuntos CSV recibidos en apraiviabafer@gmail.com.');
        }
      } else {
        setGmailError(data.error || 'No se pudieron consultar los correos.');
      }
    } catch (err: any) {
      console.error("Error fetching Gmail CSVs:", err);
      setGmailError(err.message || 'Error al conectar con la API de Gmail');
    } finally {
      setGmailLoading(false);
    }
  };

  const handleGoogleSignInForGmail = async () => {
    try {
      setGmailLoading(true);
      setGmailError(null);
      
      const existingGmailApp = typeof getApps === 'function' ? getApps().find(a => a.name === 'GmailSyncApp') : undefined;
      const secondaryApp = existingGmailApp || initializeApp(fbConfig, 'GmailSyncApp');
      const secondaryAuth = getAuth(secondaryApp);
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(secondaryAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        const res = await fetch('/api/gmail/fetch-csv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: credential.accessToken, q: 'to:apraiviabafer@gmail.com has:attachment' })
        });
        const data = await res.json();
        if (data.success && Array.isArray(data.attachments)) {
          setGmailAttachments(data.attachments);
          if (data.attachments.length === 0) {
            setGmailError('No se encontraron adjuntos CSV en los correos recientes.');
          }
        } else {
          setGmailError(data.error || 'No se pudieron consultar los correos con la cuenta seleccionada.');
        }
      } else {
        setGmailError('No se obtuvo el token de acceso de Google.');
      }
    } catch (err: any) {
      console.error("Google Auth error:", err);
      setGmailError(err.message || 'Error al conectar con la cuenta de Google.');
    } finally {
      setGmailLoading(false);
    }
  };

  const handleSelectGmailAttachment = (attachment: { filename: string; csvContent: string }) => {
    setLoading(true);
    // Create a virtual File object for reference display
    const blob = new Blob([attachment.csvContent], { type: 'text/csv' });
    const virtualFile = new File([blob], attachment.filename, { type: 'text/csv' });
    setFile(virtualFile);

    Papa.parse(attachment.csvContent, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        if (results.data.length === 0 || !results.meta.fields) {
          alert('El archivo CSV de Gmail está vacío o no es válido.');
          setLoading(false);
          return;
        }

        const extractedHeaders = results.meta.fields;
        setHeaders(extractedHeaders);
        setCsvData(results.data);

        try {
          const idToken = await auth.currentUser?.getIdToken();
          const response = await fetch('/api/gemini/match-csv', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
            },
            body: JSON.stringify({ 
              headers: extractedHeaders,
              targetFields: allTargetFields.filter(f => f.id !== 'ignore').map(f => ({ id: f.id, name: f.name, description: f.description }))
            })
          });

          if (response.ok) {
            const aiMapping = await response.json();
            const completeMapping: Record<string, string> = {};
            extractedHeaders.forEach(h => {
              completeMapping[h] = aiMapping[h] || 'ignore';
            });
            setMapping(completeMapping);
          } else {
            const fallback: Record<string, string> = {};
            extractedHeaders.forEach(h => { fallback[h] = 'ignore'; });
            setMapping(fallback);
          }
        } catch (error) {
          console.error("Match error:", error);
          const fallback: Record<string, string> = {};
          extractedHeaders.forEach(h => { fallback[h] = 'ignore'; });
          setMapping(fallback);
        }

        setStep(2);
        setLoading(false);
      },
      error: (error: any) => {
        alert(`Error al procesar el adjunto: ${error.message}`);
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const q = query(collection(db, 'users'), orderBy('username'));
        const snap = await getDocs(q);
        const usersList = snap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        } as User));
        setUsers(usersList);
      } catch (err) {
        console.error("Error fetching users in ImportModule:", err);
      }
    };
    fetchUsers();
  }, []);

  // Enum value mappings: { [targetFieldId]: { [rawCsvValue]: systemEnumValue } }
  const [enumTransforms, setEnumTransforms] = useState<Record<string, Record<string, string>>>({});
  // Enum defaults: { [targetFieldId]: systemEnumValue }
  const [enumDefaults, setEnumDefaults] = useState<Record<string, string>>({});

  const allTargetFields = useMemo(() => {
    return [...BASE_TARGET_FIELDS, ...customFields];
  }, [customFields]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  const addCustomField = () => {
    if (!newCustomFieldName.trim()) return;
    const fieldNameClean = newCustomFieldName.trim();
    const fieldId = fieldNameClean.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
    
    // Ensure field is added to customFields if not existing in allTargetFields
    if (!allTargetFields.some(f => f.id === fieldId)) {
      setCustomFields(prev => [
        ...prev,
        {
          id: fieldId,
          name: fieldNameClean,
          category: 'Personalizados',
          description: `Campo personalizado (${fieldNameClean})`
        }
      ]);
    }

    // Automatically try to match this new custom field to a CSV header
    let matchedHeader = headers.find(h => 
      h.toLowerCase().trim() === fieldNameClean.toLowerCase() ||
      h.toLowerCase().replace(/[^a-z0-9]/g, '') === fieldNameClean.toLowerCase().replace(/[^a-z0-9]/g, '')
    );

    // If no exact match, try partial match or unmapped header
    if (!matchedHeader) {
      matchedHeader = headers.find(h => 
        h.toLowerCase().includes(fieldNameClean.toLowerCase()) || 
        fieldNameClean.toLowerCase().includes(h.toLowerCase())
      );
    }

    if (matchedHeader) {
      setMapping(prev => ({ ...prev, [matchedHeader!]: fieldId }));
    } else {
      // Find first unmapped or 'ignore' header
      const firstUnmapped = headers.find(h => mapping[h] === 'ignore' || !mapping[h]);
      if (firstUnmapped) {
        setMapping(prev => ({ ...prev, [firstUnmapped]: fieldId }));
      }
    }

    setNewCustomFieldName('');
  };

  const parseCsvAndMatch = async () => {
    if (!file) return;
    setLoading(true);
    
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        if (results.data.length === 0 || !results.meta.fields) {
          alert('El archivo CSV está vacío o no es válido.');
          setLoading(false);
          return;
        }
        
        const extractedHeaders = results.meta.fields;
        setHeaders(extractedHeaders);
        setCsvData(results.data);

        try {
          const idToken = await auth.currentUser?.getIdToken();
          const response = await fetch('/api/gemini/match-csv', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
            },
            body: JSON.stringify({ 
              headers: extractedHeaders,
              targetFields: allTargetFields.filter(f => f.id !== 'ignore').map(f => ({ id: f.id, name: f.name, description: f.description }))
            })
          });

          if (response.ok) {
            const aiMapping = await response.json();
            const completeMapping: Record<string, string> = {};
            extractedHeaders.forEach(h => {
              completeMapping[h] = aiMapping[h] || 'ignore';
            });
            setMapping(completeMapping);
          } else {
            console.warn("AI match failed, falling back to manual");
            const fallback: Record<string, string> = {};
            extractedHeaders.forEach(h => { fallback[h] = 'ignore'; });
            setMapping(fallback);
          }
        } catch (error) {
          console.error("Match error:", error);
          const fallback: Record<string, string> = {};
          extractedHeaders.forEach(h => { fallback[h] = 'ignore'; });
          setMapping(fallback);
        }

        setStep(2);
        setLoading(false);
      },
      error: (error: any) => {
        alert(`Error al procesar el archivo: ${error.message}`);
        setLoading(false);
      }
    });
  };

  // Identify mapped enum target fields and gather distinct raw values from CSV for each enum field
  const mappedEnumFieldsSummary = useMemo(() => {
    const summary: Array<{
      targetId: string;
      header: string;
      config: EnumConfig;
      uniqueCsvValues: string[];
    }> = [];

    Object.entries(mapping).forEach(([csvHeader, targetId]) => {
      if (targetId && ENUM_CONFIGS[targetId]) {
        const config = ENUM_CONFIGS[targetId];
        const uniqueValsSet = new Set<string>();
        csvData.forEach(row => {
          const raw = String(row[csvHeader] || '').trim();
          if (raw) uniqueValsSet.add(raw);
        });
        summary.push({
          targetId,
          header: csvHeader,
          config,
          uniqueCsvValues: Array.from(uniqueValsSet),
        });
      }
    });

    return summary;
  }, [mapping, csvData]);

  const handleEnumTransformChange = (targetId: string, rawVal: string, systemEnumVal: string) => {
    setEnumTransforms(prev => ({
      ...prev,
      [targetId]: {
        ...(prev[targetId] || {}),
        [rawVal]: systemEnumVal,
      }
    }));
  };

  const handleEnumDefaultChange = (targetId: string, defaultVal: string) => {
    setEnumDefaults(prev => ({
      ...prev,
      [targetId]: defaultVal,
    }));
  };

  const generatePreviewRecord = (row: any) => {
    const record: any = {};
    let marca = '';
    let modelo = '';
    let nombre = '';
    let apellidos = '';

    const photoMap: Record<string, string> = {};
    const dotacionMap: Record<string, boolean> = {};
    const tiresMap: Record<string, number> = {};

    Object.entries(mapping).forEach(([csvHeader, targetField]) => {
      if (targetField === 'ignore' || !row[csvHeader]) return;
      const val = String(row[csvHeader]).trim();
      if (!val) return;

      // Handle Enum fields with enforced transforms
      if (ENUM_CONFIGS[targetField]) {
        const enumConfig = ENUM_CONFIGS[targetField];
        const customTransform = enumTransforms[targetField]?.[val];
        const fallback = enumDefaults[targetField] || enumConfig.defaultValue;

        if (customTransform) {
          record[targetField] = customTransform;
        } else {
          // Auto-fuzzy match
          const matched = enumConfig.options.find(
            opt => opt.value.toLowerCase() === val.toLowerCase() || opt.label.toLowerCase() === val.toLowerCase()
          );
          record[targetField] = matched ? matched.value : fallback;
        }
        return;
      }

      // Handle specific structured fields
      if (targetField === 'marca') {
        marca = val;
      } else if (targetField === 'modelo') {
        modelo = val;
      } else if (targetField === 'client_name') {
        nombre = val;
      } else if (targetField === 'cliente_apellidos') {
        apellidos = val;
      } else if (targetField.startsWith('photo_')) {
        photoMap[targetField] = val;
      } else if (targetField.startsWith('dot_')) {
        const dotKey = targetField.replace('dot_', '');
        dotacionMap[dotKey] = ['si', 'sí', 'true', '1', 'yes', 'ok'].includes(val.toLowerCase());
      } else if (targetField.startsWith('tire_')) {
        const tireKey = targetField.replace('tire_', '');
        tiresMap[tireKey] = Number(val) || 100;
      } else if (['has_iva', 'publish_in_portals', 'tested', 'verified', 'four_x_four', 'carfax_verified', 'bought', 'sold'].includes(targetField)) {
        record[targetField] = ['si', 'sí', 'true', '1', 'yes', 'ok', 'comprado', 'vendido'].includes(val.toLowerCase());
      } else {
        record[targetField] = val;
      }
    });

    if (!record.brand_model && (marca || modelo)) {
      record.brand_model = `${marca} ${modelo}`.trim();
    }
    
    if (nombre || apellidos) {
      record.client_name = `${nombre} ${apellidos}`.trim();
    }

    // Process Photos
    let photoList: PhotoEntry[] = [];
    if (record.photos && typeof record.photos === 'string') {
      const urls = record.photos.split(',').map((url: string) => url.trim()).filter((url: string) => url.length > 0);
      urls.forEach((url, idx) => {
        photoList.push({
          id: idx + 1,
          label: `Foto ${idx + 1}`,
          url,
          isValid: true
        });
      });
    }

    Object.entries(photoMap).forEach(([pKey, pUrl]) => {
      const label = PHOTO_KEY_TO_LABEL[pKey] || 'Foto';
      const existingIdx = photoList.findIndex(p => p.label === label);
      if (existingIdx >= 0) {
        photoList[existingIdx].url = pUrl;
      } else {
        photoList.push({
          id: photoList.length + 1,
          label,
          url: pUrl,
          isValid: true
        });
      }
    });

    record.photos_parsed = photoList;
    record.dotacion_parsed = dotacionMap;
    record.tires_parsed = tiresMap;

    return record;
  };

  const buildAppraisalObject = (parsedData: any, rawRow: any): Appraisal => {
    let finalCreatedAt: any = serverTimestamp();
    if (parsedData.created_at) {
      const parsedDate = new Date(parsedData.created_at);
      if (!isNaN(parsedDate.getTime())) {
        finalCreatedAt = Timestamp.fromDate(parsedDate);
      }
    }

    const valuationPrice = Number(parsedData.valuation || parsedData.finalOffer || parsedData.sale_price) || 0;
    const reconditioningVal = Number(parsedData.reconditioning) || 0;
    const otherExpensesVal = Number(parsedData.otherExpenses) || 0;
    const finalOfferVal = Number(parsedData.finalOffer || parsedData.valuation || parsedData.sale_price) || 0;

    let targetCarType = (parsedData.car_type || targetCollection || 'TASACION').toUpperCase().trim();
    if (targetCarType === 'DEMO' || targetCarType === 'COMPRA_EXTERNA') {
      targetCarType = 'COMPRA';
    }
    if (!['TASACION', 'COMPRA', 'ALD', 'RENTING'].includes(targetCarType)) {
      targetCarType = 'TASACION';
    }

    let currentUid = auth.currentUser?.uid || 'import-system';
    let currentUserName = auth.currentUser?.displayName || auth.currentUser?.email || 'Sistema de Importación';

    // Apply the manually selected seller as default if provided
    if (selectedSellerId) {
      const foundUser = users.find(u => u.id === selectedSellerId);
      if (foundUser) {
        currentUid = foundUser.id;
        currentUserName = foundUser.username || foundUser.email || 'Vendedor Seleccionado';
      }
    }

    // If CSV provides a seller name, let that override
    if (parsedData.user_name) {
      currentUserName = parsedData.user_name;
      // Resolve username to actual user ID if possible
      const foundUserByName = users.find(u => 
        (u.username && u.username.toLowerCase().trim() === parsedData.user_name.toLowerCase().trim()) ||
        (u.email && u.email.toLowerCase().trim() === parsedData.user_name.toLowerCase().trim())
      );
      if (foundUserByName) {
        currentUid = foundUserByName.id;
      }
    }

    let isBought = false;
    let finalStatus = parsedData.status || 'pendiente_tasar';

    if (initialBatchStatus === 'comprado') {
      isBought = true;
      finalStatus = 'comprado';
    } else if (initialBatchStatus === 'vendido') {
      isBought = true;
      finalStatus = 'vendido';
    } else if (initialBatchStatus === 'tasado') {
      finalStatus = 'tasado';
    } else if (initialBatchStatus === 'pendiente_tasar') {
      finalStatus = 'pendiente_tasar';
    } else {
      if (targetCarType === 'COMPRA' || targetCarType === 'DEMO' || targetCarType === 'COMPRA_EXTERNA') {
        isBought = true;
        finalStatus = 'comprado';
      }

      if (parsedData.bought || parsedData.status === 'comprado' || String(parsedData.status).toLowerCase() === 'comprado') {
        isBought = true;
        if (finalStatus !== 'vendido') {
          finalStatus = 'comprado';
        }
      }

      if (parsedData.sold || parsedData.status === 'vendido' || String(parsedData.status).toLowerCase() === 'vendido') {
        isBought = true;
        finalStatus = 'vendido';
      }
    }

    const boughtDate = parsedData.bought_date || (isBought ? new Date().toISOString().split('T')[0] : '');

    const baseObj: any = {
      user_id: currentUid,
      userId: currentUid,
      user_name: currentUserName,
      username: currentUserName,
      client_name: parsedData.client_name || 'Desconocido',
      client_phone: parsedData.client_phone || '000000000',
      client_email: parsedData.client_email || '',
      client_dni: parsedData.client_dni || '',
      interested_in: parsedData.interested_in || '',
      plate: parsedData.plate || 'S/M',
      brand_model: String(parsedData.brand_model || 'Desconocido').substring(0, 100),
      trim_level: parsedData.trim_level || '',
      jato_id: parsedData.jato_id || '',
      km: Number(parsedData.km) || 0,
      fuel: parsedData.fuel || 'Gasolina',
      reg_date: parsedData.reg_date || new Date().toISOString(),
      vin: parsedData.vin || '',
      has_iva: parsedData.has_iva ?? false,
      bought: isBought,
      bought_date: boughtDate,
      tested: parsedData.tested ?? false,
      verified: parsedData.verified ?? false,
      publish_in_portals: parsedData.publish_in_portals ?? false,
      katashiko: parsedData.katashiko || '',
      location: parsedData.location || '',
      carroceria: parsedData.carroceria || '',
      color: parsedData.color || '',
      interior: parsedData.interior || '',
      transmission: parsedData.transmission || 'Manual',
      gears: parsedData.gears || '',
      cv: parsedData.cv || '',
      engine_cc: parsedData.engine_cc || '',
      motor: parsedData.motor || '',
      doors: parsedData.doors || '',
      seats: parsedData.seats || '',
      source: parsedData.source || 'Importación Manual',
      itv_date: parsedData.itv_date || '',
      vehicle_condition: parsedData.vehicle_condition || 'Vehiculo Ocasion',
      portal_status: parsedData.portal_status || 'No Visible',
      car_type: targetCarType,
      status: finalStatus,
      appraiser_name: parsedData.appraiser_name || '',
      car_features: {
        jato_id: parsedData.jato_id || '',
        color: parsedData.color || '',
        transmission: parsedData.transmission || '',
        doors: parsedData.doors || '',
        seats: parsedData.seats || '',
        cv: parsedData.cv || '',
        power: parsedData.cv || '',
        engine_size: parsedData.engine_cc || '',
        motor: parsedData.motor || '',
        gears: parsedData.gears || '',
        bodytype: parsedData.carroceria || '',
        interior_material: parsedData.interior || '',
        environmental_badge: parsedData.dgt_label || '',
        warranty: parsedData.warranty || 'Garantía Oficial',
        financed_price: Number(parsedData.financed_price) || 0,
        promotions: parsedData.finance_discount || '',
        price: valuationPrice,
        is_4x4: parsedData.four_x_four ?? false,
        medio: parsedData.medio || '',
        motivo_venta: parsedData.motivo_venta || '',
        cuando_venderia: parsedData.cuando_venderia || '',
      },
      valuation_data: {
        reconditioning: reconditioningVal,
        otherExpenses: otherExpensesVal,
        finalOffer: finalOfferVal,
        observations: parsedData.observations || '',
      },
      checklist: {
        mechanical: {},
        bodywork: {},
        observations: parsedData.observations || '',
        tires: {
          frontLeft: parsedData.tires_parsed?.fl ?? 100,
          frontRight: parsedData.tires_parsed?.fr ?? 100,
          rearLeft: parsedData.tires_parsed?.rl ?? 100,
          rearRight: parsedData.tires_parsed?.rr ?? 100,
        }
      },
      dotacion: {
        fichaTecnica: parsedData.dotacion_parsed?.fichaTecnica ?? false,
        permisoCirculacion: parsedData.dotacion_parsed?.permisoCirculacion ?? false,
        impuestoCirculacion: parsedData.dotacion_parsed?.impuestoCirculacion ?? false,
        libroMantenimiento: parsedData.dotacion_parsed?.libroMantenimiento ?? false,
        manuales: parsedData.dotacion_parsed?.manuales ?? false,
        llavePrincipal: parsedData.dotacion_parsed?.llavePrincipal ?? false,
        llaveSecundaria: parsedData.dotacion_parsed?.llaveSecundaria ?? false,
        llaveAnexa: parsedData.dotacion_parsed?.llaveAnexa ?? false,
        chaleco: parsedData.dotacion_parsed?.chaleco ?? false,
        triangulos: parsedData.dotacion_parsed?.triangulos ?? false,
        baliza: parsedData.dotacion_parsed?.baliza ?? false,
        seguroTodoRiesgo: parsedData.dotacion_parsed?.seguroTodoRiesgo ?? false,
        seguroTerceros: parsedData.dotacion_parsed?.seguroTerceros ?? false,
        itvVigor: parsedData.dotacion_parsed?.itvVigor ?? false,
      },
      photos: parsedData.photos_parsed || [],
      signatures: {},
      pvp_contado: parsedData.pvp_contado ? Number(parsedData.pvp_contado) : (parsedData.sale_price ? Number(parsedData.sale_price) : undefined),
      sale_price: parsedData.pvp_contado ? Number(parsedData.pvp_contado) : (parsedData.sale_price ? Number(parsedData.sale_price) : undefined),
      created_at: finalCreatedAt,
      updated_at: serverTimestamp(),
      imported: true
    };

    // Collect custom/extra fields mapped in parsedData
    const customFieldsObj: Record<string, any> = {};
    const knownInternalKeys = new Set([
      'photos_parsed', 'dotacion_parsed', 'tires_parsed', 'carfax_verified', 'bought', 'sold', 'bought_date',
      'client_name', 'client_phone', 'client_email', 'client_dni', 'interested_in',
      'plate', 'brand_model', 'trim_level', 'jato_id', 'km', 'fuel', 'reg_date', 'vin',
      'has_iva', 'tested', 'verified', 'publish_in_portals', 'katashiko',
      'location', 'carroceria', 'color', 'interior', 'transmission', 'gears',
      'cv', 'engine_cc', 'motor', 'doors', 'seats', 'source', 'itv_date', 'vehicle_condition',
      'portal_status', 'car_type', 'status', 'user_name',
      'appraiser_name', 'medio', 'motivo_venta', 'cuando_venderia', 'valuation',
      'reconditioning', 'otherExpenses', 'finalOffer', 'observations', 'sale_price', 'pvp_contado',
      'financed_price', 'finance_discount', 'warranty', 'four_x_four', 'photos', 'created_at'
    ]);

    Object.keys(parsedData).forEach((key) => {
      if (!knownInternalKeys.has(key) && parsedData[key] !== undefined && parsedData[key] !== '') {
        baseObj[key] = parsedData[key];
        customFieldsObj[key] = parsedData[key];
        baseObj.car_features[key] = parsedData[key];
      }
    });

    if (Object.keys(customFieldsObj).length > 0) {
      baseObj.custom_fields = customFieldsObj;
    }

    const isAyvensOrAld = targetCarType === 'ALD' ||
      mencionaAyvens(parsedData.client_name) ||
      String(parsedData.supplier || '').toLowerCase().includes('ayvens') ||
      String(parsedData.source || '').toLowerCase().includes('ayvens');

    if (isAyvensOrAld) {
      baseObj.estado_venta = 'En venta';
      baseObj.portal_status = 'Visible';
      baseObj.status = 'comprado';
      baseObj.bought = true;
      baseObj.fecha_cambio_estado_venta = new Date().toISOString().split('T')[0];
      baseObj.persona_cambio_estado_venta = auth.currentUser?.displayName || auth.currentUser?.email || 'Sistema de Importación';
    }

    if (parsedData.carfax_verified) {
      baseObj.carfax_data = {
        summary: 'Informe CarFax verificado',
        updated_at: new Date().toISOString()
      };
    }

    // Recursively strip undefined properties to prevent Firestore addDoc errors
    const cleanFirestoreObject = (obj: any): any => {
      if (obj === null || obj === undefined) return null;
      if (typeof obj !== 'object') return obj;
      if (obj instanceof Date) return obj;
      if (obj.constructor && obj.constructor.name !== 'Object' && obj.constructor.name !== 'Array') return obj;
      
      if (Array.isArray(obj)) {
        return obj.filter(item => item !== undefined).map(cleanFirestoreObject);
      }

      const cleanObj: Record<string, any> = {};
      for (const [key, val] of Object.entries(obj)) {
        if (val !== undefined) {
          const cleaned = cleanFirestoreObject(val);
          if (cleaned !== undefined) {
            cleanObj[key] = cleaned;
          }
        }
      }
      return cleanObj;
    };

    return cleanFirestoreObject(baseObj) as any;
  };

  const executeImport = async () => {
    setLoading(true);
    const result = { success: 0, errors: 0, log: [] as string[] };
    const appraisalsRef = collection(db, COLLECTION_APPRAISALS);
    const vehiclesRef = collection(db, COLLECTION_VEHICLES);

    // Fetch existing across both `vehicles` and `appraisals` for deduplication/overwrite by plate and VIN
    const existingPlateDocs = new Map<string, { id: string; col: string }>();
    const existingVinDocs = new Map<string, { id: string; col: string }>();
    const existingData = new Map<string, any>();
    try {
      const [vehiclesSnap, appraisalsSnap] = await Promise.all([
        getDocs(vehiclesRef).catch(() => ({ forEach: () => {} } as any)),
        getDocs(appraisalsRef).catch(() => ({ forEach: () => {} } as any)),
      ]);
      // Prioritize vehicles first on plate/vin match
      appraisalsSnap.forEach((docSnap: any) => {
        const d = docSnap.data();
        existingData.set(`${COLLECTION_APPRAISALS}:${docSnap.id}`, d);
        if (d.plate) existingPlateDocs.set(d.plate.toUpperCase().trim(), { id: docSnap.id, col: COLLECTION_APPRAISALS });
        if (d.vin) existingVinDocs.set(d.vin.toUpperCase().trim(), { id: docSnap.id, col: COLLECTION_APPRAISALS });
      });
      vehiclesSnap.forEach((docSnap: any) => {
        const d = docSnap.data();
        existingData.set(`${COLLECTION_VEHICLES}:${docSnap.id}`, d);
        if (d.plate) existingPlateDocs.set(d.plate.toUpperCase().trim(), { id: docSnap.id, col: COLLECTION_VEHICLES });
        if (d.vin) existingVinDocs.set(d.vin.toUpperCase().trim(), { id: docSnap.id, col: COLLECTION_VEHICLES });
      });
    } catch (e) {
      console.error("Failed to fetch existing for dedup:", e);
    }

    for (let i = 0; i < csvData.length; i++) {
      const row = csvData[i];
      try {
        const parsedData = generatePreviewRecord(row);
        
        const plate = (parsedData.plate || '').toUpperCase().trim();
        const vin = (parsedData.vin || '').toUpperCase().trim();

        let existingEntry: { id: string; col: string } | undefined = undefined;

        if (plate && plate !== 'S/M' && existingPlateDocs.has(plate)) {
          existingEntry = existingPlateDocs.get(plate);
        } else if (vin && existingVinDocs.has(vin)) {
          existingEntry = existingVinDocs.get(vin);
        }

        const appraisalObj = buildAppraisalObject(parsedData, row);
        const isVehicleRow = ['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD'].includes(appraisalObj.car_type || '');
        const targetCol = isVehicleRow ? COLLECTION_VEHICLES : COLLECTION_APPRAISALS;
        appraisalObj.entity_type = isVehicleRow ? 'vehiculo' : 'tasacion';

        if (existingEntry) {
          if (!overrideDuplicates) {
            result.errors++;
            result.log.push(`Fila ${i + 1}: Duplicado detectado (${plate || vin}). Activa "Sobrescribir si ya existe" para actualizar.`);
            continue;
          } else {
            // Overwrite mode in the target entity collection
            const overwriteCol = existingEntry.col === COLLECTION_VEHICLES ? COLLECTION_VEHICLES : targetCol;
            const prevData = existingData.get(`${overwriteCol}:${existingEntry.id}`) || existingData.get(`${existingEntry.col}:${existingEntry.id}`);
            await setDoc(doc(db, overwriteCol, existingEntry.id), normalizarTextosVehiculo(conHistoricoDeSociedad(prevData, appraisalObj, { id: 'system', nombre: `Sistema: importación de ${auth.currentUser?.email || 'Excel'}` })), { merge: true });
            result.success++;
            result.log.push(`Fila ${i + 1}: Registro sobrescrito/actualizado (${plate || vin})`);
            continue;
          }
        }

        if (appraisalObj.car_type === 'ALD') {
          appraisalObj.estado_venta = 'En venta';
          appraisalObj.portal_status = 'Visible';
          appraisalObj.fecha_cambio_estado_venta = new Date().toISOString().split('T')[0];
          appraisalObj.persona_cambio_estado_venta = auth.currentUser?.displayName || auth.currentUser?.email || 'Sistema de Importación';
        }
        const targetRef = isVehicleRow ? vehiclesRef : appraisalsRef;
        const newDocRef = await addDoc(targetRef, normalizarTextosVehiculo(appraisalObj));
        
        if (plate && plate !== 'S/M') existingPlateDocs.set(plate, { id: newDocRef.id, col: targetCol });
        if (vin) existingVinDocs.set(vin, { id: newDocRef.id, col: targetCol });

        result.success++;
      } catch (err: any) {
        console.error(`Error importing row ${i + 1}:`, err);
        result.errors++;
        result.log.push(`Fila ${i + 1}: ${err.message}`);
      }
    }

    setImportResult(result);
    setLoading(false);
  };

  const reset = () => {
    setFile(null);
    setStep(1);
    setCsvData([]);
    setHeaders([]);
    setMapping({});
    setEnumTransforms({});
    setEnumDefaults({});
    setInitialBatchStatus('auto');
    setImportResult(null);
  };

  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mb-8 mt-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3 text-toyota-red">
          <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
            <Database size={22} />
          </div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Importación de Datos Avanzada</h2>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Carga masiva, mapeo de enums y control de duplicados</p>
          </div>
        </div>
        
        {step > 1 && !importResult && (
          <button onClick={reset} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={20} />
          </button>
        )}
      </div>

      {step === 1 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase mb-2 block">Destino de la Carga</label>
              <select 
                className="input-field w-full px-4 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red transition-all outline-none font-semibold text-gray-800" 
                value={targetCollection}
                onChange={(e) => setTargetCollection(e.target.value)}
              >
                <option value="TASACION">Tasaciones</option>
                <option value="COMPRA">Compras</option>
                <option value="ALD">Stock</option>
              </select>
              <p className="text-xs text-gray-400 mt-2">
                Todos los vehículos cargados se clasificarán automáticamente en la pestaña seleccionada.
              </p>
            </div>

            <div>
              <label htmlFor="initialBatchStatus" className="text-xs font-bold text-gray-500 uppercase mb-2 block">Estado de Compra / Venta</label>
              <select 
                id="initialBatchStatus"
                className="input-field w-full px-4 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red transition-all outline-none font-semibold text-gray-800" 
                value={initialBatchStatus}
                onChange={(e) => setInitialBatchStatus(e.target.value)}
              >
                <option value="auto">Automático (Según CSV o Destino)</option>
                <option value="comprado">Marcar Lote como COMPRADOS</option>
                <option value="vendido">Marcar Lote como VENDIDOS</option>
                <option value="tasado">Marcar Lote como TASADOS</option>
                <option value="pendiente_tasar">Marcar Lote como PENDIENTES</option>
              </select>
              <p className="text-xs text-gray-400 mt-2">
                Establece si los vehículos se cargan como comprados o vendidos directamente.
              </p>
            </div>

            <div>
              <label htmlFor="selectedSeller" className="text-xs font-bold text-gray-500 uppercase mb-2 block">Vendedor Asignado</label>
              <select 
                id="selectedSeller"
                className="input-field w-full px-4 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red transition-all outline-none font-semibold text-gray-800" 
                value={selectedSellerId}
                onChange={(e) => setSelectedSellerId(e.target.value)}
              >
                <option value="">-- Usuario actual ({auth.currentUser?.displayName || auth.currentUser?.email || 'Tú'}) --</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.username || u.email || u.id} ({u.role || 'usuario'})
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-2">
                Vendedor asignado a los vehículos si no viene especificado en la columna del CSV.
              </p>
            </div>
            
            <div>
              <label className="text-xs font-bold text-gray-500 uppercase mb-2 block font-semibold text-gray-700">Archivo CSV</label>
              <div className="relative">
                <input 
                  type="file" 
                  accept=".csv"
                  onChange={handleFileUpload}
                  className="hidden"
                  id="csv-upload"
                />
                <label 
                  htmlFor="csv-upload"
                  className={`w-full flex items-center justify-center gap-2 py-3 px-4 border-2 border-dashed rounded-xl cursor-pointer transition-all ${
                    file ? 'border-toyota-red/50 bg-red-50/50 text-toyota-red' : 'border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 hover:border-gray-300'
                  }`}
                >
                  <FileSpreadsheet size={24} className={file ? "text-toyota-red" : "text-gray-400"} />
                  <span className="font-semibold text-sm">
                    {file ? file.name : "Seleccionar archivo .CSV"}
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-amber-50/80 border border-amber-200/80 p-3 rounded-xl">
            <input
              type="checkbox"
              id="overrideDuplicatesStep1"
              checked={overrideDuplicates}
              onChange={(e) => setOverrideDuplicates(e.target.checked)}
              className="w-4 h-4 text-toyota-red rounded border-gray-300 focus:ring-toyota-red cursor-pointer shrink-0"
            />
            <label htmlFor="overrideDuplicatesStep1" className="text-xs font-semibold text-amber-900 cursor-pointer select-none">
              Sobrescribir / Actualizar vehículos duplicados si ya existen en la base de datos (por Matrícula o Bastidor)
            </label>
          </div>

          <div className="flex justify-end pt-4 border-t border-gray-100">
            <button 
              onClick={parseCsvAndMatch}
              disabled={!file || loading}
              className="btn-primary flex items-center gap-2"
            >
              {loading ? <Loader2 className="animate-spin" size={18} /> : <Sparkles size={18} />}
              Mapear Columnas e Importar (IA)
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-sm flex items-start gap-3">
            <Sparkles className="shrink-0 mt-0.5 text-blue-600" size={18} />
            <div>
              <p className="font-semibold mb-1">Emparejamiento Inteligente Completado</p>
              <p className="text-blue-700/80">Revisa la correspondencia de las columnas. Se han clasificado todos los campos por categoría. Puedes mapear campos enum y crear campos personalizados.</p>
            </div>
          </div>

          {/* Add custom field row */}
          <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-200 flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-gray-600 uppercase flex items-center gap-1">
              <Plus size={14} /> Añadir Campo Personalizado:
            </span>
            <input
              type="text"
              placeholder="Ej: Código Proveedor, ID Externo..."
              value={newCustomFieldName}
              onChange={(e) => setNewCustomFieldName(e.target.value)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white outline-none focus:ring-2 focus:ring-toyota-red/20"
            />
            <button
              onClick={addCustomField}
              disabled={!newCustomFieldName.trim()}
              className="px-3 py-1.5 bg-gray-900 text-white font-bold text-xs rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              Añadir al Mapeo
            </button>
          </div>

          <div className="max-h-[380px] overflow-y-auto border border-gray-200 rounded-xl">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-500 uppercase bg-gray-50 sticky top-0 z-10 shadow-sm">
                <tr>
                  <th className="px-4 py-3 border-b border-gray-200">Columna CSV</th>
                  <th className="px-4 py-3 border-b border-gray-200">Ejemplo Dato (Fila 1)</th>
                  <th className="px-4 py-3 border-b border-gray-200">Campo Destino en Sistema</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {headers.map((header) => (
                  <tr key={header} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-semibold text-gray-700">{header}</td>
                    <td className="px-4 py-3 text-gray-500 truncate max-w-[200px]" title={String(csvData[0][header])}>
                      {String(csvData[0][header] || '-')}
                    </td>
                    <td className="px-4 py-3">
                      <select 
                        className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white focus:ring-2 focus:ring-toyota-red/20 outline-none font-semibold text-gray-800"
                        value={mapping[header] || 'ignore'}
                        onChange={(e) => setMapping({ ...mapping, [header]: e.target.value })}
                      >
                        {allTargetFields.map(f => (
                          <option key={f.id} value={f.id}>
                            {f.category ? `[${f.category}] ` : ''}{f.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Enforce Enum Values Panel */}
          {mappedEnumFieldsSummary.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-4">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <SlidersHorizontal size={18} className="text-amber-700" />
                Transformación y Reglas de Enums (Enforce Enum Values)
              </div>
              <p className="text-xs text-amber-800/80">
                Los siguientes campos requieren valores exactos del sistema. Mapea los textos que vienen en tu CSV a la opción oficial correspondiente:
              </p>

              <div className="space-y-4">
                {mappedEnumFieldsSummary.map(({ targetId, header, config, uniqueCsvValues }) => (
                  <div key={targetId} className="bg-white p-3.5 rounded-lg border border-amber-200 shadow-sm space-y-3">
                    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-gray-100 pb-2">
                      <span className="font-bold text-xs text-gray-900">
                        {config.label} <span className="font-normal text-gray-500">(Columna CSV: <strong className="text-gray-800">{header}</strong>)</span>
                      </span>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-gray-500 font-medium">Valor por defecto (Fallback):</span>
                        <select
                          className="px-2 py-1 border border-gray-200 rounded text-xs bg-gray-50 focus:bg-white font-semibold text-gray-700"
                          value={enumDefaults[targetId] || config.defaultValue}
                          onChange={(e) => handleEnumDefaultChange(targetId, e.target.value)}
                        >
                          {config.options.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label} ({opt.value})</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {uniqueCsvValues.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {uniqueCsvValues.map(rawVal => {
                          const currentTransform = enumTransforms[targetId]?.[rawVal] || 
                            (config.options.find(o => o.value.toLowerCase() === rawVal.toLowerCase() || o.label.toLowerCase() === rawVal.toLowerCase())?.value || config.defaultValue);

                          return (
                            <div key={rawVal} className="flex items-center justify-between gap-2 bg-gray-50 px-2.5 py-1.5 rounded border border-gray-100">
                              <span className="text-xs text-gray-700 font-medium truncate max-w-[150px]" title={rawVal}>
                                "{rawVal}"
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] text-gray-400 uppercase font-bold">➔</span>
                                <select
                                  className="px-2 py-1 border border-gray-200 rounded text-xs bg-white font-semibold text-toyota-red outline-none"
                                  value={currentTransform}
                                  onChange={(e) => handleEnumTransformChange(targetId, rawVal, e.target.value)}
                                >
                                  {config.options.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 italic">No se detectaron valores distintos en esta columna.</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-between pt-4 border-t border-gray-100">
            <button 
              onClick={() => setStep(1)}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 font-bold transition-all"
            >
              Volver
            </button>
            <button 
              onClick={() => setStep(3)}
              className="btn-primary flex items-center gap-2"
            >
              Ver Vista Previa
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && !importResult && (
        <div className="space-y-6">
          <div className="bg-gray-50 rounded-xl p-6 border border-gray-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Database size={18} className="text-gray-500" />
                Vista Previa Resumida (Fila 1)
              </h3>
              <button
                onClick={() => setShowPreviewModal(true)}
                className="text-xs bg-emerald-600 text-white px-3 py-1.5 rounded-lg font-bold hover:bg-emerald-700 flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Database size={14} /> Ver en Pop-up (Detalle Completo Ficha)
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {Object.entries(generatePreviewRecord(csvData[0])).map(([key, value]) => {
                if (['photos_parsed', 'dotacion_parsed', 'tires_parsed'].includes(key)) return null;
                const fieldName = allTargetFields.find(f => f.id === key)?.name || key;
                return (
                  <div key={key} className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
                    <p className="text-[10px] uppercase font-bold text-gray-400 mb-1">{fieldName}</p>
                    <p className="text-sm font-semibold text-gray-800 truncate" title={String(value)}>{String(value) || '-'}</p>
                  </div>
                );
              })}
            </div>
            
            <div className="mt-6 pt-4 border-t border-gray-200 flex flex-wrap justify-between items-center gap-4">
              <p className="text-sm text-gray-600">
                Se importarán <strong className="text-gray-900">{csvData.length}</strong> registros como <strong>{targetCollection}</strong>.
              </p>
              <label className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={overrideDuplicates}
                  onChange={(e) => setOverrideDuplicates(e.target.checked)}
                  className="w-4 h-4 text-toyota-red rounded border-gray-300 focus:ring-toyota-red cursor-pointer shrink-0"
                />
                <span className="text-xs font-bold text-amber-900">
                  Sobrescribir / Actualizar si ya existe en BBDD
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-gray-100">
            <button 
              onClick={() => setStep(2)}
              disabled={loading}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 font-bold transition-all disabled:opacity-50"
            >
              Modificar Mapeo
            </button>
            <button 
              onClick={executeImport}
              disabled={loading}
              className="btn-primary flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
            >
              {loading ? (
                <Loader2 className="animate-spin" size={18} />
              ) : (
                <Upload size={18} />
              )}
              Confirmar e Importar ({csvData.length})
            </button>
          </div>
        </div>
      )}

      {importResult && (
        <div className="space-y-6">
          <div className="flex flex-col items-center justify-center p-8 bg-gray-50 rounded-2xl border border-gray-100">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-4">
              <CheckCircle2 size={32} />
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">Importación Finalizada</h3>
            <div className="flex gap-6 mt-4">
              <div className="text-center">
                <p className="text-3xl font-black text-emerald-600">{importResult.success}</p>
                <p className="text-xs font-bold text-gray-500 uppercase mt-1">Importados</p>
              </div>
              <div className="text-center">
                <p className={`text-3xl font-black ${importResult.errors > 0 ? 'text-red-500' : 'text-gray-400'}`}>{importResult.errors}</p>
                <p className="text-xs font-bold text-gray-500 uppercase mt-1">Errores / Duplicados</p>
              </div>
            </div>
          </div>

          {importResult.errors > 0 && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl text-sm border border-red-100">
              <p className="font-bold mb-2">Detalles de errores / duplicados desestimados:</p>
              <ul className="list-disc pl-5 space-y-1 text-xs opacity-80 max-h-32 overflow-y-auto">
                {importResult.log.map((log, i) => (
                  <li key={i}>{log}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-center pt-4">
            <button onClick={reset} className="btn-primary">
              Realizar nueva importación
            </button>
          </div>
        </div>
      )}

      {showPreviewModal && csvData.length > 0 && (
        <AppraisalDetailsModal
          onClose={() => setShowPreviewModal(false)}
          user={auth.currentUser as any}
          onUpdate={() => {}}
          appraisal={buildAppraisalObject(generatePreviewRecord(csvData[0]), csvData[0])}
        />
      )}
    </section>
  );
}
