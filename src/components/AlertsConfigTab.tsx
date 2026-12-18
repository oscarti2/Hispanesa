import React, { useEffect, useState } from 'react';
import {
  Bell,
  Plus,
  Edit2,
  Trash2,
  Save,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Mail,
  RotateCcw,
} from 'lucide-react';
import {
  APPRAISAL_ALERT_TYPE_LABELS,
  ALERT_OPERATOR_LABELS,
  DEVIATION_DIRECTION_LABELS,
  DEFAULT_APPRAISAL_ALERT_RULES,
  type AppraisalAlertRule,
  type AppraisalAlertRuleType,
  type AlertComparisonOp,
  type DeviationDirection,
} from '../lib/appraisalAlerts';
import {
  fetchAppraisalAlertRules,
  saveAppraisalAlertRules,
  testAppraisalAlertRule,
} from '../services/alertsApi';

interface AlertsConfigTabProps {
  availableRoles: Array<{ id: string; label: string; isCustom?: boolean }>;
  currentUserEmail?: string;
  onFeedback?: (type: 'success' | 'error' | 'warning' | 'info', title: string, message: string) => void;
}

function formatRuleConditionBadge(rule: AppraisalAlertRule): string {
  if (rule.type === 'km_threshold') {
    const sym = rule.operator === 'gte' ? '≥' : rule.operator === 'lt' ? '<' : rule.operator === 'lte' ? '≤' : '>';
    return `${sym} ${Math.round(rule.threshold).toLocaleString('es-ES')} km`;
  }
  if (rule.type === 'ai_price_deviation') {
    const sym = rule.direction === 'above' ? '+' : rule.direction === 'below' ? '-' : '±';
    return `${sym}${Math.round(rule.threshold).toLocaleString('es-ES')} € vs IA`;
  }
  if (rule.type === 'offer_threshold') {
    const sym = rule.operator === 'gte' ? '≥' : rule.operator === 'lt' ? '<' : rule.operator === 'lte' ? '≤' : '>';
    return `Oferta ${sym} ${Math.round(rule.threshold).toLocaleString('es-ES')} €`;
  }
  const sym = rule.operator === 'gte' ? '≥' : rule.operator === 'lt' ? '<' : rule.operator === 'lte' ? '≤' : '>';
  return `Antigüedad ${sym} ${rule.threshold} años`;
}

const EMPTY_DRAFT: Omit<AppraisalAlertRule, 'id'> = {
  name: '',
  description: '',
  enabled: true,
  type: 'km_threshold',
  operator: 'gt',
  direction: 'both',
  threshold: 150000,
  recipientRoles: ['tasador', 'tasador-creador'],
  extraEmails: [],
  customMessage: '',
};

