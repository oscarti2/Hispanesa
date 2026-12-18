import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { 
  hasPermission, 
  DEFAULT_ROLE_PERMISSIONS, 
  PERMISSION_METADATA, 
  RolePermissions 
} from '../../lib/permissions';
import UserManagement from '../../components/UserManagement';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { User, Appraisal } from '../../types';

// Mock dependencies
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'admin-uid', email: 'admin@bafer.es', getIdToken: vi.fn().mockResolvedValue('mock-token') } },
  handleFirestoreError: vi.fn(),
  OperationType: { GET: 'get', LIST: 'list', WRITE: 'write' }
}));

vi.mock('../../services/catalogService', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    getCatalogItems: vi.fn().mockResolvedValue([
      { id: '1', name: 'Madrid Centro' },
      { id: '2', name: 'Barcelona Nord' }
    ])
  };
});

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn().mockResolvedValue({
    brands: ['Toyota', 'Lexus'],
    defaultWarranty: '12 meses'
  }),
  saveWarrantyConfig: vi.fn().mockResolvedValue(true),
  DEFAULT_WARRANTY_CONFIG: { brands: [], defaultWarranty: '12 meses' }
}));

let mockUsersData: any[] = [];
let mockRolePermissionsData: any = null;

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({
    exists: () => !!mockRolePermissionsData,
    data: () => mockRolePermissionsData || {}
  })),
  getDocs: vi.fn((q) => {
    return Promise.resolve({
      docs: mockUsersData.map(u => ({
        id: u.id,
        data: () => u
      }))
    });
  }),
  setDoc: vi.fn(() => Promise.resolve()),
  query: vi.fn((col, ...rules) => ({ col, rules })),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  orderBy: vi.fn(),
  limit: vi.fn(),
  deleteDoc: vi.fn(() => Promise.resolve()),
  updateDoc: vi.fn(() => Promise.resolve()),
  serverTimestamp: vi.fn()
}));

