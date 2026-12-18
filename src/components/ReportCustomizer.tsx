import React from 'react';
import {
  buildDynamicReportFields,
  isFieldSharedAcrossEntities,
  type ConcreteReportEntity,
  type ReportEntity,
} from '../lib/reportEntityFields';

export type { ConcreteReportEntity, ReportEntity };
export { isFieldSharedAcrossEntities };

export interface ReportFieldSetting {
  key: string;
  label: string;
  section: 'client' | 'vehicle' | 'extra' | 'valuation' | 'logistics' | 'renting' | string;
  entity?: ReportEntity;
  entities?: ConcreteReportEntity[];
  visible: boolean;
  filterable: boolean;
}

// Controles de UI que solo tienen sentido en "Filtros Habilitados" (no como columnas de tabla)
export const UI_CONTROL_ONLY_KEYS = new Set(['filter_search', 'filter_date_range']);
// Solo los controles de búsqueda y fechas son transversales; el resto de campos son de una entidad
const ALWAYS_GENERAL_KEYS = new Set(['filter_search', 'filter_date_range']);

// Claves internas/técnicas de Firestore que nunca deben autodescubrirse en "Configurar Informe"
export const INTERNAL_EXCLUDED_DYNAMIC_KEYS = new Set([
  'id', 'created_at', 'updated_at', 'userId', 'user_id', 'user_name', 'username', 'user_role',
  'appraiser_id', 'appraiser_name', 'appraiser_assigned_at', 'appraiser_user_id', 'entry_user_id',
  'photos', 'checklist', 'valuation_data', 'signatures', 'car_features', 'exposition_photos',
  'maquetadas', 'damage_photos', 'vehicle_history', 'carfax_data', 'recepcion', 'dotacion',
  'dto_easy_complet', 'promociones_desc_financiar', 'concesionario',
  'entity_type', '_collection', '_isSummary', 'vehicle_id', 'source_appraisal_id',
  'bought', 'comprado', 'from_tasacion', 'origin_tab', 'tipo_tasacion',
  'estado_portales', 'fecha_venta', 'precio_compra', 'recepcionado', 'fecha_recepcion',
  'recepcionado_por', 'fecha_cambio_estado_venta', 'persona_cambio_estado_venta',
  'location', 'sale_price_added_at', 'manually_modified_fields', 'bought_date',
  'precio_financiado', 'garantia', 'meses_garantia', 'etiqueta', 'katashiko',
  'verified', 'verified_at', 'tested_by', 'argumento', 'argumento_marca',
  'import_source', 'imported', 'stock_id', 'purchase_option', 'delivery_comparison', 'year',
  'jato_data', 'jato_specs', 'jato_selected_options', 'alerts_sent',
]);

export const LEGACY_FIELD_MAP: Record<string, string> = {
  filter_status: 'status',
  filter_car_type: 'car_type',
  filter_vendedor: 'entry_user_name',
  filter_tasador: 'appraiser_user_name',
  filter_verified_by: 'verified_by',
  estado_portales: 'portal_status',
  gastos_cuotas_seguros: 'gastos_cuotas',
  meses_garantia: 'garantia_calculada',
  fecha_recepcion: 'recepcion_fecha',
};

