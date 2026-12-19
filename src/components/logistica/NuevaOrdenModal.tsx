import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Truck, Car, MapPin, CalendarDays, Tag, Route } from 'lucide-react';
import ModalLogistica from './ModalLogistica';
import { CAMPO, Etiqueta, ErrorCaja, Dato, BotonesFormulario } from './ui';
import { logisticaApi, type OrdenTransporte, type VehiculoTrasladable } from '../../services/logisticaApi';
import { MOTIVOS_TRANSPORTE, diaEnEspana, normalizarMatricula } from '../../lib/logistica';
import SelectorViaje, { aAsignacion, eleccionInicial, type EleccionViaje } from './SelectorViaje';

// Alta de una orden de transporte. El coche se elige de la lista de coches propios en Stock
// (como «Asignar a un coche» en Pólizas); sus datos no se editan. El servidor vuelve a comprobarlo todo.
// Un responsable logístico puede dejarla ya asignada a un viaje.
export default function NuevaOrdenModal({ nombreUsuario, responsable = false, onClose, onCreada, onVerPendiente }: {
  nombreUsuario: string;
  responsable?: boolean;
  onClose: () => void;
  // aviso: si la orden se ha creado pero no se ha podido asignar al viaje
  onCreada: (orden: OrdenTransporte, aviso?: string) => void;
  onVerPendiente: (matricula: string) => void;
}) {
  const [coches, setCoches] = useState<VehiculoTrasladable[] | null>(null);
  const [ubicaciones, setUbicaciones] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [destino, setDestino] = useState('');
  const [fechaLimite, setFechaLimite] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conViaje, setConViaje] = useState(false);
  const [eleccion, setEleccion] = useState<EleccionViaje | null>(null);
  const hoy = diaEnEspana(Date.now());

  useEffect(() => {
    logisticaApi.listarVehiculos()
      .then((r) => { setCoches(r.vehiculos); setUbicaciones(r.ubicaciones); })
      .catch((ex) => { setCoches([]); setError(ex.message); });
  }, []);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    const m = normalizarMatricula(busqueda);
    return (coches || []).filter((c) =>
      !texto || (m && c.matricula.includes(m)) || `${c.marca} ${c.modelo} ${c.ubicacion}`.toLowerCase().includes(texto));
  }, [coches, busqueda]);

  const coche = (coches || []).find((c) => c.id === vehiculoId) || null;
  const destinos = ubicaciones.filter((u) => u !== coche?.ubicacion);

  const elegir = (c: VehiculoTrasladable) => {
    setVehiculoId(c.id);
    if (destino === c.ubicacion) setDestino('');
    setError(null);
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coche) return setError('Elige un coche.');
    if (!motivo) return setError('Elige el motivo.');
    if (!destino) return setError('Elige la ubicación destino.');
    if (!fechaLimite) return setError('Indica la fecha límite.');
    if (fechaLimite < hoy) return setError('La fecha límite no puede ser anterior a hoy.');
    const asignacion = conViaje ? (eleccion ? aAsignacion(eleccion) : 'Elige el viaje.') : null;
    if (typeof asignacion === 'string') return setError(asignacion);
    setGuardando(true);
    setError(null);
    try {
      const orden = await logisticaApi.crearOrden({
        vehiculo_id: coche.id, matricula: coche.matricula, motivo, ubicacion_destino: destino, fecha_limite: fechaLimite,
      });
      if (!asignacion) return onCreada(orden);
      try {
        const d = await logisticaApi.asignarTransporte(orden.id, asignacion);
        onCreada(d.orden);
      } catch (ex: any) {
        onCreada(orden, `La orden se ha creado, pero no se ha podido asignar al viaje: ${ex.message}`);
      }
    } catch (ex: any) {
      setError(ex.message || 'No se ha podido crear la orden.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <ModalLogistica ayuda="logistica-nueva-orden" titulo="Nueva orden de transporte" subtitulo={`Solicitante: ${nombreUsuario || '—'} · la fecha se pone al guardar`} icono={<Truck size={20} />} onClose={onClose}>
      <form onSubmit={enviar}>
        <ErrorCaja error={error} />
        <Etiqueta icono={Car}>Coche *</Etiqueta>
        <div className="relative mb-2">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className={`${CAMPO} pl-9`} placeholder="Buscar matrícula, modelo o ubicación…" aria-label="Buscar coche"
            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} autoFocus />
        </div>
        <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white divide-y divide-gray-100 mb-4" data-testid="selector-coche">
          {coches === null && <div className="p-4 text-sm text-gray-400 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Cargando coches de Stock…</div>}
          {coches !== null && filtrados.length === 0 && <div className="p-4 text-sm text-gray-400">No hay coches propios en Stock que coincidan.</div>}
          {filtrados.map((c) => {
            const bloqueado = !!c.orden_pendiente_id || c.repetida;
            return (
              <label key={c.id} className={`flex items-center gap-3 p-3 ${bloqueado ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-red-50/50'} ${vehiculoId === c.id ? 'bg-red-50' : ''}`}>
                <input type="radio" name="coche" disabled={bloqueado} checked={vehiculoId === c.id} onChange={() => elegir(c)} aria-label={c.matricula} />
                <span className="font-mono font-bold text-sm text-gray-900 w-24 shrink-0">{c.matricula}</span>
                <span className="text-sm text-gray-700 flex-1 min-w-0 truncate">{`${c.marca} ${c.modelo}`.trim()}</span>
                <span className="text-xs text-gray-500 text-right">
                  {c.orden_pendiente_id ? (
                    <button type="button" className="underline font-bold text-amber-700" onClick={(e) => { e.preventDefault(); onVerPendiente(c.matricula); }}>
                      Ya tiene una orden pendiente
                    </button>
                  ) : c.repetida ? (
                    <span className="font-bold text-red-600">Matrícula repetida en Stock</span>
                  ) : (c.ubicacion || 'Sin ubicación')}
                </span>
              </label>
            );
          })}
        </div>

        {coche && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Dato titulo="Marca" valor={coche.marca} />
            <Dato titulo="Modelo" valor={coche.modelo} />
            <Dato titulo="Color" valor={coche.color} />
            <Dato titulo="Ubicación actual" valor={coche.ubicacion} />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <Etiqueta icono={Tag}>Motivo *</Etiqueta>
            <select className={CAMPO} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo">
              <option value="">Elige…</option>
              {MOTIVOS_TRANSPORTE.map((m) => <option key={m.valor} value={m.valor}>{m.etiqueta}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={MapPin}>Ubicación destino *</Etiqueta>
            <select className={CAMPO} value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Ubicación destino">
              <option value="">Elige…</option>
              {destinos.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <Etiqueta icono={CalendarDays}>Fecha límite *</Etiqueta>
            <input type="date" className={CAMPO} min={hoy} value={fechaLimite} onChange={(e) => setFechaLimite(e.target.value)} aria-label="Fecha límite" />
          </div>
        </div>
        {responsable && (
          <div className="mt-4 p-3 bg-white rounded-xl border border-gray-200">
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700 cursor-pointer">
              <input type="checkbox" checked={conViaje} disabled={!coche || !destino} aria-label="Asignar ya a un viaje"
                onChange={(e) => { setConViaje(e.target.checked); setEleccion(eleccionInicial({ ubicacion_origen: coche?.ubicacion, ubicacion_destino: destino })); }} />
              <Route size={14} className="text-toyota-red" /> Asignar ya a un viaje
              {(!coche || !destino) && <span className="text-[11px] text-gray-400 font-normal">(elige antes el coche y el destino)</span>}
            </label>
            {conViaje && eleccion && coche && (
              <div className="mt-3">
                <SelectorViaje orden={{ ubicacion_origen: coche.ubicacion, ubicacion_destino: destino }} valor={eleccion} onChange={setEleccion} />
              </div>
            )}
          </div>
        )}
        {coches !== null && ubicaciones.length === 0 && (
          <p className="text-xs text-amber-700 font-bold mt-2">No hay ubicaciones en el catálogo. Un Súper-Admin debe darlas de alta en Configuración → Catálogos → Ubicaciones y Destinos.</p>
        )}
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto={conViaje ? 'Crear y asignar' : 'Crear orden'} deshabilitado={!coche} />
      </form>
    </ModalLogistica>
  );
}
