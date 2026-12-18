import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import React from 'react';
import App from '../../App';
import { onAuthStateChanged } from 'firebase/auth';
import CRMPopup from '../../components/CRMPopup';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import DamagePhotosModule from '../../components/DamagePhotosModule';
import PhotoModule from '../../components/PhotoModule';
import { Appraisal } from '../../types';

vi.mock('../../services/geminiService', () => {
  return {
    analyzeImageForDamages: vi.fn().mockResolvedValue({
      damages: [],
      mechanical: [],
      bodywork: [],
      observations: ""
    }),
    extractDocumentData: vi.fn().mockResolvedValue({
      plate: '5678XYZ',
      vin: 'VIN1234567890ABC',
      regDate: '2020-05-12',
      brand: 'Toyota Yaris',
      clientName: 'María García López'
    }),
    extractMileage: vi.fn().mockResolvedValue({ km: 125430 }),
    validateVehiclePhoto: vi.fn().mockResolvedValue({ isValid: true }),
    compareVehiclePhotos: vi.fn().mockResolvedValue({ summary: 'Mismo coche' }),
    classifyPhotos: vi.fn().mockResolvedValue({}),
    maquetarPhotoConIA: vi.fn(),
    getMarketValuation: vi.fn(),
    uploadPhotoToGCS: vi.fn().mockResolvedValue({ success: true, url: 'https://storage.googleapis.com/test/photo.jpg' }),
    deletePhotoFromGCS: vi.fn().mockResolvedValue({ success: true })
  };
});

vi.mock('../../lib/imageUtils', () => {
  return {
    compressImage: vi.fn((base64Str) => Promise.resolve(base64Str)),
    estimateDocumentSizeInBytes: vi.fn(() => 100)
  };
});

const mockAppraisal: Appraisal = {
  id: 'test-appraisal-123',
  client_name: 'Juan Pérez',
  client_phone: '123456789',
  client_email: 'juan@perez.com',
  client_dni: '12345678A',
  vn_delivery_date: '2026-07-15',
  plate: '1234ABC',
  brand_model: 'Toyota Rav4 Hybrid',
  km: 45000,
  fuel: 'Híbrido',
  reg_date: '2022-03-15',
  vin: 'WBA1234567890',
  trim_level: 'Style',
  has_iva: true,
  tested: true,
  tested_by: 'Carlos Probador',
  bought: false,
  checklist: {
    mechanical: { engine_oil: true, brakes: true },
    bodywork: { scratches: false },
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 }
  },
  photos: [],
  valuation_data: { reconditioning: 500, otherExpenses: 200, finalOffer: 18500, observations: 'Muy buen estado' },
  signatures: { client: 'signed_url_1', appraiser: 'signed_url_2' },
  car_type: 'TASACION'
};

const mockUser = {
  id: 'test-user-id',
  username: 'testadmin',
  role: 'admin' as const
};

