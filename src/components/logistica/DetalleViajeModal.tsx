import React, { useEffect, useState } from 'react';
import { Loader2, Route, Truck, CalendarDays, MapPin, Flag, Package, Pencil, PackageCheck, FileDown, FileSpreadsheet, ArrowRight, AlertTriangle, User } from 'lucide-react';
import ModalLogistica from './ModalLogistica';
import { CAMPO, Etiqueta, ErrorCaja, Dato, TituloZona, BotonesFormulario, AvisoRecepcionPendiente } from './ui';
import { BadgeEstado, fechaCorta } from './OrdenFila';
import RecepcionViajeModal from './RecepcionViajeModal';
import { hojaCargaExcel, hojaCargaPdf } from './hojaCarga';
import { logisticaApi, type DetalleViaje, type Transportista } from '../../services/logisticaApi';
import { diaEnEspana, diaLegible, esResponsableLogistico, msDeFecha, recepcionDisponibleDesde, type UsuarioLogistica } from '../../lib/logistica';
import { etiquetaTramo, etiquetaEstadoViaje, MAX_CAPACIDAD, viajeAbierto, type EstadoViaje } from '../../lib/viajes';

export const COLOR_ESTADO_VIAJE: Record<EstadoViaje, string> = {
  pendiente: 'bg-gray-50 text-gray-700 border-gray-200',
  en_curso: 'bg-blue-50 text-blue-700 border-blue-200',
  realizado: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  anulado: 'bg-gray-50 text-gray-400 border-gray-200',
};

