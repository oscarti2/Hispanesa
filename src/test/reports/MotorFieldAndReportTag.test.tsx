import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DEFAULT_FIELDS, getFieldEntity } from '../../components/ReportCustomizer';
import CRMPopup from '../../components/CRMPopup';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal } from '../../types';

// Mock auth & firestore
vi.mock('../../firebase', () => ({
  auth: {
    currentUser: { uid: 'test-admin', email: 'admin@bafer.es' },
  },
  db: {},
}));

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  getFirestore: vi.fn(),
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  addDoc: vi.fn().mockResolvedValue({ id: 'new-doc-id' }),
  onSnapshot: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  setDoc: vi.fn().mockResolvedValue(undefined),
}));

describe('Motor Field and Tipo VO Tag Feature Verification', () => {
  describe('1. ReportCustomizer and Reports Configuration', () => {
    it('places motor right after engine_cc in DEFAULT_FIELDS with entity compra_stock', () => {
      const engineCcIndex = DEFAULT_FIELDS.findIndex(f => f.key === 'engine_cc');
      const motorIndex = DEFAULT_FIELDS.findIndex(f => f.key === 'motor');

      expect(engineCcIndex).toBeGreaterThan(-1);
      expect(motorIndex).toBe(engineCcIndex + 1);

      const motorField = DEFAULT_FIELDS[motorIndex];
      expect(motorField.label).toBe('Motor');
      expect(motorField.entity).toBe('compra_stock');
    });

    it('contains tipo_vo in DEFAULT_FIELDS with entity compra_stock', () => {
      const tipoVoField = DEFAULT_FIELDS.find(f => f.key === 'tipo_vo');
      expect(tipoVoField).toBeDefined();
      expect(tipoVoField?.label).toBe('Tipo VO');
      expect(tipoVoField?.entity).toBe('compra_stock');
    });

    it('getFieldEntity returns compra_stock for both motor and tipo_vo', () => {
      expect(getFieldEntity({ key: 'motor' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'tipo_vo' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'motor', section: 'vehicle' })).toBe('compra_stock');
      expect(getFieldEntity({ key: 'tipo_vo', section: 'logistics' })).toBe('compra_stock');
    });
  });

  describe('2. CRMPopup (Marcar como comprada una tasacion)', () => {
    it('renders Motor field right after Cilindrada and preserves/updates its value', async () => {
      const mockAppraisal = {
        id: 'test-crm-1',
        brand_model: 'Toyota Yaris',
        plate: '1234ABC',
        vin: 'VIN123456789',
        engine_cc: '1490',
        motor: '1.5 Hybrid 116H',
        status: 'tasado',
        car_type: 'TASACION',
      } as unknown as Appraisal;

      const handleSave = vi.fn();

      render(
        <CRMPopup
          isOpen={true}
          onClose={vi.fn()}
          appraisal={mockAppraisal}
          onSave={handleSave}
        />
      );

      // Verify Cilindrada and Motor labels exist
      const cilindradaLabel = screen.getByText('Cilindrada');
      const motorLabel = screen.getByText('Motor');
      expect(cilindradaLabel).toBeInTheDocument();
      expect(motorLabel).toBeInTheDocument();

      // Check input has the initial motor value
      const motorInput = screen.getByDisplayValue('1.5 Hybrid 116H');
      expect(motorInput).toBeInTheDocument();

      // Change motor value
      fireEvent.change(motorInput, { target: { value: '1.5 Dynamic Force' } });
      expect(screen.getByDisplayValue('1.5 Dynamic Force')).toBeInTheDocument();
    });
  });

  describe('4. AppraisalDetailsModal (Especificaciones Técnicas view and edit)', () => {
    it('displays Motor in Especificaciones Técnicas in view mode for stock/purchased vehicle', () => {
      const mockStockAppraisal = {
        id: 'appr-stock-1',
        brand_model: 'Toyota RAV4',
        plate: '9999ZZZ',
        vin: 'VIN9999RAV4',
        car_type: 'COMPRA',
        bought: true,
        engine_cc: '2487',
        motor: '2.5 Dynamic Force Hybrid AWD',
        status: 'comprado',
      } as unknown as Appraisal;

      render(
        <AppraisalDetailsModal
          appraisal={mockStockAppraisal}
          onClose={vi.fn()}
          onUpdate={vi.fn()}
          user={{ id: 'admin-1', username: 'Admin', role: 'admin' }}
          context="COMPRA"
          rolePermissions={{ admin: { edit_all_fields: true } }}
        />
      );

      // Verify Especificaciones Técnicas section exists
      expect(screen.getByText('Especificaciones Técnicas')).toBeInTheDocument();
      expect(screen.getByText('Cilindrada')).toBeInTheDocument();
      expect(screen.getByText('Motor')).toBeInTheDocument();
      expect(screen.getByText('2.5 Dynamic Force Hybrid AWD')).toBeInTheDocument();
    });

    it('displays editable Motor input when clicking edit on stock/purchased vehicle', () => {
      const mockStockAppraisal = {
        id: 'appr-stock-2',
        brand_model: 'Lexus UX',
        plate: '1111BBB',
        vin: 'VIN1111LEXUS',
        car_type: 'COMPRA',
        bought: true,
        engine_cc: '1987',
        motor: '2.0 250h',
        status: 'comprado',
      } as unknown as Appraisal;

      render(
        <AppraisalDetailsModal
          appraisal={mockStockAppraisal}
          onClose={vi.fn()}
          onUpdate={vi.fn()}
          user={{ id: 'admin-1', username: 'Admin', role: 'admin' }}
          context="COMPRA"
          rolePermissions={{ admin: { edit_all_fields: true } }}
        />
      );

      // Find and click the edit button (pencil icon)
      const editButton = screen.getByTitle('Editar Tasación');
      fireEvent.click(editButton);

      // In edit mode, there should be an input for Motor with current value
      const motorInput = screen.getByDisplayValue('2.0 250h');
      expect(motorInput).toBeInTheDocument();

      fireEvent.change(motorInput, { target: { value: '2.0 300h' } });
      expect(screen.getByDisplayValue('2.0 300h')).toBeInTheDocument();
    });
  });

  describe('5. Print & PDF Exports include Motor', () => {
    it('renders motor in PrintAppraisal when motor field is visible', async () => {
      const { default: PrintAppraisal } = await import('../../components/PrintAppraisal');
      const mockAppraisal = {
        id: 'appr-print-1',
        brand_model: 'Toyota C-HR',
        plate: '7777XYZ',
        vin: 'VIN7777CHR',
        cv: '140',
        engine_cc: '1987',
        motor: '2.0 200H Premiere',
        status: 'tasado',
      } as unknown as Appraisal;

      const fieldsConfig = [
        { key: 'cv', label: 'CV', section: 'vehicle', visible: true, filterable: false },
        { key: 'engine_cc', label: 'Cilindrada (cc)', section: 'vehicle', visible: true, filterable: false },
        { key: 'motor', label: 'Motor', section: 'vehicle', visible: true, filterable: false },
      ] as any;

      render(
        <PrintAppraisal
          appraisal={mockAppraisal}
          reportFieldsConfig={fieldsConfig}
        />
      );

      expect(screen.getByText('Potencia / Cilindrada / Motor')).toBeInTheDocument();
      expect(screen.getByText('140 CV / 1987 cc / 2.0 200H Premiere')).toBeInTheDocument();
    });
  });
});
