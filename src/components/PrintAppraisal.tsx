import React, { useState, useEffect } from 'react';
import { Appraisal } from '../types';
import { db } from '../lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { ReportFieldSetting } from './ReportCustomizer';
import { getDerivedVersion } from '../utils/versionUtils';
import { formatoMiles } from '../lib/formato';

// Utility helper to safely transform URLs to absolute URLs with proxy coverage to Bypass CORS Issues
export const getSafeImageUrl = (url: string | null | undefined, originUrl: string): string => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  
  let resolvedUrl = url;
  if (url.startsWith('/')) {
    resolvedUrl = `${originUrl}${url}`;
  } else {
    // It is an external URL, proxy it through our endpoint, and make it absolute
    resolvedUrl = `${originUrl}/api/gemini/proxy-external-image?url=${encodeURIComponent(url)}`;
  }
  return resolvedUrl;
};

export const isFieldVisible = (config: ReportFieldSetting[] | undefined, key: string, defaultVal = true): boolean => {
  if (!config || config.length === 0) return defaultVal;
  const f = config.find(field => field.key === key);
  return f ? f.visible : defaultVal;
};

export interface CustomerPrintAiValuationResult {
  displayedAiOffer: number | null;
  displayedReasoning: string | null;
  displayedObservations: string;
  isAdjusted: boolean;
}

/**
 * Formats integer/rounded number with Spanish thousands separator (e.g. 1.100, 14.000, 500).
 */
