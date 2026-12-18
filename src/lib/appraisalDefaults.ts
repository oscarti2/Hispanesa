import type { Checklist, Dotacion, PhotoEntry } from '../types';

export const PHOTO_LABELS: string[] = [
  'Frontal',
  'Diagonal Delantera Derecha',
  'Lateral Derecho',
  'Diagonal Trasera Derecha',
  'Trasera',
  'Diagonal Trasera Izquierda',
  'Lateral Izquierdo',
  'Diagonal Delantera Izquierda',
  'Rueda/Llanta Delantera Izquierda',
  'Rueda/Llanta Delantera Derecha',
  'Rueda/Llanta Trasera Izquierda',
  'Rueda/Llanta Trasera Derecha',
  'Cuenta Kilómetros',
  'Tapicería',
  'Motor',
  'Maletero',
  'Techo',
  'Ficha Técnica',
  'Ficha Técnica por detrás',
  'Permiso de Circulación Delante',
  'Luna / Parabrisas',
  'Foto Toshiko',
];

export const INITIAL_PHOTOS: PhotoEntry[] = PHOTO_LABELS.map((label, i) => ({
  id: i + 1,
  label,
  url: null,
  isValid: false,
}));

export const INITIAL_CHECKLIST: Checklist = {
  mechanical: {},
  bodywork: {},
  observations: '',
  tires: { frontLeft: 100, frontRight: 100, rearLeft: 100, rearRight: 100 },
};

export const INITIAL_DOTACION: Dotacion = {
  fichaTecnica: false,
  permisoCirculacion: false,
  impuestoCirculacion: false,
  libroMantenimiento: false,
  manuales: false,
  llavePrincipal: false,
  llaveSecundaria: null,
  llaveAnexa: false,
  chaleco: false,
  triangulos: false,
  baliza: false,
  seguroTodoRiesgo: false,
  seguroTerceros: false,
  itvVigor: false,
};

export const DOTACION_FIELDS = [
  { key: 'fichaTecnica', label: 'Ficha Técnica' },
  { key: 'permisoCirculacion', label: 'Permiso Circulación' },
  { key: 'impuestoCirculacion', label: 'Impuesto Circulación' },
  { key: 'libroMantenimiento', label: 'Libro de Mantenimiento' },
  { key: 'manuales', label: 'Manuales' },
  { key: 'llavePrincipal', label: 'Llave Principal' },
  { key: 'llaveSecundaria', label: 'Llave Secundaria' },
  { key: 'llaveAnexa', label: 'Llave Anexa' },
  { key: 'chaleco', label: 'Chaleco' },
  { key: 'triangulos', label: 'Triángulos' },
  { key: 'baliza', label: 'Baliza' },
  { key: 'seguroTodoRiesgo', label: 'Seguro a todo riesgo' },
  { key: 'seguroTerceros', label: 'Seguro a Terceros' },
  { key: 'itvVigor', label: 'itv en Vigor' },
] as const;

export const CHECKLIST_LABELS: Record<string, string> = {
  // Mechanical
  engine: 'Motor / Ruidos',
  clutch: 'Embrague',
  gearbox: 'Caja de Cambios',
  brakes: 'Frenos',
  steering: 'Dirección',
  lights: 'Luces / Faros',
  ac: 'Aire Acondicionado',
  battery: 'Batería / Arranque',
  // Bodywork
  windshield: 'Lunas / Parabrisas',
  seats: 'Asientos / Tapicería',
  paint: 'Pintura General',
  dents: 'Abolladuras',
  scratches: 'Arañazos',
  mirrors: 'Retrovisores',
};

export const ensureChecklist = (chk?: Checklist | null): Checklist => ({
  mechanical: chk?.mechanical ? { ...chk.mechanical } : {},
  bodywork: chk?.bodywork ? { ...chk.bodywork } : {},
  observations: chk?.observations || '',
  bodywork_damages: Array.isArray(chk?.bodywork_damages) ? [...chk.bodywork_damages] : [],
  tires: {
    frontLeft: chk?.tires?.frontLeft ?? 100,
    frontRight: chk?.tires?.frontRight ?? 100,
    rearLeft: chk?.tires?.rearLeft ?? 100,
    rearRight: chk?.tires?.rearRight ?? 100,
  },
});

export function removeUndefinedDeep<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => removeUndefinedDeep(item)) as unknown as T;
  }

  const cleaned: Record<string, unknown> = {};
  Object.keys(obj as Record<string, unknown>).forEach((key) => {
    const val = (obj as Record<string, unknown>)[key];
    if (val !== undefined) {
      cleaned[key] = removeUndefinedDeep(val);
    }
  });
  return cleaned as T;
}

export const normalizePhotos = (photos: PhotoEntry[] | undefined): PhotoEntry[] => {
  const safePhotos = photos || [];
  const usedPhotos = new Set<string>();

  const normalized = PHOTO_LABELS.map((label, index) => {
    let existing = safePhotos.find(
      (p) => p && p.label?.toLowerCase() === label.toLowerCase() && !usedPhotos.has(p.url || p.id.toString())
    );

    if (!existing && label === 'Llanta Delantera Izquierda') {
      existing = safePhotos.find(
        (p) => p && p.label === 'Llantas' && !usedPhotos.has(p.url || p.id.toString())
      );
    }

    if (!existing) {
      existing = safePhotos.find((p) => p && !p.label && !usedPhotos.has(p.url || p.id.toString()));
    }

    if (existing) {
      usedPhotos.add(existing.url || existing.id.toString());
      return {
        ...existing,
        label,
        id: index + 1,
      };
    }

    return {
      id: index + 1,
      label,
      url: null,
      isValid: false,
    };
  });

  const extraPhotos = safePhotos
    .filter((p) => p && !usedPhotos.has(p.url || p.id.toString()))
    .map((p, idx) => ({
      ...p,
      label: p.label || `Foto Extra ${idx + 1}`,
      id: PHOTO_LABELS.length + idx + 1,
    }));

  return [...normalized, ...extraPhotos];
};
