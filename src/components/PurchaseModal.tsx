import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ShoppingCart, Building, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Appraisal, User as UserType } from '../types';
import PurchaseLogisticsForm from './PurchaseLogisticsForm';
import { 
  fetchCatalog, 
  DEFAULT_SOCIEDADES, 
  DEFAULT_ORIGENES, 
  DEFAULT_ESTADOS_COCHE, 
  DEFAULT_UBICACIONES, 
  DEFAULT_ESTADOS_VENTA 
} from '../services/catalogService';
import { getEffectiveConcesionario, normalizeConcesionario, isCampa } from '../utils/vehicleFilters';
import { errorMatriculaStock } from '../services/matriculaStock';

interface PurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  appraisal: Appraisal;
  users: UserType[];
  currentUser?: UserType | null;
  onConfirmPurchase: (purchaseData: Partial<Appraisal>) => Promise<void>;
}

export default function PurchaseModal({
  isOpen,
  onClose,
  appraisal,
  users,
  currentUser,
  onConfirmPurchase
}: PurchaseModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Catalogs
  const [sociedades, setSociedades] = useState<{ id: string; name: string }[]>([]);
  const [origenes, setOrigenes] = useState<{ id: string; name: string }[]>([]);
  const [estadosCoche, setEstadosCoche] = useState<{ id: string; name: string }[]>([]);
  const [ubicaciones, setUbicaciones] = useState<{ id: string; name: string }[]>([]);
  const [estadosVenta, setEstadosVenta] = useState<{ id: string; name: string }[]>([]);

  // Form state
  const today = new Date().toISOString().split('T')[0];
  const eligibleUsers = users.filter(u => u.role !== 'invitado');
  let defaultPersona = appraisal?.persona_receptora;
  if (!defaultPersona && eligibleUsers.length > 0) {
    const currentMatch = eligibleUsers.find(u => u.username === currentUser?.username || u.email === currentUser?.email);
    defaultPersona = currentMatch ? currentMatch.username : eligibleUsers[0].username;
  }
  const defaultUbi = appraisal?.ubicacion || appraisal?.location || '';
  const defaultConcesionario = appraisal?.concesionario || getEffectiveConcesionario(appraisal);

  const [formData, setFormData] = useState<Partial<Appraisal>>(() => ({
    sociedad: appraisal?.sociedad || 'GrupoBafer',
    origen: appraisal?.origen || 'Sustitución',
    tipo_compra: appraisal?.tipo_compra || 'Efectiva',
    fecha_factura: appraisal?.fecha_factura || '',
    fecha_entrada: appraisal?.fecha_entrada || '',
    fecha_pago: appraisal?.fecha_pago || '',
    fecha_creacion: appraisal?.fecha_creacion || today,
    estado_coche: appraisal?.estado_coche || 'Nueva Entrada',
    ubicacion: defaultUbi,
    location: defaultUbi,
    concesionario: defaultConcesionario,
    movimiento_destino: appraisal?.movimiento_destino || '',
    destino: appraisal?.destino || '',
    persona_receptora: appraisal?.persona_receptora || '',
    coche_asignado_a: appraisal?.coche_asignado_a || '',
    estado_venta: appraisal?.estado_venta || 'Pendiente',
    recepcionado: appraisal?.recepcionado || false,
    precio_compra_entrada: appraisal?.precio_compra_entrada ?? (typeof appraisal?.valuation_data?.finalOffer === 'number' ? appraisal.valuation_data.finalOffer : (typeof appraisal?.precio_compra === 'number' ? appraisal.precio_compra : undefined)),
    gastos_cuotas_seguros: appraisal?.gastos_cuotas_seguros ?? undefined,
    reacond: appraisal?.reacond ?? undefined,
    imp_vales: appraisal?.imp_vales ?? undefined,
    peritacion_danos: appraisal?.peritacion_danos ?? undefined,
    pvp_contado: appraisal?.pvp_contado ?? appraisal?.sale_price ?? (typeof appraisal?.car_features?.price === 'number' ? appraisal.car_features.price : (typeof appraisal?.valuation_data?.finalOffer === 'number' ? appraisal.valuation_data.finalOffer : undefined)),
    descuento_financiacion: appraisal?.descuento_financiacion ?? undefined,
    iva: appraisal?.iva ?? undefined,
    promociones_desc_financiar: appraisal?.promociones_desc_financiar ?? appraisal?.dto_easy_complet ?? undefined,
    dto_easy_complet: appraisal?.dto_easy_complet ?? appraisal?.promociones_desc_financiar ?? undefined,
  }));

  useEffect(() => {
    if (!isOpen) return;
    
    // Load catalogs
    Promise.all([
      fetchCatalog('sociedades', DEFAULT_SOCIEDADES),
      fetchCatalog('origenes', DEFAULT_ORIGENES),
      fetchCatalog('estados_coche', DEFAULT_ESTADOS_COCHE),
      fetchCatalog('ubicaciones', DEFAULT_UBICACIONES),
      fetchCatalog('estados_venta', DEFAULT_ESTADOS_VENTA)
    ]).then(([socList, origList, estCocheList, ubiList, estVentaList]) => {
      setSociedades(socList);
      setOrigenes(origList);
      setEstadosCoche(estCocheList);
      setUbicaciones(ubiList);
      setEstadosVenta(estVentaList);

      const defaultSociedad = appraisal.sociedad || (socList.length > 0 ? socList[0].name : 'GrupoBafer');
      const defaultOrigen = appraisal.origen || (origList.length > 0 ? origList[0].name : 'Sustitución');
      const defaultEstadoCoche = appraisal.estado_coche || (estCocheList.length > 0 ? estCocheList[0].name : 'Nueva Entrada');
      const defaultUbi = appraisal.ubicacion || appraisal.location || (ubiList.length > 0 ? ubiList[0].name : '');
      const defaultConcesionario = appraisal.concesionario || getEffectiveConcesionario(appraisal);
      
      const eligibleUsers = users.filter(u => u.role !== 'invitado');
      let defaultPersona = appraisal.persona_receptora;
      if (!defaultPersona && eligibleUsers.length > 0) {
        const currentMatch = eligibleUsers.find(u => u.username === currentUser?.username || u.email === currentUser?.email);
        defaultPersona = currentMatch ? currentMatch.username : eligibleUsers[0].username;
      }

      setFormData({
        sociedad: defaultSociedad,
        origen: defaultOrigen,
        tipo_compra: appraisal.tipo_compra || 'Efectiva',
        fecha_factura: appraisal.fecha_factura || '',
        fecha_entrada: appraisal.fecha_entrada || '',
        fecha_pago: appraisal.fecha_pago || '',
        fecha_creacion: appraisal.fecha_creacion || today,
        estado_coche: defaultEstadoCoche,
        ubicacion: defaultUbi,
        location: defaultUbi,
        concesionario: defaultConcesionario,
        movimiento_destino: appraisal.movimiento_destino || '',
        destino: appraisal.destino || '',
        persona_receptora: appraisal.persona_receptora || '',
        coche_asignado_a: appraisal.coche_asignado_a || '',
        estado_venta: appraisal.estado_venta || 'Pendiente',
        recepcionado: appraisal.recepcionado || false,
        precio_compra_entrada: appraisal.precio_compra_entrada ?? (typeof appraisal.valuation_data?.finalOffer === 'number' ? appraisal.valuation_data.finalOffer : (typeof appraisal.precio_compra === 'number' ? appraisal.precio_compra : undefined)),
        gastos_cuotas_seguros: appraisal.gastos_cuotas_seguros ?? undefined,
        reacond: appraisal.reacond ?? undefined,
        imp_vales: appraisal.imp_vales ?? undefined,
        peritacion_danos: appraisal.peritacion_danos ?? undefined,
        pvp_contado: appraisal.pvp_contado ?? appraisal.sale_price ?? (typeof appraisal.car_features?.price === 'number' ? appraisal.car_features.price : (typeof appraisal.valuation_data?.finalOffer === 'number' ? appraisal.valuation_data.finalOffer : undefined)),
        descuento_financiacion: appraisal.descuento_financiacion ?? undefined,
        iva: appraisal.iva ?? undefined,
        promociones_desc_financiar: appraisal.promociones_desc_financiar ?? appraisal.dto_easy_complet ?? undefined,
        dto_easy_complet: appraisal.dto_easy_complet ?? appraisal.promociones_desc_financiar ?? undefined,
      });
    });

    setErrorMsg(null);
  }, [isOpen, appraisal]);

  if (!isOpen) return null;

  const usersMap = users.reduce((acc, u) => {
    acc[u.id] = u.username;
    return acc;
  }, {} as Record<string, string>);

  const usersRolesMap = users.reduce((acc, u) => {
    acc[u.id] = u.role;
    return acc;
  }, {} as Record<string, string>);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // Validate mandatory fields
    if (!formData.sociedad?.trim()) {
      setErrorMsg('Debes seleccionar una Sociedad compradora.');
      return;
    }
    if (!formData.origen?.trim()) {
      setErrorMsg('Debes seleccionar un Origen de compra.');
      return;
    }
    if (!formData.estado_coche?.trim()) {
      setErrorMsg('Debes seleccionar el Estado del Coche.');
      return;
    }
    if (!formData.ubicacion?.trim()) {
      setErrorMsg('Debes indicar la Ubicación del vehículo.');
      return;
    }

    setLoading(true);
    try {
      // Al comprarla, la tasación pasa a Stock: su matrícula no puede estar en otra ficha de Stock
      const errorMatricula = await errorMatriculaStock(appraisal.plate, appraisal.id);
      if (errorMatricula) {
        setErrorMsg(errorMatricula);
        return;
      }

      const resolvedConcesionario = (formData.concesionario && !isCampa(formData.concesionario))
        ? normalizeConcesionario(formData.concesionario)
        : (appraisal.concesionario && !isCampa(appraisal.concesionario)
            ? normalizeConcesionario(appraisal.concesionario)
            : getEffectiveConcesionario(appraisal));

      await onConfirmPurchase({
        ...formData,
        bought: true,
        status: 'comprado',
        from_tasacion: true,
        origin_tab: appraisal.origin_tab || 'tasaciones',
        bought_date: today,
        sociedad: formData.sociedad.trim(),
        origen: formData.origen.trim(),
        tipo_compra: formData.tipo_compra || 'Efectiva',
        fecha_entrada: formData.fecha_entrada || formData.fecha_factura || today,
        fecha_factura: formData.fecha_factura || '',
        fecha_pago: formData.fecha_pago || '',
        fecha_creacion: formData.fecha_creacion || today,
        estado_coche: formData.estado_coche.trim(),
        ubicacion: formData.ubicacion.trim(),
        location: formData.ubicacion.trim(),
        concesionario: resolvedConcesionario,
        movimiento_destino: (formData.movimiento_destino || '').trim(),
        destino: (formData.destino || '').trim(),
        persona_receptora: (formData.persona_receptora || '').trim(),
        coche_asignado_a: formData.coche_asignado_a?.trim() || '',
        estado_venta: formData.estado_venta?.trim() || 'Pendiente',
        precio_compra: typeof formData.precio_compra_entrada === 'number' ? formData.precio_compra_entrada : (typeof appraisal.precio_compra === 'number' ? appraisal.precio_compra : 0),
        sale_price: typeof formData.pvp_contado === 'number' ? formData.pvp_contado : (typeof appraisal.sale_price === 'number' ? appraisal.sale_price : 0)
      });
      onClose();
    } catch (err: any) {
      console.error('Error confirming purchase:', err);
      setErrorMsg(err.message || 'Error al tramitar la compra del vehículo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="bg-white w-full max-w-3xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="px-5 py-4 bg-gray-900 text-white flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600/20 text-toyota-red border border-toyota-red/30 flex items-center justify-center">
                <ShoppingCart size={22} />
              </div>
              <div>
                <h3 className="font-extrabold text-base sm:text-lg uppercase tracking-tight">
                  Comprar Tasación
                </h3>
                <p className="text-xs text-gray-300">
                  {appraisal.brand_model} • <span className="font-mono text-white font-bold">{appraisal.plate || 'S/M'}</span>
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {errorMsg && (
              <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl flex items-center gap-2">
                <AlertCircle size={16} className="flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Info Badge */}
            <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2.5">
              <Building size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Proceso de Entrada a Compras y Stock</p>
                <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                  Al confirmar la compra, este vehículo se incorporará automáticamente a las ventanas de <strong>Compras</strong> y <strong>Stock</strong> con los datos logísticos y de facturación indicados.
                </p>
              </div>
            </div>

            {/* UNIFIED PURCHASE & LOGISTICS FORM */}
            <PurchaseLogisticsForm 
              formData={formData}
              setFormData={setFormData}
              catalogs={{
                sociedades,
                origenes,
                estados_coche: estadosCoche,
                ubicaciones,
                estados_venta: estadosVenta
              }}
              usersMap={usersMap}
              usersRolesMap={usersRolesMap}
              user={currentUser}
              isEditing={true}
              showFinancials={true}
              showSectionTitle={false}
            />

            {/* Actions */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="btn-secondary !py-2.5 !px-5 text-xs font-bold uppercase tracking-wider"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="btn-primary !py-2.5 !px-6 text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-toyota-red/20"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                Confirmar Compra
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
