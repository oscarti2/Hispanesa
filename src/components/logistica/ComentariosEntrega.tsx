import React, { useState } from 'react';
import { FileText, KeyRound, ClipboardCheck, Package, Loader2, Send } from 'lucide-react';
import { ErrorCaja } from './ui';
import type { ComentarioEntrega, DatosComentario } from '../../services/logisticaApi';
import { msDeFecha } from '../../lib/logistica';

const fechaHora = (iso?: string | null) => {
  const ms = msDeFecha(iso);
  if (ms === null) return '';
  return new Date(ms).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const CHIP = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold';

// Lo que se entrega con el coche, en etiquetas
export function EtiquetasEntrega({ c }: { c: DatosComentario }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {c.documentacion && <span className={`${CHIP} bg-blue-50 text-blue-700 border-blue-200`}><FileText size={11} /> Documentación</span>}
      {c.llaves && <span className={`${CHIP} bg-amber-50 text-amber-700 border-amber-200`}><KeyRound size={11} /> Llaves: {c.llaves_num}</span>}
      {c.ficha_tecnica && <span className={`${CHIP} bg-emerald-50 text-emerald-700 border-emerald-200`}><ClipboardCheck size={11} /> Ficha técnica</span>}
      {c.otros && <span className={`${CHIP} bg-gray-50 text-gray-700 border-gray-200`}><Package size={11} /> Otros</span>}
    </span>
  );
}

const VACIO: DatosComentario = { texto: '', documentacion: false, llaves: false, llaves_num: null, ficha_tecnica: false, otros: false };

// Comentarios de entrega: lista (solo se añaden) y formulario cuando la orden admite comentarios.
export default function ComentariosEntrega({ comentarios, puedeComentar, aviso, onEnviar }: {
  comentarios: ComentarioEntrega[];
  puedeComentar: boolean;
  aviso?: string;
  onEnviar: (datos: DatosComentario) => Promise<void>;
}) {
  const [datos, setDatos] = useState<DatosComentario>(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const casilla = (campo: 'documentacion' | 'llaves' | 'ficha_tecnica' | 'otros', etiqueta: string, Icono: any) => (
    <label className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer select-none transition ${datos[campo] ? 'bg-red-50 border-red-200 text-toyota-red' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
      <input type="checkbox" className="sr-only" checked={datos[campo]} aria-label={etiqueta}
        onChange={(e) => setDatos((d) => ({ ...d, [campo]: e.target.checked, ...(campo === 'llaves' ? { llaves_num: e.target.checked ? d.llaves_num ?? 1 : null } : {}) }))} />
      <Icono size={14} /> {etiqueta}
    </label>
  );

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const hayAlgo = datos.texto.trim() || datos.documentacion || datos.llaves || datos.ficha_tecnica || datos.otros;
    if (!hayAlgo) return setError('Escribe un comentario o marca lo que se entrega.');
    if (datos.otros && !datos.texto.trim()) return setError('Con «Otros», explica en el comentario qué se entrega.');
    if (datos.llaves && !(Number.isInteger(datos.llaves_num) && datos.llaves_num! >= 1)) return setError('Indica cuántas llaves.');
    setGuardando(true);
    setError(null);
    try {
      await onEnviar({ ...datos, texto: datos.texto.trim() });
      setDatos(VACIO);
    } catch (ex: any) {
      setError(ex.message || 'No se ha podido guardar el comentario.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-3">
      {comentarios.length === 0 ? (
        <p className="text-sm text-gray-400">{aviso || 'Todavía no hay comentarios de entrega.'}</p>
      ) : (
        <ul className="space-y-2">
          {comentarios.map((c) => (
            <li key={c.id} className="p-3 bg-white rounded-xl border border-gray-100 space-y-1.5" data-testid="comentario-entrega">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-gray-800">{c.nombre}</span>
                <span className="text-gray-400">{fechaHora(c.fecha)}</span>
              </div>
              <EtiquetasEntrega c={c} />
              {c.texto && <p className="text-sm text-gray-700 whitespace-pre-wrap">{c.texto}</p>}
            </li>
          ))}
        </ul>
      )}

      {puedeComentar && (
        <form onSubmit={enviar} className="p-3 bg-white rounded-xl border border-gray-200 space-y-3" aria-label="Nuevo comentario de entrega">
          <ErrorCaja error={error} />
          <div className="flex flex-wrap items-center gap-2">
            {casilla('documentacion', 'Documentación', FileText)}
            {casilla('llaves', 'Llaves', KeyRound)}
            {datos.llaves && (
              <input type="number" min={1} max={20} className="input-field bg-white text-sm py-1.5 w-20" aria-label="Número de llaves"
                value={datos.llaves_num ?? ''} onChange={(e) => setDatos((d) => ({ ...d, llaves_num: e.target.value === '' ? null : parseInt(e.target.value, 10) }))} />
            )}
            {casilla('ficha_tecnica', 'Ficha técnica', ClipboardCheck)}
            {casilla('otros', 'Otros', Package)}
          </div>
          <textarea className="input-field bg-white text-sm py-1.5 min-h-[60px]" maxLength={1000} placeholder="Comentario para la entrega…"
            aria-label="Comentario de entrega" value={datos.texto} onChange={(e) => setDatos((d) => ({ ...d, texto: e.target.value }))} />
          <div className="flex justify-end">
            <button type="submit" disabled={guardando} className="btn-primary py-1.5 text-xs flex items-center gap-1.5">
              {guardando ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />} Añadir comentario
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
