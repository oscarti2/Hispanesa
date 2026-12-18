import { UserRole } from '../types';

export type { UserRole };

export interface RolePermissions {
  create_appraisals: boolean;       // Crear Tasaciones (Añadir Tasación)
  create_demo: boolean;             // Crear Coches Demo (Pestaña DEMO / Añadir Demo)
  create_compra_externa: boolean;   // Crear Compra Externa (Pestaña COMPRA EXTERNA)
  view_compras: boolean;            // Ver pestaña Compras
  view_ald: boolean;                // Ver pestaña de Stock (Sincronización y Stock)
  view_renting: boolean;            // Ver pestaña de Renting
  view_carfax: boolean;             // Consultar y Ver Informe CARFAX
  view_prices: boolean;             // Ver Precios y Oferta de Tasaciones
  edit_prices: boolean;             // Editar Oferta Inteligente y Precio
  edit_all_fields: boolean;         // Editar Todos los Campos de Fichas
  edit_logistics: boolean;          // Editar Campos de Logística y Destino
  maquetar_with_ia: boolean;        // Usar Maquetación con IA para fotos
  view_crm: boolean;                // Acceso a CRM / Enviar a CRM
  print_pdf: boolean;               // Imprimir / Descargar PDF de Tasación
  view_reports: boolean;            // Ver pestaña Informes
  view_all_appraisals: boolean;     // Ver todas las tasaciones de todos los usuarios
  delete_appraisal: boolean;        // Eliminar tasaciones
  invite_users: boolean;            // Ver y usar el botón y modal de Invitar Usuarios por correo
  view_seguros: boolean;            // Ver pestaña Seguros (pólizas e historiales)
  manage_seguros: boolean;          // Alta, asignación, renovación y cancelación de pólizas
  view_financiacion: boolean;       // Ver pólizas de financiación de coches
  manage_financiacion: boolean;     // Alta, cancelación y traspaso de pólizas de financiación
  manage_stock_sales: boolean;      // Gestionar Reservas y Registro de Venta en vehículos de Stock
  generate_ai_stock_photos: boolean; // Generar lotes de fotos de stock con IA (2K) y cambiar color
  view_logistica: boolean;           // Ver pestaña Logística y pedir traslados de coches
}

export const PERMISSION_METADATA: Record<keyof RolePermissions, { label: string; description: string }> = {
  create_appraisals: {
    label: "Crear Tasaciones",
    description: "Permite iniciar una tasación y guardar coches para tasar"
  },
  create_demo: {
    label: "Crear Coches Demo",
    description: "Permite la creación de vehículos tipo DEMO"
  },
  create_compra_externa: {
    label: "Crear Compra Externa",
    description: "Permite la creación de vehículos tipo Compra Externa"
  },
  view_compras: {
    label: "Ver pestaña Compras",
    description: "Permite ver el registro completo de compras realizadas y vehículos vendidos"
  },
  view_ald: {
    label: "Ver pestaña Stock",
    description: "Permite ver el stock de vehículos y acceder a su pestaña"
  },
  view_renting: {
    label: "Ver pestaña Renting",
    description: "Permite ver los vehículos de Renting y acceder a su pestaña"
  },
  view_carfax: {
    label: "Consultar Informe CARFAX",
    description: "Permite ver, consultar y subir/parsear informes de historial CARFAX"
  },
  view_prices: {
    label: "Ver Precios / Ofertas",
    description: "Muestra los precios de tasación sugeridos por la IA y la oferta final"
  },
  edit_prices: {
    label: "Editar Precios / Ofertas",
    description: "Permite modificar los precios, aplicar ofertas y cerrar tasaciones"
  },
  edit_all_fields: {
    label: "Editar Campos de Tasación",
    description: "Permite la edición de todos los detalles técnicos e informativos del vehículo"
  },
  edit_logistics: {
    label: "Editar Logística y Destino",
    description: "Permite editar sociedad, fechas, transportes, ubicaciones y recepción en Compras y Stock"
  },
  maquetar_with_ia: {
    label: "Maquetación de Fotos con IA",
    description: "Habilita la pestaña de Maquetación con IA y la generación de fotos en el showroom virtual"
  },
  view_crm: {
    label: "Acceso a CRM / Enviar",
    description: "Habilita el botón de enviar al CRM y el panel de seguimiento de CRM"
  },
  print_pdf: {
    label: "Imprimir / Descargar PDF",
    description: "Permite imprimir la ficha técnica del vehículo o descargar el informe de tasación"
  },
  view_reports: {
    label: "Ver pestaña de Informes",
    description: "Permite el acceso a estadísticas, exportaciones de datos y reportes mensuales"
  },
  view_all_appraisals: {
    label: "Ver Todas las Tasaciones",
    description: "Permite ver todas las tasaciones del sistema (si está desmarcado, solo verá las suyas propias)"
  },
  delete_appraisal: {
    label: "Eliminar Tasaciones",
    description: "Permite eliminar de forma permanente registros de tasaciones del sistema"
  },
  invite_users: {
    label: "Invitar Usuarios",
    description: "Permite ver y utilizar el botón y modal de Invitar Usuarios por correo en la vista de tasaciones"
  },
  view_seguros: {
    label: "Ver Seguros",
    description: "Permite acceder a la pestaña Seguros y consultar pólizas, asignaciones a coches e historiales"
  },
  manage_seguros: {
    label: "Gestionar Seguros",
    description: "Permite dar de alta pólizas, asignarlas o quitarlas de coches, renovarlas y cancelarlas"
  },
  view_financiacion: {
    label: "Ver Financiación",
    description: "Permite acceder a Pólizas > Financiación y consultar las pólizas de financiación de los coches"
  },
  manage_financiacion: {
    label: "Gestionar Financiación",
    description: "Permite dar de alta pólizas de financiación, editarlas, cancelarlas y traspasarlas"
  },
  manage_stock_sales: {
    label: "Gestionar Reservas y Ventas en Stock",
    description: "Permite marcar o editar la Reserva de Coche y el Registro de Venta en vehículos de Stock"
  },
  generate_ai_stock_photos: {
    label: "Generar Fotos de Stock con IA",
    description: "Permite generar lotes de fotos de stock con IA (2K) y cambiar el color de lotes existentes cuando el módulo global está activo"
  },
  view_logistica: {
    label: "Ver Logística",
    description: "Permite ver la pestaña Logística, pedir traslados de coches y confirmar su recepción"
  }
};

