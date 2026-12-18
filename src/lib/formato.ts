// Importes con separador de miles SIEMPRE ("4.820", "32.490", "2.728,11").
// toLocaleString('es-ES') no pone el punto en números de 4 cifras (norma de la RAE),
// y en importes queremos que se vea igual en todos.
export function formatoMiles(n: number | string | null | undefined, decimales = 0): string {
  const num = typeof n === 'string' ? Number(n) : n;
  if (num === null || num === undefined || !Number.isFinite(num)) return '';
  const [entera, dec] = Math.abs(num).toFixed(decimales).split('.');
  const conPuntos = entera.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimalesUtiles = (dec || '').replace(/0+$/, '');
  const signo = num < 0 && (Number(entera) > 0 || decimalesUtiles) ? '-' : '';
  return signo + conPuntos + (decimalesUtiles ? ',' + decimalesUtiles : '');
}
