import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserManagement from '../../components/UserManagement';

// Mock dependencies
vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual as any,
    doc: vi.fn(),
    getDoc: vi.fn().mockResolvedValue({
      exists: () => true,
      data: () => ({
        email: 'test@walcu.com',
        enabled: true,
        webhookToken: 'test-token',
        fields: ['matricula', 'bastidor']
      })
    }),
    setDoc: vi.fn(),
    collection: vi.fn(),
    getDocs: vi.fn().mockResolvedValue({ docs: [] }),
    query: vi.fn(),
    orderBy: vi.fn(),
  };
});
vi.mock('../../lib/firebase', () => ({
  auth: { currentUser: { uid: 'admin-1', getIdToken: () => Promise.resolve('token') } },
  db: {}
}));

describe('Walcu Integration UI Settings', () => {
  it('renders Walcu integration settings section', async () => {
    render(<UserManagement />);
    
    // Switch to Integraciones tab
    const integracionesTab = screen.getByText('Integraciones');
    fireEvent.click(integracionesTab);
    
    await waitFor(() => {
      expect(screen.getByText('Integración Walcu (JSONLead)')).toBeInTheDocument();
    });
    
    // Check if the email field is populated from mock
    expect(screen.getByDisplayValue('test@walcu.com')).toBeInTheDocument();
    
    // Check if webhook token is shown
    expect(screen.getByDisplayValue('test-token')).toBeInTheDocument();
  });
});
