import React, { useEffect, useState } from 'react';
import { Search, User, Users, UserPlus, Loader2, Gauge, KeyRound, BookOpen } from 'lucide-react';
import { CAMPO, Etiqueta } from './ui';
import { logisticaApi, type UsuarioApp } from '../../services/logisticaApi';
import { OPCIONES_LLAVES } from '../../lib/recepcion';
import { FOTOS_RECEPCION_OBLIGATORIAS } from '../../lib/logistica';
import { formatoMiles } from '../../lib/formato';
import { FotoComprobante } from '../RecepcionCoche';

// Piezas de la recepción comunes a una orden y a un viaje entero.

// «AAAA-MM-DDTHH:mm» en la hora local del navegador, para <input type="datetime-local">
export const aLocal = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ---------- Quién recibe ----------

export interface Receptor { modo: 'yo' | 'otro'; uid: string; nombre: string }
export const RECEPTOR_INICIAL: Receptor = { modo: 'yo', uid: '', nombre: '' };

export const faltaReceptor = (r: Receptor) =>
  r.modo === 'otro' && !r.uid && !r.nombre.trim() ? 'Elige quién recibe el coche o escribe su nombre.' : null;

export const datosReceptor = (r: Receptor) => ({
  otra_persona: r.modo === 'otro' && !r.uid,
  receptor_uid: r.modo === 'otro' && r.uid ? r.uid : undefined,
  receptor_nombre: r.modo === 'otro' && !r.uid ? r.nombre.trim() : undefined,
});

