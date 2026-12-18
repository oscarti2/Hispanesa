import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Save, Loader2, Sparkles, AlertCircle, CheckCircle2, RotateCcw, Info, Trash2, ThumbsUp, ThumbsDown, Mail } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, getDoc, setDoc, collection, getDocs, deleteDoc, updateDoc } from 'firebase/firestore';
import { AIPrompts } from '../types';
import { formatoMiles } from '../lib/formato';

interface ValuationFeedback {
  id: string;
  appraisal_id: string;
  vehicle_details: string;
  ai_recommended_price: number;
  feedback_text: string;
  is_approved: boolean;
}

const DEFAULT_PROMPTS: AIPrompts = {
  toyotaBrandArg: "Vehículo nacional acogido al programa Toyota Ocasión que incluye:\n- Revisión de 150 puntos\n- Certificado de kilometraje\n- Certificado de no siniestralidad\n- Historial libre de cargas\n- Certificado de higienización y desinfección\n- Garantía oficial hasta 48 meses\n- Asistencia en carretera\n- Vehículo de sustitución\nDisfrute de hasta 15 años o 250.000 km de garantía en su vehículo con TOYOTA RELAX (consultar condiciones).\nGastos de cambio de titularidad no incluidos en el precio 300€.\nPosibilidad de FINANCIACIÓN al 100%\nConsulte condiciones de financiación y cotización de su seguro Toyota a nuestro equipo comercial.\nAceptamos su vehículo como parte de pago con TASACIÓN GRATUITA\nEntregamos su vehículo en cualquier punto de la península (consultar presupuesto).",
  lexusBrandArg: "¡Últimas unidades de entrega inmediata!\nLlévate este coche financiando, con 24 meses de garantía adicional, sujeto a condiciones de financiación con PRIVILEGE VO LFS.\nPuedes llevarte este coche con seguro a todo riesgo del primer año y con los mantenimientos contratados, además de un pack de accesorios. Consulta a nuestros comerciales.\nGarantizado a través del programa LEXUS SELECT, revisado en 150 puntos.\nGarantizado en caso de disconformidad puedes cambiar o devolver el vehículo (15 días o 1.000Kms)\nRecogemos su vehículo como parte de pago, tasación on-line.\nConsultar ubicación del vehículo. El anuncio puede contener errores, no tiene carácter contractual. El precio no incluye gastos de gestión y transferencia: 300€ a incluir.",
  otrosBrandArg: "GRUPOBAFER, ESPECIALISTAS EN VEHICULOS DE OCASION!\nVEHICULO NACIONAL, REVISADO EN 150 PUNTOS.\nFINANCIACION 100%\nGARANTIA DE 12 MESES\nGASTOS DE GESTION 300€ NO INCLUIDOS EN EL PRECIO\nTASACION DE SU VEHICULO USADO SIN COMPROMISO\nVENTA 100% ON LINE SI LO DESEA\nENVIAMOS A TODA ESPAÑA, PIDA SU PRESUPUESTO\nESTE MES, 2000€ DE DESCUENTO POR FINANCIACION, MINIMO 15000€.",
  maquetacionEnabled: true,
  stockPackAiEnabled: true,
  emailNewAppraisalSubject: "NUEVA TASACIÓN PENDIENTE: {brand_model} - {plate}",
  emailNewAppraisalTemplate: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
  <h2 style="color: #1a365d;">Nueva Tasación Pendiente</h2>
  <p>Se ha creado una nueva tasación que requiere atención.</p>
  <div style="background-color: #f7fafc; padding: 15px; border-radius: 8px; margin: 20px 0;">
    <ul style="list-style-type: none; padding: 0; margin: 0;">
      <li style="margin-bottom: 10px;"><strong>Vehículo:</strong> {brand_model}</li>
      <li style="margin-bottom: 10px;"><strong>Matrícula:</strong> {plate}</li>
      <li style="margin-bottom: 10px;"><strong>Vendedor/Cliente:</strong> {user_name}</li>
      <li><strong>Delegación:</strong> {delegacion}</li>
    </ul>
  </div>
  <p>
    <a href="{app_url}" style="background-color: #2b6cb0; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
      Acceder a la Aplicación
    </a>
  </p>
</div>`,
  emailAppraisalPricedSubject: "TU COCHE HA SIDO TASADO: {brand_model} - {plate}",
  emailAppraisalPricedTemplate: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
  <h2 style="color: #276749;">Vehículo Tasado</h2>
  <p>Tu tasación ha recibido un precio por parte de nuestros tasadores.</p>
  <div style="background-color: #f0fff4; padding: 15px; border-radius: 8px; margin: 20px 0;">
    <ul style="list-style-type: none; padding: 0; margin: 0;">
      <li style="margin-bottom: 10px;"><strong>Vehículo:</strong> {brand_model}</li>
      <li style="margin-bottom: 10px;"><strong>Matrícula:</strong> {plate}</li>
      <li style="margin-bottom: 10px;"><strong>Precio Final Ofertado:</strong> <span style="font-size: 1.2em; font-weight: bold; color: #276749;">{final_offer} €</span></li>
    </ul>
  </div>
  <p>
    <a href="{app_url}" style="background-color: #2f855a; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
      Revisar Tasación
    </a>
  </p>
</div>`,
  emailAppraisalReminderSubject: "⚠️ Recordatorio: {num_pending} tasaciones pendientes de tasar (>24 horas)",
  emailAppraisalReminderTemplate: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
  <div style="text-align: center; border-bottom: 2px solid #e53e3e; padding-bottom: 20px; margin-bottom: 20px;">
    <h2 style="color: #e53e3e; margin: 0; font-size: 20px; text-transform: uppercase;">Recordatorio de Tasaciones Pendientes</h2>
    <p style="color: #718096; margin: 5px 0 0 0; font-size: 13px;">Plataforma de Tasación Inteligente BAFER</p>
  </div>
  
  <p style="color: #2d3748; font-size: 14px; line-height: 1.5;">
    Hola,
  </p>
  <p style="color: #2d3748; font-size: 14px; line-height: 1.5;">
    Hay <strong>{num_pending}</strong> vehículo(s) en el sistema que llevan <strong>más de 24 horas sin tasar</strong>. A continuación se detallan los vehículos pendientes:
  </p>

  <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 12px; text-align: left;">
    <thead>
      <tr style="background-color: #f7fafc; border-bottom: 2px solid #edf2f7;">
        <th style="padding: 12px; color: #4a5568; font-weight: bold;">Vehículo</th>
        <th style="padding: 12px; color: #4a5568; font-weight: bold;">Matrícula</th>
        <th style="padding: 12px; color: #4a5568; font-weight: bold;">Bastidor</th>
        <th style="padding: 12px; color: #4a5568; font-weight: bold;">Introducido el</th>
        <th style="padding: 12px; text-align: center; color: #4a5568; font-weight: bold;">Pendiente</th>
        <th style="padding: 12px; color: #4a5568; font-weight: bold;">Tasador</th>
      </tr>
    </thead>
    <tbody>
      {items_table}
    </tbody>
  </table>

  <div style="margin-top: 30px; padding: 15px; background-color: #f7fafc; border-radius: 8px; border-left: 4px solid #e53e3e;">
    <p style="margin: 0; font-size: 12px; color: #4a5568; line-height: 1.5;">
      Por favor, accede a la plataforma para completar la valoración de estos vehículos lo antes posible.
    </p>
  </div>

  <div style="text-align: center; margin-top: 30px; font-size: 11px; color: #a0aec0; border-top: 1px solid #edf2f7; padding-top: 15px;">
    Este es un correo automático de recordatorio generado por el sistema. Si no deseas recibir estas notificaciones, puedes desactivarlas en la sección <strong>Usuarios</strong> de tu panel de control.
  </div>
</div>`,
  emailUserInvitationSubject: "Invitación de acceso - Tasación Inteligente VO (Grupo BAFER)",
  emailUserInvitationTemplate: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
  <div style="text-align: center; border-bottom: 2px solid #e53e3e; padding-bottom: 20px; margin-bottom: 20px;">
    <h2 style="color: #e53e3e; margin: 0; font-size: 20px; text-transform: uppercase;">Invitación a la Plataforma</h2>
    <p style="color: #718096; margin: 5px 0 0 0; font-size: 13px;">Tasación Inteligente VO - Grupo BAFER</p>
  </div>
  <p style="color: #2d3748; font-size: 14px; line-height: 1.6;">
    Hola <strong>{username}</strong>,
  </p>
  <p style="color: #2d3748; font-size: 14px; line-height: 1.6;">
    Se te ha dado de alta con perfil de <strong>Invitado</strong> en la plataforma de <strong>Tasación Inteligente VO de Grupo BAFER</strong>.
  </p>
  <div style="background-color: #f7fafc; border: 1px solid #e2e8f0; padding: 18px; border-radius: 10px; margin: 24px 0;">
    <p style="margin: 0 0 10px 0; font-size: 12px; font-weight: bold; color: #4a5568; text-transform: uppercase;">Tus credenciales de acceso:</p>
    <ul style="list-style-type: none; padding: 0; margin: 0; font-size: 14px; color: #2d3748;">
      <li style="margin-bottom: 8px;"><strong>Usuario / Correo:</strong> <span style="font-family: monospace; background-color: #edf2f7; padding: 2px 6px; border-radius: 4px;">{email}</span></li>
      <li><strong>Contraseña temporal:</strong> <span style="font-family: monospace; background-color: #edf2f7; padding: 2px 6px; border-radius: 4px; font-weight: bold; color: #c53030;">{password}</span></li>
    </ul>
  </div>
  <div style="text-align: center; margin: 30px 0;">
    <a href="{app_url}" style="background-color: #e53e3e; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
      Acceder a la Plataforma
    </a>
  </div>
  <p style="font-size: 12px; color: #a0aec0; text-align: center; margin-top: 24px; border-top: 1px solid #edf2f7; padding-top: 16px;">
    Te recomendamos cambiar tu contraseña tras iniciar sesión por primera vez. Si tienes alguna duda, contacta con el administrador.
  </p>
</div>`
};

