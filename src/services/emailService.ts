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

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
}

export const sendEmail = async (options: SendEmailOptions) => {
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
