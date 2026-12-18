import type express from 'express';
import {
  DEFAULT_APPRAISAL_ALERT_RULES,
  normalizeAlertRules,
  evaluateAppraisalAlerts,
  buildAppraisalAlertEmail,
  type AppraisalAlertRule,
} from '../../lib/appraisalAlerts.js';
import { sendEmail } from '../../services/emailService.js';

export interface AlertsRouteDeps {
  app: express.Express;
  requireAdmin: express.RequestHandler;
  requireStaff: express.RequestHandler;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; data: () => any }>;
  safeGetDocs: (
    collectionName: string,
    filters?: Array<{ field: string; op: any; value: any }>,
    reqOverride?: any
  ) => Promise<{ docs: Array<{ id: string; data: () => any }> }>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: { merge?: boolean }, reqOverride?: any) => Promise<void>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
}

export const SETTINGS_ALERTS_DOC_ID = 'appraisal_alerts';

async function loadAlertRules(
  safeGetDoc: AlertsRouteDeps['safeGetDoc'],
  req?: express.Request
): Promise<AppraisalAlertRule[]> {
  try {
    const snap = await safeGetDoc('settings', SETTINGS_ALERTS_DOC_ID, req);
    if (snap.exists) {
      const data = snap.data();
      if (data && Array.isArray(data.rules)) {
        return normalizeAlertRules(data.rules);
      }
    }
  } catch (err: any) {
    console.warn('[Alerts] Could not load settings/appraisal_alerts, using defaults:', err?.message || err);
  }
  return DEFAULT_APPRAISAL_ALERT_RULES.map((r) => ({
    ...r,
    recipientRoles: [...r.recipientRoles],
    extraEmails: [...(r.extraEmails || [])],
  }));
}

async function resolveRecipientsForRule(
  rule: AppraisalAlertRule,
  safeGetDocs: AlertsRouteDeps['safeGetDocs'],
  req?: express.Request
): Promise<string[]> {
  const emailSet = new Set<string>();
  for (const extra of rule.extraEmails || []) {
    const cleaned = String(extra || '').trim().toLowerCase();
    if (cleaned.includes('@')) emailSet.add(cleaned);
  }

  const wantedRoles = new Set((rule.recipientRoles || []).map((r) => String(r || '').trim()).filter(Boolean));
  if (wantedRoles.size > 0) {
    try {
      const usersSnap = await safeGetDocs('users', undefined, req);
      for (const docSnap of usersSnap.docs) {
        const u = docSnap.data() || {};
        if (u.deleted === true) continue;
        const role = String(u.role || '').trim();
        const baseRole = String(u.base_role || '').trim();
        if ((role && wantedRoles.has(role)) || (baseRole && wantedRoles.has(baseRole))) {
          const email = String(u.email || '').trim().toLowerCase();
          if (email.includes('@')) {
            emailSet.add(email);
          }
        }
      }
    } catch (err: any) {
      console.warn('[Alerts] Error resolving recipients from users collection:', err?.message || err);
    }
  }

  return Array.from(emailSet);
}

