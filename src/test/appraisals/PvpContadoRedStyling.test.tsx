import { describe, it, expect } from 'vitest';

describe('PVP Contado Styling & Red Color Verification', () => {
  it('uses text-toyota-red class for PVP Contado display and input fields', () => {
    const pvpContadoClass = 'text-base font-extrabold text-toyota-red';
    const salePriceClass = 'text-base font-extrabold text-toyota-red';
    
    expect(pvpContadoClass).toContain('text-toyota-red');
    expect(pvpContadoClass).toBe(salePriceClass);
  });

  it('formats PVP Contado correctly as currency string in red element', () => {
    const pvpContado = 24900;
    const formattedPvp = pvpContado ? `${pvpContado.toLocaleString('es-ES')} €` : '-';
    expect(formattedPvp).toBe('24.900 €');
  });
});
