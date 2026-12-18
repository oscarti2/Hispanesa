import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { ShoppingBag, X, Loader2 } from 'lucide-react';
import { Appraisal, User as UserType } from '../types';
import { db } from '../lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { comprobarPolizaTrasCambio } from '../services/polizaAviso';
import { getCatalogItems, CatalogItem } from '../services/catalogService';
import { updateStockCommercialFromApi } from '../services/appraisalsApi';
import { getEntityCollection } from '../lib/entityModel';
import { esFichaDeStock } from '../lib/matriculaUnica';
import { precioVentaInicial, pvpSugerido, vendedorVentaInicial } from '../lib/registroVenta';
import { formatoMiles } from '../lib/formato';

interface SalesDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  appraisal: Appraisal | null;
  onSave?: (updatedData: Partial<Appraisal>) => void;
  usersMap?: Record<string, string>;
  user?: UserType | null;
}

// Con este Tipo de Venta se piden los datos de la financiación
export const esFinanciacionLineal = (tipoVenta: string) => tipoVenta.trim().toLowerCase() === 'financiación lineal';
export const MESES_FINANCIACION = [12, 24, 36, 48, 60, 72, 84, 96, 108, 120];

const hoy = () => new Date().toISOString().split('T')[0];
const texto = (v: any) => (v === undefined || v === null ? '' : String(v));
const numero = (v: string) => (v.trim() === '' || isNaN(parseFloat(v)) ? null : parseFloat(v));

const vacio = {
  sociedad_venta: '',
  seller_user_id: '',
  sale_type: '',
  comprador_nombre: '',
  sale_price: '',
  sold_date: hoy(),
  fecha_factura_venta: '',
  fecha_provisional_circulacion: '',
  entidad_financiera: '',
  cantidad_financiada: '',
  tarifa_aplicada: '',
  meses_financiacion: '',
  seguros_aplicados: '',
  additional_products: [] as string[],
};

const etiqueta = 'text-[10px] font-bold text-gray-400 uppercase mb-1 block';
const campo = 'input-field bg-white text-sm py-1.5';
const subseccion = 'text-[11px] font-black uppercase tracking-wider text-toyota-red bg-red-50 border-l-4 border-toyota-red rounded-r px-2 py-1 mb-3';