export function registerAlertsRoutes(deps: AlertsRouteDeps) {
  const {
    app,
    requireAdmin,
    requireStaff,
    safeGetDoc,
    safeGetDocs,
    safeSetDoc,
    safeUpdateDoc,
    runWithReqAuth,
  } = deps;

  // GET /api/alerts/rules — Admin or Staff can inspect active alert rules
  app.get('/api/alerts/rules', requireStaff, async (req, res) => {
    try {
      const rules = await runWithReqAuth(req, () => loadAlertRules(safeGetDoc, req));
      return res.json({ success: true, rules });
    } catch (err: any) {
      console.error('[Alerts] GET /api/alerts/rules failed:', err);
      return res.status(500).json({ error: err?.message || 'Error al obtener las reglas de alertas' });
    }
  });

  // PUT /api/alerts/rules — Admin only: create, edit, reorder, enable/disable, or delete rules
  app.put('/api/alerts/rules', requireAdmin, async (req, res) => {
    try {
      const rawRules = req.body?.rules;
      if (!Array.isArray(rawRules)) {
        return res.status(400).json({ error: 'Se requiere un array válido en "rules".' });
      }

      const normalized = normalizeAlertRules(rawRules).map((r) => ({
        ...r,
        updatedAt: new Date().toISOString(),
      }));

      await runWithReqAuth(req, async () => {
        await safeSetDoc(
          'settings',
          SETTINGS_ALERTS_DOC_ID,
          {
            rules: normalized,
            updated_at: new Date().toISOString(),
            updated_by: (req as any).user?.email || (req as any).user?.uid || 'admin',
          },
          { merge: true },
          req
        );
      });

      return res.json({ success: true, rules: normalized });
    } catch (err: any) {
      console.error('[Alerts] PUT /api/alerts/rules failed:', err);
      return res.status(500).json({ error: err?.message || 'Error al guardar las reglas de alertas' });
    }
  });

  // POST /api/alerts/evaluate — Authenticated users trigger rule evaluation on appraisal save/create
  app.post('/api/alerts/evaluate', async (req, res) => {
    try {
      const { appraisalId, appraisalData, appUrl } = req.body || {};
      if (!appraisalData || typeof appraisalData !== 'object') {
        return res.status(400).json({ error: 'Faltan datos de la tasación en appraisalData.' });
      }

      const result = await runWithReqAuth(req, async () => {
        const rules = await loadAlertRules(safeGetDoc, req);

        let alreadySent: string[] = Array.isArray(appraisalData.alerts_sent)
          ? appraisalData.alerts_sent.map(String)
          : [];

        const cleanId = appraisalId ? String(appraisalId).trim() : '';
        if (cleanId && !cleanId.includes('/')) {
          try {
            const existingSnap = await safeGetDoc('appraisals', cleanId, req);
            if (existingSnap.exists) {
              const existingSent = existingSnap.data()?.alerts_sent;
              if (Array.isArray(existingSent)) {
                alreadySent = Array.from(new Set([...alreadySent, ...existingSent.map(String)]));
              }
            }
          } catch {
            // Non-blocking fallback if read fails
          }
        }

        const triggered = evaluateAppraisalAlerts(appraisalData, rules, alreadySent);
        if (triggered.length === 0) {
          return { triggeredCount: 0, emailsSent: 0, triggeredRules: [] as string[] };
        }

        const newlySentSignatures: string[] = [];
        const triggeredRuleIds: string[] = [];
        let emailsSent = 0;

        for (const alert of triggered) {
          const recipients = await resolveRecipientsForRule(alert.rule, safeGetDocs, req);
          if (recipients.length === 0) {
            console.warn(`[Alerts] Rule "${alert.rule.id}" matched but has 0 recipient emails.`);
            continue;
          }

          const emailContent = buildAppraisalAlertEmail({
            appraisal: appraisalData,
            alert,
            appUrl,
          });

          try {
            await sendEmail({
              to: recipients,
              subject: emailContent.subject,
              html: emailContent.html,
              text: emailContent.text,
            });
            emailsSent += 1;
            newlySentSignatures.push(alert.signature);
            triggeredRuleIds.push(alert.rule.id);
          } catch (mailErr: any) {
            console.error(`[Alerts] Failed sending alert email for rule "${alert.rule.id}":`, mailErr?.message || mailErr);
          }
        }

        if (cleanId && !cleanId.includes('/') && newlySentSignatures.length > 0) {
          const mergedSignatures = Array.from(new Set([...alreadySent, ...newlySentSignatures])).slice(-50);
          try {
            await safeUpdateDoc(
              'appraisals',
              cleanId,
              { alerts_sent: mergedSignatures },
              req
            );
          } catch (persistErr: any) {
            console.warn('[Alerts] Could not persist alerts_sent deduplication:', persistErr?.message || persistErr);
          }
        }

        return {
          triggeredCount: triggered.length,
          emailsSent,
          triggeredRules: triggeredRuleIds,
        };
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      console.error('[Alerts] POST /api/alerts/evaluate failed:', err);
      return res.status(500).json({ error: err?.message || 'Error al evaluar alertas de tasación' });
    }
  });

  // POST /api/alerts/test — Admin only: send a test alert email for a given rule
  app.post('/api/alerts/test', requireAdmin, async (req, res) => {
    try {
      const { rule, testEmail, appUrl } = req.body || {};
      const normalized = normalizeAlertRules(rule ? [rule] : []);
      if (normalized.length === 0) {
        return res.status(400).json({ error: 'Regla de alerta inválida.' });
      }
      const targetRule = normalized[0];

      const result = await runWithReqAuth(req, async () => {
        const recipients = testEmail && String(testEmail).includes('@')
          ? [String(testEmail).trim().toLowerCase()]
          : await resolveRecipientsForRule(targetRule, safeGetDocs, req);

        if (recipients.length === 0) {
          return { sent: false, recipients: [] as string[], error: 'No hay destinatarios configurados para esta regla.' };
        }

        const sampleAppraisal = {
          brand_model: 'Toyota Corolla 125H Active (PRUEBA)',
          plate: '0000TST',
          km: targetRule.type === 'km_threshold' ? targetRule.threshold + 12500 : 85000,
          delegacion: 'Grupo Bafer',
          appraiser_user_name: (req as any).user?.email || 'Admin',
          valuation_data: {
            initialOffer: 14500,
            finalOffer:
              targetRule.type === 'ai_price_deviation'
                ? 15000 + targetRule.threshold + 250
                : targetRule.type === 'offer_threshold'
                  ? targetRule.threshold + 500
                  : 15500,
            offerAuthorizer: 'Dirección VO',
          },
          market_recommendation: {
            recommendedOffer: 15000,
          },
          year: new Date().getFullYear() - (targetRule.type === 'vehicle_age' ? targetRule.threshold + 1 : 3),
        };

        const sampleAlert = {
          rule: targetRule,
          metricValue: sampleAppraisal.km,
          signature: `test:${targetRule.id}`,
          summary: `[PRUEBA] Simulación de regla "${targetRule.name}" (umbral configurado: ${targetRule.threshold}).`,
        };

        const emailContent = buildAppraisalAlertEmail({
          appraisal: sampleAppraisal,
          alert: sampleAlert,
          appUrl,
        });

        await sendEmail({
          to: recipients,
          subject: `[PRUEBA] ${emailContent.subject}`,
          html: emailContent.html,
          text: emailContent.text,
        });

        return { sent: true, recipients };
      });

      if (!result.sent) {
        return res.status(400).json({ error: result.error });
      }
      return res.json({ success: true, recipients: result.recipients });
    } catch (err: any) {
      console.error('[Alerts] POST /api/alerts/test failed:', err);
      return res.status(500).json({ error: err?.message || 'Error al enviar correo de prueba de alerta' });
    }
  });
}
