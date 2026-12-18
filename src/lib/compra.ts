// La Fecha Entrada Contable solo aplica a compras Efectivas. Sin tipo indicado, la compra es Efectiva.
export function esCompraEfectiva(tipoCompra?: string | null): boolean {
  return String(tipoCompra || 'Efectiva').trim().toLowerCase() === 'efectiva';
}

// "Asignado A" solo aplica a coches con estos destinos (sin distinguir mayúsculas ni acentos).
export function destinoPermiteAsignar(destino?: string | null): boolean {
  const d = String(destino || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
  return d === 'DEMO' || d === 'SPONSOR' || d === 'SUSTITUCION';
}
