import { describe, it, expect } from 'vitest';
import { Appraisal, CarType } from '../../types';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

describe('CarType Consolidation & View Logic', () => {
  // Mock appraisals dataset with various car_types and statuses
  const mockAppraisals: Partial<Appraisal>[] = [
    {
      id: '1',
      plate: '1111AAA',
      brand_model: 'Toyota Yaris',
      car_type: 'TASACION',
      status: 'pendiente_tasar',
      bought: false,
    },
    {
      id: '2',
      plate: '2222BBB',
      brand_model: 'Toyota Corolla',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
      from_tasacion: false,
      origin_tab: 'compras',
      tipo_tasacion: 'Compra',
    },
    {
      id: '3',
      plate: '3333CCC',
      brand_model: 'Lexus NX',
      car_type: 'ALD',
      status: 'comprado',
      bought: true,
    },
    {
      id: '4',
      plate: '4444DDD',
      brand_model: 'Toyota RAV4',
      car_type: 'RENTING',
      status: 'pendiente_tasar',
    },
    {
      id: '5',
      plate: '5555EEE',
      brand_model: 'Toyota C-HR',
      car_type: 'COMPRA',
      status: 'vendido',
      bought: true,
      estado_venta: 'Vendido',
      from_tasacion: false,
      origin_tab: 'compras',
    },
    {
      id: '6',
      plate: '6666FFF',
      brand_model: 'Toyota Aygo',
      car_type: undefined, // Legacy without car_type defaults to Tasación
      status: 'tasado',
      bought: false,
    },
    {
      id: '7',
      plate: '7777GGG',
      brand_model: 'Toyota RAV4 Hybrid',
      car_type: 'COMPRA',
      status: 'comprado',
      bought: true,
      from_tasacion: true, // Bought from Tasaciones!
      origin_tab: 'tasaciones',
      tipo_tasacion: 'Retoma',
    },
  ];

  const filterByTab = (list: Partial<Appraisal>[], activeTab: string) => {
    return list.filter(a => {
      const isRenting = a.car_type === 'RENTING' || a.source === 'renting_gmail';
      const isAld = a.car_type === 'ALD';

      if (activeTab === 'renting') {
        return isRenting;
      } else if (activeTab === 'ald') {
        const isStock = a.car_type === 'COMPRA' || a.car_type === 'ALD' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA' || a.bought === true || a.status === 'comprado';
        return isStock && a.status !== 'vendido' && a.estado_venta?.toLowerCase() !== 'vendido' && !isRenting;
      } else if (activeTab === 'compras') {
        const isDirectCompra = a.car_type === 'COMPRA' || a.car_type === 'DEMO' || a.car_type === 'COMPRA_EXTERNA';
        const isBoughtCar = a.bought === true || a.status === 'comprado' || a.status === 'vendido';
        return (isDirectCompra || isBoughtCar) && !isAld && !isRenting;
      } else if (activeTab === 'appraisals') {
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

  it('Tasaciones view includes Tasacion cars and Tasaciones bought, excluding direct purchases, ALD, Renting', () => {
    const tasaciones = filterByTab(mockAppraisals, 'appraisals');

    // 1 (TASACION), 6 (legacy undefined), 7 (bought from Tasaciones)
    expect(tasaciones.map(a => a.id)).toEqual(['1', '6', '7']);
    expect(tasaciones.some(a => a.id === '2')).toBe(false); // Direct Compra excluded
    expect(tasaciones.some(a => a.car_type === 'ALD')).toBe(false);
    expect(tasaciones.some(a => a.car_type === 'RENTING')).toBe(false);
  });

  it('Compras view includes direct Compra cars AND appraisals marked as bought', () => {
    const compras = filterByTab(mockAppraisals, 'compras');

    // 2 (direct compra), 5 (compra sold), 7 (tasacion bought)
    expect(compras.map(a => a.id)).toEqual(['2', '5', '7']);
    expect(compras.some(a => a.id === '1')).toBe(false); // Pending tasacion not in compras
    expect(compras.some(a => a.car_type === 'ALD')).toBe(false);
    expect(compras.some(a => a.car_type === 'RENTING')).toBe(false);
  });

  it('Stock view includes unsold Compra, ALD, and bought appraisals', () => {
    const stock = filterByTab(mockAppraisals, 'ald');

    // 2 (COMPRA unsold), 3 (ALD unsold), 7 (bought tasacion unsold)
    // 5 is sold, so excluded from stock
    expect(stock.map(a => a.id)).toEqual(['2', '3', '7']);
    expect(stock.some(a => a.id === '5')).toBe(false);
    expect(stock.some(a => a.id === '1')).toBe(false);
  });

  it('Renting view only includes Renting vehicles', () => {
    const renting = filterByTab(mockAppraisals, 'renting');

    expect(renting.map(a => a.id)).toEqual(['4']);
  });

  it('When a car in Tasaciones is marked as bought, it appears in Tasaciones, AND ALSO in Compras and Stock', () => {
    const originalCar: Partial<Appraisal> = {
      id: '10',
      plate: '9999ZZZ',
      brand_model: 'Toyota Prius',
      car_type: 'TASACION',
      status: 'tasado',
      bought: false,
      from_tasacion: true,
      origin_tab: 'tasaciones',
      tipo_tasacion: 'Retoma',
    };

    // Before buying: only in Tasaciones
    expect(filterByTab([originalCar], 'appraisals').length).toBe(1);
    expect(filterByTab([originalCar], 'compras').length).toBe(0);
    expect(filterByTab([originalCar], 'ald').length).toBe(0);

    // Marking as bought in Tasaciones:
    const boughtCar: Partial<Appraisal> = {
      ...originalCar,
      bought: true,
      status: 'comprado',
      car_type: 'COMPRA',
      from_tasacion: true,
      origin_tab: 'tasaciones',
    };

    // User requirement:
    // "Una vez ponemos un coche como comprado en Tasaciones este debe aparecer tambien en Compras y Stock"
    // After buying: visible in Tasaciones AND Compras AND Stock!
    expect(filterByTab([boughtCar], 'appraisals').length).toBe(1);
    expect(filterByTab([boughtCar], 'compras').length).toBe(1);
    expect(filterByTab([boughtCar], 'ald').length).toBe(1);

    // If later sold:
    const soldCar: Partial<Appraisal> = {
      ...boughtCar,
      status: 'vendido',
      estado_venta: 'Vendido',
    };
    expect(filterByTab([soldCar], 'appraisals').length).toBe(1);
    expect(filterByTab([soldCar], 'compras').length).toBe(1);
    expect(filterByTab([soldCar], 'ald').length).toBe(0); // Leaves stock when sold
  });
});

describe('Permissions Verification with Consolidated Car Types', () => {
  it('Verifies view_compras permission grants access to Compras tab across roles', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_compras')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_compras')).toBe(true);
  });

  it('Verifies view_ald permission grants access to Stock tab', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_ald')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_ald')).toBe(true);
  });

  it('Verifies view_renting permission grants access to Renting tab', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'empleado', 'view_renting')).toBe(true);
  });

  it('Verifies create_appraisals permission works properly for creating Compras or Tasaciones', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'admin', 'create_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'tasador', 'create_appraisals')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS, 'usuario', 'create_appraisals')).toBe(true);
  });
});
