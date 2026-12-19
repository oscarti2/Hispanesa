import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck, Plus, X, Loader2, RefreshCw, Search, Car, Building2, History,
  Link2, Unlink, RotateCcw, Ban, Pencil, AlertTriangle, CalendarClock, Euro, Trash2,
  FileText, CalendarDays, CalendarX, MessageSquare, ShieldAlert, KeyRound, Download,
} from 'lucide-react';
import {
  Poliza, AsignacionPoliza, PolizaInput, MotivoBaja, EstadoPoliza,
  estadoPoliza, diasEntre, hoyISO, validarPoliza, MOTIVOS_BAJA, ETIQUETAS_ESTADO, DIAS_AVISO_VENCIMIENTO,
  polizasParaExportar,
} from '../lib/insurance';
import { segurosApi, CocheEnUso, DetallePoliza } from '../services/segurosApi';
import { fetchCatalog, DEFAULT_SOCIEDADES } from '../services/catalogService';
import SelectCatalogo from './SelectCatalogo';
import { formatoMiles } from '../lib/formato';
import { exportarExcel, ColumnaExcel } from '../lib/exportarExcel';
import { BotonAyuda } from './ayuda/Ayuda';

// ---------- utilidades de formato ----------

const fmtEur = (n: number | null | undefined) =>
  typeof n === 'number' && isFinite(n) ? `${formatoMiles(n, 2)} €` : '—';

const fmtFecha = (f?: string | null) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—');

const sumarDias = (f: string, dias: number) => {
  const d = new Date(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10) + dias));
  return d.toISOString().slice(0, 10);
};

const sumarAnio = (f: string) => sumarDias(`${+f.slice(0, 4) + 1}${f.slice(4)}`, -1);

const COLOR_ESTADO: Record<EstadoPoliza, string> = {
  activa: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  por_vencer: 'bg-amber-50 text-amber-700 border-amber-200',
  vencida: 'bg-red-50 text-red-700 border-red-200',
  renovada: 'bg-sky-50 text-sky-700 border-sky-200',
  cancelada: 'bg-gray-100 text-gray-500 border-gray-200',
};

