import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrintAppraisal, { generateAppraisalHtml, isFieldVisible } from '../../components/PrintAppraisal';
import { Appraisal } from '../../types';

const mockCompleteAppraisal: Appraisal = {
  id: 'kBbaJ1utPYwXtYTuQ3pk',
  client_name: 'LEMOS SERVICIOS INMOBILIARIOS SL',
  client_phone: '612345678',
  client_email: 'contacto@lemos.es',
  client_dni: 'B12345678',
  interested_in: 'Toyota RAV4',
  delegacion: 'Central',
  brand_model: 'Porsche Cayenne S',
  plate: '6695 LLB',
  km: 45000,
  fuel: 'Gasolina',
  reg_date: '2020-03-15',
  vin: 'WP1ZZZ9YZKDA12345',
  trim_level: 'S Tiptronic 440CV',
  vehicle_condition: 'Vehiculo Ocasión',
  has_iva: true,
  color: 'Blanco Carrara',
  interior: 'Cuero Negro',
  transmission: 'Automático',
  gears: '8',
  cv: '440',
  engine_cc: '2894',
  doors: '5',
  seats: '5',
  source: 'Particular',
  itv_date: '2026-03-15',
  tested: true,
  tested_by: 'Andres Tejerina',
  verified: false,
  verified_by: '',
  appraiser_name: 'Andres Tejerina',
  appraiser_user_name: 'Andres Tejerina',
  checklist: {
    mechanical: { engine_oil: false, brakes: false },
    bodywork: {},
    bodywork_damages: ['Rueda/Llanta Trasera Derecha'],
    tires: { frontLeft: 70, frontRight: 70, rearLeft: 60, rearRight: 60 },
    observations: '[Rueda/Llanta Trasera Derecha]: Leves arañazos por roce de bordillo en el borde de la llanta de aleación.'
  },
  dotacion: {
    fichaTecnica: true,
    permisoCirculacion: true,
    impuestoCirculacion: true,
    libroMantenimiento: true,
    manuales: true,
    llavePrincipal: true,
    llaveSecundaria: true,
    llaveAnexa: false,
    chaleco: true,
    triangulos: true,
    baliza: true,
    seguroTodoRiesgo: false,
    seguroTerceros: true,
    itvVigor: true
  },
  valuation_data: {
    reconditioning: 350,
    otherExpenses: 150,
    finalOffer: 48500,
    observations: 'Vehículo en excelente estado mecánico.'
  },
  photos: [
    { id: 1, url: 'https://example.com/porsche1.jpg', label: 'Frontal', isValid: true },
    { id: 2, url: 'https://example.com/porsche2.jpg', label: 'Lateral Derecho', isValid: true }
  ],
  signatures: {
    client: null,
    appraiser: null
  },
  bought: false,
  created_at: '2026-09-23T10:00:00.000Z',
  car_type: 'TASACION'
};

