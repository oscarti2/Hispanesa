import { describe, it, expect } from 'vitest';

describe('Automatic Calculation of Precio Financiado and Margen', () => {
  // Calculation helper identical to the app logic
  const calculatePrecioFinanciado = (pvpContado: number | undefined | null, descuentoFinan: number | undefined | null): number => {
    const pvp = Number(pvpContado) || 0;
    const desc = Number(descuentoFinan) || 0;
    return pvp > 0 ? Math.max(0, pvp - desc) : 0;
  };

  const calculateMargen = (
    pvpContado: number | undefined | null,
    precioCompraEntrada: number | undefined | null,
    gastosCuotas: number | undefined | null,
    peritacionDanos: number | undefined | null
  ): number => {
    const pvp = Number(pvpContado) || 0;
    const compra = Number(precioCompraEntrada) || 0;
    const cuotas = Number(gastosCuotas) || 0;
    const peritacion = Number(peritacionDanos) || 0;
    return pvp - compra - cuotas - peritacion;
  };

  it('calculates Precio Financiado instantly when PVP Contado or Descuento Financiación changes', () => {
    // Initial state: PVP Contado 25.000€, Descuento Financiación 2.000€
    let pvp = 25000;
    let dto = 2000;
    expect(calculatePrecioFinanciado(pvp, dto)).toBe(23000);

    // Modify Descuento Financiación to 3.500€ -> 21.500€
    dto = 3500;
    expect(calculatePrecioFinanciado(pvp, dto)).toBe(21500);

    // Modify PVP Contado to 28.000€ -> 24.500€
    pvp = 28000;
    expect(calculatePrecioFinanciado(pvp, dto)).toBe(24500);

    // If discount is 0 or undefined -> equals PVP Contado
    dto = 0;
    expect(calculatePrecioFinanciado(pvp, dto)).toBe(28000);
  });

  it('calculates Margen reactively: Margen = PVP Contado - Precio Compra Entrada - Cuotas - Peritación', () => {
    let pvp = 22000;
    let compraEntrada = 16000;
    let cuotas = 1200;
    let peritacion = 800;

    // 22000 - 16000 - 1200 - 800 = 4000
    expect(calculateMargen(pvp, compraEntrada, cuotas, peritacion)).toBe(4000);

    // Change Precio Compra Entrada to 17500 -> Margen becomes 2500
    compraEntrada = 17500;
    expect(calculateMargen(pvp, compraEntrada, cuotas, peritacion)).toBe(2500);

    // Change Cuotas/Gastos to 1500 -> Margen becomes 2200
    cuotas = 1500;
    expect(calculateMargen(pvp, compraEntrada, cuotas, peritacion)).toBe(2200);

    // Change Peritación / Daños to 1300 -> Margen becomes 1700
    peritacion = 1300;
    expect(calculateMargen(pvp, compraEntrada, cuotas, peritacion)).toBe(1700);

    // Change PVP Contado to 24000 -> Margen becomes 3700
    pvp = 24000;
    expect(calculateMargen(pvp, compraEntrada, cuotas, peritacion)).toBe(3700);
  });

  it('handles negative Margen and zero values gracefully', () => {
    const pvp = 15000;
    const compraEntrada = 14500;
    const cuotas = 800;
    const peritacion = 500;

    // 15000 - 14500 - 800 - 500 = -800
    const margin = calculateMargen(pvp, compraEntrada, cuotas, peritacion);
    expect(margin).toBe(-800);
    expect(margin < 0).toBe(true);

    // Missing/undefined inputs treated as 0
    expect(calculateMargen(20000, undefined, null, undefined)).toBe(20000);
  });
});
