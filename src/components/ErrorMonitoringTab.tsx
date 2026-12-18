import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  Bell,
  CheckCircle2,
  RefreshCw,
  Search,
  Loader2,
  Eye,
  Trash2,
  X,
  Mail,
  Save,
  RotateCcw,
  ShieldAlert,
  Clock,
  Activity
} from 'lucide-react';
import {
  collection,
  getDocs,
  getDoc,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  DEFAULT_ERROR_ALERTING_CONFIG,
  summarizeAndFilterSystemErrors,
  buildClientFingerprint,
  redactSensitiveText,
  type SystemErrorRecord,
  type ErrorAlertingConfig,
  type ErrorSeverity,
} from '../lib/errorMonitoringHelpers';

interface MonitoringStats {
  total: number;
  openCount: number;
  criticalOpenCount: number;
  last24hCount: number;
  totalOccurrences: number;
}

const DEFAULT_CONFIG: ErrorAlertingConfig = {
  ...DEFAULT_ERROR_ALERTING_CONFIG,
};

export default function ErrorMonitoringTab() {
  const [errors, setErrors] = useState<SystemErrorRecord[]>([]);
  const [stats, setStats] = useState<MonitoringStats>({
    total: 0,
    openCount: 0,
    criticalOpenCount: 0,
    last24hCount: 0,
    totalOccurrences: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('open');
  const [severityFilter, setSeverityFilter] = useState<'all' | ErrorSeverity>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'server' | 'client' | 'firestore' | 'cron' | 'auth'>('all');

  // Detail modal
  const [selectedError, setSelectedError] = useState<SystemErrorRecord | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [clearingResolved, setClearingResolved] = useState(false);

  // Alerting config
  const [config, setConfig] = useState<ErrorAlertingConfig>(DEFAULT_CONFIG);
  const [emailsInput, setEmailsInput] = useState('');
  const [configLoading, setConfigLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const getAuthHeaders = async () => {
    const idToken = await auth.currentUser?.getIdToken();
    return {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    };
  };

  const fetchErrors = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/monitoring/errors?status=all&limit=250', { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error HTTP ${res.status}`);
      }
      const data = await res.json();
      setErrors(Array.isArray(data.errors) ? data.errors : []);
      if (data.stats) setStats(data.stats);
    } catch (apiErr: any) {
      try {
        const snap = await getDocs(collection(db, 'system_errors'));
        const summary = summarizeAndFilterSystemErrors(
          snap.docs.map((d) => ({ id: d.id, data: d.data() })),
          { status: 'all', limit: 250 }
        );
        setErrors(summary.errors);
        setStats(summary.stats);
      } catch (fbErr: any) {
        setLoadError(fbErr?.message || apiErr?.message || 'No se pudieron cargar los logs del sistema');
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchConfig = async () => {
    setConfigLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/monitoring/settings', { headers });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.config) {
        setConfig(data.config);
        setEmailsInput(Array.isArray(data.config.alert_emails) ? data.config.alert_emails.join(', ') : '');
      }
    } catch (apiErr) {
      try {
        const snap = await getDoc(doc(db, 'monitoring_config', 'error_alerting'));
        if (snap.exists() && snap.data()) {
          const d = snap.data() as Partial<ErrorAlertingConfig>;
          const merged: ErrorAlertingConfig = {
            ...DEFAULT_ERROR_ALERTING_CONFIG,
            ...d,
            alert_emails: Array.isArray(d.alert_emails) ? d.alert_emails : [],
          };
          setConfig(merged);
          setEmailsInput(merged.alert_emails.join(', '));
        }
      } catch (fbErr) {
        console.error('Error loading alerting config (API + Client SDK fallback):', apiErr, fbErr);
      }
    } finally {
      setConfigLoading(false);
    }
  };

  useEffect(() => {
    void fetchErrors();
    void fetchConfig();
  }, []);

  const filteredErrors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return errors.filter((item) => {
      if (statusFilter !== 'all' && (item.status || 'open') !== statusFilter) return false;
      if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (q) {
        const haystack = [
          item.message,
          item.category,
          item.route,
          item.user_email,
          item.user_role,
          item.fingerprint,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [errors, statusFilter, severityFilter, sourceFilter, searchQuery]);

  const handleToggleStatus = async (item: SystemErrorRecord) => {
    if (!item.id) return;
    const nextStatus = item.status === 'resolved' ? 'open' : 'resolved';
    setUpdatingId(item.id);
    try {
      let updatedViaApi = false;
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/monitoring/errors/${item.id}/status`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: nextStatus }),
        });
        updatedViaApi = res.ok;
      } catch {
        updatedViaApi = false;
      }

      if (!updatedViaApi) {
        const actor = auth.currentUser?.email || auth.currentUser?.uid || 'admin';
        await updateDoc(
          doc(db, 'system_errors', item.id),
          nextStatus === 'resolved'
            ? { status: 'resolved', resolved_by: actor, resolved_at: new Date().toISOString() }
            : { status: 'open', resolved_by: null, resolved_at: null }
        );
      }

      await fetchErrors();
      if (selectedError?.id === item.id) {
        setSelectedError((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'No se pudo actualizar el estado del error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleClearResolved = async () => {
    setClearingResolved(true);
    try {
      let deletedCount: number | null = null;
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/monitoring/errors/resolved', {
          method: 'DELETE',
          headers,
        });
        if (res.ok) {
          const data = await res.json();
          deletedCount = data.deleted || 0;
        }
      } catch {
        deletedCount = null;
      }

      if (deletedCount === null) {
        const snap = await getDocs(collection(db, 'system_errors'));
        const resolvedDocs = snap.docs.filter((d) => d.data()?.status === 'resolved');
        for (const d of resolvedDocs) {
          await deleteDoc(doc(db, 'system_errors', d.id));
        }
        deletedCount = resolvedDocs.length;
      }

      setFeedbackBanner({
        type: 'success',
        text: `Se han eliminado ${deletedCount} registros resueltos.`,
      });
      await fetchErrors();
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Error al limpiar registros resueltos' });
    } finally {
      setClearingResolved(false);
    }
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    setFeedbackBanner(null);
    try {
      const parsedEmails = Array.from(
        new Set(
          emailsInput
            .split(/[\s,;]+/)
            .map((s) => s.trim().toLowerCase())
            .filter((s) => s.includes('@'))
        )
      );
      const nextPayload: ErrorAlertingConfig = {
        ...config,
        alert_emails: parsedEmails,
        updated_at: new Date().toISOString(),
        updated_by: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
      };

      let savedConfig: ErrorAlertingConfig | null = null;
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/monitoring/settings', {
          method: 'POST',
          headers,
          body: JSON.stringify(nextPayload),
        });
        if (res.ok) {
          const data = await res.json();
          savedConfig = data.config || nextPayload;
        }
      } catch {
        savedConfig = null;
      }

      if (!savedConfig) {
        await setDoc(doc(db, 'monitoring_config', 'error_alerting'), nextPayload, { merge: true });
        savedConfig = nextPayload;
      }

      setConfig(savedConfig);
      setEmailsInput((savedConfig.alert_emails || []).join(', '));
      setFeedbackBanner({ type: 'success', text: 'Configuración de alertas guardada correctamente.' });
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Error al guardar la configuración de alertas' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestAlert = async () => {
    setTestingAlert(true);
    setFeedbackBanner(null);
    try {
      let apiResult: { ok: boolean; alerted?: boolean } | null = null;
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/monitoring/test-alert', {
          method: 'POST',
          headers,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          apiResult = { ok: true, alerted: Boolean(data.alerted) };
        }
      } catch {
        apiResult = null;
      }

      if (apiResult?.ok) {
        setFeedbackBanner({
          type: 'success',
          text: apiResult.alerted
            ? 'Alerta de prueba registrada y correo enviado a los destinatarios.'
            : 'Alerta de prueba registrada en logs (correo no enviado: revisa configuración SMTP o destinatarios).',
        });
      } else {
        const nowIso = new Date().toISOString();
        const message = 'Alerta de prueba generada manualmente desde el panel de Logs & Alertas';
        await addDoc(collection(db, 'system_errors'), {
          fingerprint: buildClientFingerprint({
            source: 'client',
            category: 'test_alert',
            route: 'ErrorMonitoringTab/test-alert',
            message,
          }),
          severity: 'warning',
          source: 'client',
          category: 'test_alert',
          message: redactSensitiveText(message),
          route: 'ErrorMonitoringTab/test-alert',
          user_id: auth.currentUser?.uid || 'admin',
          ...(auth.currentUser?.email ? { user_email: auth.currentUser.email } : {}),
          user_role: 'admin',
          environment: 'client',
          occurrences: 1,
          first_seen_at: nowIso,
          last_seen_at: nowIso,
          alert_count: 0,
          status: 'open',
        });
        setFeedbackBanner({
          type: 'success',
          text: 'Alerta de prueba registrada en Firestore (correo SMTP no disponible sin servidor).',
        });
      }
      await fetchErrors();
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'No se pudo enviar la alerta de prueba' });
    } finally {
      setTestingAlert(false);
    }
  };

  const renderSeverityBadge = (severity: ErrorSeverity) => {
    if (severity === 'critical') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 border border-red-200">
          <ShieldAlert size={12} /> Crítico
        </span>
      );
    }
    if (severity === 'error') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
          <AlertCircle size={12} /> Error
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
        <AlertTriangle size={12} /> Aviso
      </span>
    );
  };

  const formatDate = (iso?: string) => {
    if (!iso) return 'N/D';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {feedbackBanner && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium flex items-center justify-between gap-3 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{feedbackBanner.text}</span>
          </div>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="opacity-60 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Cabecera */}
      <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-red-50 text-toyota-red rounded-xl flex items-center justify-center">
              <Activity size={22} />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 leading-tight">Monitorización de Errores y Alertas</h2>
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Captura en tiempo real de servidor, navegador, Firestore y tareas programadas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestAlert}
              disabled={testingAlert}
              className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5 border-amber-200 text-amber-800 hover:bg-amber-50"
            >
              {testingAlert ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
              Enviar Alerta de Prueba
            </button>
            <button
              type="button"
              onClick={handleClearResolved}
              disabled={clearingResolved}
              className="btn-secondary text-xs px-3 py-2 flex items-center gap-1.5"
            >
              {clearingResolved ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              Limpiar Resueltos
            </button>
            <button
              type="button"
              onClick={fetchErrors}
              disabled={loading}
              className="btn-primary text-xs px-4 py-2 flex items-center gap-1.5"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualizar
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
            <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Incidencias Abiertas</div>
            <div className="text-2xl font-black text-gray-900 mt-1">{stats.openCount}</div>
          </div>
          <div className="p-4 rounded-xl border border-red-100 bg-red-50/60">
            <div className="text-[10px] font-black uppercase tracking-wider text-red-600">Críticos Abiertos</div>
            <div className="text-2xl font-black text-red-700 mt-1">{stats.criticalOpenCount}</div>
          </div>
          <div className="p-4 rounded-xl border border-amber-100 bg-amber-50/60">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-700">Últimas 24 horas</div>
            <div className="text-2xl font-black text-amber-800 mt-1">{stats.last24hCount}</div>
          </div>
          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
            <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">Ocurrencias Totales</div>
            <div className="text-2xl font-black text-gray-900 mt-1">{stats.totalOccurrences}</div>
          </div>
        </div>
      </div>

      {/* Configuración de Alertas */}
      <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center">
            <Mail size={18} />
          </div>
          <div>
            <h3 className="font-bold text-gray-900 text-sm">Configuración de Alertas Automáticas</h3>
            <p className="text-xs text-gray-400">
              Agrupamos errores iguales por fingerprint y aplicamos espera antispam antes de volver a avisar
            </p>
          </div>
        </div>

        {configLoading ? (
          <div className="flex items-center gap-2 text-xs text-gray-400 py-4">
            <Loader2 size={16} className="animate-spin" /> Cargando configuración...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50/60 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-gray-800">Registro de Errores Activo</div>
                  <div className="text-[11px] text-gray-500">Guarda incidencias de frontend, backend y Firestore</div>
                </div>
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                  className="h-4 w-4 accent-red-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50/60 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-gray-800">Alertas por Correo Electrónico</div>
                  <div className="text-[11px] text-gray-500">Notifica al instante cuando supera la severidad mínima</div>
                </div>
                <input
                  type="checkbox"
                  checked={config.email_alerts_enabled}
                  onChange={(e) => setConfig((prev) => ({ ...prev, email_alerts_enabled: e.target.checked }))}
                  className="h-4 w-4 accent-red-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                  Destinatarios (vacío = todos los Admins)
                </label>
                <input
                  type="text"
                  placeholder="ops@bafer.es, admin@bafer.es"
                  value={emailsInput}
                  onChange={(e) => setEmailsInput(e.target.value)}
                  className="input-field w-full text-xs"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                  Severidad mínima
                </label>
                <select
                  value={config.min_severity}
                  onChange={(e) => setConfig((prev) => ({ ...prev, min_severity: e.target.value as ErrorSeverity }))}
                  className="input-field w-full text-xs"
                >
                  <option value="critical">Solo Críticos</option>
                  <option value="error">Errores y Críticos</option>
                  <option value="warning">Todos (incl. Avisos)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                    Cooldown (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={config.cooldown_minutes}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, cooldown_minutes: parseInt(e.target.value, 10) || 0 }))
                    }
                    className="input-field w-full text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider block mb-1">
                    Lento (ms)
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={config.slow_endpoint_threshold_ms}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        slow_endpoint_threshold_ms: parseInt(e.target.value, 10) || 5000,
                      }))
                    }
                    className="input-field w-full text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveConfig}
                disabled={savingConfig}
                className="btn-primary text-xs px-5 py-2 flex items-center gap-1.5"
              >
                {savingConfig ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Guardar Configuración de Alertas
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filtros y Tabla de Logs */}
      <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar mensaje, ruta, usuario..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field w-full pl-9 text-xs"
            />
          </div>

          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="input-field text-xs"
          >
            <option value="open">Estado: Abiertos</option>
            <option value="resolved">Estado: Resueltos</option>
            <option value="all">Estado: Todos</option>
          </select>

          <select
            aria-label="Filtrar por severidad"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as any)}
            className="input-field text-xs"
          >
            <option value="all">Severidad: Todas</option>
            <option value="critical">Crítico</option>
            <option value="error">Error</option>
            <option value="warning">Aviso</option>
          </select>

          <select
            aria-label="Filtrar por origen"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as any)}
            className="input-field text-xs"
          >
            <option value="all">Origen: Todos</option>
            <option value="server">Servidor</option>
            <option value="client">Navegador</option>
            <option value="firestore">Firestore</option>
            <option value="cron">CRON</option>
            <option value="auth">Auth</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-gray-400 gap-2">
            <Loader2 size={20} className="animate-spin text-toyota-red" />
            <span className="text-sm font-medium">Cargando incidencias...</span>
          </div>
        ) : loadError ? (
          <div className="p-6 text-center bg-red-50 border border-red-100 rounded-xl text-red-700 text-sm">
            {loadError}
          </div>
        ) : filteredErrors.length === 0 ? (
          <div className="py-12 text-center bg-gray-50/70 rounded-xl border border-dashed border-gray-200 text-gray-400">
            <CheckCircle2 size={28} className="mx-auto mb-2 text-emerald-500" />
            <p className="text-sm font-bold text-gray-600">No hay incidencias que coincidan con los filtros</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-100 text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  <th className="py-3 px-3">Última vez</th>
                  <th className="py-3 px-3">Severidad</th>
                  <th className="py-3 px-3">Origen / Categoría</th>
                  <th className="py-3 px-3">Mensaje</th>
                  <th className="py-3 px-3">Usuario</th>
                  <th className="py-3 px-3 text-center">Veces</th>
                  <th className="py-3 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredErrors.map((item) => (
                  <tr key={item.id || item.fingerprint} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-3 px-3 whitespace-nowrap text-gray-500">
                      <div className="flex items-center gap-1">
                        <Clock size={12} className="text-gray-400" />
                        {formatDate(item.last_seen_at)}
                      </div>
                      {item.alert_count ? (
                        <span className="text-[10px] text-amber-700 font-semibold">
                          {item.alert_count} alerta{item.alert_count > 1 ? 's' : ''} enviada{item.alert_count > 1 ? 's' : ''}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{renderSeverityBadge(item.severity)}</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-gray-800 uppercase text-[11px]">{item.source}</div>
                      <div className="text-gray-500 font-mono text-[11px]">{item.category}</div>
                    </td>
                    <td className="py-3 px-3 max-w-md">
                      <div className="font-medium text-gray-900 line-clamp-2 break-words">{item.message}</div>
                      {item.route && <div className="text-[11px] text-gray-400 font-mono truncate">{item.route}</div>}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="text-gray-800 font-medium">{item.user_email || item.user_id || 'Sistema'}</div>
                      {item.user_role && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-bold">
                          {item.user_role}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-gray-100 font-bold text-gray-800">
                        ×{item.occurrences || 1}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedError(item)}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100"
                          title="Ver detalle"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() => handleToggleStatus(item)}
                          className={`p-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 ${
                            item.status === 'resolved'
                              ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                          title={item.status === 'resolved' ? 'Reabrir' : 'Marcar como resuelto'}
                        >
                          {updatingId === item.id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : item.status === 'resolved' ? (
                            <RotateCcw size={14} />
                          ) : (
                            <CheckCircle2 size={14} />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Detalle */}
      {selectedError && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {renderSeverityBadge(selectedError.severity)}
                <span className="font-bold text-gray-900 text-sm">{selectedError.category}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedError(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="p-3 bg-red-50 border border-red-100 rounded-xl text-red-900 font-medium break-words">
                {selectedError.message}
              </div>

              <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
                <div><span className="text-gray-400 font-bold">Origen:</span> {selectedError.source}</div>
                <div><span className="text-gray-400 font-bold">Entorno:</span> {selectedError.environment}</div>
                <div><span className="text-gray-400 font-bold">Ruta / Op:</span> {selectedError.route || 'N/D'}</div>
                <div><span className="text-gray-400 font-bold">Usuario:</span> {selectedError.user_email || selectedError.user_id || 'Sistema'} ({selectedError.user_role || 'N/D'})</div>
                <div><span className="text-gray-400 font-bold">Primera vez:</span> {formatDate(selectedError.first_seen_at)}</div>
                <div><span className="text-gray-400 font-bold">Última vez:</span> {formatDate(selectedError.last_seen_at)}</div>
                <div><span className="text-gray-400 font-bold">Ocurrencias:</span> {selectedError.occurrences}</div>
                <div><span className="text-gray-400 font-bold">Fingerprint:</span> <code className="font-mono">{selectedError.fingerprint}</code></div>
              </div>

              {selectedError.stack && (
                <div>
                  <div className="font-bold text-gray-700 mb-1">Stack Trace</div>
                  <pre className="bg-gray-900 text-gray-100 p-3 rounded-xl overflow-x-auto whitespace-pre-wrap text-[11px]">
                    {selectedError.stack}
                  </pre>
                </div>
              )}

              {selectedError.context && (
                <div>
                  <div className="font-bold text-gray-700 mb-1">Contexto</div>
                  <pre className="bg-gray-50 border border-gray-200 text-gray-800 p-3 rounded-xl overflow-x-auto whitespace-pre-wrap text-[11px]">
                    {JSON.stringify(selectedError.context, null, 2)}
                  </pre>
                </div>
              )}
            </div>
            <div className="px-6 py-3 border-t border-gray-100 flex justify-end gap-2 bg-gray-50">
              <button
                type="button"
                onClick={() => handleToggleStatus(selectedError)}
                className="btn-primary text-xs px-4 py-2"
              >
                {selectedError.status === 'resolved' ? 'Reabrir Incidencia' : 'Marcar como Resuelta'}
              </button>
              <button type="button" onClick={() => setSelectedError(null)} className="btn-secondary text-xs px-4 py-2">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
