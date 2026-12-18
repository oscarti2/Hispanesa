import React, { useEffect, useState } from 'react';
import { Loader2, Truck, MapPin, Flag, CalendarDays, Package, AlertTriangle, Route, Repeat } from 'lucide-react';
import { CAMPO, Etiqueta } from './ui';
import { logisticaApi, type Asignacion, type Transportista, type ViajeConOrdenes } from '../../services/logisticaApi';
import { diaEnEspana, diaLegible, msDeFecha } from '../../lib/logistica';
import { avisosAsignacion, etiquetaEstadoViaje, etiquetaTramo, MAX_CAPACIDAD, tramoDeOrden } from '../../lib/viajes';

export type EleccionViaje =
  | { modo: 'existente'; viaje_id: string }
  | { modo: 'nuevo'; origen: string; destino: string; fecha: string; transportista_id: string; capacidad: string; ida_vuelta?: boolean; fecha_vuelta?: string };

interface OrdenParaViaje {
  ubicacion_origen?: string;
  ubicacion_destino?: string;
  fecha_solicitud?: string | null;
  viaje_id?: string;
}

export const eleccionInicial = (o: OrdenParaViaje): EleccionViaje => ({
  modo: 'nuevo', origen: o.ubicacion_origen || '', destino: o.ubicacion_destino || '', fecha: '', transportista_id: '', capacidad: '',
});

// Lo elegido → cuerpo para el servidor, o el texto de lo que falta
export function aAsignacion(e: EleccionViaje): Asignacion | string {
  if (e.modo === 'existente') return e.viaje_id ? { viaje_id: e.viaje_id } : 'Elige el viaje.';
  if (!e.origen) return 'Elige el origen del viaje.';
  if (!e.destino) return 'Elige el destino del viaje.';
  if (e.origen === e.destino) return 'El origen y el destino del viaje no pueden ser el mismo.';
  if (!e.fecha) return 'Indica la fecha del viaje.';
  if (e.ida_vuelta && !e.fecha_vuelta) return 'Indica la fecha de vuelta.';
  if (e.ida_vuelta && e.fecha_vuelta! < e.fecha) return 'La fecha de vuelta no puede ser anterior a la de ida.';
  if (!e.transportista_id) return 'Elige el transportista.';
  const capacidad = e.capacidad.trim() === '' ? null : Number(e.capacidad);
  if (capacidad !== null && (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > MAX_CAPACIDAD)) return `La capacidad tiene que ser un número entre 1 y ${MAX_CAPACIDAD}.`;
  return { nuevo_viaje: { origen: e.origen, destino: e.destino, fecha: e.fecha, transportista_id: e.transportista_id, capacidad, ...(e.ida_vuelta ? { ida_vuelta: true, fecha_vuelta: e.fecha_vuelta } : {}) } };
}

const fecha = (iso?: string | null) => { const ms = msDeFecha(iso); return ms === null ? '—' : diaLegible(diaEnEspana(ms)); };

