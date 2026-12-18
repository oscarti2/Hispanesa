import type { Recepcion } from './lib/recepcion';
import type { JatoEnrichmentData, JatoSpecsData } from './lib/jato';
export type CarType = 'TASACION' | 'COMPRA' | 'DEMO' | 'COMPRA_EXTERNA' | 'ALD' | 'RENTING';
export type EntityType = 'tasacion' | 'vehiculo' | 'renting';
export type EntityCollection = 'appraisals' | 'vehicles' | 'renting_ofertas';
export type BaseUserRole = 'admin' | 'tasador' | 'usuario' | 'empleado' | 'invitado' | 'tasador-creador' | 'vendedor' | 'financiero' | 'mantenimiento';
export type UserRole = BaseUserRole | (string & {});

export interface Appraisal {
  entity_type?: EntityType;
  _collection?: EntityCollection;
  vehicle_id?: string;
  source_appraisal_id?: string;
  argumento_marca?: string;
  argumento?: string;
  id?: string;
  client_name: string;
  client_phone: string;
  client_email: string;
  client_dni?: string;
  vn_delivery_date?: string;
  interested_in?: string;
  plate: string;
  brand_model: string;
  km: number;
  fuel: string;
  reg_date: string;
  vin: string;
  trim_level: string; // Acabado
  jato_id?: string;
  jato_data?: JatoEnrichmentData;
  jato_specs?: JatoSpecsData;
  jato_selected_options?: string[];
  has_iva: boolean;
  tested: boolean;
  tested_by: string;
  bought: boolean;
  appraiser_id?: string;
  car_features?: any;
  publish_in_portals?: boolean;
  checklist: Checklist;
  photos: PhotoEntry[];
  valuation_data: ValuationData;
  signatures: Signatures;
  status?: string;
  created_at?: string;
  updated_at?: string | Date;
  appraiser_name?: string;
  appraiser_assigned_at?: string;
  user_id?: string;
  userId?: string;
  user_name?: string;
  username?: string;
  delivery_comparison?: string;
  maquetadas?: MaquetadaPhoto[];
  damage_photos?: DamagePhoto[];
  car_type?: CarType;
  tipo_tasacion?: 'Retoma' | 'Compra' | string;
  purchase_option?: 'compra_propia' | 'compra_venta';
  portal_status?: string;
  estado_portales?: string;
  katashiko?: string;
  location?: string;
  carroceria?: string;
  color?: string;
  interior?: string;
  transmission?: string;
  gears?: string;
  cv?: string;
  engine_cc?: string;
  motor?: string;
  doors?: string;
  seats?: string;
  source?: string;
  itv_date?: string;
  market_recommendation?: any;
  vehicle_condition?: string;
  verified?: boolean;
  verified_by?: string;
  verified_at?: string;
  entry_user_id?: string;
  entry_user_name?: string;
  appraiser_user_id?: string;
  appraiser_user_name?: string;
  delegacion?: string;
  bought_date?: string;
  sold_date?: string;
  sale_price?: number;
  sale_price_added_at?: string;
  dotacion?: Dotacion;
  carfax_data?: CarfaxData;
  etiqueta?: string;
  garantia?: string;
  garantia_calculada?: number;
  meses_garantia?: number;
  // Nuevos campos de Compras / Stock / Logística
  sociedad?: string;
  fecha_entrada?: string;
  fecha_factura?: string;
  fecha_pago?: string;
  fecha_creacion?: string;
  precio_compra_entrada?: number;
  gastos_cuotas_seguros?: number;
  reacond?: number;
  imp_vales?: number;
  peritacion_danos?: number;
  impuesto_matriculacion?: number;
  franquicias?: number;
  valor_tasacion?: number;
  pvp_contado?: number;
  descuento_financiacion?: number;
  tipo_iva?: string;
  iva?: number;
  tipo_vo?: string;
  promociones_desc_financiar?: number;
  dto_easy_complet?: number;
  precio_financiado?: number;
  precio_coste_final?: number;
  margen?: number;
  tipo_compra?: string;
  origen?: string;
  concesionario?: string;
  estado_coche?: string;
  ubicacion?: string;
  movimiento_destino?: string;
  destino?: string;
  persona_receptora?: string;
  coche_asignado_a?: string;
  recepcionado?: boolean;
  fecha_recepcion?: string;
  recepcionado_por?: string;
  recepcion?: Recepcion;
  estado_venta?: string;
  fecha_cambio_estado_venta?: string;
  persona_cambio_estado_venta?: string;
  fecha_venta?: string;
  vendido?: boolean;
  comprado?: boolean;
  from_tasacion?: boolean;
  origin_tab?: string;
  precio_compra?: number;
  seller_user_id?: string;
  import_source?: string;
  sale_type?: string;
  additional_products?: string[];
  // Registro de venta
  sociedad_venta?: string;
  comprador_nombre?: string;
  entidad_financiera?: string | null;
  cantidad_financiada?: number | null;
  tarifa_aplicada?: number | null;
  meses_financiacion?: number | null;
  seguros_aplicados?: string | null;
  fecha_factura_venta?: string;
  fecha_provisional_circulacion?: string;
  is_reserved?: boolean;
  reservation_date?: string;
  reservation_seller_id?: string;
  reservation_receipt_url?: string;  // comprobante de pago de la reserva
  facilitea?: boolean;
  vehicle_history?: VehicleHistoryEntry[];
  exposition_photos?: PhotoEntry[];
  manually_modified_fields?: string[];
}