function BadgeEstado({ poliza, hoy }: { poliza: Poliza; hoy: string }) {
  const estado = estadoPoliza(poliza, hoy);
  const dias = diasEntre(hoy, poliza.fecha_fin);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${COLOR_ESTADO[estado]}`}>
      {ETIQUETAS_ESTADO[estado]}
      {estado === 'por_vencer' && ` · ${dias} d`}
      {estado === 'vencida' && ` · hace ${-dias} d`}
    </span>
  );
}

function Modal({ titulo, subtitulo, icono, onClose, children, ancho = 'max-w-2xl' }: {
  titulo: string; subtitulo?: string; icono: React.ReactNode; onClose: () => void; children: React.ReactNode; ancho?: string;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className={`bg-white rounded-3xl shadow-2xl w-full ${ancho} max-h-[92vh] overflow-hidden flex flex-col`}
      >
        <div className="p-6 border-b flex justify-between items-center bg-teal-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-teal-600 text-white rounded-xl flex items-center justify-center shadow-lg shadow-teal-100">{icono}</div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 leading-none">{titulo}</h2>
              {subtitulo && <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">{subtitulo}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors" aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto bg-gray-50/30 flex-1">{children}</div>
      </motion.div>
    </div>
  );
}

// Etiquetas y campos pequeños, como en la ficha del coche, con un icono que identifica cada dato
const Etiqueta = ({ children, icono: Icono }: { children: React.ReactNode; icono?: React.ComponentType<{ size?: number; className?: string }> }) => (
  <label className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 uppercase mb-1">
    {Icono && <Icono size={12} className="text-teal-600" />}
    {children}
  </label>
);

const CAMPO = 'input-field bg-white text-sm py-1.5';

const ErrorCaja = ({ error }: { error: string | null }) =>
  error ? <div className="p-3 mb-4 bg-red-50 text-red-700 text-xs rounded-xl font-bold border border-red-200">{error}</div> : null;

function BotonesFormulario({ guardando, onCancel, texto }: { guardando: boolean; onCancel: () => void; texto: string }) {
  return (
    <div className="flex justify-end gap-3 pt-4">
      <button type="button" onClick={onCancel} className="btn-secondary">Cancelar</button>
      <button type="submit" disabled={guardando} className="btn-primary bg-teal-600 hover:bg-teal-700 flex items-center gap-2">
        {guardando && <Loader2 className="animate-spin" size={16} />}
        {texto}
      </button>
    </div>
  );
}

// ---------- formularios ----------

type ModoPoliza = 'nueva' | 'editar' | 'renovar';

function PolizaFormModal({ modo, poliza, sociedades, onClose, onDone }: {
  modo: ModoPoliza; poliza?: Poliza; sociedades: string[]; onClose: () => void; onDone: (mensaje: string) => void;
}) {
  const inicial: PolizaInput = (() => {
    if (modo === 'editar' && poliza) {
      return { sociedad: (poliza.sociedad || '').toLocaleUpperCase('es-ES'), compania: poliza.compania, numero_poliza: poliza.numero_poliza, prima: poliza.prima, franquicia: poliza.franquicia, fecha_inicio: poliza.fecha_inicio, fecha_fin: poliza.fecha_fin, observaciones: poliza.observaciones || '' };
    }
    if (modo === 'renovar' && poliza) {
      const inicio = sumarDias(poliza.fecha_fin, 1);
      return { sociedad: (poliza.sociedad || '').toLocaleUpperCase('es-ES'), compania: poliza.compania, numero_poliza: poliza.numero_poliza, prima: poliza.prima, franquicia: poliza.franquicia, fecha_inicio: inicio, fecha_fin: sumarAnio(inicio), observaciones: '' };
    }
    const inicio = hoyISO();
    return { sociedad: '', compania: '', numero_poliza: '', prima: 0, franquicia: 0, fecha_inicio: inicio, fecha_fin: sumarAnio(inicio), observaciones: '' };
  })();
  const [datos, setDatos] = useState<PolizaInput>(inicial);
  const [mantenerCoche, setMantenerCoche] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titulo = modo === 'nueva' ? 'Nueva póliza' : modo === 'editar' ? 'Editar póliza' : 'Renovar póliza';
  const subtitulo = modo === 'renovar' && poliza ? `Renovación de ${poliza.numero_poliza} · ${poliza.compania}` : 'Datos de la póliza contratada';

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validarPoliza(datos);
    if (err) return setError(err);
    setGuardando(true);
    setError(null);
    try {
      if (modo === 'nueva') await segurosApi.crearPoliza(datos);
      else if (modo === 'editar' && poliza) await segurosApi.editarPoliza(poliza.id, datos);
      else if (modo === 'renovar' && poliza) await segurosApi.renovar(poliza.id, { ...datos, mantener_coche: mantenerCoche });
      onDone(modo === 'nueva' ? 'Póliza dada de alta.' : modo === 'editar' ? 'Póliza actualizada.' : 'Póliza renovada.');
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  const num = (v: string) => (v === '' ? NaN : parseFloat(v));

  return (
    <Modal titulo={titulo} subtitulo={subtitulo} icono={modo === 'renovar' ? <RotateCcw size={20} /> : <ShieldCheck size={20} />} onClose={onClose}>
      <form onSubmit={enviar} className="sin-flechas">
        <ErrorCaja error={error} />
        {modo === 'renovar' && (
          <p className="text-xs text-gray-500 mb-4">
            Se crea una póliza nueva enlazada a la anterior, que quedará como <b>Renovada</b>. Si la compañía te ha cambiado el número, la prima o la franquicia, cámbialos aquí.
          </p>
        )}
        {modo === 'editar' && poliza?.vehiculo_actual && (
          <p className="text-xs text-gray-500 mb-4">Si cambias la prima, se aplicará también a la asignación vigente ({poliza.vehiculo_actual.matricula}).</p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Etiqueta icono={Building2}>Sociedad *</Etiqueta>
            <select className={CAMPO} value={datos.sociedad} onChange={e => setDatos({ ...datos, sociedad: e.target.value })} required>
              <option value="">Selecciona la sociedad de Bafer…</option>
              {Array.from(new Set([...sociedades, ...(datos.sociedad ? [datos.sociedad] : [])])).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={ShieldCheck}>Compañía *</Etiqueta>
            <SelectCatalogo catalogo="companias_seguro" className={CAMPO} value={datos.compania} onChange={e => setDatos({ ...datos, compania: e.target.value })} placeholder="Selecciona la compañía…" required />
          </div>
          <div>
            <Etiqueta icono={FileText}>Nº de póliza *</Etiqueta>
            <input className={CAMPO} value={datos.numero_poliza} onChange={e => setDatos({ ...datos, numero_poliza: e.target.value })} required />
          </div>
          <div>
            <Etiqueta icono={Euro}>Prima (€) *</Etiqueta>
            <input type="number" step="any" min="0" className={CAMPO} value={isNaN(datos.prima) ? '' : datos.prima} onChange={e => setDatos({ ...datos, prima: num(e.target.value) })} required />
          </div>
          <div>
            <Etiqueta icono={ShieldAlert}>Franquicia (€) *</Etiqueta>
            <input type="number" step="any" min="0" className={CAMPO} value={isNaN(datos.franquicia) ? '' : datos.franquicia} onChange={e => setDatos({ ...datos, franquicia: num(e.target.value) })} required />
          </div>
          <div>
            <Etiqueta icono={CalendarDays}>Fecha inicio *</Etiqueta>
            <input type="date" className={CAMPO} value={datos.fecha_inicio} onChange={e => setDatos({ ...datos, fecha_inicio: e.target.value })} required />
          </div>
          <div>
            <Etiqueta icono={CalendarClock}>Fecha fin *</Etiqueta>
            <input type="date" className={CAMPO} value={datos.fecha_fin} onChange={e => setDatos({ ...datos, fecha_fin: e.target.value })} required />
          </div>
          <div className="md:col-span-2">
            <Etiqueta icono={MessageSquare}>Observaciones</Etiqueta>
            <textarea className={CAMPO} rows={2} value={datos.observaciones} onChange={e => setDatos({ ...datos, observaciones: e.target.value })} />
          </div>
          {modo === 'renovar' && poliza?.vehiculo_actual && (
            <label className="md:col-span-2 flex items-start gap-3 p-3 bg-white rounded-xl border border-gray-200 cursor-pointer">
              <input type="checkbox" className="mt-1" checked={mantenerCoche} onChange={e => setMantenerCoche(e.target.checked)} />
              <span className="text-sm text-gray-700">
                Mantener el coche <b>{poliza.vehiculo_actual.matricula}</b> ({poliza.vehiculo_actual.marca_modelo}) en la póliza renovada, desde la nueva fecha de inicio.
              </span>
            </label>
          )}
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto={modo === 'renovar' ? 'Renovar' : 'Guardar'} />
      </form>
    </Modal>
  );
}

function AsignarModal({ poliza, onClose, onDone }: { poliza: Poliza; onClose: () => void; onDone: (m: string) => void }) {
  const [coches, setCoches] = useState<CocheEnUso[] | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const hoy = hoyISO();
  const [desde, setDesde] = useState(hoy < poliza.fecha_inicio ? poliza.fecha_inicio : hoy);
  const [prima, setPrima] = useState<number>(poliza.prima);
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    segurosApi.cochesEnUso().then(setCoches).catch(ex => setError(ex.message));
  }, []);

  const filtrados = (coches || []).filter(c =>
    `${c.matricula} ${c.marca_modelo} ${c.coche_asignado_a}`.toLowerCase().includes(busqueda.toLowerCase())
  );

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehiculoId) return setError('Elige un coche.');
    setGuardando(true);
    setError(null);
    try {
      await segurosApi.asignar(poliza.id, { vehiculo_id: vehiculoId, desde, prima, observaciones });
      onDone('Póliza asignada al coche.');
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal titulo="Asignar a un coche" subtitulo={`${poliza.numero_poliza} · ${poliza.compania}`} icono={<Link2 size={20} />} onClose={onClose}>
      <form onSubmit={enviar} className="sin-flechas">
        <ErrorCaja error={error} />
        <Etiqueta icono={Car}>Coche en uso *</Etiqueta>
        <div className="relative mb-2">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className={`${CAMPO} pl-9`} placeholder="Buscar matrícula, modelo o persona…" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
        <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white divide-y mb-4">
          {coches === null && <div className="p-4 text-sm text-gray-400 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Cargando coches en uso…</div>}
          {coches !== null && filtrados.length === 0 && <div className="p-4 text-sm text-gray-400">No hay coches con Estado del coche = Uso que coincidan.</div>}
          {filtrados.map(c => {
            const ocupado = !!c.poliza_actual;
            return (
              <label key={c.id} className={`flex items-center gap-3 p-3 ${ocupado ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-teal-50/50'} ${vehiculoId === c.id ? 'bg-teal-50' : ''}`}>
                <input type="radio" name="coche" disabled={ocupado} checked={vehiculoId === c.id} onChange={() => setVehiculoId(c.id)} />
                <span className="font-mono font-bold text-sm text-gray-900 w-24">{c.matricula || '—'}</span>
                <span className="text-sm text-gray-700 flex-1">{c.marca_modelo}</span>
                <span className="text-xs text-gray-500">{ocupado ? `Ya tiene ${c.poliza_actual!.numero_poliza}` : c.coche_asignado_a}</span>
              </label>
            );
          })}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Etiqueta icono={CalendarDays}>Desde *</Etiqueta>
            <input type="date" className={CAMPO} min={poliza.fecha_inicio} max={poliza.fecha_fin} value={desde} onChange={e => setDesde(e.target.value)} required />
          </div>
          <div>
            <Etiqueta icono={Euro}>Prima para este coche (€) *</Etiqueta>
            <input type="number" step="any" min="0" className={CAMPO} value={isNaN(prima) ? '' : prima} onChange={e => setPrima(e.target.value === '' ? NaN : parseFloat(e.target.value))} required />
            <p className="text-[11px] text-gray-400 mt-1">La compañía suele ajustar la prima según el coche.</p>
          </div>
          <div className="md:col-span-2">
            <Etiqueta icono={MessageSquare}>Observaciones</Etiqueta>
            <input className={CAMPO} value={observaciones} onChange={e => setObservaciones(e.target.value)} />
          </div>
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto="Asignar" />
      </form>
    </Modal>
  );
}