export default function PromptManagement() {
  const [prompts, setPrompts] = useState<AIPrompts>(DEFAULT_PROMPTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const [feedbacks, setFeedbacks] = useState<ValuationFeedback[]>([]);
  const [loadingFeedbacks, setLoadingFeedbacks] = useState(true);
  const [feedbackToDelete, setFeedbackToDelete] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    const fetchPrompts = async () => {
      try {
        const docRef = doc(db, 'settings', 'ai_prompts');
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          setPrompts({ ...DEFAULT_PROMPTS, ...docSnap.data() });
        }
      } catch (err) {
        console.error("Error fetching prompts:", err);
        handleFirestoreError(err, OperationType.GET, 'settings/ai_prompts');
      } finally {
        setLoading(false);
      }
    };

    const fetchFeedbacks = async () => {
      try {
        const snap = await getDocs(collection(db, 'valuation_feedback'));
        const list: ValuationFeedback[] = [];
        snap.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as ValuationFeedback);
        });
        setFeedbacks(list);
      } catch (err) {
        console.error("Error fetching feedbacks:", err);
        handleFirestoreError(err, OperationType.GET, 'valuation_feedback');
      } finally {
        setLoadingFeedbacks(false);
      }
    };

    fetchPrompts();
    fetchFeedbacks();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatus(null);
    try {
      await setDoc(doc(db, 'settings', 'ai_prompts'), prompts);
      setStatus({ type: 'success', message: 'Configuración guardada correctamente' });
      setTimeout(() => setStatus(null), 3000);
    } catch (err) {
      console.error("Error saving prompts:", err);
      setStatus({ type: 'error', message: 'Error al guardar la configuración' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleApproved = async (item: ValuationFeedback) => {
    try {
      const docRef = doc(db, 'valuation_feedback', item.id);
      await updateDoc(docRef, { is_approved: !item.is_approved });
      setFeedbacks(prev => prev.map(f => f.id === item.id ? { ...f, is_approved: !f.is_approved } : f));
    } catch (err) {
      console.error("Error toggling approval:", err);
      handleFirestoreError(err, OperationType.UPDATE, `valuation_feedback/${item.id}`);
    }
  };

  const handleDeleteFeedback = (id: string) => {
    setFeedbackToDelete(id);
  };

  const confirmDeleteFeedback = async () => {
    if (!feedbackToDelete) return;
    try {
      await deleteDoc(doc(db, 'valuation_feedback', feedbackToDelete));
      setFeedbacks(prev => prev.filter(f => f.id !== feedbackToDelete));
    } catch (err) {
      console.error("Error deleting feedback:", err);
      handleFirestoreError(err, OperationType.DELETE, `valuation_feedback/${feedbackToDelete}`);
    } finally {
      setFeedbackToDelete(null);
    }
  };

  const resetToDefault = () => {
    setShowResetConfirm(true);
  };

  const confirmResetToDefault = () => {
    setPrompts(DEFAULT_PROMPTS);
    setShowResetConfirm(false);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 size={40} className="text-toyota-red animate-spin" />
        <p className="text-xs font-black uppercase text-gray-400 tracking-widest italic animate-pulse">Cargando Prompts...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-20">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-gray-100">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-toyota-red text-white rounded-2xl flex items-center justify-center shadow-lg shadow-red-100 flex-shrink-0">
            <Sparkles size={24} />
          </div>
          <div>
            <h2 className="text-base sm:text-xl font-black uppercase tracking-tight text-gray-900 leading-none italic">Gestión de Prompts IA</h2>
            <p className="text-[9px] sm:text-[10px] text-gray-500 font-bold uppercase mt-1 tracking-widest leading-tight">Configura las instrucciones de maquetación para Gemini</p>
          </div>
        </div>
        <div className="flex gap-2 w-full sm:w-auto justify-end">
          <button 
            onClick={resetToDefault}
            className="p-3 bg-gray-50 text-gray-400 hover:text-toyota-red rounded-xl transition-all hover:bg-red-50 flex-shrink-0"
            title="Restablecer valores por defecto"
          >
            <RotateCcw size={20} />
          </button>
          <button 
            onClick={handleSave}
            disabled={saving}
            className="btn-primary flex items-center justify-center gap-2 !py-3 !px-4 sm:!px-8 shadow-xl shadow-red-100 hover:scale-105 active:scale-95 transition-all flex-1 sm:flex-none"
          >
            {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
            <span className="text-xs sm:text-sm font-black uppercase italic whitespace-nowrap">Guardar Cambios</span>
          </button>
        </div>
      </div>

      {status && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-4 rounded-2xl flex items-center gap-3 font-bold text-xs uppercase tracking-tight shadow-sm ${
            status.type === 'success' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-red-50 text-red-600 border border-red-100'
          }`}
        >
          {status.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          {status.message}
        </motion.div>
      )}

      <div className="grid grid-cols-1 gap-6">

        <div className="space-y-4 pt-4">
          <div className="flex items-center gap-2 ml-2">
            <div className="w-1 h-4 bg-toyota-red rounded-full" />
            <h3 className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Plantillas de Argumentos de Venta (CRM)</h3>
          </div>
          <div className="grid grid-cols-1 gap-6">
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-3">
              <label className="text-xs font-black uppercase text-gray-700 block ml-1 italic">Plantilla Toyota</label>
              <textarea 
                className="input-field min-h-[160px] text-xs leading-relaxed" 

                value={prompts.toyotaBrandArg || ''}
                onChange={e => setPrompts({...prompts, toyotaBrandArg: e.target.value})}
                placeholder="Introducir plantilla para Toyota..."
              />
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-3">
              <label className="text-xs font-black uppercase text-gray-700 block ml-1 italic">Plantilla Lexus</label>
              <textarea 
                className="input-field min-h-[160px] text-xs leading-relaxed" 
                value={prompts.lexusBrandArg || ''}
                onChange={e => setPrompts({...prompts, lexusBrandArg: e.target.value})}
                placeholder="Introducir plantilla para Lexus..."
              />
            </div>
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-3">
              <label className="text-xs font-black uppercase text-gray-700 block ml-1 italic">Plantilla Otras Marcas</label>
              <textarea 
                className="input-field min-h-[160px] text-xs leading-relaxed" 
                value={prompts.otrosBrandArg || ''}
                onChange={e => setPrompts({...prompts, otrosBrandArg: e.target.value})}
                placeholder="Introducir plantilla para otras marcas..."
              />
            </div>
          </div>
        </div>

        {/* Email Notification Templates Section */}
        <div className="space-y-4 pt-4">
          <div className="flex items-center gap-2 ml-2">
            <div className="w-1 h-4 bg-toyota-red rounded-full" />
            <h3 className="text-[10px] font-black uppercase text-gray-400 tracking-widest flex items-center gap-2">
              <Mail size={14} className="text-toyota-red" />
              Plantillas de Correos Electrónicos de Notificación
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-6">
            {/* Template 1: Nueva Tasación Pendiente */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h4 className="text-sm font-black uppercase text-gray-900 italic">1. Notificación de Nueva Tasación Creada</h4>
                  <p className="text-[10px] text-gray-500 font-medium">Se envía a administradores y tasadores cuando un vendedor o comercial registra una tasación.</p>
                </div>
                <span className="text-[10px] bg-blue-50 text-blue-700 font-extrabold px-3 py-1 rounded-full uppercase border border-blue-100">
                  Para Admins / Tasadores
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Asunto del Correo</label>
                  <input 
                    type="text" 
                    className="input-field text-xs font-semibold"
                    value={prompts.emailNewAppraisalSubject || ''}
                    onChange={e => setPrompts({...prompts, emailNewAppraisalSubject: e.target.value})}
                    placeholder="Ej: NUEVA TASACIÓN PENDIENTE: {brand_model} - {plate}"
                  />
                </div>

                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Plantilla del Cuerpo (HTML)</label>
                  <textarea 
                    className="input-field min-h-[180px] text-xs font-mono leading-relaxed" 
                    value={prompts.emailNewAppraisalTemplate || ''}
                    onChange={e => setPrompts({...prompts, emailNewAppraisalTemplate: e.target.value})}
                    placeholder="Cuerpo HTML del correo..."
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                  <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Variables dinámicas disponibles:</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{brand_model}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{plate}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{user_name}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{delegacion}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{app_url}'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Template 2: Tasación Completada / Precio Asignado */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h4 className="text-sm font-black uppercase text-gray-900 italic">2. Notificación de Vehículo Tasado (Precio Asignado)</h4>
                  <p className="text-[10px] text-gray-500 font-medium">Se envía al comercial/vendedor creador de la tasación cuando un tasador asigna la valoración final.</p>
                </div>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 font-extrabold px-3 py-1 rounded-full uppercase border border-emerald-100">
                  Para el Vendedor
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Asunto del Correo</label>
                  <input 
                    type="text" 
                    className="input-field text-xs font-semibold"
                    value={prompts.emailAppraisalPricedSubject || ''}
                    onChange={e => setPrompts({...prompts, emailAppraisalPricedSubject: e.target.value})}
                    placeholder="Ej: TU COCHE HA SIDO TASADO: {brand_model} - {plate}"
                  />
                </div>

                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Plantilla del Cuerpo (HTML)</label>
                  <textarea 
                    className="input-field min-h-[180px] text-xs font-mono leading-relaxed" 
                    value={prompts.emailAppraisalPricedTemplate || ''}
                    onChange={e => setPrompts({...prompts, emailAppraisalPricedTemplate: e.target.value})}
                    placeholder="Cuerpo HTML del correo..."
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                  <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Variables dinámicas disponibles:</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{brand_model}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{plate}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{final_offer}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{app_url}'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Email 3: Recuperación / Restablecimiento de Contraseña */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h4 className="text-sm font-black uppercase text-gray-900 italic">3. Restablecimiento de Contraseña</h4>
                  <p className="text-[10px] text-gray-500 font-medium">Se envía a cualquier usuario cuando solicita restablecer su contraseña desde la pantalla de inicio.</p>
                </div>
                <span className="text-[10px] bg-blue-50 text-blue-700 font-extrabold px-3 py-1 rounded-full uppercase border border-blue-100">
                  Seguridad y Accesos
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Asunto del Correo</label>
                  <input 
                    type="text" 
                    className="input-field text-xs font-semibold"
                    value={prompts.emailPasswordResetSubject || ''}
                    onChange={e => setPrompts({...prompts, emailPasswordResetSubject: e.target.value})}
                    placeholder="Ej: Restablecer contraseña - Tasación Inteligente VO (Grupo BAFER)"
                  />
                </div>

                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Plantilla del Cuerpo (HTML)</label>
                  <textarea 
                    className="input-field min-h-[180px] text-xs font-mono leading-relaxed" 
                    value={prompts.emailPasswordResetTemplate || ''}
                    onChange={e => setPrompts({...prompts, emailPasswordResetTemplate: e.target.value})}
                    placeholder="Cuerpo HTML del correo..."
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                  <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Variables dinámicas disponibles:</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{email}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{reset_link}'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Email 4: Recordatorio de Tasaciones Pendientes (>24 horas) */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h4 className="text-sm font-black uppercase text-gray-900 italic">4. Recordatorio de Tasaciones Pendientes (&gt;24h)</h4>
                  <p className="text-[10px] text-gray-500 font-medium">Se envía de forma programada a los tasadores y administradores con la recopilación de todos los coches que llevan más de 24h sin tasar.</p>
                </div>
                <span className="text-[10px] bg-red-50 text-red-700 font-extrabold px-3 py-1 rounded-full uppercase border border-red-100">
                  Consolidado Programado
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Asunto del Correo</label>
                  <input 
                    type="text" 
                    className="input-field text-xs font-semibold"
                    value={prompts.emailAppraisalReminderSubject || ''}
                    onChange={e => setPrompts({...prompts, emailAppraisalReminderSubject: e.target.value})}
                    placeholder="Ej: ⚠️ Recordatorio: {num_pending} tasaciones pendientes de tasar (>24 horas)"
                  />
                </div>

                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Plantilla del Cuerpo (HTML)</label>
                  <textarea 
                    className="input-field min-h-[180px] text-xs font-mono leading-relaxed" 
                    value={prompts.emailAppraisalReminderTemplate || ''}
                    onChange={e => setPrompts({...prompts, emailAppraisalReminderTemplate: e.target.value})}
                    placeholder="Cuerpo HTML del correo..."
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                  <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Variables dinámicas disponibles:</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{num_pending}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{items_table}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{app_url}'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Template 5: Invitación de Usuarios (Acceso Invitado) */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div>
                  <h4 className="text-sm font-black uppercase text-gray-900 italic">5. Notificación de Alta e Invitación de Usuario</h4>
                  <p className="text-[10px] text-gray-500 font-medium">Se envía automáticamente a los usuarios invitados cuando un administrador los da de alta desde Usuarios &amp; Permisos con su contraseña temporal y enlace de acceso.</p>
                </div>
                <span className="text-[10px] bg-purple-50 text-purple-700 font-extrabold px-3 py-1 rounded-full uppercase border border-purple-100">
                  Alta de Invitados
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Asunto del Correo</label>
                  <input 
                    type="text" 
                    className="input-field text-xs font-semibold"
                    value={prompts.emailUserInvitationSubject || ''}
                    onChange={e => setPrompts({...prompts, emailUserInvitationSubject: e.target.value})}
                    placeholder="Ej: Invitación de acceso - Tasación Inteligente VO (Grupo BAFER)"
                  />
                </div>

                <div>
                  <label className="text-xs font-black uppercase text-gray-700 block mb-1 italic">Plantilla del Cuerpo (HTML)</label>
                  <textarea 
                    className="input-field min-h-[180px] text-xs font-mono leading-relaxed" 
                    value={prompts.emailUserInvitationTemplate || ''}
                    onChange={e => setPrompts({...prompts, emailUserInvitationTemplate: e.target.value})}
                    placeholder="Cuerpo HTML del correo..."
                  />
                </div>

                <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                  <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Variables dinámicas disponibles:</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{email}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{username}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{password}'}</span>
                    <span className="bg-white border border-gray-200 px-2 py-0.5 rounded-lg text-[10px] font-mono text-gray-700 font-bold">{'{app_url}'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>



        {/* Valuation Feedback Management Section */}
        <div className="space-y-4 pt-6">
          <div className="flex items-center gap-2 ml-2">
            <div className="w-1 h-4 bg-toyota-red rounded-full" />
            <h3 className="text-[10px] font-black uppercase text-gray-400 tracking-widest">Feedback y Calibración de Tasaciones IA</h3>
          </div>
          
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-gray-700 uppercase">Ajustes y Correcciones de Tasadores</p>
              <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                A continuación se muestra el feedback enviado por los tasadores cuando marcan una sugerencia de precio como incorrecta.
                Al activar el botón <strong className="text-emerald-600">Aprobado / Calibrar Agente (SÍ)</strong>, estas indicaciones se añadirán automáticamente como contexto histórico al prompt de tasación de Gemini para que ajuste de forma más precisa sus valoraciones.
              </p>
            </div>

            {loadingFeedbacks ? (
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 py-6">
                <Loader2 size={16} className="animate-spin" />
                Cargando feedback histórico...
              </div>
            ) : feedbacks.length === 0 ? (
              <div className="p-8 border border-dashed border-gray-200 rounded-2xl text-center">
                <p className="text-xs text-gray-400 font-bold uppercase tracking-tight">No hay ningún feedback registrado todavía</p>
                <p className="text-[10px] text-gray-400 mt-1">Los comentarios negativos de tasaciones aparecerán aquí para calibrar al agente.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {feedbacks.map((fb, idx) => (
                  <div key={`fb-${fb.id || 'notset'}-${idx}`} className="p-4 bg-gray-50 hover:bg-neutral-100/50 rounded-2xl border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-colors">
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-white border border-neutral-200 px-2.5 py-1 rounded-full text-[10px] font-extrabold text-neutral-800 uppercase shadow-sm">
                          {fb.vehicle_details}
                        </span>
                        <span className="bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-full text-[10px] font-extrabold text-indigo-700 shadow-sm">
                          Sugerencia IA: {formatoMiles(fb.ai_recommended_price)} €
                        </span>
                      </div>
                      <p className="text-xs text-neutral-600 bg-white p-2.5 rounded-xl border border-neutral-100 leading-relaxed font-medium">
                        "{fb.feedback_text}"
                      </p>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center">
                      <button
                        type="button"
                        onClick={() => handleToggleApproved(fb)}
                        className={`flex items-center gap-1 text-[10px] font-black uppercase tracking-tight py-2 px-3 rounded-xl transition-all shadow-sm border ${
                          fb.is_approved
                            ? 'bg-emerald-500 text-white border-emerald-600 hover:bg-emerald-600'
                            : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {fb.is_approved ? <ThumbsUp size={12} /> : <ThumbsDown size={12} />}
                        {fb.is_approved ? 'Calibrando (SÍ)' : 'Aprobar Calibración'}
                      </button>

                      {feedbackToDelete === fb.id ? (
                        <div className="flex items-center gap-1.5 animate-fade-in bg-red-50/50 p-1 rounded-xl border border-red-100">
                          <button
                            type="button"
                            onClick={() => setFeedbackToDelete(null)}
                            className="text-[10px] font-bold uppercase tracking-tight py-1 px-2 bg-white hover:bg-gray-100 text-gray-500 rounded-lg transition-all border border-gray-200"
                          >
                            No
                          </button>
                          <button
                            type="button"
                            onClick={confirmDeleteFeedback}
                            className="text-[10px] font-black uppercase tracking-tight py-1 px-2 bg-red-600 text-white hover:bg-red-700 rounded-lg transition-all border border-red-600 shadow-sm"
                          >
                            Eliminar ✓
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDeleteFeedback(fb.id)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors border border-transparent hover:border-red-100"
                          title="Eliminar feedback"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals de confirmación custom (evitan confirm() de navegador que se bloquea en iframe) */}
      <AnimatePresence>
        {showResetConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-gray-100 space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <RotateCcw size={24} />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black uppercase text-gray-900 italic">¿Restablecer prompts por defecto?</h3>
                <p className="text-xs text-gray-500 font-medium leading-relaxed">
                  Esta acción restaurará todas las instrucciones de maquetación y argumentos de venta del sistema a sus valores originales de fábrica. Perderás los cambios que no hayas guardado.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="flex-1 py-2.5 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-xl transition-all border border-gray-200/40"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmResetToDefault}
                  className="flex-1 py-2.5 text-xs font-black uppercase tracking-wider text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-all shadow-md shadow-amber-100"
                >
                  Sí, Restablecer
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
