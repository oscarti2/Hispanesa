// Cálculos de precio comunes a la ficha, la plancha, los informes y el feed a portales.
// - Precio financiado = PVP contado − Dto. financiación (siempre calculado, no se escribe a mano),
//   salvo en coches de ALD/Ayvens: se respeta el que manda su feed.
// - IVA (€): Tipo IVA "IVA" → 21 % de (Compra + Reacond + Vales + Impuesto Matriculación);
//   "REBU" → no se aplica IVA de ningún tipo (0 €).
// - Precio Coste Final = Compra + Reacond + Vales + IVA (€) + Impuesto Matriculación.
// - Margen = PVP contado − Precio Coste Final (calculado, no se escribe a mano).

export const PORCENTAJE_IVA = 21;

const num = (v: any): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const redondear = (n: number) => Math.round(n * 100) / 100;

// Coche comprado por nosotros: su "oferta" es el precio de compra. No aplica a Ayvens ni a renting.
export function esCochePropioComprado(v: any): boolean {
  if (esCocheALD(v) || v?.car_type === 'RENTING' || v?.source === 'renting_gmail') return false;
  return ['COMPRA', 'DEMO', 'COMPRA_EXTERNA'].includes(v?.car_type) || v?.bought === true || v?.status === 'comprado' || v?.status === 'vendido';
}

// PVP contado a mostrar y publicar: en coches propios nunca sale de la compra ni de la oferta (la revelarían).
export function pvpVentaDe(v: any): number | undefined {
  // En Ayvens y renting no hay compra propia: su "oferta" es el precio de venta que manda la fuente
  const ofertaEsVenta = esCocheALD(v) || v?.car_type === 'RENTING' || v?.source === 'renting_gmail';
  for (const c of [v?.pvp_contado, v?.sale_price, v?.car_features?.price, v?.price, ofertaEsVenta ? v?.valuation_data?.finalOffer : undefined]) {
    const n = num(c);
    if (n !== undefined && n > 0) return n;
  }
  return undefined;
}

export function pvpContadoDe(v: any): number | undefined {
  return num(v?.pvp_contado) ?? num(v?.sale_price);
}

export function calcularPrecioFinanciado(pvpContado: any, descuentoFinanciacion: any): number | undefined {
  const pvp = num(pvpContado);
  if (pvp === undefined) return undefined;
  return redondear(Math.max(0, pvp - (num(descuentoFinanciacion) ?? 0)));
}

// Mismo criterio que el servidor para reconocer los coches que llegan del feed de ALD/Ayvens.
export function esCocheALD(v: any): boolean {
  return v?.car_type === 'ALD' || v?.username === 'Sistema ALD' || v?.user_name === 'Sistema ALD';
}

// Precio financiado que manda ALD (la sincronización guarda 0 cuando no lo trae).
export function precioFinanciadoALD(v: any): number | undefined {
  if (!esCocheALD(v)) return undefined;
  const ald = num(v?.precio_financiado) ?? num(v?.car_features?.financed_price);
  return ald !== undefined && ald > 0 ? ald : undefined;
}

export function precioFinanciadoDe(v: any): number | undefined {
  return precioFinanciadoALD(v) ?? calcularPrecioFinanciado(pvpContadoDe(v), v?.descuento_financiacion);
}

// Devuelve undefined si no hay Tipo IVA reconocible (o falta el precio de compra con IVA).
// REBU: sin IVA de ningún tipo. IVA: 21 % de Compra + Reacondicionamiento + Vales + Impuesto de Matriculación.
export function calcularIva(tipoIva: any, precioCompra: any, reacond?: any, vales?: any, impuestoMatriculacion?: any): number | undefined {
  const tipo = String(tipoIva ?? '').trim().toUpperCase();
  if (tipo.includes('REBU')) return 0;
  if (tipo.includes('IVA')) {
    const compra = num(precioCompra);
    if (compra === undefined) return undefined;
    const base = compra + (num(reacond) ?? 0) + (num(vales) ?? 0) + (num(impuestoMatriculacion) ?? 0);
    return redondear(base * PORCENTAJE_IVA / 100);
  }
  return undefined;
}

// IVA a mostrar: el calculado si hay Tipo IVA; si no, el guardado (coches antiguos sin tipo).
export function ivaDe(v: any): number | undefined {
  return calcularIva(v?.tipo_iva, v?.precio_compra_entrada, v?.reacond, v?.imp_vales, v?.impuesto_matriculacion) ?? num(v?.iva);
}

// Precio Coste Final = Compra + Reacond + Vales + IVA (€) + Impuesto Matriculación. Sin precio de compra no se calcula.
export function precioCosteFinalDe(v: any): number | undefined {
  const compra = num(v?.precio_compra_entrada);
  if (compra === undefined) return undefined;
  return redondear(compra + (num(v?.reacond) ?? 0) + (num(v?.imp_vales) ?? 0) + (ivaDe(v) ?? 0) + (num(v?.impuesto_matriculacion) ?? 0));
}

// Margen = PVP contado − Precio Coste Final. Sin PVP o sin precio de compra no se calcula.
// Un sale_price igual a la compra no es un PVP: el formulario lo copiaba al escribir la compra.
export function margenDe(v: any): number | undefined {
  const compra = num(v?.precio_compra_entrada);
  if (compra === undefined || compra <= 0) return undefined;
  const contado = num(v?.pvp_contado);
  const venta = num(v?.sale_price);
  const pvp = contado !== undefined && contado > 0 ? contado : (venta !== undefined && venta > 0 && venta !== compra ? venta : undefined);
  const coste = precioCosteFinalDe(v);
  return pvp === undefined || coste === undefined ? undefined : redondear(pvp - coste);
}