export const DEFAULT_FIELDS: ReportFieldSetting[] = [
  // General / UI Controls
  { key: 'filter_search', label: 'Búsqueda de texto (Buscar)', section: 'extra', entity: 'general', visible: false, filterable: false },
  { key: 'filter_date_range', label: 'Rango de fechas (Desde/Hasta)', section: 'extra', entity: 'general', visible: false, filterable: false },
  // Cada entidad tiene su propia Fecha de creación (va en la ficha de cada una)
  { key: 'created_at', label: 'Fecha (Creación Registro)', section: 'extra', visible: false, filterable: false },

  // Tasación - Cliente
  { key: 'client_name', label: 'Nombre del Cliente', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'client_phone', label: 'Teléfono del Cliente', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'client_email', label: 'Email del Cliente', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'client_dni', label: 'DNI / CIF del Cliente', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'vn_delivery_date', label: 'Fecha Entrega Vehículo Nuevo (VN)', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'interested_in', label: 'Modelo de Interés VN', section: 'client', entity: 'tasacion', visible: false, filterable: false },
  { key: 'delegacion', label: 'Delegación', section: 'client', entity: 'tasacion', visible: false, filterable: false },

  // Tasación - Vehículo y Registro
  { key: 'car_type', label: 'Tipo Vehículo (Registro)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'status', label: 'Estado', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'entry_user_name', label: 'Usuario Entrada (Vendedor)', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'appraiser_user_name', label: 'Usuario Tasador', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'verified_by', label: 'Verificado Por', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'brand_model', label: 'Marca y Modelo', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'brand', label: 'Marca', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'model', label: 'Modelo', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'plate', label: 'Matrícula', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'km', label: 'Kilómetros', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'fuel', label: 'Combustible', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'reg_date', label: 'Fecha de Matriculación', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'vin', label: 'Bastidor (VIN)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'trim_level', label: 'Versión', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_id', label: 'Código JATO', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'region', label: 'Región', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'store', label: 'Concesionario', section: 'vehicle', visible: false, filterable: false },
  { key: 'has_iva', label: 'Sujeto a IVA (21%)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'vehicle_condition', label: 'Estado del Vehículo (Condición)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'tested', label: 'Probado', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'color', label: 'Color', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'interior', label: 'Interior', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'transmission', label: 'Cambio', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'gears', label: 'Marchas', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'cv', label: 'CV', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'engine_cc', label: 'Cilindrada', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'motor', label: 'Motor', section: 'vehicle', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'doors', label: 'Puertas', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'seats', label: 'Plazas', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'source', label: 'Procedencia', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'itv_date', label: 'Fecha ITV', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_matched', label: 'Casado JATO', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_retail_price', label: 'PVP Nuevo Oficial JATO (€)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_emissions', label: 'Emisiones CO₂ (g/km)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_emissions_standard', label: 'Normativa Euro', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_consumption_combi', label: 'Consumo Combinado (l/100km)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_volume', label: 'Maletero (L)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_max_power_kw', label: 'Potencia (kW)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_fiscal_hp', label: 'Potencia Fiscal (CVF)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_electric_range', label: 'Autonomía Eléctrica (km)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },
  { key: 'jato_battery_kwh', label: 'Batería (kWh)', section: 'vehicle', entity: 'tasacion', visible: false, filterable: false },

  // Tasación - Oferta y Checklist
  { key: 'initial_offer', label: 'Oferta Inicial (€)', section: 'valuation', entity: 'tasacion', visible: false, filterable: false },
  { key: 'final_offer', label: 'Oferta Final', section: 'valuation', entity: 'tasacion', visible: false, filterable: false },
  { key: 'offer_authorizer', label: 'Responsable Oferta', section: 'valuation', entity: 'tasacion', visible: false, filterable: false },
  { key: 'reconditioning', label: 'Reacondicionamiento Tasador', section: 'valuation', entity: 'tasacion', visible: false, filterable: false },
  { key: 'other_expenses', label: 'Otros Gastos Tasador', section: 'valuation', entity: 'tasacion', visible: false, filterable: false },
  { key: 'dotacion', label: 'Dotación', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'checklist_mechanical', label: 'Checklist Mecánica', section: 'extra', entity: 'tasacion', visible: false, filterable: false },
  { key: 'checklist_bodywork', label: 'Checklist Chapa / Pintura', section: 'extra', entity: 'tasacion', visible: false, filterable: false },

  // Compra / Stock / Logística - Financiero y Precios
  { key: 'precio_compra_entrada', label: 'Precio Compra Sin IVA (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'pvp_contado', label: 'PVP Contado (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'pvp_financiado', label: 'PVP Financiado (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'precio_coste_final', label: 'Precio Coste Final (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'precio_contado_minimo', label: 'Precio Contado Mínimo (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'precio_financiado_minimo', label: 'Precio Financiado Mínimo (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'descuento_financiacion', label: 'Dto. Financiación (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'campana_promocional', label: 'Campaña Promocional', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'gastos_cuotas', label: 'Cuotas (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'reacond', label: 'Reacondicionamiento (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'imp_vales', label: 'Vales (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'peritacion_danos', label: 'Peritación (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'impuesto_matriculacion', label: 'Impuesto Matriculación (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'franquicias', label: 'Franquicias (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'valor_tasacion', label: 'Valor Tasación (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'margen', label: 'Margen (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },

  // Compra / Stock / Logística - Contadores de días
  { key: 'dias_stock', label: 'Días en Stock', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'dias_vencimiento', label: 'Días de Vencimiento', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },

  // Compra / Stock / Logística - Operaciones
  { key: 'sociedad', label: 'Sociedad', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_entrada', label: 'Fecha Entrada Contable', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_pago', label: 'Fecha de Pago', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'origen', label: 'Origen', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'estado_coche', label: 'Estado del Coche', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'ubicacion', label: 'Ubicación', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'destino', label: 'Destino', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'movimiento_destino', label: 'Movimiento Destino', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'persona_receptora', label: 'Receptor / Persona Receptora', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'coche_asignado_a', label: 'Asignado A', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'tipo_compra', label: 'Tipo de Compra', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'tipo_vo', label: 'Tipo VO', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'estado_venta', label: 'Estado de la Venta', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'reservation_date', label: 'Fecha de Reserva', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'reservation_seller_id', label: 'Vendedor Reserva', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_factura_venta', label: 'Fecha Factura Venta', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_provisional_circulacion', label: 'Fecha Provisional de Circulación', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'portal_status', label: 'Estado Portales', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'publish_in_portals', label: 'Publicar en Portales', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'garantia_calculada', label: 'Garantía Calculada (Meses)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'observaciones', label: 'Observaciones / Notas', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'notas_estado', label: 'Notas de Estado', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },

  // Compra / Stock - Resto de campos de la ficha
  { key: 'creado_por', label: 'Creado Por', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'is_4x4', label: '4x4', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'carroceria', label: 'Carrocería', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'environmental_badge', label: 'Etiqueta DGT', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'carfax_disponible', label: 'CarFax / Informe DGT', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_creacion', label: 'Fecha Registro', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'fecha_factura', label: 'Fecha de Factura', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'tipo_iva', label: 'Tipo IVA', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'iva', label: 'IVA (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'recepcion_estado', label: 'Recepción', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'recepcion_por', label: 'Recibido por', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'recepcion_fecha', label: 'Fecha de Recepción', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'recepcion_llaves', label: 'Juegos de llaves', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'recepcion_libros', label: 'Libros de mantenimiento', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'vendido', label: 'Vehículo Vendido', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'sold_date', label: 'Fecha de Venta', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'sale_price', label: 'Precio de Venta (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'sale_type', label: 'Tipo de Venta', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'seller_user_id', label: 'Vendedor', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'sociedad_venta', label: 'Sociedad que vende', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'comprador_nombre', label: 'Comprador', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'entidad_financiera', label: 'Entidad Financiera', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'cantidad_financiada', label: 'Cantidad Financiada (€)', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'tarifa_aplicada', label: 'Tarifa aplicada', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'meses_financiacion', label: 'Meses financiación', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'seguros_aplicados', label: 'Seguros aplicados', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'additional_products', label: 'Productos Adicionales', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'is_reserved', label: 'Reserva de Coche', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'reservation_receipt_url', label: 'Foto Comprobante', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },
  { key: 'facilitea', label: 'Facilitea', section: 'logistics', entity: 'compra_stock', visible: false, filterable: false },

  // Renting (entidad `renting_ofertas`)
  { key: 'renting_proveedor', label: 'Proveedor Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_estado', label: 'Estado Oferta Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_segmento', label: 'Segmento Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_pvp', label: 'PVP Renting (€)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_precio_final', label: 'Precio Final Renting (€)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_cuota_minima', label: 'Cuota Mínima (€/mes)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_cuota_24', label: 'Cuota 24m (€/mes)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_cuota_36', label: 'Cuota 36m (€/mes)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_cuota_48', label: 'Cuota 48m (€/mes)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_cuota_60', label: 'Cuota 60m (€/mes)', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_num_cuotas', label: 'Nº Opciones Cuota', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_fichero', label: 'Fichero Carga Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_primera_carga', label: 'Primera Carga Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_ultima_carga', label: 'Última Carga Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_retirado_en', label: 'Retirado En', section: 'renting', entity: 'renting', visible: false, filterable: false },
  { key: 'renting_enlace', label: 'Enlace Renting', section: 'renting', entity: 'renting', visible: false, filterable: false },
];

// Secciones ordenadas para la entidad Tasaciones (`appraisals`)
export const FICHA_TASACION: { titulo: string; campos: string[] }[] = [
  { titulo: 'Datos del Cliente', campos: ['client_name', 'client_phone', 'client_email', 'client_dni', 'interested_in', 'vn_delivery_date', 'delegacion'] },
  { titulo: 'Vehículo Tasado', campos: ['created_at', 'store', 'plate', 'brand', 'model', 'brand_model', 'trim_level', 'vin', 'reg_date', 'km', 'fuel', 'transmission', 'gears', 'cv', 'engine_cc', 'doors', 'seats', 'color', 'interior', 'vehicle_condition', 'has_iva', 'jato_id', 'itv_date', 'source', 'region'] },
  { titulo: 'Ficha Técnica JATO', campos: ['jato_matched', 'jato_retail_price', 'jato_emissions', 'jato_emissions_standard', 'jato_consumption_combi', 'jato_volume', 'jato_max_power_kw', 'jato_fiscal_hp', 'jato_electric_range', 'jato_battery_kwh'] },
  { titulo: 'Valoración y Estado', campos: ['status', 'car_type', 'entry_user_name', 'appraiser_user_name', 'verified_by', 'tested', 'final_offer', 'reconditioning', 'other_expenses', 'dotacion', 'checklist_mechanical', 'checklist_bodywork'] },
];

// Campos de la ficha de Compra y Stock (entidad `vehicles`), en el orden y con las secciones de la pantalla.
export const FICHA_COMPRA_STOCK: { titulo: string; campos: string[] }[] = [
  { titulo: 'Datos Principales', campos: ['brand', 'model', 'trim_level', 'vin', 'plate', 'store', 'creado_por', 'created_at'] },
  { titulo: 'Especificaciones Técnicas', campos: ['reg_date', 'is_4x4', 'carroceria', 'color', 'interior', 'transmission', 'gears', 'cv', 'engine_cc', 'motor', 'doors', 'seats', 'km', 'fuel', 'source', 'itv_date'] },
  { titulo: 'Ficha Técnica JATO', campos: ['jato_id', 'jato_matched', 'jato_retail_price', 'jato_emissions', 'jato_emissions_standard', 'jato_consumption_combi', 'jato_volume', 'jato_max_power_kw', 'jato_fiscal_hp', 'jato_electric_range', 'jato_battery_kwh'] },
  { titulo: 'Estado y Varios', campos: ['environmental_badge', 'portal_status', 'carfax_disponible'] },
  { titulo: 'Datos de Compra', campos: ['sociedad', 'origen', 'tipo_compra', 'fecha_creacion', 'fecha_entrada', 'fecha_factura', 'fecha_pago'] },
  { titulo: 'Ubicación', campos: ['estado_coche', 'destino', 'ubicacion', 'coche_asignado_a', 'movimiento_destino', 'dias_stock', 'dias_vencimiento'] },
  { titulo: 'Recepción del Coche', campos: ['recepcion_estado', 'recepcion_por', 'recepcion_fecha', 'recepcion_llaves', 'recepcion_libros'] },
  { titulo: 'Datos Financieros · Compra', campos: ['precio_compra_entrada', 'reacond', 'imp_vales', 'impuesto_matriculacion', 'tipo_vo', 'tipo_iva', 'iva', 'precio_coste_final', 'margen'] },
  { titulo: 'Datos Estimativos', campos: ['peritacion_danos', 'gastos_cuotas', 'franquicias', 'valor_tasacion'] },
  { titulo: 'Datos de Venta', campos: ['pvp_contado', 'descuento_financiacion', 'pvp_financiado'] },
  { titulo: 'Clasificación y Estado', campos: ['garantia_calculada', 'estado_venta'] },
  { titulo: 'Registro de Venta', campos: ['vendido', 'sold_date', 'sale_price', 'sale_type', 'seller_user_id', 'sociedad_venta', 'comprador_nombre', 'entidad_financiera', 'cantidad_financiada', 'tarifa_aplicada', 'meses_financiacion', 'seguros_aplicados', 'additional_products', 'fecha_factura_venta', 'fecha_provisional_circulacion'] },
  { titulo: 'Reserva de Coche', campos: ['is_reserved', 'reservation_date', 'reservation_seller_id', 'reservation_receipt_url', 'facilitea'] },
];

// Secciones ordenadas para la entidad Renting (`renting_ofertas`)
export const FICHA_RENTING: { titulo: string; campos: string[] }[] = [
  { titulo: 'Vehículo Renting', campos: ['created_at', 'plate', 'brand', 'model', 'brand_model', 'trim_level', 'vin', 'reg_date', 'km', 'fuel', 'transmission', 'cv', 'engine_cc', 'color', 'jato_id', 'renting_segmento'] },
  { titulo: 'Precios y Cuotas', campos: ['renting_proveedor', 'renting_estado', 'renting_pvp', 'renting_precio_final', 'renting_cuota_minima', 'renting_cuota_24', 'renting_cuota_36', 'renting_cuota_48', 'renting_cuota_60', 'renting_num_cuotas'] },
  { titulo: 'Seguimiento de Oferta', campos: ['renting_fichero', 'renting_primera_carga', 'renting_ultima_carga', 'renting_retirado_en', 'renting_enlace'] },
];

const SECCION_TASACION = new Map<string, string>(FICHA_TASACION.flatMap(sec => sec.campos.map(k => [k, sec.titulo] as [string, string])));
const ORDEN_TASACION = new Map<string, number>(FICHA_TASACION.flatMap(sec => sec.campos).map((k, i) => [k, i] as [string, number]));

const SECCION_FICHA = new Map<string, string>(FICHA_COMPRA_STOCK.flatMap(sec => sec.campos.map(k => [k, sec.titulo] as [string, string])));
const ORDEN_FICHA = new Map<string, number>(FICHA_COMPRA_STOCK.flatMap(sec => sec.campos).map((k, i) => [k, i] as [string, number]));

const SECCION_RENTING = new Map<string, string>(FICHA_RENTING.flatMap(sec => sec.campos.map(k => [k, sec.titulo] as [string, string])));
const ORDEN_RENTING = new Map<string, number>(FICHA_RENTING.flatMap(sec => sec.campos).map((k, i) => [k, i] as [string, number]));

const TASACION_SECTION_KEYS = new Set<string>(ORDEN_TASACION.keys());
const COMPRA_STOCK_SECTION_KEYS = new Set<string>(ORDEN_FICHA.keys());
const RENTING_SECTION_KEYS = new Set<string>(ORDEN_RENTING.keys());

// Productos adicionales de la venta (Care, Gastos, Seguros, Takuma...): un campo Sí/No por producto
export const PREFIJO_PRODUCTO_ADICIONAL = 'producto_adicional__';
// Columna corta: «PA Gastos» (PA = Producto Adicional)
export const ETIQUETA_PRODUCTO_ADICIONAL = 'PA ';
export const nombreProductoDeEtiqueta = (label: string) => label.startsWith(ETIQUETA_PRODUCTO_ADICIONAL) ? label.slice(ETIQUETA_PRODUCTO_ADICIONAL.length) : label;
export const esCampoProductoAdicional = (key: string) => key.startsWith(PREFIJO_PRODUCTO_ADICIONAL);
export const productoDeCampo = (key: string) => key.slice(PREFIJO_PRODUCTO_ADICIONAL.length);
// La clave no depende de mayúsculas: «Care» del catálogo y «CARE» guardado en ventas antiguas son el mismo producto
export const campoDeProducto = (producto: string) => `${PREFIJO_PRODUCTO_ADICIONAL}${producto.trim().toLowerCase()}`;

const SECCION_CONTROLES = 'Búsqueda y fechas';

export const seccionFichaTasacion = (key: string) =>
  UI_CONTROL_ONLY_KEYS.has(key) ? SECCION_CONTROLES : SECCION_TASACION.get(key) || 'Otros campos de Tasación';
export const seccionFichaCompraStock = (key: string) =>
  UI_CONTROL_ONLY_KEYS.has(key) ? SECCION_CONTROLES
    : esCampoProductoAdicional(key) ? 'Registro de Venta'
    : SECCION_FICHA.get(key) || 'Otros campos de Compra y Stock';
export const seccionFichaRenting = (key: string) =>
  UI_CONTROL_ONLY_KEYS.has(key) ? SECCION_CONTROLES : SECCION_RENTING.get(key) || 'Otros campos de Renting';

// Fallback de campos compartidos cuando aún no hay registros cargados en memoria
export const SHARED_VEHICLE_KEYS = new Set([
  'brand', 'model', 'brand_model', 'trim_level', 'plate', 'vin', 'reg_date',
  'km', 'fuel', 'transmission', 'gears', 'cv', 'engine_cc', 'color',
  'interior', 'doors', 'seats', 'jato_id', 'itv_date', 'source',
]);

const CATALOGO_ENTIDAD: Record<ConcreteReportEntity, Set<string>> = {
  tasacion: TASACION_SECTION_KEYS,
  compra_stock: COMPRA_STOCK_SECTION_KEYS,
  renting: RENTING_SECTION_KEYS,
};
const DEFAULT_POR_CLAVE = new Map<string, ReportFieldSetting>(DEFAULT_FIELDS.map((f) => [f.key, f]));

/**
 * ¿Es este campo de la entidad? Tasaciones, Vehículos y Renting son entidades independientes:
 * aunque dos campos se llamen igual (p. ej. Matrícula), cada entidad tiene el suyo.
 * - Los campos conocidos pertenecen a la entidad en cuya ficha están (o la que declaran),
 *   aunque por datos heredados aparezcan también en otra colección.
 * - Los campos descubiertos en los datos pertenecen a las colecciones donde aparecen.
 * - Búsqueda y rango de fechas son controles de filtro válidos en cualquier entidad.
 */
export function perteneceAEntidad(field: Partial<ReportFieldSetting>, entidad: ConcreteReportEntity): boolean {
  const key = LEGACY_FIELD_MAP[field.key || ''] || field.key || '';
  if (!key) return false;
  if (UI_CONTROL_ONLY_KEYS.has(key)) return true;
  if (esCampoProductoAdicional(key)) return entidad === 'compra_stock';
  const conocido = DEFAULT_POR_CLAVE.get(key);
  if (conocido) return CATALOGO_ENTIDAD[entidad].has(key) || conocido.entity === entidad;
  if (Array.isArray(field.entities) && field.entities.length > 0) return field.entities.includes(entidad);
  return field.entity === entidad;
}

function camposPorEntidad(
  campos: ReportFieldSetting[],
  targetEntity: ConcreteReportEntity,
  orderMap: Map<string, number>
): ReportFieldSetting[] {
  // Controles de búsqueda primero; los productos adicionales justo detrás de «Productos Adicionales»
  const orden = (key: string): number | undefined => {
    if (UI_CONTROL_ONLY_KEYS.has(key)) return -1;
    if (esCampoProductoAdicional(key) && orderMap.has('additional_products')) return orderMap.get('additional_products')! + 0.5;
    return orderMap.get(key);
  };
  const deEntidad = campos.filter((f) => perteneceAEntidad(f, targetEntity));
  const enFicha = deEntidad
    .filter((f) => orden(f.key) !== undefined)
    .sort((a, b) => orden(a.key)! - orden(b.key)! || a.label.localeCompare(b.label));
  const resto = deEntidad
    .filter((f) => orden(f.key) === undefined)
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...enFicha, ...resto];
}

export function camposTasacion(campos: ReportFieldSetting[]): ReportFieldSetting[] {
  return camposPorEntidad(campos, 'tasacion', ORDEN_TASACION);
}

// Campos de la categoría Vehículos (Compra y Stock): los de la ficha en su orden y el resto al final.
export function camposCompraStock(campos: ReportFieldSetting[]): ReportFieldSetting[] {
  return camposPorEntidad(campos, 'compra_stock', ORDEN_FICHA);
}

export function camposRenting(campos: ReportFieldSetting[]): ReportFieldSetting[] {
  return camposPorEntidad(campos, 'renting', ORDEN_RENTING);
}

export const getFieldEntity = (field: Partial<ReportFieldSetting>): ReportEntity => {
  if (field.entity) return field.entity;
  if (Array.isArray(field.entities) && field.entities.length > 0) {
    return field.entities.length === 1 ? field.entities[0] : 'general';
  }
  const canonicalKey = LEGACY_FIELD_MAP[field.key || ''] || field.key || '';
  if (ALWAYS_GENERAL_KEYS.has(canonicalKey)) return 'general';
  const defaultField = DEFAULT_FIELDS.find((df) => df.key === canonicalKey);
  if (defaultField?.entity) return defaultField.entity;
  if (field.section === 'renting' || canonicalKey.startsWith('renting_') || RENTING_SECTION_KEYS.has(canonicalKey)) {
    return 'renting';
  }
  if (field.section === 'logistics' || (COMPRA_STOCK_SECTION_KEYS.has(canonicalKey) && !TASACION_SECTION_KEYS.has(canonicalKey))) {
    return 'compra_stock';
  }
  return 'tasacion';
};

/**
 * Construye el catálogo de campos de Informes enriquecido dinámicamente con la
 * pertenencia real de cada campo a `appraisals`, `vehicles` y `renting_ofertas`.
 */
export function buildDynamicFieldsFromRecords(records: any[], productosCatalogo: string[] = []): ReportFieldSetting[] {
  const campos = buildDynamicReportFields({
    records,
    defaultFields: DEFAULT_FIELDS,
    excludedKeys: INTERNAL_EXCLUDED_DYNAMIC_KEYS,
    legacyMap: LEGACY_FIELD_MAP,
    uiOnlyKeys: UI_CONTROL_ONLY_KEYS,
    alwaysGeneralKeys: ALWAYS_GENERAL_KEYS,
    sectionEntityMap: {
      tasacion: TASACION_SECTION_KEYS,
      compra_stock: COMPRA_STOCK_SECTION_KEYS,
      renting: RENTING_SECTION_KEYS,
    },
  });
  return [...campos, ...camposProductosAdicionales(records, productosCatalogo)];
}

/**
 * Un campo Sí/No por cada producto adicional de la venta: los del catálogo
 * (Configuración > Catálogos) y los que ya tienen guardados los coches vendidos.
 */
export function camposProductosAdicionales(records: any[], productosCatalogo: string[] = []): ReportFieldSetting[] {
  const productos = new Map<string, string>();
  const anadir = (p: unknown) => {
    const nombre = String(p ?? '').trim();
    if (nombre && !productos.has(nombre.toLowerCase())) productos.set(nombre.toLowerCase(), nombre);
  };
  productosCatalogo.forEach(anadir);
  for (const r of records || []) {
    if (Array.isArray(r?.additional_products)) r.additional_products.forEach(anadir);
  }
  return [...productos.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((nombre) => ({
      key: campoDeProducto(nombre),
      label: `${ETIQUETA_PRODUCTO_ADICIONAL}${nombre}`,
      section: 'logistics',
      entity: 'compra_stock' as ReportEntity,
      entities: ['compra_stock'] as ConcreteReportEntity[],
      visible: false,
      filterable: false,
    }));
}

/** ¿La venta incluye ese producto adicional? (sin distinguir mayúsculas) */
export function ventaIncluyeProducto(record: any, key: string): boolean {
  const producto = productoDeCampo(key).trim().toLowerCase();
  return Array.isArray(record?.additional_products) &&
    record.additional_products.some((p: unknown) => String(p ?? '').trim().toLowerCase() === producto);
}

export const mergeFieldsConfig = (
  savedConfig?: Partial<ReportFieldSetting>[] | null,
  baseFields: ReportFieldSetting[] = DEFAULT_FIELDS
): ReportFieldSetting[] => {
  if (!savedConfig || !Array.isArray(savedConfig) || savedConfig.length === 0) {
    return baseFields.map((f) => ({ ...f }));
  }
  const result: ReportFieldSetting[] = [];
  const handledKeys = new Set<string>();
  const baseByKey = new Map<string, ReportFieldSetting>(baseFields.map((f) => [f.key, f]));

  // 1. Preserve saved fields order and values (mapping legacy aliases like filter_status -> status)
  savedConfig.forEach((savedField) => {
    if (!savedField.key) return;
    const canonicalKey = LEGACY_FIELD_MAP[savedField.key] || savedField.key;
    const baseField = baseByKey.get(canonicalKey);
    if (baseField) {
      if (!handledKeys.has(baseField.key)) {
        result.push({
          ...baseField,
          visible: savedField.visible !== undefined ? Boolean(savedField.visible) : baseField.visible,
          filterable: savedField.filterable !== undefined ? Boolean(savedField.filterable) : baseField.filterable,
        });
        handledKeys.add(baseField.key);
      } else {
        // If an alias was also present, merge visibility and filterability
        const idx = result.findIndex((r) => r.key === baseField.key);
        if (idx !== -1) {
          result[idx].visible = result[idx].visible || Boolean(savedField.visible);
          result[idx].filterable = result[idx].filterable || Boolean(savedField.filterable);
        }
      }
    }
  });

  // 2. Append missing fields from base catalog
  baseFields.forEach((baseField) => {
    if (!handledKeys.has(baseField.key)) {
      result.push({ ...baseField });
      handledKeys.add(baseField.key);
    }
  });

  return result;
};

// Render component to satisfy test imports and legacy usage
export default function ReportCustomizer() {
  return (
    <div className="space-y-2">
      {DEFAULT_FIELDS.map(f => (
        <div key={f.key}>
          <span>{f.label}</span>
        </div>
      ))}
    </div>
  );
}
