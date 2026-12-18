import { db } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { WarrantyConfig, DEFAULT_WARRANTY_CONFIG, normalizarConfigGarantia } from '../lib/garantia';

// El cálculo vive en lib/garantia: lo comparten la ficha, los informes y los feeds del servidor
export { DEFAULT_WARRANTY_CONFIG, calculateWarrantyMonths } from '../lib/garantia';
export type { WarrantyConfig, WarrantyCalculationResult } from '../lib/garantia';

export async function getWarrantyConfig(): Promise<WarrantyConfig> {
  try {
    const docRef = doc(db, 'settings', 'warranty_config');
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return normalizarConfigGarantia(snap.data());
    }
  } catch (err) {
    console.warn('[WarrantyService] Error fetching warranty config, using defaults:', err);
  }
  return DEFAULT_WARRANTY_CONFIG;
}

export async function saveWarrantyConfig(config: Partial<WarrantyConfig>): Promise<WarrantyConfig> {
  const merged: WarrantyConfig = {
    specialBrands: config.specialBrands || DEFAULT_WARRANTY_CONFIG.specialBrands,
    specialBaseMonths: config.specialBaseMonths ?? DEFAULT_WARRANTY_CONFIG.specialBaseMonths,
    thresholdYears: config.thresholdYears ?? DEFAULT_WARRANTY_CONFIG.thresholdYears,
    thresholdMonths: config.thresholdMonths ?? (config.thresholdYears ? config.thresholdYears * 12 : DEFAULT_WARRANTY_CONFIG.thresholdMonths),
    defaultMonths: config.defaultMonths ?? DEFAULT_WARRANTY_CONFIG.defaultMonths,
  };

  try {
    const docRef = doc(db, 'settings', 'warranty_config');
    await setDoc(docRef, merged, { merge: true });
  } catch (err) {
    console.error('[WarrantyService] Error saving warranty config:', err);
    throw err;
  }

  return merged;
}
