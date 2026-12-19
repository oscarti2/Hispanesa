import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Landmark, Plus, X, Loader2, RefreshCw, Search, Car, Ban, Pencil, AlertTriangle, CalendarClock, Euro, Trash2, ArrowRightLeft, History,
  FileText, Receipt, CalendarDays, CalendarX, MessageSquare, Download,
} from 'lucide-react';
import {
  PolizaFinanciacion, FinanciacionInput, EstadoFinanciacion,
  estadoFinanciacion, diasEnPoliza, diasEntre, hoyISO, validarFinanciacion,
  ETIQUETAS_ESTADO_FINANCIACION, DIAS_AVISO_FIN_FINANCIACION,
} from '../lib/financiacion';
import { financiacionApi, CocheFinanciable } from '../services/financiacionApi';
import SelectCatalogo from './SelectCatalogo';
import { formatoMiles } from '../lib/formato';
import { exportarExcel, ColumnaExcel } from '../lib/exportarExcel';
import { BotonAyuda } from './ayuda/Ayuda';

// ---------- utilidades de formato ----------

const fmtEur = (n: number | null | undefined) =>
  typeof n === 'number' && isFinite(n) ? `${formatoMiles(n, 2)} €` : '—';

const fmtFecha = (f?: string | null) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '—');

const COLOR_ESTADO: Record<EstadoFinanciacion, string> = {
  activa: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  por_vencer: 'bg-amber-50 text-amber-700 border-amber-200',
  vencida: 'bg-red-50 text-red-700 border-red-200',
  traspasada: 'bg-sky-50 text-sky-700 border-sky-200',
  cancelada: 'bg-gray-100 text-gray-500 border-gray-200',
};