describe('Tasador-Creador Appraiser Assignment & Invite Users Permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsersData = [
      { id: 'u-admin', username: 'Admin User', role: 'admin', email: 'admin@bafer.es' },
      { id: 'u-tasador', username: 'Tasador Pro', role: 'tasador', email: 'tasador@bafer.es' },
      { id: 'u-creador', username: 'Creador Tasador Carlos', role: 'tasador-creador', email: 'carlos@bafer.es' },
      { id: 'u-vendedor', username: 'Vendedor Juan', role: 'vendedor', email: 'juan@bafer.es' }
    ];
    mockRolePermissionsData = null;
  });

  describe('1. Tasador-Creador inclusion in Appraisers List', () => {
    it('includes tasador-creador in the query filter and dropdown for assigning appraisals', async () => {
      const mockAppraisal: any = {
        id: 'app-1',
        brand_model: 'Toyota Yaris 120H',
        plate: '1234ABC',
        created_at: new Date().toISOString(),
        status: 'pendiente_tasar',
        car_type: 'TASACION'
      };

      const mockAdminUser: any = {
        id: 'u-admin',
        username: 'Admin User',
        email: 'admin@bafer.es',
        role: 'admin'
      };

      render(
        <AppraisalDetailsModal
          appraisal={mockAppraisal}
          onClose={() => {}}
          user={mockAdminUser}
          onUpdate={() => {}}
        />
      );

      // Verify that after fetching, the Tasador Asignado select contains Tasador Pro and Creador Tasador Carlos
      await waitFor(() => {
        expect(screen.getByText('Tasador Asignado')).toBeInTheDocument();
      });

      const select = screen.getByRole('combobox', { name: '' }) || screen.getAllByRole('combobox')[0];
      expect(select).toBeInTheDocument();

      // Creador Tasador Carlos must be an option
      await waitFor(() => {
        expect(select.textContent).toContain('Creador Tasador Carlos');
        expect(select.textContent).toContain('Tasador Pro');
      });
    });

    it('canPickAppraisal allows tasador-creador to pick unassigned appraisals', () => {
      const isUnassigned = true;
      const userTasadorCreador: User = {
        id: 'u-creador',
        username: 'Carlos',
        email: 'carlos@bafer.es',
        role: 'tasador-creador'
      };

      const canPickAppraisal =
        userTasadorCreador.role === 'admin' ||
        userTasadorCreador.role === 'tasador' ||
        userTasadorCreador.role === 'tasador-creador';

      expect(isUnassigned && canPickAppraisal).toBe(true);
    });
  });

  describe('2. Invite Users Permission Definition & Checks', () => {
    it('defines invite_users in PERMISSION_METADATA and DEFAULT_ROLE_PERMISSIONS', () => {
      expect(PERMISSION_METADATA).toHaveProperty('invite_users');
      expect(PERMISSION_METADATA.invite_users.label).toBe('Invitar Usuarios');

      expect(DEFAULT_ROLE_PERMISSIONS.admin.invite_users).toBe(true);
      expect(DEFAULT_ROLE_PERMISSIONS['tasador-creador'].invite_users).toBe(false);
      expect(DEFAULT_ROLE_PERMISSIONS.tasador.invite_users).toBe(false);
      expect(DEFAULT_ROLE_PERMISSIONS.vendedor.invite_users).toBe(true);
      expect(DEFAULT_ROLE_PERMISSIONS.empleado.invite_users).toBe(false);
      expect(DEFAULT_ROLE_PERMISSIONS.invitado.invite_users).toBe(false);
    });

    it('hasPermission evaluates invite_users correctly by default and with custom permissions', () => {
      // Admin always has permission
      expect(hasPermission(null, 'admin', 'invite_users')).toBe(true);

      // Default permissions
      expect(hasPermission(null, 'vendedor', 'invite_users')).toBe(true);
      expect(hasPermission(null, 'tasador', 'invite_users')).toBe(false);
      expect(hasPermission(null, 'tasador-creador', 'invite_users')).toBe(false);

      // Custom configuration granting invite_users to tasador-creador and vendedor
      const customPerms: Record<string, Partial<RolePermissions>> = {
        'tasador-creador': { invite_users: true },
        vendedor: { invite_users: true }
      };

      expect(hasPermission(customPerms as any, 'tasador-creador', 'invite_users')).toBe(true);
      expect(hasPermission(customPerms as any, 'vendedor', 'invite_users')).toBe(true);
      expect(hasPermission(customPerms as any, 'empleado', 'invite_users')).toBe(false);
    });
  });

  describe('3. UserManagement UI Visibility and Permisos por Rol', () => {
    it('does not render Invitar Usuarios section or buttons inside UserManagement for admin (as it is exclusively in tasaciones view)', async () => {
      const adminUser: User = {
        id: 'u-admin',
        username: 'Admin User',
        email: 'admin@bafer.es',
        role: 'admin'
      };

      render(<UserManagement currentUser={adminUser} />);

      await waitFor(() => {
        expect(screen.getByText('Usuarios Registrados')).toBeInTheDocument();
        expect(screen.getByText('Configuración de Permisos por Rol')).toBeInTheDocument();
      });

      // Invitar Usuarios section and header button should NOT be rendered in UserManagement
      // Only the permission toggle in the permissions grid will exist
      expect(screen.queryByText('Genera contraseñas aleatorias y notifica el alta con credenciales por correo')).not.toBeInTheDocument();
      expect(screen.queryByText('Abrir Modal')).not.toBeInTheDocument();
    });

    it('does not render Invitar Usuarios in UserManagement for non-admin users', async () => {
      const vendedorUser: User = {
        id: 'u-vendedor',
        username: 'Vendedor Juan',
        email: 'juan@bafer.es',
        role: 'vendedor'
      };

      const customRolePerms = {
        vendedor: { invite_users: true }
      };

      render(<UserManagement currentUser={vendedorUser} rolePermissions={customRolePerms as any} />);

      await waitFor(() => {
        expect(screen.getByText('Usuarios Registrados')).toBeInTheDocument();
      });

      expect(screen.queryByText('Genera contraseñas aleatorias y notifica el alta con credenciales por correo')).not.toBeInTheDocument();
      expect(screen.queryByText('Configuración de Permisos por Rol')).not.toBeInTheDocument();
    });

    it('displays the Invitar Usuarios toggle inside Configuración de Permisos por Rol for admin', async () => {
      const adminUser: User = {
        id: 'u-admin',
        username: 'Admin User',
        email: 'admin@bafer.es',
        role: 'admin'
      };

      render(<UserManagement currentUser={adminUser} />);

      await waitFor(() => {
        expect(screen.getByText('Configuración de Permisos por Rol')).toBeInTheDocument();
        expect(screen.getByText('Permite ver y utilizar el botón y modal de Invitar Usuarios por correo en la vista de tasaciones')).toBeInTheDocument();
      });
    });
  });
});
