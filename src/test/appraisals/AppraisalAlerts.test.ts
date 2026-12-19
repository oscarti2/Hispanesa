// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';
import {
  DEFAULT_APPRAISAL_ALERT_RULES,
  normalizeAlertRules,
  evaluateAppraisalAlerts,
  buildAppraisalAlertEmail,
  type AppraisalAlertRule,
} from '../../lib/appraisalAlerts';

const sendEmailMock = vi.fn(async () => ({ messageId: 'mock-msg-id' }));
vi.mock('../../services/emailService.js', () => ({
  configurarRegistroCorreosBloqueados: () => {},
  correoDesactivado: () => false,
  COLECCION_CORREOS_BLOQUEADOS: 'correos_bloqueados',
  sendEmail: (...args: any[]) => (sendEmailMock as any)(...args),
}));

import { registerAlertsRoutes } from '../../server/routes/alertsRoutes';

describe('Appraisal Alerts — motor de evaluación y rutas API', () => {
  beforeEach(() => {
    sendEmailMock.mockClear();
  });

  it('incluye las 2 reglas por defecto activas (>150.000 km y desviación ±750 € vs IA)', () => {
    expect(DEFAULT_APPRAISAL_ALERT_RULES).toHaveLength(2);
    const kmRule = DEFAULT_APPRAISAL_ALERT_RULES.find((r) => r.type === 'km_threshold');
    const devRule = DEFAULT_APPRAISAL_ALERT_RULES.find((r) => r.type === 'ai_price_deviation');
    expect(kmRule?.enabled).toBe(true);
    expect(kmRule?.threshold).toBe(150000);
    expect(kmRule?.recipientRoles).toEqual(expect.arrayContaining(['tasador', 'tasador-creador']));

    expect(devRule?.enabled).toBe(true);
    expect(devRule?.threshold).toBe(750);
    expect(devRule?.recipientRoles).toEqual(expect.arrayContaining(['tasador', 'tasador-creador']));
  });

  it('dispara alerta de km cuando supera estrictamente el umbral y no cuando es igual o inferior', () => {
    const low = evaluateAppraisalAlerts({ plate: '1111AAA', km: 150000 }, DEFAULT_APPRAISAL_ALERT_RULES);
    expect(low).toHaveLength(0);

    const high = evaluateAppraisalAlerts({ plate: '2222BBB', km: '152.500 km' }, DEFAULT_APPRAISAL_ALERT_RULES);
    expect(high).toHaveLength(1);
    expect(high[0].rule.id).toBe('km_over_150k');
    expect(high[0].metricValue).toBe(152500);
  });

  it('dispara alerta de desviación IA tanto por encima (+750 €) como por debajo (-750 €)', () => {
    const within = evaluateAppraisalAlerts(
      {
        plate: '3333CCC',
        km: 80000,
        market_recommendation: { recommendedOffer: 15000 },
        valuation_data: { finalOffer: 15749 },
      },
      DEFAULT_APPRAISAL_ALERT_RULES
    );
    expect(within).toHaveLength(0);

    const above = evaluateAppraisalAlerts(
      {
        plate: '4444DDD',
        km: 80000,
        market_recommendation: { recommendedOffer: 15000 },
        valuation_data: { finalOffer: 15750 },
      },
      DEFAULT_APPRAISAL_ALERT_RULES
    );
    expect(above).toHaveLength(1);
    expect(above[0].rule.id).toBe('ai_deviation_750');
    expect(above[0].deviationValue).toBe(750);

    const below = evaluateAppraisalAlerts(
      {
        plate: '5555EEE',
        km: 80000,
        market_recommendation: { recommendedOffer: 15000 },
        valuation_data: { finalOffer: 14100 },
      },
      DEFAULT_APPRAISAL_ALERT_RULES
    );
    expect(below).toHaveLength(1);
    expect(below[0].rule.id).toBe('ai_deviation_750');
    expect(below[0].deviationValue).toBe(-900);
  });

  it('soporta reglas personalizadas (offer_threshold y vehicle_age), reglas desactivadas y deduplicación por firma', () => {
    const customRules: AppraisalAlertRule[] = normalizeAlertRules([
      {
        id: 'high_offer',
        name: 'Oferta > 35.000 €',
        type: 'offer_threshold',
        threshold: 35000,
        enabled: true,
        recipientRoles: ['tasador-creador'],
      },
      {
        id: 'old_car',
        name: 'Antigüedad > 10 años',
        type: 'vehicle_age',
        threshold: 10,
        enabled: true,
        recipientRoles: ['tasador'],
      },
      {
        id: 'disabled_km',
        name: 'Desactivada',
        type: 'km_threshold',
        threshold: 1000,
        enabled: false,
        recipientRoles: ['tasador'],
      },
    ]);

    const appraisal = {
      plate: '6666FFF',
      km: 95000,
      year: 2012,
      valuation_data: { finalOffer: 40000 },
    };

    const first = evaluateAppraisalAlerts(appraisal, customRules);
    expect(first.map((t) => t.rule.id).sort()).toEqual(['high_offer', 'old_car']);

    // Al pasar el array de firmas ya enviadas, no vuelve a dispararse hasta que cambie el valor
    const sentSignatures = first.map((t) => t.signature);

    const duplicate = evaluateAppraisalAlerts(appraisal, customRules, sentSignatures);
    expect(duplicate).toHaveLength(0);

    // Si cambia la oferta a 42.000 €, la firma cambia y vuelve a disparar solo esa alerta
    const changed = evaluateAppraisalAlerts(
      { ...appraisal, valuation_data: { finalOffer: 42000 } },
      customRules,
      sentSignatures
    );
    expect(changed.map((t) => t.rule.id)).toEqual(['high_offer']);
  });

  it('construye un email HTML escapado y legible con los datos del vehículo', () => {
    const sample = {
      plate: '7777GGG',
      brand_model: 'Toyota Corolla <Hybrid>',
      km: 185000,
      delegacion: 'Madrid Norte',
      vendedor_name: 'Óscar',
      market_recommendation: { recommendedOffer: 12000 },
      valuation_data: { initialOffer: 13000, finalOffer: 13500, offerAuthorizer: 'Jefe VO' },
    };
    const triggered = evaluateAppraisalAlerts(sample, DEFAULT_APPRAISAL_ALERT_RULES);
    expect(triggered).toHaveLength(2);
    const email = buildAppraisalAlertEmail({
      appraisal: sample,
      alert: triggered[0],
      appUrl: 'https://apraivia.grupobafer.com',
    });
    expect(email.subject).toContain('7777GGG');
    expect(email.html).not.toContain('<Hybrid>');
    expect(email.html).toContain('&lt;Hybrid&gt;');
  });

  describe('Express routes /api/alerts/*', () => {
    async function withServer(
      handler: (baseUrl: string, state: { savedRules: any; updatedAppraisals: Record<string, any> }) => Promise<void>
    ) {
      const app = express();
      app.use(express.json());
      const state: { savedRules: any; updatedAppraisals: Record<string, any> } = {
        savedRules: null,
        updatedAppraisals: {},
      };

      const users = [
        { id: 'u1', data: () => ({ role: 'tasador', email: 'tasador1@bafer.es', deleted: false }) },
        { id: 'u2', data: () => ({ role: 'tasador-creador', email: 'resp@bafer.es', deleted: false }) },
        { id: 'u3', data: () => ({ role: 'custom_jefe_vo', base_role: 'tasador', email: 'custom.tasador@bafer.es' }) },
        { id: 'u4', data: () => ({ role: 'vendedor', email: 'vendedor@bafer.es' }) },
      ];

      app.use((req, _res, next) => {
        const roleHeader = String(req.headers['x-test-role'] || '');
        if (roleHeader) {
          (req as any).user = { uid: `uid-${roleHeader}`, email: `${roleHeader}@bafer.es`, role: roleHeader };
        }
        next();
      });

      const requireAdmin: express.RequestHandler = (req, res, next) => {
        if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Admin requerido' });
        next();
      };
      const requireStaff: express.RequestHandler = (req, res, next) => {
        const r = (req as any).user?.role;
        if (r !== 'admin' && r !== 'tasador' && r !== 'tasador-creador') {
          return res.status(403).json({ error: 'Staff requerido' });
        }
        next();
      };

      registerAlertsRoutes({
        app,
        requireAdmin,
        requireStaff,
        safeGetDoc: async (col, id) => {
          if (col === 'settings' && id === 'appraisal_alerts' && state.savedRules) {
            return { exists: true, data: () => ({ rules: state.savedRules }) };
          }
          if (col === 'appraisals' && state.updatedAppraisals[id]) {
            return { exists: true, data: () => state.updatedAppraisals[id] };
          }
          return { exists: false, data: () => null };
        },
        safeGetDocs: async (col) => {
          if (col === 'users') return { docs: users };
          return { docs: [] };
        },
        safeSetDoc: async (_col, _id, data) => {
          state.savedRules = data.rules;
        },
        safeUpdateDoc: async (_col, id, data) => {
          state.updatedAppraisals[id] = { ...(state.updatedAppraisals[id] || {}), ...data };
        },
        runWithReqAuth: async (_req, fn) => fn(),
      });

      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address() as any;
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      try {
        await handler(baseUrl, state);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }

    it('protege GET/PUT /api/alerts/rules y guarda reglas personalizadas', async () => {
      await withServer(async (baseUrl, state) => {
        const rForbidden = await fetch(`${baseUrl}/api/alerts/rules`, {
          headers: { 'x-test-role': 'vendedor' },
        });
        expect(rForbidden.status).toBe(403);

        const rGet = await fetch(`${baseUrl}/api/alerts/rules`, {
          headers: { 'x-test-role': 'tasador' },
        });
        expect(rGet.status).toBe(200);
        const bodyGet: any = await rGet.json();
        expect(bodyGet.rules).toHaveLength(2);

        const rPutForbidden = await fetch(`${baseUrl}/api/alerts/rules`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-test-role': 'tasador' },
          body: JSON.stringify({ rules: [] }),
        });
        expect(rPutForbidden.status).toBe(403);

        const rPut = await fetch(`${baseUrl}/api/alerts/rules`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-test-role': 'admin' },
          body: JSON.stringify({
            rules: [
              ...DEFAULT_APPRAISAL_ALERT_RULES,
              {
                id: 'custom_200k',
                name: 'Más de 200.000 km',
                type: 'km_threshold',
                threshold: 200000,
                enabled: true,
                recipientRoles: ['tasador'],
                extraEmails: ['direccion@bafer.es'],
              },
            ],
          }),
        });
        expect(rPut.status).toBe(200);
        expect(state.savedRules).toHaveLength(3);
      });
    });

    it('evalúa alertas, envía email a roles + base_role + extraEmails y deduplica reenvíos', async () => {
      await withServer(async (baseUrl, state) => {
        state.savedRules = [
          {
            ...DEFAULT_APPRAISAL_ALERT_RULES[0],
            extraEmails: ['extra@bafer.es'],
          },
          DEFAULT_APPRAISAL_ALERT_RULES[1],
        ];

        const payload = {
          appraisalId: 'appr-123',
          appraisalData: {
            plate: '9090ZZZ',
            brand_model: 'Toyota Yaris',
            km: 175000,
            market_recommendation: { recommendedOffer: 10000 },
            valuation_data: { finalOffer: 11200 },
          },
        };

        const r1 = await fetch(`${baseUrl}/api/alerts/evaluate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-test-role': 'tasador' },
          body: JSON.stringify(payload),
        });
        expect(r1.status).toBe(200);
        const body1: any = await r1.json();
        expect(body1.triggeredCount).toBe(2);
        expect(body1.emailsSent).toBe(2);
        expect(sendEmailMock).toHaveBeenCalledTimes(2);

        // Verifica destinatarios de la regla de km: tasador1 + resp + custom.tasador (por base_role) + extra
        const firstMailArg = (sendEmailMock.mock.calls[0] as any)[0];
        expect(firstMailArg.to).toContain('tasador1@bafer.es');
        expect(firstMailArg.to).toContain('resp@bafer.es');
        expect(firstMailArg.to).toContain('custom.tasador@bafer.es');
        expect(firstMailArg.to).toContain('extra@bafer.es');
        expect(firstMailArg.to).not.toContain('vendedor@bafer.es');

        // Reenvío inmediato con los mismos datos no vuelve a mandar emails gracias a alerts_sent
        const r2 = await fetch(`${baseUrl}/api/alerts/evaluate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-test-role': 'tasador' },
          body: JSON.stringify(payload),
        });
        const body2: any = await r2.json();
        expect(body2.triggeredCount).toBe(0);
        expect(sendEmailMock).toHaveBeenCalledTimes(2);
      });
    });
  });
});