export default function AlertsConfigTab({
  availableRoles,
  currentUserEmail,
  onFeedback,
}: AlertsConfigTabProps) {
  const [rules, setRules] = useState<AppraisalAlertRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingRuleId, setTestingRuleId] = useState<string | null>(null);
  const [inlineMsg, setInlineMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal state for creating / editing an alert rule
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Omit<AppraisalAlertRule, 'id'>>(EMPTY_DRAFT);
  const [extraEmailsText, setExtraEmailsText] = useState('');

  const notify = (type: 'success' | 'error' | 'warning' | 'info', title: string, message: string) => {
    setInlineMsg({ type: type === 'error' ? 'error' : 'success', text: message });
    onFeedback?.(type, title, message);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAppraisalAlertRules()
      .then((loaded) => {
        if (!cancelled) setRules(loaded);
      })
      .catch(() => {
        if (!cancelled) setRules(DEFAULT_APPRAISAL_ALERT_RULES);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persistRules = async (nextRules: AppraisalAlertRule[], successMessage: string) => {
    setSaving(true);
    try {
      const saved = await saveAppraisalAlertRules(nextRules);
      setRules(saved);
      notify('success', 'Alertas guardadas', successMessage);
      return true;
    } catch (err: any) {
      notify('error', 'Error al guardar alertas', err?.message || 'No se pudieron guardar las reglas de alerta.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setDraft({
      ...EMPTY_DRAFT,
      recipientRoles: ['tasador', 'tasador-creador'],
    });
    setExtraEmailsText('');
    setModalOpen(true);
  };

  const openEditModal = (rule: AppraisalAlertRule) => {
    setEditingId(rule.id);
    setDraft({
      name: rule.name,
      description: rule.description || '',
      enabled: rule.enabled,
      type: rule.type,
      operator: rule.operator || 'gt',
      direction: rule.direction || 'both',
      threshold: rule.threshold,
      recipientRoles: [...(rule.recipientRoles || [])],
      extraEmails: [...(rule.extraEmails || [])],
      customMessage: rule.customMessage || '',
      isSystemDefault: rule.isSystemDefault,
    });
    setExtraEmailsText((rule.extraEmails || []).join(', '));
    setModalOpen(true);
  };

  const handleToggleRule = async (ruleId: string) => {
    const nextRules = rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r));
    await persistRules(nextRules, 'Estado de la alerta actualizado correctamente.');
  };

  const handleDeleteRule = async (ruleId: string) => {
    const target = rules.find((r) => r.id === ruleId);
    if (!target) return;
    const nextRules = rules.filter((r) => r.id !== ruleId);
    await persistRules(nextRules, `Alerta «${target.name}» eliminada.`);
  };

  const handleRestoreDefaults = async () => {
    const existingIds = new Set(rules.map((r) => r.id));
    const missingDefaults = DEFAULT_APPRAISAL_ALERT_RULES.filter((d) => !existingIds.has(d.id));
    if (missingDefaults.length === 0) {
      notify('info', 'Reglas por defecto', 'Las dos alertas por defecto (>150.000 km y ±750 € vs IA) ya están configuradas.');
      return;
    }
    await persistRules([...rules, ...missingDefaults], 'Se han restaurado las alertas recomendadas que faltaban.');
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      notify('warning', 'Nombre obligatorio', 'Indica un nombre descriptivo para la alerta.');
      return;
    }
    if (!Number.isFinite(Number(draft.threshold)) || Number(draft.threshold) < 0) {
      notify('warning', 'Umbral inválido', 'El valor umbral debe ser un número mayor o igual a 0.');
      return;
    }

    const parsedExtras = extraEmailsText
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@'));

    if (draft.recipientRoles.length === 0 && parsedExtras.length === 0) {
      notify('warning', 'Sin destinatarios', 'Selecciona al menos un rol destinatario o indica un correo adicional.');
      return;
    }

    const nextRule: AppraisalAlertRule = {
      id: editingId || `alert_${Date.now()}`,
      name: trimmedName,
      description: draft.description?.trim() || '',
      enabled: draft.enabled,
      type: draft.type,
      operator: draft.operator || 'gt',
      direction: draft.direction || 'both',
      threshold: Number(draft.threshold),
      recipientRoles: [...draft.recipientRoles],
      extraEmails: parsedExtras,
      customMessage: draft.customMessage?.trim() || '',
      isSystemDefault: draft.isSystemDefault,
    };

    const nextRules = editingId
      ? rules.map((r) => (r.id === editingId ? nextRule : r))
      : [...rules, nextRule];

    const ok = await persistRules(
      nextRules,
      editingId ? `Alerta «${nextRule.name}» actualizada.` : `Nueva alerta «${nextRule.name}» creada.`
    );
    if (ok) {
      setModalOpen(false);
    }
  };

  const handleTestRule = async (rule: AppraisalAlertRule) => {
    setTestingRuleId(rule.id);
    try {
      const res = await testAppraisalAlertRule(rule, currentUserEmail);
      notify(
        'success',
        'Correo de prueba enviado',
        `Se ha enviado una prueba de «${rule.name}» a: ${res.recipients.join(', ')}.`
      );
    } catch (err: any) {
      notify('error', 'Error al probar alerta', err?.message || 'No se pudo enviar el correo de prueba.');
    } finally {
      setTestingRuleId(null);
    }
  };

  const toggleDraftRole = (roleId: string) => {
    setDraft((prev) => ({
      ...prev,
      recipientRoles: prev.recipientRoles.includes(roleId)
        ? prev.recipientRoles.filter((r) => r !== roleId)
        : [...prev.recipientRoles, roleId],
    }));
  };

  const getRoleName = (roleId: string) =>
    availableRoles.find((r) => r.id === roleId)?.label || roleId;

  return (
    <div className="space-y-6" data-testid="alerts-config-tab">
      <section className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center shrink-0">
              <Bell size={22} />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 leading-tight">Alertas Automáticas de Tasación</h2>
              <p className="text-[11px] font-medium text-gray-500 mt-0.5">
                Configura reglas que envían correo automático a los tasadores o roles elegidos cuando se supera un umbral.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              disabled={saving}
              className="px-3 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              title="Restaurar las alertas recomendadas si se borraron"
            >
              <RotateCcw size={14} />
              Restaurar por defecto
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              data-testid="btn-new-alert-rule"
              className="btn-primary flex items-center gap-2 text-xs px-4 py-2.5 cursor-pointer"
            >
              <Plus size={16} />
              Nueva Alerta
            </button>
          </div>
        </div>

        {inlineMsg && (
          <div
            className={`mb-5 px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              inlineMsg.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            {inlineMsg.type === 'error' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
            <span>{inlineMsg.text}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-gray-400 gap-2">
            <Loader2 className="animate-spin text-toyota-red" size={22} />
            <span className="text-sm font-medium">Cargando reglas de alertas...</span>
          </div>
        ) : rules.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-gray-200 rounded-2xl bg-gray-50/50">
            <Bell size={28} className="mx-auto text-gray-300 mb-2" />
            <p className="text-sm font-bold text-gray-600">No hay alertas configuradas</p>
            <p className="text-xs text-gray-400 mt-1">
              Crea una alerta nueva o pulsa «Restaurar por defecto» para activar los controles de +150.000 km y ±750 € frente a la IA.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {rules.map((rule) => (
              <div
                key={rule.id}
                data-testid={`alert-rule-card-${rule.id}`}
                className={`rounded-2xl border p-4 sm:p-5 transition-all ${
                  rule.enabled
                    ? 'bg-white border-gray-200 shadow-xs'
                    : 'bg-gray-50/70 border-gray-150 opacity-75'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          rule.enabled
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {rule.enabled ? 'Activa' : 'Pausada'}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800">
                        {formatRuleConditionBadge(rule)}
                      </span>
                      <span className="text-[10px] font-bold text-gray-400 uppercase">
                        {APPRAISAL_ALERT_TYPE_LABELS[rule.type]}
                      </span>
                    </div>

                    <h3 className="text-sm font-black text-gray-900">{rule.name}</h3>
                    {rule.description && (
                      <p className="text-xs text-gray-500 leading-relaxed">{rule.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-bold uppercase text-gray-400 flex items-center gap-1 mr-1">
                        <Mail size={11} /> Destinatarios:
                      </span>
                      {rule.recipientRoles.map((r) => (
                        <span
                          key={`${rule.id}-role-${r}`}
                          className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-bold"
                        >
                          {getRoleName(r)}
                        </span>
                      ))}
                      {(rule.extraEmails || []).map((em) => (
                        <span
                          key={`${rule.id}-mail-${em}`}
                          className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold"
                        >
                          {em}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    <button
                      type="button"
                      onClick={() => handleToggleRule(rule.id)}
                      disabled={saving}
                      aria-label={`Alternar estado de ${rule.name}`}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                        rule.enabled ? 'bg-toyota-red' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          rule.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTestRule(rule)}
                      disabled={testingRuleId === rule.id}
                      className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition cursor-pointer"
                      title="Enviar correo de prueba"
                    >
                      {testingRuleId === rule.id ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Send size={16} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(rule)}
                      aria-label={`Editar ${rule.name}`}
                      className="p-2 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition cursor-pointer"
                      title="Editar regla"
                    >
                      <Edit2 size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      disabled={saving}
                      aria-label={`Eliminar ${rule.name}`}
                      className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
                      title="Eliminar regla"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal Crear / Editar Regla de Alerta */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? 'Editar alerta de tasación' : 'Crear nueva alerta de tasación'}
            className="bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Bell size={18} />
                </div>
                <h3 className="text-base font-black text-gray-900">
                  {editingId ? 'Editar Regla de Alerta' : 'Nueva Regla de Alerta'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">Nombre de la alerta *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Vehículo con más de 150.000 km"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="input-field w-full"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">Descripción breve</label>
                <input
                  type="text"
                  placeholder="Cuándo se dispara y qué debe revisar el equipo"
                  value={draft.description || ''}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="input-field w-full"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">Tipo de control *</label>
                  <select
                    value={draft.type}
                    onChange={(e) => {
                      const nextType = e.target.value as AppraisalAlertRuleType;
                      const defaultThreshold =
                        nextType === 'km_threshold'
                          ? 150000
                          : nextType === 'ai_price_deviation'
                            ? 750
                            : nextType === 'offer_threshold'
                              ? 30000
                              : 10;
                      setDraft({
                        ...draft,
                        type: nextType,
                        threshold: editingId ? draft.threshold : defaultThreshold,
                      });
                    }}
                    className="input-field w-full"
                  >
                    {(Object.keys(APPRAISAL_ALERT_TYPE_LABELS) as AppraisalAlertRuleType[]).map((t) => (
                      <option key={t} value={t}>
                        {APPRAISAL_ALERT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                {draft.type === 'ai_price_deviation' ? (
                  <div>
                    <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">Sentido de desviación</label>
                    <select
                      value={draft.direction || 'both'}
                      onChange={(e) => setDraft({ ...draft, direction: e.target.value as DeviationDirection })}
                      className="input-field w-full"
                    >
                      {(Object.keys(DEVIATION_DIRECTION_LABELS) as DeviationDirection[]).map((dir) => (
                        <option key={dir} value={dir}>
                          {DEVIATION_DIRECTION_LABELS[dir]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">Condición</label>
                    <select
                      value={draft.operator || 'gt'}
                      onChange={(e) => setDraft({ ...draft, operator: e.target.value as AlertComparisonOp })}
                      className="input-field w-full"
                    >
                      {(Object.keys(ALERT_OPERATOR_LABELS) as AlertComparisonOp[]).map((op) => (
                        <option key={op} value={op}>
                          {ALERT_OPERATOR_LABELS[op]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                  Valor umbral ({draft.type === 'km_threshold' ? 'km' : draft.type === 'vehicle_age' ? 'años' : '€'}) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={draft.threshold}
                  onChange={(e) => setDraft({ ...draft, threshold: Number(e.target.value) })}
                  className="input-field w-full font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-2 block">Roles destinatarios del email</label>
                <div className="flex flex-wrap gap-2">
                  {availableRoles
                    .filter((r) => r.id !== 'invitado')
                    .map((r) => {
                      const selected = draft.recipientRoles.includes(r.id);
                      return (
                        <button
                          key={`draft-role-${r.id}`}
                          type="button"
                          onClick={() => toggleDraftRole(r.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            selected
                              ? 'bg-red-50 border-toyota-red text-toyota-red'
                              : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                  Correos adicionales (opcional, separados por comas)
                </label>
                <input
                  type="text"
                  placeholder="direccion@grupobafer.com, jefevo@grupobafer.com"
                  value={extraEmailsText}
                  onChange={(e) => setExtraEmailsText(e.target.value)}
                  className="input-field w-full"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-600 uppercase mb-1 block">
                  Mensaje incluido en el correo
                </label>
                <textarea
                  rows={3}
                  placeholder="Instrucciones para el equipo cuando salte esta alerta..."
                  value={draft.customMessage || ''}
                  onChange={(e) => setDraft({ ...draft, customMessage: e.target.value })}
                  className="input-field w-full"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                    className="w-4 h-4 accent-toyota-red"
                  />
                  Alerta activa inmediatamente
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary flex items-center gap-2 px-5 py-2 text-xs cursor-pointer"
                  >
                    {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {editingId ? 'Guardar cambios' : 'Crear alerta'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
