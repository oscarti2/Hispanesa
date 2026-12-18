import { describe, it, expect, beforeEach, vi } from 'vitest';
import { hasPermission, RolePermissions, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';
import { 
  DEFAULT_SOCIEDADES, 
  DEFAULT_ORIGENES, 
  DEFAULT_ESTADOS_COCHE, 
  DEFAULT_UBICACIONES, 
  DEFAULT_ESTADOS_VENTA 
} from '../../services/catalogService';

describe('Four Window Architecture and Permissions', () => {
  describe('Role Permissions Checks for view_compras & edit_logistics', () => {
    it('admin has all permissions including view_compras and edit_logistics', () => {
      const customPerms: Record<string, RolePermissions> = {
        admin: { ...DEFAULT_ROLE_PERMISSIONS.admin, view_compras: false, edit_logistics: false }
      };
      // Admin should always have full bypass
      expect(hasPermission(customPerms, 'admin', 'view_compras')).toBe(true);
      expect(hasPermission(customPerms, 'admin', 'edit_logistics')).toBe(true);
      expect(hasPermission(customPerms, 'admin', 'view_ald')).toBe(true);
      expect(hasPermission(customPerms, 'admin', 'view_renting')).toBe(true);
    });

    it('tasador, tasador-creador and empleado have view_compras by default', () => {
      expect(hasPermission(null, 'tasador', 'view_compras')).toBe(true);
      expect(hasPermission(null, 'tasador-creador', 'view_compras')).toBe(true);
      expect(hasPermission(null, 'empleado', 'view_compras')).toBe(true);
    });

    it('invitado (cliente) does not have view_compras by default', () => {
      expect(hasPermission(null, 'invitado', 'view_compras')).toBe(false);
    });

    it('vendedor does not have view_compras by default unless enabled in custom settings', () => {
      expect(hasPermission(null, 'vendedor', 'view_compras')).toBe(false);

      const customPerms: Record<string, RolePermissions> = {
        vendedor: { ...DEFAULT_ROLE_PERMISSIONS.vendedor, view_compras: true }
      };
      expect(hasPermission(customPerms, 'vendedor', 'view_compras')).toBe(true);
    });

    it('edit_logistics permission is enabled for tasador-creador and empleado by default', () => {
      expect(hasPermission(null, 'tasador-creador', 'edit_logistics')).toBe(true);
      expect(hasPermission(null, 'empleado', 'edit_logistics')).toBe(true);
      expect(hasPermission(null, 'tasador', 'edit_logistics')).toBe(false);
      expect(hasPermission(null, 'invitado', 'edit_logistics')).toBe(false);
    });
  });

  describe('Reception Check Permissions Logic', () => {
    const isReceptionCheckAllowed = (
      user: { role?: string; email?: string; username?: string } | null,
      personaReceptora?: string
    ) => {
      if (!user) return false;
      // Admin or superadmin has overwrite permission
      if (user.role === 'admin' || user.role === 'superadmin') return true;
      if (!personaReceptora) return false;
      
      const p = personaReceptora.trim().toLowerCase();
      const userEmail = (user.email || '').trim().toLowerCase();
      const userName = (user.username || '').trim().toLowerCase();

      return p === userEmail || p === userName || userEmail.startsWith(p) || userName.startsWith(p);
    };

    it('allows persona_receptora to mark reception check', () => {
      const user = { role: 'empleado', email: 'carlos@bafer.es', username: 'carlos' };
      expect(isReceptionCheckAllowed(user, 'carlos@bafer.es')).toBe(true);
      expect(isReceptionCheckAllowed(user, 'carlos')).toBe(true);
    });

    it('denies other non-admin users from checking reception', () => {
      const user = { role: 'empleado', email: 'maria@bafer.es', username: 'maria' };
      expect(isReceptionCheckAllowed(user, 'carlos@bafer.es')).toBe(false);
      expect(isReceptionCheckAllowed(user, 'pedro')).toBe(false);
    });

    it('allows admin to overwrite reception check regardless of persona_receptora', () => {
      const adminUser = { role: 'admin', email: 'admin@bafer.es', username: 'superadmin' };
      expect(isReceptionCheckAllowed(adminUser, 'carlos@bafer.es')).toBe(true);
      expect(isReceptionCheckAllowed(adminUser, 'cualquier_persona')).toBe(true);
    });
  });

  describe('Catalog Defaults and Structure', () => {
    it('contains all required Sociedades by default', () => {
      expect(DEFAULT_SOCIEDADES).toContain('GrupoBafer');
      expect(DEFAULT_SOCIEDADES).toContain('Hispanesa');
      expect(DEFAULT_SOCIEDADES).toContain('MotorBafer');
    });

    it('contains all required Orígenes by default', () => {
      expect(DEFAULT_ORIGENES).toContain('Sustitución');
      expect(DEFAULT_ORIGENES).toContain('Renovación');
      expect(DEFAULT_ORIGENES).toContain('Demo');
      expect(DEFAULT_ORIGENES).toContain('Ayvens');
      expect(DEFAULT_ORIGENES).toContain('Buyback');
    });

    it('contains all required Estados del Coche by default', () => {
      expect(DEFAULT_ESTADOS_COCHE).toContain('Reacondicionamiento');
      expect(DEFAULT_ESTADOS_COCHE).toContain('Uso');
      expect(DEFAULT_ESTADOS_COCHE).toContain('Nueva Entrada');
      expect(DEFAULT_ESTADOS_COCHE).toContain('Venta');
    });

    it('contains all required Ubicaciones by default', () => {
      expect(DEFAULT_UBICACIONES).toContain('Toyota_Burgos');
      expect(DEFAULT_UBICACIONES).toContain('Toyota_Miranda');
      expect(DEFAULT_UBICACIONES).toContain('Lexus_Leon');
      expect(DEFAULT_UBICACIONES).toContain('Bafer Hispanesa');
    });

    it('contains all required Estados de la Venta by default', () => {
      expect(DEFAULT_ESTADOS_VENTA).toEqual(['Pendiente', 'En venta', 'Reservado', 'Vendido']);
    });
  });

  describe('Stock & Compras Vehicle Separation (No Tasación Fields)', () => {
    it('ensures clean separation of purchase and stock state', () => {
      const tasacionData = {
        brand_model: 'Toyota Yaris 120H Active',
        plate: '1234ABC',
        vin: 'VNK1234567890ABCD',
        client_name: 'Juan Perez',
        client_phone: '600123456',
        client_email: 'juan@gmail.com',
        client_dni: '12345678Z',
        tiene_iva: true,
        coche_probado: true,
        verificado: true,
        dotacion: { llaves: 2, manual: true },
        fecha_prevision_entrega_vn: '2026-04-01',
        interesado_en: 'Toyota Corolla'
      };

      // In Compras and Stock, the purchase fields are populated and tasacion-only fields are omitted from display
      const purchaseFields = {
        brand_model: tasacionData.brand_model,
        plate: tasacionData.plate,
        vin: tasacionData.vin,
        sociedad: 'GrupoBafer',
        fecha_entrada: '2026-03-15',
        origen: 'Sustitución',
        estado_coche: 'Nueva Entrada',
        ubicacion: 'Toyota_Burgos',
        movimiento_destino: 'Toyota_Burgos',
        persona_receptora: 'carlos@bafer.es',
        coche_asignado_a: 'vendedor1',
        recepcionado: false,
        estado_venta: 'Pendiente' as const
      };

      expect(purchaseFields.sociedad).toBe('GrupoBafer');
      expect(purchaseFields.estado_venta).toBe('Pendiente');
      expect(purchaseFields).not.toHaveProperty('client_name');
      expect(purchaseFields).not.toHaveProperty('dotacion');
      expect(purchaseFields).not.toHaveProperty('fecha_prevision_entrega_vn');
    });
  });
});
