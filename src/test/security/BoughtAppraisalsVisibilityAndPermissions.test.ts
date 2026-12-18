import { describe, it, expect } from 'vitest';
import { Appraisal } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS, UserRole } from '../../lib/permissions';

describe('Bought Car in Tasaciones Visibility in Compras and Stock', () => {
  // Filtering logic aligned with App.tsx currentTabAppraisals
  const filterCurrentTab = (appraisals: Partial<Appraisal>[], activeTab: string) => {
    return appraisals.filter(a => {
      const isRenting = a.car_type === 'RENTING' || a.source === 'renting_gmail';
      const isAld = a.car_type === 'ALD';

      if (activeTab === 'renting') {
        return isRenting;
      } else if (activeTab === 'ald') {
        // En stock: Compra (incluidas tasaciones compradas) y ALD, mientras no estén vendidos
        const isStock = a.car_type === 'COMPRA' || a.car_type === 'ALD' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought === true || a.status === 'comprado';
        return isStock && a.status !== 'vendido' && a.estado_venta?.toLowerCase() !== 'vendido' && !isRenting;
      } else if (activeTab === 'compras') {
        // Compras: Compras directas O tasaciones que han sido compradas
        const isDirectCompra = a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA';
        const isBoughtCar = a.bought === true || a.status === 'comprado' || a.status === 'vendido';
        return (isDirectCompra || isBoughtCar) && !isAld && !isRenting;
      } else if (activeTab === 'appraisals') {
        // Tasaciones: Tasaciones pendientes, tasadas o compradas (se mantienen visibles en Tasaciones y además aparecen en Compras y Stock)
        if (isRenting || isAld) return false;
        const isFromTasacion = a.car_type === 'TASACION' ||
          a.from_tasacion === true ||
          a.origin_tab === 'tasaciones' ||
          (a.tipo_tasacion && a.tipo_tasacion !== 'Compra') ||
          (!a.car_type && a.car_type !== 'COMPRA');
        return isFromTasacion;
      }
      return true;
    });
  };

  it('A vehicle created in Tasaciones initially appears only in Tasaciones', () => {
    const tasacionCar: Partial<Appraisal> = {
      id: 'tas-1',
      plate: '1234XYZ',
      brand_model: 'Toyota Yaris Cross',
      car_type: 'TASACION',
      tipo_tasacion: 'Retoma',
      from_tasacion: true,
      origin_tab: 'tasaciones',
      status: 'pendiente_tasar',
      bought: false,
    };

    const inTasaciones = filterCurrentTab([tasacionCar], 'appraisals');
    const inCompras = filterCurrentTab([tasacionCar], 'compras');
    const inStock = filterCurrentTab([tasacionCar], 'ald');

    expect(inTasaciones.length).toBe(1);
    expect(inCompras.length).toBe(0);
    expect(inStock.length).toBe(0);
  });

  it('Once marked as bought in Tasaciones, it appears in Tasaciones, AND ALSO in Compras and Stock', () => {
    // User request: "Una vez ponemos un coche como comprado en Tasaciones este debe aparecer tambien en Compras y Stock"
    const boughtTasacionCar: Partial<Appraisal> = {
      id: 'tas-1',
      plate: '1234XYZ',
      brand_model: 'Toyota Yaris Cross',
      car_type: 'COMPRA',
      tipo_tasacion: 'Retoma',
      from_tasacion: true,
      origin_tab: 'tasaciones',
      status: 'comprado',
      bought: true,
      precio_compra: 18500,
    };

    const inTasaciones = filterCurrentTab([boughtTasacionCar], 'appraisals');
    const inCompras = filterCurrentTab([boughtTasacionCar], 'compras');
    const inStock = filterCurrentTab([boughtTasacionCar], 'ald');

    // Appears in Tasaciones:
    expect(inTasaciones.length).toBe(1);
    expect(inTasaciones[0].id).toBe('tas-1');

    // TAMBIÉN in Compras:
    expect(inCompras.length).toBe(1);
    expect(inCompras[0].id).toBe('tas-1');

    // TAMBIÉN in Stock:
    expect(inStock.length).toBe(1);
    expect(inStock[0].id).toBe('tas-1');
  });

  it('Even with legacy car_type TASACION with bought: true, it appears in Compras and Stock', () => {
    const legacyBoughtCar: Partial<Appraisal> = {
      id: 'legacy-1',
      plate: '5678ABC',
      brand_model: 'Toyota Corolla',
      car_type: 'TASACION',
      status: 'comprado',
      bought: true,
    };

    expect(filterCurrentTab([legacyBoughtCar], 'appraisals').length).toBe(1);
    expect(filterCurrentTab([legacyBoughtCar], 'compras').length).toBe(1);
    expect(filterCurrentTab([legacyBoughtCar], 'ald').length).toBe(1);
  });

  it('A direct purchase created in Compras does NOT appear in Tasaciones', () => {
    const directCompraCar: Partial<Appraisal> = {
      id: 'compra-directa-1',
      plate: '9999KLM',
      brand_model: 'Lexus RX 450h',
      car_type: 'COMPRA',
      tipo_tasacion: 'Compra',
      from_tasacion: false,
      origin_tab: 'compras',
      status: 'comprado',
      bought: true,
    };

    const inTasaciones = filterCurrentTab([directCompraCar], 'appraisals');
    const inCompras = filterCurrentTab([directCompraCar], 'compras');
    const inStock = filterCurrentTab([directCompraCar], 'ald');

    expect(inTasaciones.length).toBe(0);
    expect(inCompras.length).toBe(1);
    expect(inStock.length).toBe(1);
  });

  it('When a bought car is marked as sold (vendido), it leaves Stock but remains in Compras and Tasaciones', () => {
    const soldCar: Partial<Appraisal> = {
      id: 'tas-sold',
      plate: '4321ZZZ',
      brand_model: 'Toyota RAV4',
      car_type: 'COMPRA',
      tipo_tasacion: 'Retoma',
      from_tasacion: true,
      origin_tab: 'tasaciones',
      status: 'vendido',
      estado_venta: 'Vendido',
      bought: true,
      vendido: true,
    };

    expect(filterCurrentTab([soldCar], 'appraisals').length).toBe(1);
    expect(filterCurrentTab([soldCar], 'compras').length).toBe(1);
    expect(filterCurrentTab([soldCar], 'ald').length).toBe(0); // Leaves stock!
  });

  it('If a bought car is unmarked (bought: false, status reverted), it leaves Compras and Stock and stays in Tasaciones', () => {
    const revertedCar: Partial<Appraisal> = {
      id: 'tas-rev',
      plate: '7777REV',
      brand_model: 'Toyota Prius',
      car_type: 'TASACION',
      tipo_tasacion: 'Retoma',
      from_tasacion: true,
      origin_tab: 'tasaciones',
      status: 'tasado',
      bought: false,
    };

    expect(filterCurrentTab([revertedCar], 'appraisals').length).toBe(1);
    expect(filterCurrentTab([revertedCar], 'compras').length).toBe(0);
    expect(filterCurrentTab([revertedCar], 'ald').length).toBe(0);
  });
});

describe('Permission Verification Across Roles', () => {
  it('Verifies view_compras permissions across roles', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador-creador', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'view_compras')).toBe(false);
  });

  it('Verifies view_ald (Stock) permissions across roles', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador-creador', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'view_ald')).toBe(false);
  });

  it('Verifies view_renting permissions across roles', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador-creador', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'view_renting')).toBe(false);
  });

  it('Verifies create_appraisals permissions across roles', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'create_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'create_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'create_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'create_appraisals')).toBe(true);
  });

  it('Verifies role-based restrictions (delete_appraisal is admin only)', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'delete_appraisal')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'delete_appraisal')).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'delete_appraisal')).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'delete_appraisal')).toBe(false);
  });
});
