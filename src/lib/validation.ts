import { PhotoEntry, Dotacion } from '../types';

export interface ValidationResult {
  isValid: boolean;
  missingPhotos: string[];
  missingSecondKey: boolean;
  errors: string[];
}

export const DEFAULT_PHOTO_CONFIGS = [
  { label: 'Frontal', display: 'Foto Frontal' },
  { label: 'Trasera', display: 'Foto Trasera' },
  { label: 'Lateral Derecho', display: 'Foto Lateral Derecho' },
  { label: 'Lateral Izquierdo', display: 'Foto Lateral Izquierdo' },
  { label: 'Rueda/Llanta Delantera Izquierda', display: 'Foto Rueda Delantera Izquierda' },
  { label: 'Rueda/Llanta Delantera Derecha', display: 'Foto Rueda Delantera Derecha' },
  { label: 'Rueda/Llanta Trasera Izquierda', display: 'Foto Rueda Trasera Izquierda' },
  { label: 'Rueda/Llanta Trasera Derecha', display: 'Foto Rueda Trasera Derecha' },
  { label: 'Luna / Parabrisas', display: 'Foto de la Luna / Parabrisas' },
  { label: 'Tapicería', display: 'Foto del Interior / Tapicería' },
  { label: 'Cuenta Kilómetros', display: 'Foto del Cuenta Kilómetros' },
  { label: 'Permiso de Circulación Delante', display: 'Foto del Permiso de Circulación' },
  { label: 'Ficha Técnica', display: 'Foto de la Ficha Técnica' }
];

const PHOTO_DISPLAY_MAP: Record<string, string> = {
  'Frontal': 'Foto Frontal',
  'Trasera': 'Foto Trasera',
  'Lateral Derecho': 'Foto Lateral Derecho',
  'Lateral Izquierdo': 'Foto Lateral Izquierdo',
  'Rueda/Llanta Delantera Izquierda': 'Foto Rueda Delantera Izquierda',
  'Rueda/Llanta Delantera Derecha': 'Foto Rueda Delantera Derecha',
  'Rueda/Llanta Trasera Izquierda': 'Foto Rueda Trasera Izquierda',
  'Rueda/Llanta Trasera Derecha': 'Foto Rueda Trasera Derecha',
  'Luna / Parabrisas': 'Foto de la Luna / Parabrisas',
  'Tapicería': 'Foto del Interior / Tapicería',
  'Cuenta Kilómetros': 'Foto del Cuenta Kilómetros',
  'Permiso de Circulación Delante': 'Foto del Permiso de Circulación',
  'Ficha Técnica': 'Foto de la Ficha Técnica',
  'Foto Toshiko': 'Foto Toshiko'
};

export function validateAppraisalMandatoryFields(
  photos: PhotoEntry[] | undefined,
  dotacion: Dotacion | undefined,
  userRole: string | undefined,
  brandModel?: string,
  carType?: string,
  isPurchased: boolean = false,
  tipoTasacion?: string,
  retomaRequired?: string[],
  compraRequired?: string[]
): ValidationResult {
  const missingPhotos: string[] = [];
  let missingSecondKey = false;
  const errors: string[] = [];

  const isPurchaseType = carType === 'COMPRA' || carType === 'COMPRA_EXTERNA' || carType === 'DEMO' || carType === 'ALD' || carType === 'RENTING';
  const isTipoCompra = tipoTasacion === 'Compra' || isPurchaseType;
  const isTipoRetoma = tipoTasacion === 'Retoma' || (!tipoTasacion && !isPurchaseType);

  // Admin role is exempt from mandatory checks, as well as purchase types without explicit required photos
  if (userRole === 'admin' || (isTipoCompra && (!compraRequired || compraRequired.length === 0))) {
    return {
      isValid: true,
      missingPhotos: [],
      missingSecondKey: false,
      errors: []
    };
  }

  const needsValidation = userRole === 'invitado' || isPurchased || isTipoRetoma || isTipoCompra;
  if (!needsValidation) {
    return {
      isValid: true,
      missingPhotos: [],
      missingSecondKey: false,
      errors: []
    };
  }

  const safePhotos = photos || [];

  // 1. Minimum photos check
  let photoConfigsToCheck: { label: string; display: string }[] = [];

  if (isTipoCompra) {
    if (compraRequired && compraRequired.length > 0) {
      photoConfigsToCheck = compraRequired.map(label => ({
        label,
        display: PHOTO_DISPLAY_MAP[label] || label
      }));
    }
  } else {
    // Retoma or invitado
    if (retomaRequired && retomaRequired.length > 0) {
      photoConfigsToCheck = retomaRequired.map(label => ({
        label,
        display: PHOTO_DISPLAY_MAP[label] || label
      }));
    } else {
      photoConfigsToCheck = [...DEFAULT_PHOTO_CONFIGS];
    }

    if (userRole === 'vendedor') {
      const isToyotaOrLexus = brandModel && (
        brandModel.toLowerCase().includes('toyota') ||
        brandModel.toLowerCase().includes('lexus')
      );
      if (isToyotaOrLexus && !photoConfigsToCheck.some(c => c.label === 'Foto Toshiko')) {
        photoConfigsToCheck.push({ label: 'Foto Toshiko', display: 'Foto Toshiko' });
      }
    }
  }

  for (const config of photoConfigsToCheck) {
    const photo = safePhotos.find(p => p.label === config.label);
    if (!photo || !photo.url || !photo.url.trim()) {
      missingPhotos.push(config.display);
    }
  }

  // 2. Second key check
  if (dotacion) {
    const secondKeyVal = dotacion.llaveSecundaria;
    if (secondKeyVal !== true && secondKeyVal !== false && (userRole === 'invitado' || isTipoRetoma)) {
      missingSecondKey = true;
    }
  }

  if (missingPhotos.length > 0) {
    const typeLabel = isTipoCompra ? 'Compra' : 'Retoma';
    errors.push(`Faltan fotos obligatorias en ${typeLabel} (${missingPhotos.length}): ${missingPhotos.join(', ')}`);
  }

  if (missingSecondKey) {
    errors.push('Debes especificar obligatoriamente si tiene o no Segunda Llave.');
  }

  return {
    isValid: errors.length === 0,
    missingPhotos,
    missingSecondKey,
    errors
  };
}
