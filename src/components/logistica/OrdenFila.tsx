import React from 'react';
import type { OrdenTransporte } from '../../services/logisticaApi';
import { diaEnEspana, etiquetaEstado, etiquetaMotivo, msDeFecha, urgenciaOrden, type Urgencia } from '../../lib/logistica';

// dd/mm/aaaa en hora de España
export const fechaCorta = (iso?: string | null) => {
  const ms = msDeFecha(iso);
  if (ms === null) return '';
  const [y, m, d] = diaEnEspana(ms).split('-');
  return `${d}/${m}/${y}`;
};

const COLOR_ESTADO: Record<string, string> = {
  solicitado: 'bg-gray-50 text-gray-700 border-gray-200',
  asignado: 'bg-blue-50 text-blue-700 border-blue-200',
  recibido: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelado: 'bg-gray-50 text-gray-400 border-gray-200',
};

export function BadgeEstado({ orden, urgencia }: { orden: OrdenTransporte; urgencia: Urgencia }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${COLOR_ESTADO[orden.estado] || ''}`}>
        {etiquetaEstado(orden.estado)}
      </span>
      {urgencia === 'vencida' && <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap bg-red-50 text-red-700 border-red-200">Vencida</span>}
      {urgencia === 'proxima' && <span className="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap bg-amber-50 text-amber-700 border-amber-200">Menos de 48 h</span>}
    </span>
  );
}

const fondoUrgencia = (u: Urgencia) => (u === 'vencida' ? 'bg-red-50/40' : u === 'proxima' ? 'bg-amber-50/40' : '');
const bordeUrgencia = (u: Urgencia) => (u === 'vencida' ? 'border-l-red-500' : u === 'proxima' ? 'border-l-amber-400' : 'border-l-transparent');

export const COLUMNAS_LINEA_1 = ['Fecha solicitud', 'Solicitante', 'Marca', 'Modelo', 'Color', 'Matrícula', 'Fecha límite', 'Estado'];

// Escritorio: cada orden ocupa dos filas de la tabla (datos de la petición / datos del traslado).
export function FilasOrden({ orden, ahora = Date.now(), onAbrir }: { orden: OrdenTransporte; ahora?: number; onAbrir?: (id: string) => void }) {
  const u = urgenciaOrden(orden, ahora);
  const celda = 'p-3 text-left';
  return (
    <tbody className={`border-t border-gray-100 ${fondoUrgencia(u)} ${onAbrir ? 'cursor-pointer hover:bg-gray-50' : ''}`} data-testid="orden-transporte" data-urgencia={u || ''}
      onClick={onAbrir ? () => onAbrir(orden.id) : undefined} title={onAbrir ? 'Ver la orden' : undefined}>
      <tr>
        <td className={`${celda} border-l-4 ${bordeUrgencia(u)}`}>{fechaCorta(orden.fecha_solicitud)}</td>
        <td className={celda}>{orden.solicitante_nombre}</td>
        <td className={celda}>{orden.marca}</td>
        <td className={celda}>{orden.modelo}</td>
        <td className={celda}>{orden.color || '—'}</td>
        <td className={`${celda} font-mono font-bold text-gray-900`}>{orden.matricula}</td>
        <td className={`${celda} font-bold`}>{fechaCorta(orden.fecha_limite)}</td>
        <td className={celda}><BadgeEstado orden={orden} urgencia={u} /></td>
      </tr>
      <tr className="text-xs text-gray-600">
        <td className={`px-3 pb-3 border-l-4 ${bordeUrgencia(u)}`} colSpan={2}>
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Actual</span>{orden.ubicacion_origen || 'Sin ubicación'}
        </td>
        <td className="px-3 pb-3" colSpan={2}>
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Destino</span><b className="text-gray-900">{orden.ubicacion_destino}</b>
        </td>
        <td className="px-3 pb-3">
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Motivo</span>{etiquetaMotivo(orden.motivo)}
        </td>
        <td className="px-3 pb-3" colSpan={2}>
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Viaje</span>{orden.viaje_numero ? <><span className="font-mono">{orden.viaje_numero}</span> · {orden.transportista_nombre}</> : 'Sin asignar'}
        </td>
        <td className="px-3 pb-3">
          <span className="text-[10px] font-bold uppercase text-gray-400 mr-1">Día</span>{fechaCorta(orden.dia_transporte) || '—'}
        </td>
      </tr>
    </tbody>
  );
}

const Campo = ({ etiqueta, valor }: { etiqueta: string; valor?: string }) => (
  <div className="min-w-0">
    <div className="text-[10px] font-bold uppercase text-gray-400">{etiqueta}</div>
    <div className="text-xs font-bold text-gray-800 truncate">{valor || '—'}</div>
  </div>
);

// Móvil: las dos líneas apiladas en una tarjeta.
export function TarjetaOrden({ orden, ahora = Date.now(), onAbrir }: { orden: OrdenTransporte; ahora?: number; onAbrir?: (id: string) => void }) {
  const u = urgenciaOrden(orden, ahora);
  return (
    <li className={`p-3 bg-white rounded-xl border border-gray-100 border-l-4 ${bordeUrgencia(u)} space-y-2 ${onAbrir ? 'cursor-pointer' : ''}`} data-testid="orden-transporte-movil"
      onClick={onAbrir ? () => onAbrir(orden.id) : undefined}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-black text-gray-900">{orden.matricula}</span>
        <BadgeEstado orden={orden} urgencia={u} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo etiqueta="Fecha solicitud" valor={fechaCorta(orden.fecha_solicitud)} />
        <Campo etiqueta="Solicitante" valor={orden.solicitante_nombre} />
        <Campo etiqueta="Marca y modelo" valor={`${orden.marca} ${orden.modelo}`.trim()} />
        <Campo etiqueta="Color" valor={orden.color} />
        <Campo etiqueta="Fecha límite" valor={fechaCorta(orden.fecha_limite)} />
      </div>
      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-100">
        <Campo etiqueta="Ubicación actual" valor={orden.ubicacion_origen || 'Sin ubicación'} />
        <Campo etiqueta="Ubicación destino" valor={orden.ubicacion_destino} />
        <Campo etiqueta="Motivo" valor={etiquetaMotivo(orden.motivo)} />
        <Campo etiqueta="Viaje" valor={orden.viaje_numero ? `${orden.viaje_numero} · ${orden.transportista_nombre}` : 'Sin asignar'} />
        <Campo etiqueta="Día de transporte" valor={fechaCorta(orden.dia_transporte)} />
      </div>
    </li>
  );
}