export interface VehicleHistoryEntry {
  date: string;
  user_id?: string;
  user_name?: string;
  snapshot?: Partial<Appraisal>;
  changes?: Record<string, { old: any; new: any }>;
}

export interface PriceHistoryEntry {
  date: string;
  old_price: number;
  new_price: number;
  user_id?: string;
  user_name?: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  days?: number;
  percentage?: number;
}

export interface PurchaseModalData {
  sociedad: string;
  fecha_entrada: string;
  fecha_factura?: string;
  fecha_pago?: string;
  origen: string;
  estado_coche: string;
  ubicacion: string;
  movimiento_destino: string;
  destino?: string;
  persona_receptora: string;
  coche_asignado_a: string;
  estado_venta: string;
  precio_compra?: number;
  sale_price?: number;
  fecha_creacion?: string;
  tipo_compra?: string;
  precio_compra_entrada?: number;
  gastos_cuotas_seguros?: number;
  reacond?: number;
  imp_vales?: number;
  peritacion_danos?: number;
  impuesto_matriculacion?: number;
  franquicias?: number;
  valor_tasacion?: number;
  pvp_contado?: number;
  descuento_financiacion?: number;
  tipo_iva?: string;
  iva?: number;
  tipo_vo?: string;
  promociones_desc_financiar?: number;
  dto_easy_complet?: number;
  precio_financiado?: number;
  precio_coste_final?: number;
  margen?: number;
}

export interface CarfaxData {
  num_events?: string | number;
  incidencias?: string;
  grandes_reparaciones?: string;
  taras?: string;
  siniestralidad?: string;
  dos_titulares?: boolean;
  pdf_url?: string;
  updated_at?: string;
  summary?: string;
}

export interface Dotacion {
  fichaTecnica: boolean;
  permisoCirculacion: boolean;
  impuestoCirculacion: boolean;
  libroMantenimiento: boolean;
  manuales: boolean;
  llavePrincipal: boolean;
  llaveSecundaria: boolean | null;
  llaveAnexa: boolean;
  chaleco: boolean;
  triangulos: boolean;
  baliza: boolean;
  seguroTodoRiesgo: boolean;
  seguroTerceros: boolean;
  itvVigor: boolean;
}

export interface AIPrompts {
  toyotaBrandArg?: string;
  lexusBrandArg?: string;
  otrosBrandArg?: string;
  maquetacionEnabled?: boolean;
  stockPackAiEnabled?: boolean;
  emailNewAppraisalSubject?: string;
  emailNewAppraisalTemplate?: string;
  emailAppraisalPricedSubject?: string;
  emailAppraisalPricedTemplate?: string;
  emailPasswordResetSubject?: string;
  emailPasswordResetTemplate?: string;
  emailAppraisalReminderSubject?: string;
  emailAppraisalReminderTemplate?: string;
  emailUserInvitationSubject?: string;
  emailUserInvitationTemplate?: string;
}

export interface MaquetadaPhoto {
  id: string;
  originalPhotoId?: number | string;
  label: string;
  url: string;
  isStockPhoto?: boolean;
  stockPackPath?: string;
  isPortada?: boolean;
}

