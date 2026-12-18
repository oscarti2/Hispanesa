import React from 'react';
import QRCode from 'qrcode';
// @ts-ignore
import html2pdf from 'html2pdf.js';
import { Appraisal } from '../types';
import { getDerivedVersion } from '../utils/versionUtils';
import { TOYOTA_LOGO_PNG } from '../assets/toyotaLogoBase64';
import { LEXUS_LOGO_PNG } from '../assets/lexusLogoBase64';
import { formatoMiles } from '../lib/formato';
import { pvpVentaDe, precioFinanciadoALD } from '../lib/precios';

export async function generatePlanchaQR(vehicle: Appraisal, originUrl: string): Promise<string> {
  const qrContent = `${originUrl}/?vin=${encodeURIComponent(vehicle.vin || '')}&plate=${encodeURIComponent(vehicle.plate || '')}&id=${encodeURIComponent(vehicle.id || '')}`;
  try {
    return await QRCode.toDataURL(qrContent, {
      width: 180,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#FFFFFF'
      }
    });
  } catch (err) {
    console.error('Error generating QR code for plancha:', err);
    return '';
  }
}

export function generatePlanchaHtml(
  vehicle: Appraisal,
  _originUrl: string,
  _qrDataUrl?: string
): string {
  const rawPlate = vehicle.plate || (vehicle as unknown as Record<string, unknown>).matricula || vehicle.id || '';
  const plateFormatted = rawPlate ? String(rawPlate).toUpperCase().trim() : 'SIN MATRÍCULA';
  const fullBrandModel = (vehicle.brand_model || vehicle.car_features?.model || 'VEHÍCULO DE OCASIÓN').toUpperCase().trim();

  // Split brand and model name for the vehicle title
  const isLexus = fullBrandModel.includes('LEXUS');
  const isToyota = fullBrandModel.includes('TOYOTA');

  let vehicleBrand = 'TOYOTA';
  let vehicleModel = fullBrandModel;

  if (isLexus) {
    vehicleBrand = 'LEXUS';
    vehicleModel = fullBrandModel.replace(/LEXUS/gi, '').trim() || 'VEHÍCULO';
  } else if (isToyota) {
    vehicleBrand = 'TOYOTA';
    vehicleModel = fullBrandModel.replace(/TOYOTA/gi, '').trim() || 'VEHÍCULO';
  } else {
    const parts = fullBrandModel.split(' ');
    if (parts.length > 1) {
      vehicleBrand = parts[0];
      vehicleModel = parts.slice(1).join(' ');
    } else {
      vehicleBrand = fullBrandModel;
      vehicleModel = '';
    }
  }

  // Official dealership branding in header and certification card
  const headerBrandName = isLexus ? 'Lexus' : 'Toyota';
  const headerBrandSub = isLexus ? 'Select' : 'Ocasión';
  const certHeader = isLexus
    ? 'CERTIFICACIÓN LEXUS SELECT'
    : isToyota
      ? 'CERTIFICACIÓN TOYOTA OCASIÓN'
      : 'CERTIFICACIÓN DE CALIDAD BAFER';
  const warrantyText = isLexus
    ? 'Garantía Oficial Lexus Relax hasta 15 años'
    : isToyota
      ? 'Garantía Oficial Toyota Relax hasta 15 años'
      : 'Garantía Oficial y Cobertura hasta 15 años';

  const kmFormatted = vehicle.km ? `${formatoMiles(Number(vehicle.km))} Km` : '0 Km';

  let regDateFormatted = '—';
  if (vehicle.reg_date) {
    const d = new Date(vehicle.reg_date);
    regDateFormatted = isNaN(d.getTime())
      ? String(vehicle.reg_date)
      : `${d.getMonth() + 1}/${d.getFullYear()}`;
  } else if (vehicle.car_features?.year || (vehicle as unknown as Record<string, unknown>).year) {
    regDateFormatted = String(vehicle.car_features?.year || (vehicle as unknown as Record<string, unknown>).year);
  }

  const fuel = String(vehicle.fuel || vehicle.car_features?.fuel || '—').toUpperCase();

  // Clean power (CV), engine size (cc) and motor
  const rawCv = vehicle.cv || vehicle.car_features?.power || '';
  const cleanCv = rawCv ? String(rawCv).replace(/cv/gi, '').trim() : '';
  const rawCc = vehicle.engine_cc || vehicle.car_features?.engine_size || '';
  const cleanCc = rawCc ? String(rawCc).replace(/cc/gi, '').trim() : '';
  const rawMotor = vehicle.motor || (vehicle.car_features as any)?.motor || '';
  const basePower = cleanCv ? `${cleanCv} CV` : (cleanCc ? `${cleanCc} cc` : '');
  const powerFormatted = ([basePower, rawMotor].filter(Boolean).join(' • ') || '—').toUpperCase();

  const transmission = String(vehicle.transmission || vehicle.car_features?.transmission || '—').toUpperCase();
  const color = String(vehicle.color || vehicle.car_features?.color || '—').toUpperCase();

  const rawTrim = (vehicle.trim_level || getDerivedVersion(vehicle) || vehicle.katashiko || '').toUpperCase().trim();
  const trimLevel = rawTrim && !vehicleModel.toUpperCase().includes(rawTrim) ? rawTrim : '';

  // Pricing calculations (never falls back to purchase price on own stock)
  const pvpContadoVal = pvpVentaDe(vehicle) ?? 0;
  const pvpContadoFormatted = pvpContadoVal ? `${formatoMiles(Number(pvpContadoVal))} €` : 'Consultar';

  const aldFinanciado = precioFinanciadoALD(vehicle);
  const descuentoFinan = Number(vehicle.descuento_financiacion || 0);
  const pvpFinanciadoVal = aldFinanciado
    ? aldFinanciado
    : (pvpContadoVal && descuentoFinan > 0)
      ? Math.max(0, Number(pvpContadoVal) - descuentoFinan)
      : null;
  const pvpFinanciadoFormatted = pvpFinanciadoVal ? `${formatoMiles(Number(pvpFinanciadoVal))}€*` : null;

  // Official Authentic Logos
  const toyotaLogoImg = `
    <img src="${TOYOTA_LOGO_PNG}" alt="Toyota" style="height: 40px; width: auto; max-width: 145px; object-fit: contain; display: block;" />
  `;

  const lexusLogoImg = `
    <img src="${LEXUS_LOGO_PNG}" alt="Lexus" style="height: 40px; width: auto; max-width: 145px; object-fit: contain; display: block;" />
  `;

  const officialBrandLogo = isLexus ? lexusLogoImg : toyotaLogoImg;

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${plateFormatted} - ${fullBrandModel}</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    html, body {
      background-color: #ffffff;
      color: #000000;
      width: 794px;
      height: 1122px;
      margin: 0 auto;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet-page {
      width: 794px;
      height: 1122px;
      min-height: 1122px;
      background: #ffffff;
      color: #000000;
      padding: 46px 46px 44px 46px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      overflow: hidden;
    }

    /* Top Dark Header Bar */
    .top-header {
      background: #0f172a;
      color: #ffffff;
      padding: 16px 28px;
      display: table;
      width: 100%;
      flex-shrink: 0;
    }
    .top-header-left {
      display: table-cell;
      vertical-align: middle;
      width: 50%;
    }
    .top-header-right {
      display: table-cell;
      vertical-align: middle;
      width: 50%;
      text-align: right;
    }
    .brand-group {
      display: inline-flex;
      align-items: center;
      gap: 14px;
      color: #ffffff;
    }
    .brand-divider {
      width: 1.5px;
      height: 32px;
      background: #475569;
    }
    .brand-text-block {
      display: inline-block;
      vertical-align: middle;
      text-align: left;
      line-height: 1.15;
    }
    .brand-name {
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.4px;
      text-transform: capitalize;
    }
    .brand-sub {
      font-size: 16px;
      font-weight: 400;
      color: #cbd5e1;
      letter-spacing: 0.4px;
    }
    .slogan-text {
      font-size: 10px;
      font-weight: 600;
      color: #e2e8f0;
      letter-spacing: 2px;
      text-transform: uppercase;
    }
    .slogan-line {
      height: 2.5px;
      background: #E30613;
      width: 155px;
      margin-left: auto;
      margin-top: 5px;
      border-radius: 2px;
    }

    /* Main Content Stack */
    .sheet-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      padding: 36px 8px 6px 8px;
    }

    /* Hero Prices */
    .pricing-hero {
      width: 100%;
      max-width: 660px;
      text-align: center;
    }
    .price-finan-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      margin-bottom: 18px;
    }
    .price-val-finan {
      font-size: 112px;
      font-weight: 900;
      color: #000000;
      letter-spacing: -2.5px;
      line-height: 0.98;
    }
    .price-tag-finan {
      width: 100%;
      text-align: right;
      padding-right: 14px;
      margin-top: 10px;
      font-size: 15px;
      font-weight: 900;
      color: #000000;
      letter-spacing: 0.6px;
      text-transform: uppercase;
    }
    .price-contado-row {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 32px;
      margin-top: 6px;
    }
    .price-val-contado {
      font-size: 74px;
      font-weight: 900;
      color: #000000;
      letter-spacing: -1.8px;
      line-height: 1.02;
    }
    .price-val-contado-solo {
      font-size: 104px;
      font-weight: 900;
      color: #000000;
      letter-spacing: -2px;
      line-height: 1.02;
    }
    .price-tag-contado {
      font-size: 15px;
      font-weight: 900;
      color: #000000;
      letter-spacing: 0.6px;
      text-transform: uppercase;
    }

    /* Vehicle Single Title Row */
    .vehicle-title-line {
      width: 100%;
      text-align: center;
      font-size: 28px;
      line-height: 1.2;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      color: #000000;
      margin: 18px 0 8px 0;
    }
    .vehicle-title-brand {
      font-weight: 800;
      margin-right: 14px;
    }
    .vehicle-title-model {
      font-weight: 900;
      margin-right: 14px;
    }
    .vehicle-title-version {
      font-weight: 500;
    }

    /* 2x3 Characteristics Grid */
    .features-grid-wrap {
      width: 100%;
      max-width: 620px;
      margin: 10px auto 12px auto;
    }
    .features-grid-table {
      width: 100%;
      border-collapse: collapse;
    }
    .feature-cell {
      width: 33.33%;
      vertical-align: top;
      padding: 12px 14px 18px 14px;
      text-align: left;
    }
    .feature-icon-wrapper {
      margin-bottom: 10px;
      color: #0f172a;
      display: inline-block;
    }
    .feature-label {
      font-size: 11px;
      font-weight: 800;
      color: #64748b;
      letter-spacing: 0.7px;
      text-transform: uppercase;
      line-height: 1.25;
      margin-bottom: 4px;
    }
    .feature-value {
      font-size: 15.5px;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.25;
      text-transform: uppercase;
    }

    /* Centered Certification Card */
    .cert-box {
      width: 100%;
      max-width: 470px;
      background: #f8fafc;
      border-radius: 6px;
      padding: 22px 28px;
      margin: 8px auto 14px auto;
    }
    .cert-heading {
      font-size: 14px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      line-height: 1.3;
      margin-bottom: 14px;
    }
    .cert-row {
      display: flex;
      align-items: flex-start;
      gap: 11px;
      margin-bottom: 12px;
    }
    .cert-row:last-child {
      margin-bottom: 0;
    }
    .cert-check {
      color: #E30613;
      font-size: 14px;
      font-weight: 900;
      line-height: 1.2;
      flex-shrink: 0;
    }
    .cert-desc {
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
      line-height: 1.35;
    }

    /* Bottom Legal Notes */
    .legal-footer {
      width: 100%;
      text-align: center;
      padding-top: 6px;
    }
    .legal-line {
      font-size: 11.5px;
      font-weight: 800;
      color: #000000;
      letter-spacing: 0.3px;
      text-transform: uppercase;
      line-height: 1.75;
    }
  </style>
