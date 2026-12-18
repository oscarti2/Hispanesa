import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardCheck, Camera, Loader2, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { auth } from '../lib/firebase';
import { compressImage } from '../lib/imageUtils';
import { formatoMiles } from '../lib/formato';
import { uploadPhotoToGCS } from '../services/geminiService';
import { DatosRecepcion, OPCIONES_LLAVES, RECEPCION_VACIA, Recepcion, faltanRecepcion } from '../lib/recepcion';

async function guardarEnServidor(id: string, datos: DatosRecepcion, completar: boolean): Promise<Record<string, any>> {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch(`/api/vehiculos/${id}/recepcion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...datos, completar }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'No se ha podido guardar la recepción.');
  return data;
}

// En el alta el coche aún no existe: la recepción se guarda junto con él al crearlo
type GuardarEnAlta = (datos: DatosRecepcion, completar: boolean) => Record<string, any>;

// ariaLabel: para distinguir varias fotos iguales en la misma pantalla (p. ej. un viaje con varios coches)
// opcional: sin asterisco (en Stock las fotos son obligatorias)
export function FotoComprobante({ etiqueta, url, onChange, ariaLabel, opcional = false }: { etiqueta: string; url: string; onChange: (url: string) => void; ariaLabel?: string; opcional?: boolean }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');

  const subir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubiendo(true);
    setError('');
    try {
      const base64 = await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
      // Calidad suficiente para que los comprobantes se puedan leer
      const comprimida = await compressImage(base64, 1600, 1600, 0.7);
      const res = await uploadPhotoToGCS(comprimida || base64);
      if (!res.success) throw new Error();
      onChange(res.url);
    } catch {
      setError('No se ha podido subir la foto. Inténtalo de nuevo.');
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <div className="relative">
      <label className="flex items-center gap-3 p-2 bg-white border border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-toyota-red">
        {url
          ? <img src={url} alt={ariaLabel || etiqueta} className="w-14 h-14 rounded-lg object-cover" />
          : <span className="w-14 h-14 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400"><Camera size={20} /></span>}
        <span className="text-xs font-bold text-gray-600">
          {subiendo ? <span className="flex items-center gap-1"><Loader2 size={14} className="animate-spin" /> Subiendo…</span> : (url ? 'Cambiar foto' : `Añadir ${etiqueta.toLowerCase()}${opcional ? ' (opcional)' : ' *'}`)}
        </span>
        <input type="file" accept="image/*" className="hidden" aria-label={ariaLabel || etiqueta} disabled={subiendo} onChange={subir} />
      </label>
      {/* Si la foto es opcional, se puede dejar sin foto otra vez */}
      {opcional && url && !subiendo && (
        <button type="button" onClick={() => { setError(''); onChange(''); }} title="Quitar la foto" aria-label={`Quitar ${(ariaLabel || etiqueta).toLowerCase()}`}
          className="absolute top-1.5 right-1.5 flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-gray-500 hover:text-red-600 hover:border-red-200">
          <X size={12} /> Quitar
        </button>
      )}
      {error && <p className="text-[11px] text-red-600 mt-1">{error}</p>}
    </div>
  );
}

const Etiqueta = ({ children }: { children: React.ReactNode }) => (
  <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">{children}</label>
);

function RecepcionModal({ coche, ubicaciones, guardarEnAlta, onClose, onGuardado }: {
  coche: any; ubicaciones: { id: string; name: string }[]; guardarEnAlta?: GuardarEnAlta; onClose: () => void; onGuardado: (cambios: Record<string, any>) => void;
}) {
  const previa: Recepcion | undefined = coche.recepcion;
  const [datos, setDatos] = useState<DatosRecepcion>({
    ...RECEPCION_VACIA,
    ...(previa || {}),
    ubicacion: previa?.ubicacion || coche.ubicacion || '',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const pon = (c: Partial<DatosRecepcion>) => setDatos(d => ({ ...d, ...c }));

  const guardar = async (completar: boolean) => {
    if (completar) {
      const faltan = faltanRecepcion(datos);
      if (faltan.length) return setError(`Falta: ${faltan.join(', ')}.`);
    }
    setGuardando(true);
    setError('');
    try {
      onGuardado(guardarEnAlta ? guardarEnAlta(datos, completar) : await guardarEnServidor(coche.id, datos, completar));
      onClose();
    } catch (ex: any) {
      setError(ex.message);
    } finally {
      setGuardando(false);
    }
  };

  const opcionesUbicacion = Array.from(new Set([...ubicaciones.map(u => u.name), ...(datos.ubicacion ? [datos.ubicacion] : [])]));

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-3 bg-black/60">
      <div role="dialog" aria-label="Recepción del coche" className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col">
        <div className="p-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-black text-gray-900 uppercase text-sm">Recepción del coche</h2>
            <p className="text-xs font-mono text-toyota-red">{coche.plate} · {coche.brand_model}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="p-2 hover:bg-gray-100 rounded-full"><X size={18} /></button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto">
          <div className="space-y-2">
            <Etiqueta>Cuentakilómetros *</Etiqueta>
            <input
              type="number" min="0" inputMode="numeric" aria-label="Kilómetros" placeholder="Kilómetros actuales"
              className="input-field bg-white text-sm py-2"
              value={datos.km ?? ''}
              onChange={e => pon({ km: e.target.value === '' ? null : Number(e.target.value) })}
            />
            {datos.km !== null && Number(coche.km) > datos.km && (
              <p className="text-[11px] text-amber-700">La ficha tiene {formatoMiles(coche.km)} km, más de lo que estás indicando. Revísalo.</p>
            )}
            <FotoComprobante etiqueta="Foto del cuentakilómetros" url={datos.km_foto} onChange={km_foto => pon({ km_foto })} />
          </div>

          <div className="space-y-2">
            <Etiqueta>Juegos de llaves entregados *</Etiqueta>
            <select aria-label="Juegos de llaves" className="input-field bg-white text-sm py-2" value={datos.llaves} onChange={e => pon({ llaves: e.target.value })}>
              <option value="">Selecciona...</option>
              {OPCIONES_LLAVES.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
            <FotoComprobante etiqueta="Foto de las llaves" url={datos.llaves_foto} onChange={llaves_foto => pon({ llaves_foto })} />
          </div>

          <div className="space-y-2">
            <Etiqueta>Libros de documentación entregados *</Etiqueta>
            <div className="flex gap-2">
              {(['ok', 'ko'] as const).map(v => (
                <button
                  key={v} type="button" aria-pressed={datos.libros === v} onClick={() => pon({ libros: v })}
                  className={`flex-1 py-2 rounded-xl text-sm font-black uppercase border ${datos.libros === v
                    ? (v === 'ok' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-red-600 text-white border-red-600')
                    : 'bg-white text-gray-500 border-gray-200'}`}
                >{v}</button>
              ))}
            </div>
            <FotoComprobante etiqueta="Foto de los libros" url={datos.libros_foto} onChange={libros_foto => pon({ libros_foto })} />
          </div>

          <div className="space-y-2">
            <Etiqueta>Ubicación actual del coche *</Etiqueta>
            <select aria-label="Ubicación actual" className="input-field bg-white text-sm py-2" value={datos.ubicacion} onChange={e => pon({ ubicacion: e.target.value })}>
              <option value="">Selecciona...</option>
              {opcionesUbicacion.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>

          {error && <div className="p-3 bg-red-50 text-red-700 text-xs font-bold rounded-xl border border-red-200 flex gap-2"><AlertCircle size={16} className="shrink-0" />{error}</div>}
        </div>

        <div className="p-4 border-t flex flex-wrap justify-end gap-2">
          <button type="button" disabled={guardando} onClick={() => guardar(false)} className="btn-secondary text-sm">Guardar y seguir después</button>
          <button type="button" disabled={guardando} onClick={() => guardar(true)} className="btn-primary text-sm flex items-center gap-2">
            {guardando && <Loader2 size={14} className="animate-spin" />} Completar recepción
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function RecepcionCoche({ coche, ubicaciones, user, guardarEnAlta, onGuardado }: {
  coche: any; ubicaciones: { id: string; name: string }[]; user?: { role?: string } | null; guardarEnAlta?: GuardarEnAlta; onGuardado: (cambios: Record<string, any>) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const r: Recepcion | undefined = coche?.recepcion;
  const completada = r?.estado === 'completada';
  const puedeEditar = user?.role !== 'invitado' && (!completada || user?.role === 'admin' || !!guardarEnAlta);
  const fecha = (iso?: string) => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';

  const Foto = ({ url, alt }: { url?: string; alt: string }) => url
    ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={alt} className="w-16 h-16 rounded-lg object-cover mt-1" /></a>
    : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-toyota-red">
        <ClipboardCheck size={18} />
        <h3 className="font-bold uppercase text-xs tracking-wider">Recepción del Coche</h3>
      </div>
      <div className="bg-gray-50 p-4 rounded-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-700">
            {completada && <span className="flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 size={16} /> Recibido por {r!.usuario_nombre} el {fecha(r!.completada_en)}</span>}
            {r?.estado === 'borrador' && <span className="font-bold text-amber-700">En curso: {r.usuario_nombre} la dejó guardada el {fecha(r.actualizada_en)}</span>}
            {!r && coche?.recepcionado && <span>Recepcionado por {coche.recepcionado_por || coche.persona_receptora || '—'} el {coche.fecha_recepcion || '—'} (registro anterior, sin comprobantes)</span>}
            {!r && !coche?.recepcionado && <span className="text-gray-500">{guardarEnAlta ? 'Opcional: si ya tienes el coche, registra aquí la recepción. Se guardará al crearlo.' : 'Pendiente de recepción'}{coche?.persona_receptora && !guardarEnAlta ? ` · Persona receptora: ${coche.persona_receptora}` : ''}</span>}
          </p>
          {puedeEditar && (
            <button type="button" onClick={() => setAbierto(true)} className="btn-primary text-xs flex items-center gap-2">
              <ClipboardCheck size={14} />
              {completada ? 'Corregir recepción' : r ? 'Continuar recepción' : 'Registrar recepción'}
            </button>
          )}
        </div>

        {r && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Kilómetros</p>
              <p className="text-sm font-medium text-gray-800">{r.km !== null && r.km !== undefined ? `${formatoMiles(r.km)} km` : '-'}</p>
              <Foto url={r.km_foto} alt="Cuentakilómetros" />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Llaves</p>
              <p className="text-sm font-medium text-gray-800">{r.llaves || '-'}</p>
              <Foto url={r.llaves_foto} alt="Llaves" />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Libros de documentación</p>
              <p className={`text-sm font-bold ${r.libros === 'ko' ? 'text-red-600' : 'text-gray-800'}`}>{r.libros ? r.libros.toUpperCase() : '-'}</p>
              <Foto url={r.libros_foto} alt="Libros de documentación" />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Ubicación al recibirlo</p>
              <p className="text-sm font-medium text-gray-800">{r.ubicacion || '-'}</p>
            </div>
          </div>
        )}
      </div>
      {abierto && <RecepcionModal coche={coche} ubicaciones={ubicaciones} guardarEnAlta={guardarEnAlta} onClose={() => setAbierto(false)} onGuardado={onGuardado} />}
    </div>
  );
}
