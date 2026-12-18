import React, { useState, useEffect } from 'react';
import { ajustarReservaPorEstado } from '../lib/reserva';
import { Truck, Calculator, Clock, CalendarDays, MapPin, Shield } from 'lucide-react';
import { Appraisal, User as UserType } from '../types';
import { normalizeConcesionario, concesionarioEnMayusculas } from '../utils/vehicleFilters';
import SelectConcesionario from './SelectConcesionario';
import { calcularDiasVencimiento } from '../utils/vencimiento';
import { getCatalogItems, CatalogItem } from '../services/catalogService';
import { calculateWarrantyMonths, getWarrantyConfig, WarrantyConfig, DEFAULT_WARRANTY_CONFIG } from '../services/warrantyService';
import { calcularPrecioFinanciado, precioFinanciadoALD, calcularIva, ivaDe, precioCosteFinalDe, margenDe, pvpVentaDe } from '../lib/precios';
import { formatoMiles } from '../lib/formato';
import { puedeVerDatosFinancieros } from '../lib/permissions';
import { esCompraEfectiva, destinoPermiteAsignar } from '../lib/compra';

// Valores del campo "Destino" de la seccion 1 (los mismos que el Destino del Excel de stock).
const DESTINOS = ['VENTA', 'DEMO', 'SUSTITUCIÓN', 'SPONSOR', 'COMPRAVENTA'];

interface Props {
  formData: Partial<Appraisal>;
  setFormData?: (val: Partial<Appraisal>) => void;
  catalogs: {
    sociedades: { id: string; name: string }[];
    origenes: { id: string; name: string }[];
    estados_coche: { id: string; name: string }[];
    ubicaciones: { id: string; name: string }[];
    estados_venta: { id: string; name: string }[];
  };
  usersMap?: Record<string, string>;
  usersRolesMap?: Record<string, string>;
  user?: UserType | null;
  isEditing?: boolean;
  showFinancials?: boolean;
  showSectionTitle?: boolean;
  // Alta de un coche: quien no tiene acceso a datos financieros puede escribir el precio de compra
  esAlta?: boolean;
  // Recepción del coche: solo en coches ya creados, va entre Ubicación y los datos financieros
  seccionRecepcion?: React.ReactNode;
}

