// Garantía de un coche: se calcula por marca y fecha de matriculación y se muestra en la ficha, en los
// informes y se publica en los feeds. Es un módulo sin dependencias (ni navegador ni Firebase) para que
// la web y el servidor usen exactamente la misma regla.

export interface WarrantyConfig {
  specialBrands: string[];
  specialBaseMonths: number;
  thresholdYears: number;
  thresholdMonths: number;
  defaultMonths: number;
}

export const DEFAULT_WARRANTY_CONFIG: WarrantyConfig = {
  specialBrands: ['toyota', 'lexus'],
  specialBaseMonths: 24,
  thresholdYears: 3,
  thresholdMonths: 36,
  defaultMonths: 24
};

export interface WarrantyCalculationResult {
  months: number;
  label: string;
  isSpecialBrand: boolean;
  matchedBrand?: string;
  monthsElapsed: number | null;
  monthsRemainingToThreshold: number | null;
  formulaDescription: string;
}

/**
 * Calculates warranty months based on brand and registration date.
 * Rule:
 * If Toyota or Lexus (or configured special brand):
 *  - > 3 years (>= 36 months elapsed): 24 Months
 *  - < 3 years (< 36 months elapsed): 24 + (36 - (current_month - reg_month)) Months
 * For other cars: 24 Months
 */
export function calculateWarrantyMonths(
  brandOrModel?: string,
  regDateStr?: string | Date,
  config: WarrantyConfig = DEFAULT_WARRANTY_CONFIG,
  currentDate: Date = new Date()
): WarrantyCalculationResult {
  const brandText = (brandOrModel || '').toLowerCase().trim();
  
  const matchedBrand = config.specialBrands.find(b => {
    const trimmed = b.toLowerCase().trim();
    return trimmed.length > 0 && brandText.includes(trimmed);
  });

  const isSpecial = Boolean(matchedBrand);

  if (!isSpecial) {
    return {
      months: config.defaultMonths,
      label: `${config.defaultMonths} Meses`,
      isSpecialBrand: false,
      monthsElapsed: null,
      monthsRemainingToThreshold: null,
      formulaDescription: `Marca general: ${config.defaultMonths} Meses de garantía fija.`
    };
  }

  if (!regDateStr) {
    return {
      months: config.specialBaseMonths,
      label: `${config.specialBaseMonths} Meses`,
      isSpecialBrand: true,
      matchedBrand,
      monthsElapsed: null,
      monthsRemainingToThreshold: null,
      formulaDescription: `Marca ${matchedBrand ? matchedBrand.toUpperCase() : 'especial'} sin fecha de matriculación: ${config.specialBaseMonths} Meses base.`
    };
  }

  let regDate: Date;
  if (regDateStr instanceof Date) {
    regDate = regDateStr;
  } else {
    const trimmed = String(regDateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed) || /^\d{4}-\d{2}/.test(trimmed)) {
      const parts = trimmed.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parts[2] ? parseInt(parts[2], 10) : 1;
      regDate = new Date(y, m - 1, d);
    } else if (/^\d{2}\/\d{2}\/\d{4}/.test(trimmed)) {
      const parts = trimmed.split('/');
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const y = parseInt(parts[2], 10);
      regDate = new Date(y, m - 1, d);
    } else {
      regDate = new Date(trimmed);
    }
  }

  if (isNaN(regDate.getTime())) {
    return {
      months: config.specialBaseMonths,
      label: `${config.specialBaseMonths} Meses`,
      isSpecialBrand: true,
      matchedBrand,
      monthsElapsed: null,
      monthsRemainingToThreshold: null,
      formulaDescription: `Fecha de matriculación no válida: ${config.specialBaseMonths} Meses base.`
    };
  }

  const curYear = currentDate.getFullYear();
  const curMonth = currentDate.getMonth();
  const regYear = regDate.getFullYear();
  const regMonth = regDate.getMonth();

  let monthsElapsed = (curYear - regYear) * 12 + (curMonth - regMonth);
  if (monthsElapsed < 0) monthsElapsed = 0;

  const threshold = config.thresholdMonths || (config.thresholdYears * 12);

  if (monthsElapsed >= threshold) {
    return {
      months: config.specialBaseMonths,
      label: `${config.specialBaseMonths} Meses`,
      isSpecialBrand: true,
      matchedBrand,
      monthsElapsed,
      monthsRemainingToThreshold: 0,
      formulaDescription: `Más de ${config.thresholdYears} años (${monthsElapsed} meses): ${config.specialBaseMonths} Meses de garantía.`
    };
  } else {
    const monthsRemaining = threshold - monthsElapsed;
    const totalMonths = config.specialBaseMonths + monthsRemaining;
    return {
      months: totalMonths,
      label: `${totalMonths} Meses`,
      isSpecialBrand: true,
      matchedBrand,
      monthsElapsed,
      monthsRemainingToThreshold: monthsRemaining,
      formulaDescription: `Menos de ${config.thresholdYears} años: (36 - ${monthsElapsed}) + 24 = ${monthsRemaining} restantes + 24 = ${totalMonths} Meses.`
    };
  }
}

// Configuración de garantía guardada (settings/warranty_config) completada con los valores de fábrica
export function normalizarConfigGarantia(data?: any): WarrantyConfig {
  const d = data || {};
  return {
    specialBrands: Array.isArray(d.specialBrands) && d.specialBrands.length > 0
      ? d.specialBrands
      : DEFAULT_WARRANTY_CONFIG.specialBrands,
    specialBaseMonths: typeof d.specialBaseMonths === 'number' ? d.specialBaseMonths : DEFAULT_WARRANTY_CONFIG.specialBaseMonths,
    thresholdYears: typeof d.thresholdYears === 'number' ? d.thresholdYears : DEFAULT_WARRANTY_CONFIG.thresholdYears,
    thresholdMonths: typeof d.thresholdMonths === 'number' ? d.thresholdMonths : DEFAULT_WARRANTY_CONFIG.thresholdMonths,
    defaultMonths: typeof d.defaultMonths === 'number' ? d.defaultMonths : DEFAULT_WARRANTY_CONFIG.defaultMonths,
  };
}

const comoFecha = (v: any): string | Date | undefined => {
  if (!v) return undefined;
  if (v instanceof Date) return v;
  if (typeof v?.toDate === 'function') return v.toDate(); // Timestamp de Firestore
  return String(v);
};

/**
 * Garantía que se publica en los feeds de un coche, la misma que ve el usuario en la ficha:
 *  1. los meses fijados a mano en la ficha (garantia_calculada o meses_garantia);
 *  2. si no, el texto guardado en el campo garantia (p. ej. "Garantía Oficial");
 *  3. si no, la calculada por marca y fecha de matriculación con la configuración vigente.
 */
export function garantiaParaFeed(data: any, config: WarrantyConfig = DEFAULT_WARRANTY_CONFIG, hoy: Date = new Date()): string {
  const cf = data?.car_features || {};
  const manual = data?.garantia_calculada ?? data?.meses_garantia;
  const meses = typeof manual === 'number' ? manual : (typeof manual === 'string' && manual.trim() !== '' ? Number(manual) : NaN);
  if (Number.isFinite(meses)) return `${meses} meses`;

  const texto = data?.garantia || cf.garantia;
  if (typeof texto === 'string' && texto.trim()) return texto.trim();

  const marca = data?.brand || cf.brand || data?.brand_model || '';
  const matriculacion = comoFecha(data?.reg_date || cf.reg_date || cf.registration_date || cf.registrationDate);
  return `${calculateWarrantyMonths(marca, matriculacion, config, hoy).months} meses`;
}
