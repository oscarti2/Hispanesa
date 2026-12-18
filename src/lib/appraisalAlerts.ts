export type AppraisalAlertRuleType =
  | 'km_threshold'
  | 'ai_price_deviation'
  | 'offer_threshold'
  | 'vehicle_age';

export type AlertComparisonOp = 'gt' | 'gte' | 'lt' | 'lte';

export type DeviationDirection = 'both' | 'above' | 'below';

export interface AppraisalAlertRule {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  type: AppraisalAlertRuleType;
  /** Used by km_threshold, offer_threshold, and vehicle_age */
  operator?: AlertComparisonOp;
  /** Used by ai_price_deviation */
  direction?: DeviationDirection;
  threshold: number;
  /** Roles that should receive the email (supports built-in and custom roles) */
  recipientRoles: string[];
  /** Optional extra email addresses */
  extraEmails?: string[];
  /** Custom alert guidance shown in the email */
  customMessage?: string;
  isSystemDefault?: boolean;
  updatedAt?: string;
}

export interface TriggeredAppraisalAlert {
  rule: AppraisalAlertRule;
  metricValue: number;
  comparisonValue?: number;
  deviationValue?: number;
  signature: string;
  summary: string;
}

export const APPRAISAL_ALERT_TYPE_LABELS: Record<AppraisalAlertRuleType, string> = {
  km_threshold: 'Kilometraje del vehículo (km)',
  ai_price_deviation: 'Desviación oferta tasador vs IA (€)',
  offer_threshold: 'Importe de oferta final (€)',
  vehicle_age: 'Antigüedad del vehículo (años)',
};

export const ALERT_OPERATOR_LABELS: Record<AlertComparisonOp, string> = {
  gt: 'Mayor que (>)',
  gte: 'Mayor o igual que (≥)',
  lt: 'Menor que (<)',
  lte: 'Menor o igual que (≤)',
};

export const DEVIATION_DIRECTION_LABELS: Record<DeviationDirection, string> = {
  both: 'Por encima o por debajo (±)',
  above: 'Solo por encima (+)',
  below: 'Solo por debajo (-)',
};

export const DEFAULT_APPRAISAL_ALERT_RULES: AppraisalAlertRule[] = [
  {
    id: 'km_over_150k',
    name: 'Vehículo con más de 150.000 km',
    description:
      'Avisa a todos los tasadores cuando se tasa un coche que supera los 150.000 km para revisar la valoración en equipo.',
    enabled: true,
    type: 'km_threshold',
    operator: 'gt',
    threshold: 150000,
    recipientRoles: ['tasador', 'tasador-creador'],
    extraEmails: [],
    customMessage:
      'Se está tasando un vehículo con más de 150.000 km. Por favor, revisad la valoración con el equipo antes de aprobar o comprar el coche.',
    isSystemDefault: true,
  },
  {
    id: 'ai_deviation_750',
    name: 'Desviación de ±750 € frente a la IA',
    description:
      'Avisa a todos los tasadores cuando la oferta del tasador difiere en más de 750 € por encima o por debajo del precio sugerido por la IA.',
    enabled: true,
    type: 'ai_price_deviation',
    direction: 'both',
    threshold: 750,
    recipientRoles: ['tasador', 'tasador-creador'],
    extraEmails: [],
    customMessage:
      'La oferta introducida por el tasador presenta una diferencia significativa respecto al valor sugerido por la IA. Por favor, revisad la tasación entre el equipo antes de confirmar la compra.',
    isSystemDefault: true,
  },
];

function toFiniteNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const raw = String(val).trim();
  if (!raw) return null;
  // Strip currency/units/spaces first
  let cleaned = raw.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return null;
  // Spanish thousands format like "152.500" or "1.234.567,89"
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareNumeric(value: number, op: AlertComparisonOp, threshold: number): boolean {
  switch (op) {
    case 'gt':
      return value > threshold;
    case 'gte':
      return value >= threshold;
    case 'lt':
      return value < threshold;
    case 'lte':
      return value <= threshold;
    default:
      return value > threshold;
  }
}

