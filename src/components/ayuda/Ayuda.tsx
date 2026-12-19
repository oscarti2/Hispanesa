// Ayuda integrada: icono de la cabecera, botones «?» por pantalla y el panel (cargado solo al abrirlo).
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { HelpCircle, Loader2 } from 'lucide-react';
import historialRaw from '../../manual/contenido/20-historial.md?raw';
import { claveAyudaVista, ultimaFechaHistorial, rolesDeUsuario } from '../../manual/manual';
import { AYUDA_PANTALLAS, PantallaAyuda } from '../../manual/pantallas';

const AyudaPanel = lazy(() => import('./AyudaPanel'));

const EVENTO = 'ayuda:abrir';
export const ULTIMA_ACTUALIZACION_AYUDA = ultimaFechaHistorial(historialRaw);

/** Abre la Ayuda en un apartado (id estable) o en el inicio. */
export function abrirAyuda(id?: string) {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { id } }));
}

interface UsuarioAyuda { id?: string; role?: string; base_role?: string | null; responsable_logistico?: boolean }

const fechaVista = (uid?: string) => {
  if (!uid) return null;
  try { return localStorage.getItem(claveAyudaVista(uid)); } catch { return null; }
};

/** Icono «?» de la cabecera, con un punto si hay novedades desde la última visita. */
export function IconoAyudaCabecera({ usuario }: { usuario: UsuarioAyuda | null }) {
  const [vista, setVista] = useState(() => fechaVista(usuario?.id));
  useEffect(() => {
    setVista(fechaVista(usuario?.id));
    const alVer = () => setVista(fechaVista(usuario?.id));
    window.addEventListener('ayuda:vista', alVer);
    return () => window.removeEventListener('ayuda:vista', alVer);
  }, [usuario?.id]);
  const hayNovedades = !!ULTIMA_ACTUALIZACION_AYUDA && (!vista || vista < ULTIMA_ACTUALIZACION_AYUDA);
  return (
    <button
      type="button"
      onClick={() => abrirAyuda()}
      className="relative p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors active:scale-95"
      title={hayNovedades ? 'Ayuda · hay novedades' : 'Ayuda'}
      aria-label="Ayuda"
      data-testid="boton-ayuda"
    >
      <HelpCircle size={20} />
      {hayNovedades && <span className="absolute top-0.5 right-0.5 w-2 h-2 bg-blue-500 rounded-full" data-testid="ayuda-novedades" />}
    </button>
  );
}

/** Botón «?» junto al título de una pantalla: abre la Ayuda en su tarea. */
export function BotonAyuda({ pantalla, className = '' }: { pantalla: PantallaAyuda; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); abrirAyuda(AYUDA_PANTALLAS[pantalla]); }}
      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors shrink-0 ${className}`}
      title="Ayuda de esta pantalla"
      aria-label="Ayuda de esta pantalla"
      data-ayuda={pantalla}
    >
      <HelpCircle size={16} />
    </button>
  );
}

/** Escucha las peticiones de abrir la Ayuda y monta el panel. Solo se usa con sesión iniciada. */
export function AyudaHost({ usuario }: { usuario: UsuarioAyuda | null }) {
  const [abierta, setAbierta] = useState<{ id?: string; n: number } | null>(null);
  useEffect(() => {
    const alAbrir = (e: Event) => setAbierta({ id: (e as CustomEvent).detail?.id, n: Date.now() });
    window.addEventListener(EVENTO, alAbrir);
    return () => window.removeEventListener(EVENTO, alAbrir);
  }, []);
  if (!abierta || !usuario) return null;
  const cerrar = () => setAbierta(null);
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[200] bg-white/80 flex items-center justify-center">
          <Loader2 className="animate-spin text-gray-400" size={28} />
        </div>
      }
    >
      <AyudaPanel
        key={abierta.n}
        destino={abierta.id}
        rolesUsuario={rolesDeUsuario(usuario)}
        uid={usuario.id || ''}
        fechaVista={fechaVista(usuario.id)}
        ultimaActualizacion={ULTIMA_ACTUALIZACION_AYUDA}
        onCerrar={cerrar}
      />
    </Suspense>
  );
}
