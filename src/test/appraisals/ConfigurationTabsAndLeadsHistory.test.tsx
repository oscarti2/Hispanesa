import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LeadsHistoryTab from '../../components/LeadsHistoryTab';
import { SentLead } from '../../types';

// Mock Firebase Auth and Firestore
vi.mock('../../lib/firebase', () => ({
  auth: {
    currentUser: {
      email: 'admin@toyota.es',
      displayName: 'Admin User',
      getIdToken: vi.fn().mockResolvedValue('mock-token')
    }
  },
  db: {},
  handleFirestoreError: vi.fn(),
  OperationType: {}
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  doc: vi.fn(),
  query: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn()
}));

describe('LeadsHistoryTab Component', () => {
  const mockLeads: SentLead[] = [
    {
      id: 'lead-1',
      created_at: '2026-09-10T10:00:00Z',
      last_sent_at: '2026-09-10T10:00:00Z',
      status: 'sent',
      source: 'auto',
      recipient_email: 'leads@walcu.com',
      sent_by_user: 'Sistema',
      brand_model: 'Toyota Yaris Hybrid',
      brand: 'Toyota',
      model: 'Yaris',
      plate: '1234ABC',
      vin: 'SB112345678901234',
      client_name: 'Carlos Ruiz',
      client_phone: '611223344',
      client_email: 'carlos@example.com',
      valuation_price: 13500,
      sale_price: 15900,
      jsonlead_payload: { version: '2.0.0', customer: { name: { first: 'Carlos Ruiz' } } },
      resend_count: 0
    },
    {
      id: 'lead-2',
      created_at: '2026-09-11T09:30:00Z',
      last_sent_at: '2026-09-11T09:30:00Z',
      status: 'error',
      source: 'manual',
      recipient_email: 'leads@walcu.com',
      sent_by_user: 'admin@toyota.es',
      brand_model: 'Lexus NX 300h',
      brand: 'Lexus',
      model: 'NX',
      plate: '5678XYZ',
      vin: 'JTH12345678901234',
      client_name: 'Ana López',
      client_phone: '699887766',
      valuation_price: 24000,
      sale_price: 27500,
      error_message: 'SMTP timeout connecting to mail server',
      jsonlead_payload: { version: '2.0.0', customer: { name: { first: 'Ana López' } } },
      resend_count: 1
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockImplementation((url: string, options?: any) => {
      if (url === '/api/walcu/leads-history') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            success: true,
            leads: mockLeads,
            stats: { total: 2, sent: 1, error: 1, manual: 1, auto: 1 }
          })
        });
      }
      if (url.includes('/api/walcu/resend-lead/')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            success: true,
            message: 'Lead reenviado con éxito',
            last_sent_at: '2026-09-11T12:00:00Z'
          })
        });
      }
      if (url === '/api/walcu/send-jsonlead') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            success: true,
            message: 'JSONLead enviado correctamente',
            leadId: 'lead-new'
          })
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
  });

  it('renders summary metrics and leads list correctly', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    await waitFor(() => {
      expect(screen.getByText('Histórico de Leads (Walcu)')).toBeDefined();
      expect(screen.getByText('1234ABC')).toBeDefined();
      expect(screen.getByText('5678XYZ')).toBeDefined();
      expect(screen.getByText('Toyota Yaris Hybrid')).toBeDefined();
      expect(screen.getByText('Lexus NX 300h')).toBeDefined();
    });

    // Check badges
    expect(screen.getByText('Enviado')).toBeDefined();
    expect(screen.getByText('Error')).toBeDefined();
    expect(screen.getByText('Auto')).toBeDefined();
    expect(screen.getByText('Manual')).toBeDefined();
  });

  it('allows filtering by search query', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    await waitFor(() => {
      expect(screen.getByText('1234ABC')).toBeDefined();
    });

    const searchInput = screen.getByPlaceholderText('Buscar por matrícula, bastidor, cliente, vehículo...');
    fireEvent.change(searchInput, { target: { value: 'NX 300h' } });

    expect(screen.queryByText('Toyota Yaris Hybrid')).toBeNull();
    expect(screen.getByText('Lexus NX 300h')).toBeDefined();
  });

  it('allows filtering by status (Sent / Error)', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    await waitFor(() => {
      expect(screen.getByText('1234ABC')).toBeDefined();
    });

    // Click 'Errores' filter
    const errorFilterBtn = screen.getByRole('button', { name: /Errores/i });
    fireEvent.click(errorFilterBtn);

    expect(screen.queryByText('1234ABC')).toBeNull(); // was sent
    expect(screen.getByText('5678XYZ')).toBeDefined(); // is error
  });

  it('toggles the manual lead sending form and validates required fields', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    const toggleBtn = screen.getByRole('button', { name: /Nuevo Envío Manual/i });
    fireEvent.click(toggleBtn);

    expect(screen.getByText('Formulario de Envío Manual de Lead a Walcu')).toBeDefined();

    const submitBtn = screen.getByRole('button', { name: /Enviar Lead a Walcu/i });
    fireEvent.click(submitBtn);

    // Error because plate and brand are empty
    await waitFor(() => {
      expect(screen.getByText(/Debes indicar al menos la matrícula o la marca y modelo/i)).toBeDefined();
    });
  });

  it('submits a manual lead successfully', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    fireEvent.click(screen.getByRole('button', { name: /Nuevo Envío Manual/i }));

    const plateInput = screen.getByPlaceholderText('1234ABC');
    const brandInput = screen.getByPlaceholderText('Toyota, Lexus, Seat...');
    const modelInput = screen.getByPlaceholderText('Yaris, Corolla, RAV4...');
    const clientInput = screen.getByPlaceholderText('Ej. Juan Pérez García');

    fireEvent.change(plateInput, { target: { value: '9999ZZZ' } });
    fireEvent.change(brandInput, { target: { value: 'Toyota' } });
    fireEvent.change(modelInput, { target: { value: 'Corolla' } });
    fireEvent.change(clientInput, { target: { value: 'Pedro Gómez' } });

    const submitBtn = screen.getByRole('button', { name: /Enviar Lead a Walcu/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/walcu/send-jsonlead', expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('9999ZZZ')
      }));
      expect(screen.getByText(/Lead enviado con éxito a leads@walcu.com/i)).toBeDefined();
    });
  });

  it('opens detail modal and copies JSON payload', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    await waitFor(() => {
      expect(screen.getByText('1234ABC')).toBeDefined();
    });

    const viewButtons = screen.getAllByTitle('Ver JSONLead y detalles');
    fireEvent.click(viewButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/Detalle del Lead:/i)).toBeDefined();
      expect(screen.getByText('Payload JSONLead 2.0')).toBeDefined();
    });

    const closeBtn = screen.getByRole('button', { name: /Cerrar/i });
    fireEvent.click(closeBtn);
  });

  it('resends an existing lead', async () => {
    render(<LeadsHistoryTab defaultWalcuEmail="leads@walcu.com" />);

    await waitFor(() => {
      expect(screen.getByText('5678XYZ')).toBeDefined();
    });

    const resendButtons = screen.getAllByTitle('Reenviar lead a Walcu');
    fireEvent.click(resendButtons[1]); // Resend second lead

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/walcu/resend-lead/lead-2', expect.objectContaining({
        method: 'POST'
      }));
      expect(screen.getByText(/Reenviado con éxito/i)).toBeDefined();
    });
  });
});
