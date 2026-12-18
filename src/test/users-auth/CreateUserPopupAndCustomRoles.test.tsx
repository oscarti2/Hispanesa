import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import UserManagement from '../../components/UserManagement';
import {
  DEFAULT_ROLE_PERMISSIONS,
  CUSTOM_ROLES_METADATA_KEY,
  hasPermission,
  getRoleLabel,
  isFirestoreStaffRole,
  slugifyCustomRoleId,
} from '../../lib/permissions';
import { DEFAULT_APPRAISAL_ALERT_RULES } from '../../lib/appraisalAlerts';

vi.mock('../../services/catalogService', () => ({
  getCatalogItems: vi.fn(async () => [{ id: 'del-1', name: 'Madrid Norte' }]),
}));

vi.mock('../../services/warrantyService', () => ({
  getWarrantyConfig: vi.fn(async () => ({ enabled: true, brands: ['Toyota'], default_price: 350 })),
  saveWarrantyConfig: vi.fn(async () => true),
  DEFAULT_WARRANTY_CONFIG: { enabled: true, brands: ['Toyota'], default_price: 350 },
}));

const saveRulesMock = vi.fn(async (rules: any) => rules);
vi.mock('../../services/alertsApi', () => ({
  fetchAppraisalAlertRules: vi.fn(async () => DEFAULT_APPRAISAL_ALERT_RULES),
  saveAppraisalAlertRules: (...args: any[]) => (saveRulesMock as any)(...args),
  testAppraisalAlertRule: vi.fn(async () => ({ recipients: ['tasador@bafer.es'] })),
}));

const setDocMock = vi.fn(async () => {});
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: vi.fn(async () => ({
    docs: [
      {
        id: 'u-admin',
        data: () => ({
          id: 'u-admin',
          username: 'Admin',
          email: 'admin@bafer.es',
          role: 'admin',
          delegacion: 'Madrid Norte',
        }),
      },
    ],
  })),
  getDoc: vi.fn(async () => ({
    exists: () => true,
    data: () => ({ ...DEFAULT_ROLE_PERMISSIONS }),
  })),
  setDoc: (...args: any[]) => (setDocMock as any)(...args),
  doc: vi.fn((_db, col, id) => ({ path: `${col}/${id}` })),
  query: vi.fn(),
  orderBy: vi.fn(),
  deleteDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(async () => {}),
  serverTimestamp: vi.fn(() => 'TS'),
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: {
    currentUser: {
      uid: 'u-admin',
      email: 'admin@bafer.es',
      getIdToken: vi.fn(async () => 'mock-token'),
    },
  },
  handleFirestoreError: vi.fn(),
  OperationType: { LIST: 'list', GET: 'get', WRITE: 'write' },
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => [{ name: 'Secondary' }]),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({})),
  createUserWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'new-uid' } })),
  signInWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'auth-uid' } })),
  signOut: vi.fn(async () => {}),
}));

describe('Popup Alta de Usuarios con ojo de contraseña, pestaña Alertas y Roles Personalizados', () => {
  beforeEach(() => {
    setDocMock.mockClear();
    saveRulesMock.mockClear();
  });

  it('abre el popup de alta de usuario al pulsar "Crear Nuevo Usuario" y permite mostrar/ocultar la contraseña', async () => {
    render(
      <UserManagement
        currentUser={{ id: 'u-admin', username: 'Admin', role: 'admin', email: 'admin@bafer.es' }}
      />
    );

    const openBtn = await screen.findByTestId('open-create-user-modal');

    // El modal no está abierto inicialmente
    expect(screen.queryByRole('dialog', { name: /Crear nuevo usuario/i })).toBeNull();

    fireEvent.click(openBtn);
    expect(await screen.findByRole('dialog', { name: /Crear nuevo usuario/i })).toBeTruthy();

    const passwordInput = screen.getByLabelText(/Contraseña \*/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: /Mostrar contraseña/i }));
    expect(passwordInput.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: /Ocultar contraseña/i }));
    expect(passwordInput.type).toBe('password');
  });

  it('muestra la pestaña Alertas en Plataforma y Reglas con las 2 reglas por defecto y permite abrir el modal de nueva alerta', async () => {
    render(
      <UserManagement
        currentUser={{ id: 'u-admin', username: 'Admin', role: 'admin', email: 'admin@bafer.es' }}
      />
    );

    const alertsTabBtn = await screen.findByRole('button', { name: /Alertas.*Reglas de aviso por km/i });
    fireEvent.click(alertsTabBtn);

    await waitFor(() => {
      expect(screen.getByText(/Vehículo con más de 150\.000 km/i)).toBeTruthy();
      expect(screen.getByText(/Desviación de ±750 € frente a la IA/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('btn-new-alert-rule'));
    expect(screen.getByRole('button', { name: /Crear alerta/i })).toBeTruthy();
  });

  it('permite crear un rol personalizado en Permisos y valida hasPermission, getRoleLabel e isFirestoreStaffRole', async () => {
    const customId = slugifyCustomRoleId('Jefe de Ventas VO');
    expect(customId).toBe('custom_jefe_de_ventas_vo');

    const perms: Record<string, any> = {
      ...DEFAULT_ROLE_PERMISSIONS,
      [CUSTOM_ROLES_METADATA_KEY]: {
        [customId]: {
          id: customId,
          label: 'Jefe de Ventas VO',
          baseRole: 'tasador',
        },
      },
      [customId]: {
        ...DEFAULT_ROLE_PERMISSIONS.tasador,
        view_reports: true,
        delete_appraisal: false,
      },
    };

    expect(getRoleLabel(customId, perms)).toBe('Jefe de Ventas VO');
    expect(hasPermission(perms, customId, 'view_reports')).toBe(true);
    expect(hasPermission(perms, customId, 'delete_appraisal')).toBe(false);
    expect(isFirestoreStaffRole(customId, 'tasador')).toBe(true);
    expect(isFirestoreStaffRole(customId, 'admin')).toBe(false);

    render(
      <UserManagement
        currentUser={{ id: 'u-admin', username: 'Admin', role: 'admin', email: 'admin@bafer.es' }}
      />
    );

    const permsTabBtn = await screen.findByRole('button', { name: /Permisos/i });
    fireEvent.click(permsTabBtn);

    const createRoleBtn = await screen.findByTestId('open-create-role-modal');
    fireEvent.click(createRoleBtn);

    const roleDialog = await screen.findByRole('dialog', { name: /Crear rol personalizado/i });
    const nameInput = within(roleDialog).getByLabelText(/Nombre del rol \*/i);
    fireEvent.change(nameInput, { target: { value: 'Jefe de Ventas VO' } });
    fireEvent.click(within(roleDialog).getByRole('button', { name: /^Crear Rol$/i }));

    await waitFor(() => {
      expect(setDocMock).toHaveBeenCalled();
    });
    const lastCallData = (setDocMock.mock.calls[setDocMock.mock.calls.length - 1] as any)[1];
    expect(lastCallData[CUSTOM_ROLES_METADATA_KEY][customId].label).toBe('Jefe de Ventas VO');
    expect(lastCallData[customId]).toBeDefined();
  });
});
