import { describe, it, expect } from 'vitest';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

const puede = (role: string, permiso: any) => hasPermission(null, role, permiso);

describe('Rol Financiero', () => {
  it('trabaja con pólizas de seguros y de financiación', () => {
    for (const p of ['view_seguros', 'manage_seguros', 'view_financiacion', 'manage_financiacion']) expect(puede('financiero', p)).toBe(true);
  });

  it('consulta coches, precios e informes pero no los edita ni crea', () => {
    for (const p of ['view_compras', 'view_ald', 'view_prices', 'view_all_appraisals', 'view_reports']) expect(puede('financiero', p)).toBe(true);
    for (const p of ['edit_all_fields', 'edit_logistics', 'edit_prices', 'create_appraisals', 'delete_appraisal']) expect(puede('financiero', p)).toBe(false);
  });
});

describe('Rol Mantenimiento', () => {
  it('corrige datos y fotos de los coches', () => {
    for (const p of ['view_compras', 'view_ald', 'view_renting', 'edit_all_fields', 'edit_logistics', 'maquetar_with_ia', 'view_all_appraisals']) {
      expect(puede('mantenimiento', p)).toBe(true);
    }
  });

  it('no crea ni borra coches, no ve precios ni pólizas', () => {
    for (const p of ['create_appraisals', 'delete_appraisal', 'view_prices', 'edit_prices', 'view_seguros', 'view_financiacion', 'view_reports']) {
      expect(puede('mantenimiento', p)).toBe(false);
    }
  });

  it('los dos roles tienen definidos todos los permisos', () => {
    const claves = Object.keys(DEFAULT_ROLE_PERMISSIONS.admin).sort();
    expect(Object.keys(DEFAULT_ROLE_PERMISSIONS.financiero).sort()).toEqual(claves);
    expect(Object.keys(DEFAULT_ROLE_PERMISSIONS.mantenimiento).sort()).toEqual(claves);
  });
});
