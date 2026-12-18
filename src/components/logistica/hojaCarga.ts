// Hoja de carga de un viaje: los coches que tiene que cargar el transportista, en PDF (para imprimir
// y firmar) y en Excel. Solo las órdenes que siguen en el viaje (no las canceladas).
import { exportarExcel, type ColumnaExcel } from '../../lib/exportarExcel';
import { diaEnEspana, diaLegible, etiquetaEstado, msDeFecha } from '../../lib/logistica';
import type { DetalleViaje } from '../../services/logisticaApi';

type Fila = DetalleViaje['ordenes'][number];

const fecha = (iso?: string | null) => { const ms = msDeFecha(iso); return ms === null ? '' : diaLegible(diaEnEspana(ms)); };

export const cochesDeLaHoja = (d: DetalleViaje): Fila[] => d.ordenes.filter((o) => o.estado !== 'cancelado');

const COLUMNAS: ColumnaExcel<Fila>[] = [
  { titulo: 'Matrícula', valor: (o) => o.matricula },
  { titulo: 'Marca', valor: (o) => o.marca },
  { titulo: 'Modelo', valor: (o) => o.modelo },
  { titulo: 'Color', valor: (o) => o.color },
  { titulo: 'Bastidor', valor: (o) => o.bastidor },
  { titulo: 'Origen', valor: (o) => o.ubicacion_origen },
  { titulo: 'Destino', valor: (o) => o.ubicacion_destino },
  { titulo: 'Estado', valor: (o) => etiquetaEstado(o.estado) },
];

export function hojaCargaExcel(d: DetalleViaje) {
  exportarExcel(`hoja-carga_${d.viaje.numero}`, d.viaje.numero, COLUMNAS, cochesDeLaHoja(d));
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// HTML de la hoja (también sirve para comprobar su contenido en las pruebas)
export function htmlHojaCarga(d: DetalleViaje): string {
  const v = d.viaje;
  const coches = cochesDeLaHoja(d);
  const filas = coches.map((o, i) => `
    <tr>
      <td>${i + 1}</td><td class="mono">${esc(o.matricula)}</td><td>${esc(`${o.marca} ${o.modelo}`.trim())}</td>
      <td>${esc(o.color)}</td><td class="mono">${esc(o.bastidor) || '—'}</td><td>${esc(o.ubicacion_origen) || '—'}</td><td>${esc(o.ubicacion_destino)}</td>
    </tr>`).join('');
  return `
  <div class="hoja" style="font-family: Arial, sans-serif; color: #111; padding: 28px; width: 1040px; box-sizing: border-box;">
    <style>
      .hoja h1 { font-size: 22px; margin: 0 0 4px; }
      .hoja .sub { color: #555; font-size: 12px; margin-bottom: 16px; }
      .hoja .datos { display: flex; gap: 24px; font-size: 13px; margin-bottom: 16px; flex-wrap: wrap; }
      .hoja .datos b { display: block; font-size: 10px; text-transform: uppercase; color: #888; }
      .hoja table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .hoja th { background: #f3f3f3; text-align: left; padding: 6px; border: 1px solid #ccc; font-size: 10px; text-transform: uppercase; }
      .hoja td { padding: 6px; border: 1px solid #ccc; }
      .hoja .mono { font-family: 'Courier New', monospace; font-weight: bold; }
      .hoja .firmas { display: flex; gap: 16px; margin-top: 36px; }
      .hoja .firma { flex: 1; border: 1px solid #ccc; height: 90px; padding: 6px; font-size: 10px; text-transform: uppercase; color: #888; }
    </style>
    <h1>Hoja de carga · ${esc(v.numero)}</h1>
    <div class="sub">Grupo Bafer · Logística</div>
    <div class="datos">
      <div><b>Fecha del viaje</b>${esc(fecha(v.fecha))}</div>
      <div><b>Transportista</b>${esc(v.transportista_nombre)}</div>
      <div><b>Origen</b>${esc(v.origen)}</div>
      <div><b>Destino</b>${esc(v.destino)}</div>
      <div><b>Coches</b>${coches.length}${v.capacidad ? ` de ${v.capacidad}` : ''}</div>
    </div>
    <table>
      <thead><tr><th>#</th><th>Matrícula</th><th>Marca y modelo</th><th>Color</th><th>Bastidor</th><th>Origen</th><th>Destino</th></tr></thead>
      <tbody>${filas}</tbody>
    </table>
    <div class="firmas">
      <div class="firma">Entrega (nombre y firma)</div>
      <div class="firma">Transportista (nombre y firma)</div>
      <div class="firma">Recibe (nombre y firma)</div>
    </div>
  </div>`;
}

export async function hojaCargaPdf(d: DetalleViaje) {
  const { default: html2pdf } = await import('html2pdf.js');
  const elemento = document.createElement('div');
  elemento.innerHTML = htmlHojaCarga(d);
  await html2pdf().from(elemento).set({
    margin: 6,
    filename: `hoja-carga_${d.viaje.numero}.pdf`,
    image: { type: 'jpeg', quality: 0.95 },
    html2canvas: { scale: 2, logging: false, windowWidth: 1040, width: 1040 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' },
    pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.firmas'] },
  } as any).save();
}