export const BadgeViaje = ({ estado }: { estado: EstadoViaje }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${COLOR_ESTADO_VIAJE[estado]}`}>{etiquetaEstadoViaje(estado)}</span>
);

// Detalle de un viaje: datos, coches (con enlace a cada orden), cambiar el viaje (responsables),
// recibir el viaje entero y hoja de carga en PDF o Excel.
export default function DetalleViajeModal({ viajeId, usuario, onClose, onCambio, onAbrirOrden, onAbrirViaje }: {
  viajeId: string;
  usuario: UsuarioLogistica & { id?: string; username?: string };
  onClose: () => void;
  onCambio: (mensaje: string) => void;
  onAbrirOrden: (ordenId: string) => void;
  onAbrirViaje?: (viajeId: string) => void;
}) {
  const [detalle, setDetalle] = useState<DetalleViaje | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [recibiendo, setRecibiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [transportistas, setTransportistas] = useState<Transportista[]>([]);
  const [ubicaciones, setUbicaciones] = useState<string[]>([]);
  const [form, setForm] = useState({ origen: '', destino: '', fecha: '', transportista_id: '', capacidad: '' });

  useEffect(() => {
    logisticaApi.obtenerViaje(viajeId).then(setDetalle).catch((e) => setError(e.message));
  }, [viajeId]);

  const v = detalle?.viaje;
  const responsable = esResponsableLogistico(usuario);
  const abierto = !!v && viajeAbierto(v.estado);
  const pendientes = (detalle?.ordenes || []).filter((o) => o.estado === 'asignado');
  const recibirDesde = v ? recepcionDisponibleDesde({ dia_transporte: v.fecha }, Date.now()) : null;

  const abrirEdicion = () => {
    if (!v) return;
    setError(null);
    setForm({
      origen: v.origen, destino: v.destino, fecha: v.fecha ? diaEnEspana(msDeFecha(v.fecha)!) : '',
      transportista_id: v.transportista_id, capacidad: v.capacidad ? String(v.capacidad) : '',
    });
    setEditando(true);
    logisticaApi.listarTransportistas().then(setTransportistas).catch((e) => setError(e.message));
    logisticaApi.listarUbicaciones().then(setUbicaciones).catch((e) => setError(e.message));
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!v) return;
    if (form.origen === form.destino) return setError('El origen y el destino del viaje no pueden ser el mismo.');
    const capacidad = form.capacidad.trim() === '' ? null : Number(form.capacidad);
    if (capacidad !== null && (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > MAX_CAPACIDAD)) return setError(`La capacidad tiene que ser un número entre 1 y ${MAX_CAPACIDAD}.`);
    setGuardando(true);
    setError(null);
    try {
      setDetalle(await logisticaApi.editarViaje(v.id, { ...form, capacidad }));
      setEditando(false);
      onCambio(`Viaje ${v.numero} actualizado.`);
    } catch (ex: any) {
      setError(ex.message || 'No se ha podido guardar el viaje.');
    } finally {
      setGuardando(false);
    }
  };

  const generar = async (formato: 'pdf' | 'excel') => {
    if (!detalle) return;
    setGenerando(true);
    try {
      if (formato === 'pdf') await hojaCargaPdf(detalle); else hojaCargaExcel(detalle);
    } catch (ex: any) {
      setError(`No se ha podido generar la hoja de carga: ${ex.message || ex}`);
    } finally {
      setGenerando(false);
    }
  };

  const opcionesUbicacion = (actual: string) => Array.from(new Set([...ubicaciones, actual].filter(Boolean)));
  const opcionesTransportista = transportistas.filter((t) => t.activo || t.id === v?.transportista_id);

  return (
    <ModalLogistica titulo={v ? `Viaje ${v.numero}` : 'Viaje'} subtitulo={v ? `${v.origen} → ${v.destino}` : undefined} icono={<Route size={20} />} onClose={onClose} ancho="max-w-4xl">
      {!detalle || !v ? (
        error ? <ErrorCaja error={error} /> : <div className="py-12 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BadgeViaje estado={v.estado} />
            <div className="flex flex-wrap gap-2">
              {responsable && abierto && <button onClick={abrirEdicion} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><Pencil size={14} /> Cambiar viaje</button>}
              {abierto && pendientes.length > 0 && (
                <button onClick={() => { setEditando(false); setRecibiendo(true); }} disabled={!!recibirDesde}
                  title={recibirDesde ? `Se podrá recibir a partir del día del viaje (${diaLegible(recibirDesde)}).` : undefined}
                  className="btn-primary py-1.5 text-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600">
                  <PackageCheck size={14} /> Recibir viaje
                </button>
              )}
              <button onClick={() => generar('pdf')} disabled={generando} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><FileDown size={14} /> Hoja de carga PDF</button>
              <button onClick={() => generar('excel')} disabled={generando} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><FileSpreadsheet size={14} /> Excel</button>
            </div>
          </div>
          {abierto && pendientes.length > 0 && recibirDesde && (
            <AvisoRecepcionPendiente desde={recibirDesde} responsable={responsable} viaje />
          )}

          {editando && (
            <form onSubmit={guardar} className="p-4 bg-white rounded-2xl border border-gray-200">
              <ErrorCaja error={error} />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Etiqueta icono={MapPin}>Origen *</Etiqueta>
                  <select className={CAMPO} value={form.origen} onChange={(e) => setForm({ ...form, origen: e.target.value })} aria-label="Origen del viaje">
                    {opcionesUbicacion(form.origen).map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <Etiqueta icono={Flag}>Destino *</Etiqueta>
                  <select className={CAMPO} value={form.destino} onChange={(e) => setForm({ ...form, destino: e.target.value })} aria-label="Destino del viaje">
                    {opcionesUbicacion(form.destino).map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <Etiqueta icono={CalendarDays}>Fecha *</Etiqueta>
                  <input type="date" className={CAMPO} value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} aria-label="Fecha del viaje" />
                </div>
                <div>
                  <Etiqueta icono={Truck}>Transportista *</Etiqueta>
                  <select className={CAMPO} value={form.transportista_id} onChange={(e) => setForm({ ...form, transportista_id: e.target.value })} aria-label="Transportista">
                    {opcionesTransportista.length === 0 && <option value={v.transportista_id}>{v.transportista_nombre}</option>}
                    {opcionesTransportista.map((t) => <option key={t.id} value={t.id}>{t.nombre}{t.activo ? '' : ' (inactivo)'}</option>)}
                  </select>
                </div>
                <div>
                  <Etiqueta icono={Package}>Capacidad (coches)</Etiqueta>
                  <input type="number" min={1} max={MAX_CAPACIDAD} className={CAMPO} placeholder="Opcional" value={form.capacidad}
                    onChange={(e) => setForm({ ...form, capacidad: e.target.value })} aria-label="Capacidad" />
                </div>
              </div>
              <p className="text-[11px] text-gray-500 mt-3">La fecha y el transportista se cambian también en sus {pendientes.length} orden{pendientes.length === 1 ? '' : 'es'} pendiente{pendientes.length === 1 ? '' : 's'}, con una entrada en su historial y aviso a quien las pidió.</p>
              {v.tramo && v.pareja_numero && (
                <p className="text-[11px] text-indigo-800 mt-1">Es un viaje de ida y vuelta: el transportista y el trayecto (al revés) se cambian también en el tramo {v.pareja_numero}. Las fechas son de cada tramo; la vuelta no puede quedar antes que la ida.</p>
              )}
              <BotonesFormulario guardando={guardando} onCancel={() => { setEditando(false); setError(null); }} texto="Guardar viaje" />
            </form>
          )}
          {!editando && error && <ErrorCaja error={error} />}

          <section>
            <TituloZona icono={Route}>Viaje</TituloZona>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Dato titulo="Fecha" icono={CalendarDays} valor={fechaCorta(v.fecha)} />
              <Dato titulo="Transportista" icono={Truck} valor={v.transportista_nombre} />
              <Dato titulo="Coches" icono={Package} valor={`${v.total}${v.capacidad ? ` de ${v.capacidad}` : ''}${v.recibidas ? ` · ${v.recibidas} recibido${v.recibidas === 1 ? '' : 's'}` : ''}`} />
              <Dato titulo="Creado por" icono={User} valor={v.creado_por_nombre} />
            </div>
            {v.tramo && (
              <div className="mt-3 p-3 rounded-xl border border-indigo-100 bg-indigo-50/60 text-sm text-indigo-900 flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="tramo-viaje">
                <b>Tramo de {etiquetaTramo(v.tramo).toLowerCase()}</b> de un viaje de ida y vuelta.
                {v.pareja_id && v.pareja_numero && (
                  <span>{v.tramo === 'ida' ? 'Vuelta' : 'Ida'}:{' '}
                    {onAbrirViaje
                      ? <button type="button" className="underline font-mono font-bold" onClick={() => { setEditando(false); setRecibiendo(false); setDetalle(null); onAbrirViaje(v.pareja_id!); }}>{v.pareja_numero}</button>
                      : <span className="font-mono font-bold">{v.pareja_numero}</span>}
                  </span>
                )}
              </div>
            )}
            <div className="mt-3 p-3 bg-white rounded-xl border border-gray-100 flex items-center gap-3">
              <div className="flex-1 min-w-0"><div className="text-[10px] font-bold uppercase text-gray-400">Origen</div><div className="text-sm font-bold truncate">{v.origen}</div></div>
              <ArrowRight size={18} className="text-toyota-red shrink-0" />
              <div className="flex-1 min-w-0 text-right"><div className="text-[10px] font-bold uppercase text-gray-400">Destino</div><div className="text-sm font-bold truncate">{v.destino}</div></div>
            </div>
            {v.capacidad && v.total > v.capacidad && (
              <p className="mt-2 text-xs text-amber-700 font-bold flex gap-1"><AlertTriangle size={14} /> El viaje lleva más coches que su capacidad.</p>
            )}
            {v.estado === 'anulado' && (
              <p className="mt-2 text-sm text-gray-600">Anulado{v.anulado_por_nombre ? ` por ${v.anulado_por_nombre}` : ''}{v.fecha_anulacion ? ` el ${fechaCorta(v.fecha_anulacion)}` : ''} al cancelar su última orden.</p>
            )}
          </section>

          <section>
            <TituloZona icono={Package}>Coches del viaje</TituloZona>
            <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white">
              <table className="w-full text-sm" data-testid="coches-del-viaje">
                <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
                  <tr><th className="p-2 text-left">Matrícula</th><th className="p-2 text-left">Modelo</th><th className="p-2 text-left">Color</th><th className="p-2 text-left">Bastidor</th><th className="p-2 text-left">Origen</th><th className="p-2 text-left">Destino</th><th className="p-2 text-left">Estado</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {detalle.ordenes.map((o) => (
                    <tr key={o.id} className="cursor-pointer hover:bg-gray-50" onClick={() => onAbrirOrden(o.id)} title="Ver la orden">
                      <td className="p-2 font-mono font-bold underline text-toyota-red">{o.matricula}</td>
                      <td className="p-2">{`${o.marca} ${o.modelo}`.trim()}</td>
                      <td className="p-2">{o.color || '—'}</td>
                      <td className="p-2 font-mono text-xs">{o.bastidor || '—'}</td>
                      <td className={`p-2 ${o.ubicacion_origen !== v.origen ? 'text-amber-700 font-bold' : ''}`}>{o.ubicacion_origen || '—'}</td>
                      <td className={`p-2 ${o.ubicacion_destino !== v.destino ? 'text-amber-700 font-bold' : ''}`}>{o.ubicacion_destino}</td>
                      <td className="p-2"><BadgeEstado orden={o} urgencia={null} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">En naranja, el origen o destino de la orden que no coincide con el del viaje (el camión hace parada).</p>
          </section>
        </div>
      )}
      {recibiendo && detalle && (
        <RecepcionViajeModal
          detalle={detalle}
          usuario={usuario}
          onClose={() => setRecibiendo(false)}
          onHecho={(r) => {
            setDetalle({ viaje: r.viaje, ordenes: r.ordenes });
            setRecibiendo(false);
            const ok = r.resultados.filter((x) => x.ok).length;
            onCambio(`Viaje ${r.viaje.numero}: ${ok} coche${ok === 1 ? '' : 's'} recibido${ok === 1 ? '' : 's'}.`);
          }}
        />
      )}
    </ModalLogistica>
  );
}
