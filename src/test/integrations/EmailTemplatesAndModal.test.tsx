import { describe, it, expect } from 'vitest';

describe('Email Templates and Variables Substitution', () => {
  it('should substitute placeholders correctly for new appraisal email template', () => {
    const rawSubject = "NUEVA TASACIÓN PENDIENTE: {brand_model} - {plate}";
    const rawHtml = "<div>Vehículo: {brand_model}, Matrícula: {plate}, Vendedor: {user_name}, Delegación: {delegacion}, App: {app_url}</div>";

    const appraisalData = {
      brand_model: 'TOYOTA COROLLA 1.8',
      plate: '1234ABC',
      user_name: 'Juan Pérez',
      delegacion: 'Madrid Central'
    };
    const appUrl = 'https://example.com';

    const subject = rawSubject
      .replace(/\{brand_model\}/g, appraisalData.brand_model)
      .replace(/\{plate\}/g, appraisalData.plate)
      .replace(/\{user_name\}/g, appraisalData.user_name)
      .replace(/\{delegacion\}/g, appraisalData.delegacion)
      .replace(/\{app_url\}/g, appUrl);

    const html = rawHtml
      .replace(/\{brand_model\}/g, appraisalData.brand_model)
      .replace(/\{plate\}/g, appraisalData.plate)
      .replace(/\{user_name\}/g, appraisalData.user_name)
      .replace(/\{delegacion\}/g, appraisalData.delegacion)
      .replace(/\{app_url\}/g, appUrl);

    expect(subject).toBe('NUEVA TASACIÓN PENDIENTE: TOYOTA COROLLA 1.8 - 1234ABC');
    expect(html).toContain('TOYOTA COROLLA 1.8');
    expect(html).toContain('1234ABC');
    expect(html).toContain('Juan Pérez');
    expect(html).toContain('Madrid Central');
    expect(html).toContain('https://example.com');
  });

  it('should substitute placeholders correctly for appraisal priced email template', () => {
    const rawSubject = "TU COCHE HA SIDO TASADO: {brand_model} - {plate}";
    const rawHtml = "<div>Vehículo: {brand_model}, Matrícula: {plate}, Oferta: {final_offer} €, Link: {app_url}</div>";

    const appraisalData = {
      brand_model: 'LEXUS NX 300h',
      plate: '9876XYZ',
      valuation_data: { finalOffer: 18500 }
    };
    const appUrl = 'https://example.com';

    const final_offer = String(appraisalData.valuation_data.finalOffer);

    const subject = rawSubject
      .replace(/\{brand_model\}/g, appraisalData.brand_model)
      .replace(/\{plate\}/g, appraisalData.plate)
      .replace(/\{final_offer\}/g, final_offer)
      .replace(/\{app_url\}/g, appUrl);

    const html = rawHtml
      .replace(/\{brand_model\}/g, appraisalData.brand_model)
      .replace(/\{plate\}/g, appraisalData.plate)
      .replace(/\{final_offer\}/g, final_offer)
      .replace(/\{app_url\}/g, appUrl);

    expect(subject).toBe('TU COCHE HA SIDO TASADO: LEXUS NX 300h - 9876XYZ');
    expect(html).toContain('18500 €');
    expect(html).toContain('LEXUS NX 300h');
    expect(html).toContain('9876XYZ');
  });

  it('should substitute placeholders correctly for user invitation email template', () => {
    const rawSubject = "Invitación de acceso - Tasación Inteligente VO (Grupo BAFER)";
    const rawHtml = "<div>Hola {username}, correo: {email}, clave: {password}, acceso: {app_url}</div>";

    const userData = {
      username: 'carlos.sanchez',
      email: 'carlos.sanchez@empresa.com',
      password: 'Bf#9x2k8m',
      app_url: 'https://apraivia.grupobafer.com'
    };

    const subject = rawSubject
      .replace(/\{email\}/g, userData.email)
      .replace(/\{username\}/g, userData.username)
      .replace(/\{password\}/g, userData.password)
      .replace(/\{app_url\}/g, userData.app_url);

    const html = rawHtml
      .replace(/\{email\}/g, userData.email)
      .replace(/\{username\}/g, userData.username)
      .replace(/\{password\}/g, userData.password)
      .replace(/\{app_url\}/g, userData.app_url);

    expect(subject).toBe('Invitación de acceso - Tasación Inteligente VO (Grupo BAFER)');
    expect(html).toContain('carlos.sanchez');
    expect(html).toContain('carlos.sanchez@empresa.com');
    expect(html).toContain('Bf#9x2k8m');
    expect(html).toContain('https://apraivia.grupobafer.com');
  });
});
