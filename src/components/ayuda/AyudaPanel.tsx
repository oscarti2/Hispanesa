// Panel de la Ayuda: índice, buscador, contenido del manual con sus capturas y novedades.
// Se carga solo al abrir la Ayuda (React.lazy), con el contenido del manual dentro de su propio fichero.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import { X, Search, BookOpen, ChevronRight, Sparkles, Users } from 'lucide-react';
import {
  cargarManual, filtrarPorRol, buscar, buscarSeccion, novedadesDesde, claveAyudaVista, Capitulo,
} from '../../manual/manual';

const FICHEROS = import.meta.glob('../../manual/contenido/[0-9]*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const MANUAL = cargarManual(FICHEROS);

// Recuadros «> **Ejemplo** · …», «> **Consejo** · …», «> **Importante** · …»
const CLASES_RECUADRO: Record<string, string> = {
  Ejemplo: 'ayuda-ejemplo', Consejo: 'ayuda-consejo', Importante: 'ayuda-importante',
};

function aHtml(md: string): string {
  let html = marked.parse(md, { async: false, gfm: true }) as string;
  html = html.replace(/<blockquote>\s*<p><strong>(Ejemplo|Consejo|Importante)<\/strong>/g, (_m, t) => `<blockquote class="${CLASES_RECUADRO[t]}"><p><strong>${t}</strong>`);
  html = html.replace(/<img /g, '<img loading="lazy" decoding="async" ');
  html = html.replace(/<table>/g, '<div class="ayuda-tabla"><table>').replace(/<\/table>/g, '</table></div>');
  html = html.replace(/<a href="(https?:[^"]+)"/g, '<a href="$1" target="_blank" rel="noopener noreferrer"');
  return html;
}

interface Props {
  destino?: string;
  rolesUsuario: string[];
  uid: string;
  fechaVista: string | null;
  ultimaActualizacion: string;
  onCerrar: () => void;
}

