import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  DEFAULT_APPRAISAL_ALERT_RULES,
  normalizeAlertRules,
  type AppraisalAlertRule,
} from '../lib/appraisalAlerts';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken().catch(() => undefined);
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchAppraisalAlertRules(): Promise<AppraisalAlertRule[]> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/alerts/rules', { headers });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.rules)) {
        return normalizeAlertRules(data.rules);
      }
    }
  } catch {
    // Fallback to direct Firestore read
  }

  try {
    const snap = await getDoc(doc(db, 'settings', 'appraisal_alerts'));
    if (snap.exists()) {
      const data = snap.data();
      if (Array.isArray(data?.rules)) {
        return normalizeAlertRules(data.rules);
      }
    }
  } catch {
    // Use defaults
  }

  return DEFAULT_APPRAISAL_ALERT_RULES.map((r) => ({
    ...r,
    recipientRoles: [...r.recipientRoles],
    extraEmails: [...(r.extraEmails || [])],
  }));
}

export async function saveAppraisalAlertRules(rules: AppraisalAlertRule[]): Promise<AppraisalAlertRule[]> {
  const normalized = normalizeAlertRules(rules).map((r) => ({
    ...r,
    updatedAt: new Date().toISOString(),
  }));

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/alerts/rules', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ rules: normalized }),
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data?.rules) ? normalizeAlertRules(data.rules) : normalized;
    }
    const errData = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      throw new Error(errData?.error || 'No tienes permisos para guardar las reglas de alertas.');
    }
  } catch (err: any) {
    if (err?.message && (err.message.includes('permisos') || err.message.includes('inválid'))) {
      throw err;
    }
    // Fallback to direct Firestore write if API endpoint unavailable in tests/offline
  }

  await setDoc(
    doc(db, 'settings', 'appraisal_alerts'),
    {
      rules: normalized,
      updated_at: new Date().toISOString(),
    },
    { merge: true }
  );
  return normalized;
}

export async function testAppraisalAlertRule(
  rule: AppraisalAlertRule,
  testEmail?: string
): Promise<{ recipients: string[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/alerts/test', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      rule,
      testEmail,
      appUrl: typeof window !== 'undefined' ? window.location.origin : '',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'No se pudo enviar el correo de prueba.');
  }
  return { recipients: Array.isArray(data?.recipients) ? data.recipients : [] };
}

export async function evaluateAppraisalAlertsApi(params: {
  appraisalId?: string;
  appraisalData: Record<string, any>;
  appUrl?: string;
}): Promise<{ triggeredCount: number; emailsSent: number; triggeredRules: string[] } | null> {
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/alerts/evaluate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        appraisalId: params.appraisalId,
        appraisalData: params.appraisalData,
        appUrl: params.appUrl ?? (typeof window !== 'undefined' ? window.location.origin : ''),
      }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data) return null;
    return {
      triggeredCount: Number(data.triggeredCount || 0),
      emailsSent: Number(data.emailsSent || 0),
      triggeredRules: Array.isArray(data.triggeredRules) ? data.triggeredRules : [],
    };
  } catch {
    return null;
  }
}
