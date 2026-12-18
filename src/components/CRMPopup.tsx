import React, { useState, useEffect } from 'react';
import { completarCambiosReserva, mensajeReservaIncoherente } from '../lib/reserva';
import { motion } from 'motion/react';
import { X, Send, Database, Truck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Appraisal, User as UserType } from '../types';
import PurchaseLogisticsForm from './PurchaseLogisticsForm';
import { db } from '../lib/firebase';
import { doc, getDoc, updateDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { calcularPrecioFinanciado, precioFinanciadoALD, esCochePropioComprado } from '../lib/precios';
import { esCompraEfectiva } from '../lib/compra';
import { normalizarTextosVehiculo } from '../lib/textoVehiculo';
import { errorMatriculaStock } from '../services/matriculaStock';
import {
  buildVehicleDocFromAppraisal,
  COLLECTION_APPRAISALS,
  COLLECTION_VEHICLES,
  getEntityCollection,
} from '../lib/entityModel';
import { convertAppraisalToVehicleApi } from '../services/appraisalsApi';
import SelectCatalogo from './SelectCatalogo';
import { 
  DEFAULT_SOCIEDADES, 
  DEFAULT_ORIGENES, 
  DEFAULT_ESTADOS_COCHE, 
  DEFAULT_UBICACIONES, 
  DEFAULT_ESTADOS_VENTA, 
  getCatalogItems 
} from '../services/catalogService';

export interface CRMPopupProps {
  isOpen: boolean;
  onClose: () => void;
  appraisal: Appraisal;
  catalogs?: {
    sociedades: {id: string; name: string}[];
    origenes: {id: string; name: string}[];
    estados_coche: {id: string; name: string}[];
    ubicaciones: {id: string; name: string}[];
    estados_venta: {id: string; name: string}[];
    tipo_entrada?: {id: string; name: string}[];
  };
  usersMap?: Record<string, string>;
  usersRolesMap?: Record<string, string>;
  user?: UserType | null;
  onSave?: (updatedData: Partial<Appraisal>) => void | Promise<void>;
}


import { PLANTILLAS_ARGUMENTO as DEFAULT_BRAND_ARGUMENTS } from '../lib/argumentosVenta';

const getInitialBrand = (brand_model: string) => {
  const lower = (brand_model || '').toLowerCase();
  if (lower.includes('toyota')) return 'Toyota';
  if (lower.includes('lexus')) return 'Lexus';
  return 'Otros';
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

export default function CRMPopup({ 
  isOpen, 
  onClose, 
  appraisal, 
  catalogs: propCatalogs, 
  usersMap: propUsersMap,
  usersRolesMap: propUsersRolesMap, 
  user, 
  onSave 
}: CRMPopupProps) {
  const initialBrand = getInitialBrand(appraisal?.brand_model || '');
  
  const [catalogsData, setCatalogsData] = useState<{
    sociedades: {id: string; name: string}[];
    origenes: {id: string; name: string}[];
    estados_coche: {id: string; name: string}[];
    ubicaciones: {id: string; name: string}[];
    estados_venta: {id: string; name: string}[];
  }>({
    sociedades: propCatalogs?.sociedades?.length ? propCatalogs.sociedades : DEFAULT_SOCIEDADES.map(s => ({ id: s, name: s })),
    origenes: propCatalogs?.origenes?.length ? propCatalogs.origenes : DEFAULT_ORIGENES.map(s => ({ id: s, name: s })),
    estados_coche: propCatalogs?.estados_coche?.length ? propCatalogs.estados_coche : DEFAULT_ESTADOS_COCHE.map(s => ({ id: s, name: s })),
    ubicaciones: propCatalogs?.ubicaciones?.length ? propCatalogs.ubicaciones : DEFAULT_UBICACIONES.map(s => ({ id: s, name: s })),
    estados_venta: propCatalogs?.estados_venta?.length ? propCatalogs.estados_venta : DEFAULT_ESTADOS_VENTA.map(s => ({ id: s, name: s })),
  });

  const [availableUsers, setAvailableUsers] = useState<Record<string, string>>(propUsersMap || {});

  const [formData, setFormData] = useState<any>({
    tipo: appraisal?.car_type || 'TASACION',
    marca: appraisal?.brand_model?.split(' ')[0] || '',
    modelo: appraisal?.brand_model?.split(' ').slice(1).join(' ') || '',
    version: appraisal?.trim_level || '',
    jato_id: appraisal?.jato_id || '',
    bastidor: appraisal?.vin || '',
    matricula: appraisal?.plate || '',
    ubicacion: appraisal?.ubicacion || appraisal?.location || 'Toyota_Burgos',
    ud_public: appraisal?.username || '',
    precio_venta: appraisal?.pvp_contado || appraisal?.sale_price || (esCochePropioComprado(appraisal) ? 0 : appraisal?.valuation_data?.finalOffer) || 0,
    iva_portales: appraisal?.has_iva ? 'SI' : 'NO',
    precio_financiado: precioFinanciadoALD(appraisal) ?? calcularPrecioFinanciado(appraisal?.pvp_contado || appraisal?.sale_price || (esCochePropioComprado(appraisal) ? 0 : appraisal?.valuation_data?.finalOffer) || 0, appraisal?.descuento_financiacion) ?? 0,
    promociones: (appraisal as any)?.promociones || '',
    fecha_matri: appraisal?.reg_date || '',
    es_4x4: (appraisal as any)?.es_4x4 || 'NO',
    carroceria: (appraisal as any)?.carroceria || 'BERLINA',
    color: appraisal?.color || '',
    interior: appraisal?.interior || '',
    cambio: appraisal?.transmission || 'MANUAL',
    marchas: cleanIntegerSpec(appraisal?.gears) || '',
    cv: cleanIntegerSpec(appraisal?.cv) || '',
    cilindrada: cleanIntegerSpec(appraisal?.engine_cc) || '',
    motor: (appraisal as any)?.motor || appraisal?.car_features?.motor || '',
    puertas: cleanIntegerSpec(appraisal?.doors) || '5',
    plazas: cleanIntegerSpec(appraisal?.seats) || '5',
    kms: appraisal?.km || 0,
    combustible: appraisal?.fuel || '',
    procedencia: appraisal?.source || '',
    fecha_itv: appraisal?.itv_date || '',
    etiqueta: appraisal?.car_features?.environmental_badge || appraisal?.etiqueta || 'C',
    estado: (appraisal as any)?.estado || 'Pendiente',
    garantia: appraisal?.car_features?.warranty || appraisal?.garantia || '',
    carfax: (appraisal as any)?.carfax || 'NO',
    client_dni: appraisal?.client_dni || '',
    argumento_marca: initialBrand,
    argumento: DEFAULT_BRAND_ARGUMENTS[initialBrand] || '',

    // Compra / Logística fields
    sociedad: appraisal?.sociedad || '',
    fecha_factura: appraisal?.fecha_factura || '',
    fecha_entrada: appraisal?.fecha_entrada || (esCompraEfectiva(appraisal?.tipo_compra) ? new Date().toISOString().split('T')[0] : ''),
    fecha_pago: appraisal?.fecha_pago || '',
    fecha_creacion: appraisal?.fecha_creacion || new Date().toISOString().split('T')[0],
    tipo_compra: appraisal?.tipo_compra || 'Efectiva',
    tipo_iva: appraisal?.tipo_iva || '',
    tipo_vo: appraisal?.tipo_vo || '',
    iva: appraisal?.iva !== undefined ? appraisal.iva : (appraisal?.has_iva ? 21 : undefined),
    precio_compra_entrada: appraisal?.precio_compra_entrada || '',
    gastos_cuotas_seguros: appraisal?.gastos_cuotas_seguros || '',
    peritacion_danos:
      appraisal?.peritacion_danos !== undefined &&
      appraisal?.peritacion_danos !== null &&
      String(appraisal.peritacion_danos) !== ''
        ? appraisal.peritacion_danos
        : (() => {
            const sum =
              (Number(appraisal?.valuation_data?.reconditioning) || 0) +
              (Number(appraisal?.valuation_data?.otherExpenses) || 0);
            return sum > 0 ? sum : '';
          })(),
    reacond: appraisal?.reacond ?? '',
    imp_vales: appraisal?.imp_vales ?? '',
    impuesto_matriculacion: appraisal?.impuesto_matriculacion ?? '',
    franquicias: appraisal?.franquicias ?? '',
    valor_tasacion:
      appraisal?.valor_tasacion !== undefined &&
      appraisal?.valor_tasacion !== null &&
      String(appraisal.valor_tasacion) !== ''
        ? appraisal.valor_tasacion
        : appraisal?.valuation_data?.finalOffer
          ? appraisal.valuation_data.finalOffer
          : '',
    pvp_contado: appraisal?.pvp_contado || '',
    descuento_financiacion: appraisal?.descuento_financiacion || '',
    origen: appraisal?.origen || '',
    estado_coche: appraisal?.estado_coche || '',
    movimiento_destino: appraisal?.movimiento_destino || '',
    destino: appraisal?.destino || '',
    persona_receptora: appraisal?.persona_receptora || '',
    coche_asignado_a: appraisal?.coche_asignado_a || '',
    recepcionado: appraisal?.recepcionado || false,
    fecha_recepcion: appraisal?.fecha_recepcion || '',
    recepcionado_por: appraisal?.recepcionado_por || '',
    estado_venta: appraisal?.estado_venta || 'Pendiente',
    fecha_cambio_estado_venta: appraisal?.fecha_cambio_estado_venta || '',
    persona_cambio_estado_venta: appraisal?.persona_cambio_estado_venta || ''
  });

  const [templates, setTemplates] = useState<any>(DEFAULT_BRAND_ARGUMENTS);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync / Reset when appraisal changes or popup opens
  useEffect(() => {
    if (!isOpen || !appraisal) return;
    const brand = getInitialBrand(appraisal.brand_model || '');
    setFormData({
      tipo: appraisal.car_type || 'TASACION',
      marca: appraisal.brand_model?.split(' ')[0] || '',
      modelo: appraisal.brand_model?.split(' ').slice(1).join(' ') || '',
      version: appraisal.trim_level || '',
      jato_id: appraisal.jato_id || '',
      bastidor: appraisal.vin || '',
      matricula: appraisal.plate || '',
      ubicacion: appraisal.ubicacion || appraisal.location || 'Toyota_Burgos',
      ud_public: appraisal.username || '',
      precio_venta: appraisal.pvp_contado || appraisal.sale_price || (esCochePropioComprado(appraisal) ? 0 : appraisal.valuation_data?.finalOffer) || 0,
      iva_portales: appraisal.has_iva ? 'SI' : 'NO',
      precio_financiado: precioFinanciadoALD(appraisal) ?? calcularPrecioFinanciado(appraisal.pvp_contado || appraisal.sale_price || (esCochePropioComprado(appraisal) ? 0 : appraisal.valuation_data?.finalOffer) || 0, appraisal.descuento_financiacion) ?? 0,
      promociones: (appraisal as any).promociones || '',
      fecha_matri: appraisal.reg_date || '',
      es_4x4: (appraisal as any).es_4x4 || 'NO',
      carroceria: (appraisal as any).carroceria || 'BERLINA',
      color: appraisal.color || '',
      interior: appraisal.interior || '',
      cambio: appraisal.transmission || 'MANUAL',
      marchas: cleanIntegerSpec(appraisal.gears) || '',
      cv: cleanIntegerSpec(appraisal.cv) || '',
      cilindrada: cleanIntegerSpec(appraisal.engine_cc) || '',
      motor: (appraisal as any)?.motor || appraisal.car_features?.motor || '',
      puertas: cleanIntegerSpec(appraisal.doors) || '5',
      plazas: cleanIntegerSpec(appraisal.seats) || '5',
      kms: appraisal.km || 0,
      combustible: appraisal.fuel || '',
      procedencia: appraisal.source || '',
      fecha_itv: appraisal.itv_date || '',
      etiqueta: appraisal.car_features?.environmental_badge || appraisal.etiqueta || 'C',
      estado: (appraisal as any).estado || 'Pendiente',
      garantia: appraisal.car_features?.warranty || appraisal.garantia || '',
      carfax: (appraisal as any).carfax || 'NO',
      client_dni: appraisal.client_dni || '',
      argumento_marca: brand,
      argumento: DEFAULT_BRAND_ARGUMENTS[brand] || '',

      // Compra / Logística
      sociedad: appraisal.sociedad || '',
      fecha_factura: appraisal.fecha_factura || '',
      fecha_entrada: appraisal.fecha_entrada || (esCompraEfectiva(appraisal.tipo_compra) ? new Date().toISOString().split('T')[0] : ''),
      fecha_pago: appraisal.fecha_pago || '',
      fecha_creacion: appraisal.fecha_creacion || new Date().toISOString().split('T')[0],
      tipo_compra: appraisal.tipo_compra || 'Efectiva',
      tipo_iva: appraisal.tipo_iva || '',
      tipo_vo: appraisal.tipo_vo || '',
      iva: appraisal.iva !== undefined ? appraisal.iva : (appraisal.has_iva ? 21 : undefined),
      precio_compra_entrada: appraisal.precio_compra_entrada || '',
      gastos_cuotas_seguros: appraisal.gastos_cuotas_seguros || '',
      peritacion_danos:
        appraisal.peritacion_danos !== undefined &&
        appraisal.peritacion_danos !== null &&
        String(appraisal.peritacion_danos) !== ''
          ? appraisal.peritacion_danos
          : (() => {
              const sum =
                (Number(appraisal.valuation_data?.reconditioning) || 0) +
                (Number(appraisal.valuation_data?.otherExpenses) || 0);
              return sum > 0 ? sum : '';
            })(),
      reacond: appraisal.reacond ?? '',
      imp_vales: appraisal.imp_vales ?? '',
      impuesto_matriculacion: appraisal.impuesto_matriculacion ?? '',
      franquicias: appraisal.franquicias ?? '',
      valor_tasacion:
        appraisal.valor_tasacion !== undefined &&
        appraisal.valor_tasacion !== null &&
        String(appraisal.valor_tasacion) !== ''
          ? appraisal.valor_tasacion
          : appraisal.valuation_data?.finalOffer
            ? appraisal.valuation_data.finalOffer
            : '',
      pvp_contado: appraisal.pvp_contado || '',
      descuento_financiacion: appraisal.descuento_financiacion || '',
      origen: appraisal.origen || '',
      estado_coche: appraisal.estado_coche || '',
      movimiento_destino: appraisal.movimiento_destino || '',
      destino: appraisal.destino || '',
      persona_receptora: appraisal.persona_receptora || '',
      coche_asignado_a: appraisal.coche_asignado_a || '',
      recepcionado: appraisal.recepcionado || false,
      fecha_recepcion: appraisal.fecha_recepcion || '',
      recepcionado_por: appraisal.recepcionado_por || '',
      estado_venta: appraisal.estado_venta || 'Pendiente',
      fecha_cambio_estado_venta: appraisal.fecha_cambio_estado_venta || '',
      persona_cambio_estado_venta: appraisal.persona_cambio_estado_venta || ''
    });
    setValidationError(null);
    setSuccess(false);
  }, [isOpen, appraisal]);

  // Load live catalogs and users if needed
  useEffect(() => {
    if (!isOpen) return;

    if (propCatalogs) {
      setCatalogsData({
        sociedades: propCatalogs.sociedades?.length ? propCatalogs.sociedades : DEFAULT_SOCIEDADES.map(s => ({ id: s, name: s })),
        origenes: propCatalogs.origenes?.length ? propCatalogs.origenes : DEFAULT_ORIGENES.map(s => ({ id: s, name: s })),
        estados_coche: propCatalogs.estados_coche?.length ? propCatalogs.estados_coche : DEFAULT_ESTADOS_COCHE.map(s => ({ id: s, name: s })),
        ubicaciones: propCatalogs.ubicaciones?.length ? propCatalogs.ubicaciones : DEFAULT_UBICACIONES.map(s => ({ id: s, name: s })),
        estados_venta: propCatalogs.estados_venta?.length ? propCatalogs.estados_venta : DEFAULT_ESTADOS_VENTA.map(s => ({ id: s, name: s })),
      });
    } else {
      Promise.all([
        getCatalogItems('sociedades'),
        getCatalogItems('origenes'),
        getCatalogItems('estados_coche'),
        getCatalogItems('ubicaciones'),
        getCatalogItems('estados_venta'),
      ]).then(([sociedades, origenes, estados_coche, ubicaciones, estados_venta]) => {
        setCatalogsData({ sociedades, origenes, estados_coche, ubicaciones, estados_venta });
      }).catch(err => console.error("Error loading catalogs in CRMPopup:", err));
    }

    if (propUsersMap && Object.keys(propUsersMap).length > 0) {
      setAvailableUsers(propUsersMap);
    } else {
      getDocs(collection(db, 'users')).then(snap => {
        const uMap: Record<string, string> = {};
        if (snap && typeof snap.forEach === 'function') {
          snap.forEach(d => {
            const data = d.data();
            if (data?.username && data?.role !== 'invitado') {
              uMap[d.id] = data.username;
            }
          });
        } else if (snap && Array.isArray((snap as any).docs)) {
          (snap as any).docs.forEach((d: any) => {
            const data = typeof d?.data === 'function' ? d.data() : d;
            if (data?.username && data?.role !== 'invitado') {
              uMap[d.id] = data.username;
            }
          });
        }
        setAvailableUsers(uMap);
      }).catch(err => console.error("Error fetching users in CRMPopup:", err));
    }

    const fetchTemplates = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'settings', 'ai_prompts'));
        if (docSnap.exists()) {
          const data = docSnap.data();
          const loadedTemplates = {
            Toyota: data.toyotaBrandArg || DEFAULT_BRAND_ARGUMENTS.Toyota,
            Lexus: data.lexusBrandArg || DEFAULT_BRAND_ARGUMENTS.Lexus,
            Otros: data.otrosBrandArg || DEFAULT_BRAND_ARGUMENTS.Otros,
          };
          setTemplates(loadedTemplates);
          
          const currentBrand = formData.argumento_marca || getInitialBrand(appraisal?.brand_model || '');
          setFormData((prev: any) => ({
            ...prev,
            argumento: prev.argumento && prev.argumento !== DEFAULT_BRAND_ARGUMENTS[prev.argumento_marca] 
              ? prev.argumento 
              : (loadedTemplates as any)[currentBrand]
          }));
        }
      } catch (err) {
        console.error("Error fetching sales argument templates:", err);
      }
    };
    fetchTemplates();
  }, [isOpen, propCatalogs, propUsersMap, appraisal]);

  const handleBrandArgChange = (value: string) => {
    setFormData((prev: any) => ({
      ...prev,
      argumento_marca: value,
      argumento: templates[value] || ''
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // Validate mandatory Compra / Logística fields with the same strictness as normal purchases
    const missingFields: string[] = [];
    if (!formData.sociedad?.trim()) missingFields.push('Sociedad');
    if (esCompraEfectiva(formData.tipo_compra) && !formData.fecha_entrada?.trim()) missingFields.push('Fecha Entrada Contable');
    if (!formData.estado_coche?.trim()) missingFields.push('Estado del Coche');
    if (!formData.ubicacion?.trim()) missingFields.push('Ubicación del Coche');
    if (!formData.estado_venta?.trim()) missingFields.push('Estado de la Venta');

    if (missingFields.length > 0) {
      setValidationError(`Es obligatorio completar los siguientes campos de Compra / Logística:\n• ${missingFields.join('\n• ')}`);
      return;
    }

    // La casilla «Reserva de Coche» y el Estado de la Venta «Reservado» tienen que ir juntos
    const errorReserva = mensajeReservaIncoherente({
      ...(appraisal || {}),
      ...completarCambiosReserva(appraisal || {}, { estado_venta: formData.estado_venta, ...('is_reserved' in formData ? { is_reserved: (formData as any).is_reserved } : {}) }),
    });
    if (errorReserva) {
      setValidationError(errorReserva);
      return;
    }

    setLoading(true);

    // Al guardar desde aquí el coche pasa a Stock: su matrícula no puede estar en otra ficha de Stock
    const errorMatricula = await errorMatriculaStock(formData.matricula, appraisal?.id);
    if (errorMatricula) {
      setValidationError(errorMatricula);
      setLoading(false);
      return;
    }

    const updatedPayload: Partial<Appraisal> & Record<string, any> = {
      // General vehicle info
      brand_model: `${formData.marca} ${formData.modelo}`.trim(),
      trim_level: formData.version,
      jato_id: formData.jato_id,
      vin: formData.bastidor?.trim().toUpperCase(),
      plate: formData.matricula?.trim().toUpperCase(),
      location: formData.ubicacion,
      color: formData.color,
      interior: formData.interior,
      transmission: formData.cambio,
      gears: formData.marchas,
      cv: formData.cv,
      engine_cc: formData.cilindrada,
      motor: formData.motor,
      doors: formData.puertas,
      seats: formData.plazas,
      km: Number(formData.kms) || 0,
      fuel: formData.combustible,
      source: formData.procedencia,
      reg_date: formData.fecha_matri,
      itv_date: formData.fecha_itv,
      client_dni: formData.client_dni,
      etiqueta: formData.etiqueta,
      estado: formData.estado,
      garantia: formData.garantia,
      carfax: formData.carfax,
      promociones: formData.promociones,
      has_iva: formData.iva_portales === 'SI',
      car_features: {
        ...(appraisal?.car_features || {}),
        environmental_badge: formData.etiqueta,
        warranty: formData.garantia
      },
      es_4x4: formData.es_4x4,
      carroceria: formData.carroceria,
      argumento_marca: formData.argumento_marca,
      argumento: formData.argumento,

      // Compra / Logística
      sociedad: formData.sociedad,
      fecha_factura: formData.fecha_factura,
      fecha_entrada: formData.fecha_entrada,
      fecha_pago: formData.fecha_pago,
      fecha_creacion: formData.fecha_creacion,
      tipo_compra: formData.tipo_compra,
      tipo_iva: formData.tipo_iva,
      tipo_vo: formData.tipo_vo,
      iva: typeof formData.iva === 'number' ? formData.iva : (formData.iva ? parseFloat(formData.iva) : undefined),
      precio_compra_entrada: typeof formData.precio_compra_entrada === 'number' ? formData.precio_compra_entrada : (formData.precio_compra_entrada ? parseFloat(formData.precio_compra_entrada) : undefined),
      gastos_cuotas_seguros: typeof formData.gastos_cuotas_seguros === 'number' ? formData.gastos_cuotas_seguros : (formData.gastos_cuotas_seguros ? parseFloat(formData.gastos_cuotas_seguros) : undefined),
      peritacion_danos: typeof formData.peritacion_danos === 'number' ? formData.peritacion_danos : (formData.peritacion_danos ? parseFloat(formData.peritacion_danos) : undefined),
      reacond: typeof formData.reacond === 'number' ? formData.reacond : (formData.reacond ? parseFloat(formData.reacond) : undefined),
      imp_vales: typeof formData.imp_vales === 'number' ? formData.imp_vales : (formData.imp_vales ? parseFloat(formData.imp_vales) : undefined),
      impuesto_matriculacion: typeof formData.impuesto_matriculacion === 'number' ? formData.impuesto_matriculacion : (formData.impuesto_matriculacion ? parseFloat(formData.impuesto_matriculacion) : undefined),
      franquicias: typeof formData.franquicias === 'number' ? formData.franquicias : (formData.franquicias ? parseFloat(formData.franquicias) : undefined),
      valor_tasacion: typeof formData.valor_tasacion === 'number' ? formData.valor_tasacion : (formData.valor_tasacion ? parseFloat(formData.valor_tasacion) : undefined),
      precio_coste_final: typeof formData.precio_coste_final === 'number' ? formData.precio_coste_final : (formData.precio_coste_final ? parseFloat(formData.precio_coste_final) : undefined),
      margen: typeof formData.margen === 'number' ? formData.margen : (formData.margen ? parseFloat(formData.margen) : undefined),
      pvp_contado: typeof formData.pvp_contado === 'number' ? formData.pvp_contado : (formData.pvp_contado ? parseFloat(formData.pvp_contado) : undefined),
      descuento_financiacion: typeof formData.descuento_financiacion === 'number' ? formData.descuento_financiacion : (formData.descuento_financiacion ? parseFloat(formData.descuento_financiacion) : undefined),
      origen: formData.origen,
      estado_coche: formData.estado_coche,
      ubicacion: formData.ubicacion,
      movimiento_destino: formData.movimiento_destino,
      destino: formData.destino,
      persona_receptora: formData.persona_receptora,
      coche_asignado_a: formData.coche_asignado_a,
      recepcionado: formData.recepcionado || false,
      fecha_recepcion: formData.fecha_recepcion || '',
      recepcionado_por: formData.recepcionado_por || '',
      estado_venta: formData.estado_venta,
      // Reserva ligada al Estado de la Venta (marca o desmarca la casilla si el estado cambia)
      ...completarCambiosReserva(appraisal || {}, { estado_venta: formData.estado_venta, ...('is_reserved' in formData ? { is_reserved: (formData as any).is_reserved } : {}) }, user?.username || '', user?.id || ''),
      ...(formData.estado_venta === 'Vendido' || formData.estado_venta === 'vendido' ? { portal_status: 'No Visible', estado_portales: 'No Visible', publish_in_portals: false } : {}),
      fecha_cambio_estado_venta: formData.fecha_cambio_estado_venta || new Date().toISOString().split('T')[0],
      persona_cambio_estado_venta: formData.persona_cambio_estado_venta || (user?.username || ''),

      // Purchase status flags
      bought: true,
      status: 'comprado',
      car_type: 'COMPRA',
      from_tasacion: true,
      origin_tab: appraisal?.origin_tab || 'tasaciones',
      bought_date: appraisal?.bought_date || new Date().toISOString().split('T')[0]
    };

    try {
      if (appraisal?.id) {
        const cleanDoc: Record<string, any> = {};
        Object.entries(updatedPayload).forEach(([k, v]) => {
          if (v !== undefined) cleanDoc[k] = v;
        });
        cleanDoc.updated_at = new Date();
        const normalizedCleanDoc = normalizarTextosVehiculo(cleanDoc);
        const currentCol = getEntityCollection(appraisal);

        if (currentCol === COLLECTION_VEHICLES) {
          await updateDoc(doc(db, COLLECTION_VEHICLES, appraisal.id), {
            ...normalizedCleanDoc,
            entity_type: 'vehiculo',
          });
        } else {
          // Conversión Tasación (`appraisals/{id}`) -> Vehículo (`vehicles/{id}`) manteniendo el mismo ID
          let convertedViaApi = false;
          try {
            await convertAppraisalToVehicleApi(appraisal.id, normalizedCleanDoc);
            convertedViaApi = true;
          } catch (apiErr) {
            console.warn('[CRMPopup] Fallback a escritura directa en Firestore para conversión:', apiErr);
          }
          if (!convertedViaApi) {
            const vehiclePayload = normalizarTextosVehiculo(
              buildVehicleDocFromAppraisal(appraisal.id, appraisal as any, normalizedCleanDoc)
            );
            await setDoc(doc(db, COLLECTION_VEHICLES, appraisal.id), {
              ...vehiclePayload,
              updated_at: new Date(),
            }, { merge: true });
            await updateDoc(doc(db, COLLECTION_APPRAISALS, appraisal.id), {
              entity_type: 'tasacion',
              car_type: 'TASACION',
              from_tasacion: true,
              bought: true,
              status: 'comprado',
              bought_date: vehiclePayload.bought_date,
              vehicle_id: appraisal.id,
              updated_at: new Date(),
            });
          }
        }
      }

      if (onSave) {
        await onSave(updatedPayload);
      }

      setLoading(false);
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error("Error saving appraisal in CRMPopup:", err);
      setLoading(false);
      setValidationError(`Error al guardar en la base de datos: ${err.message || 'Error desconocido'}`);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="p-6 border-b flex justify-between items-center bg-gray-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-toyota-red text-white rounded-xl flex items-center justify-center shadow-lg shadow-red-100">
              <Database size={20} />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 leading-none">Campos Adicionales</h2>
              <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">Completa los datos finales para el inventario</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Validation error banner if any */}
        {validationError && (
          <div className="mx-6 mt-4 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-red-800 text-xs font-semibold whitespace-pre-line shadow-sm">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1">{validationError}</div>
          </div>
        )}

        {/* Form Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {success ? (
            <div className="h-full flex flex-col items-center justify-center py-20 text-center">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-4">
                <CheckCircle2 size={40} className="animate-bounce" />
              </div>
              <h3 className="text-xl font-black text-gray-900 uppercase italic">¡Datos Guardados!</h3>
              <p className="text-gray-500 mt-2 font-medium">El vehículo y sus datos de Compra / Logística se han guardado correctamente.</p>
            </div>
          ) : (
            <form id="crm-form" onSubmit={handleSubmit} className="space-y-8">
              
              {/* COMPRA / LOGÍSTICA SECTION */}
              <PurchaseLogisticsForm 
                formData={formData} 
                setFormData={setFormData} 
                catalogs={catalogsData} 
                usersMap={availableUsers} 
                usersRolesMap={propUsersRolesMap || {}} 
                user={user || null} 
                esAlta={!appraisal?.precio_compra_entrada}
              />

              {/* Main Info Section */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-toyota-red border-l-4 border-toyota-red pl-3">Datos Principales</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Tipo</label>
                    <input className="input-field" value={formData.tipo} onChange={e => setFormData({...formData, tipo: e.target.value})} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Marca</label>
                    <input className="input-field uppercase" value={formData.marca} onChange={e => setFormData({...formData, marca: e.target.value})} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Modelo</label>
                    <input className="input-field uppercase" value={formData.modelo} onChange={e => setFormData({...formData, modelo: e.target.value})} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Versión</label>
                    <input className="input-field uppercase" value={formData.version} onChange={e => setFormData({...formData, version: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Código JATO</label>
                    <input className="input-field" value={formData.jato_id} onChange={e => setFormData({...formData, jato_id: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Bastidor</label>
                    <input className="input-field" value={formData.bastidor} onChange={e => setFormData({...formData, bastidor: e.target.value})} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Matrícula</label>
                    <input className="input-field" value={formData.matricula} onChange={e => setFormData({...formData, matricula: e.target.value})} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">UD. Public</label>
                    <input className="input-field" value={formData.ud_public} onChange={e => setFormData({...formData, ud_public: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">DNI / NIE Cliente</label>
                    <input className="input-field" value={formData.client_dni} onChange={e => setFormData({...formData, client_dni: e.target.value})} placeholder="DNI del cliente..." />
                  </div>
                </div>
              </div>

              {/* Pricing Section */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-toyota-red border-l-4 border-toyota-red pl-3">Precios y Ofertas</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">PVP Contado</label>
                    <div className="relative">
                      <input type="number" className="input-field pr-8" value={formData.precio_venta} onChange={e => setFormData({...formData, precio_venta: Number(e.target.value)})} />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">€</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">IVA</label>
                    <select className="input-field" value={formData.iva_portales} onChange={e => setFormData({...formData, iva_portales: e.target.value})}>
                      <option value="SI">SI</option>
                      <option value="NO">NO</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Precio Financiado</label>
                    <div className="relative">
                      <input type="number" className="input-field pr-8" value={formData.precio_financiado} onChange={e => setFormData({...formData, precio_financiado: Number(e.target.value)})} />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">€</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Promociones</label>
                    <input className="input-field" value={formData.promociones} onChange={e => setFormData({...formData, promociones: e.target.value})} placeholder="Desc. financiar" />
                  </div>
                </div>
              </div>

              {/* Technical Section */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-toyota-red border-l-4 border-toyota-red pl-3">Especificaciones Técnicas</h3>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Fecha 1ª Matri</label>
                    <input type="text" className="input-field" value={formData.fecha_matri} onChange={e => setFormData({...formData, fecha_matri: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">4x4</label>
                    <select className="input-field" value={formData.es_4x4} onChange={e => setFormData({...formData, es_4x4: e.target.value})}>
                      <option value="SI">SI</option>
                      <option value="NO">NO</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Carrocería</label>
                    <SelectCatalogo catalogo="carrocerias" className="input-field" value={(formData.carroceria || '').toLocaleUpperCase('es-ES')} onChange={e => setFormData({...formData, carroceria: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Color</label>
                    <input className="input-field uppercase" value={formData.color} onChange={e => setFormData({...formData, color: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Interior</label>
                    <input className="input-field uppercase" value={formData.interior} onChange={e => setFormData({...formData, interior: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Cambio</label>
                    <SelectCatalogo catalogo="cambios" className="input-field" value={(formData.cambio || '').toLocaleUpperCase('es-ES')} onChange={e => setFormData({...formData, cambio: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Marchas</label>
                    <input className="input-field" value={formData.marchas} onChange={e => setFormData({...formData, marchas: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">CV</label>
                    <input className="input-field" value={formData.cv} onChange={e => setFormData({...formData, cv: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Cilindrada</label>
                    <input className="input-field" value={formData.cilindrada} onChange={e => setFormData({...formData, cilindrada: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Motor</label>
                    <input className="input-field uppercase" placeholder="Ej: 1.5 TSI" value={formData.motor || ''} onChange={e => setFormData({...formData, motor: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Puertas</label>
                    <input className="input-field" value={formData.puertas} onChange={e => setFormData({...formData, puertas: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Plazas</label>
                    <input className="input-field" value={formData.plazas} onChange={e => setFormData({...formData, plazas: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Kms</label>
                    <input type="number" className="input-field" value={formData.kms} onChange={e => setFormData({...formData, kms: Number(e.target.value)})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Combustible</label>
                    <SelectCatalogo catalogo="combustibles" className="input-field" value={formData.combustible} onChange={e => setFormData({...formData, combustible: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Procedencia</label>
                    <input className="input-field" value={formData.procedencia} onChange={e => setFormData({...formData, procedencia: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Fecha ITV</label>
                    <input className="input-field" value={formData.fecha_itv} onChange={e => setFormData({...formData, fecha_itv: e.target.value})} />
                  </div>
                </div>
              </div>

              {/* Status and Others */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-toyota-red border-l-4 border-toyota-red pl-3">Estado y Varios</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Etiqueta DGT</label>
                    <SelectCatalogo catalogo="etiquetas" className="input-field" value={(formData.etiqueta || '').toLocaleUpperCase('es-ES')} onChange={e => setFormData({...formData, etiqueta: e.target.value})} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Estado Portales</label>
                    <select className="input-field" value={formData.estado} onChange={e => setFormData({...formData, estado: e.target.value})}>
                      {catalogsData.estados_venta.map(opt => <option key={opt.id} value={opt.name}>{opt.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">CarFax / Informe DGT</label>
                    <select className="input-field" value={formData.carfax} onChange={e => setFormData({...formData, carfax: e.target.value})}>
                      <option value="SI">SI</option>
                      <option value="NO">NO</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Publicación y Portales */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-toyota-red border-l-4 border-toyota-red pl-3">Publicación y Portales</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1 md:col-span-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Plantilla de Argumento de Venta</label>
                    <select data-testid="brand-arg-select" className="input-field" value={formData.argumento_marca} onChange={e => handleBrandArgChange(e.target.value)}>
                      <option value="Toyota">Toyota</option>
                      <option value="Lexus">Lexus</option>
                      <option value="Otros">Otros</option>
                    </select>
                  </div>
                  <div className="space-y-1 md:col-span-3">
                    <label className="text-[10px] font-black uppercase text-gray-400 ml-1">Argumento Comercial</label>
                    <textarea 
                      className="input-field min-h-[140px] text-xs leading-relaxed" 
                      value={formData.argumento} 
                      onChange={e => setFormData({...formData, argumento: e.target.value})} 
                      placeholder="Sugerencia de argumento de venta para redactar o editar..."
                    />
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 border-t bg-gray-50/80 flex justify-end gap-3">
          {!success && (
            <>
              <button 
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl text-sm font-bold text-gray-500 hover:bg-white transition-all active:scale-95"
              >
                Cancelar
              </button>
              <button 
                type="submit"
                form="crm-form"
                disabled={loading}
                className="px-8 py-2.5 bg-toyota-red text-white rounded-xl text-sm font-black uppercase tracking-tight shadow-xl shadow-red-200 hover:scale-105 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Guardando...
                  </>
                ) : (
                  <>
                    <Send size={18} />
                    Guardar
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function Loader2({ size, className }: { size: number, className?: string }) {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      width={size} 
      height={size} 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      className={className}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
