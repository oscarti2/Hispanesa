import React, { useEffect, useState } from 'react';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { AsignacionPoliza, hoyISO } from '../lib/insurance';
import { segurosApi } from '../services/segurosApi';
import { EVENTO_AVISO_POLIZA } from '../services/polizaAviso';

const fmt = (iso: string) => iso ? iso.split('-').reverse().join('/') : '';

export default function AvisoPoliza({ canManage }: { canManage: boolean }) {
  const [asignacion, setAsignacion] = useState<AsignacionPoliza | null>(null);
  const [hasta, setHasta] = useState(hoyISO());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onAviso = (e: Event) => {
      setAsignacion((e as CustomEvent<AsignacionPoliza>).detail);
      setHasta(hoyISO());
      setError('');
    };
    window.addEventListener(EVENTO_AVISO_POLIZA, onAviso);
    return () => window.removeEventListener(EVENTO_AVISO_POLIZA, onAviso);
  }, []);

  if (!asignacion) return null;

  const quitar = async () => {
    setGuardando(true);
    setError('');
    try {
      await segurosApi.desasignar(asignacion.poliza_id, { hasta, motivo: 'puesta_en_venta' });
      setAsignacion(null);
    } catch (e: any) {
      setError(e.message || 'No se pudo quitar la póliza.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="rounded-xl bg-amber-100 p-2 text-amber-600"><ShieldAlert size={22} /></div>
          <h3 className="text-lg font-black text-gray-800">Este coche tiene seguro</h3>
        </div>
        <p className="text-sm text-gray-600 mb-4">
          <b>{asignacion.matricula}</b> {asignacion.marca_modelo} ha pasado a venta y tiene asignada la póliza{' '}
          <b>{asignacion.numero_poliza}</b> de <b>{asignacion.compania}</b> desde el {fmt(asignacion.desde)}.
        </p>
        {canManage ? (
          <>
            <label className="block text-xs font-bold text-gray-500 mb-1">Quitar la póliza con fecha</label>
            <input type="date" value={hasta} min={asignacion.desde} onChange={e => setHasta(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm mb-2" />
            <p className="text-xs text-gray-400 mb-4">La póliza quedará libre para asignarla a otro coche en uso.</p>
          </>
        ) : (
          <p className="text-sm text-amber-700 bg-amber-50 rounded-xl p-3 mb-4">
            Avisa a quien gestiona los seguros para que quite la póliza de este coche.
          </p>
        )}
        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={() => setAsignacion(null)} disabled={guardando}
            className="rounded-xl px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">
            {canManage ? 'Mantener por ahora' : 'Entendido'}
          </button>
          {canManage && (
            <button onClick={quitar} disabled={guardando || !hasta}
              className="flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50">
              {guardando && <Loader2 size={16} className="animate-spin" />} Quitar póliza
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
