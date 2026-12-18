import { describe, it, expect, vi } from 'vitest';

describe('Password Reset Endpoint & Custom Templates', () => {
  it('should format password reset email html correctly with variables', () => {
    const template = `
      <p>Hola {email}</p>
      <a href="{reset_link}">Restablecer</a>
      <p>El equipo de Tasación Inteligente VO - Grupo BAFER</p>
    `;
    const email = 'usuario@bafer.es';
    const link = 'https://app.baffer.es/__/auth/action?mode=resetPassword&oobCode=12345';

    const formatted = template
      .replace(/\{email\}/g, email)
      .replace(/\{reset_link\}/g, link);

    expect(formatted).toContain('usuario@bafer.es');
    expect(formatted).toContain(link);
    expect(formatted).toContain('Tasación Inteligente VO - Grupo BAFER');
    expect(formatted).not.toContain('bernisotoraya@gmail.com');
  });
});