describe('Features Tests', () => {
  beforeEach(() => {
    // Mock onAuthStateChanged to instantly log in the user for App renders
    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback: any) => {
      callback({
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        displayName: 'Berni Admin',
      });
      return vi.fn();
    });
  });

  describe('Sales Argument Template & DNI Field in CRMPopup', () => {
    it('initializes with Toyota template when brand is Toyota, has client DNI input, and changes template on selection', async () => {
      render(
        <CRMPopup 
          isOpen={true} 
          onClose={() => {}} 
          appraisal={mockAppraisal} 
        />
      );

      // Verify DNI / NIE is loaded in the input field
      const dniInput = screen.getByPlaceholderText(/DNI del cliente.../i) as HTMLInputElement;
      expect(dniInput).toBeInTheDocument();
      expect(dniInput.value).toBe('12345678A');

      // Verify correct default sales argument template is loaded for Toyota
      const selectTemplate = screen.getByTestId('brand-arg-select') as HTMLSelectElement;
      expect(selectTemplate.value).toBe('Toyota');

      const textArgumento = screen.getByPlaceholderText(/Sugerencia de argumento de venta/i) as HTMLTextAreaElement;
      expect(textArgumento.value).toContain('Toyota Ocasión');

      // Change template selection to Lexus and verify text changes
      fireEvent.change(selectTemplate, { target: { value: 'Lexus' } });
      expect(selectTemplate.value).toBe('Lexus');
      expect(textArgumento.value).toContain('LEXUS SELECT');
    });
  });

  describe('Tested By Field Visibility & Auto-population Fix', () => {
    it('shows tested_by input field, automatically populates with active user name when checked, and is read-only', async () => {
      render(
        <AppraisalDetailsModal 
          onClose={() => {}} 
          appraisal={mockAppraisal} 
          user={mockUser}
          onUpdate={() => {}}
        />
      );

      // Click "Editar" button to enter edit mode
      const editButton = screen.getByRole('button', { name: /Editar/i });
      fireEvent.click(editButton);

      // Verify that "Probado por" input is rendered because "Probado" is true
      const testedByInput = screen.getByPlaceholderText(/Nombre del probador.../i) as HTMLInputElement;
      expect(testedByInput).toBeInTheDocument();
      expect(testedByInput.value).toBe('Carlos Probador');
      expect(testedByInput.readOnly).toBe(true);

      // Toggle "Probado" off
      const probadoCheckboxLabel = screen.getByText('Probado');
      fireEvent.click(probadoCheckboxLabel);

      // It should now not show the tested_by input field
      expect(screen.queryByPlaceholderText(/Nombre del probador.../i)).not.toBeInTheDocument();

      // Toggle "Probado" back on
      fireEvent.click(probadoCheckboxLabel);

      // It should render the tested_by input populated with the active user's username 'testadmin'
      const populatedInput = screen.getByPlaceholderText(/Nombre del probador.../i) as HTMLInputElement;
      expect(populatedInput).toBeInTheDocument();
      expect(populatedInput.value).toBe('testadmin');
      expect(populatedInput.readOnly).toBe(true);
    });
  });

  describe('Modifiable Photographic Registry & Damage Photos Tab', () => {
    it('shows the "Fotos de Daños" tab and switches views correctly', async () => {
      render(
        <AppraisalDetailsModal 
          onClose={() => {}} 
          appraisal={mockAppraisal} 
          user={mockUser}
          onUpdate={() => {}}
        />
      );

      // Verify that the "Fotos de Daños" tab button is rendered
      const damagesTabButton = screen.getByRole('button', { name: /Fotos de Daños/i });
      expect(damagesTabButton).toBeInTheDocument();

      // Click "Fotos de Daños" tab button
      fireEvent.click(damagesTabButton);

      // Verify that the empty state or damage photos text is rendered
      const helpText = screen.getByText(/Ninguna foto de daños guardada/i);
      expect(helpText).toBeInTheDocument();
      
      const uploadTitle = screen.getByText(/Subir fotos de daños/i);
      expect(uploadTitle).toBeInTheDocument();
    });
  });

  describe('Confirm Close on Unsaved Changes', () => {
    it('asks for confirmation when clicking close while editing', async () => {
      const mockOnClose = vi.fn();
      render(
        <AppraisalDetailsModal 
          onClose={mockOnClose} 
          appraisal={mockAppraisal} 
          user={mockUser}
          onUpdate={() => {}}
        />
      );

      // 1. When not editing, clicking close should trigger onClose immediately
      const closeButton = screen.getByRole('button', { name: /Cerrar/i });
      fireEvent.click(closeButton);
      expect(mockOnClose).toHaveBeenCalledTimes(1);

      // Reset mock to test the editing flow
      mockOnClose.mockClear();

      // Click Edit
      const editButton = screen.getByRole('button', { name: /Editar/i });
      fireEvent.click(editButton);

      // Now we are editing. Click Close
      fireEvent.click(closeButton);

      // onClose should NOT have been called yet
      expect(mockOnClose).not.toHaveBeenCalled();

      // The "Cambios sin guardar" dialog should be visible
      expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument();
      expect(screen.getByText('Tienes cambios sin guardar en esta tasación. ¿Deseas guardarlos antes de salir?')).toBeInTheDocument();

      // Click "Seguir Editando" should dismiss the confirmation and not close
      const keepEditingButton = screen.getByRole('button', { name: /Seguir Editando/i });
      fireEvent.click(keepEditingButton);
      expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument();
      expect(mockOnClose).not.toHaveBeenCalled();

      // Click Close again
      fireEvent.click(closeButton);
      
      // Click "Descartar cambios y Salir" should trigger onClose
      const discardButton = screen.getByRole('button', { name: /Descartar cambios y Salir/i });
      fireEvent.click(discardButton);
      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('Tipo de Vehículo & Step 0 Embedding Features', () => {
    it('renames Estado del Vehículo to Tipo de Vehículo and embeds PhotoModule in step 0', async () => {
      render(<App />);

      await waitFor(() => {
        expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
      });

      const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
      fireEvent.click(newAppraisalBtn);

      // Verify "Tipo de Vehículo" heading is present instead of "Estado del Vehículo"
      expect(screen.getByText('Tipo de Vehículo')).toBeInTheDocument();
      expect(screen.queryByText('Estado del Vehículo')).not.toBeInTheDocument();

      // Verify that "Fotos Estandarizadas" (from embedded PhotoModule) is rendered in Step 0
      expect(screen.getByText(/Fotos Estandarizadas/i)).toBeInTheDocument();

      // Verify that old DocumentModule heading is NOT present
      expect(screen.queryByText('Documentación (Extracción IA)')).not.toBeInTheDocument();
    });
  });

  describe('Document Extraction Feature with clientName', () => {
    it('calls extractDocumentData and populates all fields including clientName when Ficha Técnica is uploaded', async () => {
      render(<App />);

      await waitFor(() => {
        expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
      });

      const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
      fireEvent.click(newAppraisalBtn);

      // Verify fields are initially empty
      const nameInput = screen.getByPlaceholderText('Nombre y Apellidos') as HTMLInputElement;
      expect(nameInput.value).toBe('');
      const plateInput = screen.getByPlaceholderText('Matrícula') as HTMLInputElement;
      expect(plateInput.value).toBe('');

      // Find "Ficha Técnica" slot element and click to show options
      const slotElement = screen.getAllByText('Ficha Técnica')[0];
      fireEvent.click(slotElement);

      // Click on "GALERÍA" button
      const galeriaButton = screen.getByText('GALERÍA');
      fireEvent.click(galeriaButton);

      // Find file input and trigger change
      const file = new File(['dummy content'], 'ficha_tecnica.jpg', { type: 'image/jpeg' });
      const fileInput = document.querySelector('input[accept="image/*"]:not([capture])') as HTMLInputElement;
      
      fireEvent.change(fileInput, {
        target: { files: [file] }
      });

      // Wait for extracted fields to populate
      await waitFor(() => {
        expect(nameInput.value).toBe('María García López');
        expect(plateInput.value).toBe('5678XYZ');
      });
    });
  });

  describe('Automatic Mileage Extraction from Cuenta Kilómetros Photo', () => {
    it('calls extractMileage and populates km field when Cuenta Kilómetros is uploaded', async () => {
      render(<App />);

      await waitFor(() => {
        expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
      });

      const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
      fireEvent.click(newAppraisalBtn);

      // Locate km input field (it is the "Kilómetros *" field)
      const kmInput = screen.getByPlaceholderText('Kilómetros') as HTMLInputElement;
      expect(kmInput.value).toBe('');

      // Find "Cuenta Kilómetros" slot element and click to show options
      const slotElement = screen.getAllByText('Cuenta Kilómetros')[0];
      fireEvent.click(slotElement);

      // Click on "GALERÍA" button
      const galeriaButton = screen.getByText('GALERÍA');
      fireEvent.click(galeriaButton);

      // Find file input and trigger change
      const file = new File(['dummy content'], 'cuenta_kms.jpg', { type: 'image/jpeg' });
      const fileInput = document.querySelector('input[accept="image/*"]:not([capture])') as HTMLInputElement;
      
      fireEvent.change(fileInput, {
        target: { files: [file] }
      });

      // Wait for extracted mileage to populate the input
      await waitFor(() => {
        expect(kmInput.value).toBe('125430');
      });
    });
  });

  describe('Tire Percentage Labels & Behavior', () => {
    it('displays "Estado de Neumáticos (% de vida útil)", "100% (Nuevo)", and "0% (Para tirar)" when displaying the checklist/tires', async () => {
      render(
        <AppraisalDetailsModal 
          onClose={vi.fn()} 
          appraisal={mockAppraisal} 
          user={mockUser as any} 
          onUpdate={vi.fn()} 
          rolePermissions={null}
          usersMap={{}}
        />
      );

      // Verify read-only view tire percentage label
      expect(screen.getByText('Estado de Neumáticos (% de vida útil)')).toBeInTheDocument();

      // Click Edit
      const editButton = screen.getByRole('button', { name: /Editar/i });
      fireEvent.click(editButton);

      // Verify edit mode labels
      expect(screen.getByText('Estado de Neumáticos (% de vida útil)')).toBeInTheDocument();
      expect(screen.getAllByText('100% (Nuevo)')[0]).toBeInTheDocument();
      expect(screen.getAllByText('0% (Para tirar)')[0]).toBeInTheDocument();
    });
  });

  describe('Damage Photos Upload & Registration integration', () => {
    it('renders DamagePhotosModule container correctly with title and description', () => {
      const mockPhotos: any[] = [];
      const mockChecklist: any = { bodywork_damages: [], observations: "" };
      const onPhotosChanged = vi.fn();

      render(
        <DamagePhotosModule 
          damagePhotos={mockPhotos}
          checklist={mockChecklist}
          onPhotosChanged={onPhotosChanged}
        />
      );

      expect(screen.getByText('Fotos de Daños del Vehículo')).toBeInTheDocument();
      expect(screen.getByText(/Sube las fotos de daños que desees/)).toBeInTheDocument();
      expect(screen.getByText('Ninguna foto de daños guardada')).toBeInTheDocument();
    });

    it('triggers upload of damage photos and calls onPhotosChanged with analyzed results', async () => {
      const mockPhotos: any[] = [];
      const mockChecklist: any = { bodywork_damages: [], observations: "" };
      const onPhotosChanged = vi.fn();

      const { analyzeImageForDamages } = await import('../../services/geminiService');
      vi.mocked(analyzeImageForDamages).mockResolvedValueOnce({
        damages: ['front', 'hood'],
        mechanical: [],
        bodywork: [],
        observations: 'Golpe fuerte en capo frontal'
      });

      render(
        <DamagePhotosModule 
          damagePhotos={mockPhotos}
          checklist={mockChecklist}
          onPhotosChanged={onPhotosChanged}
        />
      );

      const file = new File(['damage image content'], 'capo_danio.jpg', { type: 'image/jpeg' });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

      fireEvent.change(fileInput, {
        target: { files: [file] }
      });

      await waitFor(() => {
        expect(onPhotosChanged).toHaveBeenCalled();
      });

      const callArgs = onPhotosChanged.mock.calls[0];
      const updatedPhotos = callArgs[0];
      const updatedChecklist = callArgs[1];

      expect(updatedPhotos).toHaveLength(1);
      expect(updatedPhotos[0].damagesDetected).toContain('front');
      expect(updatedPhotos[0].damagesDetected).toContain('hood');
      expect(updatedChecklist.bodywork_damages).toContain('front');
      expect(updatedChecklist.bodywork_damages).toContain('hood');
      expect(updatedChecklist.observations).toContain('Golpe fuerte en capo frontal');
    });
  });

  describe('PhotoModule Mandatory and Optional Rings (Halos)', () => {
  const originalError = console.error;
  beforeAll(() => { console.error = vi.fn(); });
  afterAll(() => { console.error = originalError; });

    it('applies a red halo (red ring) for mandatory photos and a gray halo for optional ones', () => {
      const mockPhotos = [
        { id: 1, label: 'Frontal', url: null, isValid: false },
        { id: 2, label: 'Foto Toshiko', url: null, isValid: false },
        { id: 3, label: 'Techo', url: null, isValid: false }
      ];
      const mockSetPhotos = vi.fn();

      // Render PhotoModule with standard seller & non-Toyota car (so Toshiko and Techo are optional, Frontal is mandatory)
      const { container } = render(
        <PhotoModule 
          photos={mockPhotos} 
          setPhotos={mockSetPhotos} 
          userRole="vendedor" 
          brandModel="Renault Megane" 
          retomaRequired={['Frontal']}
        />
      );

      // Frontal (ID 1) - mandatory -> should have 'ring-emerald-500/40'
      // Foto Toshiko (ID 2) - optional -> should have 'ring-gray-300/40'
      // Techo (ID 3) - optional -> should have 'ring-gray-300/40'
      
      const photoBoxes = container.querySelectorAll('.aspect-video');
      expect(photoBoxes).toHaveLength(3);

      expect(photoBoxes[0].className).toContain('ring-red-500/40');
      expect(photoBoxes[1].className).toContain('ring-gray-300/40');
      expect(photoBoxes[2].className).toContain('ring-gray-300/40');
    });
  });
});
