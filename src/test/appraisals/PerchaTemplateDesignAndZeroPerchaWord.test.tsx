import { describe, it, expect } from 'vitest';
import { generatePlanchaHtml } from '../../components/PrintPlancha';
import { Appraisal } from '../../types';

describe('Percha Stock Template Visual Design and No Percha Text', () => {
  const toyotaLandCruiser: Partial<Appraisal> = {
    id: 'toyota-lc-1',
    plate: '4743KFR',
    brand_model: 'TOYOTA LAND CRUISER',
    trim_level: '250MH EV T/A BV (4X4) VX',
    vin: 'JTEACE BJX0K02032 1',
    km: 22108,
    reg_date: '2026-01-01',
    fuel: 'Diésel',
    cv: '250',
    motor: 'HEV',
    transmission: 'Automático',
    color: 'Bronce',
    doors: '5',
    seats: '5',
    ubicacion: 'Toyota Burgos',
    pvp_contado: 83990,
    descuento_financiacion: 2000,
    has_iva: true,
    photos: [{ id: 1, label: 'Hero', url: 'https://example.com/car.jpg', isValid: true }]
  };

  it('renders matching simplified A4 design elements from PLANTILLA PERCHAS.pdf', () => {
    const html = generatePlanchaHtml(toyotaLandCruiser as Appraisal, 'https://example.com');

    // Header bar elements
    expect(html).toContain('CONFIANZA. CALIDAD. MOVILIDAD.');
    expect(html).toContain('Toyota');
    expect(html).toContain('Ocasión');

    // Make & Model & Version
    expect(html).toContain('TOYOTA');
    expect(html).toContain('LAND CRUISER');
    expect(html).toContain('250MH EV T/A BV (4X4) VX');

    // Pricing hero (Financiado with * + Contado)
    expect(html).toContain('81.990€*');
    expect(html).toContain('FINANCIADO');
    expect(html).toContain('83.990 €');
    expect(html).toContain('CONTADO');

    // 2x3 Features grid
    expect(html).toContain('AÑO / MATRÍCULA');
    expect(html).toContain('1/2026');
    expect(html).toContain('POTENCIA');
    expect(html).toContain('250 CV • HEV');
    expect(html).toContain('CAMBIO');
    expect(html).toContain('AUTOMÁTICO');
    expect(html).toContain('KILÓMETROS');
    expect(html).toContain('22.108 Km');
    expect(html).toContain('COMBUSTIBLE');
    expect(html).toContain('DIÉSEL');
    expect(html).toContain('COLOR EXTERIOR');
    expect(html).toContain('BRONCE');

    // Certification card
    expect(html).toContain('CERTIFICACIÓN TOYOTA OCASIÓN');
    expect(html).toContain('Revisión integral de 150 puntos de control técnico');
    expect(html).toContain('Garantía Oficial Toyota Relax hasta 15 años');
    expect(html).toContain('Kilometraje certificado y sin daños estructurales');
    expect(html).toContain('Asistencia en carretera 24h incluida');

    // Required footer legal notes
    expect(html).toContain('*PRECIO SUJETO A CONDICIONES DE FINANCIACIÓN Y APROBACIÓN');
    expect(html).toContain('TASAS DE TRÁFICO Y GESTIÓN');
    expect(html).toContain('300€');
  });

  it('strictly does NOT contain the word Percha inside the document body', () => {
    const html = generatePlanchaHtml(toyotaLandCruiser as Appraisal, 'https://example.com');

    // Case-insensitive check for the word "percha" or "plancha" in user-visible content
    expect(html).not.toMatch(/percha/i);
    expect(html).not.toMatch(/plancha de vehículo/i);
  });

  it('renders official Lexus PNG logo and Lexus Select certification for Lexus vehicles', () => {
    const lexusVehicle: Partial<Appraisal> = {
      id: 'lexus-nx-1',
      plate: '1234LMN',
      brand_model: 'LEXUS NX 350H',
      trim_level: 'Executive 4WD',
      vin: 'JTJAZ1BA002001',
      km: 18000,
      reg_date: '2023-05-10',
      fuel: 'Híbrido',
      cv: '242',
      transmission: 'Automático',
      color: 'Titanio',
      doors: '5',
      seats: '5',
      ubicacion: 'Lexus Madrid',
      pvp_contado: 49900,
      has_iva: false
    };

    const html = generatePlanchaHtml(lexusVehicle as Appraisal, 'https://example.com');

    expect(html).toContain('alt="Lexus"');
    expect(html).toContain('Lexus');
    expect(html).toContain('Select');
    expect(html).toContain('CERTIFICACIÓN LEXUS SELECT');
    expect(html).toContain('49.900 €');
    expect(html).toContain('CONTADO');
  });
});