describe('PrintAppraisal & Technical Report Data Rendering', () => {
  describe('React Component Default View (<PrintAppraisal />)', () => {
    it('renders all client and vehicle data by default without hiding fields', () => {
      render(<PrintAppraisal appraisal={mockCompleteAppraisal} />);

      // Title & Expedition
      expect(screen.getByText(/INFORME TÉCNICO DE TASACIÓN/i)).toBeInTheDocument();
      expect(screen.getByText(/#kBbaJ1utPYwXtYTuQ3pk/i)).toBeInTheDocument();

      // Client Data
      expect(screen.getAllByText('LEMOS SERVICIOS INMOBILIARIOS SL').length).toBeGreaterThan(0);
      expect(screen.getByText('612345678')).toBeInTheDocument();
      expect(screen.getByText('B12345678')).toBeInTheDocument();
      expect(screen.getByText('contacto@lemos.es')).toBeInTheDocument();
      expect(screen.getByText('Toyota RAV4')).toBeInTheDocument();

      // Vehicle Data
      expect(screen.getByText('Porsche Cayenne S')).toBeInTheDocument();
      expect(screen.getByText('6695 LLB')).toBeInTheDocument();
      expect(screen.getByText('45.000 KM')).toBeInTheDocument();
      expect(screen.getByText('Gasolina')).toBeInTheDocument();
      expect(screen.getByText('WP1ZZZ9YZKDA12345')).toBeInTheDocument();
      expect(screen.getByText('S Tiptronic 440CV')).toBeInTheDocument();
      expect(screen.getByText('Blanco Carrara / Cuero Negro')).toBeInTheDocument();

      // Badges
      expect(screen.getAllByText('Andres Tejerina').length).toBeGreaterThan(0);
      expect(screen.getByText('NO VERIFICADO')).toBeInTheDocument();

      // Observations
      expect(screen.getByText(/Leves arañazos por roce de bordillo/i)).toBeInTheDocument();
    });
  });

  describe('HTML Generator for PDF Export (generateAppraisalHtml)', () => {
    it('generates complete HTML with all vehicle, client, and valuation sections by default', () => {
      const html = generateAppraisalHtml(mockCompleteAppraisal, 'https://test-origin.com', true);

      // Verify Header & ID
      expect(html).toContain('Informe Técnico de Tasación');
      expect(html).toContain('#kBbaJ1utPYwXtYTuQ3pk');

      // Verify Client Data
      expect(html).toContain('LEMOS SERVICIOS INMOBILIARIOS SL');
      expect(html).toContain('612345678');
      expect(html).toContain('contacto@lemos.es');
      expect(html).toContain('B12345678');
      expect(html).toContain('Toyota RAV4');

      // Verify Vehicle Technical Data
      expect(html).toContain('Porsche Cayenne S');
      expect(html).toContain('6695 LLB');
      expect(html).toContain('45.000 KM');
      expect(html).toContain('Gasolina');
      expect(html).toContain('WP1ZZZ9YZKDA12345');
      expect(html).toContain('S Tiptronic 440CV');
      expect(html).toContain('Blanco Carrara');
      expect(html).toContain('Cuero Negro');
      expect(html).toContain('440 CV');
      expect(html).toContain('2894 cc');

      // Verify Valuation
      expect(html).toContain('350 €');
      expect(html).toContain('48.500 €');
      expect(html).toContain('OFERTA DE COMPRA FINAL (NETO)');

      // Verify Checklist & Dotación
      expect(html).toContain('Resultados del Diagnóstico Técnico');
      expect(html).toContain('Dotación y Documentación del Vehículo');
      expect(html).toContain('Ficha Técnica');
      expect(html).toContain('Permiso Circulación');

      // Verify Photos
      expect(html).toContain('Reportaje Fotográfico');
      expect(html).toContain('TOMA #1: Frontal');
      expect(html).toContain('porsche1.jpg');
    });

    it('works when reportFieldsConfig is explicitly passed as undefined or empty', () => {
      const htmlUndefined = generateAppraisalHtml(mockCompleteAppraisal, 'https://test-origin.com', true, undefined);
      expect(htmlUndefined).toContain('Porsche Cayenne S');
      expect(htmlUndefined).toContain('LEMOS SERVICIOS INMOBILIARIOS SL');

      const htmlEmpty = generateAppraisalHtml(mockCompleteAppraisal, 'https://test-origin.com', true, []);
      expect(htmlEmpty).toContain('Porsche Cayenne S');
      expect(htmlEmpty).toContain('LEMOS SERVICIOS INMOBILIARIOS SL');
    });
  });

  describe('isFieldVisible helper fallback resilience', () => {
    it('returns true for all fields when config is undefined', () => {
      expect(isFieldVisible(undefined, 'client_name')).toBe(true);
      expect(isFieldVisible(undefined, 'brand_model')).toBe(true);
      expect(isFieldVisible(undefined, 'plate')).toBe(true);
      expect(isFieldVisible(undefined, 'km')).toBe(true);
      expect(isFieldVisible(undefined, 'final_offer')).toBe(true);
      expect(isFieldVisible(undefined, 'dotacion')).toBe(true);
      expect(isFieldVisible(undefined, 'checklist_mechanical')).toBe(true);
    });

    it('returns true for all fields when config is empty array', () => {
      expect(isFieldVisible([], 'client_name')).toBe(true);
      expect(isFieldVisible([], 'brand_model')).toBe(true);
      expect(isFieldVisible([], 'plate')).toBe(true);
    });
  });
});
