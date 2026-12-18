import React, { useState, useEffect } from 'react';
import { UserPlus, X, Send, Loader2, CheckCircle2, AlertCircle, Mail, Building2, Clock } from 'lucide-react';
import { auth } from '../lib/firebase';
import { getCatalogItems } from '../services/catalogService';

interface InviteUsersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function InviteUsersModal({ isOpen, onClose, onSuccess }: InviteUsersModalProps) {
  const [emails, setEmails] = useState('');
  const [delegacion, setDelegacion] = useState('');
  const [delegaciones, setDelegaciones] = useState<{ id: string; name: string }[]>([]);
  const [expiresInDays, setExpiresInDays] = useState<number>(1);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; title: string; message: string } | null>(null);
  const [inviteResult, setInviteResult] = useState<{
    total: number;
    successful: number;
    failed: number;
    results: Array<{
      email: string;
      success: boolean;
      error?: string;
      userId?: string;
      role?: string;
      emailSent?: boolean;
    }>;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setEmails('');
      setDelegacion('');
      setExpiresInDays(1);
      setFeedback(null);
      setInviteResult(null);

      // Load delegaciones
      getCatalogItems('delegaciones')
        .then(items => setDelegaciones(items))
        .catch(err => console.error("Error loading delegaciones for invite modal:", err));
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emails.trim()) {
      setFeedback({
        type: 'error',
        title: 'Campo requerido',
        message: 'Por favor, introduce al menos un correo electrónico para invitar.'
      });
      return;
    }

    setLoading(true);
    setFeedback(null);
    setInviteResult(null);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/users/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { 'Authorization': `Bearer ${idToken}` } : {})
        },
        body: JSON.stringify({
          emails,
          delegacion,
          expiresInDays,
          appUrl: window.location.origin
        })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Error al enviar invitaciones.');
      }

      setInviteResult(data);
      setEmails('');
      setFeedback({
        type: 'success',
        title: 'Invitaciones procesadas',
        message: `Se han procesado correctamente ${data.successful} de ${data.total} usuario(s) invitado(s).`
      });

      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      console.error("Error sending invites:", err);
      setFeedback({
        type: 'error',
        title: 'Error al invitar usuarios',
        message: err.message || 'No se pudieron procesar las invitaciones. Revisa los permisos y vuelve a intentarlo.'
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
      data-testid="invite-users-modal-backdrop"
    >
      <div 
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-gray-100 animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-invite-title"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b flex items-center justify-between bg-gradient-to-r from-purple-50 via-white to-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
              <UserPlus size={18} />
            </div>
            <div>
              <h3 id="modal-invite-title" className="text-sm font-black text-gray-900 tracking-wide uppercase">
                Invitar Usuarios
              </h3>
              <p className="text-[11px] text-gray-500 font-medium">
                Envía credenciales de acceso por correo a nuevos miembros
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            title="Cerrar modal"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[calc(85vh-130px)]">
          {feedback && (
            <div className={`p-3.5 rounded-xl border flex items-start gap-3 ${
              feedback.type === 'success' 
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                : 'bg-red-50 border-red-200 text-red-800'
            }`}>
              {feedback.type === 'success' ? (
                <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={18} className="text-red-600 flex-shrink-0 mt-0.5" />
              )}
              <div className="text-xs">
                <p className="font-bold">{feedback.title}</p>
                <p className="mt-0.5 opacity-90">{feedback.message}</p>
              </div>
            </div>
          )}

          <form id="invite-users-form" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1.5 flex items-center gap-1.5">
                <Mail size={14} className="text-purple-600" />
                <span>Correos electrónicos</span>
              </label>
              <textarea
                rows={3}
                className="input-field text-xs font-mono leading-relaxed"
                placeholder="usuario1@ejemplo.com, usuario2@concesionario.es"
                value={emails}
                onChange={e => setEmails(e.target.value)}
                required
                disabled={loading}
                autoFocus
              />
              <p className="text-[10px] text-gray-400 mt-1">
                Separa múltiples correos con comas. Se generará una contraseña aleatoria y se enviará un email con las credenciales de acceso.
              </p>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="text-purple-600" />
                  <span>Vigencia de la cuenta (expiración)</span>
                </span>
                <span className="text-[11px] font-mono text-purple-700 font-bold lowercase">
                  {expiresInDays} {expiresInDays === 1 ? 'día' : 'días'}
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {[1, 3, 7, 15, 30].map(days => (
                  <button
                    key={`preset-${days}`}
                    type="button"
                    onClick={() => setExpiresInDays(days)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-all border cursor-pointer ${
                      expiresInDays === days
                        ? 'bg-purple-100 border-purple-300 text-purple-800 font-bold shadow-xs'
                        : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {days === 1 ? '1 día (defecto)' : `${days} días`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={expiresInDays}
                  onChange={e => setExpiresInDays(Math.max(1, parseInt(e.target.value) || 1))}
                  className="input-field text-xs w-28 font-mono py-1.5"
                  disabled={loading}
                  aria-label="Días de expiración"
                />
                <span className="text-xs text-gray-500 font-medium">días de acceso</span>
              </div>

              <p className="text-[10px] text-gray-500 mt-1.5 bg-purple-50/50 p-2 rounded-lg border border-purple-100/60">
                📅 Caducará el <strong>{new Date(Date.now() + expiresInDays * 86400000).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</strong>. Una vez vencido, el usuario no podrá acceder salvo que sea reinvitado.
              </p>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1.5 flex items-center gap-1.5">
                <Building2 size={14} className="text-purple-600" />
                <span>Delegación / Concesionario (opcional)</span>
              </label>
              <select
                className="input-field text-xs"
                value={delegacion}
                onChange={e => setDelegacion(e.target.value)}
                disabled={loading}
              >
                <option value="">Sin delegación específica</option>
                {delegaciones.map(d => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>
            </div>
          </form>

          {inviteResult && inviteResult.results && (
            <div className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-100 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-purple-900">
                <span>Resultados ({inviteResult.successful}/{inviteResult.total} creados):</span>
                <span className="text-[11px] font-mono text-purple-700">{inviteResult.successful} éxito(s)</span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {inviteResult.results.map((res, idx) => (
                  <div 
                    key={`inv-item-${idx}`} 
                    className="flex items-center justify-between text-[11px] bg-white p-2 rounded-lg border border-purple-100"
                  >
                    <span className="font-mono text-gray-800 truncate max-w-[240px]">{res.email}</span>
                    {res.success ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-md">
                        <CheckCircle2 size={12} />
                        Invitado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] text-red-700 font-bold bg-red-50 px-2 py-0.5 rounded-md" title={res.error}>
                        <AlertCircle size={12} />
                        Error
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {inviteResult ? 'Cerrar' : 'Cancelar'}
          </button>
          <button
            type="submit"
            form="invite-users-form"
            disabled={loading || !emails.trim()}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin" size={14} />
                <span>Enviando...</span>
              </>
            ) : (
              <>
                <Send size={14} />
                <span>Enviar Invitaciones</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
