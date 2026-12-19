import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  Download,
  Euro,
  ExternalLink,
  Gauge,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { OfertaRentingGuardada } from '../lib/rentingOfertas';
import { exportarExcel } from '../lib/exportarExcel';
import { formatoMiles } from '../lib/formato';
import { formatStockCardTitle } from '../utils/vehicleFilters';
import {
  Combinacion,
  FILTROS_RENTING_VACIOS,
  FiltrosRenting,
  ORDENES_RENTING,
  OrdenRenting,
  claveCombo,
  columnasExcelRenting,
  combinacionesDe,
  comboDeClave,
  cuotaDe,
  etiquetaCombo,
  filtrarOfertas,
  fotoPortada,
  hayFiltrosRenting,
  opcionesDe,
  ordenarOfertas,
  precioOferta,
  tablaCuotas,
} from '../lib/rentingVista';
import { EstadoCargaRenting, rentingApi } from '../services/rentingApi';
import { BotonAyuda } from './ayuda/Ayuda';

const POR_PAGINA = 10;

const fechaLarga = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const fechaCorta = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '—');
const euros = (n: number | null | undefined, decimales = 0) => (n === null || n === undefined ? '—' : `${formatoMiles(n, decimales)} €`);

function Kpi({
  titulo,
  valor,
  icono,
  colorIcono,
}: {
  titulo: string;
  valor: React.ReactNode;
  icono: React.ReactNode;
  colorIcono: string;
}) {
  return (
    <div className="card flex items-center gap-3.5 border-none shadow-sm bg-gray-50">
      <div className={`p-3 rounded-xl flex-shrink-0 ${colorIcono}`}>{icono}</div>
      <div className="min-w-0">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider leading-tight">{titulo}</p>
        <p className="text-2xl font-bold text-gray-800 leading-tight mt-0.5">{valor}</p>
      </div>
    </div>
  );
}

function SinFoto() {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-gray-300 bg-gray-100">
      <Car size={28} strokeWidth={1.25} />
      <span className="text-[9px] font-bold uppercase mt-0.5">Sin foto</span>
    </div>
  );
}