function formatNumberEs(n: number): string {
  return Math.round(n).toLocaleString('es-ES');
}

function extractVehicleYear(appraisal: Record<string, any>): number | null {
  const rawYear = toFiniteNumber(appraisal.year);
  if (rawYear && rawYear >= 1950 && rawYear <= 2100) return rawYear;
  const regDate = String(
    appraisal.reg_date || appraisal.car_features?.reg_date || appraisal.car_features?.registration_date || ''
  ).trim();
  const match = regDate.match(/(19|20)\d{2}/);
  return match ? Number(match[0]) : null;
}

export function normalizeAlertRules(raw: unknown): AppraisalAlertRule[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_APPRAISAL_ALERT_RULES.map((r) => ({ ...r, recipientRoles: [...r.recipientRoles], extraEmails: [...(r.extraEmails || [])] }));
  }

  const validTypes: AppraisalAlertRuleType[] = [
    'km_threshold',
    'ai_price_deviation',
    'offer_threshold',
    'vehicle_age',
  ];
  const validOps: AlertComparisonOp[] = ['gt', 'gte', 'lt', 'lte'];
  const validDirs: DeviationDirection[] = ['both', 'above', 'below'];

  const out: AppraisalAlertRule[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, any>;
    const type = validTypes.includes(obj.type) ? (obj.type as AppraisalAlertRuleType) : null;
    const threshold = toFiniteNumber(obj.threshold);
    if (!type || threshold === null || threshold < 0) continue;

    const baseId = String(obj.id || `alert_${out.length + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const id = baseId && !seenIds.has(baseId) ? baseId : `alert_${Date.now()}_${out.length + 1}`;
    seenIds.add(id);

    const recipientRoles = Array.isArray(obj.recipientRoles)
      ? Array.from(new Set(obj.recipientRoles.map((r: unknown) => String(r || '').trim()).filter(Boolean)))
      : ['tasador', 'tasador-creador'];

    const extraEmails = Array.isArray(obj.extraEmails)
      ? Array.from(
          new Set(
            obj.extraEmails
              .map((e: unknown) => String(e || '').trim().toLowerCase())
              .filter((e: string) => e.includes('@'))
          )
        )
      : [];

    out.push({
      id,
      name: String(obj.name || APPRAISAL_ALERT_TYPE_LABELS[type]).trim().slice(0, 120),
      description: obj.description ? String(obj.description).trim().slice(0, 400) : '',
      enabled: obj.enabled !== false,
      type,
      operator: validOps.includes(obj.operator) ? (obj.operator as AlertComparisonOp) : 'gt',
      direction: validDirs.includes(obj.direction) ? (obj.direction as DeviationDirection) : 'both',
      threshold,
      recipientRoles,
      extraEmails,
      customMessage: obj.customMessage ? String(obj.customMessage).trim().slice(0, 1000) : '',
      isSystemDefault: Boolean(obj.isSystemDefault),
      updatedAt: obj.updatedAt ? String(obj.updatedAt) : undefined,
    });
  }

  return out;
}

/**
 * Evaluates all enabled appraisal alert rules against a single appraisal record.
 * Skips any rule whose exact (ruleId + metric + comparison) signature was already sent.
 */
export function evaluateAppraisalAlerts(
  appraisal: Record<string, any>,
  rules: AppraisalAlertRule[],
  alreadySentSignatures: string[] = [],
  nowYear: number = new Date().getFullYear()
): TriggeredAppraisalAlert[] {
  if (!appraisal || typeof appraisal !== 'object') return [];

  // Only evaluate tasaciones (never stock-only ALD/RENTING feeds)
  const carType = String(appraisal.car_type || '').toUpperCase();
  if (carType === 'ALD' || carType === 'RENTING') return [];

  const sentSet = new Set(alreadySentSignatures);
  const km = toFiniteNumber(appraisal.km ?? appraisal.car_features?.km);
  const finalOffer = toFiniteNumber(appraisal.valuation_data?.finalOffer ?? appraisal.final_offer);
  const aiRecommendedOffer = toFiniteNumber(
    appraisal.market_recommendation?.recommendedOffer ?? appraisal.ai_recommended_offer
  );
  const vehicleYear = extractVehicleYear(appraisal);

  const triggered: TriggeredAppraisalAlert[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.type === 'km_threshold') {
      if (km === null || km <= 0) continue;
      const op = rule.operator || 'gt';
      if (!compareNumeric(km, op, rule.threshold)) continue;
      const signature = `${rule.id}:km:${Math.round(km)}:${op}:${rule.threshold}`;
      if (sentSet.has(signature)) continue;
      triggered.push({
        rule,
        metricValue: km,
        signature,
        summary: `Kilometraje detectado: ${formatNumberEs(km)} km (umbral: ${ALERT_OPERATOR_LABELS[op]} ${formatNumberEs(rule.threshold)} km)`,
      });
    } else if (rule.type === 'ai_price_deviation') {
      if (finalOffer === null || finalOffer <= 0 || aiRecommendedOffer === null || aiRecommendedOffer <= 0) {
        continue;
      }
      const diff = finalOffer - aiRecommendedOffer;
      const absDiff = Math.abs(diff);
      const dir = rule.direction || 'both';
      const matches =
        dir === 'both'
          ? absDiff >= rule.threshold
          : dir === 'above'
            ? diff >= rule.threshold
            : diff <= -rule.threshold;
      if (!matches) continue;
      const signature = `${rule.id}:ai_dev:${Math.round(finalOffer)}:${Math.round(aiRecommendedOffer)}:${dir}:${rule.threshold}`;
      if (sentSet.has(signature)) continue;
      const sign = diff > 0 ? '+' : '';
      triggered.push({
        rule,
        metricValue: finalOffer,
        comparisonValue: aiRecommendedOffer,
        deviationValue: diff,
        signature,
        summary: `Oferta tasador: ${formatNumberEs(finalOffer)} € vs IA sugerida: ${formatNumberEs(aiRecommendedOffer)} € (desviación: ${sign}${formatNumberEs(diff)} €, umbral: ±${formatNumberEs(rule.threshold)} €)`,
      });
    } else if (rule.type === 'offer_threshold') {
      if (finalOffer === null || finalOffer <= 0) continue;
      const op = rule.operator || 'gt';
      if (!compareNumeric(finalOffer, op, rule.threshold)) continue;
      const signature = `${rule.id}:offer:${Math.round(finalOffer)}:${op}:${rule.threshold}`;
      if (sentSet.has(signature)) continue;
      triggered.push({
        rule,
        metricValue: finalOffer,
        signature,
        summary: `Oferta final: ${formatNumberEs(finalOffer)} € (umbral: ${ALERT_OPERATOR_LABELS[op]} ${formatNumberEs(rule.threshold)} €)`,
      });
    } else if (rule.type === 'vehicle_age') {
      if (vehicleYear === null) continue;
      const ageYears = Math.max(0, nowYear - vehicleYear);
      const op = rule.operator || 'gte';
      if (!compareNumeric(ageYears, op, rule.threshold)) continue;
      const signature = `${rule.id}:age:${ageYears}:${op}:${rule.threshold}`;
      if (sentSet.has(signature)) continue;
      triggered.push({
        rule,
        metricValue: ageYears,
        signature,
        summary: `Antigüedad del vehículo: ${ageYears} años (año ${vehicleYear}, umbral: ${ALERT_OPERATOR_LABELS[op]} ${rule.threshold} años)`,
      });
    }
  }

  return triggered;
}

function escapeHtmlBasic(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAppraisalAlertEmail(params: {
  appraisal: Record<string, any>;
  alert: TriggeredAppraisalAlert;
  appUrl?: string;
}): { subject: string; html: string; text: string } {
  const { appraisal, alert, appUrl } = params;
  const brandModel = String(appraisal.brand_model || 'Vehículo sin especificar').trim();
  const plate = String(appraisal.plate || 'Sin matrícula').trim().toUpperCase();
  const km = toFiniteNumber(appraisal.km ?? appraisal.car_features?.km);
  const finalOffer = toFiniteNumber(appraisal.valuation_data?.finalOffer ?? appraisal.final_offer);
  const initialOffer = toFiniteNumber(appraisal.valuation_data?.initialOffer);
  const aiOffer = toFiniteNumber(appraisal.market_recommendation?.recommendedOffer);
  const appraiserName = String(
    appraisal.appraiser_user_name || appraisal.appraiser_name || appraisal.user_name || 'Equipo'
  ).trim();
  const delegacion = String(appraisal.delegacion || 'N/D').trim();
  const safeUrl = typeof appUrl === 'string' && /^https?:\/\//i.test(appUrl) ? appUrl : '';

  const subject = `[ALERTA TASACIÓN] ${alert.rule.name}: ${brandModel} (${plate})`;

  const extraNote = alert.rule.customMessage
    ? `<p style="margin: 16px 0; padding: 12px 14px; background: #fffbeb; border-left: 4px solid #d97706; color: #92400e; font-size: 14px;">${escapeHtmlBasic(alert.rule.customMessage)}</p>`
    : '';

  const rows: string[] = [
    `<li><strong>Vehículo:</strong> ${escapeHtmlBasic(brandModel)}</li>`,
    `<li><strong>Matrícula:</strong> ${escapeHtmlBasic(plate)}</li>`,
    `<li><strong>Delegación:</strong> ${escapeHtmlBasic(delegacion)}</li>`,
    `<li><strong>Tasador / Usuario:</strong> ${escapeHtmlBasic(appraiserName)}</li>`,
  ];
  if (km !== null) rows.push(`<li><strong>Kilometraje:</strong> ${formatNumberEs(km)} km</li>`);
  if (initialOffer !== null && initialOffer > 0) {
    rows.push(`<li><strong>Oferta inicial:</strong> ${formatNumberEs(initialOffer)} €</li>`);
  }
  if (finalOffer !== null && finalOffer > 0) {
    rows.push(`<li><strong>Oferta final tasador:</strong> ${formatNumberEs(finalOffer)} €</li>`);
  }
  if (aiOffer !== null && aiOffer > 0) {
    rows.push(`<li><strong>Valor sugerido IA:</strong> ${formatNumberEs(aiOffer)} €</li>`);
  }
  if (appraisal.valuation_data?.offerAuthorizer) {
    rows.push(
      `<li><strong>Responsable autorización oferta:</strong> ${escapeHtmlBasic(appraisal.valuation_data.offerAuthorizer)}</li>`
    );
  }

  const cta = safeUrl
    ? `<p style="margin-top: 20px;"><a href="${escapeHtmlBasic(safeUrl)}" style="background-color: #eb0a1e; color: #ffffff; padding: 10px 20px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Revisar tasación en Apraivia</a></p>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1f2937;">
      <div style="background: #111827; color: #ffffff; padding: 16px 20px; border-radius: 12px 12px 0 0;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #fca5a5;">Alerta automática de tasación</p>
        <h2 style="margin: 6px 0 0 0; font-size: 18px;">${escapeHtmlBasic(alert.rule.name)}</h2>
      </div>
      <div style="border: 1px solid #e5e7eb; border-top: none; padding: 20px; border-radius: 0 0 12px 12px; background: #ffffff;">
        <p style="margin-top: 0; font-size: 14px; font-weight: bold; color: #b91c1c;">${escapeHtmlBasic(alert.summary)}</p>
        ${extraNote}
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 18px; margin: 16px 0;">
          <ul style="list-style: none; padding: 0; margin: 0; line-height: 1.7; font-size: 14px;">
            ${rows.join('\n            ')}
          </ul>
        </div>
        ${cta}
      </div>
    </div>
  `.trim();

  const text = `${subject}\n${alert.summary}\n${alert.rule.customMessage || ''}\nVehículo: ${brandModel} | Matrícula: ${plate} | Tasador: ${appraiserName}${safeUrl ? `\nRevisar en: ${safeUrl}` : ''}`;

  return { subject, html, text };
}
