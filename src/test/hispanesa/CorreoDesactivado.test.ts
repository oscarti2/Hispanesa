import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sendMail = vi.fn(async () => ({ messageId: 'real-1' }));
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn(() => ({ sendMail })) },
}));

import {
  sendEmail,
  correoDesactivado,
  configurarRegistroCorreosBloqueados,
  COLECCION_CORREOS_BLOQUEADOS,
} from '../../services/emailService';

describe('CORREO_DESACTIVADO', () => {
  const original = { ...process.env };

  beforeEach(() => {
    sendMail.mockClear();
    process.env.SMTP_USER = 'remitente@example.com';
    process.env.SMTP_PASS = 'x';
  });

  afterEach(() => {
    process.env = { ...original };
    configurarRegistroCorreosBloqueados(null);
  });

  it('interpreta la variable (y fuera de los tests está desactivado por defecto)', () => {
    process.env.CORREO_DESACTIVADO = 'true';
    expect(correoDesactivado()).toBe(true);
    process.env.CORREO_DESACTIVADO = 'false';
    expect(correoDesactivado()).toBe(false);
    delete process.env.CORREO_DESACTIVADO;
    process.env.NODE_ENV = 'production';
    expect(correoDesactivado()).toBe(true);
  });

  it('con el correo desactivado no envía nada y registra el correo', async () => {
    process.env.CORREO_DESACTIVADO = 'true';
    const registro = vi.fn(async () => undefined);
    configurarRegistroCorreosBloqueados(registro);

    const r: any = await sendEmail({
      to: ['a@example.com', 'b@example.com'],
      subject: 'Nueva tasación',
      html: '<style>p{}</style><h1>Hola</h1><p>Texto&nbsp;de prueba</p>',
    });

    expect(sendMail).not.toHaveBeenCalled();
    expect(r.bloqueado).toBe(true);
    expect(r.messageId).toMatch(/^bloqueado-/);
    expect(registro).toHaveBeenCalledTimes(1);
    const correo = (registro.mock.calls[0] as any[])[0];
    expect(correo).toMatchObject({
      para: 'a@example.com, b@example.com',
      asunto: 'Nueva tasación',
      cuerpo: 'Hola Texto de prueba',
      motivo: 'CORREO_DESACTIVADO',
    });
    expect(COLECCION_CORREOS_BLOQUEADOS).toBe('correos_bloqueados');
  });

  it('si falla el registro, sigue sin enviar y no rompe', async () => {
    process.env.CORREO_DESACTIVADO = 'true';
    configurarRegistroCorreosBloqueados(async () => { throw new Error('sin Firestore'); });
    const r: any = await sendEmail({ to: 'a@example.com', subject: 'X', text: 'y' });
    expect(r.bloqueado).toBe(true);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('con CORREO_DESACTIVADO=false envía como siempre', async () => {
    process.env.CORREO_DESACTIVADO = 'false';
    const r: any = await sendEmail({ to: 'a@example.com', subject: 'X', text: 'y' });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(r.messageId).toBe('real-1');
  });
});
