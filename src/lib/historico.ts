// Histórico del coche: qué campo cambió, de qué valor a cuál, quién y cuándo.
// Lo usan la ficha, las importaciones y las sincronizaciones del servidor.

export const SISTEMA_ALD = { id: 'system', nombre: 'Sistema ALD' };
export const SISTEMA_WALCU = { id: 'system', nombre: 'Sistema Walcu' };

// Datos internos que no son cambios de la ficha
const CAMPOS_IGNORADOS = new Set(['id', 'created_at', 'updated_at', 'vehicle_history', 'manually_modified_fields']);

// Fotos e informes: se anota un resumen, no el contenido. La clave no es la del campo real,
// porque el servidor toma las claves del histórico como campos que la sincronización no debe pisar.
const FOTOS: Record<string, string> = {
  photos: 'fotos',
  exposition_photos: 'fotos_exposicion',
  damage_photos: 'fotos_danos',
  maquetadas: 'fotos_maquetadas',
};
const INFORMES: Record<string, string> = {
  carfax_data: 'informe_carfax',
  market_recommendation: 'recomendacion_precio',
  delivery_comparison: 'comparativa_entrega',
  jato_data: 'datos_jato',
  jato_specs: 'equipamiento_jato',
};

export const ETIQUETAS_HISTORICO: Record<string, string> = {
  fotos: 'Fotos',
  fotos_exposicion: 'Fotos de exposición',
  fotos_danos: 'Fotos de daños',
  fotos_maquetadas: 'Fotos maquetadas',
  informe_carfax: 'Informe Carfax',
  datos_jato: 'Ficha técnica JATO',
  equipamiento_jato: 'Equipamiento JATO',
  jato_id: 'Código JATO',
  jato_selected_options: 'Extras JATO seleccionados',
  recomendacion_precio: 'Recomendación de precio',
  comparativa_entrega: 'Comparativa de entrega',
  recepcion: 'Recepción',
  traslado_logistica: 'Traslado (Logística)',
  gastos_cuotas_seguros: 'Cuotas (€)',
  brand_model: 'Marca / Modelo',
  trim_level: 'Acabado',
  car_type: 'Tipo de registro',
  status: 'Estado',
  sold_date: 'Fecha de venta',
  reservation_receipt_url: 'Comprobante de reserva',
  facilitea: 'Facilitea',
  argumento_marca: 'Plantilla de argumento',
  argumento: 'Argumento comercial',
  sale_price: 'Precio de venta',
  sale_type: 'Tipo de venta',
  seller_user_id: 'Vendedor',
  additional_products: 'Productos adicionales',
  sociedad_venta: 'Sociedad que vende',
  comprador_nombre: 'Comprador',
  entidad_financiera: 'Entidad financiera',
  cantidad_financiada: 'Cantidad financiada',
  tarifa_aplicada: 'Tarifa aplicada',
  meses_financiacion: 'Meses financiación',
  seguros_aplicados: 'Seguros aplicados',
};

const esObjeto = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && typeof v.toDate !== 'function';

