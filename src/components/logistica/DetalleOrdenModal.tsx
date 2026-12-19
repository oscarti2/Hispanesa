import React, { useEffect, useState } from 'react';
import { Loader2, PencilLine, Truck, CalendarDays, CalendarClock, MapPin, Flag, ArrowRight, Tag, History, Pencil, XCircle, MessageSquare, ClipboardList, User, Car, PackageCheck, RotateCcw, Gauge, KeyRound, BookOpen, Route } from 'lucide-react';
import ModalLogistica from './ModalLogistica';
import { CAMPO, Etiqueta, ErrorCaja, Dato, TituloZona, BotonesFormulario, AvisoRecepcionPendiente } from './ui';
import { BadgeEstado, fechaCorta } from './OrdenFila';
import ComentariosEntrega from './ComentariosEntrega';
import RecepcionModal from './RecepcionModal';
import SelectorViaje, { aAsignacion, eleccionInicial, type EleccionViaje } from './SelectorViaje';
import { logisticaApi, ULTIMA_ORDEN_VIAJE, type DetalleOrden } from '../../services/logisticaApi';
import {
  MOTIVOS_TRANSPORTE, diaEnEspana, etiquetaEstado, etiquetaMotivo, msDeFecha, urgenciaOrden,
  puedeAsignarTransporte, puedeCancelarOrden, puedeCerrarOrden, puedeComentar, puedeEditarOrden, puedeReabrirOrden, puedeCorregirRecepcion, type UsuarioLogistica,
  recepcionDisponibleDesde, diaLegible, esResponsableLogistico,
} from '../../lib/logistica';

const ACCIONES: Record<string, string> = {
  creada: 'Orden creada',
  editada: 'Orden editada',
  asignada: 'Transporte asignado',
  reasignada: 'Transporte cambiado',
  cancelada: 'Orden cancelada',
  recibida: 'Recepción confirmada',
  reabierta: 'Orden reabierta',
  recepcion_corregida: 'Recepción corregida',
  viaje_cambiado: 'Viaje cambiado',
};

const CAMPOS: Record<string, string> = {
  estado: 'Estado',
  motivo: 'Motivo',
  ubicacion_destino: 'Destino',
  ubicacion_origen: 'Origen',
  fecha_limite: 'Fecha límite',
  transportista_nombre: 'Transportista',
  dia_transporte: 'Día de transporte',
  motivo_cancelacion: 'Motivo de cancelación',
  matricula: 'Matrícula',
  receptor_nombre: 'Recibe',
  fecha_recepcion: 'Fecha de recepción',
  observaciones_recepcion: 'Observaciones',
  motivo_reapertura: 'Motivo de la reapertura',
  viaje_numero: 'Viaje',
  viaje_anulado: 'Viaje anulado',
  km: 'Kilómetros',
  llaves: 'Llaves',
  libros: 'Libros',
  km_foto: 'Foto del cuentakilómetros',
  llaves_foto: 'Foto de las llaves',
  libros_foto: 'Foto de los libros',
  motivo_correccion: 'Motivo de la corrección',
};

