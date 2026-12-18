import React, { useState, useEffect, useMemo } from 'react';
import { 
  Send, 
  History, 
  RefreshCw, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Eye, 
  RotateCw, 
  Car, 
  User, 
  Mail, 
  Phone, 
  FileText, 
  Copy, 
  Check, 
  ChevronDown, 
  ChevronUp, 
  X, 
  Filter,
  Sparkles,
  DollarSign,
  Calendar,
  Layers,
  ArrowRight
} from 'lucide-react';
import { SentLead } from '../types';
import { auth, db } from '../lib/firebase';
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import SelectCatalogo from './SelectCatalogo';
import { formatoMiles } from '../lib/formato';

interface LeadsHistoryTabProps {
  defaultWalcuEmail?: string;
}

export default function LeadsHistoryTab({ defaultWalcuEmail = '' }: LeadsHistoryTabProps) {
  const [leads, setLeads] = useState<SentLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'error'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'auto' | 'manual'>('all');

  // Manual Send Form state
  const [showManualForm, setShowManualForm] = useState(false);
  const [sendingManualLead, setSendingManualLead] = useState(false);
  const [manualSendSuccess, setManualSendSuccess] = useState<string | null>(null);
  const [manualSendError, setManualSendError] = useState<string | null>(null);
  
  // Existing appraisals for autocomplete
  const [availableAppraisals, setAvailableAppraisals] = useState<any[]>([]);
  const [searchingAppraisals, setSearchingAppraisals] = useState(false);
  const [appraisalSearchQuery, setAppraisalSearchQuery] = useState('');
  const [showAppraisalSelector, setShowAppraisalSelector] = useState(false);

  // Manual Form inputs
  const [formData, setFormData] = useState({
    client_name: '',
    client_phone: '',
    client_email: '',
    client_dni: '',
    brand: '',
    model: '',
    plate: '',
    vin: '',
    km: '',
    fuel: 'Híbrido',
    reg_date: '',
    trim_level: '',
    color: '',
    transmission: '',
    valuation_price: '',
    sale_price: '',
    has_iva: true,
    status: 'tasacion_manual',
    car_type: 'TASACION',
    recipient_email: defaultWalcuEmail || '',
    notes: ''
  });

  // Preview JSONLead modal inside manual form
  const [showJsonPreview, setShowJsonPreview] = useState(false);

  // Detail / Inspector Modal
  const [selectedLead, setSelectedLead] = useState<SentLead | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resendStatusMsg, setResendStatusMsg] = useState<{ id: string; success: boolean; msg: string } | null>(null);

  // When defaultWalcuEmail updates, set in form if empty
  useEffect(() => {
    if (defaultWalcuEmail && !formData.recipient_email) {
      setFormData(prev => ({ ...prev, recipient_email: defaultWalcuEmail }));
    }
  }, [defaultWalcuEmail]);

  // Fetch leads history
  const fetchLeads = async () => {
    setLoading(true);
    setError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/walcu/leads-history', {
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        }
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.leads)) {
          setLeads(data.leads);
          setLoading(false);
          return;
        }
      }

      // Fallback: Query Firestore sent_leads directly
      try {
        const q = query(collection(db, 'sent_leads'), orderBy('created_at', 'desc'), limit(100));
        const snap = await getDocs(q);
        const fetched: SentLead[] = snap.docs.map(doc => ({
          id: doc.id,
          ...(doc.data() as any)
        }));
        setLeads(fetched);
      } catch (firestoreErr: any) {
        console.warn("Direct firestore query fallback:", firestoreErr);
      }
    } catch (err: any) {
      console.error("Error fetching leads:", err);
      setError(err.message || 'Error al cargar el histórico de leads');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  // Fetch recent appraisals for quick fill
  const loadAppraisalsForAutocomplete = async () => {
    if (availableAppraisals.length > 0) return;
    setSearchingAppraisals(true);
    try {
      const q = query(collection(db, 'appraisals'), orderBy('created_at', 'desc'), limit(60));
      const snap = await getDocs(q);
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAvailableAppraisals(list);
    } catch (e) {
      console.error("Error fetching appraisals for autocomplete:", e);
    } finally {
      setSearchingAppraisals(false);
    }
  };

  const handleSelectAppraisal = (item: any) => {
    const brandModel = item.brand_model || '';
    const parts = brandModel.split(' ');
    const b = parts[0] || item.brand || '';
    const m = parts.slice(1).join(' ') || item.model || '';

    setFormData(prev => ({
      ...prev,
      client_name: item.client_name || '',
      client_phone: item.client_phone || '',
      client_email: item.client_email || '',
      client_dni: item.client_dni || '',
      brand: b,
      model: m,
      plate: item.plate || '',
      vin: item.vin || '',
      km: item.km ? String(item.km) : '',
      fuel: item.fuel || 'Híbrido',
      reg_date: item.reg_date || '',
      trim_level: item.trim_level || '',
      color: item.car_features?.color || '',
      transmission: item.car_features?.transmission || '',
      valuation_price: item.valuation_data?.finalOffer ? String(item.valuation_data.finalOffer) : (item.final_offer ? String(item.final_offer) : ''),
      sale_price: item.sale_price ? String(item.sale_price) : (item.pvp_contado ? String(item.pvp_contado) : ''),
      has_iva: item.has_iva !== undefined ? Boolean(item.has_iva) : true,
      car_type: item.car_type || 'TASACION',
      status: item.status || 'tasacion'
    }));

    setShowAppraisalSelector(false);
  };

  // Generate payload for preview or submission
  const buildCurrentPayload = () => {
    const brandModel = `${formData.brand} ${formData.model}`.trim();
    return {
      version: "https://jsonlead.org/2.0.0/schema",
      customer: {
        name: formData.client_name ? { first: formData.client_name } : undefined,
        contacts: [
          ...(formData.client_phone ? [{ phones: [formData.client_phone] }] : []),
          ...(formData.client_email ? [{ emails: [formData.client_email] }] : [])
        ],
        custom: {
          ...(formData.client_dni ? { dni: formData.client_dni } : {})
        }
      },
      appraisal_lead: {
        vehicles: [
          {
            make: formData.brand || undefined,
            model: formData.model || undefined,
            license_plate: formData.plate || undefined,
            vin: formData.vin || undefined,
            mileage: formData.km ? Number(formData.km) : undefined,
            registration_date: formData.reg_date || undefined,
            trim: formData.trim_level || undefined,
            color: formData.color || undefined,
            transmission: formData.transmission || undefined
          }
        ],
        custom: {
          ...(formData.valuation_price ? { precio_tasacion: Number(formData.valuation_price) } : {}),
          ...(formData.sale_price ? { precio_venta: Number(formData.sale_price) } : {}),
          combustible: formData.fuel,
          tiene_iva: formData.has_iva ? 'Sí' : 'No',
          estado: formData.status,
          tipo_coche: formData.car_type,
          ...(formData.notes ? { notas: formData.notes } : {})
        }
      }
    };
  };

  // Submit manual lead
  const handleSendManualLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualSendError(null);
    setManualSendSuccess(null);

    const recipient = formData.recipient_email || defaultWalcuEmail;
    if (!recipient) {
      setManualSendError('Debes especificar un correo electrónico de destino para Walcu.');
      return;
    }

    if (!formData.plate && !formData.brand && !formData.model) {
      setManualSendError('Debes indicar al menos la matrícula o la marca y modelo del vehículo.');
      return;
    }

    setSendingManualLead(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const user = auth.currentUser;
      const brandModel = `${formData.brand} ${formData.model}`.trim();

      const appraisalDataPayload = {
        brand_model: brandModel,
        brand: formData.brand,
        model: formData.model,
        plate: formData.plate,
        vin: formData.vin,
        client_name: formData.client_name,
        client_phone: formData.client_phone,
        client_email: formData.client_email,
        client_dni: formData.client_dni,
        km: formData.km ? Number(formData.km) : 0,
        fuel: formData.fuel,
        reg_date: formData.reg_date,
        trim_level: formData.trim_level,
        has_iva: formData.has_iva,
        status: formData.status,
        car_type: formData.car_type,
        sale_price: formData.sale_price ? Number(formData.sale_price) : 0,
        valuation_data: {
          finalOffer: formData.valuation_price ? Number(formData.valuation_price) : 0
        },
        car_features: {
          color: formData.color,
          transmission: formData.transmission
        }
      };

      const res = await fetch('/api/walcu/send-jsonlead', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({
          appraisalData: appraisalDataPayload,
          manualSource: true,
          recipientOverride: recipient,
          senderUser: user?.email || user?.displayName || 'Usuario Manual',
          notes: formData.notes
        })
      });

      const resData = await res.json();
      if (!res.ok || resData.success === false) {
        throw new Error(resData.error || resData.message || 'Error al enviar el lead');
      }

      setManualSendSuccess(`Lead enviado con éxito a ${recipient}. Se ha registrado en el historial.`);
      // Reset vehicle & client fields
      setFormData(prev => ({
        ...prev,
        client_name: '',
        client_phone: '',
        client_email: '',
        client_dni: '',
        brand: '',
        model: '',
        plate: '',
        vin: '',
        km: '',
        reg_date: '',
        trim_level: '',
        valuation_price: '',
        sale_price: '',
        notes: ''
      }));

      // Refresh table
      fetchLeads();
    } catch (err: any) {
      console.error("Error sending manual lead:", err);
      setManualSendError(err.message || 'Error inesperado al enviar el lead.');
    } finally {
      setSendingManualLead(false);
    }
  };

  // Resend existing lead
  const handleResendLead = async (leadId: string) => {
    setResendingId(leadId);
    setResendStatusMsg(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/walcu/resend-lead/${leadId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        }
      });

      const resData = await res.json();
      if (!res.ok || resData.success === false) {
        throw new Error(resData.error || 'Error al reenviar lead');
      }

      setResendStatusMsg({ id: leadId, success: true, msg: 'Reenviado con éxito' });
      // Update in local state
      setLeads(prev => prev.map(l => l.id === leadId ? {
        ...l,
        status: 'sent',
        resend_count: (l.resend_count || 0) + 1,
        last_sent_at: resData.last_sent_at || new Date().toISOString()
      } : l));

      if (selectedLead && selectedLead.id === leadId) {
        setSelectedLead(prev => prev ? {
          ...prev,
          status: 'sent',
          resend_count: (prev.resend_count || 0) + 1,
          last_sent_at: resData.last_sent_at || new Date().toISOString()
        } : null);
      }
    } catch (err: any) {
      console.error("Error resending lead:", err);
      setResendStatusMsg({ id: leadId, success: false, msg: err.message || 'Error al reenviar' });
    } finally {
      setResendingId(null);
    }
  };

  // Filtered leads
  const filteredLeads = useMemo(() => {
    return leads.filter(item => {
      // Status filter
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      // Source filter
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;

      // Text search
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const plate = (item.plate || '').toLowerCase();
      const vin = (item.vin || '').toLowerCase();
      const client = (item.client_name || '').toLowerCase();
      const email = (item.client_email || '').toLowerCase();
      const brandModel = (item.brand_model || `${item.brand || ''} ${item.model || ''}`).toLowerCase();
      const recipient = (item.recipient_email || '').toLowerCase();

      return plate.includes(q) || vin.includes(q) || client.includes(q) || email.includes(q) || brandModel.includes(q) || recipient.includes(q);
    });
  }, [leads, searchQuery, statusFilter, sourceFilter]);

  // Summary stats
  const stats = useMemo(() => {
    const total = leads.length;
    const sent = leads.filter(l => l.status === 'sent').length;
    const errorCount = leads.filter(l => l.status === 'error').length;
    const manual = leads.filter(l => l.source === 'manual').length;
    const auto = leads.filter(l => l.source === 'auto').length;
    return { total, sent, error: errorCount, manual, auto };
  }, [leads]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  return (
    <div className="space-y-8">
      {/* Top Banner & Quick Metrics */}
      <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-gray-100">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center shrink-0 shadow-sm shadow-blue-100">
              <History size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-gray-900 leading-tight">Histórico de Leads (Walcu)</h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800">
                  JSONLead 2.0
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1 max-w-2xl">
                Supervisa y rastrea cada lead enviado a Walcu CRM tanto de forma automática (tasaciones y compras) como manual. Incluye inspector de payload y reenvío con un clic.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchLeads}
              disabled={loading}
              className="btn-secondary text-xs px-3.5 py-2 flex items-center gap-1.5"
              title="Recargar histórico"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-blue-600" : ""} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={() => {
                setShowManualForm(!showManualForm);
                if (!showManualForm) loadAppraisalsForAutocomplete();
              }}
              className="btn-primary text-xs px-4 py-2 flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-100"
            >
              <Send size={14} />
              {showManualForm ? 'Ocultar Formulario' : 'Nuevo Envío Manual'}
            </button>
          </div>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
          <div className="p-4 rounded-xl bg-gray-50/80 border border-gray-100">
            <div className="text-[10px] font-black uppercase text-gray-400 tracking-wider">Total Leads Registrados</div>
            <div className="text-2xl font-black text-gray-900 mt-1">{stats.total}</div>
            <div className="text-[10px] text-gray-500 mt-0.5 flex items-center gap-1">
              <span>{stats.auto} automáticos</span> • <span>{stats.manual} manuales</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100">
            <div className="text-[10px] font-black uppercase text-emerald-700 tracking-wider flex items-center gap-1">
              <CheckCircle2 size={12} />
              Enviados Correctamente
            </div>
            <div className="text-2xl font-black text-emerald-800 mt-1">{stats.sent}</div>
            <div className="text-[10px] text-emerald-600 mt-0.5">
              {stats.total > 0 ? `${Math.round((stats.sent / stats.total) * 100)}% de éxito` : 'Sin envíos aún'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-red-50/60 border border-red-100">
            <div className="text-[10px] font-black uppercase text-red-700 tracking-wider flex items-center gap-1">
              <AlertCircle size={12} />
              Fallidos / Errores
            </div>
            <div className="text-2xl font-black text-red-800 mt-1">{stats.error}</div>
            <div className="text-[10px] text-red-600 mt-0.5">
              {stats.error > 0 ? 'Revisar detalles y reenviar' : 'Todo funcionando'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100">
            <div className="text-[10px] font-black uppercase text-blue-700 tracking-wider flex items-center gap-1">
              <Send size={12} />
              Destino Walcu
            </div>
            <div className="text-xs font-bold text-blue-900 mt-1 truncate" title={formData.recipient_email || defaultWalcuEmail || 'No configurado'}>
              {formData.recipient_email || defaultWalcuEmail || 'No configurado'}
            </div>
            <div className="text-[10px] text-blue-600 mt-0.5">Buzón de integración activo</div>
          </div>
        </div>
      </div>

      {/* Manual Send Form (Collapsible Card) */}
      {showManualForm && (
        <div className="bg-white rounded-2xl border-2 border-blue-200 p-6 shadow-md shadow-blue-50/50 transition-all">
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-gray-100">
            <div className="flex items-center gap-2 text-blue-700">
              <Sparkles size={20} />
              <h3 className="text-base font-bold text-gray-900">Formulario de Envío Manual de Lead a Walcu</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X size={18} />
            </button>
          </div>

          {/* Autocomplete helper */}
          <div className="mb-6 p-4 rounded-xl bg-blue-50/40 border border-blue-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-blue-900 block">¿Quieres cargar datos de una tasación existente?</span>
                <span className="text-[11px] text-blue-700">
                  Selecciona cualquier vehículo para rellenar automáticamente la matrícula, bastidor, precios y datos de cliente.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAppraisalSelector(!showAppraisalSelector);
                  loadAppraisalsForAutocomplete();
                }}
                className="btn-secondary text-xs py-1.5 px-3 bg-white border-blue-200 text-blue-700 hover:bg-blue-50 self-start sm:self-auto shrink-0 flex items-center gap-1"
              >
                <Car size={14} />
                {showAppraisalSelector ? 'Cerrar selector' : 'Buscar en Tasaciones'}
              </button>
            </div>

            {/* Appraisal search drawer */}
            {showAppraisalSelector && (
              <div className="mt-4 pt-4 border-t border-blue-100 space-y-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Buscar por matrícula, marca, modelo o cliente..."
                    value={appraisalSearchQuery}
                    onChange={e => setAppraisalSearchQuery(e.target.value)}
                    className="input-field pl-9 text-xs py-2 w-full bg-white"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                  {searchingAppraisals ? (
                    <div className="py-4 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin text-blue-600" />
                      Cargando tasaciones...
                    </div>
                  ) : availableAppraisals.length === 0 ? (
                    <p className="text-xs text-gray-400 italic py-2 text-center">No se encontraron tasaciones recientes.</p>
                  ) : (
                    availableAppraisals
                      .filter(item => {
                        if (!appraisalSearchQuery.trim()) return true;
                        const q = appraisalSearchQuery.toLowerCase();
                        return (
                          (item.plate || '').toLowerCase().includes(q) ||
                          (item.brand_model || '').toLowerCase().includes(q) ||
                          (item.client_name || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 15)
                      .map(item => (
                        <div
                          key={item.id}
                          onClick={() => handleSelectAppraisal(item)}
                          className="p-2.5 rounded-lg bg-white border border-gray-100 hover:border-blue-300 hover:bg-blue-50/50 cursor-pointer transition-colors flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-800">
                              {item.plate || 'S/M'}
                            </span>
                            <div>
                              <span className="font-bold text-gray-900">{item.brand_model || 'Vehículo'}</span>
                              <span className="text-gray-400 ml-2">({item.client_name || 'Sin cliente'})</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            {item.valuation_data?.finalOffer && (
                              <span className="font-bold text-emerald-700">{item.valuation_data.finalOffer} €</span>
                            )}
                            <span className="text-blue-600 font-bold flex items-center gap-1">
                              Cargar <ArrowRight size={12} />
                            </span>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSendManualLead} className="space-y-6">
            {/* Form feedback */}
            {manualSendSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                {manualSendSuccess}
              </div>
            )}
            {manualSendError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
                <AlertCircle size={16} className="text-red-600 shrink-0" />
                {manualSendError}
              </div>
            )}

            {/* Block 1: Cliente */}
            <div>
              <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-3 flex items-center gap-1.5">
                <User size={14} className="text-blue-600" />
                1. Datos del Cliente
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Nombre Completo</label>
                  <input
                    type="text"
                    placeholder="Ej. Juan Pérez García"
                    value={formData.client_name}
                    onChange={e => setFormData(prev => ({ ...prev, client_name: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Teléfono</label>
                  <input
                    type="tel"
                    placeholder="600123456"
                    value={formData.client_phone}
                    onChange={e => setFormData(prev => ({ ...prev, client_phone: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Correo Electrónico</label>
                  <input
                    type="email"
                    placeholder="cliente@ejemplo.com"
                    value={formData.client_email}
                    onChange={e => setFormData(prev => ({ ...prev, client_email: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">DNI / NIE / CIF</label>
                  <input
                    type="text"
                    placeholder="12345678Z"
                    value={formData.client_dni}
                    onChange={e => setFormData(prev => ({ ...prev, client_dni: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
              </div>
            </div>

            {/* Block 2: Vehículo */}
            <div className="pt-4 border-t border-gray-100">
              <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-3 flex items-center gap-1.5">
                <Car size={14} className="text-blue-600" />
                2. Datos del Vehículo
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Marca</label>
                  <input
                    type="text"
                    placeholder="Toyota, Lexus, Seat..."
                    value={formData.brand}
                    onChange={e => setFormData(prev => ({ ...prev, brand: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Modelo</label>
                  <input
                    type="text"
                    placeholder="Yaris, Corolla, RAV4..."
                    value={formData.model}
                    onChange={e => setFormData(prev => ({ ...prev, model: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Matrícula</label>
                  <input
                    type="text"
                    placeholder="1234ABC"
                    value={formData.plate}
                    onChange={e => setFormData(prev => ({ ...prev, plate: e.target.value.toUpperCase() }))}
                    className="input-field text-xs py-2 w-full font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Bastidor (VIN)</label>
                  <input
                    type="text"
                    placeholder="SB1..."
                    value={formData.vin}
                    onChange={e => setFormData(prev => ({ ...prev, vin: e.target.value.toUpperCase() }))}
                    className="input-field text-xs py-2 w-full font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Kilómetros</label>
                  <input
                    type="number"
                    placeholder="Ej. 45000"
                    value={formData.km}
                    onChange={e => setFormData(prev => ({ ...prev, km: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Combustible</label>
                  <SelectCatalogo catalogo="combustibles" className="input-field text-xs py-2 w-full" value={formData.fuel} onChange={e => setFormData(prev => ({ ...prev, fuel: e.target.value }))} />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Fecha Matriculación</label>
                  <input
                    type="date"
                    value={formData.reg_date}
                    onChange={e => setFormData(prev => ({ ...prev, reg_date: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Acabado / Versión</label>
                  <input
                    type="text"
                    placeholder="Active Tech, Style..."
                    value={formData.trim_level}
                    onChange={e => setFormData(prev => ({ ...prev, trim_level: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
              </div>
            </div>

            {/* Block 3: Precios y Destino */}
            <div className="pt-4 border-t border-gray-100">
              <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider mb-3 flex items-center gap-1.5">
                <DollarSign size={14} className="text-blue-600" />
                3. Precios y Configuración de Envío
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Precio Tasación (€)</label>
                  <input
                    type="number"
                    placeholder="12500"
                    value={formData.valuation_price}
                    onChange={e => setFormData(prev => ({ ...prev, valuation_price: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">Precio Venta (€)</label>
                  <input
                    type="number"
                    placeholder="14900"
                    value={formData.sale_price}
                    onChange={e => setFormData(prev => ({ ...prev, sale_price: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="text-[11px] font-bold text-gray-700 block mb-1">
                    Correo Destinatario Walcu <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    placeholder="leads@walcu.com"
                    required
                    value={formData.recipient_email}
                    onChange={e => setFormData(prev => ({ ...prev, recipient_email: e.target.value }))}
                    className="input-field text-xs py-2 w-full"
                  />
                </div>
              </div>

              <div className="mt-3">
                <label className="text-[11px] font-bold text-gray-700 block mb-1">Observaciones / Notas para Walcu</label>
                <input
                  type="text"
                  placeholder="Notas adicionales o instrucciones comerciales..."
                  value={formData.notes}
                  onChange={e => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                  className="input-field text-xs py-2 w-full"
                />
              </div>
            </div>

            {/* Form Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setShowJsonPreview(!showJsonPreview)}
                className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5"
              >
                <Eye size={14} />
                {showJsonPreview ? 'Ocultar JSONLead' : 'Ver Vista Previa JSON'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({
                    client_name: '',
                    client_phone: '',
                    client_email: '',
                    client_dni: '',
                    brand: '',
                    model: '',
                    plate: '',
                    vin: '',
                    km: '',
                    fuel: 'Híbrido',
                    reg_date: '',
                    trim_level: '',
                    color: '',
                    transmission: '',
                    valuation_price: '',
                    sale_price: '',
                    has_iva: true,
                    status: 'tasacion_manual',
                    car_type: 'TASACION',
                    recipient_email: defaultWalcuEmail || '',
                    notes: ''
                  })}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Limpiar
                </button>
                <button
                  type="submit"
                  disabled={sendingManualLead}
                  className="btn-primary text-xs px-6 py-2.5 flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-100"
                >
                  {sendingManualLead ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {sendingManualLead ? 'Enviando Lead...' : 'Enviar Lead a Walcu'}
                </button>
              </div>
            </div>

            {/* JSONLead preview box */}
            {showJsonPreview && (
              <div className="mt-4 p-4 rounded-xl bg-gray-900 text-gray-100 font-mono text-xs overflow-x-auto">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-800 text-[10px] text-gray-400">
                  <span>Esquema JSONLead 2.0 que se generará:</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(JSON.stringify(buildCurrentPayload(), null, 2))}
                    className="text-blue-400 hover:text-white flex items-center gap-1"
                  >
                    {copiedPayload ? <Check size={12} /> : <Copy size={12} />}
                    {copiedPayload ? 'Copiado' : 'Copiar JSON'}
                  </button>
                </div>
                <pre>{JSON.stringify(buildCurrentPayload(), null, 2)}</pre>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Leads History Table Section */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 bg-gray-50/70 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por matrícula, bastidor, cliente, vehículo..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="input-field pl-10 text-xs py-2 bg-white w-full"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status filter */}
            <div className="flex items-center bg-white rounded-xl border border-gray-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${statusFilter === 'all' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                Todos ({leads.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('sent')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${statusFilter === 'sent' ? 'bg-emerald-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                <CheckCircle2 size={12} />
                Enviados ({stats.sent})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('error')}
                className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${statusFilter === 'error' ? 'bg-red-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                <AlertCircle size={12} />
                Errores ({stats.error})
              </button>
            </div>

            {/* Source filter */}
            <div className="flex items-center bg-white rounded-xl border border-gray-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${sourceFilter === 'all' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                Origen
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('auto')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${sourceFilter === 'auto' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                Auto ({stats.auto})
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('manual')}
                className={`px-3 py-1.5 rounded-lg transition-colors ${sourceFilter === 'manual' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                Manual ({stats.manual})
              </button>
            </div>
          </div>
        </div>

        {/* Status banner for resend action */}
        {resendStatusMsg && (
          <div className={`p-3 text-xs font-bold flex items-center justify-between ${resendStatusMsg.success ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
            <span>{resendStatusMsg.msg}</span>
            <button onClick={() => setResendStatusMsg(null)} className="p-1 hover:opacity-75">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Table Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
            <Loader2 className="animate-spin text-blue-600" size={32} />
            <span className="text-sm font-medium">Cargando histórico de leads...</span>
          </div>
        ) : filteredLeads.length === 0 ? (
          <div className="text-center py-16 px-4">
            <div className="w-12 h-12 bg-gray-100 text-gray-400 rounded-full flex items-center justify-center mx-auto mb-3">
              <History size={24} />
            </div>
            <h4 className="text-sm font-bold text-gray-700">No se encontraron envíos de leads</h4>
            <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'all' || sourceFilter !== 'all'
                ? 'No hay registros que coincidan con los filtros aplicados.'
                : 'Aún no se ha registrado ningún lead. Puedes realizar el primer envío con el botón "Nuevo Envío Manual".'}
            </p>
            {leads.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setSourceFilter('all');
                }}
                className="btn-secondary text-xs mt-4"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 font-bold uppercase text-[10px] tracking-wider border-b border-gray-100">
                <tr>
                  <th className="py-3.5 px-4">Fecha / Hora</th>
                  <th className="py-3.5 px-3">Origen</th>
                  <th className="py-3.5 px-4">Vehículo</th>
                  <th className="py-3.5 px-3">Matrícula</th>
                  <th className="py-3.5 px-4">Cliente</th>
                  <th className="py-3.5 px-3">Importes</th>
                  <th className="py-3.5 px-3">Destino</th>
                  <th className="py-3.5 px-3">Estado</th>
                  <th className="py-3.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredLeads.map(lead => {
                  const dateStr = lead.created_at || lead.last_sent_at;
                  let formattedDate = '-';
                  if (dateStr) {
                    try {
                      const d = new Date(dateStr);
                      formattedDate = d.toLocaleString('es-ES', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      });
                    } catch {
                      formattedDate = dateStr;
                    }
                  }

                  const isSent = lead.status === 'sent';
                  const isResending = resendingId === lead.id;

                  return (
                    <tr key={lead.id} className="hover:bg-gray-50/80 transition-colors">
                      {/* Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-gray-600 font-mono text-[11px]">
                        {formattedDate}
                        {lead.resend_count && lead.resend_count > 0 ? (
                          <span className="block text-[9px] text-gray-400">
                            Reenviado {lead.resend_count} vez/ces
                          </span>
                        ) : null}
                      </td>

                      {/* Source */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {lead.source === 'manual' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            Manual
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            Auto
                          </span>
                        )}
                      </td>

                      {/* Vehicle */}
                      <td className="py-3.5 px-4 max-w-[200px]">
                        <div className="font-bold text-gray-900 truncate">
                          {lead.brand_model || `${lead.brand || ''} ${lead.model || ''}`.trim() || 'No especificado'}
                        </div>
                        <div className="text-[10px] text-gray-400 truncate">
                          {lead.km ? `${formatoMiles(Number(lead.km))} km` : ''} 
                          {lead.fuel ? ` • ${lead.fuel}` : ''}
                        </div>
                      </td>

                      {/* Plate & VIN */}
                      <td className="py-3.5 px-3 whitespace-nowrap font-mono">
                        <span className="font-bold text-gray-800 bg-gray-100 px-2 py-0.5 rounded text-[11px]">
                          {lead.plate || 'S/M'}
                        </span>
                        {lead.vin && (
                          <span className="block text-[9px] text-gray-400 truncate max-w-[90px]" title={lead.vin}>
                            {lead.vin}
                          </span>
                        )}
                      </td>

                      {/* Client */}
                      <td className="py-3.5 px-4 max-w-[180px]">
                        <div className="font-bold text-gray-800 truncate">
                          {lead.client_name || 'Sin nombre'}
                        </div>
                        <div className="text-[10px] text-gray-400 truncate">
                          {lead.client_phone || lead.client_email || '-'}
                        </div>
                      </td>

                      {/* Amounts */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {lead.valuation_price ? (
                          <div className="font-bold text-emerald-700">
                            {formatoMiles(lead.valuation_price)} € <span className="text-[9px] font-normal text-gray-400">tasación</span>
                          </div>
                        ) : null}
                        {lead.sale_price ? (
                          <div className="text-[10px] text-gray-600">
                            {formatoMiles(lead.sale_price)} € <span className="text-[9px] text-gray-400">venta</span>
                          </div>
                        ) : (!lead.valuation_price ? '-' : null)}
                      </td>

                      {/* Recipient */}
                      <td className="py-3.5 px-3 max-w-[160px] truncate text-[11px] text-gray-600" title={lead.recipient_email}>
                        {lead.recipient_email || '-'}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {isSent ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 size={12} />
                            Enviado
                          </span>
                        ) : (
                          <span 
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-100 text-red-800 cursor-help"
                            title={lead.error_message || 'Error al enviar'}
                          >
                            <AlertCircle size={12} />
                            Error
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLead(lead)}
                            className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Ver JSONLead y detalles"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResendLead(lead.id)}
                            disabled={isResending}
                            className="p-1.5 text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-50"
                            title="Reenviar lead a Walcu"
                          >
                            {isResending ? <Loader2 size={16} className="animate-spin text-emerald-600" /> : <RotateCw size={16} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail / Inspector Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-blue-100 text-blue-700 rounded-xl flex items-center justify-center font-mono font-bold">
                  {selectedLead.plate ? selectedLead.plate.slice(0, 4) : 'LEAD'}
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 leading-tight">
                    Detalle del Lead: {selectedLead.brand_model || selectedLead.plate || 'Sin título'}
                  </h3>
                  <p className="text-xs text-gray-500 font-mono">
                    ID: {selectedLead.id} • {selectedLead.source === 'manual' ? 'Envío Manual' : 'Envío Automático'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-xl hover:bg-gray-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Delivery Info */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-gray-50 border border-gray-100 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Estado</span>
                  <span className={`inline-flex items-center gap-1 font-bold mt-0.5 ${selectedLead.status === 'sent' ? 'text-emerald-700' : 'text-red-700'}`}>
                    {selectedLead.status === 'sent' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                    {selectedLead.status === 'sent' ? 'Enviado correctamente' : 'Error en el envío'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Destinatario</span>
                  <span className="font-bold text-gray-800 truncate block mt-0.5" title={selectedLead.recipient_email}>
                    {selectedLead.recipient_email}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Fecha de Registro</span>
                  <span className="font-mono text-gray-700 block mt-0.5">
                    {selectedLead.created_at ? new Date(selectedLead.created_at).toLocaleString('es-ES') : '-'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-gray-400 uppercase block">Reenvíos</span>
                  <span className="font-bold text-gray-800 block mt-0.5">
                    {selectedLead.resend_count || 0} veces
                  </span>
                </div>
              </div>

              {/* Error box if present */}
              {selectedLead.error_message && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
                  <div className="font-bold flex items-center gap-1.5 mb-1 text-red-800">
                    <AlertCircle size={14} />
                    Detalle del error devuelto al intentar enviar:
                  </div>
                  <p className="font-mono text-[11px] bg-white/60 p-2 rounded border border-red-100">
                    {selectedLead.error_message}
                  </p>
                </div>
              )}

              {/* Breakdown Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl border border-gray-100 space-y-2">
                  <h5 className="font-bold text-gray-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5 text-blue-600">
                    <Car size={14} /> Vehículo
                  </h5>
                  <div className="space-y-1 text-gray-600">
                    <div><strong>Marca y Modelo:</strong> {selectedLead.brand_model || '-'}</div>
                    <div><strong>Matrícula:</strong> <span className="font-mono font-bold text-gray-900">{selectedLead.plate || '-'}</span></div>
                    <div><strong>Bastidor:</strong> <span className="font-mono">{selectedLead.vin || '-'}</span></div>
                    <div><strong>Kilómetros:</strong> {selectedLead.km ? `${formatoMiles(Number(selectedLead.km))} km` : '-'}</div>
                    <div><strong>Combustible:</strong> {selectedLead.fuel || '-'}</div>
                    <div><strong>Fecha Matriculación:</strong> {selectedLead.reg_date || '-'}</div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-gray-100 space-y-2">
                  <h5 className="font-bold text-gray-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5 text-blue-600">
                    <User size={14} /> Cliente y Precios
                  </h5>
                  <div className="space-y-1 text-gray-600">
                    <div><strong>Nombre:</strong> {selectedLead.client_name || '-'}</div>
                    <div><strong>Teléfono:</strong> {selectedLead.client_phone || '-'}</div>
                    <div><strong>Email:</strong> {selectedLead.client_email || '-'}</div>
                    <div><strong>DNI / NIE:</strong> {selectedLead.client_dni || '-'}</div>
                    <div><strong>Precio Tasación:</strong> <span className="font-bold text-emerald-700">{selectedLead.valuation_price ? `${selectedLead.valuation_price} €` : '-'}</span></div>
                    <div><strong>Precio Venta:</strong> {selectedLead.sale_price ? `${selectedLead.sale_price} €` : '-'}</div>
                  </div>
                </div>
              </div>

              {/* JSONLead Payload Inspector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h5 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText size={14} className="text-blue-600" />
                    Payload JSONLead 2.0
                  </h5>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(JSON.stringify(selectedLead.jsonlead_payload || {}, null, 2))}
                    className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                  >
                    {copiedPayload ? <Check size={14} /> : <Copy size={14} />}
                    {copiedPayload ? 'Copiado' : 'Copiar JSON'}
                  </button>
                </div>
                <div className="p-4 rounded-xl bg-gray-900 text-gray-100 font-mono text-xs overflow-x-auto max-h-64">
                  <pre>{JSON.stringify(selectedLead.jsonlead_payload || { error: 'Payload no disponible' }, null, 2)}</pre>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="btn-secondary text-xs px-4 py-2"
              >
                Cerrar
              </button>

              <button
                type="button"
                onClick={() => handleResendLead(selectedLead.id)}
                disabled={resendingId === selectedLead.id}
                className="btn-primary text-xs px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2 shadow-sm shadow-emerald-100"
              >
                {resendingId === selectedLead.id ? <Loader2 size={14} className="animate-spin" /> : <RotateCw size={14} />}
                Reenviar este Lead a Walcu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