export default function SalesDetailsModal({ isOpen, onClose, appraisal, onSave, usersMap = {}, user }: SalesDetailsModalProps) {
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState(vacio);
  const [catalogs, setCatalogs] = useState<Record<string, CatalogItem[]>>({
    sociedades: [], tipos_venta: [], productos_adicionales_venta: [], entidades_financieras: [],
  });

  useEffect(() => {
    if (!isOpen) return;
    setSuccess(false);
    setError(null);
    const a: any = appraisal || {};
    // Mismo Precio de Venta que la ficha; el PVP contado solo se propone en una venta nueva
    const precio = precioVentaInicial(a);
    setFormData({
      sociedad_venta: texto(a.sociedad_venta || a.sociedad),
      // Si hay reserva, la venta la cierra por defecto el vendedor que reservó
      seller_user_id: vendedorVentaInicial(a, user?.id),
      sale_type: texto(a.sale_type),
      comprador_nombre: texto(a.comprador_nombre),
      sale_price: texto(precio),
      sold_date: texto(a.sold_date) || hoy(),
      fecha_factura_venta: texto(a.fecha_factura_venta),
      fecha_provisional_circulacion: texto(a.fecha_provisional_circulacion),
      entidad_financiera: texto(a.entidad_financiera),
      cantidad_financiada: texto(a.cantidad_financiada),
      tarifa_aplicada: texto(a.tarifa_aplicada),
      meses_financiacion: texto(a.meses_financiacion),
      seguros_aplicados: texto(a.seguros_aplicados),
      additional_products: Array.isArray(a.additional_products) ? a.additional_products : [],
    });
    // Los mismos catálogos que se editan en Configuración > Catálogos
    Promise.all(['sociedades', 'tipos_venta', 'productos_adicionales_venta', 'entidades_financieras'].map(getCatalogItems))
      .then(([sociedades, tipos_venta, productos_adicionales_venta, entidades_financieras]) =>
        setCatalogs({ sociedades, tipos_venta, productos_adicionales_venta, entidades_financieras }))
      .catch(err => console.error('Error loading sales catalogs:', err));
  }, [isOpen, appraisal, user]);

  const set = (cambios: Partial<typeof vacio>) => setFormData(prev => ({ ...prev, ...cambios }));
  const financiada = esFinanciacionLineal(formData.sale_type);

  const handleProductToggle = (product: string) => {
    setFormData(prev => ({
      ...prev,
      additional_products: prev.additional_products.includes(product)
        ? prev.additional_products.filter(p => p !== product)
        : [...prev.additional_products, product],
    }));
  };

  const handleSave = async () => {
    setLoading(true);
    setError(null);

    const updatedPayload: Partial<Appraisal> = {
      status: 'vendido',
      vendido: true,
      sociedad_venta: formData.sociedad_venta || undefined,
      seller_user_id: formData.seller_user_id,
      sale_type: formData.sale_type,
      comprador_nombre: formData.comprador_nombre.trim() || undefined,
      sale_price: numero(formData.sale_price) ?? undefined,
      sale_price_added_at: formData.sale_price ? new Date().toISOString() : undefined,
      sold_date: formData.sold_date,
      fecha_venta: formData.sold_date,
      fecha_factura_venta: formData.fecha_factura_venta || undefined,
      fecha_provisional_circulacion: formData.fecha_provisional_circulacion || undefined,
      // Los datos de la financiación solo se guardan con Financiación lineal; si no, se borran
      entidad_financiera: financiada ? formData.entidad_financiera || null : null,
      cantidad_financiada: financiada ? numero(formData.cantidad_financiada) : null,
      tarifa_aplicada: financiada ? numero(formData.tarifa_aplicada) : null,
      meses_financiacion: financiada ? numero(formData.meses_financiacion) : null,
      seguros_aplicados: financiada ? formData.seguros_aplicados.trim() || null : null,
      additional_products: formData.additional_products,
      estado_venta: 'Vendido',
      portal_status: 'No Visible',
      estado_portales: 'No Visible',
      publish_in_portals: false,
      fecha_cambio_estado_venta: hoy(),
      persona_cambio_estado_venta: user?.username || ''
    };

    try {
      if (appraisal?.id) {
        const cleanDoc: Record<string, any> = { ...updatedPayload, updated_at: new Date() };
        Object.keys(cleanDoc).forEach(k => cleanDoc[k] === undefined && delete cleanDoc[k]);

        const userRole = user?.role;
        const isStaffOrMaint =
          userRole === 'admin' ||
          userRole === 'tasador' ||
          userRole === 'tasador-creador' ||
          userRole === 'mantenimiento';
        const isDocOwner = Boolean(
          user?.id && (appraisal.userId === user.id || appraisal.user_id === user.id)
        );

        if (user && !isStaffOrMaint && !isDocOwner && esFichaDeStock(appraisal)) {
          await updateStockCommercialFromApi(appraisal.id, cleanDoc);
        } else {
          const targetCol = getEntityCollection(appraisal) === 'vehicles' ? 'vehicles' : 'appraisals';
          const targetRef = doc(db, targetCol, appraisal.id);
          await updateDoc(targetRef, cleanDoc);
        }
        comprobarPolizaTrasCambio(appraisal, { ...appraisal, ...cleanDoc }, appraisal.id);
      }

      if (onSave) {
        await onSave(updatedPayload);
      }

      setLoading(false);
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error("Error saving sale info:", err);
      setError(`Error: ${err.message || 'Desconocido'}`);
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const opciones = (lista: CatalogItem[], actual: string) => {
    const nombres = lista.map(c => c.name);
    // Un valor guardado que ya no está en el catálogo se sigue mostrando
    if (actual && !nombres.includes(actual)) nombres.unshift(actual);
    return nombres.map(n => <option key={n} value={n}>{n}</option>);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col"
      >
        <div className="p-6 border-b flex justify-between items-center bg-indigo-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100">
              <ShoppingBag size={20} />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 leading-none">Registrar Venta</h2>
              <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">Completa los datos de la venta del vehículo</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="p-2 hover:bg-gray-100 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto bg-gray-50/30 flex-1 space-y-6 sin-flechas">
          {error && (
            <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl font-bold border border-red-200">
              {error}
            </div>
          )}

          <section>
            <p className={subseccion}>Datos Venta</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sociedad_venta" className={etiqueta}>Sociedad que vende</label>
                <select id="sociedad_venta" className={campo} value={formData.sociedad_venta} onChange={e => set({ sociedad_venta: e.target.value })}>
                  <option value="">Selecciona Sociedad...</option>
                  {opciones(catalogs.sociedades, formData.sociedad_venta)}
                </select>
              </div>
              <div>
                <label htmlFor="seller_user_id" className={etiqueta}>Vendedor *</label>
                <select id="seller_user_id" className={campo} value={formData.seller_user_id} onChange={e => set({ seller_user_id: e.target.value })} required>
                  <option value="">Selecciona Vendedor...</option>
                  {Object.entries(usersMap).map(([id, name]) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sale_type" className={etiqueta}>Tipo de Venta *</label>
                <select id="sale_type" className={campo} value={formData.sale_type} onChange={e => set({ sale_type: e.target.value })} required>
                  <option value="">Selecciona Tipo...</option>
                  {opciones(catalogs.tipos_venta, formData.sale_type)}
                </select>
              </div>
              <div>
                <label htmlFor="comprador_nombre" className={etiqueta}>Nombre y apellidos comprador</label>
                <input id="comprador_nombre" type="text" className={campo} value={formData.comprador_nombre} onChange={e => set({ comprador_nombre: e.target.value })} />
              </div>
              <div>
                <label htmlFor="sale_price" className={etiqueta}>Precio de Venta (€) *</label>
                <input id="sale_price" type="number" step="any" min="0" placeholder="0.00" className={`${campo} font-bold text-indigo-900`} value={formData.sale_price} onChange={e => set({ sale_price: e.target.value })} required />
                {!formData.sale_price && pvpSugerido(appraisal as any) !== null && (
                  <button
                    type="button"
                    onClick={() => set({ sale_price: String(pvpSugerido(appraisal as any)) })}
                    className="mt-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Usar PVP contado ({formatoMiles(pvpSugerido(appraisal as any))} €)
                  </button>
                )}
              </div>
            </div>
            {financiada && (
              <div className="mt-4 p-4 bg-white rounded-xl border border-indigo-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="entidad_financiera" className={etiqueta}>Entidad Financiera</label>
                  <select id="entidad_financiera" className={campo} value={formData.entidad_financiera} onChange={e => set({ entidad_financiera: e.target.value })}>
                    <option value="">Selecciona Entidad...</option>
                    {opciones(catalogs.entidades_financieras, formData.entidad_financiera)}
                  </select>
                </div>
                <div>
                  <label htmlFor="cantidad_financiada" className={etiqueta}>Cantidad Financiada (€)</label>
                  <input id="cantidad_financiada" type="number" step="any" className={campo} value={formData.cantidad_financiada} onChange={e => set({ cantidad_financiada: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="tarifa_aplicada" className={etiqueta}>Tarifa aplicada</label>
                  <input id="tarifa_aplicada" type="number" step="any" className={campo} value={formData.tarifa_aplicada} onChange={e => set({ tarifa_aplicada: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="meses_financiacion" className={etiqueta}>Meses financiación</label>
                  <select id="meses_financiacion" className={campo} value={formData.meses_financiacion} onChange={e => set({ meses_financiacion: e.target.value })}>
                    <option value="">Selecciona...</option>
                    {MESES_FINANCIACION.map(m => <option key={m} value={m}>{m} meses</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="seguros_aplicados" className={etiqueta}>Seguros aplicados</label>
                  <input id="seguros_aplicados" type="text" className={campo} value={formData.seguros_aplicados} onChange={e => set({ seguros_aplicados: e.target.value })} />
                </div>
              </div>
            )}
          </section>

          <section>
            <p className={subseccion}>Fechas</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="sold_date" className={etiqueta}>Fecha de Venta *</label>
                <input id="sold_date" type="date" className={campo} value={formData.sold_date} onChange={e => set({ sold_date: e.target.value })} required />
              </div>
              <div>
                <label htmlFor="fecha_factura_venta" className={etiqueta}>Fecha Factura Venta</label>
                <input id="fecha_factura_venta" data-testid="fecha-factura-venta" type="date" className={campo} value={formData.fecha_factura_venta} onChange={e => set({ fecha_factura_venta: e.target.value })} />
              </div>
              <div>
                <label htmlFor="fecha_provisional_circulacion" className={etiqueta}>Fecha Provisional de Circulación</label>
                <input id="fecha_provisional_circulacion" data-testid="fecha-provisional-circulacion" type="date" className={campo} value={formData.fecha_provisional_circulacion} onChange={e => set({ fecha_provisional_circulacion: e.target.value })} />
              </div>
            </div>
          </section>

          <section>
            <p className={subseccion}>Productos Adicionales</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {catalogs.productos_adicionales_venta.map(p => {
                const isSelected = formData.additional_products.includes(p.name);
                return (
                  <button
                    type="button"
                    key={p.id}
                    aria-pressed={isSelected}
                    onClick={() => handleProductToggle(p.name)}
                    className={`p-3 rounded-xl border flex items-center justify-center cursor-pointer transition-colors text-xs font-bold ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-600 text-indigo-700'
                        : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-300'
                    }`}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        <div className="p-4 border-t bg-white flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors text-sm"
          >
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={loading || success || !formData.seller_user_id || !formData.sale_type || !formData.sale_price || !formData.sold_date}
            className={`px-6 py-2.5 rounded-xl font-bold text-white transition-all text-sm flex items-center gap-2
              ${success ? 'bg-emerald-500' : 'bg-indigo-600 hover:bg-indigo-700'}
              disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : success ? '¡Guardado!' : 'Registrar Venta'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
