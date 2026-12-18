import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import InviteUsersModal from '../../components/InviteUsersModal';
import UserManagement from '../../components/UserManagement';
import { User } from '../../types';

// Mock catalog service
vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async (type: string) => {
    if (type === 'delegaciones') {
      return [
        { id: 'del-1', name: 'Madrid Norte' },
        { id: 'del-2', name: 'Barcelona Centro' }
      ];
    }
    return [];
  })
}));

// Mock warranty service
vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn(async () => ({
    enabled: true,
    brands: ['Toyota', 'Lexus'],
    default_price: 350
  })),
  saveWarrantyConfig: vi.fn(async () => true),
  DEFAULT_WARRANTY_CONFIG: {
    enabled: true,
    brands: ['Toyota', 'Lexus'],
    default_price: 350
  }
}));

// Mock firebase
const mockUsersList: User[] = [
  {
    id: 'user-internal-1',
    username: 'carlos_admin',
    email: 'carlos@bafer.es',
    role: 'admin',
    delegacion: 'Madrid Norte',
    receive_reminders: true,
    is_invited: false
  },
  {
    id: 'user-internal-2',
    username: 'laura_tasadora',
    email: 'laura@bafer.es',
    role: 'tasador',
    delegacion: 'Barcelona Centro',
    receive_reminders: false,
    is_invited: false
  },
  {
    id: 'user-guest-active',
    username: 'cliente_activo',
    email: 'cliente.activo@gmail.com',
    role: 'invitado',
    delegacion: 'Madrid Norte',
    is_invited: true,
    expires_in_days: 1,
    expires_at: new Date(Date.now() + 86400000).toISOString() // Tomorrow
  },
  {
    id: 'user-guest-expired',
    username: 'cliente_expirado',
    email: 'cliente.expirado@gmail.com',
    role: 'invitado',
    delegacion: 'Madrid Norte',
    is_invited: true,
    expires_in_days: 7,
    expires_at: new Date(Date.now() - 86400000).toISOString() // Yesterday
  }
];

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: {
    currentUser: {
      uid: 'user-internal-1',
      email: 'carlos@bafer.es',
      getIdToken: vi.fn(async () => 'mock-token')
    }
  },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', WRITE: 'write' }
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(async () => ({
    docs: mockUsersList.map(u => ({
      id: u.id,
      data: () => u
    }))
  })),
  getDoc: vi.fn(async () => ({
    exists: () => true,
    data: () => ({})
  })),
  setDoc: vi.fn(async () => {}),
  doc: vi.fn((_, col, id) => ({ path: `${col}/${id}` })),
  query: vi.fn(),
  orderBy: vi.fn(),
  deleteDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(async () => {}),
  serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP')
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => [{ name: 'Secondary' }])
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({})),
  createUserWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'new-uid' } })),
  signInWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'auth-uid' } })),
  signOut: vi.fn(async () => {})
}));

describe('User Invitation Expiration & Two-Table Separation', () => {
  let fetchMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/users/invite') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            total: 1,
            successful: 1,
            results: [{ email: 'cliente@externo.es', success: true }]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({})
      };
    });
    global.fetch = fetchMock;
  });

  describe('InviteUsersModal: Expiration Controls', () => {
    it('defaults to 1 day expiration and provides preset duration buttons', () => {
      render(<InviteUsersModal isOpen={true} onClose={() => {}} />);

      // Expiration heading and default
      expect(screen.getByText(/Vigencia de la cuenta \(expiración\)/i)).toBeInTheDocument();
      expect(screen.getByText('1 día (defecto)')).toBeInTheDocument();

      // Quick presets
      expect(screen.getByRole('button', { name: '1 día (defecto)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '3 días' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '7 días' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '15 días' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '30 días' })).toBeInTheDocument();

      // Numeric input
      const daysInput = screen.getByLabelText(/Días de expiración/i) as HTMLInputElement;
      expect(daysInput.value).toBe('1');
    });

    it('updates duration when clicking presets or changing numeric input', () => {
      render(<InviteUsersModal isOpen={true} onClose={() => {}} />);

      const preset7 = screen.getByRole('button', { name: '7 días' });
      fireEvent.click(preset7);

      const daysInput = screen.getByLabelText(/Días de expiración/i) as HTMLInputElement;
      expect(daysInput.value).toBe('7');

      // Manual input change
      fireEvent.change(daysInput, { target: { value: '14' } });
      expect(daysInput.value).toBe('14');
    });

    it('sends expiresInDays in POST /api/users/invite payload', async () => {
      render(<InviteUsersModal isOpen={true} onClose={() => {}} />);

      const emailTextarea = screen.getByPlaceholderText(/usuario1@ejemplo.com/i);
      fireEvent.change(emailTextarea, { target: { value: 'cliente@externo.es' } });

      const preset3 = screen.getByRole('button', { name: '3 días' });
      fireEvent.click(preset3);

      const submitBtn = screen.getByRole('button', { name: /enviar invitaciones/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith('/api/users/invite', expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            emails: 'cliente@externo.es',
            delegacion: '',
            expiresInDays: 3,
            appUrl: window.location.origin
          })
        }));
      });
    });
  });

  describe('UserManagement: Two Separate Tables (Registrados vs Invitados)', () => {
    it('renders two distinct table sections: Usuarios Registrados and Usuarios Invitados stacked', async () => {
      render(<UserManagement currentUser={{ id: 'user-internal-1', username: 'carlos_admin', role: 'admin' }} />);

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Usuarios Registrados' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Usuarios Invitados' })).toBeInTheDocument();
      });

      // Both table sections must contain the exact 7 required columns
      const tables = screen.getAllByRole('table');
      expect(tables.length).toBe(2);

      const requiredColumns = ['Usuario', 'Contacto', 'Rol', 'Delegación', 'Recordatorios', 'ID', 'Acciones'];
      for (const table of tables) {
        for (const col of requiredColumns) {
          expect(table).toHaveTextContent(col);
        }
      }
    });

    it('displays internal accounts under Usuarios Registrados and invited clients under Usuarios Invitados', async () => {
      render(<UserManagement currentUser={{ id: 'user-internal-1', username: 'carlos_admin', role: 'admin' }} />);

      await waitFor(() => {
        expect(screen.getByText('carlos_admin')).toBeInTheDocument();
      });

      // Registered table contents
      const registeredHeading = screen.getByRole('heading', { name: 'Usuarios Registrados' });
      const registeredSection = registeredHeading.closest('section')!;
      expect(registeredSection).toHaveTextContent('carlos_admin');
      expect(registeredSection).toHaveTextContent('laura_tasadora');
      expect(registeredSection).not.toHaveTextContent('cliente_activo');
      expect(registeredSection).not.toHaveTextContent('cliente_expirado');

      // Invited table contents
      const invitedHeading = screen.getByRole('heading', { name: 'Usuarios Invitados' });
      const invitedSection = invitedHeading.closest('section')!;
      expect(invitedSection).toHaveTextContent('cliente_activo');
      expect(invitedSection).toHaveTextContent('cliente_expirado');
      expect(invitedSection).not.toHaveTextContent('carlos_admin');
      expect(invitedSection).not.toHaveTextContent('laura_tasadora');

      // Invited table shows expiration status indicators
      expect(invitedSection).toHaveTextContent(/Expira:/);
      expect(invitedSection).toHaveTextContent(/Expirado/);
    });
  });
});