export function formatSpanishNumber(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Harmonizes monetary mentions of rawPrice to adjPrice in valuation text and observations,
 * accounting for Spanish formatting (1.100 €, 1100 €, 1 100 €, 1.100,00 €) and updating
 * the margin percentage if marketAverage is provided or inferred.
 */
export function harmonizeValuationText(
  text: string,
  rawPrice: number,
  adjPrice: number,
  marketAverage?: number
): string {
  if (!text || !rawPrice || rawPrice <= 0) return text;

  const rawPlain = String(Math.round(rawPrice));
  const rawDotted = formatSpanishNumber(rawPrice);
  const rawSpaced = rawPlain.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const rawNbsp = rawPlain.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const rawLocale = rawPrice.toLocaleString("es-ES");

  const adjDotted = formatSpanishNumber(adjPrice);
  const adjPlain = String(Math.round(adjPrice));

  // Determine market average if not provided
  let avg = marketAverage;
  if (!avg) {
    const avgMatch = text.match(/precio\s+medio(?:\s+de\s+mercado)?(?:\s+en|\s+es\s+de|\s*:)?\s*([\d.]+)/i);
    if (avgMatch) {
      avg = parseFloat(avgMatch[1].replace(/\./g, ""));
    }
  }

  // Build variants of rawPrice in descending length order
  const variants = Array.from(new Set([
    rawDotted + ",00",
    rawPlain + ",00",
    rawDotted,
    rawSpaced,
    rawNbsp,
    rawLocale,
    rawPlain
  ])).filter(Boolean).sort((a, b) => b.length - a.length);

  const escapedVariants = variants.map(v => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

  let res = text;

  // 1. First pass: Replace variants followed by currency symbols (e.g. 1.100 €, 1100€, 1.100 euros)
  const currencyRegex = new RegExp(`(?<![\\d.,])(${escapedVariants})\\s*(€|(?:euros?|eur)\\b)`, "gi");
  res = res.replace(currencyRegex, (_match, num, curr) => {
    const isPlain = (num === rawPlain && !num.includes("."));
    const rep = isPlain ? adjPlain : adjDotted;
    return `${rep} ${curr}`;
  });

  // 2. Second pass: Replace remaining variants not followed by unit symbols (km, cc, cv, años...)
  const generalRegex = new RegExp(`(?<![\\d.,])(${escapedVariants})(?![\\d.,]|(?:\\s*(?:km|kms|cc|cv|kg|rpm|año|años|meses|días|dias)\\b))`, "gi");
  res = res.replace(generalRegex, (match, num) => {
    const numVal = parseInt(num.replace(/[^0-9]/g, ""), 10);
    // Guard against year numbers if plain 4-digit without dots
    if (numVal >= 1990 && numVal <= 2035 && !num.includes(".")) {
      return match;
    }
    const isPlain = (num === rawPlain && !num.includes("."));
    return isPlain ? adjPlain : adjDotted;
  });

  // 3. Harmonize margin percentage if present in text and market average is known
  if (avg && avg > adjPrice) {
    const newMargin = Math.round(((avg - adjPrice) / avg) * 100);
    res = res.replace(/(margen\s+de(?:l|\s+un)?\s*)\d+(?:[,.]\d+)?\s*%/gi, `$1${newMargin}%`);
  }

  return res;
}

/**
 * Calculates the AI valuation and explanation to display on customer-facing printed appraisal reports.
 * If the dealership's final offer is lower than the raw AI recommended price, adjusts the printed AI value
 * to (finalOffer - 500 €) and harmonizes price mentions in the explanation/observations (Option B).
 */
export function getCustomerPrintAiValuation(
  finalOffer: number | string | undefined | null,
  marketRecommendation: { recommendedOffer?: number | string; reasoning?: string; marketAverage?: number } | undefined | null,
  observations?: string | null
): CustomerPrintAiValuationResult {
  const realFinalOffer = typeof finalOffer === 'string'
    ? parseFloat((finalOffer as string).replace(/\./g, '').replace(/,/g, '.'))
    : Number(finalOffer || 0);

  let rawAiOffer = typeof marketRecommendation?.recommendedOffer === 'string'
    ? parseFloat((marketRecommendation.recommendedOffer as string).replace(/\./g, '').replace(/,/g, '.'))
    : Number(marketRecommendation?.recommendedOffer || 0);

  const originalReasoning = marketRecommendation?.reasoning || null;
  let obs = observations || '';

  // If rawAiOffer wasn't explicitly provided but reasoning contains a proposed valuation, extract it as fallback
  if (!rawAiOffer && originalReasoning) {
    const offerMatch = originalReasoning.match(/(?:oferta\s+de\s+tasaci[óo]n(?:\s+comercial)?|tasaci[óo]n\s+recomendada|oferta\s+recomendada|recomienda\s+(?:una\s+oferta\s+de\s+)?)\s*(?:de\s+)?([\d.]+)\s*€/i);
    if (offerMatch) {
      rawAiOffer = parseFloat(offerMatch[1].replace(/\./g, ''));
    }
  }

  if (!rawAiOffer && !originalReasoning) {
    return {
      displayedAiOffer: null,
      displayedReasoning: null,
      displayedObservations: obs,
      isAdjusted: false
    };
  }

  // Adjust only when dealership offer exists (> 0) and the AI recommendation is strictly higher than what the dealership wants to pay
  const shouldAdjust = realFinalOffer > 0 && rawAiOffer > realFinalOffer;

  if (!shouldAdjust) {
    return {
      displayedAiOffer: rawAiOffer > 0 ? rawAiOffer : null,
      displayedReasoning: originalReasoning,
      displayedObservations: obs,
      isAdjusted: false
    };
  }

  // Adjusted AI offer: dealership offer - 500 € (guaranteed never negative)
  const adjustedAiOffer = Math.max(0, realFinalOffer - 500);

  // Option B: dynamically replace occurrences of raw AI offer with adjusted AI offer in reasoning and observations
  const adjustedReasoning = originalReasoning
    ? harmonizeValuationText(originalReasoning, rawAiOffer, adjustedAiOffer, marketRecommendation?.marketAverage)
    : null;

  const adjustedObs = obs
    ? harmonizeValuationText(obs, rawAiOffer, adjustedAiOffer, marketRecommendation?.marketAverage)
    : '';

  return {
    displayedAiOffer: adjustedAiOffer,
    displayedReasoning: adjustedReasoning,
    displayedObservations: adjustedObs,
    isAdjusted: true
  };
}

// React component used for direct browser print and screen viewing
export default function PrintAppraisal({ 
  appraisal, 
  maquetacionEnabled = true,
  reportFieldsConfig: initialConfig
}: { 
  appraisal: Appraisal; 
  maquetacionEnabled?: boolean;
  reportFieldsConfig?: ReportFieldSetting[];
}) {
  const origin = window.location.origin;
  const safeClientSig = getSafeImageUrl(appraisal.signatures?.client, origin);
  const safeAppraiserSig = getSafeImageUrl(appraisal.signatures?.appraiser, origin);

  const getImgUrl = (url: string | null | undefined) => getSafeImageUrl(url, origin);

  const [fieldsConfig, setFieldsConfig] = useState<ReportFieldSetting[] | undefined>(initialConfig);

  useEffect(() => {
    setFieldsConfig(initialConfig);
  }, [initialConfig]);

  const { displayedAiOffer, displayedReasoning, displayedObservations } = getCustomerPrintAiValuation(
    appraisal.valuation_data?.finalOffer,
    appraisal.market_recommendation,
    appraisal.valuation_data?.observations
  );

  const showClientCard = 
    isFieldVisible(fieldsConfig, 'client_name') ||
    isFieldVisible(fieldsConfig, 'client_phone') ||
    isFieldVisible(fieldsConfig, 'client_email') ||
    isFieldVisible(fieldsConfig, 'client_dni') ||
    isFieldVisible(fieldsConfig, 'interested_in') ||
    isFieldVisible(fieldsConfig, 'delegacion');

  const showVehicleCard = 
    isFieldVisible(fieldsConfig, 'brand_model') ||
    isFieldVisible(fieldsConfig, 'plate') ||
    isFieldVisible(fieldsConfig, 'km') ||
    isFieldVisible(fieldsConfig, 'fuel') ||
    isFieldVisible(fieldsConfig, 'vin') ||
    isFieldVisible(fieldsConfig, 'trim_level') ||
    isFieldVisible(fieldsConfig, 'vehicle_condition') ||
    isFieldVisible(fieldsConfig, 'has_iva') ||
    isFieldVisible(fieldsConfig, 'color') ||
    isFieldVisible(fieldsConfig, 'interior') ||
    isFieldVisible(fieldsConfig, 'transmission') ||
    isFieldVisible(fieldsConfig, 'gears') ||
    isFieldVisible(fieldsConfig, 'cv') ||
    isFieldVisible(fieldsConfig, 'engine_cc') ||
    isFieldVisible(fieldsConfig, 'motor') ||
    isFieldVisible(fieldsConfig, 'doors') ||
    isFieldVisible(fieldsConfig, 'seats') ||
    isFieldVisible(fieldsConfig, 'source') ||
    isFieldVisible(fieldsConfig, 'itv_date');

  return (
    <div className="bg-white text-gray-900 p-8 max-w-[210mm] mx-auto relative font-sans leading-normal select-none" id="pdf-root">
      {/* SECTION 1: HEADER & TITLE */}
      <div className="h-[5px] bg-[#E30613] w-full mb-6" />
      <table className="w-full border-collapse mb-6">
        <tbody>
          <tr>
            <td className="align-top" style={{ width: '65%' }}>
              <span className="block text-[10px] font-black text-[#E30613] tracking-[2.5px] mb-1">TOYOTA</span>
              <h1 className="text-xl font-black text-gray-950 m-0 tracking-tight leading-none uppercase">
                INFORME TÉCNICO DE TASACIÓN
              </h1>
              <span className="text-[9px] font-bold text-gray-500 uppercase tracking-wide">
                GRUPO BAFER — SERVICIO DE PRE-ENTREGA Y VALORACIÓN COMERCIAL
              </span>
            </td>
            <td className="align-top text-right" style={{ width: '35%' }}>
              <div className="inline-block bg-slate-50 border border-slate-150 rounded-lg p-2.5 text-right font-sans">
                <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">
                  EXPEDIENTE TASACIÓN
                </span>
                <span className="block text-base font-black text-slate-900 my-0.5">
                  #{appraisal.id || 'N/A'}
                </span>
                <span className="text-[9.5px] font-bold text-[#E30613] tracking-wide">
                  {appraisal.created_at ? new Date(appraisal.created_at).toLocaleDateString('es-ES') : new Date().toLocaleDateString('es-ES')}
                </span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* SECTION 2: METADATA DETAILS */}
      {(showClientCard || showVehicleCard) && (
        <div className="grid grid-cols-2 gap-4 mb-4 break-inside-avoid page-break-inside-avoid">
          {/* Customer info card */}
          {showClientCard ? (
            <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-4 font-sans">
              <h3 className="text-[10px] font-black text-[#E30613] tracking-wider uppercase border-b border-slate-200/60 pb-1.5 mb-3">
                Datos del Solicitante / Titular
              </h3>
              <table className="w-full border-collapse">
                <tbody>
                  {isFieldVisible(fieldsConfig, 'client_name') && (
                    <tr>
                      <td className="py-1" colSpan={2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">Nombre del Cliente</div>
                        <div className="text-[10.5px] font-black text-slate-900">{appraisal.client_name || 'No proporcionado'}</div>
                      </td>
                    </tr>
                  )}
                  <tr>
                    {isFieldVisible(fieldsConfig, 'client_phone') && (
                      <td className="py-1" style={{ width: isFieldVisible(fieldsConfig, 'client_dni') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'client_dni') ? 1 : 2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">Teléfono</div>
                        <div className="text-[10.5px] font-black text-slate-900">{appraisal.client_phone || 'No proporcionado'}</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'client_dni') && (
                      <td className="py-1 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'client_phone') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'client_phone') ? 1 : 2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">DNI / CIF</div>
                        <div className="text-[10.5px] font-black text-slate-900">{appraisal.client_dni || 'No proporcionado'}</div>
                      </td>
                    )}
                  </tr>
                  {isFieldVisible(fieldsConfig, 'client_email') && (
                    <tr>
                      <td className="py-1" colSpan={2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">Correo Electrónico</div>
                        <div className="text-[10.5px] font-black text-slate-900 break-all">{appraisal.client_email || 'No proporcionado'}</div>
                      </td>
                    </tr>
                  )}
                  <tr>
                    {isFieldVisible(fieldsConfig, 'interested_in') && (
                      <td className="py-1" style={{ width: isFieldVisible(fieldsConfig, 'delegacion') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'delegacion') ? 1 : 2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">Interesado en</div>
                        <div className="text-[10.5px] font-black text-slate-900 truncate">{appraisal.interested_in || 'No especificado'}</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'delegacion') && (
                      <td className="py-1 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'interested_in') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'interested_in') ? 1 : 2}>
                        <div className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest">Delegación</div>
                        <div className="text-[10.5px] font-black text-slate-900 capitalize">{appraisal.delegacion || 'No especificada'}</div>
                      </td>
                    )}
                  </tr>
                </tbody>
              </table>
            </div>
          ) : <div />}

          {/* Vehicle Info Card */}
          {showVehicleCard ? (
            <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-4 font-sans">
              <h3 className="text-[10px] font-black text-[#E30613] tracking-wider uppercase border-b border-slate-200/60 pb-1.5 mb-3">
                Identificación del Vehículo
              </h3>
              <table className="w-full border-collapse">
                <tbody>
                  <tr>
                    {isFieldVisible(fieldsConfig, 'brand_model') && (
                      <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'plate') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'plate') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Marca / Modelo</div>
                        <div className="text-[10px] font-black text-slate-900 truncate">{appraisal.brand_model}</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'plate') && (
                      <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'brand_model') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'brand_model') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Matrícula</div>
                        <div className="text-[10px] font-black text-slate-900 uppercase">{appraisal.plate}</div>
                      </td>
                    )}
                  </tr>
                  {(isFieldVisible(fieldsConfig, 'brand') || isFieldVisible(fieldsConfig, 'model')) && (
                    <tr>
                      {isFieldVisible(fieldsConfig, 'brand') && (
                        <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'model') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'model') ? 1 : 2}>
                          <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Marca</div>
                          <div className="text-[10px] font-black text-slate-900 truncate">
                            {appraisal.car_features?.brand || appraisal.brand_model?.split(/\s+/)[0] || 'N/D'}
                          </div>
                        </td>
                      )}
                      {isFieldVisible(fieldsConfig, 'model') && (
                        <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'brand') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'brand') ? 1 : 2}>
                          <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Modelo</div>
                          <div className="text-[10px] font-black text-slate-900 truncate">
                            {appraisal.car_features?.model || appraisal.brand_model?.split(/\s+/).slice(1).join(' ') || 'N/D'}
                          </div>
                        </td>
                      )}
                    </tr>
                  )}
                  <tr>
                    {isFieldVisible(fieldsConfig, 'km') && (
                      <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'fuel') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'fuel') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Kilometraje</div>
                        <div className="text-[10px] font-black text-slate-900">{formatoMiles(Number(appraisal.km))} KM</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'fuel') && (
                      <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'km') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'km') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Combustible</div>
                        <div className="text-[10px] font-black text-slate-900 capitalize">{appraisal.fuel}</div>
                      </td>
                    )}
                  </tr>
                  <tr>
                    {isFieldVisible(fieldsConfig, 'vin') && (
                      <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'trim_level') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'trim_level') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Nº Bastidor (VIN)</div>
                        <div className="text-[9px] font-mono font-bold text-slate-900 truncate uppercase">{appraisal.vin || 'No registrado'}</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'trim_level') && (
                      <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'vin') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'vin') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Acabado / Versión</div>
                        <div className="text-[10px] font-black text-slate-900 truncate">{appraisal.trim_level || getDerivedVersion(appraisal) || 'N/D'}</div>
                      </td>
                    )}
                  </tr>
                  {isFieldVisible(fieldsConfig, 'jato_id') && (
                    <tr>
                      <td className="py-0.5" colSpan={2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Código JATO</div>
                        <div className="text-[10px] font-mono font-bold text-slate-900">{appraisal.jato_id || appraisal.jato_data?.vehicle_id || 'N/D'}</div>
                      </td>
                    </tr>
                  )}
                  {appraisal.jato_data && (
                    <tr>
                      <td className="py-0.5" colSpan={2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Ficha Oficial JATO</div>
                        <div className="text-[9px] font-bold text-slate-800">
                          {[
                            appraisal.jato_data.retail_price ? `PVP Nuevo: ${Math.round(Number(appraisal.jato_data.retail_price)).toLocaleString('es-ES')} €` : null,
                            appraisal.jato_data.consumption_combi ? `Consumo: ${appraisal.jato_data.consumption_combi} l/100km` : null,
                            appraisal.jato_data.emissions ? `CO₂: ${appraisal.jato_data.emissions} g/km` : null,
                            appraisal.jato_data.volume ? `Maletero: ${appraisal.jato_data.volume} L` : null,
                            appraisal.jato_data.comb_km ? `Autonomía EV: ${appraisal.jato_data.comb_km} km` : null,
                          ].filter(Boolean).join(' · ') || 'Identificado'}
                        </div>
                      </td>
                    </tr>
                  )}
                  <tr>
                    {isFieldVisible(fieldsConfig, 'vehicle_condition') && (
                      <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'has_iva') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'has_iva') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Estado del Vehículo</div>
                        <div className="text-[10px] font-black text-slate-900">
                          {appraisal.vehicle_condition === 'Vehiculo Nuevo' ? 'Vehículo Nuevo' : 'Vehículo Ocasión'}
                        </div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'has_iva') && (
                      <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'vehicle_condition') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'vehicle_condition') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Sujeto a IVA</div>
                        <div className="text-[10px] font-black text-slate-900">
                          {appraisal.has_iva ? 'SÍ (Régimen G.)' : 'NO (Particular)'}
                        </div>
                      </td>
                    )}
                  </tr>
                  <tr>
                    {(isFieldVisible(fieldsConfig, 'color') || isFieldVisible(fieldsConfig, 'interior')) && (
                      <td className="py-0.5">
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Color / Tapicería</div>
                        <div className="text-[10px] font-black text-slate-900 truncate">
                          {appraisal.color || 'N/D'} / {appraisal.interior || 'N/D'}
                        </div>
                      </td>
                    )}
                    {(isFieldVisible(fieldsConfig, 'transmission') || isFieldVisible(fieldsConfig, 'gears')) && (
                      <td className="py-0.5 pl-2">
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Cambio / Marchas</div>
                        <div className="text-[10px] font-black text-slate-900 capitalize font-sans">
                          {appraisal.transmission || 'N/D'} {appraisal.gears ? `(${appraisal.gears} vel.)` : ''}
                        </div>
                      </td>
                    )}
                  </tr>
                  <tr>
                    {(isFieldVisible(fieldsConfig, 'cv') || isFieldVisible(fieldsConfig, 'engine_cc') || isFieldVisible(fieldsConfig, 'motor')) && (
                      <td className="py-0.5">
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">
                          {isFieldVisible(fieldsConfig, 'motor') ? 'Potencia / Cilindrada / Motor' : 'Potencia / Cilindrada'}
                        </div>
                        <div className="text-[10px] font-black text-slate-900">
                          {appraisal.cv ? `${appraisal.cv} CV` : 'N/D'} / {appraisal.engine_cc ? `${appraisal.engine_cc} cc` : 'N/D'}{appraisal.motor ? ` / ${appraisal.motor}` : ''}
                        </div>
                      </td>
                    )}
                    {(isFieldVisible(fieldsConfig, 'doors') || isFieldVisible(fieldsConfig, 'seats')) && (
                      <td className="py-0.5 pl-2">
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Puertas / Plazas</div>
                        <div className="text-[10px] font-black text-slate-900">
                          {appraisal.doors ? `${appraisal.doors}P` : 'N/D'} / {appraisal.seats ? `${appraisal.seats} plazas` : 'N/D'}
                        </div>
                      </td>
                    )}
                  </tr>
                  <tr>
                    {isFieldVisible(fieldsConfig, 'source') && (
                      <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'itv_date') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'itv_date') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Procedencia</div>
                        <div className="text-[10px] font-black text-slate-900 truncate">{appraisal.source || 'N/D'}</div>
                      </td>
                    )}
                    {isFieldVisible(fieldsConfig, 'itv_date') && (
                      <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'source') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'source') ? 1 : 2}>
                        <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Vcto. ITV</div>
                        <div className="text-[10px] font-black text-slate-900">
                          {appraisal.itv_date ? new Date(appraisal.itv_date).toLocaleDateString('es-ES') : 'N/D'}
                        </div>
                      </td>
                    )}
                  </tr>
                  {(isFieldVisible(fieldsConfig, 'region') || isFieldVisible(fieldsConfig, 'store')) && (
                    <tr>
                      {isFieldVisible(fieldsConfig, 'region') && (
                        <td className="py-0.5" style={{ width: isFieldVisible(fieldsConfig, 'store') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'store') ? 1 : 2}>
                          <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Región</div>
                          <div className="text-[10px] font-black text-slate-900 truncate">
                            {appraisal.car_features?.region || appraisal.location?.split(' - ').pop() || 'N/D'}
                          </div>
                        </td>
                      )}
                      {isFieldVisible(fieldsConfig, 'store') && (
                        <td className="py-0.5 pl-2" style={{ width: isFieldVisible(fieldsConfig, 'region') ? '50%' : '100%' }} colSpan={isFieldVisible(fieldsConfig, 'region') ? 1 : 2}>
                          <div className="text-[7.5px] font-extrabold text-slate-400 uppercase tracking-widest">Concesionario</div>
                          <div className="text-[10px] font-black text-slate-900 truncate">
                            {appraisal.car_features?.store || appraisal.location || 'N/D'}
                          </div>
                        </td>
                      )}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : <div />}
        </div>
      )}

      {/* Extra metadata bar */}
      <div className="grid grid-cols-5 gap-2 mb-4 text-center text-xs break-inside-avoid page-break-inside-avoid">
        {isFieldVisible(fieldsConfig, 'reg_date') && (
          <div className="bg-slate-50 border border-slate-100 rounded-md p-2">
            <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">Matriculación</span>
            <div className="font-extrabold text-slate-800 mt-0.5">{appraisal.reg_date ? new Date(appraisal.reg_date).toLocaleDateString('es-ES') : 'N/D'}</div>
          </div>
        )}
        {isFieldVisible(fieldsConfig, 'has_iva') && (
          <div className="bg-slate-50 border border-slate-100 rounded-md p-2">
            <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">Sujeto a IVA</span>
            <div className="font-extrabold text-slate-800 mt-0.5">{appraisal.has_iva ? 'SÍ (Régimen G.)' : 'NO (Particular)'}</div>
          </div>
        )}
        {isFieldVisible(fieldsConfig, 'tested') && (
          <div className="bg-slate-50 border border-slate-100 rounded-md p-2">
            <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">Prueba Dinámica</span>
            <div className="font-extrabold text-slate-800 mt-0.5 text-[10px] truncate">
              {appraisal.tested ? `SÍ (${appraisal.tested_by || 'Tasador'})` : 'NO REALIZADA'}
            </div>
          </div>
        )}
        {isFieldVisible(fieldsConfig, 'verified', true) && (
          <div className="bg-slate-50 border border-slate-100 rounded-md p-2">
            <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">Verificación</span>
            <div className="font-extrabold text-slate-800 mt-0.5 truncate">{appraisal.verified ? `Verif. por ${appraisal.verified_by}` : 'NO VERIFICADO'}</div>
          </div>
        )}
        {isFieldVisible(fieldsConfig, 'appraiser_name', true) && (
          <div className="bg-slate-50 border border-slate-100 rounded-md p-2">
            <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider">Tasador Oficial</span>
            <div className="font-extrabold text-slate-800 mt-0.5 truncate">{appraisal.appraiser_name || 'Tasador Oficial'}</div>
          </div>
        )}
      </div>

      {/* SECTION 3: CHECKLIST DIAGNOSTIC BLOCK */}
      {(isFieldVisible(fieldsConfig, 'checklist_mechanical') || isFieldVisible(fieldsConfig, 'checklist_bodywork')) && (
        <>
          <h3 className="text-[11px] font-black uppercase tracking-wider text-[#E30613] border-b-1.5 border-[#E30613] pb-1.5 mb-3.5">
            Puntos Clave de Inspección Física (Checklist)
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-4 break-inside-avoid page-break-inside-avoid">
            {/* Mechanical */}
            {isFieldVisible(fieldsConfig, 'checklist_mechanical') ? (
              <div className="flex flex-col">
                <div className="text-[9px] font-extrabold text-slate-900 border-b-2 border-slate-400 pb-1 mb-2 uppercase tracking-wide">
                  I. Diagnóstico Mecánico
                </div>
                <div className="min-h-[100px] text-xs">
                  {Object.entries(appraisal.checklist?.mechanical || {}).filter(([_, checked]) => checked).length === 0 ? (
                    <div className="text-slate-400 italic py-1">
                      ✓ Transmisión, frenos, luces y motor sin incidencias declaradas.
                    </div>
                  ) : (
                    Object.entries(appraisal.checklist?.mechanical || {}).filter(([_, checked]) => checked).map(([k]) => (
                      <div key={`react-mech-${k}`} className="py-1 border-b border-slate-50 text-[10px] font-bold text-slate-600 uppercase">
                        <span className="text-[#E30613] font-bold mr-1.5">✕</span>
                        {k.replace(/([A-Z])/g, ' $1').trim()}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : <div />}

            {/* Bodywork */}
            {isFieldVisible(fieldsConfig, 'checklist_bodywork') ? (
              <div className="flex flex-col font-sans">
                <div className="text-[9px] font-extrabold text-slate-900 border-b-2 border-slate-400 pb-1 mb-2 uppercase tracking-wide">
                  II. Estado Carrocería
                </div>
                <div className="min-h-[100px] text-xs">
                  {Object.entries(appraisal.checklist?.bodywork || {}).filter(([_, checked]) => checked).length === 0 ? (
                    <div className="text-slate-400 italic py-1">
                      ✓ Pintura y chapa exterior en excelente estado, sin daños estructurales.
                    </div>
                  ) : (
                    Object.entries(appraisal.checklist?.bodywork || {}).filter(([_, checked]) => checked).map(([k]) => (
                      <div key={`react-body-${k}`} className="py-1 border-b border-slate-50 text-[10px] font-bold text-slate-600 uppercase font-sans">
                        <span className="text-amber-500 font-bold mr-1.5">▲</span>
                        {k.replace(/([A-Z])/g, ' $1').trim()}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : <div />}

            {/* Extra Damages & Tires */}
            {isFieldVisible(fieldsConfig, 'checklist_bodywork') ? (
              <div className="flex flex-col font-sans">
                <div className="text-[9px] font-extrabold text-slate-900 border-b-2 border-slate-400 pb-1 mb-2 uppercase tracking-wide font-sans">
                  III. Daños Extras y Neumáticos
                </div>
                <div className="min-h-[100px]">
                  {appraisal.checklist?.bodywork_damages && appraisal.checklist.bodywork_damages.length > 0 ? (
                    <div className="mb-2">
                      <span className="text-[8px] font-extrabold text-slate-400 uppercase block tracking-wider mb-1">Daños Panel Carrocería:</span>
                      <div className="flex flex-wrap gap-1">
                        {appraisal.checklist.bodywork_damages.map((area, idx) => (
                          <span key={`print-damage-${area || 'area'}-${idx}`} className="text-[8px] font-extrabold bg-red-50 text-red-700 border border-red-200 px-1.5 py-0.5 rounded uppercase font-sans">
                            {area}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[9px] color-success font-black uppercase text-emerald-600 mb-2">
                      ✓ SIN DAÑOS EN PANELES REGISTRADOS
                    </div>
                  )}

                  {appraisal.checklist?.tires && (
                    <div className="mt-1">
                      <span className="text-[8px] font-extrabold text-slate-400 uppercase block tracking-wider mb-1">Amortiguador Neumáticos:</span>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[8.5px] font-extrabold strings-gray-800">
                        <div className="border-b border-slate-100 pb-0.5">Del. Izq: <span className={(appraisal.checklist.tires.frontLeft ?? 100) < 30 ? "text-red-600" : "text-slate-800"}>{appraisal.checklist.tires.frontLeft ?? 100}%</span></div>
                        <div className="border-b border-slate-100 pb-0.5 text-right">Del. Der: <span className={(appraisal.checklist.tires.frontRight ?? 100) < 30 ? "text-red-600" : "text-slate-800"}>{appraisal.checklist.tires.frontRight ?? 100}%</span></div>
                        <div>Det. Izq: <span className={(appraisal.checklist.tires.rearLeft ?? 100) < 30 ? "text-red-600" : "text-slate-800"}>{appraisal.checklist.tires.rearLeft ?? 100}%</span></div>
                        <div className="text-right">Det. Der: <span className={(appraisal.checklist.tires.rearRight ?? 100) < 30 ? "text-red-600" : "text-slate-800"}>{appraisal.checklist.tires.rearRight ?? 100}%</span></div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : <div />}
          </div>
        </>
      )}

      {isFieldVisible(fieldsConfig, 'checklist_bodywork') && appraisal.checklist?.observations && (
        <div className="bg-slate-50 border-l-[3.5px] border-[#E30613] p-3 rounded-r-lg mb-4 break-inside-avoid page-break-inside-avoid">
          <span className="block text-[8px] font-extrabold text-slate-400 uppercase tracking-wider mb-0.5">Anotaciones Adicionales</span>
          <p className="text-[10px] font-semibold text-slate-600 italic m-0 line-clamp-2">
            &ldquo;{appraisal.checklist.observations}&rdquo;
          </p>
        </div>
      )}

      {/* SECTION: DOTACIÓN Y DOCUMENTACIÓN */}
      {isFieldVisible(fieldsConfig, 'dotacion') && (
        <div className="break-inside-avoid page-break-inside-avoid mb-4">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-[#E30613] border-b-1.5 border-[#E30613] pb-1.5 mb-3">
            Dotación y Documentación del Vehículo
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { key: 'fichaTecnica', label: 'Ficha Técnica' },
              { key: 'permisoCirculacion', label: 'Permiso Circulación' },
              { key: 'impuestoCirculacion', label: 'Impuesto Circulación' },
              { key: 'libroMantenimiento', label: 'Libro de Mantenimiento' },
              { key: 'manuales', label: 'Manuales' },
              { key: 'llavePrincipal', label: 'Llave Principal' },
              { key: 'llaveSecundaria', label: 'Llave Secundaria' },
              { key: 'llaveAnexa', label: 'Llave Anexa' },
              { key: 'chaleco', label: 'Chaleco' },
              { key: 'triangulos', label: 'Triángulos' },
              { key: 'baliza', label: 'Baliza' },
              { key: 'seguroTodoRiesgo', label: 'Seguro a todo riesgo' },
              { key: 'seguroTerceros', label: 'Seguro a Terceros' },
              { key: 'itvVigor', label: 'ITV en Vigor' }
            ].map(f => {
              const currentDotacion = appraisal.dotacion || {};
              const isYes = currentDotacion[f.key as keyof typeof currentDotacion] || false;
              return (
                <div key={`print-dot-${f.key}`} className="flex items-center justify-between p-1.5 bg-slate-50/50 border border-slate-100 rounded-lg text-[9px] font-bold min-w-0">
                  <span className="text-slate-600 truncate mr-1 min-w-0 flex-1 text-left">{f.label}</span>
                  <span className={isYes ? "text-emerald-600 font-black shrink-0" : "text-rose-600 font-black shrink-0"}>
                    {isYes ? 'SÍ' : 'NO'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 4: ECONOMICAL ASSESSMENT SUMMARY */}
      {appraisal.car_type !== 'RENTING' && appraisal.car_type !== 'ALD' && (isFieldVisible(fieldsConfig, 'reconditioning') || isFieldVisible(fieldsConfig, 'other_expenses') || isFieldVisible(fieldsConfig, 'final_offer')) && (
        <div className="bg-red-50/50 border border-dashed border-red-200 rounded-2xl p-4 mb-4 break-inside-avoid page-break-inside-avoid">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                {isFieldVisible(fieldsConfig, 'reconditioning') && (
                  <td className="align-middle" style={{ width: '33%' }}>
                    <span className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest block">Inversión Reacondicionado</span>
                    <div className="text-lg font-black text-slate-700 mt-1">
                      {formatoMiles((appraisal.valuation_data?.reconditioning || 0))} €
                    </div>
                    <span className="text-[7.5px] text-slate-400 font-bold block uppercase mt-0.5">Chapa, pintura y taller mecánico</span>
                  </td>
                )}
                {isFieldVisible(fieldsConfig, 'other_expenses') && (
                  <td className="align-middle" style={{ width: '33%' }}>
                    <span className="text-[8px] font-extrabold text-slate-400 uppercase tracking-widest block">Gastos Operativos / Gestión</span>
                    <div className="text-lg font-black text-slate-700 mt-1">
                      {formatoMiles((appraisal.valuation_data?.otherExpenses || 0))} €
                    </div>
                    <span className="text-[7.5px] text-slate-400 font-bold block uppercase mt-0.5">Gestoría e impuestos de concesión</span>
                  </td>
                )}
                {isFieldVisible(fieldsConfig, 'final_offer') && (
                  <td className="align-middle text-right" style={{ width: '34%' }}>
                    <span className="text-[8px] font-black text-[#E30613] tracking-wider uppercase block mb-1">
                      OFERTA FINAL DE COMPRA NETO
                    </span>
                    <div className="bg-[#E30613] text-white rounded-lg py-2.5 px-5 text-xl font-black inline-block shadow-md shadow-red-200">
                      {formatoMiles((appraisal.valuation_data?.finalOffer || 0))} €
                    </div>
                  </td>
                )}
              </tr>
            </tbody>
          </table>
          {isFieldVisible(fieldsConfig, 'observations') && displayedObservations && (
            <div className="mt-3 text-[9.5px] text-slate-600 border-t border-red-100 pt-2 font-medium italic">
              <strong>Nota de la oferta:</strong> {displayedObservations}
            </div>
          )}
          {(displayedAiOffer !== null || displayedReasoning) && (
            <div className="mt-2.5 p-2.5 bg-indigo-50/70 border border-indigo-100 rounded-lg text-[9.5px] text-indigo-950">
              <div className="flex items-center justify-between mb-1 pb-1 border-b border-indigo-100/60">
                <strong className="text-indigo-900 block font-bold">Explicación del Precio Recomendado (IA):</strong>
                {displayedAiOffer !== null && (
                  <span className="text-[9px] font-black bg-indigo-100 text-indigo-900 px-2 py-0.5 rounded border border-indigo-200">
                    Valoración IA: {formatSpanishNumber(displayedAiOffer)} €
                  </span>
                )}
              </div>
              {displayedReasoning && (
                <p className="text-indigo-800 leading-relaxed italic whitespace-pre-line">{displayedReasoning}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: SIGNATURES BLOCK */}
      <table className="w-full border-collapse mt-4 text-sm break-inside-avoid page-break-inside-avoid">
        <tbody>
          <tr>
            <td className="border border-slate-200 rounded-xl p-4 bg-slate-50/25 align-top" style={{ width: '48%' }}>
              <span className="block text-[8px] font-black text-slate-400 text-center uppercase border-b border-slate-200 pb-1.5 mb-2.5">
                Firma de Conformidad Cliente
              </span>
              <div className="h-[65px] flex items-center justify-center mb-2">
                {safeClientSig ? (
                  <img src={safeClientSig} alt="Firma Cliente" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-[9.5px] text-slate-400 italic">Firma no recogida</span>
                )}
              </div>
              <div className="text-center text-[10px] font-black text-slate-800 truncate">
                {appraisal.client_name}
              </div>
            </td>
            <td style={{ width: '4%' }} />
            <td className="border border-slate-200 rounded-xl p-4 bg-slate-50/25 align-top" style={{ width: '48%' }}>
              <span className="block text-[8px] font-black text-slate-400 text-center uppercase border-b border-slate-200 pb-1.5 mb-2.5">
                Concesionario Autorizado Sello/Firma
              </span>
              <div className="h-[65px] flex items-center justify-center mb-2">
                {safeAppraiserSig ? (
                  <img src={safeAppraiserSig} alt="Firma Tasador" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-[9.5px] text-slate-400 italic">Firma de tasador oficial</span>
                )}
              </div>
              <div className="text-center text-[10px] font-black text-slate-800 truncate">
                {appraisal.appraiser_name || 'Tasador Oficial Toyota'}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* PAGE BREAK LINE (Printed rendering only) */}
      <div className="page-break my-6" />

      {/* PAGE 2: IMAGES RECORD GALLERY */}
      <div className="pt-6">
        <table className="w-full border-collapse mb-5">
          <tbody>
            <tr>
              <td className="align-middle" style={{ width: '70%' }}>
                <span className="text-[9px] font-black text-[#E30613] tracking-[1.5px] block uppercase">DOSSIER CORPORATIVO</span>
                <h2 className="text-base font-black text-gray-900 m-0 uppercase leading-normal">
                  REGISTRO FOTOGRÁFICO DEL VEHÍCULO
                </h2>
              </td>
              <td className="align-middle text-right" style={{ width: '30%' }}>
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">GALERÍA DE TOMAS</span>
              </td>
            </tr>
          </tbody>
        </table>

        {/* IMAGES REPEATER CARD GRID */}
        <div className="space-y-6">
          {(() => {
            const validPhotos = (appraisal.photos || []).filter(p => p && p.url);
            const chunks = [];
            for (let i = 0; i < validPhotos.length; i += 2) {
              chunks.push(validPhotos.slice(i, i + 2));
            }
            return chunks.map((chunk, rowIdx) => (
              <div key={`react-photo-row-${rowIdx}`} className="border border-slate-200 rounded-2xl p-6 bg-white shadow-sm break-inside-avoid page-break-inside-avoid">
                <table className="w-full border-collapse table-fixed">
                  <tbody>
                    <tr>
                      {chunk.map((photo, colIdx) => {
                        const photoLabel = photo.label || photo.description || photo.name || photo.type || `Toma #${rowIdx * 2 + colIdx + 1}`;
                        return (
                          <td key={`photo-${photo.id}`} className={`align-top ${colIdx === 0 ? 'pr-2' : 'pl-2'}`} style={{ width: '50%' }}>
                            <span className="block text-[10px] font-black text-slate-900 uppercase mb-2 tracking-wider border-b border-slate-100 pb-2">
                              TOMA #{rowIdx * 2 + colIdx + 1}: {photoLabel}
                            </span>
                            <div className="w-full h-[220px] rounded-xl overflow-hidden bg-slate-50 border border-slate-200">
                              <img 
                                src={getImgUrl(photo.url)} 
                                alt={photoLabel} 
                                className="w-full h-full object-contain" 
                                referrerPolicy="no-referrer"
                              />
                            </div>
                          </td>
                        );
                      })}
                      {chunk.length === 1 && (
                        <td className="align-top pl-2" style={{ width: '50%' }}></td>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>
            ));
          })()}
        </div>
      </div>
    </div>
  );
}

// THE HOLY GRAIL: Dynamic HTML document generator for 100% bug-proof rendering inside a clean hidden iframe. 
// No oklch parsing errors, No text Range setEnd exceptions, Stable aspect ratios and beautiful output.
export function generateAppraisalHtml(
  appraisal: Appraisal, 
  originUrl: string, 
  maquetacionEnabled: boolean = true,
  reportFieldsConfig?: ReportFieldSetting[]
): string {
  const getImgUrl = (url: string | null | undefined): string => getSafeImageUrl(url, originUrl);

  const clientNameVal = appraisal.client_name || 'No proporcionado';
  const clientPhoneVal = appraisal.client_phone || 'No proporcionado';
  const clientEmailVal = appraisal.client_email || 'No proporcionado';
  const folderId = appraisal.id || 'N/A';
  const folderDate = appraisal.created_at ? new Date(appraisal.created_at).toLocaleDateString('es-ES') : new Date().toLocaleDateString('es-ES');
  const docRegDate = appraisal.reg_date ? new Date(appraisal.reg_date).toLocaleDateString('es-ES') : 'N/D';
  const appraiserNameVal = appraisal.appraiser_name || 'Tasador Oficial Toyota';

  const gearsVal = (appraisal.gears && !isNaN(Number(appraisal.gears)) && Number(appraisal.gears) > 0)
    ? ` (${appraisal.gears} vel.)`
    : '';

  const doorsStr = (appraisal.doors && appraisal.doors !== 'N/D') ? `${appraisal.doors}P` : 'N/D';
  const seatsStr = (appraisal.seats && appraisal.seats !== 'N/D') ? `${appraisal.seats} plazas` : 'N/D';

  // Checklist items mapping
  const mechItems = Object.entries(appraisal.checklist?.mechanical || {})
    .filter(([_, checked]) => checked)
    .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim().toUpperCase());

  const bodyItems = Object.entries(appraisal.checklist?.bodywork || {})
    .filter(([_, checked]) => checked)
    .map(([k]) => k.replace(/([A-Z])/g, ' $1').trim().toUpperCase());

  const damages = appraisal.checklist?.bodywork_damages || [];
  const damagesHtml = damages.length > 0 
    ? `<div style="margin-bottom: 8px;">
        <span class="cell-lbl" style="display: block; margin-bottom: 3.5px;">Daños en Carrocería:</span>
        <div style="display: inline-block;">
          ${damages.map(d => `<span style="font-size: 8px; font-weight: 800; background-color: #fee2e2; color: #991b1b; border: 1px solid #fecaca; padding: 2px 5px; border-radius: 4px; margin-right: 4px; margin-bottom: 4px; display: inline-block; text-transform: uppercase;">${d}</span>`).join('')}
        </div>
       </div>`
    : `<div style="font-size: 9px; color: #059669; font-weight: 800; margin-bottom: 10px;">✓ SIN DAÑOS REGISTRADOS EN PANELES</div>`;

  const tires = appraisal.checklist?.tires;
  const tiresHtml = tires
    ? `<div style="margin-top: 5px;">
        <span class="cell-lbl" style="display: block; margin-bottom: 4px;">Vida Útil Neumáticos (% Espesura):</span>
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 1px 0; font-size: 8.5px; font-weight: 800; color: #475569;">Del. Izq: <span style="color: ${tires.frontLeft < 30 ? '#ef4444' : '#0f172a'}">${tires.frontLeft}%</span></td>
            <td style="padding: 1px 0; font-size: 8.5px; font-weight: 800; color: #475569; text-align: right;">Del. Der: <span style="color: ${tires.frontRight < 30 ? '#ef4444' : '#0f172a'}">${tires.frontRight}%</span></td>
          </tr>
          <tr>
            <td style="padding: 1px 0; font-size: 8.5px; font-weight: 800; color: #475569;">Det. Izq: <span style="color: ${tires.rearLeft < 30 ? '#ef4444' : '#0f172a'}">${tires.rearLeft}%</span></td>
            <td style="padding: 1px 0; font-size: 8.5px; font-weight: 800; color: #475569; text-align: right;">Det. Der: <span style="color: ${tires.rearRight < 30 ? '#ef4444' : '#0f172a'}">${tires.rearRight}%</span></td>
          </tr>
        </table>
       </div>`
    : '';

  const cleanObsText = (isFieldVisible(reportFieldsConfig, 'observations') && appraisal.checklist?.observations)
    ? `<div class="pdf-block obs-block">
        <div class="obs-box">
          <span class="obs-title">Anotaciones Adicionales del Tasador</span>
          <p class="obs-desc">&ldquo;${appraisal.checklist.observations}&rdquo;</p>
        </div>
       </div>`
    : '';

  // Dotación and equipment mapping for HTML
  const dotacionFields = [
    { key: 'fichaTecnica', label: 'Ficha Técnica' },
    { key: 'permisoCirculacion', label: 'Permiso Circulación' },
    { key: 'impuestoCirculacion', label: 'Impuesto Circulación' },
    { key: 'libroMantenimiento', label: 'Libro de Mantenimiento' },
    { key: 'manuales', label: 'Manuales' },
    { key: 'llavePrincipal', label: 'Llave Principal' },
    { key: 'llaveSecundaria', label: 'Llave Secundaria' },
    { key: 'llaveAnexa', label: 'Llave Anexa' },
    { key: 'chaleco', label: 'Chaleco' },
    { key: 'triangulos', label: 'Triángulos' },
    { key: 'baliza', label: 'Baliza' },
    { key: 'seguroTodoRiesgo', label: 'Seguro a todo riesgo' },
    { key: 'seguroTerceros', label: 'Seguro a Terceros' },
    { key: 'itvVigor', label: 'ITV en Vigor' }
  ];

  const currentDotacion = appraisal.dotacion || {};
  let dotacionHtml = '';
  if (isFieldVisible(reportFieldsConfig, 'dotacion')) {
    dotacionHtml = `
      <div class="pdf-block dotacion-block">
        <div class="section-lbl" style="margin-top: 8px; margin-bottom: 5px;">Dotación y Documentación del Vehículo</div>
        <table style="width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 6px; page-break-inside: avoid; break-inside: avoid;">
    `;
    for (let i = 0; i < dotacionFields.length; i += 4) {
      dotacionHtml += '<tr style="page-break-inside: avoid; break-inside: avoid;">';
      for (let j = 0; j < 4; j++) {
        const field = dotacionFields[i + j];
        if (field) {
          const isYes = currentDotacion[field.key as keyof typeof currentDotacion] || false;
          const color = isYes ? '#059669' : '#e11d48';
          const text = isYes ? 'SÍ' : 'NO';
          dotacionHtml += `
            <td style="width: 25%; padding: 4px 6px; border: 1px solid #e2e8f0; background-color: #f8fafc; vertical-align: middle; page-break-inside: avoid; break-inside: avoid; box-sizing: border-box;">
              <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
                <tr>
                  <td style="font-size: 8px; font-weight: 700; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; line-height: 1.4; padding-top: 2px; padding-bottom: 2px;">
                    ${field.label}
                  </td>
                  <td style="width: 22px; text-align: right; color: ${color}; font-weight: 900; font-size: 8.5px; vertical-align: middle; line-height: 1.4; padding-top: 2px; padding-bottom: 2px;">
                    ${text}
                  </td>
                </tr>
              </table>
            </td>
          `;
        } else {
          dotacionHtml += '<td style="width: 25%; border: none;"></td>';
        }
      }
      dotacionHtml += '</tr>';
    }
    dotacionHtml += '</table></div>';
  }

  // Images records mapping
  const photosArray = appraisal.photos?.filter(p => p.url) || [];
  let photoGalleryHtml = '';

  if (photosArray.length === 0) {
    photoGalleryHtml = `
      <div style="padding: 40px; border: 1.5px dashed #cbd5e1; border-radius: 12px; text-align: center; color: #94a3b8; font-size: 11px; margin-top: 15px;">
        No se han adjuntado fotos válidas en el informe de tasación de este vehículo.
      </div>`;
  } else {
    const chunkedPhotos = [];
    for (let i = 0; i < photosArray.length; i += 2) {
      chunkedPhotos.push(photosArray.slice(i, i + 2));
    }

    photoGalleryHtml = chunkedPhotos.map((chunk, rowIdx) => {
      const p1 = chunk[0];
      const p2 = chunk[1];
      const p1Label = p1.label || p1.description || p1.name || p1.type || `Toma #${rowIdx * 2 + 1}`;
      const p2Label = p2 ? (p2.label || p2.description || p2.name || p2.type || `Toma #${rowIdx * 2 + 2}`) : '';
      
      let html = `<div class="photo-row-card"><table class="photo-grid-table"><tr>`;
      
      // Column 1
      html += `
        <td style="width: 49%; vertical-align: top; padding-right: 1%;">
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px;">
            <tr>
              <td style="font-size: 10px; font-weight: 900; color: #010618; text-transform: uppercase;">
                TOMA #${rowIdx * 2 + 1}: ${p1Label}
              </td>
            </tr>
          </table>
          <div class="photo-box-container" style="height: 220px;">
            <img src="${getImgUrl(p1.url)}" alt="${p1Label}" class="photo-img" />
          </div>
        </td>
      `;
      
      html += `<td style="width: 2%;"></td>`;
      
      // Column 2
      if (p2) {
        html += `
          <td style="width: 49%; vertical-align: top; padding-left: 1%;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 12px; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px;">
              <tr>
                <td style="font-size: 10px; font-weight: 900; color: #010618; text-transform: uppercase;">
                  TOMA #${rowIdx * 2 + 2}: ${p2Label}
                </td>
              </tr>
            </table>
            <div class="photo-box-container" style="height: 220px;">
              <img src="${getImgUrl(p2.url)}" alt="${p2Label}" class="photo-img" />
            </div>
          </td>
        `;
      } else {
        html += `<td style="width: 49%;"></td>`;
      }
      
      html += `</tr></table></div>`;
      return html;
    }).join('');
  }

  // Double Signatures elements
  const clientSigSrc = getImgUrl(appraisal.signatures?.client);
  const appraiserSigSrc = getImgUrl(appraisal.signatures?.appraiser);

  const clientSigHtml = clientSigSrc 
    ? `<img src="${clientSigSrc}" alt="Firma Cliente" class="sig-img" />`
    : `<span class="sig-placeholder">Firma no recogida</span>`;

  const appraiserSigHtml = appraiserSigSrc
    ? `<img src="${appraiserSigSrc}" alt="Firma Tasador" class="sig-img" />`
    : `<span class="sig-placeholder">Firma de tasador oficial</span>`;

  const showClientCard = 
    isFieldVisible(reportFieldsConfig, 'client_name') ||
    isFieldVisible(reportFieldsConfig, 'client_phone') ||
    isFieldVisible(reportFieldsConfig, 'client_email') ||
    isFieldVisible(reportFieldsConfig, 'client_dni') ||
    isFieldVisible(reportFieldsConfig, 'interested_in') ||
    isFieldVisible(reportFieldsConfig, 'delegacion');

  const showVehicleCard = 
    isFieldVisible(reportFieldsConfig, 'brand_model') ||
    isFieldVisible(reportFieldsConfig, 'plate') ||
    isFieldVisible(reportFieldsConfig, 'km') ||
    isFieldVisible(reportFieldsConfig, 'fuel') ||
    isFieldVisible(reportFieldsConfig, 'vin') ||
    isFieldVisible(reportFieldsConfig, 'trim_level') ||
    isFieldVisible(reportFieldsConfig, 'vehicle_condition') ||
    isFieldVisible(reportFieldsConfig, 'has_iva') ||
    isFieldVisible(reportFieldsConfig, 'color') ||
    isFieldVisible(reportFieldsConfig, 'interior') ||
    isFieldVisible(reportFieldsConfig, 'transmission') ||
    isFieldVisible(reportFieldsConfig, 'gears') ||
    isFieldVisible(reportFieldsConfig, 'cv') ||
    isFieldVisible(reportFieldsConfig, 'engine_cc') ||
    isFieldVisible(reportFieldsConfig, 'motor') ||
    isFieldVisible(reportFieldsConfig, 'doors') ||
    isFieldVisible(reportFieldsConfig, 'seats') ||
    isFieldVisible(reportFieldsConfig, 'source') ||
    isFieldVisible(reportFieldsConfig, 'itv_date');

  const badges = [];
  if (isFieldVisible(reportFieldsConfig, 'reg_date')) {
    badges.push(`
      <div class="badge-cell">
        <span class="badge-cell-lbl">Fecha Matricula</span>
        <div class="badge-cell-val">${docRegDate}</div>
      </div>
    `);
  }
  if (isFieldVisible(reportFieldsConfig, 'vn_delivery_date')) {
    badges.push(`
      <div class="badge-cell">
        <span class="badge-cell-lbl">Vehículo VN</span>
        <div class="badge-cell-val">${appraisal.vn_delivery_date ? new Date(appraisal.vn_delivery_date).toLocaleDateString('es-ES') : 'N/D'}</div>
      </div>
    `);
  }
  if (isFieldVisible(reportFieldsConfig, 'tested')) {
    badges.push(`
      <div class="badge-cell">
        <span class="badge-cell-lbl">Prueba Dinámica</span>
        <div class="badge-cell-val" style="font-size: 8.5px;">${appraisal.tested ? `SÍ (${appraisal.tested_by || 'Tasador'})` : 'NO REALIZADA'}</div>
      </div>
    `);
  }
  if (isFieldVisible(reportFieldsConfig, 'verified')) {
    badges.push(`
      <div class="badge-cell">
        <span class="badge-cell-lbl">Verificación</span>
        <div class="badge-cell-val">${appraisal.verified ? `Verif. por ${appraisal.verified_by}` : 'NO VERIFICADO'}</div>
      </div>
    `);
  }
  if (isFieldVisible(reportFieldsConfig, 'appraiser_name')) {
    badges.push(`
      <div class="badge-cell">
        <span class="badge-cell-lbl">Tasador Oficial</span>
        <div class="badge-cell-val">${appraiserNameVal}</div>
      </div>
    `);
  }

  let badgesHtml = '';
  if (badges.length > 0) {
    const widthPct = (100 - (badges.length - 1) * 1.5) / badges.length;
    badgesHtml = `
      <table class="badge-row-table" style="width: 100%; border-collapse: collapse; table-layout: fixed;">
        <tr>
    `;
    for (let i = 0; i < badges.length; i++) {
      if (i > 0) {
        badgesHtml += `<td style="width: 1.5%;"></td>`;
      }
      badgesHtml += `
        <td style="width: ${widthPct}%;">
          ${badges[i]}
        </td>
      `;
    }
    badgesHtml += `
        </tr>
      </table>
    `;
  }

  const hasMechanical = isFieldVisible(reportFieldsConfig, 'checklist_mechanical');
  const hasBodywork = isFieldVisible(reportFieldsConfig, 'checklist_bodywork');

  let checklistBlockHtml = '';
  if (hasMechanical || hasBodywork) {
    checklistBlockHtml = `
      <div class="pdf-block checklist-block">
        <div class="section-lbl">Resultados del Diagnóstico Técnico Exterior & Mecánico</div>
        <table class="checklist-table" style="width: 100%; border-collapse: collapse; table-layout: fixed;">
          <tr>
    `;

    if (hasMechanical) {
      checklistBlockHtml += `
        <td style="width: ${hasBodywork ? '32%' : '100%'}; vertical-align: top; padding-right: ${hasBodywork ? '1.5%' : '0'};">
          <div class="checklist-col-title">I. Diagnóstico Mecánico</div>
          <div style="min-height: 105px;">
            ${mechItems.length === 0 ? `
              <div class="chek-ok">✓ Transmisión, frenos, luces y motor sin incidencias declaradas.</div>
            ` : mechItems.map(item => `
              <div class="checklist-item"><span style="color: #E30613; font-weight: bold; margin-right: 4px;">✕</span> ${item}</div>
            `).join('')}
          </div>
        </td>
      `;
    }

    if (hasBodywork) {
      checklistBlockHtml += `
        <td style="width: ${hasMechanical ? '32%' : '50%'}; vertical-align: top; padding-right: ${hasMechanical ? '1.5%' : '0'}; padding-left: ${hasMechanical ? '1.5%' : '0'};">
          <div class="checklist-col-title">II. Estado Carrocería</div>
          <div style="min-height: 105px;">
            ${bodyItems.length === 0 ? `
              <div class="chek-ok">✓ Pintura y chapa exterior en excelente estado, sin daños estructurales.</div>
            ` : bodyItems.map(item => `
              <div class="checklist-item"><span style="color: #eab308; font-weight: bold; margin-right: 4px;">▲</span> ${item}</div>
            `).join('')}
          </div>
        </td>
        
        <td style="width: ${hasMechanical ? '36%' : '50%'}; vertical-align: top; padding-left: 1.5%;">
          <div class="checklist-col-title">III. Daños Extras y Neumáticos</div>
          <div style="min-height: 105px;">
            ${damagesHtml}
            ${tiresHtml}
          </div>
        </td>
      `;
    }

    checklistBlockHtml += `
          </tr>
        </table>
      </div>
    `;
  }

  const hasReconditioning = isFieldVisible(reportFieldsConfig, 'reconditioning');
  const hasOtherExpenses = isFieldVisible(reportFieldsConfig, 'other_expenses');
  const hasFinalOffer = isFieldVisible(reportFieldsConfig, 'final_offer');

  let valuationBannerHtml = '';
  if ((hasReconditioning || hasOtherExpenses || hasFinalOffer) && appraisal.car_type !== 'RENTING' && appraisal.car_type !== 'ALD') {
    valuationBannerHtml = `
      <div class="pdf-block pricing-block">
        <div class="pricing-banner">
          <table style="width: 100%; border-collapse: collapse; table-layout: fixed;">
            <tr>
    `;

    const visibleCount = [hasReconditioning, hasOtherExpenses, hasFinalOffer].filter(Boolean).length;
    const colWidth = visibleCount > 0 ? 100 / visibleCount : 100;

    if (hasReconditioning) {
      valuationBannerHtml += `
            <td style="width: ${colWidth}%; vertical-align: middle;">
              <div class="price-lbl">Presupuesto Reparación</div>
              <div class="price-val">${formatoMiles((appraisal.valuation_data?.reconditioning || 0))} €</div>
              <span style="font-size: 8px; color: #475569; display: block; margin-top: 1px;">Gastos estimados de pintura y mecánico</span>
            </td>
      `;
    }

    if (hasOtherExpenses) {
      valuationBannerHtml += `
            <td style="width: ${colWidth}%; vertical-align: middle; padding-left: 10px;">
              <div class="price-lbl">Impuestos / Operatividad</div>
              <div class="price-val">${formatoMiles((appraisal.valuation_data?.otherExpenses || 0))} €</div>
              <span style="font-size: 8px; color: #475569; display: block; margin-top: 1px;">Gestión administrativa de expedientes</span>
            </td>
      `;
    }

    if (hasFinalOffer) {
      valuationBannerHtml += `
            <td style="width: ${colWidth}%; text-align: right; vertical-align: middle;">
              <div class="price-lbl" style="color: #E30613; font-weight: 900; margin-bottom: 5px; letter-spacing: 0.6px;">OFERTA DE COMPRA FINAL (NETO)</div>
              <div class="price-badge">${formatoMiles((appraisal.valuation_data?.finalOffer || 0))} €</div>
            </td>
      `;
    }

    valuationBannerHtml += `
          </tr>
        </table>
    `;

    const { displayedAiOffer, displayedReasoning, displayedObservations } = getCustomerPrintAiValuation(
      appraisal.valuation_data?.finalOffer,
      appraisal.market_recommendation,
      appraisal.valuation_data?.observations
    );

    if (isFieldVisible(reportFieldsConfig, 'observations') && displayedObservations) {
      valuationBannerHtml += `
        <div style="margin-top: 12px; font-size: 9.5px; color: #475569; border-top: 1px dashed #fca5a5; padding-top: 8px; font-style: italic;">
          <strong>Nota de la oferta:</strong> ${displayedObservations}
        </div>
      `;
    }

    if (displayedAiOffer !== null || displayedReasoning) {
      valuationBannerHtml += `
        <div style="margin-top: 10px; padding: 8px 10px; background-color: #f0f3ff; border: 1px solid #c7d2fe; border-radius: 6px; font-size: 9.5px; color: #1e1b4b;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; border-bottom: 1px solid #e0e7ff; padding-bottom: 3px;">
            <strong style="color: #312e81; display: block; margin-bottom: 0px;">Explicación / Justificación del Precio Recomendado (IA):</strong>
            ${displayedAiOffer !== null ? `
              <span style="background-color: #e0e7ff; color: #312e81; padding: 2px 7px; border-radius: 4px; font-weight: 900; font-size: 9px; border: 1px solid #c7d2fe;">
                Valoración IA: ${formatSpanishNumber(displayedAiOffer)} €
              </span>
            ` : ''}
          </div>
          ${displayedReasoning ? `
            <div style="white-space: pre-line; color: #3730a3; font-style: italic; font-size: 9px;">${displayedReasoning}</div>
          ` : ''}
        </div>
      `;
    }

    valuationBannerHtml += `
        </div>
      </div>
    `;
  }

  // Return the entire standalone HTML document as a flat UTF-8 string to guarantee total rendering reliability
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Tasación Oficial - Toyota</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700;900&display=swap');
    body {
      background-color: #ffffff;
      color: #1e293b;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .page-container {
      width: 794px; /* Standard A4 width at 96 DPI */
      min-height: auto;
      padding: 20px 24px;
      margin: 0 auto;
      box-sizing: border-box;
      position: relative;
      background-color: #ffffff;
    }
    .line-divider {
      height: 4px;
      background-color: #E30613;
      margin-bottom: 8px;
      width: 100%;
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .brand-logo {
      font-size: 10px;
      font-weight: 900;
      color: #E30613;
      letter-spacing: 2px;
      margin-bottom: 2px;
      text-transform: uppercase;
    }
    .document-title {
      font-size: 18px;
      font-weight: 900;
      color: #0f172a;
      margin: 0;
      letter-spacing: -0.5px;
      text-transform: uppercase;
    }
    .document-subtitle {
      font-size: 8px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .folder-badge {
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 5px 8px;
      text-align: right;
      max-width: 100%;
      box-sizing: border-box;
    }
    .folder-lbl {
      font-size: 7px;
      font-weight: 900;
      color: #475569;
      letter-spacing: 0.8px;
      text-transform: uppercase;
    }
    .folder-id {
      font-size: 11px;
      font-weight: 950;
      color: #0f172a;
      display: block;
      margin: 1px 0;
      word-break: break-all;
      overflow-wrap: break-word;
      line-height: 1.2;
    }
    .folder-date {
      font-size: 8.5px;
      font-weight: 700;
      color: #E30613;
    }
    .meta-table {
      width: 100%;
      margin-bottom: 8px;
      border-collapse: collapse;
      table-layout: fixed;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .meta-card {
      background-color: #f8fafc;
      border: 1px solid #f1f5f9;
      border-radius: 8px;
      padding: 6px 8px;
      box-sizing: border-box;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .card-title {
      font-size: 9px;
      font-weight: 900;
      color: #E30613;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 3px;
      margin-top: 0;
      margin-bottom: 4px;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    .cell-lbl {
      font-size: 7.5px;
      font-weight: 800;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-bottom: 0px;
      line-height: 1.35;
    }
    .cell-val {
      font-size: 9px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 2px;
      line-height: 1.35;
      word-break: break-word;
      overflow-wrap: break-word;
    }
    .badge-row-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .badge-cell {
      background-color: #f8fafc;
      border: 1px solid #f1f5f9;
      border-radius: 6px;
      padding: 4px 6px;
      text-align: center;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .badge-cell-lbl {
      font-size: 7px;
      font-weight: 850;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      display: block;
      margin-bottom: 1px;
    }
    .badge-cell-val {
      font-size: 8.5px;
      font-weight: 800;
      color: #0f172a;
    }
    .section-lbl {
      font-size: 9.5px;
      font-weight: 950;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #E30613;
      border-bottom: 1.5px solid #E30613;
      padding-bottom: 2px;
      margin-top: 8px;
      margin-bottom: 5px;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    .checklist-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .checklist-col-title {
      font-size: 8px;
      font-weight: 900;
      color: #010618;
      border-bottom: 1.5px solid #64748b;
      padding-bottom: 2px;
      margin-bottom: 4px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }
    .checklist-item {
      font-size: 8.5px;
      font-weight: 700;
      color: #334155;
      text-transform: uppercase;
      padding: 2px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .chek-ok {
      font-size: 8.5px;
      color: #94a3b8;
      font-style: italic;
      padding: 4px 0;
      line-height: 1.3;
    }
    .obs-box {
      background-color: #fbfbfb;
      border-left: 3.5px solid #E30613;
      padding: 6px 10px;
      border-radius: 4px;
      margin-bottom: 8px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .obs-title {
      font-size: 7px;
      font-weight: 900;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      display: block;
      margin-bottom: 1px;
    }
    .obs-desc {
      margin: 0;
      font-size: 8.5px;
      font-style: italic;
      color: #334155;
      line-height: 1.3;
    }
    .pricing-banner {
      background-color: #fef2f2;
      border: 1.5px dashed #fca5a5;
      border-radius: 8px;
      padding: 8px 12px;
      margin-bottom: 8px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .price-lbl {
      font-size: 7px;
      font-weight: 850;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .price-val {
      font-size: 13px;
      font-weight: 900;
      color: #334155;
      margin-top: 1px;
    }
    .price-badge {
      background-color: #E30613;
      color: #ffffff;
      border-radius: 6px;
      padding: 6px 14px;
      font-size: 16px;
      font-weight: 900;
      display: inline-block;
      letter-spacing: -0.5px;
      box-shadow: 0 2px 4px rgba(227, 6, 19, 0.15);
    }
    .signatures-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 8px;
      margin-bottom: 4px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .signature-box {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 6px 8px;
      background-color: #fafafa;
      text-align: center;
      box-sizing: border-box;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .sig-lbl {
      font-size: 7.5px;
      font-weight: 900;
      color: #64748b;
      text-transform: uppercase;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 3px;
      margin-bottom: 4px;
      letter-spacing: 0.5px;
      display: block;
    }
    .sig-img-container {
      height: 40px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 4px;
    }
    .sig-img {
      max-height: 100%;
      max-width: 100%;
      object-fit: contain;
    }
    .sig-placeholder {
      font-size: 8.5px;
      color: #94a3b8;
      font-style: italic;
    }
    .sig-name {
      font-size: 9px;
      font-weight: 800;
      color: #1e293b;
    }
    .footer-legal {
      font-size: 6.5px;
      color: #94a3b8;
      text-align: center;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      line-height: 1.3;
      margin-top: 6px;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .page-break {
      page-break-before: always !important;
      break-before: page !important;
      height: 0;
      margin: 0;
      padding: 0;
    }
    
    /* Strict page break rules for all tables, rows, cards and containers */
    table, tr, td, .photo-row-card, .meta-card, .signature-box, .pricing-banner, .obs-box, .badge-cell, .pdf-block, .dotacion-block, .pricing-block, .signatures-block, .checklist-block {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      break-inside: avoid-page !important;
    }

    /* Page 2 specific classes */
    .photo-row-card {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 16px;
      background-color: #ffffff;
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .photo-badge {
      font-size: 7.5px;
      font-weight: 900;
      background-color: #10b981;
      color: #ffffff;
      padding: 3px 8px;
      border-radius: 9999px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .photo-grid-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 10px 0;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }
    .photo-box-container {
      width: 100%;
      height: 180px;
      border-radius: 10px;
      overflow: hidden;
      background-color: #f1f5f9;
      border: 1px solid #e2e8f0;
    }
    .photo-box-container.emerald-style {
      border: 2px solid #34d399;
      box-shadow: 0 4px 12px rgba(52, 211, 153, 0.2);
    }
    .photo-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .photo-col-lbl {
      font-size: 8.5px;
      font-weight: 800;
      color: #64748b;
      text-transform: uppercase;
      display: block;
      margin-bottom: 6px;
      letter-spacing: 0.5px;
    }
    .empty-photo {
      height: 180px;
      background-color: #f8fafc;
      border: 1px dashed #cbd5e1;
      border-radius: 10px;
      text-align: center;
      padding: 16px;
      display: table;
      width: 100%;
      box-sizing: border-box;
    }
    .empty-photo-cell {
      display: table-cell;
      vertical-align: middle;
    }
    .empty-photo-title {
      display: block;
      font-size: 9px;
      font-weight: 850;
      color: #64748b;
      text-transform: uppercase;
      margin-bottom: 4px;
      letter-spacing: 0.5px;
    }
    .empty-photo-desc {
      font-size: 8.5px;
      color: #94a3b8;
      margin: 0;
      line-height: 1.35;
    }

    @media print {
      body {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .page-container {
        padding: 16px 20px !important;
        box-shadow: none !important;
        width: 100% !important;
      }
    }
  </style>
</head>
<body>
  
  <!-- ======================== FIRST PAGE ======================== -->
  <div class="page-container" id="pdf-root">
    <div class="line-divider"></div>
    
    <table class="header-table">
      <tr>
        <td style="vertical-align: top; width: 62%;">
          <div class="brand-logo">Toyota</div>
          <h1 class="document-title">Informe Técnico de Tasación</h1>
          <div class="document-subtitle">Grupo Bafer — Servicio Oficial Post-Venta & Tasaciones</div>
        </td>
        <td style="vertical-align: top; width: 38%; text-align: right;">
          <div class="folder-badge">
            <span class="folder-lbl">Expediente Oficial</span>
            <span class="folder-id">#${folderId}</span>
            <span class="folder-date">${folderDate}</span>
          </div>
        </td>
      </tr>
    </table>
    
    <!-- METADATA INFORMATION TABLE -->
    <table class="meta-table">
      <tr>
        <!-- Client meta column -->
        ${showClientCard ? `
        <td style="width: ${showVehicleCard ? '49%' : '100%'}; vertical-align: top; padding-right: ${showVehicleCard ? '1.5%' : '0'};">
          <div class="meta-card">
            <h3 class="card-title">Datos del Titular / Cliente</h3>
            <table style="width: 100%; border-collapse: collapse;">
              ${isFieldVisible(reportFieldsConfig, 'client_name') ? `
              <tr>
                <td colspan="2" style="vertical-align: top;">
                  <div class="cell-lbl">Nombre del Cliente</div>
                  <div class="cell-val">${clientNameVal}</div>
                </td>
              </tr>
              ` : ''}
              
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'client_phone') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'client_dni') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Teléfono de Contacto</div>
                  <div class="cell-val">${clientPhoneVal}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'client_dni') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'client_phone') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'client_phone') ? '8px' : '0'};">
                  <div class="cell-lbl">DNI / CIF</div>
                  <div class="cell-val">${appraisal.client_dni || 'No proporcionado'}</div>
                </td>
                ` : ''}
              </tr>
              
              ${isFieldVisible(reportFieldsConfig, 'client_email') ? `
              <tr>
                <td colspan="2" style="vertical-align: top;">
                  <div class="cell-lbl">Correo Electrónico</div>
                  <div class="cell-val" style="text-transform: none; word-break: break-all;">${clientEmailVal}</div>
                </td>
              </tr>
              ` : ''}
              
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'interested_in') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'delegacion') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Interesado en</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.interested_in || 'No especificado'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'delegacion') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'interested_in') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'interested_in') ? '8px' : '0'};">
                  <div class="cell-lbl">Delegación</div>
                  <div class="cell-val" style="text-transform: capitalize; font-size: 10px;">${appraisal.delegacion || 'No especificada'}</div>
                </td>
                ` : ''}
              </tr>
            </table>
          </div>
        </td>
        ` : ''}
        
        <!-- Spacer metadata -->
        ${(showClientCard && showVehicleCard) ? `<td style="width: 2%;"></td>` : ''}
        
        <!-- Vehicle Meta Column -->
        ${showVehicleCard ? `
        <td style="width: ${showClientCard ? '49%' : '100%'}; vertical-align: top; padding-left: ${showClientCard ? '1.5%' : '0'};">
          <div class="meta-card">
            <h3 class="card-title">Datos de Ficha de Vehículo</h3>
            
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'brand_model') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'plate') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Marca / Modelo</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.brand_model}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'plate') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'brand_model') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'brand_model') ? '8px' : '0'};">
                  <div class="cell-lbl">Matrícula</div>
                  <div class="cell-val" style="text-transform: uppercase; font-size: 10px;">${appraisal.plate}</div>
                </td>
                ` : ''}
              </tr>
              ${isFieldVisible(reportFieldsConfig, 'brand') || isFieldVisible(reportFieldsConfig, 'model') ? `
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'brand') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'model') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Marca</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.car_features?.brand || appraisal.brand_model?.split(/\s+/)[0] || 'N/D'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'model') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'brand') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'brand') ? '8px' : '0'};">
                  <div class="cell-lbl">Modelo</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.car_features?.model || appraisal.brand_model?.split(/\s+/).slice(1).join(' ') || 'N/D'}</div>
                </td>
                ` : ''}
              </tr>
              ` : ''}
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'km') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'fuel') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Kilometraje</div>
                  <div class="cell-val" style="font-size: 10px;">${formatoMiles(Number(appraisal.km))} KM</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'fuel') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'km') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'km') ? '8px' : '0'};">
                  <div class="cell-lbl">Combustible</div>
                  <div class="cell-val" style="text-transform: capitalize; font-size: 10px;">${appraisal.fuel}</div>
                </td>
                ` : ''}
              </tr>
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'vin') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'trim_level') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Nº Bastidor VIN</div>
                  <div class="cell-val" style="font-family: monospace; font-size: 9px; text-transform: uppercase;">${appraisal.vin || 'N/D'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'trim_level') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'vin') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'vin') ? '8px' : '0'};">
                  <div class="cell-lbl">Acabado / Versión</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.trim_level || getDerivedVersion(appraisal) || 'N/A'}</div>
                </td>
                ` : ''}
              </tr>
              ${isFieldVisible(reportFieldsConfig, 'jato_id') ? `
              <tr>
                <td colspan="2" style="vertical-align: top;">
                  <div class="cell-lbl">Código JATO</div>
                  <div class="cell-val" style="font-family: monospace; font-size: 10px;">${appraisal.jato_id || appraisal.jato_data?.vehicle_id || 'N/A'}</div>
                </td>
              </tr>
              ` : ''}
              ${appraisal.jato_data ? `
              <tr>
                <td colspan="2" style="vertical-align: top;">
                  <div class="cell-lbl">Ficha Oficial JATO</div>
                  <div class="cell-val" style="font-size: 9px;">${[
                    appraisal.jato_data.retail_price ? `PVP Nuevo: ${Math.round(Number(appraisal.jato_data.retail_price)).toLocaleString('es-ES')} €` : null,
                    appraisal.jato_data.consumption_combi ? `Consumo: ${appraisal.jato_data.consumption_combi} l/100km` : null,
                    appraisal.jato_data.emissions ? `CO₂: ${appraisal.jato_data.emissions} g/km` : null,
                    appraisal.jato_data.volume ? `Maletero: ${appraisal.jato_data.volume} L` : null,
                    appraisal.jato_data.comb_km ? `Autonomía EV: ${appraisal.jato_data.comb_km} km` : null,
                  ].filter(Boolean).join(' · ') || 'Identificado'}</div>
                </td>
              </tr>
              ` : ''}
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'vehicle_condition') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'has_iva') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Estado del Vehículo</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.vehicle_condition === 'Vehiculo Nuevo' ? 'Vehículo Nuevo' : 'Vehículo Ocasión'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'has_iva') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'vehicle_condition') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'vehicle_condition') ? '8px' : '0'};">
                  <div class="cell-lbl">Sujeto a IVA</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.has_iva ? 'SÍ (Régimen G.)' : 'NO (Particular)'}</div>
                </td>
                ` : ''}
              </tr>
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'color') || isFieldVisible(reportFieldsConfig, 'interior') ? `
                <td style="vertical-align: top;">
                  <div class="cell-lbl">Color / Tapicería</div>
                  <div class="cell-val" style="font-size: 10px;">
                    ${isFieldVisible(reportFieldsConfig, 'color') ? (appraisal.color || 'N/D') : ''}
                    ${isFieldVisible(reportFieldsConfig, 'color') && isFieldVisible(reportFieldsConfig, 'interior') ? ' / ' : ''}
                    ${isFieldVisible(reportFieldsConfig, 'interior') ? (appraisal.interior || 'N/D') : ''}
                  </div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'transmission') || isFieldVisible(reportFieldsConfig, 'gears') ? `
                <td style="vertical-align: top; padding-left: 8px;">
                  <div class="cell-lbl">Cambio / Marchas</div>
                  <div class="cell-val" style="text-transform: capitalize; font-size: 10px;">
                    ${isFieldVisible(reportFieldsConfig, 'transmission') ? (appraisal.transmission || 'N/D') : ''}${isFieldVisible(reportFieldsConfig, 'gears') ? gearsVal : ''}
                  </div>
                </td>
                ` : ''}
              </tr>
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'cv') || isFieldVisible(reportFieldsConfig, 'engine_cc') || isFieldVisible(reportFieldsConfig, 'motor') ? `
                <td style="vertical-align: top;">
                  <div class="cell-lbl">${isFieldVisible(reportFieldsConfig, 'motor') ? 'Potencia / Cilindrada / Motor' : 'Potencia / Cilindrada'}</div>
                  <div class="cell-val" style="font-size: 10px;">
                    ${isFieldVisible(reportFieldsConfig, 'cv') ? `${appraisal.cv || 'N/D'} CV` : ''}
                    ${isFieldVisible(reportFieldsConfig, 'cv') && isFieldVisible(reportFieldsConfig, 'engine_cc') ? ' / ' : ''}
                    ${isFieldVisible(reportFieldsConfig, 'engine_cc') ? `${appraisal.engine_cc || 'N/D'} cc` : ''}
                    ${isFieldVisible(reportFieldsConfig, 'motor') ? `${(isFieldVisible(reportFieldsConfig, 'cv') || isFieldVisible(reportFieldsConfig, 'engine_cc')) ? ' / ' : ''}${appraisal.motor || 'N/D'}` : ''}
                  </div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'doors') || isFieldVisible(reportFieldsConfig, 'seats') ? `
                <td style="vertical-align: top; padding-left: 8px;">
                  <div class="cell-lbl">Puertas / Plazas</div>
                  <div class="cell-val" style="font-size: 10px;">
                    ${isFieldVisible(reportFieldsConfig, 'doors') ? doorsStr : ''}
                    ${isFieldVisible(reportFieldsConfig, 'doors') && isFieldVisible(reportFieldsConfig, 'seats') ? ' / ' : ''}
                    ${isFieldVisible(reportFieldsConfig, 'seats') ? seatsStr : ''}
                  </div>
                </td>
                ` : ''}
              </tr>
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'source') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'itv_date') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Procedencia</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.source || 'N/D'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'itv_date') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'source') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'source') ? '8px' : '0'};">
                  <div class="cell-lbl">Vcto. ITV</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.itv_date ? new Date(appraisal.itv_date).toLocaleDateString('es-ES') : 'N/D'}</div>
                </td>
                ` : ''}
              </tr>
              ${isFieldVisible(reportFieldsConfig, 'region') || isFieldVisible(reportFieldsConfig, 'store') ? `
              <tr>
                ${isFieldVisible(reportFieldsConfig, 'region') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'store') ? '50%' : '100%'}; vertical-align: top;">
                  <div class="cell-lbl">Región</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.car_features?.region || appraisal.location?.split(' - ').pop() || 'N/D'}</div>
                </td>
                ` : ''}
                ${isFieldVisible(reportFieldsConfig, 'store') ? `
                <td style="width: ${isFieldVisible(reportFieldsConfig, 'region') ? '50%' : '100%'}; vertical-align: top; padding-left: ${isFieldVisible(reportFieldsConfig, 'region') ? '8px' : '0'};">
                  <div class="cell-lbl">Concesionario</div>
                  <div class="cell-val" style="font-size: 10px;">${appraisal.car_features?.store || appraisal.location || 'N/D'}</div>
                </td>
                ` : ''}
              </tr>
              ` : ''}
            </table>
          </div>
        </td>
        ` : ''}
      </tr>
    </table>
    
    <!-- SUB-TECHNICAL GENERAL SPECIFIC BAR -->
    ${badgesHtml}

    <!-- TECHNICAL CHECKLIST IN-DEPTH -->
    ${checklistBlockHtml}

    <!-- Observations section if active -->
    ${cleanObsText}

    <!-- Dotación y Documentación -->
    ${dotacionHtml}

    <!-- ECONOMICAL BANNER VALUATION -->
    ${valuationBannerHtml}

    <!-- SIGNATURES AND SEALS SECTION -->
    <div class="pdf-block signatures-block">
      <table class="signatures-table">
        <tr>
          <!-- Client signature -->
          <td style="width: 48%; vertical-align: top; padding-right: 1.5%;">
            <div class="signature-box">
              <span class="sig-lbl">Firma de Conformidad del Cliente</span>
              <div class="sig-img-container">
                ${clientSigHtml}
              </div>
              <div class="sig-name">${appraisal.client_name}</div>
            </div>
          </td>
          
          <!-- Spacer signature -->
          <td style="width: 4%;"></td>
          
          <!-- Dealer signature -->
          <td style="width: 48%; vertical-align: top; padding-left: 1.5%;">
            <div class="signature-box">
              <span class="sig-lbl">Toyota Concesionario Sello Sometido</span>
              <div class="sig-img-container">
                ${appraiserSigHtml}
              </div>
              <div class="sig-name">${appraiserNameVal}</div>
            </div>
          </td>
        </tr>
      </table>
    </div>

    <div class="footer-legal">
      Este informe constituye una propuesta de valoración oficial no vinculante emitida por Toyota Grupo Bafer, sujeta exclusivamente a la confirmación de taller físico de los estándares de mecánicas declarados en el expediente técnico.
    </div>
  </div>

  <!-- ======================== SECOND PAGE: PHOTO REPORT ======================== -->
  <div class="page-break"></div>
  <div class="page-container">
    <div class="line-divider"></div>

    <table class="header-table" style="margin-bottom: 12px;">
      <tr>
        <td style="vertical-align: middle; width: 65%;">
          <div class="brand-logo">Dossier Digital</div>
          <h1 class="document-title">Reportaje Fotográfico</h1>
          <div class="document-subtitle" style="font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase;">Garantía de Estado & Maquetación Comercial Inteligente</div>
        </td>
        <td style="vertical-align: middle; width: 35%; text-align: right;">
          <div style="font-size: 9px; font-weight: 900; color: #94a3b8; letter-spacing: 1px; text-transform: uppercase;">Anexo Fotográfico</div>
        </td>
      </tr>
    </table>

    <!-- Photo Repeater loop -->
    <div style="width: 100%;">
      ${photoGalleryHtml}
    </div>
  </div>

</body>
</html>
  `;
}
