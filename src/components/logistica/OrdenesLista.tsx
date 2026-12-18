import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import MultiSelectFilter from '../MultiSelectFilter';
import { FilasOrden, TarjetaOrden, COLUMNAS_LINEA_1 } from './OrdenFila';
import { ErrorCaja } from './ui';
import { logisticaApi, type OrdenTransporte, type VistaOrdenes } from '../../services/logisticaApi';
import { MOTIVOS_TRANSPORTE, normalizarMatricula } from '../../lib/logistica';

const SIN_ASIGNAR = '__sin_asignar__';

const unicos = (valores: (string | undefined)[]) =>
  Array.from(new Set(valores.map((v) => (v || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));

// Órdenes de una vista con búsqueda por matrícula y filtros, con el formato de la tabla de Pólizas.
// selector: los botones de vista (Pendientes / Realizados…) que se pintan al principio de la barra.
export default function OrdenesLista({ vista, recarga, busquedaInicial = '', selector, onAbrir }: {
  vista: VistaOrdenes; recarga: number; busquedaInicial?: string; selector?: React.ReactNode; onAbrir?: (id: string) => void;
}) {
  const [ordenes, setOrdenes] = useState<OrdenTransporte[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  // Filtros como los de Stock: selección múltiple con modo exclusión
  const [motivos, setMotivos] = useState<string[]>([]);
  const [excluirMotivos, setExcluirMotivos] = useState(false);
  const [destinosSel, setDestinosSel] = useState<string[]>([]);
  const [excluirDestinos, setExcluirDestinos] = useState(false);
  const [transportistasSel, setTransportistasSel] = useState<string[]>([]);
  const [excluirTransportistas, setExcluirTransportistas] = useState(false);

  useEffect(() => { setBusqueda(busquedaInicial); }, [busquedaInicial]);

  useEffect(() => {
    let vivo = true;
    setOrdenes(null);
    logisticaApi.listarOrdenes(vista)
      .then((l) => { if (vivo) { setOrdenes(l); setError(null); } })
      .catch((e) => { if (vivo) { setOrdenes([]); setError(e.message || 'No se han podido cargar las órdenes.'); } });
    return () => { vivo = false; };
  }, [vista, recarga]);

  const destinos = useMemo(() => unicos((ordenes || []).map((o) => o.ubicacion_destino)), [ordenes]);
  const transportistas = useMemo(() => unicos((ordenes || []).map((o) => o.transportista_nombre)), [ordenes]);

  const cumple = (valor: string, sel: string[], excluir: boolean) =>
    sel.length === 0 || (excluir ? !sel.includes(valor) : sel.includes(valor));

  const listado = useMemo(() => {
    const m = normalizarMatricula(busqueda);
    return (ordenes || []).filter((o) =>
      (!m || normalizarMatricula(o.matricula).includes(m)) &&
      cumple(o.motivo, motivos, excluirMotivos) &&
      cumple(o.ubicacion_destino, destinosSel, excluirDestinos) &&
      cumple(o.transportista_nombre || SIN_ASIGNAR, transportistasSel, excluirTransportistas),
    );
  }, [ordenes, busqueda, motivos, excluirMotivos, destinosSel, excluirDestinos, transportistasSel, excluirTransportistas]);

  const hayFiltros = !!busqueda.trim() || motivos.length > 0 || destinosSel.length > 0 || transportistasSel.length > 0;
  const limpiar = () => {
    setBusqueda('');
    setMotivos([]); setExcluirMotivos(false);
    setDestinosSel([]); setExcluirDestinos(false);
    setTransportistasSel([]); setExcluirTransportistas(false);
  };

  const vacio = (ordenes || []).length === 0
    ? (vista === 'pendientes' ? 'No hay órdenes pendientes. Pide un traslado con "Nueva orden".' : 'No hay órdenes en esta vista.')
    : 'No hay órdenes con estos filtros.';

  return (
    <div className="space-y-4">
      {selector && <div className="flex flex-wrap items-center gap-2">{selector}</div>}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3" data-testid="logistica-filtros">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:max-w-xs">
            <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">Matrícula</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <input type="text" className="input-field py-1.5 pl-8" placeholder="Buscar por matrícula..." aria-label="Buscar matrícula"
                value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </div>
          </div>
          {hayFiltros && (
            <button type="button" onClick={limpiar}
              className="px-3 py-2 rounded-xl text-xs font-bold text-gray-500 hover:text-toyota-red hover:bg-red-50/60 transition cursor-pointer flex items-center gap-1">
              <X size={13} /><span>Limpiar filtros</span>
            </button>
          )}
        </div>
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
          <MultiSelectFilter label="Motivo" options={MOTIVOS_TRANSPORTE.map((x) => ({ value: x.valor, label: x.etiqueta }))}
            selected={motivos} onChange={setMotivos} exclude={excluirMotivos} onExcludeChange={setExcluirMotivos} />
          <MultiSelectFilter label="Destino" options={destinos.map((d) => ({ value: d, label: d }))}
            selected={destinosSel} onChange={setDestinosSel} exclude={excluirDestinos} onExcludeChange={setExcluirDestinos} />
          <MultiSelectFilter label="Transportista"
            options={[...(vista === 'pendientes' ? [{ value: SIN_ASIGNAR, label: 'Sin asignar' }] : []), ...transportistas.map((t) => ({ value: t, label: t }))]}
            selected={transportistasSel} onChange={setTransportistasSel} exclude={excluirTransportistas} onExcludeChange={setExcluirTransportistas} />
        </div>
      </div>

      <ErrorCaja error={error} />

      {ordenes === null ? (
        <div className="py-16 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={28} /></div>
      ) : listado.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center text-sm text-gray-400">{vacio}</div>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto bg-white rounded-2xl border border-gray-100 shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-[10px] uppercase text-gray-500">
                <tr>{COLUMNAS_LINEA_1.map((c) => <th key={c} className="p-3 text-left">{c}</th>)}</tr>
              </thead>
              {listado.map((o) => <FilasOrden key={o.id} orden={o} onAbrir={onAbrir} />)}
            </table>
          </div>
          <ul className="md:hidden space-y-2">
            {listado.map((o) => <TarjetaOrden key={o.id} orden={o} onAbrir={onAbrir} />)}
          </ul>
          <p className="text-[11px] font-bold text-gray-400">{listado.length} de {(ordenes || []).length} órdenes</p>
        </>
      )}
    </div>
  );
}