export default function AyudaPanel({ destino, rolesUsuario, uid, fechaVista, ultimaActualizacion, onCerrar }: Props) {
  const [verTodo, setVerTodo] = useState(false);
  const [consulta, setConsulta] = useState('');
  const [imagen, setImagen] = useState<{ src: string; alt: string } | null>(null);
  const contenidoRef = useRef<HTMLDivElement>(null);

  const capitulos = useMemo(() => filtrarPorRol(MANUAL, verTodo ? null : rolesUsuario), [verTodo, rolesUsuario]);
  const novedades = useMemo(() => novedadesDesde(MANUAL, fechaVista), [fechaVista]);

  // Capítulo y apartado inicial: el del botón «?» (aunque no sea de su rol) o la portada
  const inicial = useMemo(() => (destino ? buscarSeccion(MANUAL, destino) : null), [destino]);
  const [capId, setCapId] = useState<string>(() => inicial?.capitulo.id || capitulos[0]?.id || 'portada');
  const [irA, setIrA] = useState<string | undefined>(inicial?.seccion?.id);

  // Si el destino no es de su rol, se enseña todo el manual para poder verlo
  useEffect(() => {
    if (inicial && !filtrarPorRol(MANUAL, rolesUsuario).some((c) => c.id === inicial.capitulo.id && (!inicial.seccion || c.secciones.some((s) => s.id === inicial.seccion!.id)))) setVerTodo(true);
  }, [inicial, rolesUsuario]);

  // Marcar como vistas las novedades
  useEffect(() => {
    if (!uid || !ultimaActualizacion) return;
    try { localStorage.setItem(claveAyudaVista(uid), ultimaActualizacion); } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new Event('ayuda:vista'));
  }, [uid, ultimaActualizacion]);

  // Cerrar con Escape (primero la imagen ampliada)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (imagen) setImagen(null); else onCerrar(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [imagen, onCerrar]);

  const capitulo: Capitulo | undefined = capitulos.find((c) => c.id === capId) || capitulos[0];

  // Ir al apartado pedido una vez pintado
  useEffect(() => {
    const cont = contenidoRef.current;
    if (!cont) return;
    if (irA) {
      const el = cont.querySelector(`[id="${irA}"]`);
      if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('ayuda-destacado'); setTimeout(() => el.classList.remove('ayuda-destacado'), 2200); }
    } else cont.scrollTop = 0;
  }, [capId, irA, verTodo]);

  const ir = (id: string) => {
    const r = buscarSeccion(MANUAL, id);
    if (!r) return;
    if (!capitulos.some((c) => c.id === r.capitulo.id)) setVerTodo(true);
    setConsulta('');
    setCapId(r.capitulo.id);
    setIrA(r.seccion?.id);
  };

  // Enlaces internos (#id) e imágenes ampliables dentro del contenido
  const alPulsar = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const img = t.closest('img') as HTMLImageElement | null;
    if (img) { setImagen({ src: img.src, alt: img.alt }); return; }
    const a = t.closest('a') as HTMLAnchorElement | null;
    const href = a?.getAttribute('href') || '';
    if (href.startsWith('#')) { e.preventDefault(); ir(href.slice(1)); }
  };

  const resultados = useMemo(() => (consulta.trim().length > 1 ? buscar(capitulos, consulta) : []), [capitulos, consulta]);
  const html = useMemo(() => {
    if (!capitulo) return '';
    const partes = [`<h1>${capitulo.titulo}</h1>`];
    if (capitulo.intro) partes.push(aHtml(capitulo.intro));
    for (const s of capitulo.secciones) partes.push(`<section id="${s.id}" class="ayuda-apartado"><h2>${s.titulo}</h2>${aHtml(s.markdown)}</section>`);
    return partes.join('\n');
  }, [capitulo]);

  return (
    <div className="fixed inset-0 z-[200] bg-white flex flex-col" role="dialog" aria-modal="true" aria-label="Ayuda" data-testid="panel-ayuda">
      <style>{ESTILOS}</style>

      {/* Cabecera */}
      <div className="flex items-center gap-3 px-4 md:px-6 py-3 border-b border-gray-200">
        <BookOpen size={20} className="text-toyota-red shrink-0" />
        <h2 className="font-black text-gray-900 text-lg shrink-0">Ayuda</h2>
        <div className="relative flex-1 max-w-xl">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            placeholder="Buscar en la ayuda: reservar, traslado, póliza…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-toyota-red/30"
            aria-label="Buscar en la ayuda"
            autoFocus
          />
        </div>
        <button
          onClick={() => setVerTodo(!verTodo)}
          className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg border ${verTodo ? 'bg-gray-900 text-white border-gray-900' : 'text-gray-600 border-gray-200 hover:bg-gray-50'}`}
          title={verTodo ? 'Mostrar solo lo de mi rol' : 'Ver todo el manual'}
        >
          <Users size={14} /> {verTodo ? 'Solo mi rol' : 'Ver todo el manual'}
        </button>
        <button onClick={onCerrar} className="p-2 rounded-full hover:bg-gray-100 text-gray-500" aria-label="Cerrar la ayuda" title="Cerrar (Esc)">
          <X size={20} />
        </button>
      </div>

      {/* Móvil: capítulo y «ver todo» */}
      <div className="md:hidden flex gap-2 px-4 py-2 border-b border-gray-100">
        <select
          value={capitulo?.id}
          onChange={(e) => { setConsulta(''); setCapId(e.target.value); setIrA(undefined); }}
          className="flex-1 text-sm border border-gray-200 rounded-lg px-2 py-2 bg-white"
          aria-label="Capítulo"
        >
          {capitulos.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
        </select>
        <button onClick={() => setVerTodo(!verTodo)} className="sm:hidden text-xs font-bold px-3 rounded-lg border border-gray-200 text-gray-600">
          {verTodo ? 'Mi rol' : 'Todo'}
        </button>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Índice */}
        <nav className="hidden md:block w-72 shrink-0 border-r border-gray-100 overflow-y-auto py-3" aria-label="Índice de la ayuda">
          {capitulos.map((c) => (
            <div key={c.id}>
              <button
                onClick={() => { setConsulta(''); setCapId(c.id); setIrA(undefined); }}
                className={`w-full text-left px-5 py-1.5 text-sm flex items-center gap-1 ${c.id === capitulo?.id && !consulta ? 'font-black text-toyota-red' : 'text-gray-700 hover:text-gray-900'}`}
              >
                <ChevronRight size={14} className={`shrink-0 transition-transform ${c.id === capitulo?.id ? 'rotate-90' : ''}`} />
                {c.titulo}
              </button>
              {c.id === capitulo?.id && !consulta && c.secciones.length > 1 && (
                <div className="ml-9 mb-1 border-l border-gray-200">
                  {c.secciones.map((s) => (
                    <button key={s.id} onClick={() => ir(s.id)} className="block w-full text-left pl-3 pr-3 py-1 text-xs text-gray-500 hover:text-gray-900">
                      {s.titulo}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* Contenido */}
        <div ref={contenidoRef} className="flex-1 overflow-y-auto" onClick={alPulsar}>
          <div className="max-w-3xl mx-auto px-4 md:px-8 py-6">
            {novedades.length > 0 && !consulta && (
              <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4" data-testid="novedades-ayuda">
                <p className="flex items-center gap-2 font-black text-blue-800 text-sm"><Sparkles size={16} /> Novedades en la ayuda</p>
                <ul className="mt-2 space-y-1">
                  {novedades.map((n) => (
                    <li key={n.id}>
                      <button onClick={() => ir(n.id)} className="text-sm text-blue-700 underline">{n.titulo}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {consulta.trim().length > 1 ? (
              <div>
                <p className="text-sm text-gray-500 mb-4">{resultados.length ? `${resultados.length} resultado(s) para «${consulta}»` : `No hay resultados para «${consulta}». Prueba con otra palabra${verTodo ? '' : ' o pulsa «Ver todo el manual»'}.`}</p>
                <ul className="space-y-3">
                  {resultados.map((r) => (
                    <li key={r.seccion.id}>
                      <button onClick={() => ir(r.seccion.id)} className="w-full text-left p-3 rounded-xl border border-gray-200 hover:border-toyota-red/40 hover:bg-gray-50">
                        <span className="block text-xs font-bold text-gray-400 uppercase tracking-wide">{r.capitulo.titulo}</span>
                        <span className="block font-bold text-gray-900">{r.seccion.titulo}</span>
                        <span className="block text-sm text-gray-500 mt-1">{r.fragmento}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <article className="ayuda-contenido" dangerouslySetInnerHTML={{ __html: html }} />
            )}
          </div>
        </div>
      </div>

      {/* Imagen ampliada */}
      {imagen && (
        <div className="fixed inset-0 z-[210] bg-black/85 flex items-center justify-center p-4 cursor-zoom-out" onClick={() => setImagen(null)} role="dialog" aria-label={imagen.alt}>
          <img src={imagen.src} alt={imagen.alt} className="max-w-full max-h-full rounded-lg shadow-2xl" />
          <button className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white" aria-label="Cerrar imagen"><X size={22} /></button>
        </div>
      )}
    </div>
  );
}

const ESTILOS = `
.ayuda-contenido { color: #1f2937; font-size: 15px; line-height: 1.65; }
.ayuda-contenido h1 { font-size: 26px; font-weight: 900; color: #111827; margin: 0 0 12px; }
.ayuda-contenido h2 { font-size: 19px; font-weight: 800; color: #111827; margin: 0 0 10px; }
.ayuda-contenido .ayuda-apartado { padding: 18px 0 8px; border-top: 1px solid #f1f5f9; scroll-margin-top: 12px; border-radius: 10px; transition: background .6s; }
.ayuda-contenido .ayuda-destacado { background: #fef9c3; }
.ayuda-contenido p { margin: 8px 0; }
.ayuda-contenido ul, .ayuda-contenido ol { margin: 8px 0; padding-left: 22px; }
.ayuda-contenido ul { list-style: disc; } .ayuda-contenido ol { list-style: decimal; }
.ayuda-contenido li { margin: 4px 0; }
.ayuda-contenido a { color: #dc2626; text-decoration: underline; }
.ayuda-contenido strong { font-weight: 700; color: #111827; }
.ayuda-contenido code { background: #f3f4f6; padding: 1px 5px; border-radius: 4px; font-size: 13px; }
.ayuda-contenido img { display: block; max-width: 100%; margin: 12px 0; border: 1px solid #e5e7eb; border-radius: 10px; cursor: zoom-in; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
.ayuda-contenido .ayuda-tabla { overflow-x: auto; margin: 12px 0; }
.ayuda-contenido table { border-collapse: collapse; width: 100%; font-size: 13.5px; }
.ayuda-contenido th, .ayuda-contenido td { border: 1px solid #e5e7eb; padding: 6px 9px; text-align: left; vertical-align: top; }
.ayuda-contenido th { background: #f9fafb; font-weight: 700; }
.ayuda-contenido blockquote { margin: 12px 0; padding: 10px 14px; border-radius: 10px; border: 1px solid #e5e7eb; background: #f9fafb; }
.ayuda-contenido blockquote p { margin: 4px 0; }
.ayuda-contenido .ayuda-ejemplo { background: #f0fdf4; border-color: #bbf7d0; }
.ayuda-contenido .ayuda-ejemplo > p:first-child > strong:first-child { color: #15803d; }
.ayuda-contenido .ayuda-consejo { background: #eff6ff; border-color: #bfdbfe; }
.ayuda-contenido .ayuda-consejo > p:first-child > strong:first-child { color: #1d4ed8; }
.ayuda-contenido .ayuda-importante { background: #fff7ed; border-color: #fed7aa; }
.ayuda-contenido .ayuda-importante > p:first-child > strong:first-child { color: #c2410c; }
`;
