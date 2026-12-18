import { describe, it, expect } from 'vitest';
import { validateAppraisalMandatoryFields } from '../../lib/validation';
import { PhotoEntry, Dotacion } from '../../types';

describe('Appraisal Mandatory Fields Validation', () => {
  const getMockPhotos = (filled: boolean): PhotoEntry[] => {
    const labels = [
      "Frontal", "Diagonal Delantera Derecha", "Lateral Derecho", "Diagonal Trasera Derecha",
      "Trasera", "Diagonal Trasera Izquierda", "Lateral Izquierdo", "Diagonal Delantera Izquierda",
      "Rueda/Llanta Delantera Izquierda", "Rueda/Llanta Delantera Derecha", "Rueda/Llanta Trasera Izquierda", "Rueda/Llanta Trasera Derecha",
      "Cuenta Kilómetros", "Tapicería", "Motor", "Maletero", "Techo",
      "Ficha Técnica", "Ficha Técnica por detrás", "Permiso de Circulación Delante", "Luna / Parabrisas", "Foto Toshiko"
    ];
    return labels.map((label, i) => ({
      id: i,
      label,
      url: filled ? `https://example.com/photo_${label.replace(/\s+/g, '_')}.jpg` : '',
      isValid: true
    }));
  };

  const mockDotacion: Dotacion = {
    fichaTecnica: false,
    permisoCirculacion: false,
    impuestoCirculacion: false,
    libroMantenimiento: false,
    manuales: false,
    llavePrincipal: false,
    llaveSecundaria: null, // starts as null (not selected)
    llaveAnexa: false,
    chaleco: false,
    triangulos: false,
    baliza: false,
    seguroTodoRiesgo: false,
    seguroTerceros: false,
    itvVigor: false,
  };

  it('exempts admin role from all mandatory checks', () => {
    // Even with empty photos and unselected second key, admin is valid
    const emptyPhotos = getMockPhotos(false);
    const result = validateAppraisalMandatoryFields(emptyPhotos, mockDotacion, 'admin');
    expect(result.isValid).toBe(true);
    expect(result.errors.length).toBe(0);
  });

  it('requires minimum photos for invitado', () => {
    const emptyPhotos = getMockPhotos(false);
    // Even if we provide a valid second key, empty photos should fail
    const dotWithKey = { ...mockDotacion, llaveSecundaria: true };
    const result = validateAppraisalMandatoryFields(emptyPhotos, dotWithKey, 'invitado');
    
    expect(result.isValid).toBe(false);
    expect(result.missingPhotos.length).toBeGreaterThan(0);
    expect(result.missingPhotos).toContain('Foto Frontal');
    expect(result.missingPhotos).toContain('Foto Trasera');
    expect(result.missingPhotos).toContain('Foto Lateral Derecho');
    expect(result.missingPhotos).toContain('Foto Lateral Izquierdo');
    expect(result.missingPhotos).toContain('Foto de la Luna / Parabrisas');
    expect(result.missingPhotos).toContain('Foto del Interior / Tapicería');
  });

  it('requires second key (llaveSecundaria) to be explicitly specified for invitado', () => {
    const filledPhotos = getMockPhotos(true);
    // Starts as null (unselected)
    const resultNull = validateAppraisalMandatoryFields(filledPhotos, mockDotacion, 'invitado');
    expect(resultNull.isValid).toBe(false);
    expect(resultNull.missingSecondKey).toBe(true);

    // If second key is false, it is valid (explicitly chosen NO)
    const resultFalse = validateAppraisalMandatoryFields(filledPhotos, { ...mockDotacion, llaveSecundaria: false }, 'invitado');
    expect(resultFalse.isValid).toBe(true);
    expect(resultFalse.missingSecondKey).toBe(false);

    // If second key is true, it is valid (explicitly chosen YES)
    const resultTrue = validateAppraisalMandatoryFields(filledPhotos, { ...mockDotacion, llaveSecundaria: true }, 'vendedor');
    expect(resultTrue.isValid).toBe(true);
    expect(resultTrue.missingSecondKey).toBe(false);
  });

  it('exempts COMPRA_EXTERNA car_type from all mandatory checks even for non-admin roles', () => {
    const emptyPhotos = getMockPhotos(false);
    const result = validateAppraisalMandatoryFields(emptyPhotos, mockDotacion, 'vendedor', undefined, 'COMPRA_EXTERNA');
    expect(result.isValid).toBe(true);
    expect(result.errors.length).toBe(0);
    expect(result.missingPhotos.length).toBe(0);
    expect(result.missingSecondKey).toBe(false);
  });

  it('exempts Compra tipo_tasacion from photo and key checks for non-admin roles', () => {
    const emptyPhotos = getMockPhotos(false);
    const result = validateAppraisalMandatoryFields(emptyPhotos, mockDotacion, 'vendedor', undefined, 'TASACION', false, 'Compra');
    expect(result.isValid).toBe(true);
    expect(result.errors.length).toBe(0);
    expect(result.missingPhotos.length).toBe(0);
  });

  it('enforces mandatory photos and key for Retoma tipo_tasacion for non-admin roles', () => {
    const emptyPhotos = getMockPhotos(false);
    const result = validateAppraisalMandatoryFields(emptyPhotos, mockDotacion, 'vendedor', undefined, 'TASACION', false, 'Retoma');
    expect(result.isValid).toBe(false);
    expect(result.missingPhotos.length).toBeGreaterThan(0);
    expect(result.missingSecondKey).toBe(true);
  });
});
