import React, { useMemo, useState } from 'react';
import { PackageCheck, CalendarClock, MessageSquare, CheckCircle2, XCircle } from 'lucide-react';
import ModalLogistica from './ModalLogistica';
import { CAMPO, Etiqueta, ErrorCaja, BotonesFormulario } from './ui';
import { fechaCorta } from './OrdenFila';
import {
  aLocal, CampoReceptor, CamposEstadoCoche, datosReceptor, ESTADO_COCHE_VACIO, faltaReceptor, faltanEstadoCoche, RECEPTOR_INICIAL,
  type EstadoCoche, type Receptor,
} from './CamposRecepcion';
import { logisticaApi, type DetalleViaje, type ResultadoRecepcionViaje } from '../../services/logisticaApi';
import { diaEnEspana, msDeFecha } from '../../lib/logistica';

// Recibir un viaje entero: quién recibe y cuándo, una vez; para cada coche que ha llegado, km, llaves
// y libros con sus fotos. Los que no se marcan (o fallan) siguen pendientes.
export default function RecepcionViajeModal({ detalle, usuario, onClose, onHecho }: {
  detalle: DetalleViaje;
  usuario: { id?: string; username?: string };
  onClose: () => void;
  onHecho: (r: ResultadoRecepcionViaje) => void;
}) {
  const pendientes = detalle.ordenes.filter((o) => o.estado === 'asignado');
  const ahora = useMemo(() => Date.now(), []);
  const [receptor, setReceptor] = useState<Receptor>(RECEPTOR_INICIAL);
  const [fecha, setFecha] = useState(aLocal(ahora));
  const [observaciones, setObservaciones] = useState('');
  const [llegados, setLlegados] = useState<Record<string, boolean>>({});
  const [estados, setEstados] = useState<Record<string, EstadoCoche>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoRecepcionViaje | null>(null);

  const diaViaje = detalle.viaje.fecha ? diaEnEspana(msDeFecha(detalle.viaje.fecha)!) : '';
  const marcados = pendientes.filter((o) => llegados[o.id]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const ms = new Date(fecha).getTime();
    if (!fecha || isNaN(ms)) return setError('Indica la fecha y hora de recepción.');
    if (ms > Date.now() + 5 * 60_000) return setError('La fecha de recepción no puede ser futura.');
    if (diaViaje && diaEnEspana(ms) < diaViaje) return setError(`La fecha de recepción no puede ser anterior al día del viaje (${fechaCorta(detalle.viaje.fecha)}).`);
    const sinReceptor = faltaReceptor(receptor);
    if (sinReceptor) return setError(sinReceptor);
    if (marcados.length === 0) return setError('Marca al menos un coche que haya llegado.');
    for (const o of marcados) {
      const faltan = faltanEstadoCoche(estados[o.id] || ESTADO_COCHE_VACIO);
      if (faltan.length) return setError(`${o.matricula}: falta ${faltan.join(', ')}.`);
    }
    setGuardando(true);
    setError(null);
    try {
      const r = await logisticaApi.recibirViaje(detalle.viaje.id, {
        ...datosReceptor(receptor),
        fecha_recepcion: new Date(ms).toISOString(),
        observaciones: observaciones.trim(),
        coches: marcados.map((o) => ({ orden_id: o.id, ...(estados[o.id] || ESTADO_COCHE_VACIO) })),
      });
      if (r.resultados.every((x) => x.ok)) return onHecho(r);
      setResultado(r);
    } catch (ex: any) {
      setError(ex.message || 'No se ha podido recibir el viaje.');
    } finally {
      setGuardando(false);
    }
  };

  if (resultado) {
    return (
      <ModalLogistica titulo="Recepción del viaje" subtitulo={detalle.viaje.numero} icono={<PackageCheck size={20} />} onClose={() => onHecho(resultado)}>
        <ul className="space-y-2" data-testid="resultados-recepcion">
          {resultado.resultados.map((x) => (
            <li key={x.orden_id} className={`p-3 rounded-xl border text-sm flex gap-2 ${x.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
              {x.ok ? <CheckCircle2 size={16} className="shrink-0" /> : <XCircle size={16} className="shrink-0" />}
              <span><b className="font-mono">{x.matricula}</b>: {x.ok ? 'recibido.' : `no se ha recibido (${x.error}). Sigue pendiente.`}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-end pt-4"><button className="btn-primary" onClick={() => onHecho(resultado)}>Entendido</button></div>
      </ModalLogistica>
    );
  }

  return (
    <ModalLogistica titulo="Recibir viaje" subtitulo={`${detalle.viaje.numero} · llega a ${detalle.viaje.destino}`} icono={<PackageCheck size={20} />} onClose={onClose} ancho="max-w-4xl">
      <form onSubmit={enviar} className="space-y-4">
        <ErrorCaja error={error} />
        <CampoReceptor usuario={usuario} valor={receptor} onChange={(r) => { setReceptor(r); setError(null); }} onError={setError} />
        <div>
          <Etiqueta icono={CalendarClock}>Fecha y hora de recepción *</Etiqueta>
          <input type="datetime-local" className={`${CAMPO} md:w-64`} min={diaViaje ? `${diaViaje}T00:00` : undefined} max={aLocal(Date.now())} value={fecha}
            onChange={(e) => setFecha(e.target.value)} aria-label="Fecha y hora de recepción" />
        </div>

        <div className="space-y-3" data-testid="coches-viaje">
          <Etiqueta icono={PackageCheck}>Coches que han llegado *</Etiqueta>
          {pendientes.length === 0 && <p className="text-sm text-gray-500">No quedan coches pendientes de recibir en este viaje.</p>}
          {pendientes.map((o) => (
            <div key={o.id} className={`p-3 rounded-xl border ${llegados[o.id] ? 'bg-white border-emerald-200' : 'bg-gray-50 border-gray-200'}`}>
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={!!llegados[o.id]} aria-label={`Ha llegado ${o.matricula}`}
                  onChange={(e) => setLlegados((l) => ({ ...l, [o.id]: e.target.checked }))} />
                <span className="font-mono font-bold text-sm">{o.matricula}</span>
                <span className="text-sm text-gray-600">{`${o.marca} ${o.modelo}`.trim()}{o.color ? ` · ${o.color}` : ''}</span>
                {o.ubicacion_destino !== detalle.viaje.destino && <span className="text-[11px] text-amber-700 font-bold">va a {o.ubicacion_destino}</span>}
              </label>
              {llegados[o.id] && (
                <div className="mt-3">
                  <CamposEstadoCoche sufijo={o.matricula} valor={estados[o.id] || ESTADO_COCHE_VACIO}
                    onChange={(v) => setEstados((s) => ({ ...s, [o.id]: v }))} />
                </div>
              )}
            </div>
          ))}
        </div>

        <div>
          <Etiqueta icono={MessageSquare}>Observaciones (para todos)</Etiqueta>
          <textarea className={`${CAMPO} min-h-[60px]`} maxLength={1000} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} aria-label="Observaciones" />
        </div>
        <p className="text-xs text-gray-500">Cada coche marcado pasa en Stock a la ubicación destino de su orden. Los no marcados siguen pendientes.</p>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto={`Recibir ${marcados.length || ''} coche${marcados.length === 1 ? '' : 's'}`.replace('  ', ' ')} deshabilitado={pendientes.length === 0} />
      </form>
    </ModalLogistica>
  );
}