export interface DamagePhoto {
  id: string;
  url: string;
  uploadedAt: string;
  damagesDetected?: string[];
  observations?: string;
}

export interface PhotoEntry {
  id: number;
  label: string;
  url: string | null;
  isValid: boolean;
  error?: string;
  isPortada?: boolean;
  isStockPhoto?: boolean;
  stockPackPath?: string;
}

export interface Checklist {
  mechanical: { [key: string]: boolean };
  bodywork: { [key: string]: boolean };
  bodywork_damages?: string[];
  observations?: string;
  tires: {
    frontLeft: number;
    frontRight: number;
    rearLeft: number;
    rearRight: number;
  };
}

export interface ValuationData {
  reconditioning: number;
  otherExpenses: number;
  initialOffer?: number;
  finalOffer: number;
  offerAuthorizer?: string;
  offerAuthorizerId?: string;
  observations: string;
}

export interface Signatures {
  client: string | null;
  appraiser: string | null;
}

export interface User {
  id: string;
  username: string;
  email?: string;
  phone?: string;
  role: UserRole;
  base_role?: BaseUserRole;
  delegacion?: string;
  receive_reminders?: boolean;
  ver_datos_financieros?: boolean;
  responsable_logistico?: boolean;
  is_invited?: boolean;
  invited_at?: string;
  expires_at?: string;
  expires_in_days?: number;
  invitation_status?: 'active' | 'expired';
}

export const ZONE_LABELS: Record<string, string> = {
  front: 'Frontal',
  hood: 'Capó',
  roof: 'Techo',
  trunk: 'Maletero',
  left_front_door: 'Puerta Del. Izq.',
  left_rear_door: 'Puerta Tras. Izq.',
  right_front_door: 'Puerta Del. Der.',
  right_rear_door: 'Puerta Tras. Der.',
  left_front_wing: 'Aleta Del. Izq.',
  right_front_wing: 'Aleta Del. Der.',
  left_rear_wing: 'Aleta Tras. Izq.',
  right_rear_wing: 'Aleta Tras. Der.',
};

export interface SentLead {
  id: string;
  created_at: string;
  status: 'sent' | 'error' | 'pending';
  source: 'auto' | 'manual';
  recipient_email: string;
  sent_by_user?: string;
  client_name?: string;
  client_phone?: string;
  client_email?: string;
  client_dni?: string;
  brand_model?: string;
  brand?: string;
  model?: string;
  plate?: string;
  vin?: string;
  km?: number;
  fuel?: string;
  reg_date?: string;
  trim_level?: string;
  valuation_price?: number;
  sale_price?: number;
  jsonlead_payload?: any;
  error_message?: string;
  resend_count?: number;
  last_sent_at?: string;
  notes?: string;
}

export interface ReportExcludeFilters {
  carType?: boolean;
  status?: boolean;
  delegacion?: boolean;
  vendedor?: boolean;
  tasador?: boolean;
  iva?: boolean;
  tested?: boolean;
  vehicleCondition?: boolean;
  fuel?: boolean;
  transmission?: boolean;
  brand?: boolean;
  model?: boolean;
  region?: boolean;
  store?: boolean;
  [key: string]: boolean | undefined;
}

export interface IndicatorFilterRule {
  id: string;
  field: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'gt' | 'lt' | 'gte' | 'lte' | 'in' | 'not_in';
  value: string;
  exclude?: boolean;
}

export interface ReportIndicator {
  id: string;
  label: string;
  field: string;
  aggregation: 'sum' | 'avg' | 'min' | 'max' | 'count';
  color?: string; // e.g. 'blue', 'green', 'indigo', etc.
  suffix?: string; // e.g. '€', 'km', 'meses'
  isStatic?: boolean; // if true, ignores active filters and calculates over all data
  staticFilters?: IndicatorFilterRule[]; // rules to apply when isStatic is true
}

export interface ReportPreset {
  id: string;
  name: string;
  filters?: Record<string, any>;
  excludeFilters?: ReportExcludeFilters;
  customFilters?: Record<string, any>;
  visibleColumns?: string[];
  activeFilters?: string[];
  isPublic?: boolean;
  indicators?: ReportIndicator[];
  userId?: string;
  createdBy?: string;
  created_at?: any;
}