function QuitarModal({ poliza, motivoInicial = 'otro', onClose, onDone }: {
  poliza: Poliza; motivoInicial?: MotivoBaja; onClose: () => void; onDone: (m: string) => void;
}) {
  const [hasta, setHasta] = useState(hoyISO());
  const [motivo, setMotivo] = useState<MotivoBaja>(motivoInicial);
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coche = poliza.vehiculo_actual!;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await segurosApi.desasignar(poliza.id, { hasta, motivo, observaciones });
      onDone(`Póliza retirada del coche ${coche.matricula}. Queda libre para otro coche.`);
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal titulo="Quitar del coche" subtitulo={`${poliza.numero_poliza} · ${coche.matricula} ${coche.marca_modelo}`} icono={<Unlink size={20} />} onClose={onClose} ancho="max-w-lg">
      <form onSubmit={enviar} className="sin-flechas">
        <ErrorCaja error={error} />
        <p className="text-xs text-gray-500 mb-4">La póliza sigue activa con su fecha fin y podrá asignarse a otro coche. La asignación queda cerrada en el historial.</p>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <Etiqueta icono={CalendarX}>Fecha hasta *</Etiqueta>
            <input type="date" className={CAMPO} min={coche.desde} value={hasta} onChange={e => setHasta(e.target.value)} required />
          </div>
          <div>
            <Etiqueta icono={Ban}>Motivo *</Etiqueta>
            <select className={CAMPO} value={motivo} onChange={e => setMotivo(e.target.value as MotivoBaja)}>
              {(['puesta_en_venta', 'cambio_de_coche', 'otro'] as MotivoBaja[]).map(m => <option key={m} value={m}>{MOTIVOS_BAJA[m]}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={MessageSquare}>Observaciones</Etiqueta>
            <input className={CAMPO} value={observaciones} onChange={e => setObservaciones(e.target.value)} />
          </div>
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto="Quitar" />
      </form>
    </Modal>
  );
}

function CancelarModal({ poliza, onClose, onDone }: { poliza: Poliza; onClose: () => void; onDone: (m: string) => void }) {
  const [fecha, setFecha] = useState(hoyISO());
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await segurosApi.cancelar(poliza.id, { fecha, motivo });
      onDone('Póliza cancelada.');
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  const anticipada = diasEntre(fecha, poliza.fecha_fin) > 0;

  return (
    <Modal titulo="Cancelar póliza" subtitulo={`${poliza.numero_poliza} · ${poliza.compania}`} icono={<Ban size={20} />} onClose={onClose} ancho="max-w-lg">
      <form onSubmit={enviar} className="sin-flechas">
        <ErrorCaja error={error} />
        <div className="p-3 mb-4 bg-amber-50 text-amber-800 text-xs rounded-xl border border-amber-200 flex gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>
            La póliza pasará a <b>Cancelada</b> y no podrá asignarse ni renovarse.
            {poliza.vehiculo_actual && <> Se quitará del coche <b>{poliza.vehiculo_actual.matricula}</b> con esta fecha.</>}
            {anticipada && <> Es una cancelación anticipada: faltan {diasEntre(fecha, poliza.fecha_fin)} días para su fecha fin.</>}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <Etiqueta icono={CalendarX}>Fecha de cancelación *</Etiqueta>
            <input type="date" className={CAMPO} min={poliza.vehiculo_actual?.desde || poliza.fecha_inicio} value={fecha} onChange={e => setFecha(e.target.value)} required />
          </div>
          <div>
            <Etiqueta icono={Ban}>Motivo</Etiqueta>
            <input className={CAMPO} placeholder="Ej.: no renovamos con esta compañía" value={motivo} onChange={e => setMotivo(e.target.value)} />
          </div>
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto="Cancelar póliza" />
      </form>
    </Modal>
  );
}

function EliminarModal({ poliza, onClose, onDone }: { poliza: Poliza; onClose: () => void; onDone: (m: string) => void }) {
  const [confirmacion, setConfirmacion] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmado = confirmacion.trim() === poliza.numero_poliza;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmado) return;
    setGuardando(true);
    setError(null);
    try {
      const r = await segurosApi.eliminar(poliza.id);
      onDone(`Póliza ${poliza.numero_poliza} eliminada${r.asignaciones ? ` junto con ${r.asignaciones} registro${r.asignaciones === 1 ? '' : 's'} de su historial` : ''}.`);
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal titulo="Eliminar póliza" subtitulo={`${poliza.numero_poliza} · ${poliza.compania}`} icono={<Trash2 size={20} />} onClose={onClose} ancho="max-w-lg">
      <form onSubmit={enviar} className="sin-flechas">
        <ErrorCaja error={error} />
        <div className="p-3 mb-4 bg-red-50 text-red-800 text-xs rounded-xl border border-red-200 flex gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>
            Se borrará la póliza y <b>todo su historial de coches</b>. No se puede deshacer.
            {poliza.vehiculo_actual && <> El coche <b>{poliza.vehiculo_actual.matricula}</b> quedará sin póliza.</>}
            {poliza.renovacion_de && <> Es la renovación de otra póliza: la anterior volverá a quedar pendiente de renovar o cancelar.</>}
            {' '}Si solo se ha dejado de usar, mejor <b>Cancelarla</b> para conservar el historial.
          </span>
        </div>
        <Etiqueta icono={KeyRound}>Para confirmar, escribe el nº de póliza ({poliza.numero_poliza})</Etiqueta>
        <input className={CAMPO} value={confirmacion} onChange={e => setConfirmacion(e.target.value)} autoFocus />
        <div className="flex justify-end gap-3 pt-4">
          <button type="button" onClick={onClose} className="btn-secondary">Volver</button>
          <button type="submit" disabled={!confirmado || guardando} className="btn-primary bg-red-600 hover:bg-red-700 disabled:opacity-50 flex items-center gap-2">
            {guardando && <Loader2 className="animate-spin" size={16} />}
            Eliminar definitivamente
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- ficha de una póliza ----------

function DetalleModal({ polizaId, version, canManage, hoy, onClose, onAccion, onAbrir }: {
  polizaId: string; version: number; canManage: boolean; hoy: string;
  onClose: () => void; onAccion: (tipo: TipoAccion, poliza: Poliza) => void; onAbrir: (id: string) => void;
}) {
  const [detalle, setDetalle] = useState<DetallePoliza | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDetalle(null);
    segurosApi.detallePoliza(polizaId).then(setDetalle).catch(ex => setError(ex.message));
  }, [polizaId, version]);

  const p = detalle?.poliza;
  const activa = p?.estado === 'activa';

  return (
    <Modal titulo={p ? `Póliza ${p.numero_poliza}` : 'Póliza'} subtitulo={p?.compania} icono={<ShieldCheck size={20} />} onClose={onClose} ancho="max-w-4xl">
      <ErrorCaja error={error} />
      {!detalle && !error && <div className="py-12 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={24} /></div>}
      {p && detalle && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <BadgeEstado poliza={p} hoy={hoy} />
            {canManage && activa && (
              <div className="flex flex-wrap gap-2 ml-auto">
                <button onClick={() => onAccion('editar', p)} className="btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1"><Pencil size={14} /> Editar</button>
                {p.vehiculo_actual
                  ? <button onClick={() => onAccion('quitar', p)} className="btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1"><Unlink size={14} /> Quitar del coche</button>
                  : <button onClick={() => onAccion('asignar', p)} className="btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1"><Link2 size={14} /> Asignar a coche</button>}
                <button onClick={() => onAccion('renovar', p)} className="btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1"><RotateCcw size={14} /> Renovar</button>
                <button onClick={() => onAccion('cancelar', p)} className="btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1 text-red-600"><Ban size={14} /> Cancelar</button>
              </div>
            )}
            {canManage && (
              <button onClick={() => onAccion('eliminar', p)} className={`btn-secondary !py-1.5 !px-3 text-xs flex items-center gap-1 text-red-700 ${activa ? '' : 'ml-auto'}`} title="Borrar la póliza y su historial">
                <Trash2 size={14} /> Eliminar
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {[
              ['Sociedad', p.sociedad ? p.sociedad.toLocaleUpperCase('es-ES') : '—'], ['Compañía', p.compania], ['Nº póliza', p.numero_poliza],
              ['Prima actual', fmtEur(p.prima)], ['Franquicia', fmtEur(p.franquicia)], ['Fecha inicio', fmtFecha(p.fecha_inicio)],
              ['Fecha fin', fmtFecha(p.fecha_fin)],
            ].map(([k, v]) => (
              <div key={k} className="p-3 bg-white rounded-xl border border-gray-100">
                <div className="text-[10px] font-bold uppercase text-gray-400">{k}</div>
                <div className="text-sm font-bold text-gray-900 mt-0.5">{v}</div>
              </div>
            ))}
          </div>
          {p.estado === 'cancelada' && (
            <p className="text-xs text-gray-500">Cancelada el {fmtFecha(p.cancelada_fecha)}{p.cancelada_motivo ? ` · ${p.cancelada_motivo}` : ''}.</p>
          )}
          {p.observaciones && <p className="text-xs text-gray-500">{p.observaciones}</p>}

          <div>
            <h3 className="text-xs font-black uppercase text-gray-500 mb-2 flex items-center gap-1"><Car size={14} /> Coche asegurado ahora</h3>
            {p.vehiculo_actual ? (
              <div className="p-3 bg-teal-50 rounded-xl border border-teal-100 text-sm">
                <b className="font-mono">{p.vehiculo_actual.matricula}</b> · {p.vehiculo_actual.marca_modelo} · desde {fmtFecha(p.vehiculo_actual.desde)} · prima {fmtEur(p.vehiculo_actual.prima)}
              </div>
            ) : (
              <p className="text-sm text-gray-400">{activa ? 'Sin asignar: la póliza está libre para otro coche.' : 'Ninguno.'}</p>
            )}
          </div>

          <div>
            <h3 className="text-xs font-black uppercase text-gray-500 mb-2 flex items-center gap-1"><History size={14} /> Historial de coches asignados</h3>
            {detalle.asignaciones.length === 0 ? (
              <p className="text-sm text-gray-400">Todavía no se ha asignado a ningún coche.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
                    <tr><th className="p-2 text-left">Coche</th><th className="p-2 text-left">Desde</th><th className="p-2 text-left">Hasta</th><th className="p-2 text-right">Días</th><th className="p-2 text-right">Prima</th><th className="p-2 text-left">Motivo de baja</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {detalle.asignaciones.map(a => (
                      <tr key={a.id}>
                        <td className="p-2"><b className="font-mono">{a.matricula}</b> <span className="text-gray-500">{a.marca_modelo}</span></td>
                        <td className="p-2">{fmtFecha(a.desde)}</td>
                        <td className="p-2">{a.hasta ? fmtFecha(a.hasta) : <span className="text-teal-700 font-bold">Vigente</span>}</td>
                        <td className="p-2 text-right">{diasEntre(a.desde, a.hasta || hoy)}</td>
                        <td className="p-2 text-right">{fmtEur(a.prima)}</td>
                        <td className="p-2 text-gray-500">{a.motivo_baja ? MOTIVOS_BAJA[a.motivo_baja] : '—'}{a.observaciones ? ` · ${a.observaciones}` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {detalle.cadena.length > 1 && (
            <div>
              <h3 className="text-xs font-black uppercase text-gray-500 mb-2 flex items-center gap-1"><RotateCcw size={14} /> Renovaciones</h3>
              <div className="flex flex-wrap items-center gap-2">
                {detalle.cadena.map((c, i) => (
                  <React.Fragment key={c.id}>
                    {i > 0 && <span className="text-gray-300">→</span>}
                    <button
                      onClick={() => c.id !== p.id && onAbrir(c.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs text-left ${c.id === p.id ? 'bg-teal-600 text-white border-teal-600' : 'bg-white border-gray-200 hover:border-teal-300'}`}
                    >
                      <b>{c.numero_poliza}</b> · {c.compania}<br />{fmtFecha(c.fecha_inicio)} – {fmtFecha(c.fecha_fin)} · {fmtEur(c.prima)}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ---------- módulo principal ----------

type TipoAccion = 'nueva' | 'editar' | 'renovar' | 'asignar' | 'quitar' | 'cancelar' | 'eliminar';
type Vista = 'polizas' | 'companias' | 'coches';

export default function InsuranceModule({ canManage }: { canManage: boolean }) {
  const [polizas, setPolizas] = useState<Poliza[] | null>(null);
  const [asignaciones, setAsignaciones] = useState<AsignacionPoliza[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>('polizas');
  const [busqueda, setBusqueda] = useState('');
  const [filtroCompania, setFiltroCompania] = useState('');
  const [filtroSociedad, setFiltroSociedad] = useState('');
  const [sociedadesCatalogo, setSociedadesCatalogo] = useState<string[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<'' | EstadoPoliza | 'sin_asignar' | 'asignadas'>('');
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [accion, setAccion] = useState<{ tipo: TipoAccion; poliza?: Poliza } | null>(null);
  const hoy = hoyISO();

  const recargar = async () => {
    setError(null);
    try {
      const [ps, as] = await Promise.all([segurosApi.listarPolizas(), segurosApi.listarAsignaciones()]);
      setPolizas(ps);
      setAsignaciones(as);
    } catch (ex: any) {
      setError(ex.message);
      setPolizas(prev => prev || []);
    }
  };

  useEffect(() => { recargar(); }, []);
  useEffect(() => {
    fetchCatalog('sociedades', DEFAULT_SOCIEDADES).then(l => setSociedadesCatalogo(l.map(s => s.name.toLocaleUpperCase('es-ES')))).catch(console.error);
  }, []);

  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
    setVersion(v => v + 1);
    recargar();
    setTimeout(() => setAviso(null), 5000);
  };

  const companias = useMemo(() => Array.from(new Set((polizas || []).map(p => (p.compania || '').toLocaleUpperCase('es-ES')))).sort(), [polizas]);
  // Sociedades del catálogo más las que ya tengan pólizas (por si alguna se quitó del catálogo)
  const sociedades = useMemo(() => Array.from(new Set([...sociedadesCatalogo, ...(polizas || []).map(p => p.sociedad).filter((s): s is string => !!s).map(s => s.toLocaleUpperCase('es-ES'))])).sort(), [sociedadesCatalogo, polizas]);

  // Sociedad, compañía y búsqueda afectan a las tarjetas y al listado; el estado solo al listado,
  // porque las propias tarjetas son atajos a cada estado
  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (polizas || [])
      .filter(p => !filtroSociedad || (filtroSociedad === '__sin__' ? !p.sociedad : (p.sociedad || '').toLocaleUpperCase('es-ES') === filtroSociedad))
      .filter(p => !filtroCompania || (p.compania || '').toLocaleUpperCase('es-ES') === filtroCompania)
      .filter(p => {
        if (!filtroEstado) return true;
        // Pólizas vigentes (activas o por vencer) con o sin coche
        const vigente = ['activa', 'por_vencer'].includes(estadoPoliza(p, hoy));
        if (filtroEstado === 'sin_asignar') return vigente && !p.vehiculo_actual;
        if (filtroEstado === 'asignadas') return vigente && !!p.vehiculo_actual;
        return estadoPoliza(p, hoy) === filtroEstado;
      })
      .filter(p => !q || `${p.numero_poliza} ${p.compania} ${p.sociedad || ''} ${p.vehiculo_actual?.matricula || ''} ${p.vehiculo_actual?.marca_modelo || ''}`.toLowerCase().includes(q));
  }, [polizas, busqueda, filtroSociedad, filtroCompania, filtroEstado, hoy]);

  const kpis = useMemo(() => {
    const ps = filtradas;
    const vivas = ps.filter(p => ['activa', 'por_vencer'].includes(estadoPoliza(p, hoy)));
    return {
      activas: vivas.length,
      asignadas: vivas.filter(p => p.vehiculo_actual).length,
      libres: vivas.filter(p => !p.vehiculo_actual).length,
      porVencer: ps.filter(p => estadoPoliza(p, hoy) === 'por_vencer').length,
      vencidas: ps.filter(p => estadoPoliza(p, hoy) === 'vencida').length,
      prima: vivas.reduce((s, p) => s + (p.prima || 0), 0),
    };
  }, [filtradas, hoy]);

  // El listado es la misma lista que alimenta las tarjetas (con los tres filtros), ordenada
  const listado = useMemo(() => {
    return [...filtradas].sort((a, b) => {
      const orden = (p: Poliza) => ({ vencida: 0, por_vencer: 1, activa: 2, renovada: 3, cancelada: 4 } as any)[estadoPoliza(p, hoy)];
      return orden(a) - orden(b) || a.fecha_fin.localeCompare(b.fecha_fin);
    });
  }, [filtradas, hoy]);

  const porCompania = useMemo(() => companias.map(c => {
    const ps = (polizas || []).filter(p => (p.compania || '').toLocaleUpperCase('es-ES') === c);
    const vivas = ps.filter(p => ['activa', 'por_vencer'].includes(estadoPoliza(p, hoy)));
    return {
      compania: c,
      total: ps.length,
      activas: vivas.length,
      asignadas: vivas.filter(p => p.vehiculo_actual).length,
      porVencer: ps.filter(p => estadoPoliza(p, hoy) === 'por_vencer').length,
      canceladas: ps.filter(p => p.estado === 'cancelada').length,
      prima: vivas.reduce((s, p) => s + (p.prima || 0), 0),
    };
  }), [companias, polizas, hoy]);

  const porCoche = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const grupos = new Map<string, AsignacionPoliza[]>();
    asignaciones.forEach(a => grupos.set(a.vehiculo_id, [...(grupos.get(a.vehiculo_id) || []), a]));
    return Array.from(grupos.entries())
      .map(([id, lista]) => ({ id, lista: lista.sort((x, y) => y.desde.localeCompare(x.desde)) }))
      .filter(g => !q || `${g.lista[0].matricula} ${g.lista[0].marca_modelo}`.toLowerCase().includes(q))
      .sort((x, y) => x.lista[0].matricula.localeCompare(y.lista[0].matricula));
  }, [asignaciones, busqueda]);

  const abrirAccion = (tipo: TipoAccion, poliza?: Poliza) => setAccion({ tipo, poliza });

  // Excel con las pólizas que se ven en el listado y sus mismas columnas, sin las versiones
  // anteriores ya renovadas (salvo que se esté filtrando por "Renovada")
  const paraExportar = useMemo(() => polizasParaExportar(listado, filtroEstado, hoy), [listado, filtroEstado, hoy]);
  const exportar = () => {
    const columnas: ColumnaExcel<Poliza>[] = [
      { titulo: 'Sociedad', valor: p => p.sociedad || '' },
      { titulo: 'Compañía', valor: p => p.compania },
      { titulo: 'Nº póliza', valor: p => p.numero_poliza },
      { titulo: 'Matrícula', valor: p => p.vehiculo_actual?.matricula || '' },
      { titulo: 'Coche asignado', valor: p => p.vehiculo_actual?.marca_modelo || '' },
      { titulo: 'Prima (€)', valor: p => p.prima, formato: 'euros' },
      { titulo: 'Franquicia (€)', valor: p => p.franquicia, formato: 'euros' },
      { titulo: 'Inicio', valor: p => p.fecha_inicio, formato: 'fecha' },
      { titulo: 'Fin', valor: p => p.fecha_fin, formato: 'fecha' },
      { titulo: 'Estado', valor: p => ETIQUETAS_ESTADO[estadoPoliza(p, hoy)] },
    ];
    exportarExcel('polizas_seguros', 'Seguros', columnas, paraExportar);
  };

  // arriba: para importes largos (prima), icono y título arriba y la cifra debajo, con el mismo
  // tamaño que en las demás tarjetas pero usando todo el ancho
  const Kpi = ({ titulo, valor, icono, color, onClick, arriba }: { titulo: string; valor: React.ReactNode; icono: React.ReactNode; color: string; onClick?: () => void; arriba?: boolean }) => arriba ? (
    <button onClick={onClick} className={`card flex flex-col justify-center gap-1 border-none shadow-sm text-left min-w-0 ${onClick ? 'hover:scale-[1.01] transition-all' : 'cursor-default'}`}>
      <div className="flex items-center gap-2">
        <div className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center ${color}`}>{icono}</div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{titulo}</div>
      </div>
      <div className="text-xl font-black text-gray-900 whitespace-nowrap">{valor}</div>
    </button>
  ) : (
    <button onClick={onClick} className={`card flex items-center gap-3 border-none shadow-sm text-left ${onClick ? 'hover:scale-[1.01] transition-all' : 'cursor-default'}`}>
      <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${color}`}>{icono}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{titulo}</div>
        <div className="text-xl font-black text-gray-900">{valor}</div>
      </div>
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h2 className="section-title mb-0 flex items-center gap-1.5">Seguros <BotonAyuda pantalla="polizas" /></h2>
            <button onClick={exportar} disabled={!paraExportar.length} className="btn-excel" title="Exportar a Excel las pólizas del listado">
              <Download size={14} /> Exportar
            </button>
          </div>
          <p className="text-[11px] text-gray-500 font-medium mt-1">Pólizas contratadas, coches que cubren y su historial.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={recargar} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5" title="Recargar"><RefreshCw size={14} /></button>
          {canManage && (
            <button onClick={() => abrirAccion('nueva')} className="btn-primary py-1.5 text-xs bg-teal-600 hover:bg-teal-700 flex items-center gap-1.5">
              <Plus size={14} /> Nueva póliza
            </button>
          )}
        </div>
      </div>

      {aviso && <div className="p-3 bg-emerald-50 text-emerald-800 text-sm rounded-xl font-bold border border-emerald-200">{aviso}</div>}
      <ErrorCaja error={error} />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi titulo="Activas" valor={kpis.activas} icono={<ShieldCheck size={18} />} color="bg-emerald-50 text-emerald-600" onClick={() => { setVista('polizas'); setFiltroEstado(''); }} />
        <Kpi titulo="Asignadas" valor={kpis.asignadas} icono={<Car size={18} />} color="bg-teal-50 text-teal-600" onClick={() => { setVista('polizas'); setFiltroEstado('asignadas'); }} />
        <Kpi titulo="Sin asignar" valor={kpis.libres} icono={<Unlink size={18} />} color="bg-sky-50 text-sky-600" onClick={() => { setVista('polizas'); setFiltroEstado('sin_asignar'); }} />
        <Kpi titulo={`Vencen en ${DIAS_AVISO_VENCIMIENTO} días`} valor={kpis.porVencer} icono={<CalendarClock size={18} />} color="bg-amber-50 text-amber-600" onClick={() => { setVista('polizas'); setFiltroEstado('por_vencer'); }} />
        <Kpi titulo="Vencidas sin decidir" valor={kpis.vencidas} icono={<AlertTriangle size={18} />} color="bg-red-50 text-red-600" onClick={() => { setVista('polizas'); setFiltroEstado('vencida'); }} />
        <Kpi titulo="Prima activa" valor={fmtEur(kpis.prima)} icono={<Euro size={15} />} color="bg-gray-100 text-gray-600" arriba />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex bg-gray-100 p-1 rounded-xl">
          {([['polizas', 'Pólizas', ShieldCheck], ['companias', 'Por compañía', Building2], ['coches', 'Por coche', Car]] as const).map(([v, t, Icono]) => (
            <button key={v} onClick={() => setVista(v)} className={`px-3 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1 ${vista === v ? 'bg-white text-teal-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              <Icono size={14} /> {t}
            </button>
          ))}
        </div>
        {vista !== 'companias' && (
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="input-field bg-white pl-9" placeholder={vista === 'coches' ? 'Buscar matrícula o modelo…' : 'Buscar nº de póliza, compañía o matrícula…'} value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          </div>
        )}
        {vista === 'polizas' && (
          <>
            <select className="input-field bg-white w-auto" value={filtroSociedad} onChange={e => setFiltroSociedad(e.target.value)}>
              <option value="">Todas las sociedades</option>
              {sociedades.map(s => <option key={s} value={s}>{s}</option>)}
              <option value="__sin__">Sin sociedad</option>
            </select>
            <select className="input-field bg-white w-auto" value={filtroCompania} onChange={e => setFiltroCompania(e.target.value)}>
              <option value="">Todas las compañías</option>
              {companias.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="input-field bg-white w-auto" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value as any)}>
              <option value="">Todos los estados</option>
              <option value="asignadas">Activas asignadas</option>
              <option value="sin_asignar">Activas sin asignar</option>
              {(Object.keys(ETIQUETAS_ESTADO) as EstadoPoliza[]).map(e => <option key={e} value={e}>{ETIQUETAS_ESTADO[e]}</option>)}
            </select>
          </>
        )}
      </div>

      {polizas === null ? (
        <div className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : vista === 'polizas' ? (
        <div className="overflow-x-auto bg-white rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
              <tr>
                <th className="p-3 text-left">Sociedad</th><th className="p-3 text-left">Compañía</th><th className="p-3 text-left">Nº póliza</th><th className="p-3 text-left">Coche asignado</th>
                <th className="p-3 text-right">Prima</th><th className="p-3 text-right">Franquicia</th><th className="p-3 text-left">Inicio</th>
                <th className="p-3 text-left">Fin</th><th className="p-3 text-left">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {listado.length === 0 && (
                <tr><td colSpan={9} className="p-8 text-center text-gray-400">{(polizas || []).length === 0 ? 'Todavía no hay pólizas. Da de alta la primera con "Nueva póliza".' : 'No hay pólizas con estos filtros.'}</td></tr>
              )}
              {listado.map(p => (
                <tr key={p.id} onClick={() => setDetalleId(p.id)} className="hover:bg-teal-50/40 cursor-pointer">
                  <td className="p-3 text-gray-700">{p.sociedad ? p.sociedad.toLocaleUpperCase('es-ES') : <span className="text-gray-400">—</span>}</td>
                  <td className="p-3 font-bold text-gray-900">{p.compania}</td>
                  <td className="p-3 font-mono">{p.numero_poliza}</td>
                  <td className="p-3">{p.vehiculo_actual ? <><b className="font-mono">{p.vehiculo_actual.matricula}</b> <span className="text-gray-500">{p.vehiculo_actual.marca_modelo}</span></> : <span className="text-gray-400">{p.estado === 'activa' ? 'Sin asignar' : '—'}</span>}</td>
                  <td className="p-3 text-right">{fmtEur(p.prima)}</td>
                  <td className="p-3 text-right">{fmtEur(p.franquicia)}</td>
                  <td className="p-3">{fmtFecha(p.fecha_inicio)}</td>
                  <td className="p-3">{fmtFecha(p.fecha_fin)}</td>
                  <td className="p-3"><BadgeEstado poliza={p} hoy={hoy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : vista === 'companias' ? (
        <div className="overflow-x-auto bg-white rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
              <tr>
                <th className="p-3 text-left">Compañía</th><th className="p-3 text-right">Pólizas (histórico)</th><th className="p-3 text-right">Activas</th>
                <th className="p-3 text-right">Asignadas</th><th className="p-3 text-right">Vencen en {DIAS_AVISO_VENCIMIENTO} d</th><th className="p-3 text-right">Canceladas</th><th className="p-3 text-right">Prima anual activa</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {porCompania.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-gray-400">Todavía no hay pólizas.</td></tr>}
              {porCompania.map(c => (
                <tr key={c.compania} onClick={() => { setFiltroCompania(c.compania); setFiltroEstado(''); setVista('polizas'); }} className="hover:bg-teal-50/40 cursor-pointer">
                  <td className="p-3 font-bold text-gray-900">{c.compania}</td>
                  <td className="p-3 text-right">{c.total}</td>
                  <td className="p-3 text-right">{c.activas}</td>
                  <td className="p-3 text-right">{c.asignadas}</td>
                  <td className="p-3 text-right">{c.porVencer}</td>
                  <td className="p-3 text-right">{c.canceladas}</td>
                  <td className="p-3 text-right font-bold">{fmtEur(c.prima)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3">
          {porCoche.length === 0 && <div className="p-8 text-center text-gray-400 bg-white rounded-2xl border border-gray-100">Ningún coche ha tenido póliza todavía.</div>}
          {porCoche.map(g => (
            <div key={g.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-center gap-2 mb-2">
                <Car size={16} className="text-teal-600" />
                <b className="font-mono">{g.lista[0].matricula}</b>
                <span className="text-sm text-gray-500">{g.lista[0].marca_modelo}</span>
                {g.lista.some(a => !a.hasta) && <span className="ml-auto text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-100 rounded-full px-2 py-0.5">Asegurado</span>}
              </div>
              <div className="divide-y text-sm">
                {g.lista.map(a => (
                  <div key={a.id} onClick={() => setDetalleId(a.poliza_id)} className="py-2 flex flex-wrap gap-x-4 gap-y-1 cursor-pointer hover:bg-teal-50/40 rounded-lg px-2">
                    <span className="font-bold">{a.compania}</span>
                    <span className="font-mono">{a.numero_poliza}</span>
                    <span>{fmtFecha(a.desde)} – {a.hasta ? fmtFecha(a.hasta) : 'vigente'}</span>
                    <span>{fmtEur(a.prima)}</span>
                    <span className="text-gray-500">{a.motivo_baja ? MOTIVOS_BAJA[a.motivo_baja] : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {detalleId && !accion && (
        <DetalleModal
          polizaId={detalleId}
          version={version}
          canManage={canManage}
          hoy={hoy}
          onClose={() => setDetalleId(null)}
          onAccion={abrirAccion}
          onAbrir={id => setDetalleId(id)}
        />
      )}

      {accion && (accion.tipo === 'nueva' || accion.tipo === 'editar' || accion.tipo === 'renovar') && (
        <PolizaFormModal modo={accion.tipo} poliza={accion.poliza} sociedades={sociedades} onClose={() => setAccion(null)} onDone={terminar} />
      )}
      {accion?.tipo === 'asignar' && accion.poliza && <AsignarModal poliza={accion.poliza} onClose={() => setAccion(null)} onDone={terminar} />}
      {accion?.tipo === 'quitar' && accion.poliza && <QuitarModal poliza={accion.poliza} onClose={() => setAccion(null)} onDone={terminar} />}
      {accion?.tipo === 'cancelar' && accion.poliza && <CancelarModal poliza={accion.poliza} onClose={() => setAccion(null)} onDone={terminar} />}
      {accion?.tipo === 'eliminar' && accion.poliza && <EliminarModal poliza={accion.poliza} onClose={() => setAccion(null)} onDone={m => { setDetalleId(null); terminar(m); }} />}
    </div>
  );
}