export const DEFAULT_ROLE_PERMISSIONS: Record<string, RolePermissions> = {
  admin: {
    create_appraisals: true,
    create_demo: true,
    create_compra_externa: true,
    view_compras: true,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: true,
    edit_prices: true,
    edit_all_fields: true,
    edit_logistics: true,
    maquetar_with_ia: true,
    view_crm: true,
    print_pdf: true,
    view_reports: true,
    view_all_appraisals: true,
    delete_appraisal: true,
    invite_users: true,
    view_seguros: true,
    manage_seguros: true,
    view_financiacion: true,
    manage_financiacion: true,
    manage_stock_sales: true,
    generate_ai_stock_photos: true,
    view_logistica: true
  },
  'tasador-creador': {
    create_appraisals: true,
    create_demo: true,
    create_compra_externa: true,
    view_compras: true,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: true,
    edit_prices: true,
    edit_all_fields: true,
    edit_logistics: true,
    maquetar_with_ia: true,
    view_crm: true,
    print_pdf: true,
    view_reports: false,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: true,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  tasador: {
    create_appraisals: true,
    create_demo: false,
    create_compra_externa: true,
    view_compras: true,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: true,
    edit_prices: true,
    edit_all_fields: true,
    edit_logistics: false,
    maquetar_with_ia: true,
    view_crm: true,
    print_pdf: true,
    view_reports: true,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: true,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  empleado: {
    create_appraisals: true,
    create_demo: false,
    create_compra_externa: true,
    view_compras: true,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: true,
    edit_prices: false,
    edit_all_fields: false,
    edit_logistics: true,
    maquetar_with_ia: true,
    view_crm: true,
    print_pdf: true,
    view_reports: false,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: false,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  usuario: {
    create_appraisals: true,
    create_demo: false,
    create_compra_externa: false,
    view_compras: false,
    view_ald: false,
    view_renting: false,
    view_carfax: false,
    view_prices: true,
    edit_prices: false,
    edit_all_fields: false,
    edit_logistics: false,
    maquetar_with_ia: true,
    view_crm: false,
    print_pdf: true,
    view_reports: false,
    view_all_appraisals: false,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: false,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  vendedor: {
    create_appraisals: true,
    create_demo: false,
    create_compra_externa: true,
    view_compras: false,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: true,
    edit_prices: false,
    edit_all_fields: false,
    edit_logistics: false,
    maquetar_with_ia: true,
    view_crm: false,
    print_pdf: true,
    view_reports: false,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: true,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: false,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  invitado: {
    create_appraisals: true,
    create_demo: false,
    create_compra_externa: false,
    view_compras: false,
    view_ald: false,
    view_renting: false,
    view_carfax: false,
    view_prices: false,
    edit_prices: false,
    edit_all_fields: false,
    edit_logistics: false,
    maquetar_with_ia: false,
    view_crm: false,
    print_pdf: false,
    view_reports: false,
    view_all_appraisals: false,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: false,
    generate_ai_stock_photos: false,
    view_logistica: false
  },
  // Financiero: pólizas de seguros y de financiación; consulta los coches sin poder editarlos
  financiero: {
    create_appraisals: false,
    create_demo: false,
    create_compra_externa: false,
    view_compras: true,
    view_ald: true,
    view_renting: false,
    view_carfax: false,
    view_prices: true,
    edit_prices: false,
    edit_all_fields: false,
    edit_logistics: false,
    maquetar_with_ia: false,
    view_crm: false,
    print_pdf: false,
    view_reports: true,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: true,
    manage_seguros: true,
    view_financiacion: true,
    manage_financiacion: true,
    manage_stock_sales: false,
    generate_ai_stock_photos: false,
    view_logistica: true
  },
  // Mantenimiento: corrige datos y fotos de los coches; no crea, borra ni ve precios
  mantenimiento: {
    create_appraisals: false,
    create_demo: false,
    create_compra_externa: false,
    view_compras: true,
    view_ald: true,
    view_renting: true,
    view_carfax: true,
    view_prices: false,
    edit_prices: false,
    edit_all_fields: true,
    edit_logistics: true,
    maquetar_with_ia: true,
    view_crm: false,
    print_pdf: false,
    view_reports: false,
    view_all_appraisals: true,
    delete_appraisal: false,
    invite_users: false,
    view_seguros: false,
    manage_seguros: false,
    view_financiacion: false,
    manage_financiacion: false,
    manage_stock_sales: true,
    generate_ai_stock_photos: false,
    view_logistica: true
  }
};

/**
 * Checks if a specific role has a permission.
 * Admin role always returns true.
 * @param permissions Stored permissions state from Firestore (loaded from settings/role_permissions document)
 * @param role The user's role string
 * @param permissionKey Stored key for the permission
 */
export function hasPermission(
  permissions: Record<string, Partial<RolePermissions> | Record<string, boolean>> | null | undefined,
  role: string | undefined,
  permissionKey: keyof RolePermissions
): boolean {
  if (!role) return false;
  if (role === 'admin') return true; // Super-Admin has absolute power
  
  // Hard constraints: 'invitado' (clients) can NEVER see reports, manage stock sales, or generate AI stock photos
  if (
    role === 'invitado' &&
    (permissionKey === 'view_reports' ||
      permissionKey === 'manage_stock_sales' ||
      permissionKey === 'generate_ai_stock_photos' ||
      permissionKey === 'view_logistica')
  ) {
    return false;
  }
  
  // Check loaded custom permissions first
  if (permissions && permissions[role] && permissions[role][permissionKey] !== undefined) {
    return permissions[role][permissionKey];
  }
  
  // Fallback to default presets
  const defaults = DEFAULT_ROLE_PERMISSIONS[role];
  if (defaults) {
    return defaults[permissionKey];
  }

  const customMeta = getCustomRolesMap(permissions)[role];
  if (customMeta && DEFAULT_ROLE_PERMISSIONS[customMeta.baseRole]) {
    return DEFAULT_ROLE_PERMISSIONS[customMeta.baseRole][permissionKey];
  }
  
  return false;
}

// Datos financieros del coche (compra, costes, IVA, margen...): los ve el Súper-Admin y cada
// usuario con la casilla "Ver datos financieros", sea cual sea su rol.
export function puedeVerDatosFinancieros(user?: { role?: string; ver_datos_financieros?: boolean } | null): boolean {
  return user?.role === 'admin' || user?.ver_datos_financieros === true;
}

// Campos de Informes e histórico que solo se muestran con ese acceso
// Nota: 'tipo_iva' (régimen IVA/REBU) es informativo de venta para autónomos y se muestra en solo lectura
// en Datos de Venta y en las tarjetas de Stock; el importe 'iva' en € sigue siendo exclusivamente financiero.
export const CAMPOS_FINANCIEROS = [
  'precio_compra_entrada', 'precio_compra', 'purchase_price', 'precio_coste_final', 'margen',
  'gastos_cuotas', 'gastos_cuotas_seguros', 'reacond', 'imp_vales', 'iva', 'tipo_vo',
  'impuesto_matriculacion', 'peritacion_danos', 'franquicias', 'valor_tasacion',
];

// Elimina campos financieros de una ficha antes de enviarla al cliente si el usuario no tiene permiso financiero
export function stripFinancialFieldsIfUnauthorized<T extends Record<string, any>>(
  record: T,
  user?: { role?: string; ver_datos_financieros?: boolean } | null
): T {
  if (!record || typeof record !== 'object' || puedeVerDatosFinancieros(user)) return record;
  const copy: Record<string, any> = { ...record };
  for (const field of CAMPOS_FINANCIEROS) {
    delete copy[field];
  }
  return copy as T;
}

// Roles autorizados por firestore.rules (isStaff() || leeTodosLosCoches()) a listar toda la colección `appraisals`
// directamente desde el SDK cliente de Firestore. Otros roles (como `vendedor`, `usuario` o `invitado`) deben
// leer vía API (`/api/appraisals`) o acotar sus consultas Firestore a registros propios (`userId`/`user_id`).
export type BaseSystemRole =
  | 'admin'
  | 'tasador-creador'
  | 'tasador'
  | 'empleado'
  | 'vendedor'
  | 'financiero'
  | 'mantenimiento'
  | 'invitado'
  | 'usuario';

export type CustomRoleBaseProfile = Exclude<BaseSystemRole, 'admin' | 'invitado'>;

export interface CustomRoleDefinition {
  id: string;
  label: string;
  description?: string;
  baseRole: CustomRoleBaseProfile;
  createdAt?: string;
}

export const CUSTOM_ROLES_METADATA_KEY = '_customRoles';

export const BUILTIN_ROLE_LIST: Array<{ id: BaseSystemRole; label: string }> = [
  { id: 'vendedor', label: 'Vendedor' },
  { id: 'tasador', label: 'Tasador' },
  { id: 'tasador-creador', label: 'Responsable' },
  { id: 'empleado', label: 'Administración' },
  { id: 'financiero', label: 'Financiero' },
  { id: 'mantenimiento', label: 'Mantenimiento' },
  { id: 'invitado', label: 'Invitado (Cliente)' },
  { id: 'usuario', label: 'Usuario' },
  { id: 'admin', label: 'Súper-Admin' },
];

export const CUSTOM_ROLE_BASE_PROFILES: Array<{ id: CustomRoleBaseProfile; label: string; hint: string }> = [
  { id: 'vendedor', label: 'Vendedor', hint: 'Ve catálogo y crea tasaciones; sin edición directa de valoraciones en BD' },
  { id: 'tasador', label: 'Tasador', hint: 'Acceso staff completo a tasaciones y valoraciones' },
  { id: 'tasador-creador', label: 'Responsable', hint: 'Acceso staff + compras, demos y logística' },
  { id: 'empleado', label: 'Administración', hint: 'Lectura global de coches y gestión administrativa/logística' },
  { id: 'financiero', label: 'Financiero', hint: 'Lectura global de coches y acceso a Seguros/Financiación' },
  { id: 'mantenimiento', label: 'Mantenimiento', hint: 'Edición de datos y fotos de coches sin crear ni borrar' },
  { id: 'usuario', label: 'Usuario básico', hint: 'Solo acceso a sus propias tasaciones en BD' },
];

export function isBuiltInRole(role: string | undefined | null): role is BaseSystemRole {
  return !!role && Object.prototype.hasOwnProperty.call(DEFAULT_ROLE_PERMISSIONS, role);
}

export function slugifyCustomRoleId(name: string): string {
  const base = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return base ? `custom_${base}` : '';
}

export function getCustomRolesMap(
  permissions: Record<string, any> | null | undefined
): Record<string, CustomRoleDefinition> {
  if (!permissions || typeof permissions !== 'object') return {};
  const raw = permissions[CUSTOM_ROLES_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, CustomRoleDefinition> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, any>;
    const id = String(obj.id || key).trim();
    const label = String(obj.label || '').trim();
    const baseRole = String(obj.baseRole || 'usuario').trim() as CustomRoleBaseProfile;
    const validBases: CustomRoleBaseProfile[] = [
      'vendedor',
      'tasador',
      'tasador-creador',
      'empleado',
      'financiero',
      'mantenimiento',
      'usuario',
    ];
    if (!id || !label || isBuiltInRole(id)) continue;
    out[id] = {
      id,
      label,
      description: obj.description ? String(obj.description).trim() : '',
      baseRole: validBases.includes(baseRole) ? baseRole : 'usuario',
      createdAt: obj.createdAt ? String(obj.createdAt) : undefined,
    };
  }
  return out;
}

export function getCustomRolesList(
  permissions: Record<string, any> | null | undefined
): CustomRoleDefinition[] {
  return Object.values(getCustomRolesMap(permissions)).sort((a, b) =>
    a.label.localeCompare(b.label, 'es')
  );
}

export function getAllRolesList(
  permissions: Record<string, any> | null | undefined,
  opts: { includeAdmin?: boolean; includeUsuario?: boolean } = {}
): Array<{ id: string; label: string; isCustom: boolean; baseRole?: CustomRoleBaseProfile; description?: string }> {
  const includeAdmin = opts.includeAdmin !== false;
  const includeUsuario = opts.includeUsuario === true;
  const builtIn = BUILTIN_ROLE_LIST.filter((r) => {
    if (!includeAdmin && r.id === 'admin') return false;
    if (!includeUsuario && r.id === 'usuario') return false;
    return true;
  }).map((r) => ({ id: r.id, label: r.label, isCustom: false }));

  const custom = getCustomRolesList(permissions).map((c) => ({
    id: c.id,
    label: c.label,
    isCustom: true,
    baseRole: c.baseRole,
    description: c.description,
  }));

  return [...builtIn, ...custom];
}

export function getEffectiveBaseRole(
  role: string | undefined | null,
  permissions?: Record<string, any> | null,
  explicitBaseRole?: string | null
): string | undefined {
  if (!role) return undefined;
  if (isBuiltInRole(role)) return role;
  if (explicitBaseRole && isBuiltInRole(explicitBaseRole) && explicitBaseRole !== 'admin') {
    return explicitBaseRole;
  }
  const custom = getCustomRolesMap(permissions)[role];
  if (custom) return custom.baseRole;
  return undefined;
}

export const FIRESTORE_STAFF_ROLES = ['admin', 'tasador', 'tasador-creador'] as const;
export const FIRESTORE_GLOBAL_APPRAISALS_READ_ROLES = [
  'admin',
  'tasador',
  'tasador-creador',
  'financiero',
  'mantenimiento',
  'empleado',
] as const;

export function isFirestoreStaffRole(role: string | undefined, baseRole?: string | null): boolean {
  const effective = isBuiltInRole(role) ? role : (baseRole && baseRole !== 'admin' ? baseRole : role);
  return !!effective && (FIRESTORE_STAFF_ROLES as readonly string[]).includes(effective);
}

export function canReadAllAppraisalsDirectlyInFirestore(role: string | undefined, baseRole?: string | null): boolean {
  const effective = isBuiltInRole(role) ? role : (baseRole && baseRole !== 'admin' ? baseRole : role);
  return !!effective && (FIRESTORE_GLOBAL_APPRAISALS_READ_ROLES as readonly string[]).includes(effective);
}

// firestore.rules bloquea 'valuation_data', 'final_offer' y 'source_appraisal_id' al crear fichas y campos protegidos al actualizarlas desde roles no-staff.
export function sanitizeAppraisalPayloadForRole<T extends Record<string, any>>(
  payload: T,
  role?: string,
  mode: 'create' | 'update' = 'create',
  baseRole?: string | null
): T {
  const effective = isBuiltInRole(role) ? role : (baseRole && baseRole !== 'admin' ? baseRole : role);
  if (isFirestoreStaffRole(role, baseRole)) return payload;
  if (mode === 'update' && effective === 'mantenimiento') return payload;
  const copy: Record<string, any> = { ...payload };
  delete copy.valuation_data;
  delete copy.final_offer;
  delete copy.source_appraisal_id;
  if (mode === 'update') {
    delete copy.user_id;
    delete copy.userId;
    delete copy.precio_compra_entrada;
    delete copy.precio_coste_final;
    delete copy.margen;
    delete copy.valor_tasacion;
    delete copy.carfax_data;
    delete copy.created_at;
  }
  return copy as T;
}

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Súper-Admin',
  'tasador-creador': 'Responsable',
  tasador: 'Tasador',
  empleado: 'Administración',
  vendedor: 'Vendedor',
  financiero: 'Financiero',
  mantenimiento: 'Mantenimiento',
  invitado: 'Cliente',
  usuario: 'Usuario',
};

export function getRoleLabel(
  role?: string | null,
  permissions?: Record<string, any> | null
): string {
  if (!role) return '';
  if (ROLE_LABELS[role]) return ROLE_LABELS[role];
  const custom = getCustomRolesMap(permissions)[role];
  if (custom?.label) return custom.label;
  return role;
}


