import { describe, it, expect } from 'vitest';
import { getEstadoVentaDisplay, createUniqueNormalizedOptions, valueMatchesSelected } from '../../utils/vehicleFilters';
import { hasPermission, RolePermissions } from '../../lib/permissions';

describe('Stock View: Estado Venta, Colors, and Visible Normalization', () => {
  describe('getEstadoVentaDisplay Helper', () => {
    it('formats "Reservado" in red', () => {
      const res = getEstadoVentaDisplay('Reservado');
      expect(res.label).toBe('Reservado');
      expect(res.className).toContain('text-red-600');
    });

    it('formats "reservado" case-insensitively in red', () => {
      const res = getEstadoVentaDisplay('reservado');
      expect(res.label).toBe('Reservado');
      expect(res.className).toContain('text-red-600');
    });

    it('formats "En venta" in green', () => {
      const res = getEstadoVentaDisplay('En venta');
      expect(res.label).toBe('En venta');
      expect(res.className).toContain('text-emerald-600');
    });

    it('formats legacy/anomalous "Visible" as "En venta" in green', () => {
      const res = getEstadoVentaDisplay('Visible');
      expect(res.label).toBe('En venta');
      expect(res.className).toContain('text-emerald-600');
    });

    it('formats "visible" lowercase as "En venta" in green', () => {
      const res = getEstadoVentaDisplay('visible');
      expect(res.label).toBe('En venta');
      expect(res.className).toContain('text-emerald-600');
    });

    it('formats "Pendiente" in black', () => {
      const res = getEstadoVentaDisplay('Pendiente');
      expect(res.label).toBe('Pendiente');
      expect(res.className).toContain('text-black');
    });

    it('formats "pendiente" lowercase in black', () => {
      const res = getEstadoVentaDisplay('pendiente');
      expect(res.label).toBe('Pendiente');
      expect(res.className).toContain('text-black');
    });

    it('falls back to "En venta" for bought/comprado vehicles without explicit estado_venta', () => {
      const res = getEstadoVentaDisplay(undefined, 'comprado');
      expect(res.label).toBe('En venta');
      expect(res.className).toContain('text-emerald-600');
    });

    it('falls back to "Vendido" for sold vehicles without explicit estado_venta', () => {
      const res = getEstadoVentaDisplay(undefined, 'vendido');
      expect(res.label).toBe('Vendido');
      expect(res.className).toContain('text-indigo-600');
    });

    it('falls back to "Pendiente" when neither estado_venta nor status is set', () => {
      const res = getEstadoVentaDisplay(undefined, undefined);
      expect(res.label).toBe('Pendiente');
      expect(res.className).toContain('text-black');
    });
  });

  describe('Filter Options: Elimination of "Visible" and Normalization', () => {
    it('maps "Visible" to "En venta" and ensures "Visible" never appears as a filter option', () => {
      const mockAppraisals = [
        { id: '1', estado_venta: 'En venta' },
        { id: '2', estado_venta: 'Reservado' },
        { id: '3', estado_venta: 'Pendiente' },
        { id: '4', estado_venta: 'Visible' },
        { id: '5', estado_venta: 'visible' },
      ];

      const rawEstados = mockAppraisals
        .map(a => {
          const val = a.estado_venta?.trim();
          if (!val) return null;
          if (val.toLowerCase() === 'visible') return 'En venta';
          return val;
        })
        .filter(Boolean);

      const options = createUniqueNormalizedOptions(rawEstados);
      const filteredOptions = options.filter(opt => opt.value.toLowerCase() !== 'visible');

      const values = filteredOptions.map(o => o.value);
      expect(values).toContain('En venta');
      expect(values).toContain('Reservado');
      expect(values).toContain('Pendiente');
      expect(values).not.toContain('Visible');
      expect(values).not.toContain('visible');
    });

    it('matches vehicles with legacy "Visible" when user filters by "En venta"', () => {
      const vehicleWithVisible = { estado_venta: 'Visible', status: 'comprado' };
      const vehicleWithEnVenta = { estado_venta: 'En venta', status: 'comprado' };
      const vehicleReservado = { estado_venta: 'Reservado', status: 'comprado' };

      const selectedFilter = ['En venta'];

      const checkMatch = (v: { estado_venta?: string; status?: string }) => {
        const rawEv = v.estado_venta || (v.status === 'vendido' ? 'Vendido' : v.status === 'comprado' ? 'En venta' : 'Pendiente');
        const ev = rawEv?.toLowerCase() === 'visible' ? 'En venta' : rawEv;
        return valueMatchesSelected(ev, selectedFilter);
      };

      expect(checkMatch(vehicleWithVisible)).toBe(true);
      expect(checkMatch(vehicleWithEnVenta)).toBe(true);
      expect(checkMatch(vehicleReservado)).toBe(false);
    });
  });

  describe('Permissions Verification: Stock & Appraisals access across roles', () => {
    it('verifies admin has full permissions to manage, edit, and view stock', () => {
      expect(hasPermission(null, 'admin', 'view_ald')).toBe(true);
      expect(hasPermission(null, 'admin', 'view_compras')).toBe(true);
      expect(hasPermission(null, 'admin', 'view_all_appraisals')).toBe(true);
      expect(hasPermission(null, 'admin', 'edit_all_fields')).toBe(true);
      expect(hasPermission(null, 'admin', 'edit_prices')).toBe(true);
      expect(hasPermission(null, 'admin', 'edit_logistics')).toBe(true);
    });

    it('verifies tasador has appropriate permissions to view stock and edit fields', () => {
      expect(hasPermission(null, 'tasador', 'view_ald')).toBe(true);
      expect(hasPermission(null, 'tasador', 'view_all_appraisals')).toBe(true);
      expect(hasPermission(null, 'tasador', 'edit_all_fields')).toBe(true);
      expect(hasPermission(null, 'tasador', 'edit_logistics')).toBe(false);
    });

    it('verifies vendedor role permissions are intact (can view stock, cannot edit all fields)', () => {
      expect(hasPermission(null, 'vendedor', 'view_ald')).toBe(true);
      expect(hasPermission(null, 'vendedor', 'view_all_appraisals')).toBe(true);
      expect(hasPermission(null, 'vendedor', 'edit_all_fields')).toBe(false);
      expect(hasPermission(null, 'vendedor', 'edit_prices')).toBe(false);
    });

    it('verifies invitado role has restricted permissions (cannot view stock)', () => {
      expect(hasPermission(null, 'invitado', 'view_ald')).toBe(false);
      expect(hasPermission(null, 'invitado', 'view_compras')).toBe(false);
      expect(hasPermission(null, 'invitado', 'view_all_appraisals')).toBe(false);
    });
  });
});