function BadgeEstado({ poliza, hoy }: { poliza: PolizaFinanciacion; hoy: string }) {
  const estado = estadoFinanciacion(poliza, hoy);
  const dias = diasEntre(hoy, poliza.fecha_fin);
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${COLOR_ESTADO[estado]}`}>
      {ETIQUETAS_ESTADO_FINANCIACION[estado]}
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
        <div className="p-6 border-b flex justify-between items-center bg-indigo-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100">{icono}</div>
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
const Etiqueta = ({ children, htmlFor, icono: Icono }: { children: React.ReactNode; htmlFor?: string; icono?: React.ComponentType<{ size?: number; className?: string }> }) => (
  <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[10px] font-bold text-gray-400 uppercase mb-1">
    {Icono && <Icono size={12} className="text-indigo-500" />}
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
      <button type="submit" disabled={guardando} className="btn-primary bg-indigo-600 hover:bg-indigo-700 flex items-center gap-2">
        {guardando && <Loader2 className="animate-spin" size={16} />}
        {texto}
      </button>
    </div>
  );
}

// ---------- formulario de póliza (alta, edición y traspaso) ----------

type ModoPoliza = 'nueva' | 'editar' | 'traspasar';

function PolizaFormModal({ modo, poliza, coches, onClose, onDone }: {
  modo: ModoPoliza; poliza?: PolizaFinanciacion; coches: CocheFinanciable[] | null; onClose: () => void; onDone: (mensaje: string) => void;
}) {
  const hoy = hoyISO();
  const [datos, setDatos] = useState<FinanciacionInput>(() => {
    if (modo === 'editar' && poliza) {
      const { vehiculo_id, nombre_poliza, contrato, factura, financiado, fecha_inicio, fecha_fin, observaciones } = poliza;
      return { vehiculo_id, nombre_poliza, contrato, factura, financiado, fecha_inicio, fecha_fin, observaciones: observaciones || '' };
    }
    // En un traspaso la nueva póliza es del mismo coche y empieza el día del cierre
    return { vehiculo_id: poliza?.vehiculo_id || '', nombre_poliza: '', contrato: '', factura: '', financiado: poliza?.financiado ?? NaN, fecha_inicio: hoy, fecha_fin: '', observaciones: '' };
  });
  const [cierre, setCierre] = useState(hoy);
  const [busqueda, setBusqueda] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (c: Partial<FinanciacionInput>) => setDatos(prev => ({ ...prev, ...c }));

  const cocheElegido = poliza && modo !== 'nueva'
    ? { matricula: poliza.matricula, modelo: poliza.modelo, bastidor: poliza.bastidor }
    : coches?.find(c => c.vehiculo_id === datos.vehiculo_id);

  const opcionesCoche = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (coches || []).filter(c => !q || `${c.matricula} ${c.bastidor} ${c.modelo}`.toLowerCase().includes(q)).slice(0, 200);
  }, [coches, busqueda]);

  const titulo = modo === 'nueva' ? 'Nueva póliza de financiación' : modo === 'editar' ? `Editar póliza nº ${poliza?.numero}` : `Traspasar póliza nº ${poliza?.numero}`;
  const subtitulo = modo === 'traspasar' && poliza ? `Se cierra ${poliza.nombre_poliza} y el coche pasa a una nueva póliza` : 'Financiación de la compra del coche';

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validarFinanciacion(datos);
    if (err) return setError(err);
    if (modo === 'traspasar' && poliza && diasEntre(cierre, datos.fecha_inicio) < 0) return setError('La nueva póliza no puede empezar antes del cierre de la anterior.');
    setGuardando(true);
    setError(null);
    try {
      if (modo === 'nueva') {
        const creada = await financiacionApi.crear(datos);
        onDone(`Póliza nº ${creada.numero} dada de alta.`);
      } else if (modo === 'editar' && poliza) {
        await financiacionApi.editar(poliza.id, datos);
        onDone(`Póliza nº ${poliza.numero} actualizada.`);
      } else if (modo === 'traspasar' && poliza) {
        const nueva = await financiacionApi.traspasar(poliza.id, { ...datos, cierre_fecha: cierre });
        onDone(`Póliza nº ${poliza.numero} traspasada a la nº ${nueva.numero}.`);
      }
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal titulo={titulo} subtitulo={subtitulo} icono={modo === 'traspasar' ? <ArrowRightLeft size={20} /> : <Landmark size={20} />} onClose={onClose}>
      <form onSubmit={enviar} className="space-y-3 sin-flechas">
        <ErrorCaja error={error} />

        {modo === 'traspasar' && poliza && (
          <div className="p-4 bg-sky-50 border border-sky-100 rounded-xl grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div className="text-xs text-sky-900">
              <p className="font-black uppercase">Póliza que se cierra</p>
              <p>Nº {poliza.numero} · {poliza.nombre_poliza} · {fmtEur(poliza.financiado)}</p>
            </div>
            <div>
              <Etiqueta htmlFor="cierre_fecha" icono={CalendarX}>Fecha de cierre *</Etiqueta>
              <input id="cierre_fecha" type="date" className={CAMPO} value={cierre}
                onChange={e => { setCierre(e.target.value); set({ fecha_inicio: e.target.value }); }} required />
            </div>
          </div>
        )}

        <div>
          <Etiqueta htmlFor="coche" icono={Car}>Coche *</Etiqueta>
          {modo === 'nueva' ? (
            <div className="space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input className={`${CAMPO} pl-9`} placeholder="Buscar matrícula, bastidor o modelo…" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
              </div>
              <select id="coche" className={CAMPO} value={datos.vehiculo_id} required
                onChange={e => {
                  set({ vehiculo_id: e.target.value });
                }}>
                <option value="">{coches === null ? 'Cargando coches…' : 'Selecciona el coche…'}</option>
                {opcionesCoche.map(c => (
                  <option key={c.vehiculo_id} value={c.vehiculo_id} disabled={!!c.poliza_activa}>
                    {c.matricula || 'S/M'} · {c.modelo}{c.poliza_activa ? ` (ya tiene la póliza nº ${c.poliza_activa.numero})` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {cocheElegido && (
            <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
              <div className="p-2 bg-white border rounded-lg"><span className="text-gray-400 font-bold uppercase text-[10px] block">Matrícula</span>{cocheElegido.matricula || '—'}</div>
              <div className="p-2 bg-white border rounded-lg"><span className="text-gray-400 font-bold uppercase text-[10px] block">Bastidor</span>{cocheElegido.bastidor || '—'}</div>
              <div className="p-2 bg-white border rounded-lg"><span className="text-gray-400 font-bold uppercase text-[10px] block">Modelo</span>{cocheElegido.modelo || '—'}</div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Etiqueta htmlFor="nombre_poliza" icono={Landmark}>Nombre de póliza *</Etiqueta>
            <SelectCatalogo catalogo="nombres_poliza_financiacion" className={CAMPO} value={datos.nombre_poliza}
              onChange={e => set({ nombre_poliza: e.target.value })} required />
          </div>
          <div>
            <Etiqueta htmlFor="contrato" icono={FileText}>Contrato *</Etiqueta>
            <input id="contrato" className={`${CAMPO} uppercase`} value={datos.contrato} onChange={e => set({ contrato: e.target.value })} required />
          </div>
          <div>
            <Etiqueta htmlFor="factura" icono={Receipt}>Factura</Etiqueta>
            <input id="factura" className={`${CAMPO} uppercase`} value={datos.factura} onChange={e => set({ factura: e.target.value })} />
          </div>
          <div>
            <Etiqueta htmlFor="financiado" icono={Euro}>Financiado (€) *</Etiqueta>
            <input id="financiado" type="number" step="0.01" min="0" className={`${CAMPO} font-bold`} value={isNaN(datos.financiado) ? '' : datos.financiado}
              onChange={e => set({ financiado: e.target.value === '' ? NaN : parseFloat(e.target.value) })} required />
          </div>
          <div>
            <Etiqueta htmlFor="fecha_inicio" icono={CalendarDays}>Inicio *</Etiqueta>
            <input id="fecha_inicio" type="date" className={CAMPO} value={datos.fecha_inicio} onChange={e => set({ fecha_inicio: e.target.value })} required />
          </div>
          <div>
            <Etiqueta htmlFor="fecha_fin" icono={CalendarClock}>Fin *</Etiqueta>
            <input id="fecha_fin" type="date" className={CAMPO} value={datos.fecha_fin} onChange={e => set({ fecha_fin: e.target.value })} required />
          </div>
        </div>
        <div>
          <Etiqueta htmlFor="observaciones" icono={MessageSquare}>Observaciones</Etiqueta>
          <textarea id="observaciones" className={CAMPO} rows={2} value={datos.observaciones || ''} onChange={e => set({ observaciones: e.target.value })} />
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto={modo === 'nueva' ? 'Dar de alta' : modo === 'editar' ? 'Guardar' : 'Traspasar'} />
      </form>
    </Modal>
  );
}

function CancelarModal({ poliza, onClose, onDone }: { poliza: PolizaFinanciacion; onClose: () => void; onDone: (m: string) => void }) {
  const [fecha, setFecha] = useState(hoyISO());
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await financiacionApi.cancelar(poliza.id, { fecha, motivo });
      onDone(`Póliza nº ${poliza.numero} cancelada.`);
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal titulo={`Cancelar póliza nº ${poliza.numero}`} subtitulo="Cancelación anticipada" icono={<Ban size={20} />} onClose={onClose} ancho="max-w-lg">
      <form onSubmit={enviar} className="space-y-4">
        <ErrorCaja error={error} />
        <p className="text-xs text-gray-600">{poliza.nombre_poliza} · {poliza.matricula} · {fmtEur(poliza.financiado)}</p>
        <div>
          <Etiqueta htmlFor="fecha_cancelacion" icono={CalendarX}>Fecha de cancelación *</Etiqueta>
          <input id="fecha_cancelacion" type="date" className={CAMPO} value={fecha} onChange={e => setFecha(e.target.value)} required />
        </div>
        <div>
          <Etiqueta htmlFor="motivo" icono={Ban}>Motivo</Etiqueta>
          <input id="motivo" className={CAMPO} placeholder="Cancelación anticipada" value={motivo} onChange={e => setMotivo(e.target.value)} />
        </div>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto="Cancelar póliza" />
      </form>
    </Modal>
  );
}

function DetalleModal({ poliza, todas, hoy, canManage, onClose, onAccion }: {
  poliza: PolizaFinanciacion; todas: PolizaFinanciacion[]; hoy: string; canManage: boolean;
  onClose: () => void; onAccion: (tipo: 'editar' | 'cancelar' | 'traspasar' | 'eliminar') => void;
}) {
  const delCoche = todas.filter(p => p.vehiculo_id === poliza.vehiculo_id).sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio));
  const activa = poliza.estado === 'activa';
  const Dato = ({ t, v }: { t: string; v: React.ReactNode }) => (
    <div><p className="text-[10px] text-gray-400 uppercase font-bold">{t}</p><p className="text-sm font-semibold text-gray-800 break-words">{v}</p></div>
  );
  return (
    <Modal titulo={`Póliza nº ${poliza.numero}`} subtitulo={`${poliza.nombre_poliza} · ${poliza.matricula}`} icono={<Landmark size={20} />} onClose={onClose} ancho="max-w-3xl">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <BadgeEstado poliza={poliza} hoy={hoy} />
          {poliza.cierre_fecha && <span className="text-xs text-gray-500">Cerrada el {fmtFecha(poliza.cierre_fecha)}{poliza.cierre_motivo ? ` · ${poliza.cierre_motivo}` : ''}</span>}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-white rounded-xl border">
          <Dato t="Nombre de póliza" v={poliza.nombre_poliza} />
          <Dato t="Contrato" v={poliza.contrato || '—'} />
          <Dato t="Factura" v={poliza.factura || '—'} />
          <Dato t="Financiado" v={fmtEur(poliza.financiado)} />
          <Dato t="Inicio" v={fmtFecha(poliza.fecha_inicio)} />
          <Dato t="Fin" v={fmtFecha(poliza.fecha_fin)} />
          <Dato t="Días en póliza" v={diasEnPoliza(poliza, hoy)} />
          <Dato t="Matrícula" v={poliza.matricula || '—'} />
          <div className="col-span-2"><Dato t="Modelo" v={poliza.modelo || '—'} /></div>
          <div className="col-span-2"><Dato t="Bastidor" v={poliza.bastidor || '—'} /></div>
          {poliza.observaciones && <div className="col-span-full"><Dato t="Observaciones" v={poliza.observaciones} /></div>}
        </div>

        {delCoche.length > 1 && (
          <div>
            <p className="text-xs font-black uppercase text-gray-500 mb-2 flex items-center gap-1"><History size={14} /> Pólizas de este coche</p>
            <div className="bg-white rounded-xl border divide-y text-xs">
              {delCoche.map(p => (
                <div key={p.id} className={`p-3 flex flex-wrap items-center justify-between gap-2 ${p.id === poliza.id ? 'bg-indigo-50/50' : ''}`}>
                  <span className="font-bold">Nº {p.numero} · {p.nombre_poliza}</span>
                  <span className="text-gray-500">{fmtFecha(p.fecha_inicio)} → {fmtFecha(p.cierre_fecha || p.fecha_fin)} · {fmtEur(p.financiado)}</span>
                  <BadgeEstado poliza={p} hoy={hoy} />
                </div>
              ))}
            </div>
          </div>
        )}

        {canManage && (
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t">
            <button onClick={() => onAccion('eliminar')} className="btn-secondary text-red-600 flex items-center gap-1"><Trash2 size={14} /> Eliminar</button>
            {activa && <button onClick={() => onAccion('editar')} className="btn-secondary flex items-center gap-1"><Pencil size={14} /> Editar</button>}
            {activa && <button onClick={() => onAccion('cancelar')} className="btn-secondary flex items-center gap-1"><Ban size={14} /> Cancelar</button>}
            {activa && <button onClick={() => onAccion('traspasar')} className="btn-primary bg-indigo-600 hover:bg-indigo-700 flex items-center gap-1"><ArrowRightLeft size={14} /> Traspaso</button>}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- pantalla ----------

type TipoAccion = 'nueva' | 'editar' | 'cancelar' | 'traspasar';

export default function FinanciacionModule({ canManage }: { canManage: boolean }) {
  const [polizas, setPolizas] = useState<PolizaFinanciacion[] | null>(null);
  const [coches, setCoches] = useState<CocheFinanciable[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [filtroNombre, setFiltroNombre] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'' | 'vigentes' | EstadoFinanciacion>('vigentes');
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [accion, setAccion] = useState<{ tipo: TipoAccion; poliza?: PolizaFinanciacion } | null>(null);
  const hoy = hoyISO();

  const recargar = async () => {
    setError(null);
    try {
      setPolizas(await financiacionApi.listarPolizas());
    } catch (ex: any) {
      setError(ex.message);
      setPolizas(prev => prev || []);
    }
  };
  const cargarCoches = () => {
    setCoches(null);
    financiacionApi.cochesFinanciables().then(setCoches).catch(ex => { setCoches([]); setError(ex.message); });
  };

  useEffect(() => { recargar(); }, []);

  const terminar = (mensaje: string) => {
    setAccion(null);
    setDetalleId(null);
    setAviso(mensaje);
    recargar();
    setTimeout(() => setAviso(null), 5000);
  };

  const abrir = (tipo: TipoAccion, poliza?: PolizaFinanciacion) => {
    if (tipo === 'nueva') cargarCoches();
    setAccion({ tipo, poliza });
  };

  const eliminar = async (p: PolizaFinanciacion) => {
    if (!window.confirm(`¿Eliminar la póliza nº ${p.numero}? Úsalo solo para corregir un alta errónea; no se puede deshacer.`)) return;
    try {
      await financiacionApi.eliminar(p.id);
      terminar(`Póliza nº ${p.numero} eliminada.`);
    } catch (ex: any) {
      setError(ex.message);
    }
  };

  const nombres = useMemo(() => Array.from(new Set((polizas || []).map(p => p.nombre_poliza).filter(Boolean))).sort(), [polizas]);

  // Nombre de póliza, estado y búsqueda afectan por igual a las tarjetas y al listado
  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (polizas || [])
      .filter(p => !filtroNombre || p.nombre_poliza === filtroNombre)
      .filter(p => {
        if (!filtroEstado) return true;
        if (filtroEstado === 'vigentes') return p.estado === 'activa';
        return estadoFinanciacion(p, hoy) === filtroEstado;
      })
      .filter(p => !q || `${p.numero} ${p.nombre_poliza} ${p.contrato} ${p.factura} ${p.matricula} ${p.bastidor} ${p.modelo}`.toLowerCase().includes(q));
  }, [polizas, busqueda, filtroNombre, filtroEstado, hoy]);

  const kpis = useMemo(() => {
    const ps = filtradas;
    const vivas = ps.filter(p => p.estado === 'activa');
    return {
      activas: vivas.length,
      financiado: vivas.reduce((s, p) => s + (p.financiado || 0), 0),
      porVencer: ps.filter(p => estadoFinanciacion(p, hoy) === 'por_vencer').length,
      vencidas: ps.filter(p => estadoFinanciacion(p, hoy) === 'vencida').length,
    };
  }, [filtradas, hoy]);

  // El listado es la misma lista que alimenta las tarjetas
  const listado = filtradas;

  // Excel con las pólizas que se ven en el listado y sus mismas columnas
  const exportar = () => {
    const columnas: ColumnaExcel<PolizaFinanciacion>[] = [
      { titulo: 'Nº', valor: p => p.numero, formato: 'entero' },
      { titulo: 'Nombre póliza', valor: p => p.nombre_poliza },
      { titulo: 'Contrato', valor: p => p.contrato },
      { titulo: 'Factura', valor: p => p.factura || '' },
      { titulo: 'Días', valor: p => diasEnPoliza(p, hoy), formato: 'entero' },
      { titulo: 'Financiado (€)', valor: p => p.financiado, formato: 'euros' },
      { titulo: 'Modelo', valor: p => p.modelo },
      { titulo: 'Bastidor', valor: p => p.bastidor },
      { titulo: 'Matrícula', valor: p => p.matricula },
      { titulo: 'Inicio', valor: p => p.fecha_inicio, formato: 'fecha' },
      { titulo: 'Fin', valor: p => p.fecha_fin, formato: 'fecha' },
      { titulo: 'Estado', valor: p => ETIQUETAS_ESTADO_FINANCIACION[estadoFinanciacion(p, hoy)] },
    ];
    exportarExcel('polizas_financiacion', 'Financiación', columnas, listado);
  };

  const detalle = detalleId ? (polizas || []).find(p => p.id === detalleId) : null;

  const Kpi = ({ titulo, valor, icono, color, onClick }: { titulo: string; valor: React.ReactNode; icono: React.ReactNode; color: string; onClick?: () => void }) => (
    <button onClick={onClick} className={`card flex items-center gap-3 border-none shadow-sm text-left min-w-0 ${onClick ? 'hover:scale-[1.01] transition-all' : 'cursor-default'}`}>
      <div className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${color}`}>{icono}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{titulo}</div>
        <div className="text-xl font-black text-gray-900 whitespace-nowrap">{valor}</div>
      </div>
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h2 className="section-title mb-0 flex items-center gap-1.5">Financiación <BotonAyuda pantalla="polizas" /></h2>
            <button onClick={exportar} disabled={!listado.length} className="btn-excel" title="Exportar a Excel las pólizas del listado">
              <Download size={14} /> Exportar
            </button>
          </div>
          <p className="text-[11px] text-gray-500 font-medium mt-1">Pólizas bancarias con las que se financia la compra de los coches.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={recargar} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5" title="Recargar"><RefreshCw size={14} /></button>
          {canManage && (
            <button onClick={() => abrir('nueva')} className="btn-primary py-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 flex items-center gap-1.5">
              <Plus size={14} /> Nueva póliza
            </button>
          )}
        </div>
      </div>

      {aviso && <div className="p-3 bg-emerald-50 text-emerald-800 text-sm rounded-xl font-bold border border-emerald-200">{aviso}</div>}
      <ErrorCaja error={error} />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Kpi titulo="Activas" valor={kpis.activas} icono={<Landmark size={18} />} color="bg-emerald-50 text-emerald-600" onClick={() => setFiltroEstado('vigentes')} />
        <Kpi titulo="Financiado activo" valor={fmtEur(kpis.financiado)} icono={<Euro size={18} />} color="bg-indigo-50 text-indigo-600" />
        <Kpi titulo={`Vencen en ${DIAS_AVISO_FIN_FINANCIACION} días`} valor={kpis.porVencer} icono={<CalendarClock size={18} />} color="bg-amber-50 text-amber-600" onClick={() => setFiltroEstado('por_vencer')} />
        <Kpi titulo="Vencidas sin cerrar" valor={kpis.vencidas} icono={<AlertTriangle size={18} />} color="bg-red-50 text-red-600" onClick={() => setFiltroEstado('vencida')} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="input-field bg-white pl-9" placeholder="Buscar nº, contrato, factura, matrícula, bastidor o modelo…" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
        <select aria-label="Nombre de póliza" className="input-field bg-white w-auto" value={filtroNombre} onChange={e => setFiltroNombre(e.target.value)}>
          <option value="">Todas las pólizas</option>
          {nombres.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <select aria-label="Estado" className="input-field bg-white w-auto" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value as any)}>
          <option value="vigentes">Activas</option>
          <option value="">Todos los estados</option>
          {(Object.keys(ETIQUETAS_ESTADO_FINANCIACION) as EstadoFinanciacion[]).map(e => <option key={e} value={e}>{ETIQUETAS_ESTADO_FINANCIACION[e]}</option>)}
        </select>
      </div>

      {polizas === null ? (
        <div className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : (
        <div className="overflow-x-auto bg-white rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
              <tr>
                <th className="p-3 text-left">Nº</th><th className="p-3 text-left">Nombre póliza</th>
                <th className="p-3 text-left">Contrato</th><th className="p-3 text-left">Factura</th><th className="p-3 text-right">Días</th>
                <th className="p-3 text-right">Financiado</th><th className="p-3 text-left">Modelo</th><th className="p-3 text-left">Bastidor</th>
                <th className="p-3 text-left">Matrícula</th><th className="p-3 text-left">Inicio</th><th className="p-3 text-left">Fin</th><th className="p-3 text-left">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {listado.length === 0 && (
                <tr><td colSpan={12} className="p-8 text-center text-gray-400">{(polizas || []).length === 0 ? 'Todavía no hay pólizas de financiación. Da de alta la primera con "Nueva póliza".' : 'No hay pólizas con estos filtros.'}</td></tr>
              )}
              {listado.map(p => (
                <tr key={p.id} onClick={() => setDetalleId(p.id)} className="hover:bg-indigo-50/40 cursor-pointer">
                  <td className="p-3 font-black text-gray-900">{p.numero}</td>
                  <td className="p-3 font-bold">{p.nombre_poliza}</td>
                  <td className="p-3 font-mono text-xs">{p.contrato}</td>
                  <td className="p-3 font-mono text-xs">{p.factura || '—'}</td>
                  <td className="p-3 text-right">{diasEnPoliza(p, hoy)}</td>
                  <td className="p-3 text-right font-bold whitespace-nowrap">{fmtEur(p.financiado)}</td>
                  <td className="p-3 max-w-[220px] truncate" title={p.modelo}>{p.modelo}</td>
                  <td className="p-3 font-mono text-xs">{p.bastidor}</td>
                  <td className="p-3 font-bold whitespace-nowrap"><span className="inline-flex items-center gap-1"><Car size={12} className="text-gray-400" />{p.matricula || 'S/M'}</span></td>
                  <td className="p-3 whitespace-nowrap">{fmtFecha(p.fecha_inicio)}</td>
                  <td className="p-3 whitespace-nowrap">{fmtFecha(p.fecha_fin)}</td>
                  <td className="p-3"><BadgeEstado poliza={p} hoy={hoy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detalle && !accion && (
        <DetalleModal poliza={detalle} todas={polizas || []} hoy={hoy} canManage={canManage} onClose={() => setDetalleId(null)}
          onAccion={tipo => (tipo === 'eliminar' ? eliminar(detalle) : abrir(tipo, detalle))} />
      )}
      {accion && (accion.tipo === 'nueva' || accion.tipo === 'editar' || accion.tipo === 'traspasar') && (
        <PolizaFormModal modo={accion.tipo} poliza={accion.poliza} coches={coches} onClose={() => setAccion(null)} onDone={terminar} />
      )}
      {accion?.tipo === 'cancelar' && accion.poliza && (
        <CancelarModal poliza={accion.poliza} onClose={() => setAccion(null)} onDone={terminar} />
      )}
    </div>
  );
}
