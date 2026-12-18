/**
 * Derives the trim_level (version / acabado) for a vehicle if trim_level is missing or empty.
 * Example:
 * brand_model: "Lexus NX 300H PREMIUM 2WD"
 * brand: "Lexus", model: "NX"
 * -> returns "300H PREMIUM 2WD"
 */
export function getDerivedVersion(vehicle: {
  trim_level?: string | null;
  car_features?: { version?: string; variant?: string; brand?: string; model?: string } | null;
  brand_model?: string | null;
  brand?: string | null;
  model?: string | null;
} | null | undefined): string {
  if (!vehicle) return '';

  if (vehicle.trim_level && vehicle.trim_level.trim()) {
    return vehicle.trim_level.trim();
  }
  if (vehicle.car_features?.version && vehicle.car_features.version.trim()) {
    return vehicle.car_features.version.trim();
  }
  if (vehicle.car_features?.variant && vehicle.car_features.variant.trim()) {
    return vehicle.car_features.variant.trim();
  }

  const full = (vehicle.brand_model || '').trim();
  if (!full) return '';

  let brand = (vehicle.brand || vehicle.car_features?.brand || '').trim();
  let model = (vehicle.model || vehicle.car_features?.model || '').trim();

  let remaining = full;

  // 1. Remove brand from start if present
  if (brand) {
    const bLower = brand.toLowerCase();
    if (remaining.toLowerCase().startsWith(bLower)) {
      remaining = remaining.substring(brand.length).trim();
    } else {
      const normalizedB = bLower.replace(/[-_]/g, ' ');
      const normalizedR = remaining.toLowerCase().replace(/[-_]/g, ' ');
      if (normalizedR.startsWith(normalizedB)) {
        remaining = remaining.substring(brand.length).trim();
      }
    }
  } else {
    // Guess brand from first word of brand_model
    const firstWord = full.split(' ')[0];
    if (firstWord) {
      brand = firstWord;
      if (remaining.toLowerCase().startsWith(firstWord.toLowerCase())) {
        remaining = remaining.substring(firstWord.length).trim();
      }
    }
  }

  // 2. Remove model from start if present
  if (model) {
    const mLower = model.toLowerCase();
    if (remaining.toLowerCase().startsWith(mLower)) {
      remaining = remaining.substring(model.length).trim();
    } else {
      const modelParts = model.split(/[\s-_]+/);
      let temp = remaining;
      let matchedAny = false;
      for (const part of modelParts) {
        if (part && temp.toLowerCase().startsWith(part.toLowerCase())) {
          temp = temp.substring(part.length).trim();
          matchedAny = true;
        }
      }
      if (matchedAny) {
        remaining = temp;
      }
    }
  } else {
    // Guess model from next word of remaining
    const nextWord = remaining.split(' ')[0];
    if (nextWord) {
      model = nextWord;
      if (remaining.toLowerCase().startsWith(nextWord.toLowerCase())) {
        remaining = remaining.substring(nextWord.length).trim();
      }
    }
  }

  return remaining.trim();
}