// Elegir el viaje de una orden: uno abierto (pendiente o en curso) o uno nuevo.
// Los avisos (otro origen o destino, capacidad superada) no impiden asignar.
export default function SelectorViaje({ orden, valor, onChange }: {
  orden: OrdenParaViaje;
  valor: EleccionViaje;
  onChange: (e: EleccionViaje) => void;
}) {
  const [viajes, setViajes] = useState<ViajeConOrdenes[] | null>(null);
  const [transportistas, setTransportistas] = useState<Transportista[]>([]);
  const [ubicaciones, setUbicaciones] = useState<string[]>([]);
  const [error, setError] = useState('');
  const hoy = diaEnEspana(Date.now());
  const solicitud = orden.fecha_solicitud && msDeFecha(orden.fecha_solicitud) !== null ? diaEnEspana(msDeFecha(orden.fecha_solicitud)!) : hoy;

  useEffect(() => {
    Promise.all([logisticaApi.listarViajes('abiertos'), logisticaApi.listarTransportistas(), logisticaApi.listarUbicaciones()])
      .then(([v, t, u]) => {
        const otros = v.filter((x) => x.id !== orden.viaje_id);
        setViajes(otros);
        setTransportistas(t);
        setUbicaciones(u);
        // Si hay viajes abiertos, se empieza por elegir uno de ellos
        if (otros.length > 0 && valor.modo === 'nuevo' && !valor.fecha && !valor.transportista_id) onChange({ modo: 'existente', viaje_id: '' });
      })
      .catch((ex) => { setViajes([]); setError(ex.message); });
  }, []);

  const cambiar = (c: Partial<Extract<EleccionViaje, { modo: 'nuevo' }>>) => {
    const base = valor.modo === 'nuevo' ? valor : eleccionInicial(orden) as Extract<EleccionViaje, { modo: 'nuevo' }>;
    onChange({ ...base, ...c });
  };

  const elegido = valor.modo === 'existente' ? (viajes || []).find((v) => v.id === valor.viaje_id) : null;
  // En un ida y vuelta nuevo, la orden va en el tramo de su sentido
  const tramoNuevo = valor.modo === 'nuevo' && valor.ida_vuelta ? tramoDeOrden({ origen: valor.origen, destino: valor.destino }, orden) : null;
  const avisos = elegido
    ? avisosAsignacion(elegido, orden, elegido.total)
    : valor.modo === 'nuevo' ? avisosAsignacion(tramoNuevo === 'vuelta' ? { origen: valor.destino, destino: valor.origen } : { origen: valor.origen, destino: valor.destino }, orden, 0) : [];
  const activos = transportistas.filter((t) => t.activo);
  const opcionesUbicacion = (actual: string) => Array.from(new Set([...ubicaciones, ...(actual ? [actual] : [])]));

  const pestaña = (modo: EleccionViaje['modo'], texto: string) => (
    <label className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer select-none ${valor.modo === modo ? 'bg-red-50 border-red-200 text-toyota-red' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
      <input type="radio" name="modo-viaje" className="sr-only" checked={valor.modo === modo} aria-label={texto}
        onChange={() => onChange(modo === 'existente' ? { modo, viaje_id: '' } : eleccionInicial(orden))} />
      {texto}
    </label>
  );

  if (viajes === null) return <div className="p-3 text-sm text-gray-400 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Cargando viajes…</div>;

  return (
    <div className="space-y-3" data-testid="selector-viaje">
      {error && <p className="text-xs text-red-600 font-bold">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {pestaña('existente', `Viaje existente${viajes.length ? ` (${viajes.length})` : ''}`)}
        {pestaña('nuevo', 'Nuevo viaje')}
      </div>

      {valor.modo === 'existente' && (
        viajes.length === 0 ? (
          <p className="text-sm text-gray-500">No hay viajes pendientes ni en curso. Crea uno nuevo.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white divide-y divide-gray-100" data-testid="lista-viajes">
            {viajes.map((v) => {
              const mismoTrayecto = v.origen === orden.ubicacion_origen && v.destino === orden.ubicacion_destino;
              return (
                <label key={v.id} className={`flex items-center gap-3 p-2.5 cursor-pointer hover:bg-red-50/50 ${valor.viaje_id === v.id ? 'bg-red-50' : ''}`}>
                  <input type="radio" name="viaje" checked={valor.viaje_id === v.id} onChange={() => onChange({ modo: 'existente', viaje_id: v.id })} aria-label={v.numero} />
                  <span className="w-28 shrink-0">
                    <span className="font-mono font-bold text-xs text-gray-900 block">{v.numero}</span>
                    {v.tramo && <span className="text-[10px] font-bold text-indigo-700">{etiquetaTramo(v.tramo)} de ida y vuelta</span>}
                  </span>
                  <span className="text-xs text-gray-700 flex-1 min-w-0">
                    <b>{fecha(v.fecha)}</b> · {v.origen} → {v.destino} · {v.transportista_nombre}
                    {mismoTrayecto && <span className="ml-1 text-emerald-700 font-bold">· mismo trayecto</span>}
                  </span>
                  <span className="text-[11px] text-gray-500 whitespace-nowrap">{v.total}{v.capacidad ? `/${v.capacidad}` : ''} coche{v.total === 1 && !v.capacidad ? '' : 's'} · {etiquetaEstadoViaje(v.estado)}</span>
                </label>
              );
            })}
          </div>
        )
      )}

      {valor.modo === 'nuevo' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Etiqueta icono={MapPin}>Origen del viaje *</Etiqueta>
            <select className={CAMPO} value={valor.origen} onChange={(e) => cambiar({ origen: e.target.value })} aria-label="Origen del viaje">
              <option value="">Elige…</option>
              {opcionesUbicacion(valor.origen).map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={Flag}>Destino del viaje *</Etiqueta>
            <select className={CAMPO} value={valor.destino} onChange={(e) => cambiar({ destino: e.target.value })} aria-label="Destino del viaje">
              <option value="">Elige…</option>
              {opcionesUbicacion(valor.destino).map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={CalendarDays}>Fecha del viaje *</Etiqueta>
            <input type="date" className={CAMPO} min={solicitud} value={valor.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} aria-label="Fecha del viaje" />
          </div>
          <div>
            <Etiqueta icono={Truck}>Transportista *</Etiqueta>
            <select className={CAMPO} value={valor.transportista_id} onChange={(e) => cambiar({ transportista_id: e.target.value })} aria-label="Transportista">
              <option value="">Elige…</option>
              {activos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
            {transportistas.length > 0 && activos.length === 0 && (
              <p className="text-[11px] text-amber-700 font-bold mt-1">No hay transportistas activos. Dalos de alta en la vista Transportistas.</p>
            )}
          </div>
          <div>
            <Etiqueta icono={Package}>Capacidad (coches)</Etiqueta>
            <input type="number" min={1} max={MAX_CAPACIDAD} className={CAMPO} placeholder="Opcional" value={valor.capacidad}
              onChange={(e) => cambiar({ capacidad: e.target.value })} aria-label="Capacidad" />
          </div>
          <div className="md:col-span-2 p-3 rounded-xl border border-gray-200 bg-gray-50/60">
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700 cursor-pointer select-none">
              <input type="checkbox" checked={!!valor.ida_vuelta} onChange={(e) => cambiar({ ida_vuelta: e.target.checked, fecha_vuelta: e.target.checked ? (valor.fecha_vuelta || '') : '' })} aria-label="Ida y vuelta" />
              <Repeat size={14} className="text-toyota-red" /> Ida y vuelta
            </label>
            {valor.ida_vuelta && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                <div>
                  <Etiqueta icono={CalendarDays}>Fecha de vuelta *</Etiqueta>
                  <input type="date" className={CAMPO} min={valor.fecha || solicitud} value={valor.fecha_vuelta || ''} onChange={(e) => cambiar({ fecha_vuelta: e.target.value })} aria-label="Fecha de vuelta" />
                </div>
                <p className="text-[11px] text-gray-600 self-end" data-testid="tramo-orden">
                  Se crean dos tramos con el mismo número: <b>ida</b> {valor.origen || '…'} → {valor.destino || '…'} y <b>vuelta</b> {valor.destino || '…'} → {valor.origen || '…'}, con el mismo transportista.
                  Esta orden va en la <b>{tramoNuevo}</b>; el otro tramo queda libre para otras órdenes.
                </p>
              </div>
            )}
          </div>
          <p className="text-[11px] text-gray-400 md:col-span-2 flex items-center gap-1"><Route size={12} /> El número de viaje se pone al guardar.</p>
        </div>
      )}

      {avisos.length > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 space-y-1" data-testid="avisos-viaje">
          {avisos.map((a) => <p key={a} className="flex gap-1.5"><AlertTriangle size={14} className="shrink-0" />{a}</p>)}
        </div>
      )}
    </div>
  );
}