// Forma comparable: vacío = sin valor, y da igual mayúsculas, tipo (21 y "21") u orden de las claves
function canonico(v: any): any {
  if (v === undefined || v === null || v === '') return undefined;
  if (v instanceof Date) return v.toISOString();
  if (typeof v?.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(canonico);
  if (esObjeto(v)) {
    const res: Record<string, any> = {};
    Object.keys(v).sort().forEach(k => {
      const c = canonico(v[k]);
      if (c !== undefined) res[k] = c;
    });
    return Object.keys(res).length ? res : undefined;
  }
  return String(v).trim().toUpperCase();
}

const iguales = (a: any, b: any) => JSON.stringify(canonico(a)) === JSON.stringify(canonico(b));

// Valor que se puede guardar en Firestore, sin el contenido de listas de objetos
function valorGuardable(v: any): any {
  if (v === undefined || v === '') return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v?.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.some(x => x && typeof x === 'object') ? `${v.length} elementos` : v;
  return v;
}

// Solo lo que cambió de un objeto, para que el histórico no crezca con datos repetidos
function diferencia(antes: any, despues: any): { old: any; new: any } {
  if (!esObjeto(antes) && !esObjeto(despues)) return { old: valorGuardable(antes), new: valorGuardable(despues) };
  const a = esObjeto(antes) ? antes : {};
  const d = esObjeto(despues) ? despues : {};
  const res = { old: {} as any, new: {} as any };
  new Set([...Object.keys(a), ...Object.keys(d)]).forEach(k => {
    if (iguales(a[k], d[k])) return;
    const dif = diferencia(a[k], d[k]);
    res.old[k] = dif.old;
    res.new[k] = dif.new;
  });
  return res;
}

const cuantasFotos = (v: any) => {
  const n = Array.isArray(v) ? v.filter(f => f?.url).length : 0;
  return `${n} ${n === 1 ? 'foto' : 'fotos'}`;
};

export function calcularCambios(antes: any, datos: any): Record<string, { old: any; new: any }> {
  const cambios: Record<string, { old: any; new: any }> = {};
  Object.keys(datos || {}).forEach(campo => {
    if (CAMPOS_IGNORADOS.has(campo) || datos[campo] === undefined) return;
    const previo = antes?.[campo];
    if (iguales(previo, datos[campo])) return;
    if (FOTOS[campo]) {
      const anterior = cuantasFotos(previo);
      const nuevo = cuantasFotos(datos[campo]);
      cambios[FOTOS[campo]] = { old: anterior, new: anterior === nuevo ? `${nuevo} (modificadas)` : nuevo };
    } else if (INFORMES[campo]) {
      cambios[INFORMES[campo]] = { old: previo ? 'Anterior' : null, new: datos[campo] ? 'Actualizado' : 'Eliminado' };
    } else {
      cambios[campo] = diferencia(previo, datos[campo]);
    }
  });
  return cambios;
}

export function entradaHistorico(cambios: Record<string, { old: any; new: any }>, usuario: { id?: string; nombre?: string } | null | undefined) {
  return {
    date: new Date().toISOString(),
    user_id: usuario?.id || 'unknown',
    user_name: usuario?.nombre || 'Usuario',
    changes: cambios,
  };
}

// Para quien ya tiene el coche leído (servidor, importación): añade la entrada si algo cambia
export function conHistorico<T extends Record<string, any>>(antes: any, datos: T, usuario: { id?: string; nombre?: string }): T & { vehicle_history?: any[] } {
  const cambios = calcularCambios(antes, datos);
  if (!Object.keys(cambios).length) return datos;
  return { ...datos, vehicle_history: [...(antes?.vehicle_history || []), entradaHistorico(cambios, usuario)] };
}

// Cargas automáticas: solo se anotan en coches de nuestras sociedades. Los de Ayvens no tienen
// sociedad, se cargan a diario y sus precios los impone Ayvens.
export function conHistoricoDeSociedad<T extends Record<string, any>>(antes: any, datos: T, usuario: { id?: string; nombre?: string }): T & { vehicle_history?: any[] } {
  return antes?.sociedad || datos?.sociedad ? conHistorico(antes, datos, usuario) : datos;
}

// El alta ya queda guardada en el propio coche, también en los antiguos
export function creacionDe(coche: any): { fecha: Date | null; usuario: string } {
  const c = coche?.created_at;
  let fecha: Date | null = null;
  if (typeof c?.toDate === 'function') fecha = c.toDate();
  else if (typeof c?.seconds === 'number') fecha = new Date(c.seconds * 1000);
  else if (c) fecha = new Date(c);
  if (fecha && isNaN(fecha.getTime())) fecha = null;
  return { fecha, usuario: coche?.entry_user_name || coche?.user_name || coche?.username || 'No registrado' };
}
