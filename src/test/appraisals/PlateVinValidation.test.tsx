import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../../App';
import React from 'react';
import { onAuthStateChanged, getAuth } from 'firebase/auth';
import { getDoc } from 'firebase/firestore';

describe('Plate and VIN Mandatory Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Mock onAuthStateChanged to instantly log in the user
    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback: any) => {
      callback({
        uid: 'test-uid',
        email: 'bernisotoraya@gmail.com',
        displayName: 'Berni Admin',
      });
      return vi.fn();
    });
  });

  it('blocks step transition with custom modal when plate and vin are empty', async () => {
    render(<App />);

    // Click on "Nueva Entrada/Tasación" to go to the creation flow
    await waitFor(() => {
      expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
    });

    const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
    fireEvent.click(newAppraisalBtn);

    // Verify we are on step 0 (e.g., "Datos del Cliente" header is shown)
    await waitFor(() => {
      expect(screen.getByText(/Datos del Cliente/i)).toBeInTheDocument();
    });

    // Click "Siguiente"
    const nextBtn = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtn);

    // Verify the visual pop-up modal is displayed with "Campos Obligatorios Faltantes"
    await waitFor(() => {
      expect(screen.getByText('Campos Obligatorios Faltantes')).toBeInTheDocument();
    });

    // Matrícula appears twice: once in the Form Label, and once in the Modal missing list
    expect(screen.getAllByText('Matrícula').length).toBe(2);
    // Bastidor (VIN) appears twice: once in the Form Label, and once in the Modal missing list
    expect(screen.getAllByText('Bastidor (VIN)').length).toBe(2);

    // Click "Entendido"
    const closeBtn = screen.getByRole('button', { name: /Entendido/i });
    fireEvent.click(closeBtn);

    // Verify the modal disappears
    await waitFor(() => {
      expect(screen.queryByText('Campos Obligatorios Faltantes')).not.toBeInTheDocument();
    });

    // Verify only the form input text remains (Matrícula is 1, Bastidor is 1)
    expect(screen.getAllByText('Matrícula').length).toBe(1);
    expect(screen.getAllByText('Bastidor (VIN)').length).toBe(1);

    // Verify we did not proceed (we are still on Step 0 - "Datos del Cliente")
    expect(screen.getByText(/Datos del Cliente/i)).toBeInTheDocument();
  });

  it('blocks step transition with custom modal when only plate is empty', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
    });

    const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
    fireEvent.click(newAppraisalBtn);

    // Enter VIN but leave Plate empty
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Bastidor/i)).toBeInTheDocument();
    });

    const vinInput = screen.getByPlaceholderText(/Bastidor/i) as HTMLInputElement;
    fireEvent.change(vinInput, { target: { value: 'WBA1234567890' } });

    // Click "Siguiente"
    const nextBtn = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtn);

    // Verify the modal shows Matrícula but not Bastidor
    await waitFor(() => {
      expect(screen.getByText('Campos Obligatorios Faltantes')).toBeInTheDocument();
    });

    // Matrícula should be in the modal list (total of 2), but Bastidor should not be in the modal list (only form label remains: total of 1)
    expect(screen.getAllByText('Matrícula').length).toBe(2);
    expect(screen.getAllByText('Bastidor (VIN)').length).toBe(1);

    // Verify we did not proceed
    expect(screen.getByText(/Datos del Cliente/i)).toBeInTheDocument();
  });

  it('blocks step transition with custom modal when only vin is empty', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
    });

    const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
    fireEvent.click(newAppraisalBtn);

    // Enter Plate but leave VIN empty
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/^Matrícula$/i)).toBeInTheDocument();
    });

    const plateInput = screen.getByPlaceholderText(/^Matrícula$/i) as HTMLInputElement;
    fireEvent.change(plateInput, { target: { value: '1234ABC' } });

    // Click "Siguiente"
    const nextBtn = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtn);

    // Verify the modal shows Bastidor but not Matrícula
    await waitFor(() => {
      expect(screen.getByText('Campos Obligatorios Faltantes')).toBeInTheDocument();
    });

    // Bastidor should be in the modal list (now there are 2 text nodes because of the form field label), but Matrícula should not (exactly 1 text node for form label)
    expect(screen.getAllByText('Bastidor (VIN)').length).toBe(2);
    expect(screen.getAllByText('Matrícula').length).toBe(1);

    // Verify we did not proceed
    expect(screen.getByText(/Datos del Cliente/i)).toBeInTheDocument();
  });

  it('proceeds to step 1 when both plate and vin are correctly filled in Compra mode', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
    });

    const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
    fireEvent.click(newAppraisalBtn);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/^Matrícula$/i)).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Bastidor/i)).toBeInTheDocument();
    });

    // Select Compra so photos are optional
    const compraBtn = screen.getByRole('button', { name: /^Compra$/i });
    fireEvent.click(compraBtn);

    const plateInput = screen.getByPlaceholderText(/^Matrícula$/i) as HTMLInputElement;
    const vinInput = screen.getByPlaceholderText(/Bastidor/i) as HTMLInputElement;

    fireEvent.change(plateInput, { target: { value: '1234ABC' } });
    fireEvent.change(vinInput, { target: { value: 'WBA1234567890' } });

    // Click "Siguiente"
    const nextBtn = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtn);

    // Verify modal was not shown
    expect(screen.queryByText('Campos Obligatorios Faltantes')).not.toBeInTheDocument();

    // Verify we moved to Step 1 (e.g., checklist header "Estado Mecánico / Eléctrico" is shown from ChecklistModule)
    await waitFor(() => {
      expect(screen.getByText(/Estado Mecánico \/ Eléctrico/i)).toBeInTheDocument();
    });
  });

  it('blocks advancing in Retoma mode when photos are missing, but allows advancing when switched to Compra mode for non-admin user', async () => {
    vi.mocked(getDoc).mockImplementation(async (ref: any) => ({
      exists: () => true,
      data: () => ({
        role: 'vendedor',
        email: 'vendedor@toyota.com',
        username: 'Vendedor Test'
      })
    } as any));

    vi.mocked(getAuth).mockReturnValue({
      currentUser: {
        uid: 'vendedor-uid',
        email: 'vendedor@toyota.com',
        getIdToken: vi.fn().mockResolvedValue('test-token'),
      },
    } as any);

    vi.mocked(onAuthStateChanged).mockImplementation((auth, callback: any) => {
      callback({
        uid: 'vendedor-uid',
        email: 'vendedor@toyota.com',
        displayName: 'Vendedor Test',
      });
      return vi.fn();
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Vendedor Test')).toBeInTheDocument();
      expect(screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0]).toBeInTheDocument();
    });

    const newAppraisalBtn = screen.getAllByTitle(/Nueva (Tasación|Entrada)/i)[0];
    fireEvent.click(newAppraisalBtn);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/^Matrícula$/i)).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Bastidor/i)).toBeInTheDocument();
    });

    const plateInput = screen.getByPlaceholderText(/^Matrícula$/i) as HTMLInputElement;
    const vinInput = screen.getByPlaceholderText(/Bastidor/i) as HTMLInputElement;

    fireEvent.change(plateInput, { target: { value: '1234ABC' } });
    fireEvent.change(vinInput, { target: { value: 'WBA1234567890' } });

    expect(plateInput.value).toBe('1234ABC');
    expect(vinInput.value).toBe('WBA1234567890');

    // In default Retoma mode, click "Siguiente" without photos -> should block
    const nextBtn = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtn);

    expect(await screen.findByText(/Campos Obligatorios Faltantes/i)).toBeInTheDocument();

    // Close error modal if open
    const modalCloseBtn = screen.getByRole('button', { name: /Entendido/i });
    fireEvent.click(modalCloseBtn);

    // Switch to Compra mode
    const compraBtn = screen.getByRole('button', { name: /^Compra$/i });
    fireEvent.click(compraBtn);

    // Click "Siguiente" again -> should advance to step 1
    const nextBtnAgain = screen.getByTestId('form-next-button');
    fireEvent.click(nextBtnAgain);

    await waitFor(() => {
      expect(screen.getByText(/Estado Mecánico \/ Eléctrico/i)).toBeInTheDocument();
    });
  });
});