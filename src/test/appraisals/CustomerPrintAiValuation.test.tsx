import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrintAppraisal, { 
  getCustomerPrintAiValuation, 
  generateAppraisalHtml 
} from '../../components/PrintAppraisal';
import { Appraisal } from '../../types';

describe('Customer Print AI Valuation Adjustment (Option B)', () => {
  describe('1. Logic unit test (getCustomerPrintAiValuation)', () => {
    it('adjusts AI offer to (dealership offer - 500 €) when raw AI is strictly greater than dealership offer', () => {
      const finalOffer = 14000;
      const marketRecommendation = {
        recommendedOffer: 15000,
        reasoning: 'Recomendamos una oferta de 15.000 € (o 15000 €) en base al mercado.'
      };
      const observations = 'Nota previa con oferta de 15.000 € sugerida.';

      const result = getCustomerPrintAiValuation(finalOffer, marketRecommendation, observations);

      expect(result.isAdjusted).toBe(true);
      expect(result.displayedAiOffer).toBe(13500); // 14.000 - 500
      expect(result.displayedReasoning).toBe('Recomendamos una oferta de 13.500 € (o 13500 €) en base al mercado.');
      expect(result.displayedObservations).toBe('Nota previa con oferta de 13.500 € sugerida.');
    });

    it('keeps raw AI offer when raw AI is lower than dealership offer', () => {
      const finalOffer = 14000;
      const marketRecommendation = {
        recommendedOffer: 12000,
        reasoning: 'El mercado indica 12.000 €.'
      };

      const result = getCustomerPrintAiValuation(finalOffer, marketRecommendation);

      expect(result.isAdjusted).toBe(false);
      expect(result.displayedAiOffer).toBe(12000);
      expect(result.displayedReasoning).toBe('El mercado indica 12.000 €.');
    });

    it('keeps raw AI offer when raw AI is equal to dealership offer', () => {
      const finalOffer = 14000;
      const marketRecommendation = {
        recommendedOffer: 14000,
        reasoning: 'Oferta recomendada: 14.000 €.'
      };

      const result = getCustomerPrintAiValuation(finalOffer, marketRecommendation);

      expect(result.isAdjusted).toBe(false);
      expect(result.displayedAiOffer).toBe(14000);
    });

    it('never produces negative AI offer if dealership offer is below 500 €', () => {
      const finalOffer = 300;
      const marketRecommendation = {
        recommendedOffer: 1000,
        reasoning: 'Recomendamos 1000 €.'
      };

      const result = getCustomerPrintAiValuation(finalOffer, marketRecommendation);

      expect(result.isAdjusted).toBe(true);
      expect(result.displayedAiOffer).toBe(0);
    });

    it('handles 4-digit prices (e.g. 1.100 € -> 500 €) and preserves years/km while updating margin', () => {
      const finalOffer = 1000;
      const marketRecommendation = {
        recommendedOffer: 1100,
        marketAverage: 1650,
        reasoning: `El Toyota Corolla 1.9D de 1998 con 228.500 km se sitúa en el segmento de vehículos veteranos de más de 25 años sin distintivo medioambiental (sin etiqueta DGT).
Su atractivo en el mercado de ocasión proviene principalmente de su reputación de fiabilidad mecánica y bajo consumo, siendo apreciado como coche de diarioo de primer conductor. El precio de venta al público (PVP) estimado oscila entre los 1.200 € y los 2.200 €, situándose el precio medio de mercado en 1.650 € para unidades en estado aceptable de conservación. Dado que el vehículo inspeccionado no presenta daños de carrocería ni incidencias mecánicas reportadas, se propone una oferta de tasación comercial de 1.100 €. Este valor representa un margen del 33% por debajo delprecio medio de mercado para cubrir la garantía legal mínima de venta, los gastos de gestoría/transferencia y el margen de beneficio operativo del concesionario.`
      };

      const result = getCustomerPrintAiValuation(finalOffer, marketRecommendation);

      expect(result.isAdjusted).toBe(true);
      expect(result.displayedAiOffer).toBe(500); // 1000 - 500
      // 1.100 € must be replaced by 500 €
      expect(result.displayedReasoning).toContain('se propone una oferta de tasación comercial de 500 €.');
      expect(result.displayedReasoning).not.toContain('1.100 €');
      expect(result.displayedReasoning).not.toContain('1100 €');
      // Year 1998, mileage 228.500 km, and market PVP must be untouched
      expect(result.displayedReasoning).toContain('1998');
      expect(result.displayedReasoning).toContain('228.500 km');
      expect(result.displayedReasoning).toContain('1.200 €');
      expect(result.displayedReasoning).toContain('2.200 €');
      expect(result.displayedReasoning).toContain('1.650 €');
      // Margin percentage harmonized from 33% to 70%
      expect(result.displayedReasoning).toContain('margen del 70%');
    });

    it('handles missing AI recommendation gracefully', () => {
      const finalOffer = 10000;
      const result = getCustomerPrintAiValuation(finalOffer, null);

      expect(result.isAdjusted).toBe(false);
      expect(result.displayedAiOffer).toBeNull();
      expect(result.displayedReasoning).toBeNull();
    });
  });

  describe('2. Component PrintAppraisal view rendering', () => {
    it('renders customer sheet with adjusted AI offer (concesionario - 500 €) and harmonized reasoning', () => {
      const mockAppraisal = {
        id: 'appr-ai-adj-1',
        brand_model: 'Toyota Yaris 120H Style',
        plate: '1234ABC',
        vin: 'VIN1234TOYOTA',
        status: 'tasado',
        valuation_data: {
          reconditioning: 200,
          otherExpenses: 150,
          finalOffer: 13000, // Dealership wants to offer 13.000 €
          observations: 'Oferta revisada por jefe de ventas.'
        },
        market_recommendation: {
          recommendedOffer: 14000, // AI suggests 14.000 € (higher than dealership)
          reasoning: 'Basado en portales, la estimación recomienda 14.000 €.'
        }
      } as unknown as Appraisal;

      render(<PrintAppraisal appraisal={mockAppraisal} />);

      // Dealership final offer is 13.000 €
      expect(screen.getByText('13.000 €')).toBeInTheDocument();

      // Customer printed AI offer is adjusted to 12.500 € (13.000 - 500)
      expect(screen.getByText('Valoración IA: 12.500 €')).toBeInTheDocument();

      // Reasoning text mentions 12.500 € instead of 14.000 €
      expect(screen.getByText(/Basado en portales, la estimación recomienda 12.500 €/i)).toBeInTheDocument();
      expect(screen.queryByText(/14.000 €/)).not.toBeInTheDocument();

      // Original appraisal object data is NOT mutated in memory
      expect(mockAppraisal.market_recommendation.recommendedOffer).toBe(14000);
      expect(mockAppraisal.valuation_data?.finalOffer).toBe(13000);
    });
  });

  describe('3. HTML string builder for PDF export (generateAppraisalHtml)', () => {
    it('generates HTML containing the adjusted AI offer badge and harmonized explanation', () => {
      const mockAppraisal = {
        id: 'appr-ai-adj-2',
        brand_model: 'Lexus NX 350h',
        plate: '5678XYZ',
        vin: 'VIN5678LEXUS',
        status: 'tasado',
        valuation_data: {
          reconditioning: 300,
          otherExpenses: 200,
          finalOffer: 32000, // Dealership offer: 32.000 €
          observations: 'Revisión comercial'
        },
        market_recommendation: {
          recommendedOffer: 34000, // Raw AI offer: 34.000 €
          reasoning: 'Estimación calculada en 34.000 €.'
        }
      } as unknown as Appraisal;

      const html = generateAppraisalHtml(mockAppraisal, 'https://test-concesionario.com', true);

      // Verify dealership offer is 32.000 €
      expect(html).toContain('32.000 €');

      // Verify customer AI offer is 31.500 € (32.000 - 500)
      expect(html).toContain('Valoración IA: 31.500 €');

      // Verify reasoning contains 31.500 € and not 34.000 €
      expect(html).toContain('Estimación calculada en 31.500 €.');
      expect(html).not.toContain('34.000 €');
    });

    it('generates HTML properly for 1000 € final offer vs 1100 € AI recommendation (Corolla case)', () => {
      const corollaAppraisal = {
        id: 'appr-corolla-1',
        brand_model: 'Toyota Corolla 1.9D',
        plate: '1234COR',
        valuation_data: {
          reconditioning: 0,
          otherExpenses: 0,
          finalOffer: 1000
        },
        market_recommendation: {
          recommendedOffer: 1100,
          marketAverage: 1650,
          reasoning: 'se propone una oferta de tasación comercial de 1.100 €. Este valor representa un margen del 33% por debajo delprecio medio de mercado en 1.650 €.'
        }
      } as unknown as Appraisal;

      const html = generateAppraisalHtml(corollaAppraisal, 'https://test-concesionario.com', true);

      expect(html).toContain('Valoración IA: 500 €');
      expect(html).toContain('se propone una oferta de tasación comercial de 500 €.');
      expect(html).toContain('margen del 70%');
      expect(html).not.toContain('1.100 €');
    });
  });

  describe('4. Permissions verification', () => {
    it('ensures PrintAppraisal respects visibility configuration for economic and observation blocks', () => {
      const mockAppraisal = {
        id: 'appr-ai-perm-1',
        brand_model: 'Toyota Corolla 140H',
        plate: '9999ZZZ',
        valuation_data: {
          finalOffer: 15000,
          reconditioning: 100,
          otherExpenses: 100
        },
        market_recommendation: {
          recommendedOffer: 16000,
          reasoning: 'Valor de mercado alto.'
        }
      } as unknown as Appraisal;

      // When final_offer is hidden by configuration, economic block is not visible
      const hiddenFields = [
        { key: 'final_offer', label: 'Oferta Final', section: 'pricing' as const, visible: false, filterable: false },
        { key: 'reconditioning', label: 'Reacondicionado', section: 'pricing' as const, visible: false, filterable: false },
        { key: 'other_expenses', label: 'Otros Gastos', section: 'pricing' as const, visible: false, filterable: false }
      ];

      render(<PrintAppraisal appraisal={mockAppraisal} reportFieldsConfig={hiddenFields} />);

      expect(screen.queryByText('OFERTA FINAL DE COMPRA NETO')).not.toBeInTheDocument();
      expect(screen.queryByText('15.000 €')).not.toBeInTheDocument();
    });
  });
});
