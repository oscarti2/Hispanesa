// Textos descriptivos del coche (los que se publican en portales y en la web) siempre en MAYÚSCULAS.
// Se aplica a cualquier escritura de un coche: solo toca estos campos si vienen en los datos,
// así que las actualizaciones de estado, fotos, etc. pasan sin cambios.

export const CAMPOS_MAYUSCULAS = [
  'brand_model', 'brand', 'model', 'version', 'trim_level', 'color', 'carroceria', 'bodytype',
  'motor', 'fuel', 'transmission', 'interior', 'interior_material', 'etiqueta', 'environmental_badge',
  'sociedad', 'concesionario',
];

export const CAMPOS_MAYUSCULAS_CAR_FEATURES = [
  'brand', 'model', 'version', 'color', 'bodytype', 'motor', 'fuel', 'transmission', 'gearbox',
  'interior_material', 'environmental_badge',
];

export const aMayusculas = (s: string) => s.toLocaleUpperCase('es-ES');

const esObjetoPlano = (v: any) => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

function mayusculasEn<T extends Record<string, any>>(obj: T, campos: string[]): T {
  let copia: any = null;
  for (const campo of campos) {
    const v = obj[campo];
    if (typeof v === 'string' && v !== aMayusculas(v)) {
      copia = copia || { ...obj };
      copia[campo] = aMayusculas(v);
    }
  }
  return copia || obj;
}

export function normalizarTextosVehiculo<T>(datos: T): T {
  if (!esObjetoPlano(datos)) return datos;
  let res: any = mayusculasEn(datos as any, CAMPOS_MAYUSCULAS);
  if (esObjetoPlano(res.car_features)) {
    const cf = mayusculasEn(res.car_features, CAMPOS_MAYUSCULAS_CAR_FEATURES);
    if (cf !== res.car_features) res = { ...res, car_features: cf };
  }
  // Actualizaciones con ruta, p. ej. { 'car_features.color': 'blanco' }
  for (const clave of Object.keys(res)) {
    const [raiz, campo] = clave.split('.');
    if (raiz === 'car_features' && campo && CAMPOS_MAYUSCULAS_CAR_FEATURES.includes(campo) && typeof res[clave] === 'string') {
      const v = aMayusculas(res[clave]);
      if (v !== res[clave]) res = { ...res, [clave]: v };
    }
  }
  return res;
}

// Para la conversión de coches existentes: solo los campos que cambian, o null si ya está bien.
export function cambiosAMayusculas(coche: Record<string, any>): Record<string, any> | null {
  const normalizado: any = normalizarTextosVehiculo(coche);
  if (normalizado === coche) return null;
  const cambios: Record<string, any> = {};
  for (const campo of CAMPOS_MAYUSCULAS) {
    if (normalizado[campo] !== coche[campo]) cambios[campo] = normalizado[campo];
  }
  if (normalizado.car_features !== coche.car_features) cambios.car_features = normalizado.car_features;
  return Object.keys(cambios).length ? cambios : null;
}