/** Ficha de una oferta: fotos, datos del coche y cuotas por meses y kilómetros. */
function FichaOferta({ oferta, onCerrar }: { oferta: OfertaRentingGuardada; onCerrar: () => void }) {
  const fotos = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ url: string; label: string }> = [];
    (oferta.fotos || []).forEach((f, idx) => {
      if (f?.url && !seen.has(f.url)) {
        seen.add(f.url);
        list.push({ url: f.url, label: f.label || `Foto ${idx + 1}` });
      }
    });
    return list;
  }, [oferta]);
  const [expandedPhoto, setExpandedPhoto] = useState<string | null>(null);
  const tabla = useMemo(() => tablaCuotas(oferta), [oferta]);
  const precio = precioOferta(oferta);

  const currentLightboxIndex = useMemo(() => {
    if (!expandedPhoto) return -1;
    return fotos.findIndex((f) => f.url === expandedPhoto);
  }, [expandedPhoto, fotos]);

  const handlePrevLightboxPhoto = useCallback(() => {
    if (fotos.length <= 1) return;
    const prevIdx = currentLightboxIndex <= 0 ? fotos.length - 1 : currentLightboxIndex - 1;
    setExpandedPhoto(fotos[prevIdx].url);
  }, [fotos, currentLightboxIndex]);

  const handleNextLightboxPhoto = useCallback(() => {
    if (fotos.length <= 1) return;
    const nextIdx = currentLightboxIndex >= fotos.length - 1 ? 0 : currentLightboxIndex + 1;
    setExpandedPhoto(fotos[nextIdx].url);
  }, [fotos, currentLightboxIndex]);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (expandedPhoto) {
        if (e.key === 'Escape') setExpandedPhoto(null);
        else if (e.key === 'ArrowLeft') handlePrevLightboxPhoto();
        else if (e.key === 'ArrowRight') handleNextLightboxPhoto();
      } else if (e.key === 'Escape') {
        onCerrar();
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [expandedPhoto, onCerrar, handlePrevLightboxPhoto, handleNextLightboxPhoto]);

  const datosPrincipales: Array<[string, string]> = [
    ['Marca', oferta.marca || '—'],
    ['Modelo', oferta.modelo || '—'],
    ['Versión', oferta.version || '—'],
    ['Matrícula', oferta.matricula || '—'],
    ['Bastidor (VIN)', oferta.bastidor || '—'],
    ['Código JATO', oferta.codigo_jato || '—'],
  ];

  const especificaciones: Array<[string, string]> = [
    ['Fecha 1ª Matri', fechaCorta(oferta.fecha_matriculacion)],
    ['Kilómetros', oferta.km === null ? '—' : `${formatoMiles(oferta.km)} km`],
    ['Combustible', oferta.combustible || '—'],
    ['Cambio', oferta.caja_cambios || '—'],
    ['Potencia', oferta.potencia_cv ? `${oferta.potencia_cv} CV${oferta.potencia_kw ? ` · ${oferta.potencia_kw} kW` : ''}` : '—'],
    ['Cilindrada', oferta.cilindrada_cc ? `${formatoMiles(oferta.cilindrada_cc)} cc` : '—'],
    ['Color', oferta.color || '—'],
    ['Segmento', oferta.segmento || '—'],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      data-testid="renting-ficha"
      role="dialog"
      aria-label={`Ficha de ${oferta.marca} ${oferta.modelo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div className="bg-white w-full max-w-2xl max-h-[85vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Cabecera fija (idéntica a AppraisalDetailsModal) */}
        <div className="px-4 py-3 sm:p-4 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
          <div className="flex-1 min-w-0 pr-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
              <h2 className="text-[15px] sm:text-xl font-bold text-gray-900 truncate" title={`${oferta.marca} ${oferta.modelo}`}>
                {oferta.marca} {oferta.modelo}
              </h2>
              <span className="text-[9px] sm:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 bg-sky-100 text-sky-700">
                Renting
              </span>
            </div>
            <p className="text-[11px] sm:text-sm text-toyota-red font-semibold">{oferta.matricula || 'S/M'}</p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            title="Cerrar"
            className="p-1.5 sm:p-2 bg-gray-50 hover:bg-gray-200 sm:bg-transparent rounded-full transition-colors text-gray-600 hover:text-gray-900 flex-shrink-0 cursor-pointer shadow-sm sm:shadow-none border border-gray-100/50 sm:border-transparent"
          >
            <X size={20} className="sm:w-6 sm:h-6" />
          </button>
        </div>

        {/* Contenido vertical con secciones estándar */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. Datos Principales */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-toyota-red">
              <Car size={18} />
              <h3 className="font-bold uppercase text-xs tracking-wider">Datos Principales</h3>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
              {datosPrincipales.map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <p className="text-[10px] text-gray-400 uppercase font-bold">{k}</p>
                  <p className={`text-sm font-semibold text-gray-800 break-words ${k.includes('Bastidor') || k.includes('Matrícula') ? 'font-mono' : ''}`}>{v}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Precio y Cuotas de Renting */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-toyota-red">
                <Euro size={18} />
                <h3 className="font-bold uppercase text-xs tracking-wider">Precio y Cuotas de Renting</h3>
              </div>
              {oferta.enlace && (
                <a href={oferta.enlace} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-toyota-red hover:underline">
                  <ExternalLink size={13} /> Ver ficha en Ayvens
                </a>
              )}
            </div>

            <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-xl px-3.5 py-2.5 border border-gray-100">
                  <p className="text-[10px] font-bold uppercase text-gray-400">PVP</p>
                  <p className="text-base font-black text-gray-900">{euros(oferta.pvp)}</p>
                </div>
                <div className="bg-white rounded-xl px-3.5 py-2.5 border border-gray-100">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Precio final con descuento</p>
                  <p className="text-base font-black text-gray-900">{euros(oferta.precio_final)}</p>
                  {precio !== null && oferta.pvp !== null && oferta.precio_final !== null && oferta.precio_final < oferta.pvp && (
                    <p className="text-[10px] font-bold text-emerald-600 mt-0.5">Ahorro de {euros(oferta.pvp - oferta.precio_final)}</p>
                  )}
                </div>
              </div>

              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-2">Cuotas de renting (€/mes, IVA incluido)</p>
                {tabla.filas.length ? (
                  <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                    <table className="w-full text-sm" data-testid="renting-tabla-cuotas">
                      <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                        <tr>
                          <th className="text-left px-3 py-2">Duración</th>
                          {tabla.kms.map((k) => <th key={k} className="text-right px-3 py-2">{formatoMiles(k)} km/año</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {tabla.filas.map((f) => (
                          <tr key={f.meses} className="border-t border-gray-100">
                            <td className="px-3 py-2 font-bold text-gray-700">{f.meses} meses</td>
                            {tabla.kms.map((k) => (
                              <td key={k} className="px-3 py-2 text-right font-black text-toyota-red">{f.cuotas[k] === undefined ? <span className="text-gray-300 font-normal">—</span> : euros(f.cuotas[k], 2)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 bg-white rounded-xl border border-gray-200 px-3 py-2">Este coche no trae cuotas en el último fichero.</p>
                )}
              </div>
            </div>
          </section>

          {/* 3. Especificaciones Técnicas */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-toyota-red">
              <Gauge size={18} />
              <h3 className="font-bold uppercase text-xs tracking-wider">Especificaciones Técnicas</h3>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
              {especificaciones.map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <p className="text-[10px] text-gray-400 uppercase font-bold">{k}</p>
                  <p className="text-sm font-semibold text-gray-800 break-words">{v}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Fotografías (idéntico al visor de fotos de AppraisalDetailsModal) */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-toyota-red">
              <Camera size={18} />
              <h3 className="font-bold uppercase text-xs tracking-wider">Fotografías {fotos.length > 0 ? `(${fotos.length})` : ''}</h3>
            </div>
            {fotos.length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {fotos.map((foto, idx) => (
                  <button
                    key={`${foto.url}-${idx}`}
                    type="button"
                    onClick={() => setExpandedPhoto(foto.url)}
                    aria-label={`Ampliar ${foto.label}`}
                    className="relative aspect-video rounded-lg overflow-hidden border border-gray-150 bg-gray-100 group cursor-pointer text-left transition-all duration-300"
                  >
                    <img
                      src={foto.url}
                      alt={foto.label}
                      loading="lazy"
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute bottom-0 left-0 w-full bg-black/50 p-1">
                      <p className="text-[8px] text-white truncate font-bold uppercase">{foto.label}</p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="aspect-video max-w-xs rounded-lg overflow-hidden border border-gray-150 bg-gray-100">
                <SinFoto />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Expanded Photo Lightbox Carousel (idéntico a AppraisalDetailsModal) */}
      {expandedPhoto && (
        <div
          data-testid="renting-lightbox"
          role="dialog"
          aria-label={`Visor de fotos de ${oferta.marca} ${oferta.modelo}`}
          className="fixed inset-0 z-[200] bg-black/95 backdrop-blur-md flex flex-col items-center justify-between p-3 sm:p-6 select-none"
          onClick={(e) => {
            e.stopPropagation();
            setExpandedPhoto(null);
          }}
        >
          {/* Top Toolbar */}
          <div
            className="w-full max-w-5xl flex items-center justify-between text-white z-[210] py-2 px-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider bg-white/10 px-3 py-1 rounded-full text-white/90 backdrop-blur-sm border border-white/10">
                {currentLightboxIndex >= 0 ? `${currentLightboxIndex + 1} / ${fotos.length}` : 'Foto'}
              </span>
              {currentLightboxIndex >= 0 && fotos[currentLightboxIndex]?.label && (
                <span className="text-xs font-semibold text-white/80 truncate max-w-[200px] sm:max-w-md">
                  {fotos[currentLightboxIndex].label}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <a
                href={expandedPhoto}
                target="_blank"
                rel="noreferrer"
                download
                className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all cursor-pointer"
                title="Abrir en pestaña nueva"
                aria-label="Abrir en pestaña nueva"
              >
                <ExternalLink size={20} />
              </a>
              <button
                type="button"
                onClick={() => setExpandedPhoto(null)}
                className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all cursor-pointer"
                title="Cerrar (Esc)"
                aria-label="Cerrar visor de fotos"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Main Carousel Area with Left / Right Arrows */}
          <div
            className="relative flex-1 w-full max-w-5xl flex items-center justify-center my-auto min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            {fotos.length > 1 && (
              <button
                type="button"
                onClick={handlePrevLightboxPhoto}
                aria-label="Foto anterior"
                className="absolute left-2 sm:left-4 z-20 p-2.5 sm:p-3.5 rounded-full bg-black/60 hover:bg-white/25 text-white backdrop-blur-md transition-all hover:scale-110 active:scale-95 shadow-2xl border border-white/10 cursor-pointer"
                title="Foto anterior (Flecha izquierda)"
              >
                <ChevronLeft size={24} className="sm:w-7 sm:h-7" />
              </button>
            )}

            <div className="relative max-w-full max-h-[70vh] sm:max-h-[75vh] flex items-center justify-center">
              <img
                key={expandedPhoto}
                src={expandedPhoto}
                alt={currentLightboxIndex >= 0 ? fotos[currentLightboxIndex]?.label : 'Foto ampliada'}
                className="max-w-full max-h-[70vh] sm:max-h-[75vh] object-contain rounded-xl shadow-2xl ring-1 ring-white/10 select-none animate-fade-in"
                referrerPolicy="no-referrer"
              />
            </div>

            {fotos.length > 1 && (
              <button
                type="button"
                onClick={handleNextLightboxPhoto}
                aria-label="Foto siguiente"
                className="absolute right-2 sm:right-4 z-20 p-2.5 sm:p-3.5 rounded-full bg-black/60 hover:bg-white/25 text-white backdrop-blur-md transition-all hover:scale-110 active:scale-95 shadow-2xl border border-white/10 cursor-pointer"
                title="Siguiente foto (Flecha derecha)"
              >
                <ChevronRight size={24} className="sm:w-7 sm:h-7" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnails Strip */}
          {fotos.length > 1 && (
            <div
              className="w-full max-w-4xl overflow-x-auto py-2 px-3 flex items-center justify-start sm:justify-center gap-2 z-[210] scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent"
              onClick={(e) => e.stopPropagation()}
            >
              {fotos.map((foto, index) => {
                const isActive = index === currentLightboxIndex;
                return (
                  <button
                    key={`lightbox-thumb-${foto.url}-${index}`}
                    type="button"
                    onClick={() => setExpandedPhoto(foto.url)}
                    aria-label={`Ver miniatura ${index + 1}`}
                    className={`relative shrink-0 w-12 h-12 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                      isActive
                        ? 'border-toyota-red scale-105 ring-2 ring-toyota-red/50 opacity-100 shadow-lg'
                        : 'border-white/20 opacity-50 hover:opacity-80 hover:border-white/50'
                    }`}
                  >
                    <img
                      src={foto.url}
                      alt={foto.label || `Miniatura ${index + 1}`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Ventana de Renting: ofertas de Ayvens que publicamos (coche, fotos y cuotas por meses y kilómetros). */
export default function RentingModule() {
  const [ofertas, setOfertas] = useState<OfertaRentingGuardada[]>([]);
  const [estado, setEstado] = useState<EstadoCargaRenting | null>(null);
  const [retiradas, setRetiradas] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [trabajando, setTrabajando] = useState<null | 'actualizar' | 'fichero'>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [filtros, setFiltros] = useState<FiltrosRenting>(FILTROS_RENTING_VACIOS);
  const [orden, setOrden] = useState<OrdenRenting>('marca');
  const [claveElegida, setClaveElegida] = useState('');
  const [pagina, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<OfertaRentingGuardada | null>(null);
  const ficheroRef = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await rentingApi.listar();
      setOfertas(r.ofertas || []);
      setRetiradas(r.retiradas || 0);
      setEstado(r.estado || null);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'No se pudieron cargar las ofertas de Renting.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const combos = useMemo(() => combinacionesDe(ofertas), [ofertas]);
  // Combinación con la que se enseña y se ordena la cuota: la elegida o, si no hay, la de más coches
  const combo: Combinacion | undefined = useMemo(() => {
    const elegida = claveElegida ? combos.find((c) => claveCombo(c) === claveElegida) : undefined;
    return elegida || [...combos].sort((a, b) => b.coches - a.coches || a.meses - b.meses || a.km_anio - b.km_anio)[0];
  }, [combos, claveElegida]);

  const lista = useMemo(() => ordenarOfertas(filtrarOfertas(ofertas, filtros, combo), orden, combo), [ofertas, filtros, orden, combo]);
  const marcas = useMemo(() => opcionesDe(ofertas, 'marca'), [ofertas]);
  const combustibles = useMemo(() => opcionesDe(ofertas, 'combustible'), [ofertas]);
  const marcasEnLista = useMemo(() => opcionesDe(lista, 'marca'), [lista]);
  const combosEnLista = useMemo(() => combinacionesDe(lista), [lista]);

  const totalItems = lista.length;
  const totalPages = Math.ceil(totalItems / POR_PAGINA);
  const paginaActual = totalPages > 0 ? Math.min(pagina, totalPages) : 1;
  const paginatedList = useMemo(() => {
    const startIndex = (paginaActual - 1) * POR_PAGINA;
    return lista.slice(startIndex, startIndex + POR_PAGINA);
  }, [lista, paginaActual]);

  const cambiarFiltro = (campo: keyof FiltrosRenting, valor: string) => { setFiltros((f) => ({ ...f, [campo]: valor })); setPagina(1); };

  const ejecutar = async (tipo: 'actualizar' | 'fichero', accion: () => Promise<{ message?: string }>) => {
    setTrabajando(tipo);
    setError(null);
    setAviso(null);
    try {
      const r = await accion();
      setAviso(r.message || 'Carga completada.');
      await cargar();
    } catch (e: any) {
      setError(e?.message || 'No se pudo completar la carga.');
    } finally {
      setTrabajando(null);
    }
  };

  const alElegirFichero = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) ejecutar('fichero', () => rentingApi.subirFichero(f));
    if (ficheroRef.current) ficheroRef.current.value = '';
  };

  const descargarExcel = () => exportarExcel('renting', 'Renting', columnasExcelRenting(combos), lista);

  return (
    <div className="space-y-6" data-testid="renting-modulo">
      {/* Cifras resumen (dinámicas con la selección actual, mismo estilo que el resto de pestañas) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <Kpi
          titulo="Ofertas activas"
          valor={cargando ? <Loader2 size={22} className="animate-spin text-gray-400 mt-1" aria-label="Cargando" /> : lista.length}
          icono={<BarChart2 size={22} />}
          colorIcono="bg-blue-100 text-blue-600"
        />
        <Kpi
          titulo="Marcas"
          valor={cargando ? <Loader2 size={22} className="animate-spin text-gray-400 mt-1" aria-label="Cargando" /> : marcasEnLista.length}
          icono={<Tag size={22} />}
          colorIcono="bg-indigo-100 text-indigo-600"
        />
        <Kpi
          titulo="Combinaciones de cuota"
          valor={cargando ? <Loader2 size={22} className="animate-spin text-gray-400 mt-1" aria-label="Cargando" /> : combosEnLista.length}
          icono={<SlidersHorizontal size={22} />}
          colorIcono="bg-purple-100 text-purple-600"
        />
        <Kpi
          titulo="Retiradas en total"
          valor={retiradas}
          icono={<Layers size={22} />}
          colorIcono="bg-gray-200/70 text-gray-600"
        />
      </div>

      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h2 className="section-title mb-0 flex items-center gap-1.5">Vehículos de Renting <BotonAyuda pantalla="renting" /></h2>
            <button
              type="button"
              onClick={descargarExcel}
              disabled={lista.length === 0}
              className="btn-excel"
              title="Descarga el listado que se ve ahora en Excel"
            >
              <Download size={14} /> Exportar
            </button>
          </div>
          <p className="text-[11px] text-gray-500 font-medium mt-1">
            Última carga: <b>{fechaLarga(estado?.actualizado)}</b>{estado?.fichero ? <> · {estado.fichero}</> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => ejecutar('actualizar', () => rentingApi.sincronizar())}
            disabled={trabajando !== null}
            className="btn-secondary py-1.5 text-xs"
            title="Lee el último fichero de Ayvens del correo y lo carga"
          >
            <RefreshCw size={14} className={trabajando === 'actualizar' ? 'animate-spin text-toyota-red' : ''} /> Actualizar desde el correo
          </button>
          <button
            type="button"
            onClick={() => ficheroRef.current?.click()}
            disabled={trabajando !== null}
            className="btn-secondary py-1.5 text-xs"
            title="Carga un fichero CSV o Excel de Ayvens"
          >
            <Upload size={14} /> Cargar fichero
          </button>
          <input ref={ficheroRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" data-testid="renting-fichero" onChange={alElegirFichero} />
        </div>
      </div>

      {trabajando && (
        <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue-100 rounded-xl text-blue-700" role="status">
          <Loader2 size={16} className="animate-spin" />
          <p className="text-xs font-medium">{trabajando === 'fichero' ? 'Cargando el fichero' : 'Leyendo el correo y cargando el fichero'}… puede tardar un par de minutos.</p>
        </div>
      )}
      {aviso && <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs font-medium text-emerald-700" role="status">{aviso}</div>}
      {error && <div className="p-3 bg-red-50 border border-red-100 rounded-xl text-xs font-medium text-red-700" role="alert">{error}</div>}
      {estado && estado.aplicada === false && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800" role="alert" data-testid="renting-no-aplicada">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span><b>La última carga no se aplicó:</b> {estado.motivo || 'el fichero no era válido'}. Se mantienen las ofertas anteriores.</span>
        </div>
      )}

      {cargando ? (
        <div className="text-center py-20 text-gray-400" role="status">
          <Loader2 size={40} className="mx-auto mb-4 animate-spin text-toyota-red/60" />
          <p className="font-bold text-gray-500">Cargando vehículos…</p>
          <p className="text-xs mt-1">La primera carga puede tardar unos segundos.</p>
        </div>
      ) : ofertas.length === 0 ? (
        <div className="text-center py-20 text-gray-400" data-testid="renting-vacio">
          <Car size={48} className="mx-auto mb-4 opacity-20" />
          <p className="font-bold text-gray-500">Todavía no hay ofertas de renting cargadas</p>
          <p className="text-xs mt-1">Pulsa «Actualizar desde el correo» o «Cargar fichero».</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Panel de filtros (mismo formato compacto que Stock, Compras y Tasaciones) */}
          <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="w-full sm:max-w-sm">
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">Buscar</label>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    data-testid="renting-filtro-texto"
                    className="input-field py-1.5 pl-8 text-sm"
                    placeholder="Buscar por matrícula, marca, modelo, versión o color…"
                    value={filtros.texto}
                    onChange={(e) => cambiarFiltro('texto', e.target.value)}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                {hayFiltrosRenting(filtros) && (
                  <button
                    type="button"
                    onClick={() => { setFiltros(FILTROS_RENTING_VACIOS); setPagina(1); }}
                    className="text-xs font-bold text-toyota-red hover:underline"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-3 grid-cols-2 md:grid-cols-3">
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Marca
                  <select
                    aria-label="Marca"
                    className="input-field py-1.5 text-sm mt-1 normal-case font-normal text-gray-800"
                    value={filtros.marca}
                    onChange={(e) => cambiarFiltro('marca', e.target.value)}
                  >
                    <option value="">Todas</option>
                    {marcas.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Combustible
                  <select
                    aria-label="Combustible"
                    className="input-field py-1.5 text-sm mt-1 normal-case font-normal text-gray-800"
                    value={filtros.combustible}
                    onChange={(e) => cambiarFiltro('combustible', e.target.value)}
                  >
                    <option value="">Todos</option>
                    {combustibles.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Km máximos
                  <input
                    aria-label="Km máximos"
                    type="number"
                    min="0"
                    className="input-field py-1.5 text-sm mt-1 font-normal text-gray-800"
                    placeholder="Sin límite"
                    value={filtros.kmMax}
                    onChange={(e) => cambiarFiltro('kmMax', e.target.value)}
                  />
                </label>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Ver cuota de
                  <select
                    aria-label="Ver cuota de"
                    className="input-field py-1.5 text-sm mt-1 normal-case font-normal text-gray-800"
                    value={combo ? claveCombo(combo) : ''}
                    onChange={(e) => { setClaveElegida(e.target.value); setPagina(1); }}
                    disabled={combos.length === 0}
                  >
                    {combos.map((c) => <option key={claveCombo(c)} value={claveCombo(c)}>{etiquetaCombo(c)}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Cuota máxima (€)
                  <input
                    aria-label="Cuota máxima"
                    type="number"
                    min="0"
                    className="input-field py-1.5 text-sm mt-1 font-normal text-gray-800"
                    placeholder="Sin límite"
                    value={filtros.cuotaMax}
                    onChange={(e) => cambiarFiltro('cuotaMax', e.target.value)}
                  />
                </label>
              </div>
              <div>
                <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
                  Ordenar por
                  <select
                    aria-label="Ordenar por"
                    className="input-field py-1.5 text-sm mt-1 normal-case font-normal text-gray-800"
                    value={orden}
                    onChange={(e) => { setOrden(e.target.value as OrdenRenting); setPagina(1); }}
                  >
                    {ORDENES_RENTING.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
                  </select>
                </label>
              </div>
            </div>
          </div>

          {/* Listado de vehículos (tarjetas horizontales homogéneas con Stock / Compras / Tasaciones) */}
          {lista.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400" data-testid="renting-sin-resultados">
              <p className="font-bold">Ningún vehículo coincide con los filtros aplicados</p>
              {hayFiltrosRenting(filtros) && (
                <button
                  type="button"
                  onClick={() => { setFiltros(FILTROS_RENTING_VACIOS); setPagina(1); }}
                  className="mt-2 text-xs font-bold text-toyota-red hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:gap-4">
                {paginatedList.map((o) => {
                  const cuota = cuotaDe(o, combo);
                  const foto = fotoPortada(o);
                  const precio = precioOferta(o);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setAbierta(o)}
                      data-testid={`renting-card-${o.id}`}
                      className="w-full text-left group bg-white rounded-2xl border border-gray-100 p-3 hover:border-toyota-red/30 hover:shadow-xl hover:shadow-toyota-red/5 transition-all cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex gap-3 h-full">
                        <div className="w-24 h-24 sm:w-28 sm:h-28 flex-shrink-0 rounded-xl overflow-hidden bg-gray-100 border border-gray-50">
                          {foto ? (
                            <img
                              src={foto}
                              alt={`${o.marca} ${o.modelo}`}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <SinFoto />
                          )}
                        </div>
                        <div className="flex-1 flex flex-col justify-between min-w-0 py-1">
                          <div className="flex justify-between items-start gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <h3 className="font-bold text-base sm:text-lg text-gray-900 truncate group-hover:text-toyota-red transition-colors leading-tight">
                                {formatStockCardTitle({ brand_model: [o.marca, o.modelo].filter(Boolean).join(' '), version: o.version })}
                              </h3>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-mono font-bold bg-gray-900 text-white px-2 py-0.5 rounded tracking-tighter shrink-0">
                                  {o.matricula || 'S/M'}
                                </span>
                                <span className="text-xs font-bold text-gray-400 truncate">
                                  {[o.color, o.combustible].filter(Boolean).join(' | ') || '—'}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-0.5 flex-shrink-0 text-right">
                              {cuota !== undefined ? (
                                <>
                                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                                    {combo ? etiquetaCombo(combo) : 'Cuota renting'}
                                  </span>
                                  <p className="text-sm sm:text-base font-black text-toyota-red leading-tight">
                                    {euros(cuota, 2)}<span className="text-[11px] font-bold text-gray-400"> /mes</span>
                                  </p>
                                </>
                              ) : (
                                <span className="text-[11px] font-bold text-gray-400">Sin cuota para esta combinación</span>
                              )}
                            </div>
                          </div>

                          <div className="mt-2 grid grid-cols-2 sm:grid-cols-6 gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100/50">
                            <div className="min-w-0">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Marca</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{o.marca || '—'}</p>
                            </div>
                            <div className="min-w-0 border-l border-gray-200 pl-2">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Modelo</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{o.modelo || '—'}</p>
                            </div>
                            <div className="min-w-0 border-l border-gray-200 pl-2">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Kilómetros</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{o.km === null ? '—' : `${formatoMiles(o.km)} km`}</p>
                            </div>
                            <div className="min-w-0 border-l border-gray-200 pl-2">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Combustible</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{o.combustible || '—'}</p>
                            </div>
                            <div className="min-w-0 border-l border-gray-200 pl-2">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Año</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{o.anio || '—'}</p>
                            </div>
                            <div className="min-w-0 border-l border-gray-200 pl-2">
                              <p className="text-[9px] text-gray-400 uppercase font-black tracking-tight leading-none mb-0.5">Precio</p>
                              <p className="text-xs font-bold text-gray-700 truncate">{precio !== null ? euros(precio) : '—'}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Paginación (idéntica al resto de pestañas: 10 por página con Anterior / Siguiente) */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-gray-100 pt-4 mt-6" data-testid="renting-paginacion">
                  <button
                    type="button"
                    onClick={() => setPagina((prev) => Math.max(prev - 1, 1))}
                    disabled={paginaActual === 1}
                    className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    Anterior
                  </button>
                  <span className="text-xs font-bold text-gray-500">
                    Página {paginaActual} de {totalPages} ({totalItems} registros)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPagina((prev) => Math.min(prev + 1, totalPages))}
                    disabled={paginaActual === totalPages}
                    className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {abierta && <FichaOferta oferta={abierta} onCerrar={() => setAbierta(null)} />}
    </div>
  );
}
