import nodemailer from 'nodemailer';

const getTransporter = () => {
  const user = process.env.SMTP_USER || 'apraiviabafer@gmail.com';
  const pass = process.env.SMTP_PASS || process.env.GMAIL_TOKEN;

  if (!user || !pass) {
    console.warn('Faltan credenciales SMTP. Los correos no se enviarán.');
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '465', 10),
    secure: parseInt(process.env.SMTP_PORT || '465', 10) === 465, // true for 465, false for other ports
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: user,
      pass: pass,
    },
  });
};

// ---------------------------------------------------------------------------
// Hispanesa: interruptor general de correo (CORREO_DESACTIVADO)
// ---------------------------------------------------------------------------
// Con el correo desactivado no sale ningún correo: cada envío se registra en la
// colección «correos_bloqueados» (y en el log) para poder revisar qué habría salido.
// Por seguridad está DESACTIVADO por defecto: solo se envía si CORREO_DESACTIVADO=false.
// (En los tests automáticos, sin la variable, se comporta como antes.)

export const COLECCION_CORREOS_BLOQUEADOS = 'correos_bloqueados';
const MAX_CUERPO_REGISTRADO = 2000;

export interface CorreoBloqueado {
  para: string;
  asunto: string;
  remitente: string;
  cuerpo: string;
  fecha: string;
  motivo: string;
}

type RegistradorCorreos = (correo: CorreoBloqueado) => Promise<unknown>;
let registradorCorreos: RegistradorCorreos | null = null;

/** El servidor indica dónde guardar los correos bloqueados (Firestore). */
export function configurarRegistroCorreosBloqueados(fn: RegistradorCorreos | null): void {
  registradorCorreos = fn;
}

export function correoDesactivado(): boolean {
  const valor = (process.env.CORREO_DESACTIVADO || '').trim().toLowerCase();
  if (!valor) return process.env.NODE_ENV !== 'test';
  return !['false', '0', 'no', 'off'].includes(valor);
}

function textoPlano(html?: string): string {
  return (html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
}

export const sendEmail = async (options: SendEmailOptions) => {
  if (correoDesactivado()) {
    const cuerpo = (options.text || textoPlano(options.html)).slice(0, MAX_CUERPO_REGISTRADO);
    const correo: CorreoBloqueado = {
      para: Array.isArray(options.to) ? options.to.join(', ') : options.to,
      asunto: options.subject,
      remitente: process.env.EMAIL_FROM || process.env.SMTP_USER || '',
      cuerpo,
      fecha: new Date().toISOString(),
      motivo: 'CORREO_DESACTIVADO',
    };
    console.log(`[CORREO BLOQUEADO] Para: ${correo.para} | Asunto: ${correo.asunto}`);
    if (registradorCorreos) {
      try {
        await registradorCorreos(correo);
      } catch (err) {
        console.warn('[CORREO BLOQUEADO] No se pudo guardar el registro:', err);
      }
    }
    return { bloqueado: true, messageId: `bloqueado-${Date.now()}`, accepted: [] as string[], rejected: [] as string[] };
  }

  const transporter = getTransporter();
  
  if (!transporter) {
    throw new Error('Servicio de correo no configurado.');
  }

  const defaultFrom = process.env.EMAIL_FROM || process.env.SMTP_USER || 'apraiviabafer@gmail.com';
  const formattedFrom = defaultFrom.includes('<')
    ? defaultFrom
    : `"Tasación Inteligente BAFER" <${defaultFrom}>`;

  const mailOptions = {
    from: formattedFrom,
    to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('Correo enviado: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Error enviando correo:', error);
    throw error;
  }
};