export default function PurchaseLogisticsForm({
  formData,
  setFormData = () => {},
  catalogs,
  usersMap = {},
  usersRolesMap = {},
  user,
  isEditing = true,
  showFinancials = true,
  showSectionTitle = true,
  esAlta = false,
  seccionRecepcion,
}: Props) {
  // Datos de Compra y Datos Estimativos: solo Súper-Admin y usuarios con la casilla de datos financieros
  const verFinanciero = !user || puedeVerDatosFinancieros(user);
  const [reglasVencimiento, setReglasVencimiento] = useState<CatalogItem[]>([]);
  const [tiposIva, setTiposIva] = useState<CatalogItem[]>([]);
  const [tiposVo, setTiposVo] = useState<CatalogItem[]>([]);
  const [warrantyConfig, setWarrantyConfig] = useState<WarrantyConfig>(DEFAULT_WARRANTY_CONFIG);

  useEffect(() => {
    getCatalogItems('reglas_vencimiento').then(setReglasVencimiento).catch(console.error);
    getCatalogItems('tipos_iva').then(setTiposIva).catch(console.error);
    getCatalogItems('tipos_vo').then(setTiposVo).catch(console.error);
    getWarrantyConfig().then(setWarrantyConfig).catch(console.error);
  }, []);

  const brandCandidate = (formData as any)?.brand || formData?.car_features?.brand || formData?.brand_model || '';
  const regDateCandidate = formData?.reg_date || (formData?.car_features as any)?.registrationDate;
  const calculatedWarranty = calculateWarrantyMonths(brandCandidate, regDateCandidate, warrantyConfig);

  const effectivePvpContado = pvpVentaDe(formData);
  // Precio financiado = PVP contado - Dto. financiacion, e IVA segun Tipo IVA (ver lib/precios).
  const precioFinanciado = precioFinanciadoALD(formData) ?? calcularPrecioFinanciado(effectivePvpContado, formData?.descuento_financiacion) ?? null;
  const ivaCalculado = calcularIva(formData?.tipo_iva, formData?.precio_compra_entrada, formData?.reacond, formData?.imp_vales, formData?.impuesto_matriculacion);
  const ivaMostrado = ivaDe(formData) ?? null;
  const precioCosteFinal = precioCosteFinalDe(formData);
  const margen = margenDe(formData);

  // En edicion se guardan los valores calculados con el coche, para que el feed y los informes los lean igual.
  useEffect(() => {
    if (!isEditing || !formData) return;
    const cambios: any = {};
    if (precioFinanciado !== null && (formData.precio_financiado !== precioFinanciado || (formData.car_features as any)?.financed_price !== precioFinanciado)) {
      cambios.precio_financiado = precioFinanciado;
      cambios.car_features = { ...(formData.car_features || {}), financed_price: precioFinanciado };
    }
    if (ivaCalculado !== undefined && formData.iva !== ivaCalculado) cambios.iva = ivaCalculado;
    if (precioCosteFinal !== undefined && formData.precio_coste_final !== precioCosteFinal) cambios.precio_coste_final = precioCosteFinal;
    if (margen !== undefined && formData.margen !== margen) cambios.margen = margen;
    if (Object.keys(cambios).length) setFormData({ ...formData, ...cambios });
  }, [isEditing, precioFinanciado, ivaCalculado, precioCosteFinal, margen]);

  const margenTexto = margen === undefined ? '-' : `${margen > 0 ? '+' : ''}${formatoMiles(margen, 0)} €`;

  // Concesionario: el guardado en el coche (nunca se deduce de la ubicación ni de otros campos)
  const concesionarioActual = formData?.concesionario ? concesionarioEnMayusculas(formData.concesionario) : '';

  const eligibleUsers = Object.entries(usersMap || {}).filter(([id]) => (usersRolesMap || {})[id] !== 'invitado');

  const calculateDiasEnStock = () => {
    if (!formData?.fecha_entrada) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const entrada = new Date(formData.fecha_entrada);
    entrada.setHours(0, 0, 0, 0);
    return Math.floor((now.getTime() - entrada.getTime()) / (1000 * 3600 * 24));
  };

  // La regla de vencimiento se busca por el Destino del coche (igual que la formula del Excel de stock)
  const calculateDiasVencimiento = () => {
    // Use reg_date from root level, fallback to car_features
    const matriculaDate = formData.reg_date || (formData.car_features as any)?.registrationDate;
    return calcularDiasVencimiento(formData?.destino, matriculaDate, reglasVencimiento);
  };

  const diasStock = calculateDiasEnStock();
  const diasVencimiento = calculateDiasVencimiento();

  const renderDiasVencimientoBadge = (dias: number) => {
    let colorClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (dias < 0) {
      colorClass = 'bg-red-50 text-red-700 border-red-200';
    } else if (dias <= 30) {
      colorClass = 'bg-orange-50 text-orange-700 border-orange-200';
    }
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${colorClass}`}>
        {dias < 0 ? `Vencido (${Math.abs(dias)}d)` : `${dias}d restantes`}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Datos de Compra */}
      <div className={showSectionTitle ? "space-y-3" : "space-y-4"}>
        {showSectionTitle && (
          <div className="flex items-center gap-2 text-toyota-red">
            <Truck size={18} />
            <h3 className="font-bold uppercase text-xs tracking-wider">Datos de Compra</h3>
          </div>
        )}

        {isEditing ? (
          <div className={`space-y-4 ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Sociedad */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Sociedad</label>
                <select 
                  className="input-field bg-white text-sm py-1" 
                  value={(formData.sociedad || '').toLocaleUpperCase('es-ES')} 
                  onChange={e => setFormData({ ...formData, sociedad: e.target.value })} 
                  required
                >
                  <option value="">Selecciona...</option>
                  {catalogs.sociedades.map(c => <option key={c.id} value={c.name.toLocaleUpperCase('es-ES')}>{c.name.toLocaleUpperCase('es-ES')}</option>)}
                </select>
              </div>

              {/* Origen */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Origen *</label>
                <select 
                  className="input-field bg-white text-sm py-1" 
                  value={formData.origen || ''} 
                  onChange={e => setFormData({ ...formData, origen: e.target.value })} 
                  required
                >
                  <option value="">Selecciona...</option>
                  {catalogs.origenes.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>

              {/* Tipo de Compra */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Tipo de Compra</label>
                <select 
                  className="input-field bg-white text-sm py-1" 
                  value={formData.tipo_compra || 'Efectiva'}
                  onChange={e => setFormData({
                    ...formData,
                    tipo_compra: e.target.value,
                    ...(esCompraEfectiva(e.target.value) ? {} : { fecha_entrada: '' })
                  })}
                >
                  <option value="Efectiva">Efectiva</option>
                  <option value="Virtual">Virtual</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Registro (fecha de creación) */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Fecha Registro *</label>
                <input 
                  type="date" 
                  className="input-field bg-white text-sm py-1" 
                  value={formData.fecha_creacion || ''} 
                  onChange={e => setFormData({ ...formData, fecha_creacion: e.target.value })} 
                  required 
                />
              </div>

              {/* Fecha Entrada Contable: solo se habilita en compras Efectivas */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Fecha Entrada Contable</label>
                <input
                  type="date"
                  aria-label="Fecha Entrada Contable"
                  disabled={!esCompraEfectiva(formData.tipo_compra)}
                  title={esCompraEfectiva(formData.tipo_compra) ? undefined : 'Solo en compras Efectivas'}
                  className="input-field bg-white text-sm py-1 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                  value={formData.fecha_entrada || ''}  
                  onChange={e => setFormData({ ...formData, fecha_entrada: e.target.value })} 
                />
              </div>

              {/* Fecha de Factura */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Fecha de Factura</label>
                <input 
                  type="date" 
                  className="input-field bg-white text-sm py-1" 
                  value={formData.fecha_factura || ''} 
                  onChange={e => setFormData({ ...formData, fecha_factura: e.target.value })} 
                />
              </div>

              {/* Fecha de Pago */}
              <div>
                <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Fecha de Pago</label>
                <input 
                  type="date" 
                  className="input-field bg-white text-sm py-1" 
                  value={formData.fecha_pago || ''} 
                  onChange={e => setFormData({ ...formData, fecha_pago: e.target.value })} 
                />
              </div>
            </div>
          </div>
        ) : (
          <div className={`space-y-4 ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Sociedad</p>
                <p className="text-sm font-medium text-gray-800">{formData.sociedad ? formData.sociedad.toLocaleUpperCase('es-ES') : '-'}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Origen</p>
                <p className="text-sm font-medium text-gray-800">{formData.origen || '-'}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Tipo de Compra</p>
                <p className="text-sm font-medium text-gray-800">{formData.tipo_compra || '-'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha Registro</p>
                <p className="text-sm font-medium text-gray-800">{formData.fecha_creacion || '-'}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha Entrada Contable</p>
                <p className="text-sm font-medium text-gray-800">{formData.fecha_entrada || '-'}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha de Factura</p>
                <p className="text-sm font-medium text-gray-800">{formData.fecha_factura || '-'}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-400 uppercase font-bold">Fecha de Pago</p>
                <p className="text-sm font-medium text-gray-800">{formData.fecha_pago || '-'}</p>
              </div>
            </div>
          </div>
        )}

        {/* Contadores */}
        <div className="mt-4 pt-4 border-t border-red-200/50 flex flex-wrap gap-6">
          <div>
            <p className="text-[10px] text-gray-400 uppercase font-bold flex items-center gap-1">
              <CalendarDays size={12} />
              Días en Stock
            </p>
            <p className="text-sm font-bold text-gray-800">
              {diasStock !== null ? `${Math.max(0, diasStock)} días` : '-'}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-gray-400 uppercase font-bold flex items-center gap-1">
              <Clock size={12} />
              Días de Vencimiento
            </p>
            <div className="text-sm font-bold text-gray-800 mt-0.5">
              {diasVencimiento !== null ? renderDiasVencimientoBadge(diasVencimiento) : '-'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Ubicación */}
      <div className={showSectionTitle ? "space-y-3" : "space-y-4"}>
        {showSectionTitle && (
          <div className="flex items-center gap-2 text-toyota-red">
            <MapPin size={18} />
            <h3 className="font-bold uppercase text-xs tracking-wider">Ubicación</h3>
          </div>
        )}

        {isEditing ? (
          <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Estado del Coche *</label>
              <select 
                className="input-field bg-white text-sm py-1" 
                value={formData.estado_coche || ''} 
                onChange={e => setFormData({ ...formData, estado_coche: e.target.value })} 
                required
              >
                <option value="">Selecciona...</option>
                {catalogs.estados_coche.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            </div>

            {/* Destino (campo propio, distinto de "Movimiento Destino"; de él dependen los días de vencimiento) */}
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Destino</label>
              <select
                className="input-field bg-white text-sm py-1"
                value={formData.destino || ''}
                onChange={e => setFormData({
                  ...formData,
                  destino: e.target.value,
                  ...(destinoPermiteAsignar(e.target.value) ? {} : { coche_asignado_a: '' })
                })}
              >
                <option value="">Selecciona...</option>
                {DESTINOS.map(d => <option key={d} value={d}>{d}</option>)}
                {formData.destino && !DESTINOS.includes(formData.destino) && (
                  <option value={formData.destino}>{formData.destino}</option>
                )}
              </select>
            </div>

            {/* Concesionario */}
            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Concesionario</label>
              <SelectConcesionario
                className="input-field bg-white text-sm py-1"
                value={formData.concesionario}
                onChange={e => setFormData({ ...formData, concesionario: e.target.value })}
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Ubicación del Coche *</label>
              <select 
                className="input-field bg-white text-sm py-1" 
                value={formData.ubicacion || ''} 
                onChange={e => setFormData({ ...formData, ubicacion: e.target.value })} 
                required
              >
                <option value="">Selecciona...</option>
                {catalogs.ubicaciones.map(c => <option key={c.id} value={c.name}>{normalizeConcesionario(c.name)}</option>)}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Asignado A</label>
              {/* Texto libre; los usuarios de la app solo se sugieren al escribir */}
              <input
                type="text"
                className="input-field bg-white text-sm py-1 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                aria-label="Asignado A"
                disabled={!destinoPermiteAsignar(formData.destino)}
                title={destinoPermiteAsignar(formData.destino) ? undefined : 'Solo con destino Demo, Sponsor o Sustitución'}
                list="coche-asignado-sugerencias"
                value={formData.coche_asignado_a || ''}
                onChange={e => setFormData({ ...formData, coche_asignado_a: e.target.value })}
                placeholder={destinoPermiteAsignar(formData.destino) ? 'Sin asignar' : ''}
              />
              <datalist id="coche-asignado-sugerencias">
                {eligibleUsers.map(([id, name]) => (
                  <option key={id} value={name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Movimiento Destino</label>
              <select
                className="input-field bg-white text-sm py-1"
                value={formData.movimiento_destino || ''}
                onChange={e => setFormData({ ...formData, movimiento_destino: e.target.value })}
              >
                <option value="">Selecciona...</option>
                {catalogs.ubicaciones.map(c => <option key={c.id} value={c.name}>{normalizeConcesionario(c.name)}</option>)}
              </select>
            </div>

          </div>
        ) : (
          <div className={`grid grid-cols-2 md:grid-cols-3 gap-4 ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Estado del Coche</p>
              <p className="text-sm font-medium text-gray-800">{formData.estado_coche || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Destino</p>
              <p className="text-sm font-medium text-gray-800">{formData.destino || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Concesionario</p>
              <p className="text-sm font-medium text-gray-800">{concesionarioActual || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Ubicación</p>
              <p className="text-sm font-medium text-gray-800">{normalizeConcesionario(formData.ubicacion) || formData.ubicacion || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Asignado A</p>
              <p className="text-sm font-medium text-gray-800">{formData.coche_asignado_a || '-'}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase font-bold">Movimiento Destino</p>
              <p className="text-sm font-medium text-gray-800">{normalizeConcesionario(formData.movimiento_destino) || formData.movimiento_destino || '-'}</p>
            </div>
          </div>
        )}
      </div>

      {seccionRecepcion}

      {/* 4. Datos Financieros y Venta */}
      {showFinancials && (
        <div className={showSectionTitle ? "space-y-3" : "space-y-4"}>
          {showSectionTitle && (
            <div className="flex items-center gap-2 text-toyota-red">
              <Calculator size={18} />
              <h3 className="font-bold uppercase text-xs tracking-wider">{verFinanciero ? 'Datos Financieros y Venta' : 'Datos de Venta y Estado'}</h3>
            </div>
          )}

          {isEditing ? (
            <div className={`space-y-5 sin-flechas ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
              {verFinanciero && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos de Compra</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Precio Compra Sin IVA (€) *</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white font-bold text-gray-900 text-sm py-1" 
                        value={formData.precio_compra_entrada ?? ''} 
                        onChange={e => setFormData({
                          ...formData, 
                          precio_compra_entrada: e.target.value ? parseFloat(e.target.value) : undefined
                        })} 
                        required 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Reacondicionamiento (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.reacond ?? ''} 
                        onChange={e => setFormData({ ...formData, reacond: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Vales (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.imp_vales ?? ''} 
                        onChange={e => setFormData({ ...formData, imp_vales: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Impuesto Matriculación (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.impuesto_matriculacion ?? ''} 
                        onChange={e => setFormData({ ...formData, impuesto_matriculacion: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Tipo VO</label>
                      <select
                        className="input-field bg-white font-bold text-sm py-1"
                        value={formData.tipo_vo || ''}
                        onChange={e => setFormData({ ...formData, tipo_vo: e.target.value })}
                      >
                        <option value="">Selecciona...</option>
                        {tiposVo.map(t => (
                          <option key={t.id} value={t.name}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Tipo IVA</label>
                      <select
                        className="input-field bg-white font-bold text-sm py-1"
                        value={formData.tipo_iva || ''}
                        onChange={e => {
                          const selectedTipo = e.target.value;
                          const calculatedIva = calcularIva(selectedTipo, formData.precio_compra_entrada, formData.reacond, formData.imp_vales, formData.impuesto_matriculacion);
                          setFormData({
                            ...formData,
                            tipo_iva: selectedTipo,
                            ...(calculatedIva !== undefined ? { iva: calculatedIva } : {})
                          });
                        }}
                      >
                        <option value="">Selecciona...</option>
                        {tiposIva.map(t => (
                          <option key={t.id} value={t.name}>
                            {t.name} {t.percentage !== undefined ? `(${t.percentage}%)` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">IVA (€)</label>
                      {ivaCalculado !== undefined ? (
                        <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title="IVA: 21 % de Compra + Reacondicionamiento + Vales + Impuesto Matriculación. REBU: sin IVA">
                          {formatoMiles(ivaCalculado, 2)} €
                        </div>
                      ) : (
                        <input 
                          type="number" step="any" placeholder="0.00" 
                          className="input-field bg-white text-sm py-1" 
                          value={formData.iva ?? ''} 
                          onChange={e => setFormData({ ...formData, iva: e.target.value ? parseFloat(e.target.value) : undefined })} 
                        />
                      )}
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Precio Coste Final (€)</label>
                      <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title="Precio compra + Reacondicionamiento + Vales + IVA (€) + Impuesto Matriculación">
                        {precioCosteFinal !== undefined ? `${formatoMiles(precioCosteFinal, 0)} €` : '-'}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Margen (€)</label>
                      <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title="PVP Contado − Precio Coste Final">
                        {margenTexto}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {!verFinanciero && esAlta && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos de Compra</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Precio Compra Sin IVA (€) *</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white font-bold text-gray-900 text-sm py-1" 
                        value={formData.precio_compra_entrada ?? ''} 
                        onChange={e => setFormData({
                          ...formData, 
                          precio_compra_entrada: e.target.value ? parseFloat(e.target.value) : undefined
                        })} 
                        required 
                      />
                    </div>
                  </div>
                </div>
              )}
              {verFinanciero && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos Estimativos</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Peritación (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.peritacion_danos ?? ''} 
                        onChange={e => setFormData({ ...formData, peritacion_danos: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Cuotas (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.gastos_cuotas_seguros ?? ''} 
                        onChange={e => setFormData({ ...formData, gastos_cuotas_seguros: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Franquicias (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.franquicias ?? ''} 
                        onChange={e => setFormData({ ...formData, franquicias: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Valor Tasación (€)</label>
                      <input 
                        type="number" step="any" placeholder="0.00" 
                        className="input-field bg-white text-sm py-1" 
                        value={formData.valor_tasacion ?? ''} 
                        onChange={e => setFormData({ ...formData, valor_tasacion: e.target.value ? parseFloat(e.target.value) : undefined })} 
                      />
                    </div>
                  </div>
                </div>
              )}
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos de Venta</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">PVP Contado (€)</label>
                    <input 
                      type="number" step="any" placeholder="0.00" 
                      className="input-field bg-white font-bold text-toyota-red text-sm py-1" 
                      value={formData.pvp_contado ?? pvpVentaDe(formData) ?? ''} 
                      onChange={e => {
                        const val = e.target.value ? parseFloat(e.target.value) : undefined;
                        setFormData({
                          ...formData, 
                          pvp_contado: val,
                          sale_price: val || 0
                        });
                      }} 
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Dto. Financiación (€)</label>
                    <input 
                      type="number" step="any" placeholder="0.00" 
                      className="input-field bg-white text-sm py-1" 
                      value={formData.descuento_financiacion ?? ''} 
                      onChange={e => setFormData({ ...formData, descuento_financiacion: e.target.value ? parseFloat(e.target.value) : undefined })} 
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">PVP Financiado (€)</label>
                    <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title={precioFinanciadoALD(formData) !== undefined ? "Precio financiado enviado por ALD" : "PVP contado − Dto. financiación"}>
                      {precioFinanciado !== null ? `${formatoMiles(precioFinanciado, 0)} €` : '-'}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Tipo de IVA</label>
                    <div
                      className="input-field bg-gray-100/80 font-semibold text-gray-700 flex items-center border-gray-200 text-sm py-1 select-none"
                      title="Régimen fiscal informativo (solo editable en Datos Financieros)"
                      data-testid="datos-venta-tipo-iva"
                    >
                      {formData.tipo_iva || '-'}
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Clasificación y Estado</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1.5">
                        <Shield size={14} className="text-blue-600" />
                        Garantía Calculada (Meses)
                      </label>
                      {calculatedWarranty.isSpecialBrand && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          {calculatedWarranty.matchedBrand?.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={formData?.garantia_calculada ?? calculatedWarranty.months}
                        onChange={e => {
                          const val = e.target.value ? parseInt(e.target.value, 10) : undefined;
                          setFormData({
                            ...formData,
                            garantia_calculada: val,
                            meses_garantia: val
                          });
                        }}
                        className="input-field py-1.5 text-xs font-bold"
                        placeholder={String(calculatedWarranty.months)}
                      />
                      <span className="text-xs font-bold text-gray-500 whitespace-nowrap">Meses</span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase mb-1 block">Estado de la Venta *</label>
                    <select 
                      className="input-field bg-white font-bold text-sm py-1" 
                      value={formData.estado_venta || ''} 
                      onChange={e => {
                        const status = e.target.value;
                        if (status && status !== formData.estado_venta) {
                          const isSold = status === 'Vendido' || status === 'vendido';
                          // La reserva va ligada al estado: «Reservado» marca la casilla y salir de él la desmarca
                          setFormData(ajustarReservaPorEstado(formData, {
                            ...formData,
                            estado_venta: status,
                            ...(isSold ? { portal_status: 'No Visible', estado_portales: 'No Visible', publish_in_portals: false } : {}),
                            fecha_cambio_estado_venta: new Date().toISOString().split('T')[0],
                            persona_cambio_estado_venta: user?.username || ''
                          }, user?.id || ''));
                        } else {
                          const isSold = status === 'Vendido' || status === 'vendido';
                          setFormData({ 
                            ...formData, 
                            estado_venta: status,
                            ...(isSold ? { portal_status: 'No Visible', estado_portales: 'No Visible', publish_in_portals: false } : {})
                          });
                        }
                      }} 
                      required
                    >
                      <option value="">Selecciona...</option>
                      {catalogs.estados_venta.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
                    {formData.persona_cambio_estado_venta && (
                      <p className="text-[10px] text-gray-500 mt-1 ml-1 font-medium">
                        Por {formData.persona_cambio_estado_venta} el {formData.fecha_cambio_estado_venta}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`space-y-5 sin-flechas ${showSectionTitle ? 'bg-gray-50 p-4 rounded-xl' : ''}`}>
              {verFinanciero && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos de Compra</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Precio Compra Sin IVA (€)</p>
                      <p className="text-sm font-bold text-gray-900">{formData.precio_compra_entrada ? `${formatoMiles(formData.precio_compra_entrada, 0)} €` : '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Reacondicionamiento (€)</p>
                      <p className="text-sm font-medium text-gray-800">
                        {formData.reacond !== undefined && formData.reacond !== null
                          ? `${formatoMiles(Number(formData.reacond), 0)} €`
                          : '-'}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Vales (€)</p>
                      <p className="text-sm font-medium text-gray-800">
                        {formData.imp_vales !== undefined && formData.imp_vales !== null
                          ? `${formatoMiles(Number(formData.imp_vales), 0)} €`
                          : '-'}
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Impuesto Matriculación (€)</p>
                      <p className="text-sm font-medium text-gray-800">{formData.impuesto_matriculacion ? `${formatoMiles(formData.impuesto_matriculacion, 0)} €` : '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Tipo VO</p>
                      <p className="text-sm font-medium text-gray-800">{formData.tipo_vo || '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Tipo IVA</p>
                      <p className="text-sm font-medium text-gray-800">{formData.tipo_iva || '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">IVA (€)</p>
                      {ivaCalculado !== undefined ? (
                        <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1">{formatoMiles(ivaCalculado, 0)} €</div>
                      ) : (
                        <p className="text-sm font-medium text-gray-800">{ivaMostrado !== null ? `${formatoMiles(ivaMostrado, 0)} €` : '-'}</p>
                      )}
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Precio Coste Final (€)</p>
                      <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title="Precio compra + Reacondicionamiento + Vales + IVA (€) + Impuesto Matriculación">
                        {precioCosteFinal !== undefined ? `${formatoMiles(precioCosteFinal, 0)} €` : '-'}
                      </div>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Margen (€)</p>
                      <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1" title="PVP Contado − Precio Coste Final">
                        {margenTexto}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {verFinanciero && (
                <div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos Estimativos</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Peritación (€)</p>
                      <p className="text-sm font-medium text-gray-800">{formData.peritacion_danos ? `${formatoMiles(formData.peritacion_danos, 0)} €` : '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Cuotas (€)</p>
                      <p className="text-sm font-medium text-gray-800">{formData.gastos_cuotas_seguros ? `${formatoMiles(formData.gastos_cuotas_seguros, 0)} €` : '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Franquicias (€)</p>
                      <p className="text-sm font-medium text-gray-800">{formData.franquicias ? `${formatoMiles(formData.franquicias, 0)} €` : '-'}</p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-400 uppercase font-bold">Valor Tasación (€)</p>
                      <p className="text-sm font-medium text-gray-800">{formData.valor_tasacion ? `${formatoMiles(formData.valor_tasacion, 0)} €` : '-'}</p>
                    </div>
                  </div>
                </div>
              )}
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Datos de Venta</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">PVP Contado (€)</p>
                    <p className="text-sm font-bold text-toyota-red">
                      {effectivePvpContado !== undefined
                        ? `${formatoMiles(Number(effectivePvpContado), 0)} €`
                        : '-'}
                    </p>
                  </div>

                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Dto. Financiación (€)</p>
                    <p className="text-sm font-medium text-gray-800">{formData.descuento_financiacion ? `${formatoMiles(formData.descuento_financiacion, 0)} €` : '-'}</p>
                  </div>

                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">PVP Financiado (€)</p>
                    <div className="input-field bg-blue-50/60 font-bold text-blue-900 flex items-center border-blue-200 text-sm py-1">
                      {precioFinanciado !== null ? `${formatoMiles(precioFinanciado, 0)} €` : '-'}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Tipo de IVA</p>
                    <div
                      className="input-field bg-gray-100/80 font-semibold text-gray-700 flex items-center border-gray-200 text-sm py-1"
                      title="Régimen fiscal informativo (IVA / REBU)"
                      data-testid="datos-venta-tipo-iva"
                    >
                      {formData.tipo_iva || '-'}
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3">Clasificación y Estado</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold flex items-center gap-1">
                      <Shield size={12} className="text-blue-600" />
                      Garantía Calculada (Meses)
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-sm font-bold text-gray-900">
                        {formData.garantia_calculada !== undefined && formData.garantia_calculada !== null
                          ? `${formData.garantia_calculada} Meses`
                          : calculatedWarranty.label}
                      </span>
                      {calculatedWarranty.isSpecialBrand && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          {calculatedWarranty.matchedBrand?.toUpperCase()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Estado de la Venta</p>
                    <p className="text-sm font-bold text-gray-900">{formData.estado_venta || '-'}</p>
                    {formData.persona_cambio_estado_venta && (
                      <p className="text-[10px] text-gray-500 mt-1 ml-1 font-medium">
                        Por {formData.persona_cambio_estado_venta} el {formData.fecha_cambio_estado_venta}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