const fechaHora = (iso?: string | null) => {
  const ms = msDeFecha(iso);
  if (ms === null) return '';
  return new Date(ms).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function valorLegible(campo: string, v: any): string {
  if (v === null || v === undefined || v === '') return '—';
  if (campo === 'estado') return etiquetaEstado(v);
  if (campo === 'motivo') return etiquetaMotivo(v);
  if (campo === 'fecha_limite' || campo === 'dia_transporte') return fechaCorta(v);
  if (campo === 'fecha_recepcion') return fechaHora(v);
  if (campo.endsWith('_foto')) return 'foto';
  return String(v);
}

// Valor con su foto de comprobante (se abre en grande en otra pestaña)
function FotoDato({ texto, url, alt, rojo }: { texto: string; url?: string; alt: string; rojo?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      {url && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className="w-10 h-10 rounded-lg object-cover border border-gray-200" /></a>}
      <span className={rojo ? 'text-red-600 font-black' : ''}>{texto}</span>
    </span>
  );
}

type Panel = null | 'editar' | 'asignar' | 'cancelar' | 'reabrir';

// Detalle de una orden: datos, acciones según permisos y estado, e historial de cambios.
export default function DetalleOrdenModal({ ordenId, usuario, onClose, onCambio, onAbrirViaje }: {
  ordenId: string;
  onAbrirViaje?: (viajeId: string) => void;
  usuario: UsuarioLogistica & { username?: string };
  onClose: () => void;
  onCambio: (mensaje: string) => void;
}) {
  const [detalle, setDetalle] = useState<DetalleOrden | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [guardando, setGuardando] = useState(false);
  const [ubicaciones, setUbicaciones] = useState<string[]>([]);
  // formularios
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState('');
  const [fechaLimite, setFechaLimite] = useState('');
  const [eleccion, setEleccion] = useState<EleccionViaje | null>(null);
  // Mensaje del servidor cuando la orden es la última de su viaje: hay que confirmar que se anula
  const [confirmarAnular, setConfirmarAnular] = useState<string | null>(null);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const hoy = diaEnEspana(Date.now());

  useEffect(() => {
    logisticaApi.obtenerOrden(ordenId).then(setDetalle).catch((e) => setError(e.message));
  }, [ordenId]);

  const o = detalle?.orden;
  const editable = !!o && puedeEditarOrden(usuario, o);
  const asignable = !!o && puedeAsignarTransporte(usuario, o);
  const cancelable = !!o && puedeCancelarOrden(usuario, o);
  const comentable = !!o && puedeComentar(usuario, o);
  const recibible = !!o && puedeCerrarOrden(usuario, o);
  // Antes del día de transporte el botón se ve, pero desactivado y con el porqué
  const recibirDesde = o ? recepcionDisponibleDesde(o, Date.now()) : null;
  const reabrible = !!o && puedeReabrirOrden(usuario, o);
  const corregible = !!o && puedeCorregirRecepcion(usuario, o);
  const [recepcion, setRecepcion] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [motivoReapertura, setMotivoReapertura] = useState('');

  const abrir = async (p: Panel) => {
    if (!o) return;
    setError(null);
    setConfirmarAnular(null);
    setPanel(p);
    if (p === 'editar') {
      setMotivo(o.motivo);
      setDestino(o.ubicacion_destino);
      setFechaLimite(o.fecha_limite ? diaEnEspana(msDeFecha(o.fecha_limite)!) : '');
      if (ubicaciones.length === 0) logisticaApi.listarUbicaciones().then(setUbicaciones).catch((e) => setError(e.message));
    }
    if (p === 'asignar') setEleccion(eleccionInicial(o));
    if (p === 'cancelar') setMotivoCancelacion('');
    if (p === 'reabrir') setMotivoReapertura('');
  };

  const ejecutar = async (accion: () => Promise<DetalleOrden>, mensaje: string) => {
    setGuardando(true);
    setError(null);
    try {
      setDetalle(await accion());
      setPanel(null);
      setConfirmarAnular(null);
      onCambio(mensaje);
    } catch (ex: any) {
      if (ex.codigo === ULTIMA_ORDEN_VIAJE) { setConfirmarAnular(ex.message); setError(null); return; }
      setError(ex.message || 'No se ha podido guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!o) return;
    if (panel === 'editar') {
      if (!fechaLimite) return setError('Indica la fecha límite.');
      if (fechaLimite !== fechaLimiteActual && fechaLimite < hoy) return setError('La fecha límite no puede ser anterior a hoy.');
      return ejecutar(() => logisticaApi.editarOrden(o.id, { motivo, ubicacion_destino: destino, fecha_limite: fechaLimite }), `Orden de ${o.matricula} actualizada.`);
    }
    if (panel === 'asignar') {
      const a = eleccion ? aAsignacion(eleccion) : 'Elige el viaje.';
      if (typeof a === 'string') return setError(a);
      return ejecutar(() => logisticaApi.asignarTransporte(o.id, { ...a, anular_viaje: !!confirmarAnular }), `${o.matricula} asignada a un viaje.`);
    }
    if (panel === 'cancelar') {
      if (!motivoCancelacion.trim()) return setError('Indica el motivo de la cancelación.');
      return ejecutar(() => logisticaApi.cancelarOrden(o.id, motivoCancelacion.trim(), !!confirmarAnular), `Orden de ${o.matricula} cancelada${confirmarAnular ? ' y su viaje, anulado' : ''}.`);
    }
    if (panel === 'reabrir') {
      if (!motivoReapertura.trim()) return setError('Indica el motivo de la reapertura.');
      return ejecutar(() => logisticaApi.reabrirOrden(o.id, motivoReapertura.trim()), `Orden de ${o.matricula} reabierta: el coche vuelve a ${o.ubicacion_coche_antes || o.ubicacion_origen || 'sin ubicación'}.`);
    }
  };

  const fechaLimiteActual = o?.fecha_limite ? diaEnEspana(msDeFecha(o.fecha_limite)!) : '';

  return (
    <ModalLogistica
      ayuda="logistica-orden"
      titulo={o ? `Orden ${o.matricula}` : 'Orden de transporte'}
      subtitulo={o ? `${o.marca} ${o.modelo}`.trim() : undefined}
      icono={<Truck size={20} />}
      onClose={onClose}
      ancho="max-w-3xl"
    >
      {!detalle ? (
        error ? <ErrorCaja error={error} /> : <div className="py-12 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BadgeEstado orden={o!} urgencia={urgenciaOrden(o!, Date.now())} />
            <div className="flex flex-wrap gap-2">
              {editable && <button onClick={() => abrir('editar')} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><Pencil size={14} /> Editar</button>}
              {asignable && (
                <button onClick={() => abrir('asignar')} className="btn-primary py-1.5 text-xs flex items-center gap-1.5">
                  <Truck size={14} /> {o!.estado === 'asignado' ? 'Cambiar de viaje' : 'Asignar a viaje'}
                </button>
              )}
              {recibible && (
                <button
                  onClick={() => { setPanel(null); setError(null); setRecepcion(true); }}
                  disabled={!!recibirDesde}
                  title={recibirDesde ? `Se podrá confirmar a partir del día de transporte (${diaLegible(recibirDesde)}).` : undefined}
                  className="btn-primary py-1.5 text-xs flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600"
                >
                  <PackageCheck size={14} /> Confirmar recepción
                </button>
              )}
              {corregible && <button onClick={() => { setPanel(null); setError(null); setCorrigiendo(true); }} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><PencilLine size={14} /> Corregir recepción</button>}
              {reabrible && <button onClick={() => abrir('reabrir')} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5"><RotateCcw size={14} /> Reabrir</button>}
              {cancelable && <button onClick={() => abrir('cancelar')} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5 text-red-600"><XCircle size={14} /> Cancelar orden</button>}
            </div>
          </div>

          {recibible && recibirDesde && !panel && (
            <AvisoRecepcionPendiente desde={recibirDesde} responsable={esResponsableLogistico(usuario)} />
          )}

          {panel && (
            <form onSubmit={enviar} className="p-4 bg-white rounded-2xl border border-gray-200">
              <ErrorCaja error={error} />
              {panel === 'editar' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <Etiqueta icono={Tag}>Motivo *</Etiqueta>
                    <select className={CAMPO} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo">
                      {MOTIVOS_TRANSPORTE.map((m) => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
                    </select>
                  </div>
                  <div>
                    <Etiqueta icono={MapPin}>Ubicación destino *</Etiqueta>
                    <select className={CAMPO} value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Ubicación destino">
                      {!ubicaciones.includes(destino) && <option value={destino}>{destino}</option>}
                      {ubicaciones.filter((u) => u !== o!.ubicacion_origen).map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div>
                    <Etiqueta icono={CalendarDays}>Fecha límite *</Etiqueta>
                    <input type="date" className={CAMPO} min={fechaLimiteActual && fechaLimiteActual < hoy ? fechaLimiteActual : hoy} value={fechaLimite} onChange={(e) => setFechaLimite(e.target.value)} aria-label="Fecha límite" />
                  </div>
                </div>
              )}
              {panel === 'asignar' && eleccion && (
                <SelectorViaje orden={o!} valor={eleccion} onChange={(e) => { setEleccion(e); setConfirmarAnular(null); }} />
              )}
              {panel === 'cancelar' && (
                <div>
                  <Etiqueta icono={MessageSquare}>Motivo de la cancelación *</Etiqueta>
                  <textarea className={`${CAMPO} min-h-[70px]`} maxLength={500} value={motivoCancelacion} onChange={(e) => setMotivoCancelacion(e.target.value)} aria-label="Motivo de la cancelación" />
                </div>
              )}
              {panel === 'reabrir' && (
                <div>
                  <Etiqueta icono={MessageSquare}>Motivo de la reapertura *</Etiqueta>
                  <textarea className={`${CAMPO} min-h-[70px]`} maxLength={500} value={motivoReapertura} onChange={(e) => setMotivoReapertura(e.target.value)} aria-label="Motivo de la reapertura" />
                  <p className="text-[11px] text-gray-500 mt-1">La orden vuelve a «Asignado» y la ubicación del coche en Stock vuelve a <b>{o!.ubicacion_coche_antes || o!.ubicacion_origen || 'sin ubicación'}</b>.</p>
                </div>
              )}
              {confirmarAnular && (
                <div className="mt-4 p-3 bg-amber-50 border border-amber-300 rounded-xl text-sm text-amber-900 font-bold" role="alert" data-testid="confirmar-anular-viaje">
                  {confirmarAnular} ¿Seguro que quieres continuar?
                </div>
              )}
              <BotonesFormulario
                guardando={guardando}
                onCancel={() => { setPanel(null); setError(null); setConfirmarAnular(null); }}
                texto={confirmarAnular
                  ? (panel === 'asignar' ? 'Sí, cambiar y anular el viaje' : 'Sí, cancelar y anular el viaje')
                  : panel === 'editar' ? 'Guardar cambios' : panel === 'asignar' ? 'Asignar' : panel === 'reabrir' ? 'Reabrir orden' : 'Cancelar orden'}
              />
            </form>
          )}
          {!panel && error && <ErrorCaja error={error} />}

          <section>
            <TituloZona icono={ClipboardList}>Solicitud</TituloZona>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Dato titulo="Solicitante" icono={User} valor={o!.solicitante_nombre} />
              <Dato titulo="Fecha solicitud" icono={CalendarDays} valor={fechaCorta(o!.fecha_solicitud)} />
              <Dato titulo="Fecha límite" icono={CalendarClock} valor={fechaCorta(o!.fecha_limite)} />
              {o!.estado === 'cancelado' && (
                <div className="col-span-2 md:col-span-3 p-3 bg-gray-50 rounded-xl border border-gray-200 text-sm text-gray-600">
                  <b>Cancelada</b>{o!.cancelado_por_nombre ? ` por ${o!.cancelado_por_nombre}` : ''}{o!.fecha_cancelacion ? ` el ${fechaCorta(o!.fecha_cancelacion)}` : ''}: {o!.motivo_cancelacion || '—'}
                </div>
              )}
            </div>
          </section>

          <section>
            <TituloZona icono={Truck}>Transporte</TituloZona>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Dato titulo="Viaje" icono={Route} valor={o!.viaje_id ? (
                onAbrirViaje
                  ? <button type="button" className="underline text-toyota-red font-mono" onClick={() => onAbrirViaje(o!.viaje_id)}>{o!.viaje_numero}</button>
                  : <span className="font-mono">{o!.viaje_numero}</span>
              ) : <span className="text-gray-400">Sin viaje</span>} />
              <Dato titulo="Transportista" icono={Truck} valor={o!.transportista_nombre || <span className="text-gray-400">Sin asignar</span>} />
              <Dato titulo="Día de transporte" icono={CalendarDays} valor={fechaCorta(o!.dia_transporte)} />
              <Dato titulo="Motivo" icono={Tag} valor={etiquetaMotivo(o!.motivo)} />
            </div>
            <div className="mt-3 p-3 bg-white rounded-xl border border-gray-100 flex items-center gap-3" data-testid="trayecto">
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1"><MapPin size={11} className="text-gray-300" />Ubicación actual</div>
                <div className="text-sm font-bold text-gray-900 truncate">{o!.ubicacion_origen || 'Sin ubicación'}</div>
              </div>
              <ArrowRight size={18} className="text-toyota-red shrink-0" />
              <div className="flex-1 min-w-0 text-right">
                <div className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1 justify-end"><Flag size={11} className="text-gray-300" />Ubicación destino</div>
                <div className="text-sm font-bold text-gray-900 truncate">{o!.ubicacion_destino}</div>
              </div>
            </div>
          </section>

          {o!.estado === 'recibido' && (
            <section>
              <TituloZona icono={PackageCheck}>Recepción</TituloZona>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Dato titulo="Recibe" icono={User} valor={o!.receptor_nombre} />
                <Dato titulo="Fecha y hora" icono={CalendarClock} valor={fechaHora(o!.fecha_recepcion)} />
                <Dato titulo="Confirmada por" icono={User} valor={o!.cerrado_por_nombre} />
                {o!.recepcion_coche && (
                  <>
                    <Dato titulo="Kilómetros" icono={Gauge} valor={<FotoDato texto={`${Number(o!.recepcion_coche.km).toLocaleString('es-ES')} km`} url={o!.recepcion_coche.km_foto} alt="Cuentakilómetros" />} />
                    <Dato titulo="Llaves" icono={KeyRound} valor={<FotoDato texto={o!.recepcion_coche.llaves} url={o!.recepcion_coche.llaves_foto} alt="Llaves" />} />
                    <Dato titulo="Libros" icono={BookOpen} valor={<FotoDato texto={String(o!.recepcion_coche.libros || '').toUpperCase()} url={o!.recepcion_coche.libros_foto} alt="Libros de documentación" rojo={o!.recepcion_coche.libros === 'ko'} />} />
                  </>
                )}
                {o!.observaciones_recepcion && (
                  <div className="col-span-2 md:col-span-3 p-3 bg-white rounded-xl border border-gray-100 text-sm text-gray-700 whitespace-pre-wrap">{o!.observaciones_recepcion}</div>
                )}
              </div>
            </section>
          )}
          {o!.estado !== 'recibido' && o!.motivo_reapertura && (
            <p className="text-xs text-gray-500">Reabierta por {o!.reabierto_por_nombre || '—'} el {fechaCorta(o!.fecha_reapertura)}: {o!.motivo_reapertura}</p>
          )}

          <section>
            <TituloZona icono={Car}>Coche</TituloZona>
            <div className="p-3 bg-red-50/60 rounded-xl border border-red-100 text-sm">
              <b className="font-mono">{o!.matricula}</b> · {`${o!.marca} ${o!.modelo}`.trim() || '—'}{o!.color ? ` · ${o!.color}` : ''}
            </div>
          </section>

          <section>
            <TituloZona icono={MessageSquare}>Comentarios de entrega</TituloZona>
            <ComentariosEntrega
              comentarios={detalle.comentarios || []}
              puedeComentar={comentable}
              aviso={o!.estado === 'solicitado' ? 'Se podrán añadir comentarios cuando la orden tenga el transporte asignado.' : undefined}
              onEnviar={async (datos) => {
                setDetalle(await logisticaApi.agregarComentario(o!.id, datos));
                onCambio(`Comentario añadido a la orden de ${o!.matricula}.`);
              }}
            />
          </section>

          <div>
            <TituloZona icono={History}>Historial</TituloZona>
            <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
                  <tr><th className="p-2 text-left">Fecha</th><th className="p-2 text-left">Usuario</th><th className="p-2 text-left">Acción</th><th className="p-2 text-left">Cambios</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {detalle.historial.map((h) => (
                    <tr key={h.id} className="align-top">
                      <td className="p-2 whitespace-nowrap">{fechaHora(h.fecha)}</td>
                      <td className="p-2">{h.nombre}</td>
                      <td className="p-2 font-bold">{ACCIONES[h.accion] || h.accion}</td>
                      <td className="p-2 text-xs text-gray-600">
                        {(h.cambios || []).filter((c) => h.accion !== 'creada').map((c) => (
                          <div key={c.campo}>
                            <span className="text-gray-400">{CAMPOS[c.campo] || c.campo}:</span>{' '}
                            {c.anterior !== null && c.anterior !== undefined && <>{valorLegible(c.campo, c.anterior)} → </>}
                            <b className="text-gray-800">{valorLegible(c.campo, c.nuevo)}</b>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {recepcion && o && (
        <RecepcionModal
          orden={o}
          usuario={usuario}
          onClose={() => setRecepcion(false)}
          onHecho={(d) => {
            setDetalle(d);
            setRecepcion(false);
            onCambio(`Recepción confirmada: ${d.orden.matricula} está ahora en ${d.orden.ubicacion_destino}.`);
          }}
        />
      )}
      {corrigiendo && o && (
        <RecepcionModal
          corregir
          orden={o}
          usuario={usuario}
          onClose={() => setCorrigiendo(false)}
          onHecho={(d) => {
            setDetalle(d);
            setCorrigiendo(false);
            onCambio(`Recepción de ${d.orden.matricula} corregida.`);
          }}
        />
      )}
    </ModalLogistica>
  );
}
