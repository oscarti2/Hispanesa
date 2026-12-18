import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Pencil, Check, X, Truck } from 'lucide-react';
import { logisticaApi, type Transportista } from '../../services/logisticaApi';

// Alta, renombrado y activación de transportistas. Solo lo ve quien puede gestionarlos;
// el servidor y las reglas lo vuelven a comprobar. No se borran: se desactivan.
export default function TransportistasPanel({ puedeGestionar }: { puedeGestionar: boolean }) {
  const [lista, setLista] = useState<Transportista[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [nuevo, setNuevo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);

  const cargar = async () => {
    setCargando(true);
    try {
      setLista(await logisticaApi.listarTransportistas());
      setError('');
    } catch (e: any) {
      setError(e.message || 'No se han podido cargar los transportistas.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  const accion = async (fn: () => Promise<any>) => {
    setGuardando(true);
    setError('');
    try {
      await fn();
      await cargar();
      return true;
    } catch (e: any) {
      setError(e.message || 'No se ha podido guardar.');
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevo.trim()) return;
    if (await accion(() => logisticaApi.crearTransportista(nuevo))) setNuevo('');
  };

  const renombrar = async () => {
    if (!editando) return;
    if (await accion(() => logisticaApi.editarTransportista(editando.id, { nombre: editando.nombre }))) setEditando(null);
  };

  return (
    <div className="card space-y-4" data-testid="panel-transportistas">
      <div className="flex items-center gap-2">
        <Truck size={18} className="text-toyota-red" />
        <h3 className="text-sm font-black uppercase text-gray-700">Transportistas</h3>
      </div>

      {puedeGestionar && (
        <form onSubmit={crear} className="flex flex-wrap items-center gap-2">
          <input
            className="input-field bg-white flex-1 min-w-[200px]"
            placeholder="Nombre del transportista"
            aria-label="Nombre del nuevo transportista"
            value={nuevo}
            maxLength={80}
            onChange={(e) => setNuevo(e.target.value)}
          />
          <button type="submit" className="btn-primary !py-2 !px-4 text-xs flex items-center gap-1" disabled={guardando || !nuevo.trim()}>
            {guardando ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Añadir
          </button>
        </form>
      )}

      {error && <p className="text-xs font-bold text-red-600" role="alert">{error}</p>}

      {cargando ? (
        <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Cargando transportistas...</div>
      ) : lista.length === 0 ? (
        <p className="text-sm text-gray-400 italic">Todavía no hay transportistas.</p>
      ) : (
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
          {lista.map((t) => (
            <li key={t.id} className="flex items-center gap-3 p-3 text-sm">
              {editando?.id === t.id ? (
                <>
                  <input
                    className="input-field bg-white flex-1"
                    aria-label={`Nuevo nombre de ${t.nombre}`}
                    value={editando.nombre}
                    maxLength={80}
                    autoFocus
                    onChange={(e) => setEditando({ id: t.id, nombre: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') renombrar(); if (e.key === 'Escape') setEditando(null); }}
                  />
                  <button type="button" onClick={renombrar} disabled={guardando} className="text-emerald-600" title="Guardar" aria-label="Guardar nombre"><Check size={16} /></button>
                  <button type="button" onClick={() => setEditando(null)} className="text-gray-400" title="Cancelar" aria-label="Cancelar"><X size={16} /></button>
                </>
              ) : (
                <>
                  <span className={`flex-1 font-bold ${t.activo ? 'text-gray-800' : 'text-gray-400 line-through'}`}>{t.nombre}</span>
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${t.activo ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    {t.activo ? 'Activo' : 'Inactivo'}
                  </span>
                  {puedeGestionar && (
                    <>
                      <button type="button" onClick={() => setEditando({ id: t.id, nombre: t.nombre })} className="text-gray-400 hover:text-gray-700" title="Cambiar nombre" aria-label={`Cambiar nombre de ${t.nombre}`}>
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={guardando}
                        onClick={() => accion(() => logisticaApi.editarTransportista(t.id, { activo: !t.activo }))}
                        className="btn-secondary !py-1 !px-2 text-[11px]"
                      >
                        {t.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
