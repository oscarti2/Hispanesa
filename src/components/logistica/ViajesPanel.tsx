import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { ErrorCaja } from './ui';
import { fechaCorta } from './OrdenFila';
import { BadgeViaje } from './DetalleViajeModal';
import { logisticaApi, type VistaViajes, type ViajeConOrdenes } from '../../services/logisticaApi';
import { normalizarMatricula } from '../../lib/logistica';
import { etiquetaTramo } from '../../lib/viajes';

const VISTAS: [VistaViajes, string][] = [['abiertos', 'Pendientes y en curso'], ['realizados', 'Realizados'], ['anulados', 'Anulados']];

// Lista de viajes con búsqueda por número o matrícula. Al pulsar uno se abre su detalle.
export default function ViajesPanel({ recarga, selector, onAbrir }: {
  recarga: number; selector?: React.ReactNode; onAbrir: (viajeId: string) => void;
}) {
  const [vista, setVista] = useState<VistaViajes>('abiertos');
  const [viajes, setViajes] = useState<ViajeConOrdenes[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    let vivo = true;
    setViajes(null);
    logisticaApi.listarViajes(vista)
      .then((l) => { if (vivo) { setViajes(l); setError(null); } })
      .catch((e) => { if (vivo) { setViajes([]); setError(e.message || 'No se han podido cargar los viajes.'); } });
    return () => { vivo = false; };
  }, [vista, recarga]);

  const listado = useMemo(() => {
    const texto = busqueda.trim().toUpperCase();
    const m = normalizarMatricula(busqueda);
    return (viajes || []).filter((v) => !texto || v.numero.toUpperCase().includes(texto) || (!!m && v.ordenes.some((o) => normalizarMatricula(o.matricula).includes(m))));
  }, [viajes, busqueda]);

  return (
    <div className="space-y-4" data-testid="viajes">
      {selector && <div className="flex flex-wrap items-center gap-2">{selector}</div>}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex bg-gray-100 p-1 rounded-xl" role="tablist" aria-label="Estado de los viajes">
          {VISTAS.map(([v, t]) => (
            <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg ${vista === v ? 'bg-white text-toyota-red shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>{t}</button>
          ))}
        </div>
        <div className="w-full sm:max-w-xs relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input type="text" className="input-field py-1.5 pl-8" placeholder="Número de viaje o matrícula..." aria-label="Buscar viaje"
            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
      </div>

      <ErrorCaja error={error} />
      {viajes === null ? (
        <div className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : listado.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center text-sm text-gray-400">
          {(viajes || []).length === 0 ? (vista === 'abiertos' ? 'No hay viajes pendientes ni en curso. Se crean al asignar una orden a un viaje nuevo.' : 'No hay viajes en esta vista.') : 'No hay viajes con esta búsqueda.'}
        </div>
      ) : (
        <div className="overflow-x-auto bg-white rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
              <tr><th className="p-3 text-left">Viaje</th><th className="p-3 text-left">Fecha</th><th className="p-3 text-left">Origen → Destino</th><th className="p-3 text-left">Transportista</th><th className="p-3 text-left">Coches</th><th className="p-3 text-left">Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {listado.map((v) => (
                <tr key={v.id} className="cursor-pointer hover:bg-gray-50" onClick={() => onAbrir(v.id)} data-testid="fila-viaje">
                  <td className="p-3">
                    <span className="font-mono font-bold text-gray-900 block">{v.numero}</span>
                    {v.tramo && <span className="text-[10px] font-bold text-indigo-700">{etiquetaTramo(v.tramo)} · ida y vuelta</span>}
                  </td>
                  <td className="p-3 font-bold">{fechaCorta(v.fecha)}</td>
                  <td className="p-3">{v.origen} → <b>{v.destino}</b></td>
                  <td className="p-3">{v.transportista_nombre}</td>
                  <td className="p-3">
                    <span className={v.capacidad && v.total > v.capacidad ? 'text-amber-700 font-bold' : ''}>{v.total}{v.capacidad ? `/${v.capacidad}` : ''}</span>
                    <span className="block text-[11px] text-gray-500 font-mono truncate max-w-[16rem]">{v.ordenes.filter((o) => o.estado !== 'cancelado').map((o) => o.matricula).join(', ')}</span>
                  </td>
                  <td className="p-3"><BadgeViaje estado={v.estado} />{v.recibidas > 0 && v.estado === 'en_curso' && <span className="block text-[11px] text-gray-500 mt-0.5">{v.recibidas} de {v.total} recibidos</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {listado.length > 0 && <p className="text-[11px] font-bold text-gray-400">{listado.length} de {(viajes || []).length} viajes</p>}
    </div>
  );
}
