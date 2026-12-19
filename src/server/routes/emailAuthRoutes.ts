import type express from 'express';
import admin from 'firebase-admin';
import { sendEmail } from '../../services/emailService.js';
import { hasPermission } from '../../lib/permissions.js';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailAuthRoutesDeps {
  requireAdmin: express.RequestHandler;
  requireStaff: express.RequestHandler;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
}

export function registerEmailAuthRoutes(app: express.Express, deps: EmailAuthRoutesDeps): void {
  const { requireAdmin, requireStaff, safeGetDoc, safeGetDocs } = deps;

  app.post("/api/email/test", requireAdmin, async (req, res) => {
    try {
      const { to, subject, text, html } = req.body;
      
      const result = await sendEmail({
        to: to || "apraiviabafer@gmail.com",
        subject: subject || "Prueba de Integración de Correo",
        text: text || "Este es un correo de prueba enviado desde la aplicación.",
        html: html || "<h1>Prueba Exitosa</h1><p>Este es un correo de prueba enviado desde la aplicación de Tasación Inteligente.</p>"
      });
      
      const bloqueado = Boolean((result as any).bloqueado);
      res.json({
        success: true,
        bloqueado,
        message: bloqueado
          ? "Correo desactivado en este entorno (CORREO_DESACTIVADO): no se ha enviado, queda registrado en correos_bloqueados"
          : "Correo enviado correctamente",
        messageId: result.messageId,
      });
    } catch (error: any) {
      console.error("Error al enviar correo de prueba:", error);
      res.status(500).json({ success: false, error: error.message || "Error desconocido al enviar el correo" });
    }
  });

  app.post("/api/email/new-appraisal", async (req, res) => {
    try {
      const uid = (req as any).user?.uid;
      if (!uid) return res.status(401).json({ error: "No autorizado" });

      const [callerDoc, permDoc] = await Promise.all([
        safeGetDoc('users', uid, req),
        safeGetDoc('settings', 'role_permissions', req),
      ]);
      const callerRole = callerDoc.exists ? callerDoc.data()?.role : undefined;
      if (!hasPermission(permDoc.exists ? permDoc.data() : null, callerRole, 'create_appraisals')) {
        return res.status(403).json({ error: "Permisos insuficientes para notificar nuevas tasaciones" });
      }

      const { appraisalData, appUrl } = req.body || {};
      if (!appraisalData || typeof appraisalData !== 'object') {
        return res.status(400).json({ error: "Faltan datos de la tasación" });
      }
      const usersSnapshot = await safeGetDocs('users', [
        { field: 'role', op: 'in', value: ['admin', 'tasador', 'tasador-creador'] }
      ], req);
      const emails = usersSnapshot.docs.map(doc => doc.data().email).filter(Boolean);

      if (emails.length === 0) {
        return res.json({ success: true, message: "No recipients found" });
      }

      // Fetch saved custom prompt templates from settings
      let settingsData: any = {};
      try {
        const settingsDoc = await safeGetDoc('settings', 'ai_prompts', req);
        if (settingsDoc.exists) {
          settingsData = settingsDoc.data();
        }
      } catch (sErr) {
        console.warn("Could not load email templates from settings/ai_prompts, using defaults:", sErr);
      }

      const rawSubject = settingsData?.emailNewAppraisalSubject || `NUEVA TASACIÓN PENDIENTE: {brand_model} - {plate}`;
      const rawHtml = settingsData?.emailNewAppraisalTemplate || `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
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
        </div>
      `;

      const brand_model = String(appraisalData.brand_model || '');
      const plate = String(appraisalData.plate || '');
      const user_name = String(appraisalData.user_name || appraisalData.client_name || '');
      const delegacion = String(appraisalData.delegacion || 'N/A');
      const app_url = typeof appUrl === 'string' && /^https?:\/\//i.test(appUrl) ? appUrl : '';

      const subject = rawSubject
        .replace(/\{brand_model\}/g, brand_model)
        .replace(/\{plate\}/g, plate)
        .replace(/\{user_name\}/g, user_name)
        .replace(/\{delegacion\}/g, delegacion)
        .replace(/\{app_url\}/g, app_url);

      const html = rawHtml
        .replace(/\{brand_model\}/g, escapeHtml(brand_model))
        .replace(/\{plate\}/g, escapeHtml(plate))
        .replace(/\{user_name\}/g, escapeHtml(user_name))
        .replace(/\{delegacion\}/g, escapeHtml(delegacion))
        .replace(/\{app_url\}/g, escapeHtml(app_url));

      const { sendEmail } = await import("../../services/emailService.js");
      
      await sendEmail({
        to: emails,
        subject,
        html
      });

      res.json({ success: true });
    } catch (err: any) {
      console.error("Error al enviar email de nueva tasación:", err);
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/email/appraisal-priced", requireStaff, async (req, res) => {
    try {
      const { appraisalData, appUrl } = req.body || {};
      if (!appraisalData || typeof appraisalData !== 'object') {
        return res.status(400).json({ error: "Faltan datos de la tasación" });
      }
      
      const sellerId = appraisalData.user_id || appraisalData.userId || appraisalData.entry_user_id;
      if (!sellerId) return res.status(400).json({ error: "No seller ID provided" });

      const sellerDoc = await safeGetDoc('users', sellerId, req);
      const sellerEmail = sellerDoc.data()?.email;

      if (!sellerEmail) {
        return res.json({ success: true, message: "No seller email found" });
      }

      // Fetch saved custom prompt templates from settings
      let settingsData: any = {};
      try {
        const settingsDoc = await safeGetDoc('settings', 'ai_prompts', req);
        if (settingsDoc.exists) {
          settingsData = settingsDoc.data();
        }
      } catch (sErr) {
        console.warn("Could not load email templates from settings/ai_prompts, using defaults:", sErr);
      }

      const rawSubject = settingsData?.emailAppraisalPricedSubject || `TU COCHE HA SIDO TASADO: {brand_model} - {plate}`;
      const rawHtml = settingsData?.emailAppraisalPricedTemplate || `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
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
        </div>
      `;

      const brand_model = String(appraisalData.brand_model || '');
      const plate = String(appraisalData.plate || '');
      const final_offer = String(appraisalData.valuation_data?.finalOffer || '0');
      const app_url = typeof appUrl === 'string' && /^https?:\/\//i.test(appUrl) ? appUrl : '';

      const subject = rawSubject
        .replace(/\{brand_model\}/g, brand_model)
        .replace(/\{plate\}/g, plate)
        .replace(/\{final_offer\}/g, final_offer)
        .replace(/\{app_url\}/g, app_url);

      const html = rawHtml
        .replace(/\{brand_model\}/g, escapeHtml(brand_model))
        .replace(/\{plate\}/g, escapeHtml(plate))
        .replace(/\{final_offer\}/g, escapeHtml(final_offer))
        .replace(/\{app_url\}/g, escapeHtml(app_url));

      const { sendEmail } = await import("../../services/emailService.js");

      await sendEmail({
        to: sellerEmail,
        subject,
        html
      });

      res.json({ success: true });
    } catch (err: any) {
      console.error("Error al enviar email de tasación completada:", err);
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/auth/send-password-reset", async (req, res) => {
    try {
      const { email } = req.body;
      if (!email) {
        return res.status(400).json({ error: "El correo electrónico es requerido." });
      }

      // 1. Generate password reset link via Firebase Admin SDK
      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
      const redirectUrl = `${protocol}://${host}/login`;

      const actionCodeSettings = {
        url: redirectUrl,
        handleCodeInApp: false,
      };

      let resetLink = "";
      try {
        resetLink = await admin.auth().generatePasswordResetLink(email, actionCodeSettings);
      } catch (linkErr: any) {
        console.error("Error generating password reset link via Firebase Admin SDK:", linkErr);
        if (linkErr.code === 'auth/user-not-found') {
          return res.status(404).json({ error: "No existe ninguna cuenta asociada a este correo electrónico." });
        }
        // If Identity Toolkit API is not enabled in GCP or permission denied, tell client to fall back to Firebase Client Auth SDK
        if (linkErr.message?.includes('Identity Toolkit API') || linkErr.code === 403 || linkErr.status === 'PERMISSION_DENIED' || linkErr.message?.includes('accessNotConfigured')) {
          console.warn("Identity Toolkit API not enabled for Admin SDK, instructing client to use Firebase Client Auth fallback.");
          return res.json({ fallbackToClient: true });
        }
        return res.status(500).json({ error: linkErr.message || "Error al generar enlace de restablecimiento de contraseña." });
      }

      // 2. Load custom prompt templates from Firestore settings/ai_prompts
      let customSubject = "Restablecer contraseña - Tasación Inteligente VO (Grupo BAFER)";
      let customTemplate = `
<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
  <div style="text-align: center; padding-bottom: 20px; border-bottom: 1px solid #edf2f7;">
    <h2 style="color: #1e3a8a; margin: 0; font-size: 20px;">Tasación Inteligente VO - Grupo BAFER</h2>
  </div>
  <div style="padding: 20px 0; color: #334155; line-height: 1.6;">
    <p style="margin-top: 0;">Hola,</p>
    <p>Hemos recibido una solicitud para restablecer la contraseña de tu cuenta (<strong>{email}</strong>) en la plataforma de Tasación Inteligente VO de Grupo BAFER.</p>
    <p>Haz clic en el siguiente botón para cambiar tu contraseña de forma segura:</p>
    <div style="text-align: center; margin: 30px 0;">
      <a href="{reset_link}" style="background-color: #2563eb; color: #ffffff; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Restablecer contraseña</a>
    </div>
    <p style="font-size: 13px; color: #64748b;">Si el botón no funciona, copia y pega el siguiente enlace en tu navegador:<br><a href="{reset_link}" style="color: #2563eb; word-break: break-all;">{reset_link}</a></p>
    <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 20px 0;" />
    <p style="font-size: 12px; color: #94a3b8; margin-bottom: 0;">Si no has solicitado este cambio, puedes ignorar este correo electrónico de forma segura.</p>
  </div>
  <div style="text-align: center; padding-top: 15px; border-top: 1px solid #edf2f7; font-size: 12px; color: #94a3b8;">
    El equipo de Tasación Inteligente VO - Grupo BAFER
  </div>
</div>`;

      try {
        const promptDoc = await safeGetDoc('settings', 'ai_prompts');
        if (promptDoc.exists) {
          const data = promptDoc.data();
          if (data?.emailPasswordResetSubject) customSubject = data.emailPasswordResetSubject;
          if (data?.emailPasswordResetTemplate) customTemplate = data.emailPasswordResetTemplate;
        }
      } catch (sErr) {
        console.warn("Could not load prompt settings for password reset email:", sErr);
      }

      const finalSubject = customSubject.replace(/\{email\}/g, email);
      const finalHtml = customTemplate
        .replace(/\{email\}/g, email)
        .replace(/\{reset_link\}/g, resetLink);

      // 3. Try sending via SMTP email service
      let sentViaEmail = false;
      try {
        const { sendEmail } = await import("../../services/emailService.js");
        const envio: any = await sendEmail({
          to: email,
          subject: finalSubject,
          html: finalHtml,
        });
        if (envio?.bloqueado) {
          // Hispanesa: correo desactivado. No se envía nada ni se recurre a Firebase.
          return res.json({
            success: true,
            sentViaEmail: false,
            correoDesactivado: true,
            message: "El correo está desactivado en este entorno: no se ha enviado nada. Pide a un administrador que te cambie la contraseña.",
          });
        }
        sentViaEmail = true;
      } catch (mailErr: any) {
        console.warn("SMTP send failed or not configured for password reset email:", mailErr?.message);
      }

      if (!sentViaEmail) {
        return res.json({ fallbackToClient: true });
      }

      res.json({
        success: true,
        sentViaEmail: true,
        message: "Se ha enviado un correo electrónico con las instrucciones para restablecer tu contraseña."
      });
    } catch (err: any) {
      console.error("Error in /api/auth/send-password-reset:", err);
      res.status(500).json({ error: err.message || "Error al procesar la solicitud de restablecimiento." });
    }
  });

  app.post("/api/users/:uid/password", requireAdmin, async (req, res) => {
    try {
      const { password } = req.body;
      if (!password || password.length < 6) {
        return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres." });
      }
      
      await admin.auth().updateUser(req.params.uid, { password });
      res.json({ success: true, message: "Contraseña actualizada correctamente" });
    } catch (err: any) {
      console.error("Error updating password:", err);
      res.status(500).json({ error: err.message });
    }
  });
}