export function CampoReceptor({ usuario, valor, onChange, onError }: {
  usuario: { id?: string; username?: string };
  valor: Receptor;
  onChange: (r: Receptor) => void;
  onError: (mensaje: string) => void;
}) {
  const [usuarios, setUsuarios] = useState<UsuarioApp[] | null>(null);
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    if (valor.modo === 'otro' && usuarios === null) {
      logisticaApi.listarUsuarios().then(setUsuarios).catch((e) => { setUsuarios([]); onError(e.message); });
    }
  }, [valor.modo, usuarios]);

  const texto = busqueda.trim();
  const filtrados = (usuarios || []).filter((u) => u.id !== usuario.id && u.nombre.toLowerCase().includes(texto.toLowerCase()));
  // Si lo escrito no es exactamente un usuario, se ofrece usarlo como nombre libre (persona que no está en la aplicación)
  const ofrecerLibre = !!texto && !(usuarios || []).some((u) => u.nombre.toLowerCase() === texto.toLowerCase());

  const opcion = (modo: Receptor['modo'], etiqueta: string, Icono: any) => (
    <label className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer select-none transition ${valor.modo === modo ? 'bg-red-50 border-red-200 text-toyota-red' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
      <input type="radio" name="receptor" className="sr-only" checked={valor.modo === modo} onChange={() => onChange({ ...valor, modo })} aria-label={etiqueta} />
      <Icono size={14} /> {etiqueta}
    </label>
  );

  return (
    <div className="space-y-2">
      <Etiqueta icono={User}>Quién recibe el coche *</Etiqueta>
      <div className="flex flex-wrap gap-2">
        {opcion('yo', `Yo (${usuario.username || 'mi usuario'})`, User)}
        {opcion('otro', 'Otra persona', Users)}
      </div>
      {valor.modo === 'otro' && (
        <div>
          <div className="relative mb-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className={`${CAMPO} pl-9`} placeholder="Busca un usuario o escribe el nombre…" aria-label="Buscar o escribir quién recibe"
              value={busqueda} maxLength={100} autoFocus
              onChange={(e) => { setBusqueda(e.target.value); onChange({ ...valor, uid: '', nombre: '' }); }} />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-xl border border-gray-200 bg-white divide-y divide-gray-100" data-testid="lista-receptores">
            {usuarios === null && <div className="p-3 text-sm text-gray-400 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Cargando usuarios…</div>}
            {filtrados.map((u) => (
              <label key={u.id} className={`flex items-center gap-3 p-2.5 cursor-pointer hover:bg-red-50/50 ${valor.uid === u.id ? 'bg-red-50' : ''}`}>
                <input type="radio" name="receptor-elegido" checked={valor.uid === u.id} onChange={() => onChange({ ...valor, uid: u.id, nombre: '' })} aria-label={u.nombre} />
                <User size={14} className="text-gray-400" />
                <span className="text-sm text-gray-800">{u.nombre}</span>
              </label>
            ))}
            {ofrecerLibre && (
              <label className={`flex items-center gap-3 p-2.5 cursor-pointer hover:bg-red-50/50 ${valor.nombre ? 'bg-red-50' : ''}`}>
                <input type="radio" name="receptor-elegido" checked={!!valor.nombre} onChange={() => onChange({ ...valor, uid: '', nombre: texto })} aria-label={`Usar «${texto}»`} />
                <UserPlus size={14} className="text-toyota-red" />
                <span className="text-sm text-gray-800">Usar <b>«{texto}»</b> <span className="text-gray-400">(no es usuario de la aplicación)</span></span>
              </label>
            )}
            {usuarios !== null && filtrados.length === 0 && !ofrecerLibre && (
              <div className="p-3 text-sm text-gray-400">No hay usuarios que coincidan.</div>
            )}
          </div>
          <p className="text-[11px] text-gray-400 mt-1">Si quien recibe no está en la lista, escribe su nombre y elige «Usar …».</p>
        </div>
      )}
    </div>
  );
}

// ---------- Estado del coche al recibirlo ----------

export interface EstadoCoche {
  km: number | null; km_foto: string; llaves: string; llaves_foto: string; libros: '' | 'ok' | 'ko'; libros_foto: string;
}
export const ESTADO_COCHE_VACIO: EstadoCoche = { km: null, km_foto: '', llaves: '', llaves_foto: '', libros: '', libros_foto: '' };

// Las fotos solo se exigen si FOTOS_RECEPCION_OBLIGATORIAS (por ahora, no)
export const faltanEstadoCoche = (e: EstadoCoche): string[] => {
  const foto = (url: string, texto: string) => FOTOS_RECEPCION_OBLIGATORIAS && !url && texto;
  return [
    !e.km && 'Kilómetros', foto(e.km_foto, 'Foto del cuentakilómetros'), !e.llaves && 'Juegos de llaves', foto(e.llaves_foto, 'Foto de las llaves'),
    !e.libros && 'Libros de documentación (OK / KO)', foto(e.libros_foto, 'Foto de los libros'),
  ].filter((x): x is string => !!x);
};

// sufijo: para distinguir los campos de cada coche cuando hay varios (la matrícula)
export function CamposEstadoCoche({ valor, onChange, kmFicha, sufijo = '' }: {
  valor: EstadoCoche; onChange: (e: EstadoCoche) => void; kmFicha?: number | null; sufijo?: string;
}) {
  const pon = (c: Partial<EstadoCoche>) => onChange({ ...valor, ...c });
  const s = sufijo ? ` ${sufijo}` : '';
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="space-y-2">
        <Etiqueta icono={Gauge}>Cuentakilómetros *</Etiqueta>
        <input type="number" min="1" inputMode="numeric" className={CAMPO} placeholder="Kilómetros actuales" aria-label={`Kilómetros${s}`}
          value={valor.km ?? ''} onChange={(e) => pon({ km: e.target.value === '' ? null : Number(e.target.value) })} />
        {valor.km !== null && kmFicha && kmFicha > valor.km && (
          <p className="text-[11px] text-amber-700">La ficha tiene {formatoMiles(kmFicha)} km, más de lo que estás indicando. Revísalo.</p>
        )}
        <FotoComprobante opcional={!FOTOS_RECEPCION_OBLIGATORIAS} etiqueta="Foto del cuentakilómetros" ariaLabel={`Foto del cuentakilómetros${s}`} url={valor.km_foto} onChange={(km_foto) => pon({ km_foto })} />
      </div>
      <div className="space-y-2">
        <Etiqueta icono={KeyRound}>Juegos de llaves *</Etiqueta>
        <select className={CAMPO} value={valor.llaves} onChange={(e) => pon({ llaves: e.target.value })} aria-label={`Juegos de llaves${s}`}>
          <option value="">Selecciona…</option>
          {OPCIONES_LLAVES.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <FotoComprobante opcional={!FOTOS_RECEPCION_OBLIGATORIAS} etiqueta="Foto de las llaves" ariaLabel={`Foto de las llaves${s}`} url={valor.llaves_foto} onChange={(llaves_foto) => pon({ llaves_foto })} />
      </div>
      <div className="space-y-2">
        <Etiqueta icono={BookOpen}>Libros de documentación *</Etiqueta>
        <div className="flex gap-2">
          {(['ok', 'ko'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={valor.libros === v} aria-label={`${v}${s}`} onClick={() => pon({ libros: v })}
              className={`flex-1 py-1.5 rounded-xl text-sm font-black uppercase border ${valor.libros === v
                ? (v === 'ok' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-red-600 text-white border-red-600')
                : 'bg-white text-gray-500 border-gray-200'}`}>{v}</button>
          ))}
        </div>
        <FotoComprobante opcional={!FOTOS_RECEPCION_OBLIGATORIAS} etiqueta="Foto de los libros" ariaLabel={`Foto de los libros${s}`} url={valor.libros_foto} onChange={(libros_foto) => pon({ libros_foto })} />
      </div>
    </div>
  );
}
