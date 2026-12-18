import type express from 'express';
import { sendEmail } from '../../services/emailService.js';
import { cambiosAMayusculas } from '../../lib/textoVehiculo.js';
import { isPendingNotifiableAppraisal } from '../../lib/appraisalNotifications.js';
import { getDerivedVersion } from '../../utils/versionUtils.js';
import { PRIMARY_TEXT_MODEL } from '../aiClient.js';

const REMINDER_APPRAISAL_SELECT_FIELDS = [
  'entity_type',
  'source',
  'car_type',
  'bought',
  'status',
  'estado_venta',
  'valuation_data',
  'created_at',
  'brand_model',
  'plate',
  'vin',
  'appraiser_name',
  'appraiser_user_name',
];

export interface AdminJobsRoutesDeps {
  ai: any;
  firestoreDbId: string;
  requireAdmin: express.RequestHandler;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  runBulkWrite?: <T>(fn: () => Promise<T>) => Promise<T>;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
  backfillReservedPortalStatus: (targetDbs?: string[]) => Promise<any>;
  backfillSoldVehiclesPortalStatus: (targetDbs?: string[]) => Promise<any>;
}

export function registerAdminJobsRoutes(app: express.Express, deps: AdminJobsRoutesDeps) {
  const {
    ai,
    firestoreDbId,
    requireAdmin,
    runWithReqAuth,
    safeGetDoc,
    safeGetDocs,
    safeUpdateDoc,
    backfillReservedPortalStatus,
    backfillSoldVehiclesPortalStatus,
  } = deps;
  const runBulkWrite = deps.runBulkWrite || (<T>(fn: () => Promise<T>) => fn());

  async function checkAndSendAppraisalReminders(appUrl?: string, reqOverride?: any) {
    console.log('[Reminder] Checking for pending appraisals over 24 hours...');
    try {
      const usersResult = await safeGetDocs('users', undefined, reqOverride, ['receive_reminders', 'email']);
      const reminderUsers = usersResult.docs
        .map((doc) => ({ id: doc.id, ...doc.data() } as any))
        .filter((user) => user.receive_reminders === true && user.email);

      if (reminderUsers.length === 0) return;

      const appraisalsResult = await safeGetDocs('appraisals', undefined, reqOverride, REMINDER_APPRAISAL_SELECT_FIELDS);
      const now = Date.now();
      const twentyFourHoursMs = 24 * 60 * 60 * 1000;

      const pendingAppraisals = appraisalsResult.docs
        .map((doc) => ({ id: doc.id, ...doc.data() } as any))
        .filter((appraisal) => {
          const isPending = isPendingNotifiableAppraisal(appraisal);

          if (!isPending || !appraisal.created_at) return false;
          const createdTime = new Date(appraisal.created_at).getTime();
          if (isNaN(createdTime)) return false;
          return now - createdTime >= twentyFourHoursMs;
        });

      if (pendingAppraisals.length === 0) return;

      const itemsHtml = pendingAppraisals
        .map((appraisal) => {
          const createdDate = new Date(appraisal.created_at);
          const daysPending = Math.floor((now - createdDate.getTime()) / (1000 * 60 * 60 * 24));
          const formattedDate = createdDate.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
          const brandModel = appraisal.brand_model || 'Vehículo sin modelo';
          const plate = appraisal.plate || 'Sin matrícula';
          const vin = appraisal.vin || 'Sin bastidor';
          const appraiser = appraisal.appraiser_name || appraisal.appraiser_user_name || 'No asignado';

          return `
        <tr style="border-bottom: 1px solid #edf2f7;">
          <td style="padding: 12px; font-weight: bold; color: #2d3748;">${brandModel}</td>
          <td style="padding: 12px; color: #4a5568;">${plate}</td>
          <td style="padding: 12px; color: #718096; font-family: monospace;">${vin}</td>
          <td style="padding: 12px; color: #4a5568;">${formattedDate}</td>
          <td style="padding: 12px; text-align: center;"><span style="background-color: #fff5f5; color: #e53e3e; padding: 4px 8px; border-radius: 9999px; font-weight: bold; font-size: 11px;">${daysPending} ${daysPending === 1 ? 'día' : 'días'}</span></td>
          <td style="padding: 12px; color: #4a5568;">${appraiser}</td>
        </tr>
      `;
        })
        .join('');

      let settingsData: any = {};
      try {
        const settingsDoc = await safeGetDoc('settings', 'ai_prompts', reqOverride);
        if (settingsDoc && settingsDoc.exists) {
          settingsData = settingsDoc.data();
        }
      } catch (sErr) {
        console.warn('Could not load appraisal reminder templates from settings/ai_prompts, using defaults:', sErr);
      }

      const rawSubject = settingsData?.emailAppraisalReminderSubject || '⚠️ Recordatorio: {num_pending} tasaciones pendientes de tasar (>24 horas)';
      const rawTemplate =
        settingsData?.emailAppraisalReminderTemplate ||
        `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <div style="text-align: center; border-bottom: 2px solid #e53e3e; padding-bottom: 20px; margin-bottom: 20px;">
          <h2 style="color: #e53e3e; margin: 0; font-size: 20px; text-transform: uppercase;">Recordatorio de Tasaciones Pendientes</h2>
          <p style="color: #718096; margin: 5px 0 0 0; font-size: 13px;">Plataforma de Tasación Inteligente BAFER</p>
        </div>
        <p style="color: #2d3748; font-size: 14px; line-height: 1.5;">Hola,</p>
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
          <tbody>{items_table}</tbody>
        </table>
        <div style="margin-top: 30px; padding: 15px; background-color: #f7fafc; border-radius: 8px; border-left: 4px solid #e53e3e;">
          <p style="margin: 0; font-size: 12px; color: #4a5568; line-height: 1.5;">
            Por favor, accede a la plataforma para completar la valoración de estos vehículos lo antes posible.
          </p>
        </div>
        <div style="text-align: center; margin-top: 30px; font-size: 11px; color: #a0aec0; border-top: 1px solid #edf2f7; padding-top: 15px;">
          Este es un correo automático de recordatorio generado por el sistema. Si no deseas recibir estas notificaciones, puedes desactivarlas en la sección <strong>Usuarios</strong> de tu panel de control.
        </div>
      </div>
    `;

      const finalAppUrl = appUrl || '';
      const subject = rawSubject
        .replace(/\{num_pending\}/g, String(pendingAppraisals.length))
        .replace(/\{app_url\}/g, finalAppUrl);

      const emailHtml = rawTemplate
        .replace(/\{num_pending\}/g, String(pendingAppraisals.length))
        .replace(/\{items_table\}/g, itemsHtml)
        .replace(/\{app_url\}/g, finalAppUrl);

      const emailsToSend = reminderUsers.map((user) => user.email);
      await sendEmail({ to: emailsToSend, subject, html: emailHtml });
    } catch (error) {
      console.error('[Reminder] Error checking or sending reminders:', error);
    }
  }

  app.post('/api/admin/trigger-reminders', requireAdmin, async (req, res) => {
    try {
      const appUrl = req.body?.appUrl || req.get('origin') || '';
      await runWithReqAuth(req, () => checkAndSendAppraisalReminders(appUrl, req));
      res.json({ success: true, message: 'Reminders check executed.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/admin/backfill-reserved-portals', requireAdmin, async (req, res) => {
    try {
      const { targetDbs } = req.body || {};
      const results = await backfillReservedPortalStatus(targetDbs);
      res.json({ success: true, results });
    } catch (err: any) {
      console.error('[backfill-reserved-portals] Error:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/backfill-sold-portals', requireAdmin, async (req, res) => {
    try {
      const { targetDbs } = req.body || {};
      const results = await backfillSoldVehiclesPortalStatus(targetDbs);
      res.json({ success: true, results });
    } catch (err: any) {
      console.error('[backfill-sold-portals] Error:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/gemini/match-csv', async (req, res) => {
    try {
      const { headers, targetFields } = req.body;
      if (!headers || !targetFields) {
        return res.status(400).json({ error: 'Missing headers or targetFields' });
      }

      const prompt = `
Eres un asistente experto en análisis de datos. 
Tienes una lista de columnas de un archivo CSV y una lista de posibles campos destino en una base de datos.
Haz un match de cada columna del CSV con el campo destino más apropiado basándote en la semántica del nombre. 
Si una columna del CSV no parece encajar bien con ningún campo destino, devuélvela con el valor "ignore".

Columnas del CSV:
${JSON.stringify(headers, null, 2)}

Campos Destino Posibles:
${JSON.stringify(targetFields, null, 2)}

Devuelve estrictamente un objeto JSON plano donde las claves son las Columnas del CSV y los valores son los IDs de los campos destino. 
Ejemplo:
{
  "matricula": "plate",
  "kilometros": "km",
  "columna_basura": "ignore"
}
`;

      const response = await ai.models.generateContent({
        model: PRIMARY_TEXT_MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });

      const textRes = response.text || '{}';
      let matchResult = {};
      try {
        matchResult = JSON.parse(textRes);
      } catch {
        return res.status(500).json({ error: 'Error parsing AI response' });
      }

      res.json(matchResult);
    } catch (error: any) {
      console.error('[Match-CSV Error]:', error);
      res.status(500).json({ error: error.message || 'Unknown error' });
    }
  });

  async function convertirTextosVehiculoAMayusculas() {
    await runBulkWrite(async () => {
      try {
        let count = 0;
        for (const colName of ['vehicles', 'appraisals'] as const) {
          const snap = await safeGetDocs(colName, undefined, undefined, [
            'brand_model', 'brand', 'model', 'trim_level', 'color', 'fuel', 'car_type',
            'concesionario', 'sociedad', 'delegacion', 'ubicacion', 'location', 'origen',
            'estado_coche', 'car_features',
          ]).catch(() => null);
          if (!snap || !snap.docs) continue;
          for (const docSnap of snap.docs) {
            const cambios = cambiosAMayusculas(docSnap.data() || {});
            if (cambios) {
              await safeUpdateDoc(colName, docSnap.id, cambios);
              count++;
            }
          }
        }
        console.log(`[Migration] Textos de vehículo a mayúsculas: ${count} coches actualizados en ${firestoreDbId}.`);
        const polizas = await safeGetDocs('polizas', undefined, undefined, ['sociedad', 'compania']);
        for (const docSnap of polizas?.docs || []) {
          const cambios: Record<string, string> = {};
          for (const campo of ['sociedad', 'compania']) {
            const v = docSnap.data()?.[campo];
            if (typeof v === 'string' && v !== v.toLocaleUpperCase('es-ES')) cambios[campo] = v.toLocaleUpperCase('es-ES');
          }
          if (Object.keys(cambios).length) await safeUpdateDoc('polizas', docSnap.id, cambios);
        }
        const asignaciones = await safeGetDocs('asignaciones_poliza', undefined, undefined, ['compania']);
        for (const docSnap of asignaciones?.docs || []) {
          const v = docSnap.data()?.compania;
          if (typeof v === 'string' && v !== v.toLocaleUpperCase('es-ES')) {
            await safeUpdateDoc('asignaciones_poliza', docSnap.id, { compania: v.toLocaleUpperCase('es-ES') });
          }
        }
      } catch (err) {
        console.error('[Migration] Error pasando textos de vehículo a mayúsculas:', err);
      }
    });
  }

  async function backfillMissingTrimLevels() {
    await runBulkWrite(async () => {
      try {
        let count = 0;
        for (const colName of ['vehicles', 'appraisals'] as const) {
          const snap = await safeGetDocs(colName, undefined, undefined, [
            'trim_level', 'brand_model', 'brand', 'model', 'version', 'car_features',
          ]).catch(() => null);
          if (!snap || !snap.docs) continue;
          for (const docSnap of snap.docs) {
            const data = docSnap.data();
            if (!data.trim_level || !String(data.trim_level).trim()) {
              const derived = getDerivedVersion(data);
              if (derived && derived.trim()) {
                await safeUpdateDoc(colName, docSnap.id, { trim_level: derived });
                count++;
              }
            }
          }
        }
        if (count > 0) {
          console.log(`[Migration] Auto-backfilled trim_level for ${count} vehicles in database.`);
        }
      } catch (err: any) {
        console.error('[Migration] Error backfilling trim_level:', err?.message || err);
      }
    });
  }

  async function migrateAldPhotos() {
    console.log('[Migration] Checking for ALD vehicles with photos to move to exposition_photos...');
    await runBulkWrite(async () => {
      try {
        const snap = await safeGetDocs('vehicles', [{ field: 'car_type', op: '==', value: 'ALD' }], undefined, ['photos']);
        let count = 0;
        for (const doc of snap.docs) {
          const data = doc.data();
          if (data.photos && Array.isArray(data.photos) && data.photos.length > 0) {
            await safeUpdateDoc('vehicles', doc.id, {
              exposition_photos: data.photos,
              photos: [],
              updated_at: new Date(),
            });
            count++;
          }
        }
        console.log(`[Migration] Finished ALD photos migration. Updated ${count} vehicles.`);
      } catch (err) {
        console.error('[Migration] Error migrating ALD photos:', err);
      }
    });
  }

  return {
    checkAndSendAppraisalReminders,
    convertirTextosVehiculoAMayusculas,
    backfillMissingTrimLevels,
    migrateAldPhotos,
  };
}
