import React from 'react';
import { Loader2, CalendarClock } from 'lucide-react';
import { diaEnEspana, diaLegible } from '../../lib/logistica';

// Piezas de formulario con el mismo aspecto que las de Pólizas (InsuranceModule).

export const CAMPO = 'input-field bg-white text-sm py-1.5';

export const Etiqueta = ({ children, icono: Icono }: { children: React.ReactNode; icono?: React.ComponentType<{ size?: number; className?: string }> }) => (
  <label className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 uppercase mb-1">
    {Icono && <Icono size={12} className="text-toyota-red" />}
    {children}
  </label>
);

export const ErrorCaja = ({ error }: { error: string | null }) =>
  error ? <div className="p-3 mb-4 bg-red-50 text-red-700 text-xs rounded-xl font-bold border border-red-200" role="alert">{error}</div> : null;

type Icono = React.ComponentType<{ size?: number; className?: string }>;

// Dato de solo lectura, como las cajas del detalle de una póliza
export const Dato = ({ titulo, valor, icono: I }: { titulo: string; valor?: React.ReactNode; icono?: Icono }) => (
  <div className="p-3 bg-white rounded-xl border border-gray-100 min-w-0">
    <div className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1">{I && <I size={11} className="text-gray-300" />}{titulo}</div>
    <div className="text-sm font-bold text-gray-900 mt-0.5 truncate">{valor || '—'}</div>
  </div>
);

// Título de una zona, como «Coche asegurado ahora» o «Historial» en Pólizas
export const TituloZona = ({ icono: I, children }: { icono: Icono; children: React.ReactNode }) => (
  <h3 className="text-xs font-black uppercase text-gray-500 mb-2 flex items-center gap-1.5">
    <span className="w-6 h-6 rounded-lg bg-red-50 text-toyota-red flex items-center justify-center"><I size={14} /></span>
    {children}
  </h3>
);

// Por qué está desactivada la recepción: el día de transporte aún no ha llegado.
// desde: día de transporte (AAAA-MM-DD). viaje: true en el detalle de un viaje.
export function AvisoRecepcionPendiente({ desde, responsable, viaje = false }: { desde: string; responsable: boolean; viaje?: boolean }) {
  const hoy = diaLegible(diaEnEspana(Date.now()));
  return (
    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 flex gap-2" role="note" data-testid={viaje ? 'aviso-recibir-viaje' : 'aviso-recepcion'}>
      <CalendarClock size={18} className="shrink-0 mt-0.5" />
      <div>
        <p className="font-bold">
          {viaje ? 'Todavía no se puede recibir el viaje' : 'Todavía no se puede confirmar la recepción'}: el transporte está previsto para el <b>{diaLegible(desde)}</b> y hoy es {hoy}.
        </p>
        <p className="text-xs mt-1">
          El botón se activará ese día.{' '}
          {responsable
            ? (viaje ? 'Si los coches han llegado antes, adelanta la fecha con «Cambiar viaje».' : 'Si el coche ha llegado antes, abre su viaje y adelanta la fecha con «Cambiar viaje».')
            : 'Si el coche ha llegado antes, pide a un responsable logístico que adelante la fecha del viaje.'}
        </p>
      </div>
    </div>
  );
}

export function BotonesFormulario({ guardando, onCancel, texto, deshabilitado = false }: {
  guardando: boolean; onCancel: () => void; texto: string; deshabilitado?: boolean;
}) {
  return (
    <div className="flex justify-end gap-3 pt-4">
      <button type="button" onClick={onCancel} className="btn-secondary">Cancelar</button>
      <button type="submit" disabled={guardando || deshabilitado} className="btn-primary flex items-center gap-2">
        {guardando && <Loader2 className="animate-spin" size={16} />}
        {texto}
      </button>
    </div>
  );
}
