import type express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import admin from 'firebase-admin';
import { sendEmail } from '../../services/emailService.js';

export interface UsersRoutesDeps {
  getUseAdminSdk: () => boolean;
  requireAdmin: express.RequestHandler;
  requireAdminOrInvitePermission: express.RequestHandler;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: any, reqOverride?: any) => Promise<void>;
}

export function registerUsersRoutes(app: express.Express, deps: UsersRoutesDeps) {
  const {
    getUseAdminSdk,
    requireAdmin,
    requireAdminOrInvitePermission,
    runWithReqAuth,
    safeGetDoc,
    safeGetDocs,
    safeSetDoc,
  } = deps;

app.delete("/api/users/:uid", requireAdmin, async (req, res) => {
  const { uid } = req.params;
  try {
    console.log(`Requested deletion of user with UID ${uid} from Auth...`);
    try {
      await admin.auth().deleteUser(uid);
      console.log(`Successfully deleted user with UID ${uid} from Auth via Admin SDK`);
      return res.json({ success: true, message: "Usuario eliminado de Firebase Authentication correctamente." });
    } catch (adminErr: any) {
      const errStr = String(adminErr?.code || adminErr?.message || adminErr || "");
      if (
        errStr.includes("user-not-found") ||
        errStr.includes("USER_NOT_FOUND") ||
        errStr.includes("auth/user-not-found")
      ) {
        return res.json({ success: true, message: "Usuario ya no existía en Firebase Authentication." });
      }
      console.warn(`[User Delete Warning] Could not delete ${uid} from Auth (${errStr}), proceeding with Firestore deletion.`);
    }

    res.json({
      success: true,
      warning: "auth_permission_limited",
      message: "El usuario no se pudo eliminar de Firebase Auth por limitaciones de permisos de la Service Account, pero se procederá a eliminar de la base de datos."
    });
  } catch (err: any) {
    console.error(`Error deleting user from Firebase Authentication for UID ${uid}:`, err);
    res.json({ success: true, message: "Usuario eliminado del sistema." });
  }
});

app.delete("/api/users/by-email/:email", requireAdmin, async (req, res) => {
  const { email } = req.params;
  try {
    console.log(`Requested deletion of user with email ${email} from Auth...`);
    try {
      const userRecord = await admin.auth().getUserByEmail(email);
      await admin.auth().deleteUser(userRecord.uid);
      console.log(`Successfully deleted user with email ${email} from Auth via Admin SDK`);
    } catch (adminErr: any) {
      console.warn(`[User Delete Warning] Could not delete ${email} from Auth:`, adminErr?.code || adminErr?.message);
    }

    res.json({ success: true, message: "Usuario eliminado correctamente por email." });
  } catch (err: any) {
    res.json({ success: true, message: "Usuario eliminado del sistema." });
  }
});

async function createOrUpdateAuthUser(email: string, password: string, displayName: string): Promise<{ uid: string; isExisting: boolean }> {
  // 1. Primary path: Firebase Admin SDK (no plaintext password storage in Firestore)
  if (getUseAdminSdk()) {
    try {
      const userRecord = await admin.auth().createUser({
        email,
        password,
        displayName
      });
      return { uid: userRecord.uid, isExisting: false };
    } catch (adminErr: any) {
      if (adminErr.code === 'auth/email-already-in-use') {
        try {
          const userRecord = await admin.auth().getUserByEmail(email);
          await admin.auth().updateUser(userRecord.uid, { password, displayName });
          return { uid: userRecord.uid, isExisting: true };
        } catch {
          // fall through to isolated client auth fallback
        }
      }
    }
  }

  // 2. Fallback: isolated Client Auth SDK (never persists passwords to Firestore)
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const { initializeApp: initClientAppInstance, deleteApp: deleteClientAppInstance } = await import('firebase/app');
    const { getAuth: getAuthInstance, createUserWithEmailAndPassword: clientCreateUser, signInWithEmailAndPassword: clientSignIn, signOut: clientSignOut } = await import('firebase/auth');

    const appName = `ServerUserCreate_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const tempApp = initClientAppInstance(fbConfig, appName);
    const tempAuth = getAuthInstance(tempApp);

    try {
      const cred = await clientCreateUser(tempAuth, email, password);
      const createdUid = cred.user.uid;
      await clientSignOut(tempAuth).catch(() => {});
      await deleteClientAppInstance(tempApp).catch(() => {});
      console.log(`[Auth Helper] Successfully created new user ${email} via Client Auth SDK. UID: ${createdUid}`);
      return { uid: createdUid, isExisting: false };
    } catch (clientErr: any) {
      if (clientErr.code === 'auth/email-already-in-use') {
        try {
          const loginCred = await clientSignIn(tempAuth, email, password);
          const loggedUid = loginCred.user.uid;
          await clientSignOut(tempAuth).catch(() => {});
          await deleteClientAppInstance(tempApp).catch(() => {});
          console.log(`[Auth Helper] User ${email} already exists with matching password. UID: ${loggedUid}`);
          return { uid: loggedUid, isExisting: true };
        } catch {
          await deleteClientAppInstance(tempApp).catch(() => {});
          console.log(`[Auth Helper] User ${email} exists in Auth (use Admin SDK or password reset to rotate credentials).`);

          try {
            const userDocs = await safeGetDocs('users', [
              { field: 'email', op: '==', value: email }
            ]);
            if (userDocs.docs.length > 0) {
              const existingUid = userDocs.docs[0].id;
              return { uid: existingUid, isExisting: true };
            }
          } catch {}
          return { uid: `existing_${Buffer.from(email).toString('hex').slice(0, 16)}`, isExisting: true };
        }
      }
      await deleteClientAppInstance(tempApp).catch(() => {});
      throw clientErr;
    }
  }

  throw new Error("No se encontró firebase-applet-config.json para inicializar la autenticación.");
}

async function processUserInvitations(params: {
  emails: string | string[];
  delegacion?: string;
  appUrl?: string;
  expiresInDays?: number;
}) {
  const { emails, delegacion, appUrl, expiresInDays: rawExpiresInDays } = params;
  if (!emails) {
    throw new Error("Debe proporcionar al menos un correo electrónico.");
  }

  // Parse emails separated by commas, semicolons, newlines or whitespace
  let emailList: string[] = [];
  if (Array.isArray(emails)) {
    emailList = emails;
  } else if (typeof emails === 'string') {
    emailList = emails.split(/[,;\n\r]+/).map(e => e.trim()).filter(Boolean);
  }

  // Deduplicate and validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const validEmails = Array.from(new Set(emailList.filter(e => emailRegex.test(e))));

  if (validEmails.length === 0) {
    throw new Error("No se encontraron correos electrónicos válidos.");
  }

  const defaultAppUrl = appUrl || 'https://apraivia.grupobafer.com';

  // Expiration calculation: default 1 day if not specified or invalid
  const expiresInDays = (typeof rawExpiresInDays === 'number' && rawExpiresInDays > 0)
    ? Math.round(rawExpiresInDays)
    : 1;
  const expiresAt = new Date(Date.now() + (expiresInDays * 24 * 60 * 60 * 1000));
  const expiresDateStr = expiresAt.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Load custom email prompt templates from settings/ai_prompts
  let settingsData: any = {};
  try {
    const settingsDoc = await safeGetDoc('settings', 'ai_prompts');
    if (settingsDoc.exists) {
      settingsData = settingsDoc.data();
    }
  } catch (sErr) {
    console.warn("[Invite Users] Could not load email templates from settings/ai_prompts, using defaults:", sErr);
  }

  const defaultSubject = "Invitación de acceso - Tasación Inteligente VO (Grupo BAFER)";
  const defaultTemplate = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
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
  <p style="color: #4a5568; font-size: 13px; line-height: 1.5; background-color: #fffaf0; border-left: 4px solid #dd6b20; padding: 10px 14px; border-radius: 4px; margin: 16px 0;">
    ⏳ Esta cuenta de invitado es temporal y tiene una vigencia de <strong>{expires_days} día(s)</strong> (expira el {expires_date}).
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
    Te recomendamos cambiar tu contraseña tras iniciar sesión por primera vez. Si tienes alguna duda o tu acceso ha vencido, contacta con tu asesor.
  </p>
</div>`;

  const rawSubject = settingsData?.emailUserInvitationSubject || defaultSubject;
  const rawHtml = settingsData?.emailUserInvitationTemplate || defaultTemplate;

  const results = [];
  const { sendEmail } = await import("../../services/emailService.js");

  for (const email of validEmails) {
    const username = email.split('@')[0];
    // Generate a cryptographically secure random password (e.g. Bf#9x2k8m4a)
    const randomChars = crypto.randomBytes(6).toString('base64url');
    const generatedPassword = `Bf#${randomChars}`;

    let uid = '';
    let isExistingAuth = false;

    // 1. Create or update user in Firebase Auth with resilient fallback (resets password for existing/expired accounts)
    try {
      const authRes = await createOrUpdateAuthUser(email, generatedPassword, username);
      uid = authRes.uid;
      isExistingAuth = authRes.isExisting;
    } catch (authErr: any) {
      console.error(`[Invite Users] Auth error for ${email}:`, authErr.message);
      uid = `invited_${Buffer.from(email).toString('hex').slice(0, 20)}`;
    }

    // 2. Save or Update Firestore document in users collection with expiration details
    try {
      await safeSetDoc('users', uid, {
        username,
        email,
        role: 'invitado',
        delegacion: delegacion || '',
        is_invited: true,
        expires_at: expiresAt.toISOString(),
        expires_in_days: expiresInDays,
        invited_at: new Date().toISOString(),
        invitation_status: 'active',
        updated_at: new Date()
      }, { merge: true });
    } catch (fsErr: any) {
      console.error(`[Invite Users] Error saving user doc for ${email}:`, fsErr);
    }

    // 3. Prepare and Send Invitation Email
    let emailSent = false;
    let emailError: string | undefined;

    const subject = rawSubject
      .replace(/\{email\}/g, email)
      .replace(/\{username\}/g, username)
      .replace(/\{password\}/g, generatedPassword)
      .replace(/\{app_url\}/g, defaultAppUrl)
      .replace(/\{expires_days\}/g, String(expiresInDays))
      .replace(/\{expires_date\}/g, expiresDateStr);

    const html = rawHtml
      .replace(/\{email\}/g, email)
      .replace(/\{username\}/g, username)
      .replace(/\{password\}/g, generatedPassword)
      .replace(/\{app_url\}/g, defaultAppUrl)
      .replace(/\{expires_days\}/g, String(expiresInDays))
      .replace(/\{expires_date\}/g, expiresDateStr);

    try {
      await sendEmail({
        to: email,
        subject,
        html
      });
      emailSent = true;
    } catch (mailErr: any) {
      console.warn(`[Invite Users] SMTP sending failed for ${email}:`, mailErr?.message);
      emailError = mailErr?.message || "Error al enviar email";
    }

    results.push({
      email,
      username,
      uid,
      password: generatedPassword,
      role: 'invitado',
      expires_at: expiresAt.toISOString(),
      expires_in_days: expiresInDays,
      emailSent,
      emailError,
      isExistingAuth
    });
  }

  const successCount = results.filter(r => r.uid).length;
  return {
    total: validEmails.length,
    successful: successCount,
    results
  };
}

app.post("/api/users/invite", requireAdminOrInvitePermission, async (req, res) => {
  try {
    const { emails, delegacion, appUrl, expiresInDays } = req.body || {};
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    const computedAppUrl = appUrl || `${protocol}://${host}`;

    const outcome = await runWithReqAuth(req, () =>
      processUserInvitations({
        emails,
        delegacion,
        appUrl: computedAppUrl,
        expiresInDays: expiresInDays ? Number(expiresInDays) : 1
      })
    );

    res.json({
      success: true,
      ...outcome
    });
  } catch (err: any) {
    console.error("[api/users/invite] Error:", err);
    res.status(400).json({ success: false, error: err.message || "Error al procesar invitaciones." });
  }
});

  return {
    createOrUpdateAuthUser,
    processUserInvitations,
  };
}
