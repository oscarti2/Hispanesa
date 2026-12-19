import React, { useEffect, useState } from 'react';
import { ClipboardList, CheckCircle2, Truck, Plus, RefreshCw, XCircle, Route } from 'lucide-react';
import TransportistasPanel from './logistica/TransportistasPanel';
import OrdenesLista from './logistica/OrdenesLista';
import NuevaOrdenModal from './logistica/NuevaOrdenModal';
import DetalleOrdenModal from './logistica/DetalleOrdenModal';
import DetalleViajeModal from './logistica/DetalleViajeModal';
import ViajesPanel from './logistica/ViajesPanel';
import { esResponsableLogistico, puedeCrearOrden, type UsuarioLogistica } from '../lib/logistica';
import type { VistaOrdenes } from '../services/logisticaApi';
import { BotonAyuda } from './ayuda/Ayuda';

type Vista = VistaOrdenes | 'viajes' | 'transportistas';

// Pestaña Logística: órdenes de transporte de coches propios entre ubicaciones.
// Mismo formato que Pólizas: cabecera con título y botones, barra de vistas y filtros, y tabla.
// abrirOrdenId: orden que abrir al entrar (por ejemplo, desde una notificación de la campana)
export default function LogisticaModule({ usuario, abrirOrdenId, onOrdenAbierta }: {
  usuario: UsuarioLogistica & { id?: string; username?: string };
  abrirOrdenId?: string | null;
  onOrdenAbierta?: () => void;
}) {
  const responsable = esResponsableLogistico(usuario);
  const [vista, setVista] = useState<Vista>('pendientes');
  const [nueva, setNueva] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  const [aviso, setAviso] = useState('');
  const [ordenAbierta, setOrdenAbierta] = useState<string | null>(null);
  const [viajeAbierto, setViajeAbierto] = useState<string | null>(null);
  const alCambiar = (m: string) => { setAviso(m); setRecarga((n) => n + 1); };

  useEffect(() => {
    if (abrirOrdenId) {
      setOrdenAbierta(abrirOrdenId);
      onOrdenAbierta?.();
    }
  }, [abrirOrdenId]);

  const vistas: [Vista, string, any][] = [
    ['pendientes', 'Pendientes', ClipboardList],
    ['recibidas', 'Realizados', CheckCircle2],
    ['canceladas', 'Canceladas', XCircle],
    ['viajes', 'Viajes', Route],
    ...(responsable ? [['transportistas', 'Transportistas', Truck] as [Vista, string, any]] : []),
  ];

  const selector = (
    <div className="flex bg-gray-100 p-1 rounded-xl" role="tablist" aria-label="Vistas de Logística">
      {vistas.map(([v, t, Icono]) => (
        <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)}
          className={`px-3 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1 ${vista === v ? 'bg-white text-toyota-red shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
          <Icono size={14} /> {t}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="modulo-logistica">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title mb-0 flex items-center gap-1.5">Logística <BotonAyuda pantalla="logistica" /></h2>
          <p className="text-[11px] text-gray-500 font-medium mt-1">Órdenes de transporte de coches propios entre ubicaciones.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setRecarga((n) => n + 1)} className="btn-secondary py-1.5 text-xs flex items-center gap-1.5" title="Recargar"><RefreshCw size={14} /></button>
          {puedeCrearOrden(usuario) && (
            <button onClick={() => { setNueva(true); setAviso(''); }} className="btn-primary py-1.5 text-xs flex items-center gap-1.5">
              <Plus size={14} /> Nueva orden
            </button>
          )}
        </div>
      </div>

      {aviso && <div className="p-3 bg-emerald-50 text-emerald-800 text-sm rounded-xl font-bold border border-emerald-200" role="status">{aviso}</div>}

      {vista === 'transportistas' && responsable ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">{selector}</div>
          <TransportistasPanel puedeGestionar={responsable} />
        </div>
      ) : vista === 'viajes' ? (
        <ViajesPanel recarga={recarga} selector={selector} onAbrir={setViajeAbierto} />
      ) : (
        <OrdenesLista
          vista={vista as VistaOrdenes}
          recarga={recarga}
          busquedaInicial={vista === 'pendientes' ? busqueda : ''}
          selector={selector}
          onAbrir={setOrdenAbierta}
        />
      )}

      {ordenAbierta && (
        <DetalleOrdenModal
          ordenId={ordenAbierta}
          usuario={usuario}
          onClose={() => setOrdenAbierta(null)}
          onCambio={alCambiar}
          onAbrirViaje={(id) => { setOrdenAbierta(null); setViajeAbierto(id); }}
        />
      )}

      {viajeAbierto && (
        <DetalleViajeModal
          viajeId={viajeAbierto}
          usuario={usuario}
          onClose={() => setViajeAbierto(null)}
          onCambio={alCambiar}
          onAbrirOrden={(id) => { setViajeAbierto(null); setOrdenAbierta(id); }}
          onAbrirViaje={setViajeAbierto}
        />
      )}

      {nueva && (
        <NuevaOrdenModal
          nombreUsuario={usuario.username || ''}
          responsable={responsable}
          onClose={() => setNueva(false)}
          onCreada={(o, avisoViaje) => {
            setNueva(false);
            setVista('pendientes');
            setBusqueda('');
            setRecarga((n) => n + 1);
            setAviso(avisoViaje || `Orden creada para ${o.matricula}: de ${o.ubicacion_origen || 'sin ubicación'} a ${o.ubicacion_destino}${o.viaje_numero ? `, en el viaje ${o.viaje_numero}` : ''}.`);
          }}
          onVerPendiente={(m) => {
            setNueva(false);
            setVista('pendientes');
            setBusqueda(m);
          }}
        />
      )}
    </div>
  );
}
