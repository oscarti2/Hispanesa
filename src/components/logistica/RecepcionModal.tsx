import React, { useMemo, useState } from 'react';
import { PackageCheck, CalendarClock, MessageSquare, PencilLine } from 'lucide-react';
import ModalLogistica from './ModalLogistica';
import { CAMPO, Etiqueta, ErrorCaja, BotonesFormulario } from './ui';
import { fechaCorta } from './OrdenFila';
import {
  aLocal, CampoReceptor, CamposEstadoCoche, datosReceptor, ESTADO_COCHE_VACIO, faltaReceptor, faltanEstadoCoche, RECEPTOR_INICIAL,
  type EstadoCoche, type Receptor,
} from './CamposRecepcion';
import { logisticaApi, type DetalleOrden, type OrdenTransporte } from '../../services/logisticaApi';
import { diaEnEspana, msDeFecha } from '../../lib/logistica';

// Datos de la recepción ya confirmada, para corregirla
function receptorDe(o: OrdenTransporte, usuarioId?: string): Receptor {
  if (o.receptor_uid && o.receptor_uid === usuarioId) return RECEPTOR_INICIAL;
  return { modo: 'otro', uid: o.receptor_uid || '', nombre: o.receptor_uid ? '' : (o.receptor_nombre || '') };
}
function estadoDe(o: OrdenTransporte): EstadoCoche {
  const r = o.recepcion_coche || {};
  return { km: r.km ?? null, km_foto: r.km_foto || '', llaves: r.llaves || '', llaves_foto: r.llaves_foto || '', libros: r.libros || '', libros_foto: r.libros_foto || '' };
}

// Confirmar la recepción de una orden asignada: quién recibe, cuándo, estado del coche (km, llaves y
// libros, con foto de cada uno) y observaciones. Con «corregir», cambia los datos de una recepción ya
// confirmada, con las mismas reglas y un motivo.
export default function RecepcionModal({ orden, kmFicha, usuario, onClose, onHecho, corregir = false }: {
  orden: OrdenTransporte;
  kmFicha?: number | null;
  usuario: { id?: string; username?: string };
  onClose: () => void;
  onHecho: (detalle: DetalleOrden) => void;
  corregir?: boolean;
}) {
  const ahora = useMemo(() => Date.now(), []);
  const fechaAntes = corregir ? msDeFecha(orden.fecha_recepcion) : null;
  const [receptor, setReceptor] = useState<Receptor>(corregir ? receptorDe(orden, usuario.id) : RECEPTOR_INICIAL);
  const [fecha, setFecha] = useState(aLocal(fechaAntes ?? ahora));
  const [observaciones, setObservaciones] = useState(corregir ? (orden.observaciones_recepcion || '') : '');
  const [estado, setEstado] = useState<EstadoCoche>(corregir ? estadoDe(orden) : ESTADO_COCHE_VACIO);
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const diaTransporte = orden.dia_transporte ? diaEnEspana(msDeFecha(orden.dia_transporte)!) : '';
  const minimo = diaTransporte ? `${diaTransporte}T00:00` : undefined;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const ms = new Date(fecha).getTime();
    if (!fecha || isNaN(ms)) return setError('Indica la fecha y hora de recepción.');
    if (ms > Date.now() + 5 * 60_000) return setError('La fecha de recepción no puede ser futura.');
    if (diaTransporte && diaEnEspana(ms) < diaTransporte) return setError(`La fecha de recepción no puede ser anterior al día de transporte (${fechaCorta(orden.dia_transporte)}).`);
    const sinReceptor = faltaReceptor(receptor);
    if (sinReceptor) return setError(sinReceptor);
    const faltan = faltanEstadoCoche(estado);
    if (faltan.length) return setError(`Falta: ${faltan.join(', ')}.`);
    if (corregir && !motivo.trim()) return setError('Indica el motivo de la corrección.');
    setGuardando(true);
    setError(null);
    const datos = {
      ...datosReceptor(receptor),
      fecha_recepcion: new Date(ms).toISOString(),
      observaciones: observaciones.trim(),
      ...estado,
    };
    try {
      onHecho(corregir
        ? await logisticaApi.corregirRecepcion(orden.id, { ...datos, motivo: motivo.trim() })
        : await logisticaApi.confirmarRecepcion(orden.id, datos));
    } catch (ex: any) {
      setError(ex.message || (corregir ? 'No se ha podido corregir la recepción.' : 'No se ha podido confirmar la recepción.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <ModalLogistica titulo={corregir ? 'Corregir recepción' : 'Confirmar recepción'} subtitulo={`${orden.matricula} · ${corregir ? 'recibido en' : 'llega a'} ${orden.ubicacion_destino}`} icono={corregir ? <PencilLine size={20} /> : <PackageCheck size={20} />} onClose={onClose} ancho="max-w-3xl">
      <form onSubmit={enviar} className="space-y-4">
        <ErrorCaja error={error} />
        <CampoReceptor usuario={usuario} valor={receptor} onChange={(r) => { setReceptor(r); setError(null); }} onError={setError} />

        <div>
          <Etiqueta icono={CalendarClock}>Fecha y hora de recepción *</Etiqueta>
          <input type="datetime-local" className={`${CAMPO} md:w-64`} min={minimo} max={aLocal(Date.now())} value={fecha}
            onChange={(e) => setFecha(e.target.value)} aria-label="Fecha y hora de recepción" />
          <p className="text-[11px] text-gray-400 mt-1">{corregir ? 'La que se indicó al recibirlo.' : 'Por defecto, ahora.'} Se puede poner antes, pero no en el futuro ni antes del día de transporte{diaTransporte ? ` (${fechaCorta(orden.dia_transporte)})` : ''}.</p>
        </div>

        <CamposEstadoCoche valor={estado} onChange={setEstado} kmFicha={kmFicha} />

        <div>
          <Etiqueta icono={MessageSquare}>Observaciones</Etiqueta>
          <textarea className={`${CAMPO} min-h-[60px]`} maxLength={1000} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} aria-label="Observaciones" />
        </div>

        {corregir && (
          <div>
            <Etiqueta icono={PencilLine}>Motivo de la corrección *</Etiqueta>
            <textarea className={`${CAMPO} min-h-[60px]`} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo de la corrección"
              placeholder="Por ejemplo: los kilómetros estaban mal tecleados" />
          </div>
        )}

        <p className="text-xs text-gray-500">{corregir
          ? <>La orden sigue recibida y el coche en <b>{orden.ubicacion_destino}</b>. Si cambias los kilómetros, también se cambian en la ficha del coche. El cambio queda en el historial con su motivo.</>
          : <>Al confirmar, la ubicación del coche en Stock pasa a <b>{orden.ubicacion_destino}</b> y sus kilómetros, a los que indiques.</>}</p>
        <BotonesFormulario guardando={guardando} onCancel={onClose} texto={corregir ? 'Guardar corrección' : 'Confirmar recepción'} />
      </form>
    </ModalLogistica>
  );
}