</head>
<body>
  <div class="sheet-page">

    <!-- Top Dark Header Bar -->
    <div class="top-header">
      <div class="top-header-left">
        <div class="brand-group">
          ${officialBrandLogo}
          <div class="brand-divider"></div>
          <div class="brand-text-block">
            <div class="brand-name">${headerBrandName}</div>
            <div class="brand-sub">${headerBrandSub}</div>
          </div>
        </div>
      </div>
      <div class="top-header-right">
        <div class="slogan-text">CONFIANZA. CALIDAD. MOVILIDAD.</div>
        <div class="slogan-line"></div>
      </div>
    </div>

    <!-- Main Centered Body -->
    <div class="sheet-body">

      <!-- Pricing Hero -->
      <div class="pricing-hero">
        ${pvpFinanciadoFormatted ? `
          <div class="price-finan-wrap">
            <div class="price-val-finan">${pvpFinanciadoFormatted}</div>
            <div class="price-tag-finan">FINANCIADO</div>
          </div>
          <div class="price-contado-row">
            <div class="price-val-contado">${pvpContadoFormatted}</div>
            <div class="price-tag-contado">CONTADO</div>
          </div>
        ` : `
          <div class="price-contado-row">
            <div class="price-val-contado-solo">${pvpContadoFormatted}</div>
            <div class="price-tag-contado">CONTADO</div>
          </div>
        `}
      </div>

      <!-- Vehicle Title Line -->
      <div class="vehicle-title-line">
        <span class="vehicle-title-brand">${vehicleBrand}</span>
        ${vehicleModel ? `<span class="vehicle-title-model">${vehicleModel}</span>` : ''}
        ${trimLevel ? `<span class="vehicle-title-version">${trimLevel}</span>` : ''}
      </div>

      <!-- 2x3 Characteristics Grid -->
      <div class="features-grid-wrap">
        <table class="features-grid-table">
          <tr>
            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Calendar Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                  <circle cx="8" cy="14" r="0.8" fill="#0f172a"></circle>
                  <circle cx="12" cy="14" r="0.8" fill="#0f172a"></circle>
                  <circle cx="16" cy="14" r="0.8" fill="#0f172a"></circle>
                  <circle cx="8" cy="18" r="0.8" fill="#0f172a"></circle>
                  <circle cx="12" cy="18" r="0.8" fill="#0f172a"></circle>
                </svg>
              </div>
              <div class="feature-label">AÑO / MATRÍCULA</div>
              <div class="feature-value">${regDateFormatted}</div>
            </td>

            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Power Tachometer Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 14v-4"></path>
                  <path d="M3.34 17a10 10 0 1 1 17.32 0"></path>
                </svg>
              </div>
              <div class="feature-label">POTENCIA</div>
              <div class="feature-value">${powerFormatted}</div>
            </td>

            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Transmission Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9"></circle>
                  <path d="M8 8v8m8-8v8m-8-4h8"></path>
                </svg>
              </div>
              <div class="feature-label">CAMBIO</div>
              <div class="feature-value">${transmission}</div>
            </td>
          </tr>

          <tr>
            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Speedometer Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9"></circle>
                  <path d="M8 17a4 4 0 0 1 8 0"></path>
                  <line x1="12" y1="12" x2="12" y2="7"></line>
                </svg>
              </div>
              <div class="feature-label">KILÓMETROS</div>
              <div class="feature-value">${kmFormatted}</div>
            </td>

            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Fuel Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17"></path>
                  <path d="M15 11h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"></path>
                  <path d="M6 7h6"></path>
                  <path d="M6 10h6"></path>
                </svg>
              </div>
              <div class="feature-label">COMBUSTIBLE</div>
              <div class="feature-value">${fuel}</div>
            </td>

            <td class="feature-cell">
              <div class="feature-icon-wrapper">
                <!-- Color Icon -->
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="9"></circle>
                  <path d="M12 3a9 9 0 0 1 9 9h-9V3z" fill="#0f172a"></path>
                </svg>
              </div>
              <div class="feature-label">COLOR EXTERIOR</div>
              <div class="feature-value">${color}</div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Certification Box -->
      <div class="cert-box">
        <div class="cert-heading">${certHeader}</div>

        <div class="cert-row">
          <div class="cert-check">✓</div>
          <div class="cert-desc">Revisión integral de 150 puntos de control técnico</div>
        </div>

        <div class="cert-row">
          <div class="cert-check">✓</div>
          <div class="cert-desc">${warrantyText}</div>
        </div>

        <div class="cert-row">
          <div class="cert-check">✓</div>
          <div class="cert-desc">Kilometraje certificado y sin daños estructurales</div>
        </div>

        <div class="cert-row">
          <div class="cert-check">✓</div>
          <div class="cert-desc">Asistencia en carretera 24h incluida</div>
        </div>
      </div>

      <!-- Bottom Legal Notes -->
      <div class="legal-footer">
        <div class="legal-line">*PRECIO SUJETO A CONDICIONES DE FINANCIACIÓN Y APROBACIÓN</div>
        <div class="legal-line">TASAS DE TRÁFICO Y GESTIÓN &nbsp;&nbsp;&nbsp; 300€</div>
      </div>

    </div>
  </div>
</body>
</html>
`;
}

export async function downloadPlanchaPDF(
  vehicle: Appraisal,
  originUrl: string
): Promise<void> {
  const htmlString = generatePlanchaHtml(vehicle, originUrl);

  const element = document.createElement('div');
  element.innerHTML = htmlString;

  const cleanPlate = (vehicle.plate || vehicle.id || 'coche').toString().replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanFilename = `ficha_${cleanPlate}.pdf`;

  const opt = {
    margin: 0,
    filename: cleanFilename,
    image: { type: 'jpeg' as const, quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      logging: false,
      windowWidth: 794,
      width: 794
    },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const }
  };

  await html2pdf().from(element).set(opt).save();
}

export default function PrintPlancha({
  vehicle
}: {
  vehicle: Appraisal;
}) {
  const origin = window.location.origin;

  return (
    <div
      dangerouslySetInnerHTML={{
        __html: generatePlanchaHtml(vehicle, origin)
      }}
    />
  );
}
